package main

import (
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func TestSharedLinksStayOutOfSearch(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.Use(noIndex)
	r.NoRoute(func(c *gin.Context) { c.Status(200) })
	for path, found := range map[string]bool{
		"/": true, "/welcome": true, "/tr": true, "/en": true, "/pt-br": true, "/sitemap.xml": true, "/welcome-v2": false, "/login": true, "/static/og.png": true,
		"/app": false, "/p/abc": false, "/api/p/abc": false, "/api/p/abc/media/uploads/a.png": false, "/uploads/a.png": false, "/files/a.pdf": false,
		"/reset": false, "/try": false, "/note": false, "/account": false, "/admin": false, "/api/support/file/a.png": false, "/anything-new": false,
	} {
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if has := strings.Contains(w.Header().Get("X-Robots-Tag"), "noindex"); has == found {
			t.Errorf("%s: noindex %v", path, has)
		}
	}
}

func TestAdminSeesAndClosesOpenLinks(t *testing.T) {
	cv := hubSetup(t)
	cv.LinkRole, cv.Guests = roleEdit, roleView
	cv.Board.Cards = append(cv.Board.Cards, &Card{ID: "sec", Kind: "section", Title: "Plan"})
	pubMu.Lock()
	old := publishes
	publishes = []*Publish{{Slug: "acik", Canvas: cv.ID, Section: "sec", Key: "gizli-anahtar", Hash: "h", Exp: nowMs() + 1e6}, {Slug: "bitti", Canvas: cv.ID, Section: "sec", Exp: nowMs() - 1}}
	pubMu.Unlock()
	t.Cleanup(func() { pubMu.Lock(); publishes = old; pubMu.Unlock() })
	call := func(h gin.HandlerFunc, body string) string {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("POST", "/", strings.NewReader(body))
		c.Request.Header.Set("Content-Type", "application/json")
		h(c)
		return w.Body.String()
	}
	out := call(adminLinks, "")
	if !strings.Contains(out, `"acik"`) || strings.Contains(out, "bitti") || strings.Contains(out, "gizli-anahtar") || !strings.Contains(out, `"guests":"view"`) || !strings.Contains(out, `"password":true`) {
		t.Fatalf("list %s", out)
	}
	call(adminUnlink, `{"slug":"acik"}`)
	call(adminUnlink, `{"canvas":"`+cv.ID+`"}`)
	if out = call(adminLinks, ""); strings.Contains(out, "acik") || strings.Contains(out, cv.ID) {
		t.Fatalf("still open: %s", out)
	}
	if roleOf(cv, "mem") != roleEdit {
		t.Error("an invited member lost the canvas")
	}
}
