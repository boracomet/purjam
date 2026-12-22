package main

// Published sections and shared files.
//
// A section can be published as a read-only web page at /p/<slug>. The link
// is temporary (1, 7 or 30 days) and may carry a password, kept as a bcrypt
// hash. The page always shows the section as it is now, read from the live
// board. Files of any kind can be dropped on a canvas as file cards; they are
// stored apart from images and always served as downloads, never rendered.

import (
	"crypto/hmac"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

type Publish struct {
	Slug    string `json:"slug"`
	Canvas  string `json:"canvas"`
	Section string `json:"section"`
	Hash    string `json:"hash,omitempty"`
	Key     string `json:"key"` // given to a viewer who passed the password; opens the files
	By      string `json:"by"`
	Time    int64  `json:"time"`
	Exp     int64  `json:"exp"`
}

var (
	pubMu     sync.Mutex
	publishes []*Publish
	fileName  = regexp.MustCompile(`^[a-f0-9][a-f0-9-]{15,40}(\.[a-z0-9]{1,8})?$`)
)

func loadPublishes() {
	if raw, ok := readStore("publishes", "publish.json"); ok {
		json.Unmarshal(raw, &publishes)
	}
}

// savePublishes drops expired links and writes the rest. Call with pubMu held.
func savePublishes() {
	now := nowMs()
	keep := publishes[:0]
	for _, p := range publishes {
		if p.Exp > now {
			keep = append(keep, p)
		}
	}
	publishes = keep
	raw, _ := json.Marshal(publishes)
	dbPut("publishes", raw)
}

func hexToken(n int) string {
	b := make([]byte, n)
	rand.Read(b)
	return hex.EncodeToString(b)
}

func findPublish(slug string) *Publish {
	for _, p := range publishes {
		if p.Slug == slug && p.Exp > nowMs() {
			return p
		}
	}
	return nil
}

func publishFor(canvas, section string) *Publish {
	for _, p := range publishes {
		if p.Canvas == canvas && p.Section == section && p.Exp > nowMs() {
			return p
		}
	}
	return nil
}

// sectionAccess checks the canvas token and that the section exists.
func sectionAccess(c *gin.Context, canvas, token, section string) bool {
	uid := userID(c)
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(canvas)
	if cv == nil || !allowed(cv, token, uid, "share") || cv.veilFor(roleOf(cv, uid)).hides(section) {
		c.JSON(403, gin.H{"error": "Bu canvasa erişimin yok"})
		return false
	}
	for _, k := range cv.Board.Cards {
		if k.ID == section && k.Kind == "section" {
			if cv.veilFor(anyRole).hides(section) {
				c.JSON(400, gin.H{"error": "Bu bölüm bazı rollerden gizli; yayınlamak için önce gizlemeyi kaldır"})
				return false
			}
			return true
		}
	}
	c.JSON(404, gin.H{"error": "Bölüm bulunamadı"})
	return false
}

func publishInfo(p *Publish) gin.H {
	if p == nil {
		return gin.H{"published": false}
	}
	return gin.H{"published": true, "slug": p.Slug, "exp": p.Exp, "password": p.Hash != ""}
}

func makePublish(c *gin.Context) {
	var req struct {
		Canvas, Token, Section, Password string
		Days                             int
		Stop, Status                     bool
	}
	if c.ShouldBindJSON(&req) != nil || !sectionAccess(c, req.Canvas, req.Token, req.Section) {
		if !c.Writer.Written() {
			c.JSON(400, gin.H{"error": "Geçersiz istek"})
		}
		return
	}
	pubMu.Lock()
	defer pubMu.Unlock()
	old := publishFor(req.Canvas, req.Section)
	if req.Status {
		c.JSON(200, publishInfo(old))
		return
	}
	if old != nil {
		old.Exp = 0 // a new publish or a stop replaces the old link
	}
	if req.Stop {
		savePublishes()
		c.JSON(200, publishInfo(nil))
		return
	}
	days := map[int]int{1: 1, 7: 7, 30: 30}[req.Days]
	if days == 0 {
		days = 7
	}
	p := &Publish{Slug: hexToken(8), Canvas: req.Canvas, Section: req.Section, Key: hexToken(16), Time: nowMs(),
		Exp: time.Now().Add(time.Duration(days) * 24 * time.Hour).UnixMilli()}
	if u := currentUser(c); u != nil {
		p.By = u.Name
	}
	if pw := strings.TrimSpace(req.Password); pw != "" {
		if len(pw) > 72 {
			c.JSON(400, gin.H{"error": "Şifre en çok 72 karakter"})
			return
		}
		h, err := bcrypt.GenerateFromPassword([]byte(pw), bcrypt.DefaultCost)
		if err != nil {
			c.JSON(500, gin.H{"error": "Şifre kaydedilemedi"})
			return
		}
		p.Hash = string(h)
	}
	publishes = append(publishes, p)
	savePublishes()
	c.JSON(200, publishInfo(p))
}

// inSection says whether a card's top-left corner lies in the section, as
// the canvas does when a section moves its cards.
func inSection(k, s *Card) bool {
	return k != s && k.Kind != "section" && k.Kind != "chat" && !k.Hidden && k.Page == s.Page && k.X >= s.X && k.X < s.X+s.W && k.Y >= s.Y && k.Y < s.Y+s.H
}

// viewPublish returns the section as it is now, once the password matches.
func viewPublish(c *gin.Context) {
	var req struct{ Password string }
	c.ShouldBindJSON(&req)
	pubMu.Lock()
	p := findPublish(c.Param("slug"))
	var cp Publish
	if p != nil {
		cp = *p
	}
	pubMu.Unlock()
	if p == nil {
		c.JSON(404, gin.H{"error": "Bu bağlantının süresi dolmuş ya da yayından kaldırılmış"})
		return
	}
	if cp.Hash != "" {
		if req.Password == "" {
			c.JSON(401, gin.H{"needPassword": true})
			return
		}
		key := cp.Slug + "|" + clientIP(c)
		if no, wait := limitPubPass.blocked(key); no {
			tooMany(c, wait)
			return
		}
		if bcrypt.CompareHashAndPassword([]byte(cp.Hash), []byte(req.Password)) != nil {
			limitPubPass.allow(key) // only wrong ones count
			time.Sleep(400 * time.Millisecond)
			c.JSON(401, gin.H{"needPassword": true, "error": "Şifre yanlış"})
			return
		}
	}
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(cp.Canvas)
	var sec *Card
	if cv != nil {
		for _, k := range cv.Board.Cards {
			if k.ID == cp.Section {
				sec = k
			}
		}
	}
	var v *veil // what is hidden from any role is never on a public page
	if cv != nil {
		v = cv.veilFor(anyRole)
	}
	if sec == nil || v.hides(sec.ID) {
		c.JSON(404, gin.H{"error": "Bu bölüm artık yok"})
		return
	}
	cards := []gin.H{}
	ids := map[string]bool{}
	for _, k := range cv.Board.Cards {
		if !inSection(k, sec) || v.hides(k.ID) {
			continue
		}
		ids[k.ID] = true
		cards = append(cards, gin.H{"id": k.ID, "title": k.Title, "body": k.Body, "tasks": k.Tasks, "done": k.Done,
			"x": k.X - sec.X, "y": k.Y - sec.Y, "w": k.W, "h": k.H, "color": k.Color, "kind": k.Kind, "shape": k.Shape,
			"image": pubMedia(k.Image, cp), "gif": k.Gif, "credit": k.Credit, "blocks": k.Blocks, "cols": k.Cols, "cal": k.Cal,
			"file": pubMedia(k.File, cp), "size": k.Size, "finished": k.Finished, "due": k.Due, "minutes": k.Minutes, "author": k.Author})
	}
	links := []*Link{}
	for _, l := range cv.Board.Links {
		if ids[l.From] && ids[l.To] {
			links = append(links, l)
		}
	}
	c.JSON(200, gin.H{"title": sec.Title, "w": sec.W, "h": sec.H, "color": sec.Color, "canvas": cv.Name,
		"exp": cp.Exp, "by": cp.By, "cards": cards, "links": links})
}

// pubMedia turns a private upload path into a link the public page can open.
func pubMedia(u string, p Publish) string {
	if u == "" {
		return ""
	}
	for _, pre := range []string{"/uploads/", "/files/"} {
		if strings.HasPrefix(u, pre) {
			return "/api/p/" + p.Slug + "/media/" + strings.TrimPrefix(pre, "/") + strings.TrimPrefix(u, pre) + "?k=" + p.Key
		}
	}
	return u // a GIF host link is public already
}

// publishMedia serves an image or file of a published section, and only one
// that a card of that section really uses.
func publishMedia(c *gin.Context) {
	dir, name := c.Param("dir"), c.Param("name")
	pubMu.Lock()
	p := findPublish(c.Param("slug"))
	ok := p != nil && p.Key != "" && hmac.Equal([]byte(c.Query("k")), []byte(p.Key))
	var cp Publish
	if ok {
		cp = *p
	}
	pubMu.Unlock()
	if !ok || !fileName.MatchString(name) || (dir != "uploads" && dir != "files") {
		c.Status(404)
		return
	}
	want := "/" + dir + "/" + name
	used, ctype := false, ""
	var title string
	mu.Lock()
	if cv := findCanvas(cp.Canvas); cv != nil {
		v := cv.veilFor(anyRole)
		var sec *Card
		for _, k := range cv.Board.Cards {
			if k.ID == cp.Section {
				sec = k
			}
		}
		for _, k := range cv.Board.Cards {
			if sec != nil && !v.hides(sec.ID) && !v.hides(k.ID) && inSection(k, sec) && (k.Image == want || k.File == want) {
				used, title, ctype = true, k.Title, mediaType(k.Kind, want)
			}
		}
	}
	mu.Unlock()
	if !used {
		c.Status(404)
		return
	}
	if dir == "files" && ctype != "" {
		playFile(c, name, ctype)
		return
	}
	if dir == "files" {
		sendFile(c, "files/"+name, title)
		return
	}
	serveImage(c, name)
}

// playFile serves a stored file to a player in the page.
func playFile(c *gin.Context, name, ctype string) {
	if ctype == "application/pdf" { // the browser's own PDF viewer does not start in a sandbox; it runs apart from the page anyway
		c.Header("Content-Security-Policy", "frame-ancestors 'self'")
		c.Header("X-Frame-Options", "SAMEORIGIN")
	} else {
		c.Header("Content-Security-Policy", "sandbox")
	}
	serveBlob(c, "files/"+name, ctype, "private, max-age=86400")
}

// sendFile serves a stored file as a download, whatever is inside it.
func sendFile(c *gin.Context, key, title string) {
	if title == "" {
		title = path.Base(key)
	}
	c.Header("Content-Security-Policy", "sandbox")
	c.Header("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": title}))
	serveBlob(c, key, "application/octet-stream", "private, no-cache")
}

