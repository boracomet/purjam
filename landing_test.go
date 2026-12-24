package main

import (
	"encoding/json"
	"html"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

func landingServer(t *testing.T) (*landingPage, func(path string, head ...string) *httptest.ResponseRecorder) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	p := loadLanding()
	if p == nil {
		t.Fatal("no landing page")
	}
	r := gin.New()
	r.Use(noIndex)
	r.GET("/", p.show(nil))
	landingRoutes(r)
	return p, func(path string, head ...string) *httptest.ResponseRecorder {
		w, req := httptest.NewRecorder(), httptest.NewRequest("GET", path, nil)
		for i := 0; i+1 < len(head); i += 2 {
			req.Header.Set(head[i], head[i+1])
		}
		r.ServeHTTP(w, req)
		return w
	}
}

// Every language of the menu has its page, whole, with what a search engine
// and a link preview read.
func TestLandingInEveryLanguage(t *testing.T) {
	p, get := landingServer(t)
	list, _ := staticFS.ReadFile("static/langs.js")
	if n := len(langListRow.FindAllString(string(list), -1)); len(p.langs) != n || n < 130 {
		t.Errorf("%d of %d languages have texts", len(p.langs), n)
	}
	one := func(page, re string) string {
		m := regexp.MustCompile(re).FindAllStringSubmatch(page, -1)
		if len(m) != 1 {
			t.Fatalf("%s: %d times", re, len(m))
		}
		return html.UnescapeString(m[0][1])
	}
	alternate := regexp.MustCompile(`<link rel="alternate" hreflang="([^"]+)" href="http://example.com([^"]*)">`)
	seen, titles := map[string]string{}, map[string]string{}
	var links string
	for _, l := range p.langs {
		if o := seen[l.path()]; o != "" {
			t.Errorf("%s and %s share %s", l.code, o, l.path())
		}
		seen[l.path()] = l.code
		w := get(l.path(), "Accept-Language", l.tag)
		page := w.Body.String()
		if w.Code != 200 || w.Header().Get("X-Robots-Tag") != "" || !strings.Contains(page, `<html lang="`+l.tag+`"`) {
			t.Errorf("%s: %d, robots %q", l.code, w.Code, w.Header().Get("X-Robots-Tag"))
		}
		if m := regexp.MustCompile(`\{\{|\}\}|__ORIGIN__`).FindString(page); m != "" {
			t.Errorf("%s: %s left in the page", l.code, m)
		}
		title, want := one(page, `<title>([^<]+)</title>`), l
		if l.of != "" {
			want = p.by[l.of]
		} else if o := titles[title]; o != "" && base(p.by[o].tag) != base(l.tag) {
			t.Errorf("%s and %s have the same title", l.code, o)
		}
		titles[title] = l.code
		if c := one(page, `<link rel="canonical" href="([^"]+)">`); c != "http://example.com"+want.path() {
			t.Errorf("%s: canonical %s", l.code, c)
		}
		if one(page, `<meta property="og:title" content="([^"]+)">`) != title || !strings.HasPrefix(one(page, `<meta property="og:image" content="([^"]+)">`), "http://example.com/static/og.png") {
			t.Errorf("%s: preview", l.code)
		}
		if !json.Valid([]byte(regexp.MustCompile(`(?s)<script type="application/ld\+json">(.*?)</script>`).FindStringSubmatch(page)[1])) || !json.Valid([]byte(regexp.MustCompile(`(?s)id="words">(.*?)</script>`).FindStringSubmatch(page)[1])) {
			t.Errorf("%s: data is not JSON", l.code)
		}
		if n := strings.Count(page, "<script>"); strings.Count(w.Header().Get("Content-Security-Policy"), "'sha256-") != n {
			t.Errorf("%s: a script without its hash", l.code)
		}
		if n := strings.Count(page, `aria-current="true"`); n != 1 {
			t.Errorf("%s: %d languages marked in the menu", l.code, n)
		}
		found := strings.Join(alternate.FindAllString(page, -1), "")
		if links == "" {
			links = found
		} else if links != found {
			t.Errorf("%s names other pages than the first one", l.code)
		}
	}
	tags := map[string]bool{}
	for _, m := range alternate.FindAllStringSubmatch(links, -1) {
		if tags[m[1]] {
			t.Errorf("hreflang %s twice", m[1])
		}
		tags[m[1]] = true
		if m[2] != "/" && seen[m[2]] == "" {
			t.Errorf("hreflang %s leads to %s, which is not there", m[1], m[2])
		}
	}
	for _, x := range []string{"x-default", "en", "tr", "de", "de-CH", "pt", "pt-BR", "es", "es-MX", "zh-Hans", "sr", "sr-Latn-ME"} {
		if !tags[x] {
			t.Errorf("no hreflang %s", x)
		}
	}
	m := get("/sitemap.xml").Body.String()
	if strings.Count(m, "<loc>") != len(tags)-1 || !strings.Contains(m, "<loc>http://example.com/tr</loc>") || strings.Contains(m, "de-formal") {
		t.Errorf("sitemap: %d pages for %d languages", strings.Count(m, "<loc>"), len(tags)-1)
	}
	if b := get("/robots.txt").Body.String(); !strings.Contains(b, "Sitemap: http://example.com/sitemap.xml") || strings.Contains(b, "Disallow") {
		t.Error("robots.txt", b)
	}
}

// "/" speaks the visitor's language, and English to whoever names none.
func TestLandingPicksTheLanguage(t *testing.T) {
	_, get := landingServer(t)
	for _, x := range [][4]string{ // path, Accept-Language, cookie, language
		{"/", "", "", "en"}, {"/", "tr-TR,tr;q=0.9,en;q=0.8", "", "tr"}, {"/", "de-LI, en;q=0.5", "", "de_DE"}, {"/", "pt-BR", "", "pt_BR"}, {"/", "pt", "", "pt_PT"},
		{"/", "en;q=0.3, fr-CA;q=0.9", "", "fr_CA"}, {"/", "zh-Hant-TW", "", "zh_CN"}, {"/", "no", "", "nb_NO"}, {"/", "ar, he;q=0.9, it;q=0.2", "", "it_IT"}, {"/", "xx-YY", "", "en"}, {"/", "tr;q=0", "", "en"},
		{"/", "de", "tr", "tr"}, {"/", "de", "<script>", "de_DE"}, {"/?lang=ja", "de", "tr", "ja"}, {"/tr", "de", "de_DE", "tr"}, {"/en", "tr", "tr", "en"}, {"/welcome", "es-CO", "", "es_CO"}, {"/de-formal", "", "", "de_DE_formal"},
	} {
		w := get(x[0], "Accept-Language", x[1], "Cookie", "purjam-lang="+x[2])
		if !strings.Contains(w.Body.String(), `data-code="`+x[3]+`">`) {
			t.Errorf("%v: %.80s", x, w.Body.String())
		}
		if own := x[0] != "/" && x[0] != "/?lang=ja" && x[0] != "/welcome"; own == strings.Contains(w.Header().Get("Vary"), "Accept-Language") {
			t.Errorf("%v: Vary %q", x, w.Header().Get("Vary"))
		}
	}
}
