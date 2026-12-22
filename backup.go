package main

import (
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// Automatic backups: a copy of the canvases every hour into data/backups.
// The last 48 hours are kept whole, then one copy a day for 30 days. A canvas
// can be put back as it was in any of them ("yesterday's version").

var backupName = regexp.MustCompile(`^\d{4}-\d{2}-\d{2}_\d{2}(-\d{4}-(pre|del))?$`)

func backupDir() string { return filepath.Join(dataDir, "backups") }

func startBackups() {
	os.MkdirAll(backupDir(), 0o755)
	go func() {
		for {
			backupDesigns(nil) // first: a design is never newer than the canvases it goes with
			mu.Lock()
			backupNow("")
			mu.Unlock()
			pruneBackups()
			pruneDesigns()
			time.Sleep(time.Hour)
		}
	}()
}

// backupNow is called with mu held. An hourly copy is written once an hour;
// suffix "pre" writes one before a restore.
func backupNow(suffix string) string {
	name := time.Now().Format("2006-01-02_15")
	if suffix != "" {
		name += time.Now().Format("-0405") + "-" + suffix
	}
	path := filepath.Join(backupDir(), name+".json")
	if _, err := os.Stat(path); err == nil {
		return name
	}
	saveNow()
	raw, ok := dbGet("canvases")
	if !ok {
		return ""
	}
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		log.Printf("yedek yazılamadı: %v", err)
		return ""
	}
	return name
}

func pruneBackups() {
	files, _ := filepath.Glob(filepath.Join(backupDir(), "*.json"))
	sort.Strings(files)
	now := time.Now()
	seenDay := map[string]bool{}
	for i := len(files) - 1; i >= 0; i-- {
		base := strings.TrimSuffix(filepath.Base(files[i]), ".json")
		t, err := time.ParseInLocation("2006-01-02_15", base[:13], time.Local)
		if err != nil {
			continue
		}
		age := now.Sub(t)
		day := base[:10]
		switch {
		case age < 48*time.Hour:
		case age < 30*24*time.Hour && !seenDay[day]:
			seenDay[day] = true
		default:
			os.Remove(files[i])
			continue
		}
		if age >= 48*time.Hour {
			seenDay[day] = true
		}
	}
}

func readBackup(name string) (*saved, error) {
	raw, err := os.ReadFile(filepath.Join(backupDir(), name+".json"))
	if err != nil {
		return nil, err
	}
	var s saved
	return &s, json.Unmarshal(raw, &s)
}

// canvasFor finds the canvas of the request if the caller may see its history.
// restore asks for the right to bring an old version back, which takes seeing
// everything on it. Called with mu held; uid is read first.
func canvasFor(c *gin.Context, token, uid string, restore bool) *Canvas {
	cv := findCanvas(c.Param("id"))
	if cv == nil || !allowed(cv, token, uid, "history") || (restore && cv.veilFor(roleOf(cv, uid)) != nil) {
		return nil
	}
	return cv
}

func canvasHistory(c *gin.Context) {
	uid := userID(c)
	mu.Lock()
	cv := canvasFor(c, c.Query("token"), uid, false)
	mu.Unlock()
	if cv == nil {
		c.JSON(403, gin.H{"error": "Bu canvasa erişimin yok"})
		return
	}
	files, _ := filepath.Glob(filepath.Join(backupDir(), "*.json"))
	sort.Sort(sort.Reverse(sort.StringSlice(files)))
	type item struct {
		At    string `json:"at"`
		Time  int64  `json:"time"`
		Cards int    `json:"cards"`
		Pre   bool   `json:"pre"`
	}
	out := []item{}
	for _, f := range files {
		name := strings.TrimSuffix(filepath.Base(f), ".json")
		s, err := readBackup(name)
		if err != nil {
			continue
		}
		info, _ := os.Stat(f)
		for _, b := range s.Canvases {
			if b.ID == cv.ID && b.Board != nil {
				out = append(out, item{name, info.ModTime().UnixMilli(), len(b.Board.Cards), strings.HasSuffix(name, "-pre")})
			}
		}
		if len(out) >= 80 {
			break
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Time > out[j].Time })
	c.JSON(200, gin.H{"items": out})
}

