package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func unb64(t *testing.T, s string) []byte {
	t.Helper()
	b, err := b64.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// open reads a message as the browser would.
func openPush(t *testing.T, own *ecdh.PrivateKey, auth, msg []byte) string {
	t.Helper()
	salt, server := msg[:16], msg[21:86]
	theirs, err := ecdh.P256().NewPublicKey(server)
	if err != nil {
		t.Fatal(err)
	}
	cek, nonce, err := pushKeys(own, theirs, auth, salt, own.PublicKey().Bytes(), server)
	if err != nil {
		t.Fatal(err)
	}
	block, _ := aes.NewCipher(cek)
	gcm, _ := cipher.NewGCM(block)
	out, err := gcm.Open(nil, nonce, msg[86:], nil)
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimRight(string(out), "\x02")
}

// The example of RFC 8291, section 5 and appendix A.
func TestPushSealsAsTheStandard(t *testing.T) {
	as, err := ecdh.P256().NewPrivateKey(unb64(t, "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"))
	if err != nil {
		t.Fatal(err)
	}
	ua, _ := ecdh.P256().NewPrivateKey(unb64(t, "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94"))
	auth, salt := unb64(t, "BTBZMqHH6r4Tts7J_aSIgg"), unb64(t, "DGv6ra1nlYgDCS1FRnbzlw")
	cek, nonce, err := pushKeys(as, ua.PublicKey(), auth, salt, ua.PublicKey().Bytes(), as.PublicKey().Bytes())
	if err != nil || b64.EncodeToString(cek) != "oIhVW04MRdy2XN9CiKLxTg" || b64.EncodeToString(nonce) != "4h_95klXJ5E_qnoN" {
		t.Fatal("key and nonce of the example", b64.EncodeToString(cek), b64.EncodeToString(nonce), err)
	}
	s := &PushSub{Key: b64.EncodeToString(ua.PublicKey().Bytes()), Auth: "BTBZMqHH6r4Tts7J_aSIgg"}
	msg, err := s.sealWith([]byte("When I grow up, I want to be a watermelon"), as, salt)
	if err != nil || openPush(t, ua, auth, msg) != "When I grow up, I want to be a watermelon" {
		t.Fatal("round trip", err)
	}
}

func pushSetup(t *testing.T) (*PushSub, *ecdh.PrivateKey, []byte) {
	t.Helper()
	pushMu.Lock()
	pushOwn, _ = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	pushSubs = nil
	pushMu.Unlock()
	t.Cleanup(func() { pushMu.Lock(); pushSubs = nil; pushMu.Unlock() })
	ua, _ := ecdh.P256().GenerateKey(rand.Reader)
	auth := make([]byte, 16)
	rand.Read(auth)
	return &PushSub{User: "u1", Key: b64.EncodeToString(ua.PublicKey().Bytes()), Auth: b64.EncodeToString(auth), Zone: "Europe/Istanbul",
		Words: map[string]string{"soon": "{n} dk sonra", "now": "Şimdi", "today": "Bugün {n} işin var"}}, ua, auth
}

func TestPushDue(t *testing.T) {
	s, _, _ := pushSetup(t)
	items := []pushItem{
		{"i1", "cv", "cal", "2026-05-04", "14:00", "Doktor"},
		{"i2", "cv", "cal", "2026-05-05", "14:00", "Yarın"},
		{"k1", "cv", "k1", "2026-05-01", "", "Fatura"},
		{"i3", "cv", "cal", "2026-05-01", "", "Geçmiş gün"},
	}
	at := func(clock string) time.Time { // Istanbul is three hours ahead
		x, _ := time.Parse("2006-01-02 15:04", "2026-05-04 "+clock)
		return x.Add(-3 * time.Hour)
	}
	if out, _ := s.pushDue(items, at("08:59")); len(out) != 0 {
		t.Fatal("nothing before nine", out)
	}
	out, _ := s.pushDue(items, at("09:00"))
	if len(out) != 1 || out[0].Title != "Bugün 2 işin var" || out[0].Body != "14:00 Doktor · Fatura" || out[0].URL != "/app#c=cv&card=cal" {
		t.Fatalf("the day's list: %+v", out)
	}
	if out, _ := s.pushDue(items, at("09:01")); len(out) != 0 {
		t.Fatal("once a day", out)
	}
	if out, _ := s.pushDue(items, at("13:49")); len(out) != 0 {
		t.Fatal("too early", out)
	}
	out, _ = s.pushDue(items, at("13:50"))
	if len(out) != 1 || out[0].Title != "10 dk sonra" || out[0].Body != "14:00 Doktor" {
		t.Fatalf("ten minutes before: %+v", out)
	}
	if out, _ := s.pushDue(items, at("13:55")); len(out) != 0 {
		t.Fatal("once", out)
	}
	if out, _ := s.pushDue(nil, at("09:00").Add(24*time.Hour)); len(out) != 0 {
		t.Fatal("a free day stays quiet", out)
	}
}

func TestPushArrives(t *testing.T) {
	s, ua, auth := pushSetup(t)
	got, status := make(chan string, 4), http.StatusCreated
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		if !strings.HasPrefix(r.Header.Get("Authorization"), "vapid t=") || r.Header.Get("TTL") == "" || r.Header.Get("Content-Encoding") != "aes128gcm" {
			t.Error("headers", r.Header)
		}
		got <- openPush(t, ua, auth, raw)
		w.WriteHeader(status)
	}))
	defer srv.Close()
	was := pushHTTP
	pushHTTP = srv.Client()
	defer func() { pushHTTP = was }()
	s.Endpoint = srv.URL + "/abc"
	now := time.Now().In(time.UTC)
	s.Zone = "UTC"
	due := now.Add(5 * time.Minute)
	if due.Day() != now.Day() {
		t.Skip("around midnight")
	}
	withCanvases(t, &Canvas{ID: "cv", Name: "bir", Owner: "u1", Board: &BoardState{People: map[string]*Peer{}, Cards: []*Card{
		{ID: "cal", Kind: "calendar", Cal: []*CalItem{{ID: "i", Date: due.Format("2006-01-02"), Time: due.Format("15:04"), Text: "Toplantı"}}}}}},
		&Canvas{ID: "other", Name: "iki", Owner: "u2", Board: &BoardState{People: map[string]*Peer{}, Cards: []*Card{
			{ID: "cal2", Kind: "calendar", Cal: []*CalItem{{ID: "j", Date: due.Format("2006-01-02"), Time: due.Format("15:04"), Text: "GIZLI"}}}}}})
	s.Epoch = userEpoch("u1")
	s.Day, s.Sent = now.Format("2006-01-02"), []string{"day"} // the morning's list is not what is tested here
	pushMu.Lock()
	pushSubs = []*PushSub{s}
	pushMu.Unlock()
	pushTick(now)
	select {
	case m := <-got:
		if !strings.Contains(m, "Toplantı") || strings.Contains(m, "GIZLI") {
			t.Fatal(m)
		}
	default:
		t.Fatal("nothing came")
	}
	pushTick(now)
	if len(got) != 0 {
		t.Fatal("told twice")
	}
	status = http.StatusGone
	pushSend(s, pushNote{Kind: "test"}, 60)
	pushMu.Lock()
	defer pushMu.Unlock()
	if len(pushSubs) != 0 {
		t.Fatal("a browser that is gone is forgotten")
	}
}

