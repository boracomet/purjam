package main

import (
	"encoding/json"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Photo search. It asks Unsplash with the key from the admin panel,
// UNSPLASH_ACCESS_KEY or data/unsplash.key, else with the built-in one, through
// this server so the key never reaches the browser. When Unsplash refuses, or the
// hour's requests are used up, it asks Openverse, which needs no key. As Unsplash asks, photos are shown from
// its own addresses, with the photographer's name, and it is told when one is used.

type Photo struct {
	URL    string  `json:"url"`
	Thumb  string  `json:"thumb"`
	W      float64 `json:"w"`
	H      float64 `json:"h"`
	Title  string  `json:"title,omitempty"`
	Credit string  `json:"credit,omitempty"`
	By     string  `json:"by,omitempty"`   // the photographer's page
	Used   string  `json:"used,omitempty"` // what to tell Unsplash when it is used
}

type photoPage struct {
	Provider string  `json:"provider"`
	Items    []Photo `json:"items"`
	More     bool    `json:"more"`
	at       time.Time
}

// builtinUnsplashKey makes photo search work out of the box.
const builtinUnsplashKey = "8672af113b0a8573edae3aa3713886265d9bb741d707f6c01a486cde8c278980"

const photoKeep = time.Hour // a demo key has 50 requests an hour, so answers are kept

var (
	unsplashAPI  = "https://api.unsplash.com" // tests point these elsewhere
	openverseAPI = "https://api.openverse.org"
	photoMu      sync.Mutex
	photoCache   = map[string]*photoPage{}
	unsplashRest time.Time // out of requests until then
)

func unsplashKey() string {
	if k := conf().UnsplashKey; k != "" {
		return k
	}
	raw, _ := os.ReadFile(filepath.Join(dataDir, "unsplash.key"))
	if k := strings.TrimSpace(string(raw)); k != "" {
		return k
	}
	return builtinUnsplashKey
}

func searchPhotos(c *gin.Context) {
	q := cut(strings.Join(strings.Fields(c.Query("q")), " "), 80)
	page, _ := strconv.Atoi(c.Query("page"))
	page = clampInt(page, 1, 20)
	key := unsplashKey()
	photoMu.Lock()
	if time.Now().Before(unsplashRest) {
		key = ""
	}
	id := strconv.Itoa(page) + "|" + strconv.FormatBool(key != "") + "|" + strings.ToLower(q)
	kept := photoCache[id]
	photoMu.Unlock()
	if kept != nil && time.Since(kept.at) < photoKeep {
		c.JSON(200, kept)
		return
	}
	if ok, wait := limitPhotos.allow(clientIP(c)); !ok {
		tooMany(c, wait)
		return
	}
	var out *photoPage
	if key != "" {
		out = unsplashPhotos(key, q, page)
	}
	if out == nil {
		out = openversePhotos(q, page)
	}
	if out == nil {
		c.JSON(502, gin.H{"error": "Fotoğraf servisine ulaşılamadı"})
		return
	}
	out.at = time.Now()
	photoMu.Lock()
	if out.Provider == "openverse" { // asked in Unsplash's place: do not keep it as Unsplash's answer
		id = strconv.Itoa(page) + "|false|" + strings.ToLower(q)
	}
	if len(photoCache) >= 400 {
		for k, p := range photoCache {
			if time.Since(p.at) > photoKeep || len(photoCache) >= 400 {
				delete(photoCache, k)
			}
		}
	}
	photoCache[id] = out
	photoMu.Unlock()
	c.JSON(200, out)
}

func askUnsplash(key, u string) (*http.Response, error) {
	req, err := http.NewRequest("GET", u, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Client-ID "+key)
	req.Header.Set("Accept-Version", "v1")
	return gifHTTP.Do(req)
}

// unsplashPhotos gives nil when Unsplash cannot answer.
func unsplashPhotos(key, q string, page int) *photoPage {
	v := url.Values{"page": {strconv.Itoa(page)}, "per_page": {"24"}}
	u := unsplashAPI + "/photos?" + v.Encode()
	if q != "" {
		v.Set("query", q)
		v.Set("content_filter", "high")
		u = unsplashAPI + "/search/photos?" + v.Encode()
	}
	resp, err := askUnsplash(key, u)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != 200 {
		if resp.StatusCode == 403 || resp.StatusCode == 429 || resp.StatusCode == 401 {
			photoMu.Lock()
			unsplashRest = time.Now().Add(10 * time.Minute)
			photoMu.Unlock()
		}
		return nil
	}
	var raw any
	if json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 4<<20)).Decode(&raw) != nil {
		return nil
	}
	list, ok := raw.([]any)
	if !ok {
		list, _ = dig(raw, "results").([]any)
	}
	out := &photoPage{Provider: "unsplash", Items: []Photo{}, More: len(list) == 24}
	for _, it := range list {
		name := str(dig(it, "user", "name"))
		p := Photo{URL: str(dig(it, "urls", "regular")), Thumb: str(dig(it, "urls", "small")), W: num(dig(it, "width")), H: num(dig(it, "height")),
			Title: cut(str(dig(it, "alt_description")), 80), Credit: cut(name, 80) + " · Unsplash", Used: str(dig(it, "links", "download_location"))}
		if by := str(dig(it, "user", "links", "html")); strings.HasPrefix(by, "https://unsplash.com/") {
			p.By = by + "?utm_source=purjam&utm_medium=referral"
		}
		if allowedMedia(p.URL) && allowedMedia(p.Thumb) {
			out.Items = append(out.Items, p)
		}
	}
	return out
}

