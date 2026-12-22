package main

import (
	"errors"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Storage limits and leftovers. An upload is refused when the canvas owner's
// files would go over their plan; nothing is ever deleted to make room. Files
// that nothing uses any more are shown to the admins, who may delete them.

type usage struct {
	mu   sync.Mutex
	at   time.Time
	used int64
}

var (
	usageMu sync.Mutex
	usages  = map[string]*usage{} // account → what its canvases hold, counted at most once a minute
)

const usageKeep = time.Minute

// ownerUsage counts the files on the canvases an account owns, each file once.
func ownerUsage(uid string) int64 {
	sizes := blobSizes() // outside mu: a bucket listing is a network call
	mu.Lock()
	defer mu.Unlock()
	files := map[string]bool{}
	for _, cv := range canvases {
		if cv.Owner == uid {
			for k := range canvasFiles(cv) {
				files[k] = true
			}
		}
	}
	var n int64
	for k := range files {
		n += sizes[k]
	}
	return n
}

// roomFor says whether a canvas owned by this account may take n more bytes,
// and counts them in. Admins and canvases without an owner have no limit.
func roomFor(owner string, n int64) bool {
	if owner == "" || isAdmin(owner) {
		return true
	}
	usageMu.Lock()
	u := usages[owner]
	if u == nil {
		if len(usages) > 5000 {
			for k, x := range usages { // one being counted is skipped, not waited for
				if x.mu.TryLock() {
					if time.Since(x.at) > usageKeep {
						delete(usages, k)
					}
					x.mu.Unlock()
				}
			}
		}
		u = &usage{}
		usages[owner] = u
	}
	usageMu.Unlock()
	u.mu.Lock()
	defer u.mu.Unlock()
	if time.Since(u.at) > usageKeep {
		u.used, u.at = ownerUsage(owner), time.Now()
	}
	if u.used+n > planQuota() {
		return false
	}
	u.used += n
	return true
}

func isAdmin(uid string) bool {
	authMu.Lock()
	defer authMu.Unlock()
	u := findUser(uid)
	return u != nil && u.Admin
}

func storageFull(c *gin.Context) {
	c.JSON(http.StatusInsufficientStorage, gin.H{"error": "Depolama alanı dolu: canvas sahibi büyük dosyaları silerek yer açabilir"})
}

/* ---------- files nothing uses ---------- */

const unusedAge = 7 * 24 * time.Hour // a file may be uploaded now and put on a card a little later

var fileID = regexp.MustCompile(`[a-f0-9-]{16,}`)

// unusedFiles finds stored files older than the given time whose name appears
// nowhere: not in any document of the database (canvases, chats, accounts,
// published pages, GIF library) nor in any backup. If one of those cannot be
// read it gives an error, because then nobody can say what is unused.
func unusedFiles(before time.Time) (map[string]int64, error) {
	out := map[string]int64{}
	byID := map[string][]string{}
	for _, folder := range []string{"uploads", "files"} { // listed first, so what is put to use meanwhile is seen below
		for _, x := range blobs.List(folder) {
			if x.Time >= before.UnixMilli() || !fileName.MatchString(x.Name) {
				continue
			}
			key := folder + "/" + x.Name
			id, _, _ := strings.Cut(x.Name, ".")
			out[key] = x.Size
			byID[id] = append(byID[id], key)
		}
	}
	if len(out) == 0 {
		return out, nil
	}
	used := func(raw []byte) {
		for _, id := range fileID.FindAll(raw, -1) {
			for _, key := range byID[string(id)] {
				delete(out, key)
			}
		}
	}
	flushDesigns()
	mu.Lock()
	saveNow()
	for _, cv := range canvases { // as they are in memory, should that save have failed
		for key := range canvasFiles(cv) {
			delete(out, key)
		}
	}
	mu.Unlock()
	docs, err := dbAll()
	if err != nil {
		return nil, err
	}
	for _, raw := range docs {
		used(raw)
	}
	files, err := filepath.Glob(filepath.Join(backupDir(), "*.json"))
	if err != nil {
		return nil, err
	}
	old, err := filepath.Glob(filepath.Join(designDir(), "*", "*.json"))
	if err != nil {
		return nil, err
	}
	files = append(files, old...)
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if errors.Is(err, fs.ErrNotExist) { // an old one, pruned just now
			continue
		}
		if err != nil {
			return nil, err
		}
		used(raw)
	}
	return out, nil
}

// adminUnused shows the unused files (GET) and deletes them (POST). The
// deletion names the time of the list the admin saw, so nothing that turned
// unused or old afterwards goes with it.
func adminUnused(c *gin.Context) {
	before := time.Now().Add(-unusedAge)
	remove := c.Request.Method == http.MethodPost
	if remove {
		var req struct {
			Before int64 `json:"before"`
		}
		if c.ShouldBindJSON(&req) != nil || req.Before <= 0 {
			c.JSON(400, gin.H{"error": "Geçersiz istek"})
			return
		}
		if t := time.UnixMilli(req.Before); t.Before(before) {
			before = t
		}
	}
	found, err := unusedFiles(before)
	if err != nil {
		log.Printf("kullanılmayan dosyalar aranamadı: %v", err)
		c.JSON(500, gin.H{"error": "Yedekler okunamadı; güvenli olsun diye hiçbir şey silinmedi"})
		return
	}
	n, size := 0, int64(0)
	for key, b := range found {
		if remove {
			if err := blobs.Delete(key); err != nil {
				log.Printf("dosya silinemedi (%s): %v", key, err)
				continue
			}
			forgetBlob(key)
		}
		n++
		size += b
	}
	if remove {
		log.Printf("kullanılmayan %d dosya silindi (%d bayt)", n, size)
	}
	c.JSON(200, gin.H{"files": n, "bytes": size, "before": before.UnixMilli()})
}
