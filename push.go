package main

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
	_ "time/tzdata" // reminders go by each person's own clock, whatever the machine knows

	"github.com/gin-gonic/gin"
)

// Reminders while the app is closed (Web Push, RFC 8030, 8188, 8291, 8292).
// Ten minutes before something in the calendar, and once in the morning what
// is due that day; only from the person's own canvases, and nothing on a day
// with nothing in it.

type PushSub struct {
	User     string            `json:"user"`
	Endpoint string            `json:"endpoint"`
	Key      string            `json:"key"`  // the browser's public key
	Auth     string            `json:"auth"` // and its secret
	Zone     string            `json:"zone"`
	Words    map[string]string `json:"words"` // the few texts, in the person's language
	Epoch    int               `json:"epoch"` // signing out everywhere ends it
	Day      string            `json:"day,omitempty"`
	Sent     []string          `json:"sent,omitempty"` // told on that day already
}

const maxPushSubs = 10 // devices per person

var (
	pushMu    sync.Mutex // may be taken under mu, never the other way round
	pushSubs  []*PushSub
	pushOwn   *ecdsa.PrivateKey // who the messages come from (VAPID)
	pushHTTP  = &http.Client{Timeout: 12 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	pushWords = []string{"soon", "now", "today", "test", "testBody", "supTitle", "supGot", "supAnswer", "supNew", "supMore"}
	b64       = base64.RawURLEncoding
)

type pushStore struct {
	Key  []byte     `json:"key"`
	Subs []*PushSub `json:"subs"`
}

func loadPush() {
	pushMu.Lock()
	defer pushMu.Unlock()
	var st pushStore
	if raw, ok := readStore("push", "push.json"); ok {
		if err := json.Unmarshal(raw, &st); err != nil {
			log.Println("hatırlatma abonelikleri okunamadı:", err)
		}
	}
	pushSubs = st.Subs
	if k, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), st.Key); err == nil {
		pushOwn = k
		return
	}
	pushOwn, _ = ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	savePush()
}

// savePush is called with pushMu held.
func savePush() {
	key, err := pushOwn.Bytes()
	if err != nil {
		return
	}
	raw, _ := json.Marshal(pushStore{key, pushSubs})
	dbPut("push", raw)
}

// pushHost: only the browsers' own push services are written to, so nobody
// can have this server call an address of their choice.
var pushHost = func(host string) bool {
	host = strings.ToLower(host)
	if host == "fcm.googleapis.com" || host == "updates.push.services.mozilla.com" {
		return true
	}
	return strings.HasSuffix(host, ".push.apple.com") || strings.HasSuffix(host, ".notify.windows.com") || strings.HasSuffix(host, ".push.services.mozilla.com")
}

func pushInfo(c *gin.Context) {
	if signedIn(c) == nil {
		return
	}
	pub, _ := pushOwn.PublicKey.Bytes()
	c.JSON(http.StatusOK, gin.H{"key": b64.EncodeToString(pub)})
}

