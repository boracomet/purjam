package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// Someone's own shortcuts come back with /api/me, only to them, and a guest
// has nowhere to keep them.
func TestAccountKeys(t *testing.T) {
	gin.SetMode(gin.TestMode)
	u := &User{ID: "keys-1", Name: "Tuş Testi"}
	authMu.Lock()
	accounts.Users = append(accounts.Users, u)
	authMu.Unlock()
	defer func() {
		authMu.Lock()
		accounts.Users = accounts.Users[:len(accounts.Users)-1]
		authMu.Unlock()
	}()
	in := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(in)
	c.Request = httptest.NewRequest("POST", "/", nil)
	setSession(c, u)
	ask := func(h gin.HandlerFunc, body string, signed bool) (int, string) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("POST", "/", strings.NewReader(body))
		if signed {
			for _, k := range in.Result().Cookies() {
				c.Request.AddCookie(&http.Cookie{Name: k.Name, Value: k.Value})
			}
		}
		h(c)
		return w.Code, w.Body.String()
	}
	if code, _ := ask(accountKeys, `{"keys":{"note":"z"}}`, false); code != 401 {
		t.Error("a guest saved shortcuts to an account", code)
	}
	if code, s := ask(accountKeys, `{"keys":{"note":"z","fit":""}}`, true); code != 200 {
		t.Fatal(code, s)
	}
	if _, s := ask(me, "", true); !strings.Contains(s, `"keys":{"fit":"","note":"z"}`) {
		t.Error(s)
	}
	if _, s := ask(me, "", false); strings.Contains(s, "note") {
		t.Error("shown to someone else", s)
	}
	if code, _ := ask(accountKeys, `{"keys":{"note":"`+strings.Repeat("z", 30)+`"}}`, true); code != 400 {
		t.Error("took a key that is too long", code)
	}
	if code, _ := ask(accountKeys, `{"keys":{}}`, true); code != 200 || len(u.Keys) != 0 {
		t.Error("the defaults did not come back", code, u.Keys)
	}
}
