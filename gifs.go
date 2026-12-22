package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// The GIF library. Tenor's public API was shut down on 30 June 2026, so the
// search goes to GIPHY (GIPHY_API_KEY) or KLIPY (KLIPY_API_KEY), through this
// server so the key never reaches the browser. Without a key there is still
// "my library": GIFs uploaded here and GIFs used before.

type Gif struct {
	URL    string  `json:"url"`
	Still  string  `json:"still,omitempty"`
	W      float64 `json:"w"`
	H      float64 `json:"h"`
	Title  string  `json:"title,omitempty"`
	Credit string  `json:"credit,omitempty"` // licence line, for Openverse results
	Time   int64   `json:"time,omitempty"`
	By     string  `json:"by,omitempty"` // the account that used it
}

var (
	gifMu     sync.Mutex
	gifRecent []Gif
	gifHTTP   = &http.Client{Timeout: 8 * time.Second}
)

// Media hosts a card may show a GIF from, besides this server's uploads.
var gifHosts = []string{"giphy.com", "klipy.com", "klipy.co", "tenor.com", "upload.wikimedia.org", "staticflickr.com", "images.unsplash.com"}

func allowedMedia(u string) bool {
	if strings.HasPrefix(u, "/uploads/") {
		return !strings.Contains(u, "..") && !strings.ContainsAny(u, "?#\\")
	}
	p, err := url.Parse(u)
	if err != nil || p.Scheme != "https" || len(u) > 600 {
		return false
	}
	h := strings.ToLower(p.Hostname())
	for _, d := range gifHosts {
		if h == d || strings.HasSuffix(h, "."+d) {
			return true
		}
	}
	return false
}

func loadGifs() {
	if raw, ok := readStore("gifs", "gifs.json"); ok {
		json.Unmarshal(raw, &gifRecent)
	}
}

// gifProvider picks GIPHY first: from GIPHY_API_KEY, or from data/giphy.key
// so the key need not be typed at every start. KLIPY stays as a fallback.
func gifProvider() (string, string) {
	if k := os.Getenv("GIPHY_API_KEY"); k != "" {
		return "giphy", k
	}
	if raw, err := os.ReadFile(filepath.Join(dataDir, "giphy.key")); err == nil {
		if k := strings.TrimSpace(string(raw)); k != "" {
			return "giphy", k
		}
	}
	if k := os.Getenv("KLIPY_API_KEY"); k != "" {
		return "klipy", k
	}
	return "", ""
}

func num(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case string:
		f, _ := strconv.ParseFloat(x, 64)
		return f
	}
	return 0
}

func str(v any) string { s, _ := v.(string); return s }

func dig(v any, keys ...string) any {
	for _, k := range keys {
		m, ok := v.(map[string]any)
		if !ok {
			return nil
		}
		v = m[k]
	}
	return v
}

func searchGifs(c *gin.Context) {
	prov, key := gifProvider()
	q := strings.TrimSpace(c.Query("q"))
	pos, _ := strconv.Atoi(c.Query("pos"))
	if prov == "" {
		openverseGifs(c, q, pos)
		return
	}
	var api string
	switch prov {
	case "giphy":
		v := url.Values{"api_key": {key}, "limit": {"24"}, "offset": {strconv.Itoa(pos)}, "rating": {"pg-13"}, "bundle": {"messaging_non_clips"}}
		api = "https://api.giphy.com/v1/gifs/trending?" + v.Encode()
		if q != "" {
			v.Set("q", q)
			v.Set("lang", "tr")
			api = "https://api.giphy.com/v1/gifs/search?" + v.Encode()
		}
	case "klipy":
		v := url.Values{"page": {strconv.Itoa(pos/24 + 1)}, "per_page": {"24"}, "customer_id": {"adhd-canvas"}, "locale": {"tr"}, "content_filter": {"medium"}}
		api = "https://api.klipy.com/api/v1/" + url.PathEscape(key) + "/gifs/trending?" + v.Encode()
		if q != "" {
			v.Set("q", q)
			api = "https://api.klipy.com/api/v1/" + url.PathEscape(key) + "/gifs/search?" + v.Encode()
		}
	}
	resp, err := gifHTTP.Get(api)
	if err != nil {
		c.JSON(502, gin.H{"error": "GIF servisine ulaşılamadı"})
		return
	}
	defer resp.Body.Close()
	var raw map[string]any
	if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&raw) != nil {
		c.JSON(502, gin.H{"error": "GIF servisi yanıt vermedi (anahtar doğru mu?)"})
		return
	}
	items := []Gif{}
	switch prov {
	case "giphy":
		list, _ := raw["data"].([]any)
		for _, it := range list {
			fw := dig(it, "images", "fixed_width")
			g := Gif{URL: str(dig(fw, "url")), Still: str(dig(it, "images", "fixed_width_still", "url")), W: num(dig(fw, "width")), H: num(dig(fw, "height")), Title: str(dig(it, "title"))}
			if allowedMedia(g.URL) {
				items = append(items, g)
			}
		}
	case "klipy":
		list, _ := dig(raw, "data", "data").([]any)
		for _, it := range list {
			md := dig(it, "file", "md", "gif")
			if md == nil {
				md = dig(it, "file", "sm", "gif")
			}
			g := Gif{URL: str(dig(md, "url")), Still: str(dig(it, "file", "sm", "jpg", "url")), W: num(dig(md, "width")), H: num(dig(md, "height")), Title: str(dig(it, "title"))}
			if allowedMedia(g.URL) {
				items = append(items, g)
			}
		}
	}
	c.JSON(200, gin.H{"provider": prov, "items": items, "next": pos + len(items)})
}