func pushOn(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var in struct {
		Endpoint string            `json:"endpoint"`
		Key      string            `json:"key"`
		Auth     string            `json:"auth"`
		Zone     string            `json:"zone"`
		Words    map[string]string `json:"words"`
		Test     bool              `json:"test"`
	}
	bad := c.ShouldBindJSON(&in) != nil || len(in.Endpoint) > 1000
	at, err := url.Parse(in.Endpoint)
	if bad || err != nil || at.Scheme != "https" || at.User != nil || !pushHost(at.Hostname()) || (at.Port() != "" && at.Port() != "443") {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bu tarayıcı hatırlatmaları desteklemiyor"})
		return
	}
	s := &PushSub{User: u.ID, Endpoint: in.Endpoint, Key: in.Key, Auth: in.Auth, Zone: in.Zone, Words: map[string]string{}, Epoch: userEpoch(u.ID)}
	for _, k := range pushWords {
		s.Words[k] = cut(in.Words[k], 120)
	}
	if _, err := time.LoadLocation(s.Zone); err != nil || s.Zone == "Local" {
		s.Zone = "UTC"
	}
	if _, err := s.seal([]byte("x")); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Bu tarayıcı hatırlatmaları desteklemiyor"})
		return
	}
	pushMu.Lock()
	keep, mine := []*PushSub{}, 0
	for i := len(pushSubs) - 1; i >= 0; i-- { // newest first: the oldest device goes when there are too many
		x := pushSubs[i]
		if x.Endpoint == s.Endpoint {
			if x.User == s.User {
				s.Day, s.Sent = x.Day, x.Sent
			}
			continue
		}
		if x.User == s.User {
			if mine++; mine >= maxPushSubs {
				continue
			}
		}
		keep = append(keep, x)
	}
	slices.Reverse(keep)
	pushSubs = append(keep, s)
	savePush()
	pushMu.Unlock()
	if in.Test {
		go pushSend(s, pushNote{Kind: "test", Title: s.Words["test"], Body: s.Words["testBody"], Tag: "test", URL: "/app"}, 60)
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func pushOff(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var in struct {
		Endpoint string `json:"endpoint"`
	}
	c.ShouldBindJSON(&in)
	dropPush(func(s *PushSub) bool { return s.User == u.ID && s.Endpoint == in.Endpoint })
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

func dropPush(gone func(*PushSub) bool) {
	pushMu.Lock()
	defer pushMu.Unlock()
	n := len(pushSubs)
	if pushSubs = slices.DeleteFunc(pushSubs, gone); len(pushSubs) != n {
		savePush()
	}
}

/* ---------- what is due ---------- */

type pushNote struct {
	Kind  string `json:"kind"` // "soon", "today", "support", "test"
	Title string `json:"title"`
	Body  string `json:"body"`
	Tag   string `json:"tag"`
	URL   string `json:"url"`
}

type pushItem struct {
	id, canvas, card, date, at, text string
}

// pushItems gathers what has a date and is not done, for these people.
func pushItems(people map[string]bool) map[string][]pushItem {
	mu.Lock()
	defer mu.Unlock()
	out := map[string][]pushItem{}
	for _, cv := range canvases {
		if !people[cv.Owner] || cv.Board == nil {
			continue
		}
		for _, c := range cv.Board.Cards {
			if c.Kind == "" && c.Cols == nil && c.Image == "" && c.Due != "" && !c.Finished {
				out[cv.Owner] = append(out[cv.Owner], pushItem{c.ID, cv.ID, c.ID, c.Due, "", c.Title})
			}
			for _, it := range c.Cal {
				if !it.Done {
					out[cv.Owner] = append(out[cv.Owner], pushItem{it.ID, cv.ID, c.ID, it.Date, it.Time, it.Text})
				}
			}
		}
	}
	return out
}

const pushMorning, pushLead = 9, 10 // the hour of the day's list; minutes before an entry

// pushDue says what to tell one device now, and remembers that it was told.
func (s *PushSub) pushDue(items []pushItem, now time.Time) (out []pushNote, changed bool) {
	loc, err := time.LoadLocation(s.Zone)
	if err != nil {
		loc = time.UTC
	}
	now = now.In(loc)
	today := now.Format("2006-01-02")
	if s.Day != today {
		s.Day, s.Sent = today, nil
	}
	tell := func(key string) bool {
		if slices.Contains(s.Sent, key) || len(s.Sent) > 200 {
			return false
		}
		s.Sent = append(s.Sent, key)
		changed = true
		return true
	}
	link := func(it pushItem) string { return "/app#c=" + it.canvas + "&card=" + it.card }
	var day []pushItem
	for _, it := range items {
		if it.date == today || (it.at == "" && it.card == it.id && it.date < today) {
			day = append(day, it)
		}
		if it.date != today || it.at == "" {
			continue
		}
		at, err := time.ParseInLocation("2006-01-02 15:04", it.date+" "+it.at, loc)
		if err != nil {
			continue
		}
		left := int(at.Sub(now.Truncate(time.Minute)).Minutes())
		if left >= 0 && left <= pushLead && tell(it.id+it.at) {
			title := s.Words["now"]
			if left > 0 {
				title = strings.ReplaceAll(s.Words["soon"], "{n}", strconv.Itoa(left))
			}
			out = append(out, pushNote{"soon", title, it.at + " " + short(it.text, 160), it.id, link(it)})
		}
	}
	if h := now.Hour(); len(day) > 0 && h >= pushMorning && h < pushMorning+3 && tell("day") {
		names := []string{}
		for _, it := range day[:min(3, len(day))] {
			names = append(names, strings.TrimSpace(it.at+" "+short(it.text, 60)))
		}
		out = append(out, pushNote{"today", strings.ReplaceAll(s.Words["today"], "{n}", strconv.Itoa(len(day))), strings.Join(names, " · "), "today", link(day[0])})
	}
	return out, changed
}

func pushTick(now time.Time) {
	pushMu.Lock()
	people := map[string]bool{}
	for _, s := range pushSubs {
		people[s.User] = true
	}
	pushMu.Unlock()
	if len(people) == 0 {
		return
	}
	items := pushItems(people)
	epochs := map[string]int{}
	for id := range people {
		epochs[id] = userEpoch(id)
	}
	type job struct {
		s *PushSub
		n pushNote
	}
	var jobs []job
	pushMu.Lock()
	n, changed := len(pushSubs), false
	pushSubs = slices.DeleteFunc(pushSubs, func(s *PushSub) bool { e, ok := epochs[s.User]; return ok && e != s.Epoch })
	changed = len(pushSubs) != n
	for _, s := range pushSubs {
		notes, ch := s.pushDue(items[s.User], now)
		changed = changed || ch
		for _, x := range notes {
			jobs = append(jobs, job{s, x})
		}
	}
	if changed {
		savePush()
	}
	pushMu.Unlock()
	gate, wg := make(chan struct{}, 8), sync.WaitGroup{}
	for _, j := range jobs {
		gate <- struct{}{}
		wg.Go(func() {
			ttl := 600
			if j.n.Kind == "today" {
				ttl = 6 * 3600
			}
			pushSend(j.s, j.n, ttl)
			<-gate
		})
	}
	wg.Wait()
}

func pushLoop() {
	for now := range time.Tick(30 * time.Second) {
		pushTick(now)
	}
}

/* ---------- sending one ---------- */

func pushSend(s *PushSub, n pushNote, ttl int) {
	raw, _ := json.Marshal(n)
	body, err := s.seal(raw)
	if err != nil {
		return
	}
	req, err := http.NewRequest("POST", s.Endpoint, bytes.NewReader(body))
	if err != nil {
		return
	}
	req.Header.Set("Content-Encoding", "aes128gcm")
	req.Header.Set("Content-Type", "application/octet-stream")
	req.Header.Set("TTL", strconv.Itoa(ttl))
	if n.Kind != "today" {
		req.Header.Set("Urgency", "high")
	}
	req.Header.Set("Authorization", vapid(req.URL, time.Now()))
	res, err := pushHTTP.Do(req)
	if err != nil {
		log.Println("hatırlatma gönderilemedi:", req.URL.Host)
		return
	}
	io.Copy(io.Discard, io.LimitReader(res.Body, 4<<10))
	res.Body.Close()
	if res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone { // the browser is no longer there
		dropPush(func(x *PushSub) bool { return x.Endpoint == s.Endpoint })
	} else if res.StatusCode >= 300 {
		log.Println("hatırlatma gönderilemedi:", req.URL.Host, res.Status)
	}
}

// vapid signs who is sending (RFC 8292).
func vapid(to *url.URL, now time.Time) string {
	sub := conf().PublicURL
	if !strings.HasPrefix(sub, "https://") {
		sub = "https://github.com/boracomet/purjam"
	}
	claims, _ := json.Marshal(map[string]any{"aud": to.Scheme + "://" + to.Host, "exp": now.Add(12 * time.Hour).Unix(), "sub": sub})
	text := b64.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`)) + "." + b64.EncodeToString(claims)
	sum := sha256.Sum256([]byte(text))
	r, z, err := ecdsa.Sign(rand.Reader, pushOwn, sum[:])
	if err != nil {
		return ""
	}
	sig := make([]byte, 64)
	r.FillBytes(sig[:32])
	z.FillBytes(sig[32:])
	pub, _ := pushOwn.PublicKey.Bytes()
	return "vapid t=" + text + "." + b64.EncodeToString(sig) + ", k=" + b64.EncodeToString(pub)
}

// seal encrypts a message for one browser (RFC 8291): the push service in
// between carries it without being able to read it.
func (s *PushSub) seal(msg []byte) ([]byte, error) {
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, 16)
	rand.Read(salt)
	return s.sealWith(msg, key, salt)
}

func (s *PushSub) sealWith(msg []byte, key *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	raw, err1 := b64.DecodeString(strings.TrimRight(s.Key, "="))
	auth, err2 := b64.DecodeString(strings.TrimRight(s.Auth, "="))
	if err1 != nil || err2 != nil || len(auth) != 16 {
		return nil, errors.New("bad push keys")
	}
	theirs, err := ecdh.P256().NewPublicKey(raw)
	if err != nil {
		return nil, err
	}
	cek, nonce, err := pushKeys(key, theirs, auth, salt, raw, key.PublicKey().Bytes())
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(cek)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	out := append([]byte{}, salt...)
	out = binary.BigEndian.AppendUint32(out, 4096)
	out = append(out, 65)
	out = append(out, key.PublicKey().Bytes()...)
	return gcm.Seal(out, nonce, append(slices.Clone(msg), 2), nil), nil
}

func pushKeys(own *ecdh.PrivateKey, other *ecdh.PublicKey, auth, salt, browser, server []byte) (cek, nonce []byte, err error) {
	secret, err := own.ECDH(other)
	if err != nil {
		return nil, nil, err
	}
	ikm, err := hkdf.Key(sha256.New, secret, auth, "WebPush: info\x00"+string(browser)+string(server), 32)
	if err != nil {
		return nil, nil, err
	}
	if cek, err = hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: aes128gcm\x00", 16); err != nil {
		return nil, nil, err
	}
	nonce, err = hkdf.Key(sha256.New, ikm, salt, "Content-Encoding: nonce\x00", 12)
	return cek, nonce, err
}
