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
	Verified string `json:"verified,omitempty"` // the e-mail address proven to be theirs (by Google or a reset link)
	Google   string `json:"google,omitempty"`   // Google account id ("sub")
	Avatar   string `json:"avatar,omitempty"`
	Admin    bool   `json:"admin,omitempty"`
	Disabled bool   `json:"disabled,omitempty"`
	Time     int64  `json:"time"`
	Seen     int64  `json:"seen,omitempty"`
	Country  string `json:"country,omitempty"` // where they last were, two letters (stats.go)
	Epoch    int    `json:"epoch,omitempty"`   // bumped to sign out every browser (password change, disable)

	Keys map[string]string `json:"keys,omitempty"` // their own keyboard shortcuts, where they differ from the defaults
}

type Invite struct {
	Code   string `json:"code"`
	Canvas string `json:"canvas,omitempty"`
	Role   string `json:"role,omitempty"` // what the invited account gets on the canvas
	By     string `json:"by"`
	ByID   string `json:"byId,omitempty"` // the inviting account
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

// dummyHash is compared against when a login names no account (timing).
var dummyHash = func() string {
	h, _ := bcrypt.GenerateFromPassword([]byte("purjam-no-such-account"), bcrypt.DefaultCost)
	return string(h)
}()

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
	refreshCards()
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
			// only a proven address: anyone can type one in at sign-up or on the account page
			if e != "" && strings.EqualFold(u.Email, e) && strings.EqualFold(u.Verified, e) && !u.Admin {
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

// userCards keeps each account's public face (name, email, avatar) for code
// that runs with mu held and so must not take authMu.
var (
	cardMu    sync.Mutex
	userCards = map[string]User{}
)

func refreshCards() {
	m := map[string]User{}
	for _, u := range accounts.Users {
		m[u.ID] = User{ID: u.ID, Name: u.Name, Email: u.Email, Avatar: u.Avatar, Admin: u.Admin}
	}
	cardMu.Lock()
	userCards = m
	cardMu.Unlock()
}

// accountExists reports whether uid is a live account. Safe under mu.
func accountExists(uid string) bool {
	cardMu.Lock()
	defer cardMu.Unlock()
	_, ok := userCards[uid]
	return ok
}

func userCard(uid string) User {
	cardMu.Lock()
	defer cardMu.Unlock()
	if u, ok := userCards[uid]; ok {
		return u
	}
	if isGuest(uid) {
		return User{ID: uid, Name: "Misafir"}
	}
	return User{ID: uid, Name: "Silinmiş hesap"}
}

// firstAdmin is the oldest admin account's ID.
func firstAdmin() string {
	id, t := "", int64(0)
	authMu.Lock()
	for _, u := range accounts.Users {
		if u.Admin && (id == "" || u.Time < t) {
			id, t = u.ID, u.Time
		}
	}
	authMu.Unlock()
	return id
}

// userID is the signed-in account's ID, or "" for a guest.
// A browser trying PurJam without an account has a guest ID ("g:…") instead.
func userID(c *gin.Context) string {
	if u := currentUser(c); u != nil {
		return u.ID
	}
	return guestID(c)
}

// afterSignup gives a new account its place: the setup account takes over the
// canvases made before it, everyone else starts with one empty canvas.
func afterSignup(u *User, lang string) {
	mu.Lock()
	defer mu.Unlock()
	if u.Admin {
		claimCanvases(u.ID)
		claimComponents(u.ID)
	}
	speak(u.ID, lang)
	mine := false
	for _, c := range canvases {
		mine = mine || (c.Owner == u.ID && c.Sample == sampleFirst)
	}
	if !mine { // everyone starts with an empty canvas of their own, next to the how-to board and examples
		sampleCanvas(sampleFirst, u.ID, langFor(u.ID))
	}
	homeCanvas(u.ID)
	scheduleSave()
}

// saveAccounts is called with authMu held.
func saveAccounts() {
	refreshCards()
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
	c.SetCookie(sessionCookie, v+"."+sign(v+"."+strconv.Itoa(u.Epoch)), 30*24*3600, "/", "", httpsReq(c), true)
	c.SetCookie(deviceCookie, u.ID+"."+deviceSign(u), 365*24*3600, "/", "", httpsReq(c), true)
}

// A browser that signed in once keeps a note of it, also after signing out.
// Wrong passwords from elsewhere lock an account's name for a while; its owner
// still gets in from such a browser, which has a lock of its own. The note
// opens nothing by itself, and a new password makes it void.
const deviceCookie = "purjam_device"

func deviceSign(u *User) string { return sign("device:" + u.ID + "." + strconv.Itoa(u.Epoch)) }

func knownDevice(c *gin.Context, u *User) bool {
	v, err := c.Cookie(deviceCookie)
	return err == nil && u != nil && hmac.Equal([]byte(v), []byte(u.ID+"."+deviceSign(u)))
}

// findUser is the account with this ID. Called with authMu held.
func findUser(id string) *User {
	for _, u := range accounts.Users {
		if u.ID == id {
			return u
		}
	}
	return nil
}

// currentUser reads the signed session cookie. It returns a copy, safe to
// read without authMu; to change the account, look it up with findUser.
func currentUser(c *gin.Context) *User {
	v, err := c.Cookie(sessionCookie)
	if err != nil {
		return nil
	}
	parts := strings.Split(v, ".")
	if len(parts) != 3 {
		return nil
	}
	if exp, _ := strconv.ParseInt(parts[1], 10, 64); exp < time.Now().Unix() {
		return nil
	}
	authMu.Lock()
	defer authMu.Unlock()
	for _, u := range accounts.Users {
		if u.ID == parts[0] && !u.Disabled && hmac.Equal([]byte(sign(parts[0]+"."+parts[1]+"."+strconv.Itoa(u.Epoch))), []byte(parts[2])) {
			from := country(c)
			if now := nowMs(); now-u.Seen > 5*60*1000 || (from != "" && u.Country == "") {
				u.Seen = now
				if from != "" {
					u.Country = from
				}
				saveAccounts()
			}
			cp := *u
			return &cp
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
	out := gin.H{"user": userJSON(u), "requireLogin": accounts.RequireLogin, "hasUsers": len(accounts.Users) > 0, "google": googleEnabled(), "reset": resetReady(c)}
	if u != nil {
		out["keys"] = u.Keys
	}
	c.JSON(200, out)
}

func findInvite(code string) *Invite {
	for _, iv := range accounts.Invites {
		if iv.Code == code && iv.Exp > nowMs() {
			return iv
		}
	}
	return nil
}

// inviteGrant gives the canvas token an invite carries, if any, and makes
// the signed-in account (uid) a member with the invite's role.
// mayInvite reports whether someone with this role may bring in viewers: not
// when a viewer would see what is hidden from them. Called with mu held.
func (cv *Canvas) mayInvite(role string) bool {
	if v := cv.veilFor(role); v != nil {
		look := cv.veilFor(roleView)
		for id := range v.ids {
			if !look.hides(id) {
				return false
			}
		}
	}
	return true
}

func inviteGrant(iv *Invite, uid string) gin.H {
	if iv == nil || iv.Canvas == "" {
		return gin.H{}
	}
	mu.Lock()
	defer mu.Unlock()
	if cv := findCanvas(iv.Canvas); cv != nil {
		if r := roleOf(cv, iv.ByID); iv.ByID != "" && !(cv.can(r, "share") && cv.mayInvite(r)) {
			return gin.H{} // the inviter lost their rights since: the invite is void
		}
		if !isGuest(uid) && cv.Owner != uid {
			if cv.Members == nil {
				cv.Members = map[string]string{}
			}
			if had := cv.Members[uid]; had == "" || had == roleView { // an invite never lowers a role
				cv.Members[uid] = cv.asRole(iv.Role)
			}
			scheduleSave()
			broadcastList()
			cv.reveal()
		}
		out := gin.H{"canvas": cv.ID}
		if cv.Owner != "" && iv.ByID == cv.Owner { // only the owner's invite skips the password
			out["token"] = canvasToken(cv)
		}
		return out
	}
	return gin.H{}
}

func register(c *gin.Context) {
	var req struct{ Name, Email, Password, Invite, Setup string }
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
	if why := weakPassword(req.Password, name, email); why != "" {
		c.JSON(400, gin.H{"error": why})
		return
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	authMu.Lock()
	first := len(accounts.Users) == 0
	if first && !setupOK(req.Setup) { // the first account is the admin: only with the setup token
		authMu.Unlock()
		c.JSON(403, gin.H{"error": "İlk kurulum için geçerli setup token gerekiyor", "setup": true})
		return
	}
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
	u := &User{ID: randomID(), Name: name, Email: email, PassHash: string(hash), Time: nowMs(), Seen: nowMs(), Country: country(c)}
	addUser(u)
	saveAccounts()
	authMu.Unlock()
	if first {
		setupDone()
	}
	adoptGuest(c, u.ID) // a trial canvas becomes theirs, so no empty one is made
	afterSignup(u, pageLang(c))
	setSession(c, u)
	out := inviteGrant(iv, u.ID)
	out["user"] = userJSON(u)
	c.JSON(200, out)
}

func login(c *gin.Context) {
	var req struct{ Name, Password string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	who := strings.TrimSpace(req.Name)
	whoKey := strings.ToLower(cut(who, 120))
	authMu.Lock()
	var u *User
	for _, x := range accounts.Users { // an e-mail first: a name may look like someone's address
		if x.Email != "" && strings.EqualFold(x.Email, who) {
			u = x
			break
		}
		if u == nil && strings.EqualFold(x.Name, who) {
			u = x
		}
	}
	hash := ""
	if u != nil {
		cp := *u
		u, hash = &cp, cp.PassHash
	}
	authMu.Unlock()
	lock := limitLoginID
	if knownDevice(c, u) {
		lock, whoKey = limitLoginPC, u.ID
	}
	if no, wait := lock.blocked(whoKey); no {
		tooMany(c, wait)
		return
	}
	if u != nil && hash == "" && u.Google != "" {
		c.JSON(403, gin.H{"error": "Bu hesap Google ile açıldı: Google ile devam et"})
		return
	}
	// Always pay for one bcrypt, so an unknown name answers as slowly as a wrong password.
	check := hash
	if u == nil || check == "" {
		check = dummyHash
	}
	if bcrypt.CompareHashAndPassword([]byte(check), []byte(req.Password)) != nil || u == nil || hash == "" {
		lock.allow(whoKey) // too many wrong passwords lock this name for a while
		time.Sleep(400 * time.Millisecond)
		c.JSON(403, gin.H{"error": "E-posta, ad ya da şifre yanlış"})
		return
	}
	if u.Disabled { // told only to someone who knows the password
		c.JSON(403, gin.H{"error": "Bu hesap kapatılmış"})
		return
	}
	setSession(c, u)
	adoptGuest(c, u.ID)
	c.JSON(200, gin.H{"user": userJSON(u)})
}

func logout(c *gin.Context) {
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(sessionCookie, "", -1, "/", "", httpsReq(c), true)
	c.JSON(200, gin.H{"ok": true})
}

func makeInvite(c *gin.Context) {
	u := currentUser(c)
	if u == nil {
		c.JSON(401, gin.H{"error": "Davet için önce giriş yap"})
		return
	}
	var req struct{ Canvas, Token, Role, Email string }
	c.ShouldBindJSON(&req)
	role, roleName := cleanRole(req.Role), ""
	name := ""
	if req.Canvas != "" {
		mu.Lock()
		cv := findCanvas(req.Canvas)
		// Viewers may not bring others in (a canvas closed to links stays closed).
		ok := cv != nil && allowed(cv, req.Token, u.ID, "share") && cv.mayInvite(roleOf(cv, u.ID))
		if ok && roleOf(cv, u.ID) != roleOwner { // only the owner may hand out more than looking
			role = roleView
		} else if ok {
			role = cv.asRole(req.Role)
			if r := cv.role(role); r != nil {
				roleName = r.Name
			}
		}
		if cv != nil {
			name = cv.Name
		}
		mu.Unlock()
		if !ok {
			c.JSON(403, gin.H{"error": "Bu canvasa davet etme iznin yok"})
			return
		}
	} else if !u.Admin {
		c.JSON(403, gin.H{"error": "Siteye davet yalnızca adminler içindir"})
		return
	}
	email, okMail := cleanEmail(req.Email)
	if !okMail {
		c.JSON(400, gin.H{"error": "E-posta adresi geçersiz"})
		return
	}
	b := make([]byte, 9)
	rand.Read(b)
	iv := &Invite{Code: hex.EncodeToString(b), Canvas: req.Canvas, Role: role, By: u.Name, ByID: u.ID, Exp: time.Now().Add(7 * 24 * time.Hour).UnixMilli()}
	authMu.Lock()
	accounts.Invites = append(accounts.Invites, iv)
	saveAccounts()
	authMu.Unlock()
	out := gin.H{"code": iv.Code, "exp": iv.Exp, "role": role, "roleName": roleName}
	if email != "" {
		if !mailReady() {
			out["mailError"] = "E-posta ayarları yapılmamış; bağlantıyı kendin gönder"
		} else if err := sendInviteMail(email, u.Name, name, role, roleName, publicURL(c)+"/#invite="+iv.Code); err != nil {
			log.Printf("davet e-postası: %v", err)
			out["mailError"] = "E-posta gönderilemedi; bağlantıyı kendin gönder"
		} else {
			out["mailed"] = email
		}
	}
	c.JSON(200, out)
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
	c.JSON(200, inviteGrant(iv, userID(c)))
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
		Country  string `json:"country"`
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
		users = append(users, row{u.ID, u.Name, u.Email, p, u.Admin, u.Disabled, u.Time, u.Seen, u.Country, u.Avatar})
	}
	requireLoginOn := accounts.RequireLogin
	invites := len(accounts.Invites)
	authMu.Unlock()
	sort.Slice(users, func(i, j int) bool { return users[i].Time > users[j].Time })

	type cvRow struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		Cards   int    `json:"cards"`
		People  int    `json:"people"`
		Locked  bool   `json:"locked"`
		Time    int64  `json:"time"`
		Owner   string `json:"owner"`
		OwnerID string `json:"uid"`
		Members int    `json:"members"`
	}
	mu.Lock()
	cvs := make([]cvRow, 0, len(canvases))
	cards := 0
	for _, cv := range canvases {
		cvs = append(cvs, cvRow{cv.ID, cv.Name, len(cv.Board.Cards), cv.Board.heads(), cv.PassHash != "", cv.Time, userCard(cv.Owner).Name, cv.Owner, len(cv.Members)})
		cards += len(cv.Board.Cards)
	}
	mu.Unlock()
	pubMu.Lock()
	pubs := len(publishes)
	pubMu.Unlock()
	used, files := blobs.Usage()
	_, waiting := supportNews("", true)
	c.JSON(200, gin.H{
		"tickets": waiting, "me": currentUser(c).ID, "users": users, "canvases": cvs,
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
	// A deleted account's canvases pass to the admin who deleted it (after
	// authMu is released: the lock order is mu, then authMu).
	gone, kick := "", ""
	defer func() {
		if kick != "" {
			closeSockets(kick)
		}
		if gone == "" {
			return
		}
		statForget(gone)
		supportForget(gone)
		mu.Lock()
		for _, cv := range canvases {
			if cv.Owner == gone {
				cv.Owner = me.ID
			}
			delete(cv.Members, gone)
		}
		for _, k := range components {
			if k.Owner == gone {
				k.Owner = me.ID
			}
		}
		scheduleSave()
		broadcastList()
		mu.Unlock()
	}()
	authMu.Lock()
	defer authMu.Unlock()
	for i, u := range accounts.Users {
		if u.ID != req.ID {
			continue
		}
		switch {
		case req.Delete:
			gone, kick = u.ID, u.ID
			accounts.Users = append(accounts.Users[:i], accounts.Users[i+1:]...)
		default:
			if req.Admin != nil {
				u.Admin = *req.Admin
			}
			if req.Disabled != nil {
				u.Disabled = *req.Disabled
				u.Epoch++ // its open sessions end
				kick = u.ID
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
		me := userID(c)
		mu.Lock()
		if l := pageLang(c); l != "" {
			userLang[me] = l
		}
		n := addDemoCanvases(me)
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

// adminCanvas deletes any canvas (a backup is taken first); everyone on it is
// sent to their home canvas.
func adminCanvas(c *gin.Context) {
	var req struct {
		ID     string `json:"id"`
		Delete bool   `json:"delete"`
	}
	if c.ShouldBindJSON(&req) != nil || !req.Delete {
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
	backupNow("del")
	removeCanvas(cv, "")
	scheduleSave()
	c.JSON(200, gin.H{"ok": true})
}
