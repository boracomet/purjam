package main

import (
	"bufio"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

// fakeSMTP accepts mail on localhost and hands over each message's text.
func fakeSMTP(t *testing.T) (port int, got chan string) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	got = make(chan string, 8)
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				defer conn.Close()
				r := bufio.NewReader(conn)
				say := func(s string) { conn.Write([]byte(s + "\r\n")) }
				say("220 test")
				for {
					line, err := r.ReadString('\n')
					if err != nil {
						return
					}
					switch cmd := strings.ToUpper(line); {
					case strings.HasPrefix(cmd, "DATA"):
						say("354 go")
						var msg strings.Builder
						for {
							l, err := r.ReadString('\n')
							if err != nil || l == ".\r\n" {
								break
							}
							msg.WriteString(l)
						}
						got <- msg.String()
						say("250 ok")
					case strings.HasPrefix(cmd, "QUIT"):
						say("221 bye")
						return
					default:
						say("250 ok")
					}
				}
			}()
		}
	}()
	return ln.Addr().(*net.TCPAddr).Port, got
}

func resetSetup(t *testing.T, users ...*User) (*gin.Engine, chan string) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	port, got := fakeSMTP(t)
	oldSecret, oldAcc := secret, accounts
	secret = []byte("0123456789abcdef0123456789abcdef")
	accounts.Users = users
	cfgMu.Lock()
	oldCfg := cfg
	cfg.SMTPHost, cfg.SMTPPort, cfg.SMTPFrom, cfg.SMTPUser, cfg.PublicURL = "127.0.0.1", port, "a@example.com", "", "https://jam.example.com"
	cfgMu.Unlock()
	for _, l := range limiters {
		l.mu.Lock()
		l.m = map[string]*bucket{}
		l.mu.Unlock()
	}
	t.Cleanup(func() {
		secret, accounts = oldSecret, oldAcc
		cfgMu.Lock()
		cfg = oldCfg
		cfgMu.Unlock()
	})
	r := gin.New()
	r.POST("/api/forgot", forgotPassword)
	r.POST("/api/reset", resetPassword)
	r.POST("/api/login", login)
	r.GET("/api/me", me)
	return r, got
}