// gifLibrary lists GIFs used before and GIF files uploaded here.
func gifLibrary(c *gin.Context) {
	// Each account sees the GIFs it used, and uploaded GIFs on its own canvases.
	uid := userID(c)
	gifMu.Lock()
	out := []Gif{}
	for _, g := range gifRecent {
		if uid != "" && g.By == uid {
			out = append(out, g)
		}
	}
	gifMu.Unlock()
	seen := map[string]bool{}
	for _, g := range out {
		seen[g.URL] = true
	}
	mine := map[string]bool{}
	mu.Lock()
	for _, cv := range canvases {
		if role := roleOf(cv, uid); visible(cv, uid) && (role == roleOwner || (role != "" && cv.PassHash == "")) {
			v := cv.veilFor(role)
			for _, k := range cv.Board.Cards {
				if !v.hides(k.ID) {
					mine[k.Image] = true
				}
			}
		}
	}
	mu.Unlock()
	fs := []blobInfo{}
	for _, x := range blobs.List("uploads") {
		if strings.HasSuffix(x.Name, ".gif") && mine["/uploads/"+x.Name] {
			fs = append(fs, x)
		}
	}
	sort.Slice(fs, func(i, j int) bool { return fs[i].Time > fs[j].Time })
	for _, x := range fs {
		u := "/uploads/" + x.Name
		if !seen[u] {
			out = append(out, Gif{URL: u, Time: x.Time})
		}
	}
	prov, _ := gifProvider()
	c.JSON(200, gin.H{"provider": prov, "items": out})
}

func useGif(c *gin.Context) {
	var g Gif
	if c.ShouldBindJSON(&g) != nil || !allowedMedia(g.URL) || (g.Still != "" && !allowedMedia(g.Still)) {
		c.JSON(400, gin.H{"error": "Bu GIF eklenemez"})
		return
	}
	g.Title, g.Time, g.By = cut(g.Title, 80), nowMs(), userID(c)
	gifMu.Lock()
	keep := []Gif{g}
	for _, x := range gifRecent {
		if !(x.URL == g.URL && x.By == g.By) && len(keep) < 600 {
			keep = append(keep, x)
		}
	}
	gifRecent = keep
	raw, _ := json.Marshal(gifRecent)
	gifMu.Unlock()
	dbPut("gifs", raw)
	c.JSON(200, gin.H{"ok": true})
}

// openverseGifs is the keyless fallback: Openverse (openverse.org) indexes
// Creative Commons images, GIFs among them. Big files are skipped so the canvas
// stays light, and each result carries its licence line.
func openverseGifs(c *gin.Context, q string, pos int) {
	if q == "" {
		q = "animation"
	}
	page := pos/20 + 1
	v := url.Values{"q": {q}, "extension": {"gif"}, "page_size": {"20"}, "page": {strconv.Itoa(page)}, "mature": {"false"}}
	req, _ := http.NewRequest("GET", "https://api.openverse.org/v1/images/?"+v.Encode(), nil)
	req.Header.Set("User-Agent", "adhd-canvas/1.0")
	resp, err := gifHTTP.Do(req)
	if err != nil {
		c.JSON(502, gin.H{"error": "GIF servisine ulaşılamadı"})
		return
	}
	defer resp.Body.Close()
	var raw map[string]any
	if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&raw) != nil {
		c.JSON(200, gin.H{"provider": "openverse", "items": []Gif{}, "next": pos})
		return
	}
	items := []Gif{}
	list, _ := raw["results"].([]any)
	for _, it := range list {
		size := num(dig(it, "filesize"))
		g := Gif{URL: str(dig(it, "url")), W: num(dig(it, "width")), H: num(dig(it, "height")), Title: cut(str(dig(it, "title")), 80)}
		lic := strings.ToUpper(str(dig(it, "license")))
		if lic != "" {
			g.Credit = cut(strings.TrimSpace(str(dig(it, "creator"))+" · CC "+lic+" "+str(dig(it, "license_version"))), 120)
		}
		if allowedMedia(g.URL) && (size == 0 || size < 6<<20) {
			items = append(items, g)
		}
	}
	c.JSON(200, gin.H{"provider": "openverse", "items": items, "next": page * 20})
}