func restoreCanvas(c *gin.Context) {
	var req struct {
		At    string `json:"at"`
		Token string `json:"token"`
	}
	if c.ShouldBindJSON(&req) != nil || !backupName.MatchString(req.At) {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	uid := userID(c)
	mu.Lock()
	was := canvasFor(c, req.Token, uid, true)
	mu.Unlock()
	if was == nil { // decide access before touching the backups
		c.JSON(403, gin.H{"error": "Bu canvasa erişimin yok"})
		return
	}
	s, err := readBackup(req.At)
	if err != nil {
		c.JSON(404, gin.H{"error": "Yedek bulunamadı"})
		return
	}
	backupDesigns(was)
	var pages []string
	defer func() { // after mu is let go
		restoreDesigns(c.Param("id"), pages, backupTime(filepath.Join(backupDir(), req.At+".json")))
	}()
	mu.Lock()
	defer mu.Unlock()
	cv := canvasFor(c, req.Token, uid, true)
	if cv == nil {
		c.JSON(403, gin.H{"error": "Bu canvasa erişimin yok"})
		return
	}
	var old *BoardState
	for _, b := range s.Canvases {
		if b.ID == cv.ID {
			old = b.Board
		}
	}
	if old == nil {
		c.JSON(404, gin.H{"error": "Bu yedekte bu canvas yok"})
		return
	}
	backupNow("pre") // so the restore itself can be taken back
	cv.bringBack(old)
	pages = cv.Board.designPages()
	scheduleSave()
	broadcastBoard(cv)
	broadcastList()
	c.JSON(200, gin.H{"ok": true})
}

// searchAll looks for text on every canvas the caller may open.
func searchAll(c *gin.Context) {
	var req struct {
		Q      string            `json:"q"`
		Tokens map[string]string `json:"tokens"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	q := strings.ToLower(strings.TrimSpace(req.Q))
	type hit struct {
		Canvas string `json:"canvas"`
		Name   string `json:"name"`
		ID     string `json:"id"`
		Title  string `json:"title"`
		Text   string `json:"text"`
		Kind   string `json:"kind"`
	}
	out := []hit{}
	if len([]rune(q)) < 2 {
		c.JSON(200, gin.H{"hits": out})
		return
	}
	uid := userID(c)
	mu.Lock()
	defer mu.Unlock()
	for _, cv := range canvases {
		if !visible(cv, uid) || !canEnter(cv, req.Tokens[cv.ID], uid) {
			continue
		}
		v := cv.veilFor(roleOf(cv, uid))
		for _, k := range cv.Board.Cards {
			if v.hides(k.ID) {
				continue
			}
			parts := []string{k.Title, k.Body}
			for _, bl := range k.Blocks {
				parts = append(parts, bl.Text)
				for _, r := range bl.Rows {
					parts = append(parts, strings.Join(r, " "))
				}
			}
			for _, col := range k.Cols {
				for _, it := range col.Items {
					parts = append(parts, it.Text)
				}
			}
			for _, it := range k.Cal {
				parts = append(parts, it.Text)
			}
			for _, cm := range k.Comments {
				parts = append(parts, cm.Text)
			}
			for _, p := range parts {
				lp := strings.ToLower(p)
				if i := strings.Index(lp, q); i >= 0 {
					start := max(0, i-30)
					for start > 0 && !utf8Start(p[start]) {
						start--
					}
					out = append(out, hit{cv.ID, cv.Name, k.ID, k.Title, cut(p[start:], 90), kindOf(k)})
					break
				}
			}
			if len(out) >= 40 {
				c.JSON(200, gin.H{"hits": out})
				return
			}
		}
	}
	c.JSON(200, gin.H{"hits": out})
}

func utf8Start(b byte) bool { return b&0xC0 != 0x80 }

func kindOf(k *Card) string {
	switch {
	case k.Image != "":
		return "image"
	case k.Cols != nil:
		return "kanban"
	case k.Kind != "":
		return k.Kind
	case k.Tasks:
		return "tasks"
	}
	return "note"
}