// serveImage serves an uploaded image (only the four image types are ever
// stored under uploads/).
func serveImage(c *gin.Context, name string) {
	if !fileName.MatchString(name) {
		c.Status(404)
		return
	}
	ct := map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}[path.Ext(name)]
	if ct == "" {
		ct = "application/octet-stream"
	}
	serveBlob(c, "uploads/"+name, ct, "private, max-age=86400, immutable")
}

// serveBlob streams a stored file from disk or the bucket.
func serveBlob(c *gin.Context, key, ctype, cache string) {
	if s, ok := blobs.(*s3Blobs); ok && byteRange.MatchString(c.GetHeader("Range")) && s.serveRange(c, key, ctype, cache) {
		return
	}
	r, size, mod, err := blobs.Get(key)
	if err != nil {
		c.Status(404)
		return
	}
	defer r.Close()
	c.Header("X-Content-Type-Options", "nosniff")
	c.Header("Cache-Control", cache)
	if rs, ok := r.(io.ReadSeeker); ok {
		c.Header("Content-Type", ctype)
		http.ServeContent(c.Writer, c.Request, "", mod, rs)
		return
	}
	if !mod.IsZero() {
		c.Header("Last-Modified", mod.UTC().Format(http.TimeFormat))
	}
	c.DataFromReader(200, size, ctype, r, nil)
}

