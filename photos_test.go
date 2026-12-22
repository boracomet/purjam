package main

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

// The key goes to Unsplash and nowhere else; answers are kept; when Unsplash
// refuses, Openverse answers instead.
func TestPhotos(t *testing.T) {
	gin.SetMode(gin.TestMode)
	asked, refuse := 0, false
	uns := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked++
		if r.Header.Get("Authorization") != "Client-ID test-key" {
			t.Error("no key sent")
		}
		if refuse {
			w.WriteHeader(403)
			return
		}
		w.Write([]byte(`{"results":[{"width":4000,"height":3000,"alt_description":"a cat","urls":{"regular":"https://images.unsplash.com/photo-1?w=1080","small":"https://images.unsplash.com/photo-1?w=400"},"user":{"name":"Ada","links":{"html":"https://unsplash.com/@ada"}},"links":{"download_location":"https://api.unsplash.com/photos/1/download"}},{"urls":{"regular":"https://evil.example.com/x.jpg","small":"https://evil.example.com/x.jpg"}}]}`))
	}))
	defer uns.Close()
	ov := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "" {
			t.Error("the key went to Openverse")
		}
		w.Write([]byte(`{"results":[{"url":"https://live.staticflickr.com/1/2_b.jpg","width":1024,"height":683,"title":"dog","creator":"Lin","license":"by","license_version":"2.0"}]}`))
	}))
	defer ov.Close()
	a, b := unsplashAPI, openverseAPI
	unsplashAPI, openverseAPI = uns.URL, ov.URL
	cfgMu.Lock()
	cfg.UnsplashKey = "test-key"
	cfgMu.Unlock()
	defer func() {
		unsplashAPI, openverseAPI, unsplashRest = a, b, time.Time{}
		photoCache = map[string]*photoPage{}
		cfgMu.Lock()
		cfg.UnsplashKey = ""
		cfgMu.Unlock()
	}()
	get := func(q string) string {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/api/photos?q="+q, nil)
		searchPhotos(c)
		if strings.Contains(w.Body.String(), "test-key") {
			t.Error("the key reached the browser")
		}
		return w.Body.String()
	}
	if s := get("cat"); !strings.Contains(s, `"provider":"unsplash"`) || !strings.Contains(s, "Ada · Unsplash") || strings.Contains(s, "evil") {
		t.Fatal(s)
	}
	if get("CAT"); asked != 1 {
		t.Error("the same search was asked again", asked)
	}
	refuse = true
	if s := get("dog"); !strings.Contains(s, `"provider":"openverse"`) || !strings.Contains(s, "2_n.jpg") {
		t.Error(s)
	}
	if get("fox"); asked != 2 {
		t.Error("Unsplash was asked while it was refusing", asked)
	}
}

// An own key goes before the built-in one.
func TestUnsplashKey(t *testing.T) {
	old := dataDir
	dataDir = t.TempDir()
	defer func() { dataDir = old }()
	if unsplashKey() != builtinUnsplashKey {
		t.Error("the built-in key is not used")
	}
	cfgMu.Lock()
	cfg.UnsplashKey = "own"
	cfgMu.Unlock()
	defer func() {
		cfgMu.Lock()
		cfg.UnsplashKey = ""
		cfgMu.Unlock()
	}()
	if unsplashKey() != "own" {
		t.Error("the own key is not used")
	}
}
