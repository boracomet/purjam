package main

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

// The account page (/account): a signed-in person's own panel. Profile
// (name, e-mail, photo, password), plan and storage, the canvases they own
// with their sharing settings, the ones shared with them, a download of
// their data and deleting the account.

// planQuota is the free plan's storage, in bytes (PLAN_QUOTA_MB, default 1 GB).
func planQuota() int64 {
	if mb, err := strconv.ParseInt(os.Getenv("PLAN_QUOTA_MB"), 10, 64); err == nil && mb > 0 {
		return mb << 20
	}
	return 1 << 30
}

var blobRef = regexp.MustCompile(`/(uploads|files)/([a-f0-9][a-f0-9-]{15,40}(?:\.[a-z0-9]{1,8})?)`)

// blobSizes maps "uploads/x" and "files/x" to their sizes.
func blobSizes() map[string]int64 {
	m := map[string]int64{}
	for _, f := range []string{"uploads", "files"} {
		for _, x := range blobs.List(f) {
			m[f+"/"+x.Name] = x.Size
		}
	}
	return m
}

// canvasFiles is the set of stored files a canvas uses. Called with mu held.
func canvasFiles(cv *Canvas) map[string]bool {
	raw, _ := json.Marshal([]any{cv.Board, cv.Chat})
	out := map[string]bool{}
	for _, m := range blobRef.FindAllSubmatch(raw, -1) {
		out[string(m[1])+"/"+string(m[2])] = true
	}
	return out
}

func signedIn(c *gin.Context) *User {
	u := currentUser(c)
	if u == nil {
		c.AbortWithStatusJSON(401, gin.H{"error": "Önce giriş yap"})
	}
	return u
}

func accountOverview(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	profile := gin.H{"id": u.ID, "name": u.Name, "email": u.Email, "avatar": u.Avatar, "admin": u.Admin,
		"password": u.PassHash != "", "google": u.Google != "", "time": u.Time}

	type own struct {
		ID       string  `json:"id"`
		Name     string  `json:"name"`
		Cards    int     `json:"cards"`
		Members  int     `json:"members"`
		People   int     `json:"people"`
		LinkRole string  `json:"linkRole"`
		Guests   string  `json:"guests"`
		Locked   bool    `json:"locked"`
		Time     int64   `json:"time"`
		Size     int64   `json:"size"`
		Files    int     `json:"files"`
		Roles    []*Role `json:"roles"`
	}
	type shared struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		Owner    string `json:"owner"`
		Role     string `json:"role"`
		Cards    int    `json:"cards"`
		RoleName string `json:"roleName"`
	}
	sizes := blobSizes() // outside mu: a bucket listing is a network call
	mu.Lock()
	mine, others := []own{}, []shared{}
	var used int64
	files := 0
	counted := map[string]bool{}
	for _, cv := range canvases {
		if cv.Owner == u.ID {
			o := own{cv.ID, cv.Name, len(cv.Board.Cards), len(cv.Members), cv.Board.heads(), cv.asLinkRole(cv.LinkRole), cv.Guests, cv.PassHash != "", cv.Time, 0, 0, nil}
			for _, r := range cv.Roles { // copies: the answer is written after mu is let go
				cp := *r
				o.Roles = append(o.Roles, &cp)
			}
			if o.Guests == "" {
				o.Guests = roleView
			}
			for k := range canvasFiles(cv) {
				if n, ok := sizes[k]; ok {
					o.Size += n
					o.Files++
					if !counted[k] {
						counted[k] = true
						used += n
						files++
					}
				}
			}
			mine = append(mine, o)
		} else if r, ok := cv.Members[u.ID]; ok && !closedToLinks(cv) {
			name := ""
			if own := cv.role(r); own != nil {
				name = own.Name
			}
			others = append(others, shared{cv.ID, cv.Name, userCard(cv.Owner).Name, cv.asRole(r), len(cv.Board.Cards), name})
		}
	}
	mu.Unlock()
	sort.Slice(mine, func(i, j int) bool { return mine[i].Time > mine[j].Time })
	news, _ := supportNews(u.ID, false)
	c.JSON(200, gin.H{"support": news, "user": profile, "canvases": mine, "shared": others,
		"plan": gin.H{"name": "free", "quota": planQuota(), "used": used, "files": files}})
}

