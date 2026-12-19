package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"net/mail"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

// Accounts and invites. Accounts are optional: with none, everyone types a
// name as before. A signed-in person's name comes from their account. When
// "login required" is on, the canvases are closed to anyone not signed in,
// and a new account needs an invite once one account exists.

type User struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Email    string `json:"email,omitempty"`
	PassHash string `json:"passHash,omitempty"`
	Google   string `json:"google,omitempty"` // Google account id ("sub")
	Avatar   string `json:"avatar,omitempty"`
	Admin    bool   `json:"admin,omitempty"`
	Disabled bool   `json:"disabled,omitempty"`
	Time     int64  `json:"time"`
	Seen     int64  `json:"seen,omitempty"`
}

type Invite struct {
	Code   string `json:"code"`
	Canvas string `json:"canvas,omitempty"`
	By     string `json:"by"`
	Exp    int64  `json:"exp"`
}

type accountsFile struct {
	Users        []*User   `json:"users"`
	Invites      []*Invite `json:"invites"`
	RequireLogin bool      `json:"requireLogin"`
}

var (
	authMu   sync.Mutex
	accounts accountsFile
)

const sessionCookie = "acs"

func loadAccounts() {
	if raw, ok := readStore("accounts", "accounts.json"); ok {
		if err := json.Unmarshal(raw, &accounts); err != nil {
			log.Fatalf("hesaplar okunamadı: %v", err)
		}
	}
	authMu.Lock()
	if ensureAdmin() {
		saveAccounts()
	}
	authMu.Unlock()
}

// ensureAdmin applies ADMIN_EMAILS (those accounts are admins) and, only when
// there is no admin at all (data from before roles existed), makes the oldest
// account the admin. New accounts are members: only the very first account,
// the one made during setup, starts as admin (see newUser). Called with
// authMu held; reports a change.
func ensureAdmin() bool {
	changed := false
	for _, e := range strings.Split(os.Getenv("ADMIN_EMAILS"), ",") {
		e = strings.TrimSpace(e)
		for _, u := range accounts.Users {
			if e != "" && strings.EqualFold(u.Email, e) && !u.Admin {
				u.Admin, changed = true, true
			}
		}
	}
	for _, u := range accounts.Users {
		if u.Admin {
			return changed
		}
	}
	if len(accounts.Users) > 0 {
		oldest := accounts.Users[0]
		for _, u := range accounts.Users {
			if u.Time < oldest.Time {
				oldest = u
			}
		}
		oldest.Admin, oldest.Disabled = true, false
		log.Printf("%s admin yapıldı (hiç admin yoktu)", oldest.Name)
		return true
	}
	return changed
}

// addUser stores a new account: the first one ever (the setup account) is the
// admin, everyone after it is a member. Called with authMu held.
func addUser(u *User) {
	u.Admin = len(accounts.Users) == 0
	accounts.Users = append(accounts.Users, u)
	ensureAdmin() // ADMIN_EMAILS only; there is always an admin by now
}

// saveAccounts is called with authMu held.
func saveAccounts() {
	now := nowMs()
	keep := accounts.Invites[:0]
	for _, iv := range accounts.Invites {
		if iv.Exp > now {
			keep = append(keep, iv)
		}
	}
	accounts.Invites = keep
	raw, _ := json.Marshal(&accounts)
	dbPut("accounts", raw)
}

func sign(s string) string {
	h := hmac.New(sha256.New, secret)
	h.Write([]byte("session:" + s))
	return hex.EncodeToString(h.Sum(nil))
}

func setSession(c *gin.Context, u *User) {
	exp := time.Now().Add(30 * 24 * time.Hour).Unix()
	v := u.ID + "." + strconv.FormatInt(exp, 10)
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, v+"."+sign(v), 30*24*3600, "/", "", c.Request.TLS != nil, true)
}

