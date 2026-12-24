package main

import (
	"encoding/json"
	"encoding/xml"
	"html"
	"net/http"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// The landing page, written here in the visitor's language: static/landing.html
// with its {{ids}} filled from static/landing-text/<code>.json. Every language
// has an address of its own (/tr, /pt-br), so a search engine finds each one;
// "/" speaks the language the browser asks for and is the English page to a
// search engine.

const (
	landingDate  = "2026-12-24" // the page's last real change: for the sitemap and the film
	landingImage = "__ORIGIN__/static/og.png?v=3"
	landingFilm  = "__ORIGIN__/static/landing/purjam-ad.mp4"
)

type landingLang struct {
	code, native, english string
	tag                   string // for <html lang> and hreflang
	slug                  string // its address, "" for English
	of                    string // code of the page a search engine should list instead
	text                  map[string]string
}

func (l *landingLang) path() string { return "/" + l.slug }

// Codes whose language tag is not simply the code with a dash.
var langTags = map[string]string{
	"arg": "an", "bel": "be", "bre": "br", "hat": "ht", "hau": "ha", "ibo": "ig", "kin": "rw", "kir": "ky", "lin": "ln", "lug": "lg",
	"mlt": "mt", "mri": "mi", "oci": "oc", "roh": "rm", "sna": "sn", "srd": "sc", "tir": "ti", "tuk": "tk", "wol": "wo", "xho": "xh",
	"yor": "yo", "zul": "zu", "ca_valencia": "ca-ES-valencia", "de_DE_formal": "de-DE", "de_CH_informal": "de-CH", "nl_NL_formal": "nl-NL",
	"pt_PT_ao90": "pt-PT", "me_ME": "sr-Latn-ME", "zh_CN": "zh-Hans",
}

// Where a language has several pages, the one its bare code stands for.
var langMain = map[string]string{"de": "de_DE", "es": "es_ES", "fr": "fr_FR", "nl": "nl_NL", "pt": "pt_PT", "bn": "bn_BD", "sr": "sr_RS", "ca": "ca", "en": "en"}

// Pages that say nearly the same as another one, only more formally or in
// another spelling: they are there to be picked, a search lists the other.
var langOf = map[string][2]string{ // code: address, listed instead
	"de_DE_formal": {"de-formal", "de_DE"}, "de_CH_informal": {"de-ch-du", "de_CH"}, "nl_NL_formal": {"nl-formal", "nl_NL"}, "pt_PT_ao90": {"pt-ao90", "pt_PT"}, "ca_valencia": {"ca-valencia", "ca"},
}

// What browsers say for languages listed under another code.
var langAlias = map[string]string{"no": "nb_NO", "in": "id_ID", "fil": "tl", "ku": "kmr", "sr-latn": "bs_BA", "es-419": "es_MX", "es-us": "es_MX", "cnr": "me_ME"}

type landingPage struct {
	html  string
	langs []*landingLang // in the order of the menu
	by    map[string]*landingLang
	made  sync.Map // code: the page, still with __ORIGIN__
	menu  string
	links string // hreflang
}

var (
	shortName   = regexp.MustCompile(`(\p{Lu}{2})-(\p{L})`)
	landingID   = regexp.MustCompile(`\{\{(@?[\w.]+)\}\}`)
	langListRow = regexp.MustCompile(`\{ code: "([^"]+)", native: "([^"]+)", english: "([^"]+)"`)
)

// loadLanding reads the page and its texts; nil when they are not there.
var loadLanding = sync.OnceValue(func() *landingPage {
	raw, err := staticFS.ReadFile("static/landing.html")
	list, err2 := staticFS.ReadFile("static/langs.js")
	if err != nil || err2 != nil {
		return nil
	}
	p := &landingPage{html: string(raw), by: map[string]*landingLang{}}
	for _, m := range langListRow.FindAllStringSubmatch(string(list), -1) {
		l := &landingLang{code: m[1], native: m[2], english: m[3]}
		raw, err := staticFS.ReadFile("static/landing-text/" + l.code + ".json")
		if err != nil || json.Unmarshal(raw, &l.text) != nil {
			continue
		}
		if l.tag = langTags[l.code]; l.tag == "" {
			l.tag = strings.ReplaceAll(l.code, "_", "-")
		}
		p.langs = append(p.langs, l)
		p.by[l.code] = l
	}
	if p.by["en"] == nil {
		return nil
	}
	count := map[string]int{}
	for _, l := range p.langs {
		count[base(l.tag)]++
	}
	for _, l := range p.langs {
		b := base(l.tag)
		switch {
		case langOf[l.code][0] != "":
			l.slug, l.of = langOf[l.code][0], langOf[l.code][1]
		case l.code == "en":
		case count[b] == 1 || langMain[b] == l.code:
			l.slug = b
		default:
			l.slug = strings.ToLower(l.tag)
		}
	}
	var menu, links strings.Builder
	for _, l := range p.langs {
		href := l.path()
		if l.code == "en" {
			href = "/en" // "/" may answer in another language
		}
		menu.WriteString(`<li><a href="` + href + `" lang="` + l.tag + `" hreflang="` + l.tag + `" data-code="` + l.code + `"><span>` + html.EscapeString(l.native) + `</span><small lang="en">` + html.EscapeString(l.english) + `</small></a></li>`)
		if l.of == "" {
			links.WriteString(`<link rel="alternate" hreflang="` + l.hreflang() + `" href="__ORIGIN__` + l.path() + "\">\n  ")
		}
	}
	links.WriteString(`<link rel="alternate" hreflang="x-default" href="__ORIGIN__/">`)
	p.menu, p.links = menu.String(), links.String()
	return p
})

func base(tag string) string { b, _, _ := strings.Cut(tag, "-"); return strings.ToLower(b) }

// hreflang: the page a bare language code stands for serves everyone who
// speaks it, not one country.
func (l *landingLang) hreflang() string {
	if langMain[base(l.tag)] == l.code && l.code != "sr_RS" {
		return base(l.tag)
	}
	if l.slug == base(l.tag) && l.code != "zh_CN" {
		return l.slug
	}
	return l.tag
}

func (p *landingPage) say(l *landingLang, id string) string {
	if s := l.text[id]; s != "" {
		return s
	}
	return p.by["en"].text[id]
}

// in is the page in one language.
func (p *landingPage) in(l *landingLang) []byte {
	if b, ok := p.made.Load(l.code); ok {
		return b.([]byte)
	}
	canonical := "__ORIGIN__" + l.path()
	if l.of != "" && p.by[l.of] != nil {
		canonical = "__ORIGIN__" + p.by[l.of].path()
	}
	out := landingID.ReplaceAllStringFunc(p.html, func(m string) string {
		switch id := m[2 : len(m)-2]; id {
		case "@tag":
			return l.tag
		case "@code":
			return l.code
		case "@short":
			return strings.ToUpper(base(l.tag))
		case "@native":
			return html.EscapeString(l.native)
		case "@canonical":
			return canonical
		case "@image":
			return landingImage
		case "@locale":
			return ogLocale(l)
		case "@links":
			return p.links
		case "@menu":
			return strings.Replace(p.menu, `data-code="`+l.code+`"`, `data-code="`+l.code+`" aria-current="true"`, 1)
		case "@count":
			return strconv.Itoa(len(p.langs))
		case "@data":
			return p.data(l, canonical)
		case "@words":
			w := map[string]string{}
			for k, id := range map[string]string{"on": "listen.on", "off": "listen.off", "map": "map.all", "all": "bar.all", "next": "bar.next", "price": "nav.price", "stars": "stars", "film": "film.name", "close": "close"} {
				w[k] = p.say(l, id)
			}
			b, _ := json.Marshal(w)
			return string(b)
		default:
			s := p.say(l, id)
			if strings.HasSuffix(id, ".h") { // "AI-ul" stays on one line
				s = shortName.ReplaceAllString(s, "$1-\u2060$2")
			}
			return html.EscapeString(s)
		}
	})
	b := []byte(out)
	p.made.Store(l.code, b)
	return b
}

// ogLocale is language_TERRITORY, the only form link previews know.
func ogLocale(l *landingLang) string {
	if t := map[string]string{"en": "en_US", "tr": "tr_TR", "ja": "ja_JP", "fi": "fi_FI", "el": "el_GR", "uk": "uk_UA", "vi": "vi_VN", "ca": "ca_ES", "eu": "eu_ES", "et": "et_EE", "lv": "lv_LV", "hr": "hr_HR", "af": "af_ZA", "sq": "sq_AL", "hy": "hy_AM", "az": "az_AZ", "kk": "kk_KZ", "te": "te_IN", "kn": "kn_IN", "mr": "mr_IN", "gu": "gu_IN", "sw": "sw_KE", "tl": "tl_PH", "cy": "cy_GB", "ga": "ga_IE", "bel": "be_BY", "mn": "mn_MN"}[l.code]; t != "" {
		return t
	}
	if m := regexp.MustCompile(`^[a-z]{2}_[A-Z]{2}`).FindString(l.code); m != "" {
		return m
	}
	return strings.ReplaceAll(l.tag, "-", "_")
}

// data describes the page to search engines: the app, the film, the questions.
func (p *landingPage) data(l *landingLang, canonical string) string {
	type m = map[string]any
	org, faq := m{"@id": "__ORIGIN__/#org"}, []m{}
	for i := 1; p.say(l, "faq.q"+strconv.Itoa(i)) != ""; i++ {
		n := strconv.Itoa(i)
		faq = append(faq, m{"@type": "Question", "name": p.say(l, "faq.q"+n), "acceptedAnswer": m{"@type": "Answer", "text": p.say(l, "faq.a"+n)}})
	}
	b, _ := json.Marshal(m{"@context": "https://schema.org", "@graph": []m{
		{"@type": "Organization", "@id": "__ORIGIN__/#org", "name": "PurJam", "url": "__ORIGIN__/", "logo": "__ORIGIN__/static/favicon-512.png", "sameAs": []string{"https://github.com/" + githubRepo}},
		{"@type": "WebSite", "@id": "__ORIGIN__/#site", "name": "PurJam", "url": "__ORIGIN__/", "publisher": org},
		{"@type": "WebApplication", "@id": "__ORIGIN__/#app", "name": "PurJam", "url": canonical, "description": p.say(l, "meta.desc"), "image": landingImage, "inLanguage": l.tag, "applicationCategory": "ProductivityApplication", "operatingSystem": "Web", "browserRequirements": "JavaScript", "isAccessibleForFree": true, "offers": m{"@type": "Offer", "price": "0", "priceCurrency": "USD"}, "publisher": org},
		{"@type": "VideoObject", "name": p.say(l, "film.name"), "description": p.say(l, "film.p"), "thumbnailUrl": "__ORIGIN__/static/landing/world.webp", "contentUrl": landingFilm, "uploadDate": landingDate + "T00:00:00Z", "duration": "PT2M10S", "publisher": org},
		{"@type": "FAQPage", "url": canonical, "inLanguage": l.tag, "mainEntity": faq},
	}})
	return string(b)
}

// match finds the page for a language as a browser or an old link names it.
func (p *landingPage) match(tag string) *landingLang {
	tag = strings.ToLower(strings.ReplaceAll(strings.TrimSpace(tag), "_", "-"))
	if tag == "" {
		return nil
	}
	for _, l := range p.langs {
		if tag == strings.ToLower(strings.ReplaceAll(l.code, "_", "-")) || tag == l.slug {
			return l
		}
	}
	if l := p.by[langAlias[tag]]; l != nil {
		return l
	}
	for _, l := range p.langs {
		if l.of == "" && tag == strings.ToLower(l.tag) {
			return l
		}
	}
	if i := strings.LastIndex(tag, "-"); i > 0 { // zh-hans-cn, de-li: without the last part
		return p.match(tag[:i])
	}
	if l := p.by[langMain[tag]]; l != nil {
		return l
	}
	return nil
}

// visitor is the language for "/": what the address asks for, what this
// browser picked before (langs.js and landing.js leave it in a cookie), what
// it says it reads, or English.
func (p *landingPage) visitor(c *gin.Context) *landingLang {
	if l := p.match(c.Query("lang")); l != nil {
		return l
	}
	if v, err := c.Cookie("purjam-lang"); err == nil {
		if l := p.match(v); l != nil {
			return l
		}
	}
	type want struct {
		tag string
		q   float64
	}
	var wants []want
	for i, s := range strings.Split(c.GetHeader("Accept-Language"), ",") {
		tag, rest, _ := strings.Cut(s, ";")
		q := 1.0
		if v, ok := strings.CutPrefix(strings.TrimSpace(rest), "q="); ok {
			q, _ = strconv.ParseFloat(v, 64)
		}
		if q > 0 && i < 20 {
			wants = append(wants, want{tag, q})
		}
	}
	sort.SliceStable(wants, func(i, j int) bool { return wants[i].q > wants[j].q })
	for _, w := range wants {
		if l := p.match(w.tag); l != nil {
			return l
		}
	}
	return p.by["en"]
}

// show answers with the page in this language, or in the visitor's when nil.
func (p *landingPage) show(l *landingLang) gin.HandlerFunc {
	return func(c *gin.Context) {
		l := l
		if l == nil {
			l = p.visitor(c)
			c.Header("Vary", "Accept-Language, Cookie")
		}
		page := p.in(l)
		c.Header("Cache-Control", "no-cache")
		c.Header("Content-Language", l.tag)
		setCSP(c, page, "'none'")
		c.Data(http.StatusOK, "text/html; charset=utf-8", withOrigin(c, page))
	}
}

// landingRoutes opens every language's address, the sitemap and robots.txt.
func landingRoutes(r *gin.Engine) {
	robots := func(c *gin.Context) {
		// nothing is closed here: see searchable in links.go
		c.String(http.StatusOK, "User-agent: *\nAllow: /\n\nSitemap: %s/sitemap.xml\n", publicURL(c))
	}
	r.Match([]string{"GET", "HEAD"}, "/robots.txt", robots)
	p := loadLanding()
	if p == nil {
		return
	}
	for _, l := range p.langs {
		path := l.path()
		if l.code == "en" {
			path = "/en"
		}
		r.Match([]string{"GET", "HEAD"}, path, p.show(l))
	}
	r.Match([]string{"GET", "HEAD"}, "/welcome", p.show(nil))
	r.Match([]string{"GET", "HEAD"}, "/sitemap.xml", func(c *gin.Context) {
		c.Data(http.StatusOK, "application/xml; charset=utf-8", p.sitemap(publicURL(c)))
	})
}

// sitemap lists the pages a search should know. Which of them says the same in
// which language is in the pages themselves (hreflang).
func (p *landingPage) sitemap(origin string) []byte {
	type url struct {
		Loc     string `xml:"loc"`
		Lastmod string `xml:"lastmod"`
	}
	set := struct {
		XMLName xml.Name `xml:"urlset"`
		NS      string   `xml:"xmlns,attr"`
		URLs    []url    `xml:"url"`
	}{NS: "http://www.sitemaps.org/schemas/sitemap/0.9"}
	set.URLs = append(set.URLs, url{origin + "/", landingDate})
	for _, l := range p.langs {
		if l.of == "" && l.code != "en" {
			set.URLs = append(set.URLs, url{origin + l.path(), landingDate})
		}
	}
	b, _ := xml.MarshalIndent(set, "", " ")
	return append([]byte(xml.Header), b...)
}

// landingPath reports whether this is a landing page's address.
func landingPath(path string) bool {
	if path == "/en" {
		return true
	}
	if p := loadLanding(); p != nil && len(path) > 1 && len(path) < 16 {
		for _, l := range p.langs {
			if path == l.path() {
				return true
			}
		}
	}
	return false
}