// accountProfile changes the name and e-mail. A new e-mail needs the current
// password when the account has one.
func accountProfile(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct{ Name, Email, Password string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	name := strings.TrimSpace(req.Name)
	if n := utf8.RuneCountInString(name); n < 2 || n > 32 {
		c.JSON(400, gin.H{"error": "Ad 2–32 karakter olmalı"})
		return
	}
	email, ok := cleanEmail(req.Email)
	if !ok {
		c.JSON(400, gin.H{"error": "E-posta adresi geçersiz"})
		return
	}
	oldEmail, hash, google := u.Email, u.PassHash, u.Google
	if email != oldEmail {
		if email == "" && hash != "" && google == "" {
			c.JSON(400, gin.H{"error": "Şifreyle giren bir hesabın e-postası boş bırakılamaz"})
			return
		}
		// bcrypt and the pause run outside authMu, so no one else waits on them
		if hash != "" && bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
			time.Sleep(300 * time.Millisecond)
			c.JSON(403, gin.H{"error": "E-postayı değiştirmek için mevcut şifren gerekli", "needPassword": true})
			return
		}
	}
	authMu.Lock()
	defer authMu.Unlock()
	for _, x := range accounts.Users {
		if x.ID == u.ID {
			continue
		}
		if strings.EqualFold(x.Name, name) {
			c.JSON(409, gin.H{"error": "Bu ad alınmış"})
			return
		}
		if email != "" && strings.EqualFold(x.Email, email) {
			c.JSON(409, gin.H{"error": "Bu e-postayla başka bir hesap var"})
			return
		}
	}
	live := findUser(u.ID)
	if live == nil {
		c.JSON(401, gin.H{"error": "Önce giriş yap"})
		return
	}
	live.Name, live.Email = name, email
	saveAccounts()
	c.JSON(200, gin.H{"user": userJSON(live)})
}