func TestPushHosts(t *testing.T) {
	for _, h := range []string{"fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com", "wns2-am3p.notify.windows.com"} {
		if !pushHost(h) {
			t.Error("allowed", h)
		}
	}
	for _, h := range []string{"localhost", "127.0.0.1", "evil.example", "fcm.googleapis.com.evil.example", "push.apple.com.evil.example", "169.254.169.254"} {
		if pushHost(h) {
			t.Error("not allowed", h)
		}
	}
}

func TestQuickNote(t *testing.T) {
	for in, want := range map[string][2]string{
		"Süt al":                         {"Süt al", ""},
		"Alışveriş\n- süt\n\n• ekmek ":   {"Alışveriş", "süt\nekmek"},
		strings.Repeat("a", 130) + "\nb": {strings.Repeat("a", 60) + "…", strings.Repeat("a", 130) + "\nb"},
	} {
		if title, body := noteParts(in, true); title != want[0] || body != want[1] {
			t.Errorf("%q → %q %q", in, title, body)
		}
	}
	if _, body := noteParts("a\n- b", false); body != "- b" {
		t.Error("a plain note keeps its text", body)
	}
}

func TestQuickNoteLands(t *testing.T) {
	x := aiSetup(t) // signed in as "own"
	x.r.GET("/api/note", noteInfo)
	x.r.POST("/api/note", noteNew)
	other := &Canvas{ID: "x-other", Name: "Başkasının", Owner: "someone", Board: &BoardState{People: map[string]*Peer{}}}
	viewer := &Canvas{ID: "x-view", Name: "Yalnız bak", Owner: "someone", Members: map[string]string{"own": roleView}, Board: &BoardState{People: map[string]*Peer{}}}
	mu.Lock()
	canvases = append(canvases, other, viewer)
	mu.Unlock()
	call := func(method, body string, signed bool) (int, string) {
		w, q := httptest.NewRecorder(), httptest.NewRequest(method, "/api/note", strings.NewReader(body))
		q.Header.Set("Content-Type", "application/json")
		if signed {
			for _, c := range x.cookie {
				q.AddCookie(c)
			}
		}
		x.r.ServeHTTP(w, q)
		return w.Code, w.Body.String()
	}
	const id, id2 = "0a0a0a0a-0000-4000-8000-000000000001", "0a0a0a0a-0000-4000-8000-000000000002"
	note := func(id, canvas string) string {
		return `{"id":"` + id + `","canvas":"` + canvas + `","text":"Alışveriş\n- süt","tasks":true}`
	}
	if code, _ := call("POST", note(id, x.cv.ID), false); code != 401 {
		t.Fatal("signed out", code)
	}
	if code, list := call("GET", "", true); code != 200 || !strings.Contains(list, x.cv.ID) || strings.Contains(list, "x-view") || strings.Contains(list, "x-other") {
		t.Fatal("only where they may write", code, list)
	}
	for _, cv := range []*Canvas{other, viewer} {
		if code, _ := call("POST", note(id, cv.ID), true); code != 403 || len(cv.Board.Cards) != 0 {
			t.Fatal("not on", cv.Name, code)
		}
	}
	if code, _ := call("POST", `{"id":"kisa","canvas":"`+x.cv.ID+`","text":"a"}`, true); code != 400 {
		t.Fatal("an id of its own", code)
	}
	had := len(x.cv.Board.Cards)
	for range 2 { // the answer to the first may have been lost
		if code, body := call("POST", note(id, x.cv.ID), true); code != 200 {
			t.Fatal(code, body)
		}
	}
	call("POST", note(id2, x.cv.ID), true)
	c, d := x.cv.Board.card(id), x.cv.Board.card(id2)
	if len(x.cv.Board.Cards) != had+2 || c == nil || d == nil || c.Title != "Alışveriş" || c.Body != "süt" || !c.Tasks || c.Owner != "" {
		t.Fatalf("one card for each: %d %+v", len(x.cv.Board.Cards)-had, c)
	}
	if c.X == d.X && c.Y == d.Y {
		t.Fatal("the next one goes beside it")
	}
}