func post(r http.Handler, path string, body any, host string) *httptest.ResponseRecorder {
	raw, _ := json.Marshal(body)
	req := httptest.NewRequest("POST", path, strings.NewReader(string(raw)))
	req.Header.Set("Content-Type", "application/json")
	if host != "" {
		req.Host = host
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func hashOf(pw string) string {
	h, _ := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.MinCost)
	return string(h)
}

type obj = map[string]any

func TestResetByMail(t *testing.T) {
	u := &User{ID: "u1", Name: "Deniz", Email: "Kisi@example.com", PassHash: hashOf("Old-pass-123")}
	r, got := resetSetup(t, u)

	known := post(r, "/api/forgot", obj{"email": "kisi@example.com", "lang": "en"}, "evil.example.net")
	var msg string
	select {
	case msg = <-got:
	case <-time.After(5 * time.Second):
		t.Fatal("no mail")
	}
	unknown := post(r, "/api/forgot", obj{"email": "yok@example.com"}, "")
	if known.Code != 200 || unknown.Code != 200 || known.Body.String() != unknown.Body.String() {
		t.Fatalf("answers differ: %d %s / %d %s", known.Code, known.Body, unknown.Code, unknown.Body)
	}
	const pre = "https://jam.example.com/reset#t=" // the configured address, never the request's Host
	i := strings.Index(msg, pre)
	if i < 0 || strings.Contains(msg, "evil") {
		t.Fatalf("bad link in: %s", msg)
	}
	token := strings.Fields(msg[i+len(pre):])[0]

	if w := post(r, "/api/reset", obj{"token": token, "check": true}, ""); w.Code != 200 {
		t.Fatalf("check: %d %s", w.Code, w.Body)
	}
	if w := post(r, "/api/reset", obj{"token": token, "password": "kisa"}, ""); w.Code != 400 {
		t.Fatalf("weak password: %d", w.Code)
	}
	for i := 0; i < 8; i++ { // the lock from forgotten guesses goes away with the reset
		limitLoginID.allow("kisi@example.com")
	}
	if w := post(r, "/api/reset", obj{"token": token, "password": "Yepyeni-Sifre-42"}, ""); w.Code != 200 || w.Header().Get("Set-Cookie") == "" {
		t.Fatalf("reset: %d %s", w.Code, w.Body)
	}
	if u.Epoch != 1 || u.Verified != u.Email {
		t.Fatalf("epoch %d verified %q", u.Epoch, u.Verified)
	}
	if w := post(r, "/api/reset", obj{"token": token, "password": "Baska-Sifre-4242"}, ""); w.Code != 410 {
		t.Fatalf("a link worked twice: %d", w.Code)
	}
	if w := post(r, "/api/login", obj{"name": "kisi@example.com", "password": "Yepyeni-Sifre-42"}, ""); w.Code != 200 {
		t.Fatalf("login with the new password: %d %s", w.Code, w.Body)
	}
	if w := post(r, "/api/login", obj{"name": "kisi@example.com", "password": "Old-pass-123"}, ""); w.Code != 403 {
		t.Fatalf("old password: %d", w.Code)
	}
}

func TestResetToken(t *testing.T) {
	u := &User{ID: "u1", Name: "Deniz", Email: "a@example.com", PassHash: "h"}
	resetSetup(t, u)
	now := time.Now()
	tok := resetToken(u, now)
	if resetUser(tok, now) != u {
		t.Fatal("fresh token refused")
	}
	if resetUser(tok, now.Add(resetTTL+time.Minute)) != nil {
		t.Fatal("expired token accepted")
	}
	p := strings.Split(tok, ".")
	later := p[0] + "." + strconv.FormatInt(now.Add(99*time.Hour).Unix(), 10) + "." + p[2]
	for _, bad := range []string{"", "..", later, tok + "0", "u2." + p[1] + "." + p[2]} {
		if resetUser(bad, now) != nil {
			t.Fatalf("accepted %q", bad)
		}
	}
	for _, change := range []func(*User){
		func(u *User) { u.Email = "b@example.com" }, func(u *User) { u.PassHash = "x" },
		func(u *User) { u.Epoch++ }, func(u *User) { u.Disabled = true }} {
		old := *u
		if change(u); resetUser(tok, now) != nil {
			t.Fatal("token survived a change of the account")
		}
		*u = old
	}
}

func TestResetNeedsMailAndAddress(t *testing.T) {
	r, _ := resetSetup(t, &User{ID: "u1", Name: "Deniz", Email: "a@example.com", PassHash: "h"})
	cfgMu.Lock()
	cfg.PublicURL = ""
	cfgMu.Unlock()
	if w := post(r, "/api/forgot", obj{"email": "a@example.com"}, "evil.example.net"); w.Code != 503 {
		t.Fatalf("a link would use the request's Host: %d", w.Code)
	}
}

// Whoever proves the mailbox gets the account; a Google account that only
// typed the address in does not stay linked.
func TestResetDropsUnprovenGoogle(t *testing.T) {
	u := &User{ID: "u1", Name: "Deniz", Email: "a@example.com", Google: "other"}
	r, _ := resetSetup(t, u)
	if w := post(r, "/api/reset", obj{"token": resetToken(u, time.Now()), "password": "Yepyeni-Sifre-42"}, ""); w.Code != 200 || u.Google != "" {
		t.Fatalf("%d google=%q", w.Code, u.Google)
	}
}

func TestAdminEmailNeedsProof(t *testing.T) {
	u := &User{ID: "u2", Name: "Deniz", Email: "boss@example.com", Google: "g"}
	resetSetup(t, &User{ID: "u1", Name: "Ilk", Admin: true}, u)
	t.Setenv("ADMIN_EMAILS", "boss@example.com")
	if ensureAdmin(); u.Admin {
		t.Fatal("an unproven address became admin")
	}
	u.Verified = u.Email
	if ensureAdmin(); !u.Admin {
		t.Fatal("a proven address did not")
	}
}

func TestLoginEmailBeforeName(t *testing.T) {
	r, _ := resetSetup(t,
		&User{ID: "u1", Name: "Deniz", Email: "a@example.com", PassHash: hashOf("Old-pass-123")},
		&User{ID: "u2", Name: "a@example.com", PassHash: hashOf("Other-pass-9")})
	if w := post(r, "/api/login", obj{"name": "a@example.com", "password": "Old-pass-123"}, ""); w.Code != 200 {
		t.Fatalf("a name hid someone's e-mail: %d %s", w.Code, w.Body)
	}
}
