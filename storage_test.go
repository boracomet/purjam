package main

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func withCanvases(t *testing.T, list ...*Canvas) {
	t.Helper()
	mu.Lock()
	old := canvases
	canvases = list
	mu.Unlock()
	authMu.Lock()
	people := accounts.Users
	accounts.Users = []*User{{ID: "ada", Name: "Ada"}, {ID: "root", Name: "Root", Admin: true}}
	authMu.Unlock()
	t.Cleanup(func() {
		mu.Lock()
		canvases = old
		mu.Unlock()
		authMu.Lock()
		accounts.Users = people
		authMu.Unlock()
		usageMu.Lock()
		usages = map[string]*usage{}
		usageMu.Unlock()
	})
}

const (
	fUsed   = "uploads/0b0b0b0b-0000-4000-8000-000000000001.png"
	fBackup = "uploads/0b0b0b0b-0000-4000-8000-000000000002.png"
	fNew    = "uploads/0b0b0b0b-0000-4000-8000-000000000003.png"
	fOld    = "files/0b0b0b0b0b0b0b0b0b0b0b04.pdf"
	fOther  = "files/notes.txt" // not one of ours
)

// Only files that nothing uses, no backup holds and that are a week old are
// offered; looking deletes nothing; an unreadable backup stops everything.
func TestUnusedFiles(t *testing.T) {
	gin.SetMode(gin.TestMode)
	withFiles(t, fUsed, fBackup, fNew, fOld, fOther)
	withCanvases(t, &Canvas{ID: "c", Owner: "ada", Board: &BoardState{Cards: []*Card{{ID: "k", Body: "/" + fUsed}}}})
	old := time.Now().Add(-10 * 24 * time.Hour)
	for _, f := range []string{fUsed, fBackup, fOld, fOther} {
		if err := os.Chtimes(filepath.Join(dataDir, f), old, old); err != nil {
			t.Fatal(err)
		}
	}
	os.MkdirAll(backupDir(), 0o755)
	os.WriteFile(filepath.Join(backupDir(), "2026-01-01_10.json"), []byte(`{"canvases":[{"x":"/`+fBackup+`"}]}`), 0o644)
	ask := func(method, body string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest(method, "/api/admin/unused", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		adminUnused(c)
		return w
	}
	if w := ask("GET", ""); w.Code != 200 || !strings.Contains(w.Body.String(), `"files":1`) || !strings.Contains(w.Body.String(), `"bytes":10`) {
		t.Fatalf("list: %d %s", w.Code, w.Body)
	}
	if !blobs.Exists(fOld) {
		t.Fatal("looking deleted a file")
	}
	if w := ask("POST", `{}`); w.Code != 400 {
		t.Fatalf("a deletion without a time: %d", w.Code)
	}
	if w := ask("POST", `{"before":1}`); w.Code != 200 || !blobs.Exists(fOld) {
		t.Fatalf("deleted something newer than the list: %d", w.Code)
	}
	bad := filepath.Join(backupDir(), "2026-01-02_10.json") // a folder: cannot be read
	os.MkdirAll(bad, 0o755)
	if w := ask("POST", `{"before":99999999999999}`); w.Code != 500 || !blobs.Exists(fOld) {
		t.Fatalf("an unreadable backup did not stop it: %d", w.Code)
	}
	os.Remove(bad)
	if w := ask("POST", `{"before":99999999999999}`); w.Code != 200 || blobs.Exists(fOld) {
		t.Fatalf("not deleted: %d %s", w.Code, w.Body)
	}
	for _, f := range []string{fUsed, fBackup, fNew, fOther} {
		if !blobs.Exists(f) {
			t.Error("deleted", f)
		}
	}
}

func TestQuota(t *testing.T) {
	t.Setenv("PLAN_QUOTA_MB", "1")
	withFiles(t, fUsed)
	withCanvases(t, &Canvas{ID: "c", Owner: "ada", Board: &BoardState{Cards: []*Card{{ID: "k", Body: "/" + fUsed}}}})
	const mb = 1 << 20
	if !roomFor("ada", mb-10) { // the file on the canvas has 10 bytes
		t.Fatal("refused what fits")
	}
	if roomFor("ada", 1) {
		t.Fatal("took more than the plan")
	}
	if !roomFor("root", 5*mb) || !roomFor("", 5*mb) {
		t.Fatal("admins and ownerless canvases have no limit")
	}
	usages["ada"].at = time.Time{} // counted again: the upload never reached a card
	if !roomFor("ada", 100) {
		t.Fatal("room did not come back")
	}
}

// Strangers' wrong passwords lock an account's name, but not for the browser
// its owner signed in with before.
func TestKnownDevice(t *testing.T) {
	gin.SetMode(gin.TestMode)
	u := &User{ID: "dev-1", Name: "Kilit Testi"}
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/api/login", nil)
	setSession(c, u)
	from := func(user *User) bool {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("POST", "/api/login", nil)
		for _, k := range w.Result().Cookies() {
			if k.Name == deviceCookie {
				if !k.HttpOnly {
					t.Error("scripts can read the note")
				}
				c.Request.AddCookie(&http.Cookie{Name: k.Name, Value: k.Value})
			}
		}
		return knownDevice(c, user)
	}
	if !from(u) {
		t.Fatal("not known")
	}
	if from(nil) || from(&User{ID: "dev-2"}) || from(&User{ID: "dev-1", Epoch: 1}) {
		t.Fatal("known to someone else, or after a new password")
	}
}

func TestOwnerGetsPastTheLock(t *testing.T) {
	u := &User{ID: "u1", Name: "Deniz", Email: "kisi@example.com", PassHash: hashOf("Dogru-Sifre-42")}
	r, _ := resetSetup(t, u)
	in := func(pw string, note *http.Cookie) *httptest.ResponseRecorder {
		req := httptest.NewRequest("POST", "/api/login", strings.NewReader(`{"name":"kisi@example.com","password":"`+pw+`"}`))
		req.Header.Set("Content-Type", "application/json")
		if note != nil {
			req.AddCookie(note)
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w
	}
	var note *http.Cookie
	for _, k := range in("Dogru-Sifre-42", nil).Result().Cookies() {
		if k.Name == deviceCookie {
			note = k
		}
	}
	if note == nil {
		t.Fatal("no note after signing in")
	}
	for i := 0; i < 8; i++ {
		limitLoginID.allow("kisi@example.com")
	}
	if w := in("Dogru-Sifre-42", nil); w.Code != 429 {
		t.Fatalf("a strange browser: %d", w.Code)
	}
	if w := in("Dogru-Sifre-42", note); w.Code != 200 {
		t.Fatalf("the owner's browser: %d %s", w.Code, w.Body)
	}
	for i := 0; i < 8; i++ {
		limitLoginPC.allow("u1")
	}
	if w := in("Dogru-Sifre-42", note); w.Code != 429 {
		t.Fatalf("guessing with the note has no end: %d", w.Code)
	}
}