// currentUser reads the signed session cookie.
func currentUser(c *gin.Context) *User {
	v, err := c.Cookie(sessionCookie)
	if err != nil {
		return nil
	}
	parts := strings.Split(v, ".")
	if len(parts) != 3 || !hmac.Equal([]byte(sign(parts[0]+"."+parts[1])), []byte(parts[2])) {
		return nil
	}
	if exp, _ := strconv.ParseInt(parts[1], 10, 64); exp < time.Now().Unix() {
		return nil
	}
	authMu.Lock()
	defer authMu.Unlock()
	for _, u := range accounts.Users {
		if u.ID == parts[0] && !u.Disabled {
			if now := nowMs(); now-u.Seen > 5*60*1000 {
				u.Seen = now
				saveAccounts()
			}
			return u
		}
	}
	return nil
}

// requireLogin blocks the canvases and their files when login is required.
func requireLogin(c *gin.Context) {
	authMu.Lock()
	need := accounts.RequireLogin
	authMu.Unlock()
	if need && currentUser(c) == nil {
		c.AbortWithStatusJSON(401, gin.H{"error": "Giriş yapman gerekiyor"})
	}
}

func userJSON(u *User) any {
	if u == nil {
		return nil
	}
	return gin.H{"id": u.ID, "name": u.Name, "email": u.Email, "admin": u.Admin, "avatar": u.Avatar}
}

func me(c *gin.Context) {
	u := currentUser(c)
	authMu.Lock()
	defer authMu.Unlock()
	c.JSON(200, gin.H{"user": userJSON(u), "requireLogin": accounts.RequireLogin, "hasUsers": len(accounts.Users) > 0, "google": googleEnabled()})
}

func findInvite(code string) *Invite {
	for _, iv := range accounts.Invites {
		if iv.Code == code && iv.Exp > nowMs() {
			return iv
		}
	}
	return nil
}

// inviteGrant gives the canvas token an invite carries, if any.
func inviteGrant(iv *Invite) gin.H {
	if iv == nil || iv.Canvas == "" {
		return gin.H{}
	}
	mu.Lock()
	defer mu.Unlock()
	if cv := findCanvas(iv.Canvas); cv != nil {
		return gin.H{"canvas": cv.ID, "token": canvasToken(cv)}
	}
	return gin.H{}
}

