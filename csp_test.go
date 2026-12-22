package main

import (
	"io/fs"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// Every inline script a page ships with is allowed by its hash, and no page or
// script relies on inline handlers, which the policy blocks.
func TestCSP(t *testing.T) {
	gin.SetMode(gin.TestMode)
	static, _ := fs.Sub(staticFS, "static")
	handler := regexp.MustCompile(`<[a-z][^<>]*\son[a-z]+\s*=\s*["'$]`)
	pages, _ := fs.Glob(static, "*.html")
	scripts, _ := fs.Glob(static, "*.js")
	if len(pages) < 5 || len(scripts) < 20 {
		t.Fatal("files not found")
	}
	for _, name := range append(pages, scripts...) {
		raw, _ := fs.ReadFile(static, name)
		if m := handler.Find(raw); m != nil {
			t.Errorf("%s has an inline handler: %.120s", name, m)
		}
		if !strings.HasSuffix(name, ".html") {
			continue
		}
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/", nil)
		c.Request.Host = "x.example;script-src *"
		setCSP(c, raw, "'none'")
		p := w.Header().Get("Content-Security-Policy")
		if n := strings.Count(string(raw), "<script>"); strings.Count(p, "'sha256-") != n {
			t.Errorf("%s: %d inline scripts, policy %s", name, n, p)
		}
		c.Request.Header.Set("CF-Ray", "1")
		setCSP(c, raw, "'none'")
		if strings.Contains(p, "cloudflare") || !strings.Contains(w.Header().Get("Content-Security-Policy"), " https://static.cloudflareinsights.com;") {
			t.Errorf("%s: Cloudflare's script only behind Cloudflare: %s", name, p)
		}
		if strings.Contains(p, "x.example") || strings.Contains(strings.Split(p, "style-src")[0], "unsafe") {
			t.Errorf("%s: %s", name, p)
		}
	}
}