// accountKeys keeps someone's own keyboard shortcuts: an action's id and its
// key ("" for none). The page decides what they mean; here only the size counts.
func accountKeys(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct{ Keys map[string]string }
	if c.ShouldBindJSON(&req) != nil || len(req.Keys) > 100 {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	for id, k := range req.Keys {
		if id == "" || len(id) > 120 || len(k) > 24 {
			c.JSON(400, gin.H{"error": "Geçersiz istek"})
			return
		}
	}
	authMu.Lock()
	defer authMu.Unlock()
	live := findUser(u.ID)
	if live == nil {
		c.JSON(401, gin.H{"error": "Önce giriş yap"})
		return
	}
	live.Keys = req.Keys // a new map each time, never changed in place
	saveAccounts()
	c.JSON(200, gin.H{"ok": true})
}

func accountPassword(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct{ Current, New string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	if why := weakPassword(req.New, u.Name, u.Email); why != "" {
		c.JSON(400, gin.H{"error": why})
		return
	}
	old := u.PassHash
	if old != "" && bcrypt.CompareHashAndPassword([]byte(old), []byte(req.Current)) != nil {
		time.Sleep(300 * time.Millisecond)
		c.JSON(403, gin.H{"error": "Mevcut şifre yanlış"})
		return
	}
	h, err := bcrypt.GenerateFromPassword([]byte(req.New), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	authMu.Lock()
	live := findUser(u.ID)
	if live == nil {
		authMu.Unlock()
		c.JSON(401, gin.H{"error": "Önce giriş yap"})
		return
	}
	live.PassHash = string(h)
	live.Epoch++ // every other browser is signed out
	saveAccounts()
	cp := *live
	authMu.Unlock()
	closeSockets(cp.ID)
	setSession(c, &cp) // this one stays signed in
	c.JSON(200, gin.H{"ok": true})
}

func setAvatar(uid, url string) {
	authMu.Lock()
	defer authMu.Unlock()
	if u := findUser(uid); u != nil {
		u.Avatar = url
		saveAccounts()
	}
}

// accountAvatar stores a new profile photo (PNG, JPEG, GIF or WebP, up to
// 5 MB), or with ?remove=1 takes it away.
func accountAvatar(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	if c.Query("remove") == "1" {
		setAvatar(u.ID, "")
		c.JSON(200, gin.H{"avatar": ""})
		return
	}
	const max = 5 << 20
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, max+4096)
	fh, err := c.FormFile("file")
	if err != nil {
		c.JSON(400, gin.H{"error": "Resim çok büyük ya da okunamadı (en çok 5 MB)"})
		return
	}
	f, err := fh.Open()
	if err != nil {
		c.JSON(400, gin.H{"error": "Resim okunamadı"})
		return
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, max))
	if err != nil || len(data) == 0 {
		c.JSON(400, gin.H{"error": "Resim okunamadı"})
		return
	}
	ct := http.DetectContentType(data)
	ext, ok := imageExt[ct]
	if !ok {
		c.JSON(400, gin.H{"error": "Yalnızca PNG, JPEG, GIF ya da WebP resim"})
		return
	}
	name := randomID() + ext
	if err := blobs.Put("uploads/"+name, data, ct); err != nil {
		log.Printf("profil fotoğrafı kaydedilemedi: %v", err)
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	rememberBlob("uploads/" + name)
	setAvatar(u.ID, "/uploads/"+name)
	c.JSON(200, gin.H{"avatar": "/uploads/" + name})
}

// accountCanvas manages one canvas from the account page: the owner renames
// it, changes who may enter, removes its password, removes a member or deletes
// it; a member takes a shared canvas out of their list.
func accountCanvas(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		LinkRole string `json:"linkRole"`
		Guests   string `json:"guests"`
		Unlock   bool   `json:"unlock"`
		Delete   bool   `json:"delete"`
		Leave    bool   `json:"leave"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(req.ID)
	if cv == nil {
		c.JSON(404, gin.H{"error": "Canvas bulunamadı"})
		return
	}
	if req.Leave {
		if _, ok := cv.Members[u.ID]; !ok || cv.Owner == u.ID {
			c.JSON(400, gin.H{"error": "Bu canvas listende değil"})
			return
		}
		cv.leave(u.ID)
		scheduleSave()
		broadcastList()
		c.JSON(200, gin.H{"ok": true})
		return
	}
	if cv.Owner != u.ID {
		c.JSON(403, gin.H{"error": "Bunu yalnızca canvasın sahibi yapabilir"})
		return
	}
	switch {
	case req.Delete:
		backupNow("del")
		removeCanvas(cv, "")
	case req.Unlock:
		cv.PassHash = ""
		broadcast(marshal(map[string]any{"token": canvasToken(cv), "canvas": cv.ID, "locked": false}), cv.ID)
	default:
		if req.Name != "" {
			cv.Name = cleanName(req.Name, cv.Name)
		}
		if req.LinkRole != "" {
			cv.LinkRole = cv.asLinkRole(req.LinkRole)
			kickGuests(cv)
		}
		if req.Guests == "off" || req.Guests == roleView || req.Guests == roleEdit {
			cv.Guests = req.Guests
			kickGuests(cv)
		}
	}
	scheduleSave()
	broadcastList()
	c.JSON(200, gin.H{"ok": true})
}

// accountExport downloads everything the account owns as one JSON file.
func accountExport(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	type cvOut struct {
		ID       string            `json:"id"`
		Name     string            `json:"name"`
		Time     int64             `json:"time"`
		LinkRole string            `json:"linkRole"`
		Guests   string            `json:"guests"`
		Members  map[string]string `json:"members,omitempty"`
		Board    json.RawMessage   `json:"board"`
		// what is on its design pages, by page
		Designs map[string]json.RawMessage `json:"designs,omitempty"`
		pages   []string
	}
	mu.Lock()
	out := []cvOut{}
	for _, cv := range canvases {
		if cv.Owner == u.ID {
			raw, _ := json.Marshal(cv.Board)
			out = append(out, cvOut{cv.ID, cv.Name, cv.Time, cv.LinkRole, cv.Guests, cv.Members, raw, nil, cv.Board.designPages()})
		}
	}
	comps := componentsOf(u.ID)
	mu.Unlock()
	for i := range out {
		if len(out[i].pages) > 0 {
			out[i].Designs = designsOf(out[i].pages)
		}
	}
	authMu.Lock()
	prof := gin.H{"id": u.ID, "name": u.Name, "email": u.Email, "avatar": u.Avatar, "time": u.Time, "country": u.Country, "keys": u.Keys}
	authMu.Unlock()
	body, _ := json.MarshalIndent(gin.H{"app": "PurJam", "exported": time.Now().UTC().Format(time.RFC3339),
		"account": prof, "canvases": out, "components": comps, "usage": statOf(u.ID), "support": ticketViews(false, u.ID)}, "", "  ")
	c.Header("Content-Disposition", `attachment; filename="purjam-verilerim-`+time.Now().Format("2006-01-02")+`.json"`)
	c.Data(200, "application/json; charset=utf-8", body)
}

// accountDelete deletes the account and every canvas it owns (a copy stays in
// the server backups). It needs the password, or the account name for an
// account without one. The last admin cannot leave.
func accountDelete(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct{ Password, Confirm string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	authMu.Lock()
	hash, name, admin := u.PassHash, u.Name, u.Admin
	admins := 0
	for _, x := range accounts.Users {
		if x.Admin && !x.Disabled {
			admins++
		}
	}
	authMu.Unlock()
	if admin && admins <= 1 {
		c.JSON(400, gin.H{"error": "Tek admin sensin: önce admin panelinden başka birini admin yap"})
		return
	}
	if hash != "" {
		if bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
			time.Sleep(400 * time.Millisecond)
			c.JSON(403, gin.H{"error": "Şifre yanlış"})
			return
		}
	} else if !strings.EqualFold(strings.TrimSpace(req.Confirm), name) {
		c.JSON(403, gin.H{"error": "Onay için hesap adını yaz"})
		return
	}
	mu.Lock()
	backupNow("account")
	for _, cv := range append([]*Canvas{}, canvases...) {
		if cv.Owner == u.ID {
			removeCanvas(cv, u.ID)
		} else {
			delete(cv.Members, u.ID)
		}
	}
	keep := components[:0]
	for _, k := range components {
		if k.Owner != u.ID {
			keep = append(keep, k)
		}
	}
	components = keep
	scheduleSave()
	broadcastList()
	broadcastComponents()
	mu.Unlock()
	authMu.Lock()
	for i, x := range accounts.Users {
		if x.ID == u.ID {
			// (the admin count was checked before; a concurrent last-admin delete
			// is caught by ensureAdmin, which promotes the oldest account)
			accounts.Users = append(accounts.Users[:i], accounts.Users[i+1:]...)
			break
		}
	}
	ensureAdmin()
	saveAccounts()
	authMu.Unlock()
	statForget(u.ID)
	supportForget(u.ID)
	closeSockets(u.ID)
	logout(c)
}
