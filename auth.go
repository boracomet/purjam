package main

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"path/filepath"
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
	PassHash string `json:"passHash"`
	Time     int64  `json:"time"`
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

func accountsPath() string { return filepath.Join(dataDir, "accounts.json") }

func loadAccounts() {
	if raw, err := os.ReadFile(accountsPath()); err == nil {
		if err := json.Unmarshal(raw, &accounts); err != nil {
			log.Fatalf("accounts.json bozuk: %v", err)
		}
	}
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
	raw, _ := json.MarshalIndent(&accounts, "", "  ")
	if err := os.WriteFile(accountsPath()+".tmp", raw, 0o600); err == nil {
		os.Rename(accountsPath()+".tmp", accountsPath())
	}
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
		if u.ID == parts[0] {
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
	return gin.H{"id": u.ID, "name": u.Name}
}

func me(c *gin.Context) {
	u := currentUser(c)
	authMu.Lock()
	defer authMu.Unlock()
	c.JSON(200, gin.H{"user": userJSON(u), "requireLogin": accounts.RequireLogin, "hasUsers": len(accounts.Users) > 0})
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
	var req struct{ Name, Password, Invite string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	name := strings.TrimSpace(req.Name)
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
	}
	u := &User{ID: randomID(), Name: name, PassHash: string(hash), Time: nowMs()}
	accounts.Users = append(accounts.Users, u)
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
	for _, x := range accounts.Users {
		if strings.EqualFold(x.Name, strings.TrimSpace(req.Name)) {
			u = x
		}
	}
	hash := ""
	if u != nil {
		hash = u.PassHash
	}
	authMu.Unlock()
	if u == nil || bcrypt.CompareHashAndPassword([]byte(hash), []byte(req.Password)) != nil {
		time.Sleep(400 * time.Millisecond)
		c.JSON(403, gin.H{"error": "Ad ya da şifre yanlış"})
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
	if currentUser(c) == nil {
		c.JSON(401, gin.H{"error": "Bu ayar için giriş yap"})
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