var bigUploads = make(chan struct{}, 3)

// uploadFile stores any file for a file card (up to 25 MB, a video 50 MB).
func uploadFile(c *gin.Context) {
	uid := userID(c)
	mu.Lock()
	cv := findCanvas(c.Param("id"))
	ok := cv != nil && allowed(cv, c.Query("token"), uid, "files")
	owner := ""
	if ok {
		owner = cv.Owner
	}
	mu.Unlock()
	if !ok {
		c.JSON(403, gin.H{"error": "Bu canvasa yükleme izni yok"})
		return
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxVideo+8192)
	fh, err := c.FormFile("file")
	if err != nil {
		c.JSON(400, gin.H{"error": "Dosya çok büyük ya da okunamadı (en çok 25 MB, video 50 MB)"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": "Dosya okunamadı"})
		return
	}
	defer f.Close()
	ext := strings.ToLower(filepath.Ext(fh.Filename))
	if !regexp.MustCompile(`^\.[a-z0-9]{1,8}$`).MatchString(ext) {
		ext = ""
	}
	limit := int64(maxFile)
	if videoExt[ext] != "" {
		limit = maxVideo
	}
	if fh.Size > maxFile { // held in memory while it is stored: a few at a time
		bigUploads <- struct{}{}
		defer func() { <-bigUploads }()
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil || int64(len(data)) > limit {
		c.JSON(400, gin.H{"error": "Dosya çok büyük ya da okunamadı (en çok 25 MB, video 50 MB)"})
		return
	}
	if ok, wait := limitBytes.allowN(clientIP(c), float64(len(data))); !ok {
		tooMany(c, wait)
		return
	}
	if !roomFor(owner, int64(len(data))) {
		storageFull(c)
		return
	}
	name := hexToken(12) + ext
	if err := blobs.Put("files/"+name, data, "application/octet-stream"); err != nil {
		log.Printf("dosya kaydedilemedi: %v", err)
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	rememberBlob("files/" + name)
	statCount(uid, "file", 1)
	statCount(uid, "bytes", int64(len(data)))
	c.JSON(200, gin.H{"url": "/files/" + name, "size": len(data), "name": cut(fh.Filename, 120)})
}

// serveCanvasFile lets people on the canvas download a file card's file.
func serveCanvasFile(c *gin.Context) {
	name := c.Param("name")
	if !fileName.MatchString(name) {
		c.Status(404)
		return
	}
	want := "/files/" + name
	mu.Lock()
	title, ctype := playable(want)
	mu.Unlock()
	if ctype != "" && c.Query("dl") == "" { // a video, a sound or a record plays in the page
		playFile(c, name, ctype)
		return
	}
	sendFile(c, "files/"+name, title)
}

func publishPage(static fs.FS) gin.HandlerFunc {
	return func(c *gin.Context) {
		page, err := fs.ReadFile(static, "page.html")
		if err != nil {
			c.Status(404)
			return
		}
		c.Header("Cache-Control", "no-cache")
		setCSP(c, page, "*")
		c.Data(200, "text/html; charset=utf-8", assetVersions(page))
	}
}