func register(c *gin.Context) {
	var req struct{ Name, Email, Password, Invite string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	name := strings.TrimSpace(req.Name)
	email, ok := cleanEmail(req.Email)
	if !ok {
		c.JSON(400, gin.H{"error": "E-posta adresi geçersiz"})
		return
	}
	if n := len([]rune(name)); n < 2 || n > 32 {
		c.JSON(400, gin.H{"error": "Ad 2–32 karakter olmalı"})
		return
	}
	if len(req.Password) < 6 || len(req.Password) > 200 {
		c.JSON(400, gin.H{"error": "Şifre en az 6 karakter olmalı"})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	authMu.Lock()
	iv := findInvite(req.Invite)
	if accounts.RequireLogin && len(accounts.Users) > 0 && iv == nil {
		authMu.Unlock()
		c.JSON(403, gin.H{"error": "Kayıt için geçerli bir davet bağlantısı gerekiyor"})
		return
	}
	for _, u := range accounts.Users {
		if strings.EqualFold(u.Name, name) {
			authMu.Unlock()
			c.JSON(409, gin.H{"error": "Bu ad alınmış"})
			return
		}
		if email != "" && strings.EqualFold(u.Email, email) {
			authMu.Unlock()
			c.JSON(409, gin.H{"error": "Bu e-postayla bir hesap var, giriş yap"})
			return
		}
	}
	u := &User{ID: randomID(), Name: name, Email: email, PassHash: string(hash), Time: nowMs(), Seen: nowMs()}
	addUser(u)
	saveAccounts()
	authMu.Unlock()
	setSession(c, u)
	out := inviteGrant(iv)
	out["user"] = userJSON(u)
	c.JSON(200, out)
}

func login(c *gin.Context) {
	var req struct{ Name, Password string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	authMu.Lock()
	var u *User
	who := strings.TrimSpace(req.Name)
	for _, x := range accounts.Users {
		if strings.EqualFold(x.Name, who) || (x.Email != "" && strings.EqualFold(x.Email, who)) {
			u = x
		}
	}
	hash := ""
	if u != nil {
		hash = u.PassHash
	}
	authMu.Unlock()
	if u != nil && u.Disabled {
		c.JSON(403, gin.H{"error": "Bu hesap kapatılmış"})
		return
	}
	if u != nil && hash == "" && u.Google != "" {
		c.JSON(403, gin.H{"error": "Bu hesap Google ile açıldı: Google ile devam et"})
		return
	}
	if u == nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
		time.Sleep(400 * time.Millisecond)
		c.JSON(403, gin.H{"error": "E-posta, ad ya da şifre yanlış"})
		return
	}
	setSession(c, u)
	c.JSON(200, gin.H{"user": userJSON(u)})
}

func logout(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, "", -1, "/", "", c.Request.TLS != nil, true)
	c.JSON(200, gin.H{"ok": true})
}

func makeInvite(c *gin.Context) {
	u := currentUser(c)
	if u == nil {
		c.JSON(401, gin.H{"error": "Davet için önce giriş yap"})
		return
	}
	var req struct{ Canvas, Token string }
	c.ShouldBindJSON(&req)
	if req.Canvas != "" {
		mu.Lock()
		cv := findCanvas(req.Canvas)
		ok := cv != nil && canEnter(cv, req.Token)
		mu.Unlock()
		if !ok {
			c.JSON(403, gin.H{"error": "Bu canvasa erişimin yok"})
			return
		}
	}
	b := make([]byte, 9)
	rand.Read(b)
	iv := &Invite{Code: hex.EncodeToString(b), Canvas: req.Canvas, By: u.Name, Exp: time.Now().Add(7 * 24 * time.Hour).UnixMilli()}
	authMu.Lock()
	accounts.Invites = append(accounts.Invites, iv)
	saveAccounts()
	authMu.Unlock()
	c.JSON(200, gin.H{"code": iv.Code, "exp": iv.Exp})
}

// acceptInvite opens the invite's canvas for someone already signed in (or
// for anyone while login is not required).
func acceptInvite(c *gin.Context) {
	var req struct{ Code string }
	c.ShouldBindJSON(&req)
	authMu.Lock()
	iv := findInvite(req.Code)
	need := accounts.RequireLogin
	authMu.Unlock()
	if iv == nil {
		c.JSON(404, gin.H{"error": "Davet geçersiz ya da süresi dolmuş"})
		return
	}
	if need && currentUser(c) == nil {
		c.JSON(401, gin.H{"error": "Önce kayıt ol ya da giriş yap"})
		return
	}
	c.JSON(200, inviteGrant(iv))
}

func setAuthSettings(c *gin.Context) {
	if u := currentUser(c); u == nil || !u.Admin {
		c.JSON(403, gin.H{"error": "Bu ayarı yalnızca adminler değiştirebilir"})
		return
	}
	var req struct {
		RequireLogin bool `json:"requireLogin"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	authMu.Lock()
	accounts.RequireLogin = req.RequireLogin
	saveAccounts()
	authMu.Unlock()
	c.JSON(200, gin.H{"requireLogin": req.RequireLogin})
}

// cleanEmail accepts an empty address (accounts may have none) or a plain one.
func cleanEmail(s string) (string, bool) {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "" {
		return "", true
	}
	a, err := mail.ParseAddress(s)
	if err != nil || a.Address != s || len(s) > 200 {
		return "", false
	}
	return s, true
}

/* ---------- admin ---------- */

func requireAdmin(c *gin.Context) {
	if u := currentUser(c); u == nil || !u.Admin {
		c.AbortWithStatusJSON(403, gin.H{"error": "Bu sayfa yalnızca adminler için"})
	}
}

func adminOverview(c *gin.Context) {
	type row struct {
		ID       string `json:"id"`
		Name     string `json:"name"`
		Email    string `json:"email"`
		Provider string `json:"provider"`
		Admin    bool   `json:"admin"`
		Disabled bool   `json:"disabled"`
		Time     int64  `json:"time"`
		Seen     int64  `json:"seen"`
		Avatar   string `json:"avatar"`
	}
	authMu.Lock()
	users := make([]row, 0, len(accounts.Users))
	for _, u := range accounts.Users {
		p := "şifre"
		if u.Google != "" && u.PassHash != "" {
			p = "Google + şifre"
		} else if u.Google != "" {
			p = "Google"
		}
		users = append(users, row{u.ID, u.Name, u.Email, p, u.Admin, u.Disabled, u.Time, u.Seen, u.Avatar})
	}
	requireLoginOn := accounts.RequireLogin
	invites := len(accounts.Invites)
	authMu.Unlock()
	sort.Slice(users, func(i, j int) bool { return users[i].Time > users[j].Time })

	type cvRow struct {
		ID     string `json:"id"`
		Name   string `json:"name"`
		Cards  int    `json:"cards"`
		People int    `json:"people"`
		Locked bool   `json:"locked"`
		Time   int64  `json:"time"`
	}
	mu.Lock()
	cvs := make([]cvRow, 0, len(canvases))
	cards := 0
	for _, cv := range canvases {
		cvs = append(cvs, cvRow{cv.ID, cv.Name, len(cv.Board.Cards), len(cv.Board.People), cv.PassHash != "", cv.Time})
		cards += len(cv.Board.Cards)
	}
	mu.Unlock()
	pubMu.Lock()
	pubs := len(publishes)
	pubMu.Unlock()
	used, files := blobs.Usage()
	c.JSON(200, gin.H{
		"me": currentUser(c).ID, "users": users, "canvases": cvs,
		"stats": gin.H{"users": len(users), "canvases": len(cvs), "cards": cards, "publishes": pubs, "invites": invites,
			"db": dbKind, "storage": blobs.Kind(), "used": used, "files": files, "google": googleEnabled(), "requireLogin": requireLoginOn},
	})
}

func adminUser(c *gin.Context) {
	var req struct {
		ID       string `json:"id"`
		Admin    *bool  `json:"admin"`
		Disabled *bool  `json:"disabled"`
		Delete   bool   `json:"delete"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	me := currentUser(c)
	if req.ID == me.ID && (req.Delete || (req.Admin != nil && !*req.Admin) || (req.Disabled != nil && *req.Disabled)) {
		c.JSON(400, gin.H{"error": "Kendi admin hesabını kapatamaz ya da silemezsin"})
		return
	}
	authMu.Lock()
	defer authMu.Unlock()
	for i, u := range accounts.Users {
		if u.ID != req.ID {
			continue
		}
		switch {
		case req.Delete:
			accounts.Users = append(accounts.Users[:i], accounts.Users[i+1:]...)
		default:
			if req.Admin != nil {
				u.Admin = *req.Admin
			}
			if req.Disabled != nil {
				u.Disabled = *req.Disabled
			}
		}
		saveAccounts()
		c.JSON(200, gin.H{"ok": true})
		return
	}
	c.JSON(404, gin.H{"error": "Hesap bulunamadı"})
}

func adminSettings(c *gin.Context) {
	var req struct {
		RequireLogin *bool `json:"requireLogin"`
		Demos        bool  `json:"demos"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	if req.RequireLogin != nil {
		authMu.Lock()
		accounts.RequireLogin = *req.RequireLogin
		saveAccounts()
		authMu.Unlock()
	}
	if req.Demos {
		mu.Lock()
		n := addDemoCanvases()
		if n > 0 {
			broadcastList()
			scheduleSave()
		}
		mu.Unlock()
		c.JSON(200, gin.H{"added": n})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}