func openversePhotos(q string, page int) *photoPage {
	if q == "" {
		q = "nature"
	}
	v := url.Values{"q": {q}, "page_size": {"20"}, "page": {strconv.Itoa(page)}, "mature": {"false"}, "category": {"photograph"}, "source": {"flickr"}, "license_type": {"commercial"}}
	req, _ := http.NewRequest("GET", openverseAPI+"/v1/images/?"+v.Encode(), nil)
	req.Header.Set("User-Agent", "purjam/1.0")
	resp, err := gifHTTP.Do(req)
	if err != nil {
		return nil
	}
	defer resp.Body.Close()
	var raw any
	if resp.StatusCode != 200 || json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 4<<20)).Decode(&raw) != nil {
		return nil
	}
	list, _ := dig(raw, "results").([]any)
	out := &photoPage{Provider: "openverse", Items: []Photo{}, More: len(list) == 20}
	for _, it := range list {
		p := Photo{URL: str(dig(it, "url")), W: num(dig(it, "width")), H: num(dig(it, "height")), Title: cut(str(dig(it, "title")), 80),
			Credit: cut(strings.TrimSpace(str(dig(it, "creator"))+" · CC "+strings.ToUpper(str(dig(it, "license")))+" "+str(dig(it, "license_version"))), 120)}
		if by := str(dig(it, "foreign_landing_url")); strings.HasPrefix(by, "https://") {
			p.By = by
		}
		p.Thumb = p.URL
		if t := strings.TrimSuffix(p.URL, "_b.jpg"); t != p.URL && strings.Contains(p.URL, ".staticflickr.com/") {
			p.Thumb = t + "_n.jpg" // the same photo, 320 wide
		}
		if allowedMedia(p.URL) {
			out.Items = append(out.Items, p)
		}
	}
	return out
}

// photoUsed tells Unsplash that someone put a photo on a canvas, as its rules ask.
func photoUsed(c *gin.Context) {
	var req struct {
		Used string `json:"used"`
	}
	c.ShouldBindJSON(&req)
	key := unsplashKey()
	if u, err := url.Parse(req.Used); key != "" && err == nil && len(req.Used) < 600 && strings.HasPrefix(req.Used, unsplashAPI+"/photos/") && u.User == nil && !strings.Contains(u.Path, "..") {
		go func() {
			if resp, err := askUnsplash(key, req.Used); err == nil {
				resp.Body.Close()
			}
		}()
	}
	c.JSON(200, gin.H{"ok": true})
}
