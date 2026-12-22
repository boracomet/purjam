package main

import (
	"crypto/hmac"
	"fmt"
	"log"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"golang.org/x/crypto/bcrypt"
)

// Forgotten passwords. /forgot asks for the account's e-mail and sends a link
// to /reset#t=<token>. The token is signed, not stored: it names the account
// and an expiry, and its signature also covers the current password hash,
// e-mail and session epoch, so using it once (or changing any of those) voids
// it. It travels in the URL fragment, which browsers send to no server.
//
// The answer is the same whether or not the address has an account.

const resetTTL = time.Hour

func resetSig(u *User, exp string) string {
	return sign("reset:" + strings.Join([]string{u.ID, exp, strconv.Itoa(u.Epoch), u.Email, u.PassHash}, "\n"))
}

func resetToken(u *User, now time.Time) string {
	exp := strconv.FormatInt(now.Add(resetTTL).Unix(), 10)
	return u.ID + "." + exp + "." + resetSig(u, exp)
}

// resetUser is the account a token opens, or nil. Called with authMu held.
func resetUser(token string, now time.Time) *User {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return nil
	}
	if exp, err := strconv.ParseInt(parts[1], 10, 64); err != nil || exp < now.Unix() {
		return nil
	}
	u := findUser(parts[0])
	if u == nil || u.Disabled || u.Email == "" || !hmac.Equal([]byte(resetSig(u, parts[1])), []byte(parts[2])) {
		return nil
	}
	return u
}

// resetReady reports whether this server can mail reset links: SMTP is set,
// and so is the site's address. Without PUBLIC_URL the link would be built
// from the request's Host header, which whoever asks for the mail can forge
// to receive someone else's token; only a local server may do without it.
func resetReady(c *gin.Context) bool {
	if !mailReady() {
		return false
	}
	if conf().PublicURL != "" {
		return true
	}
	u, err := url.Parse("http://" + c.Request.Host)
	if err != nil {
		return false
	}
	h := u.Hostname()
	return h == "localhost" || h == "127.0.0.1" || h == "::1"
}

func forgotPassword(c *gin.Context) {
	var req struct{ Email, Lang string }
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	email, ok := cleanEmail(req.Email)
	if !ok || email == "" {
		c.JSON(400, gin.H{"error": "E-posta adresi geçersiz"})
		return
	}
	if !resetReady(c) {
		c.JSON(503, gin.H{"error": "Bu sunucuda e-posta gönderimi ayarlı değil. Şifreni sıfırlaması için site yöneticisine yaz."})
		return
	}
	// One address gets a few mails an hour at most; past that the answer does
	// not change, so it tells nothing about the account.
	if ok, _ := limitReset.allow(email); ok {
		name, link := "", ""
		authMu.Lock()
		for _, u := range accounts.Users {
			if u.Email != "" && strings.EqualFold(u.Email, email) && !u.Disabled {
				name, link = u.Name, publicURL(c)+"/reset#t="+resetToken(u, time.Now())
			}
		}
		authMu.Unlock()
		if link != "" {
			go func() { // in the background, so timing does not tell either
				if err := sendResetMail(email, name, link, req.Lang); err != nil {
					log.Printf("şifre sıfırlama e-postası gönderilemedi: %v", err)
				}
			}()
		}
	}
	c.JSON(200, gin.H{"ok": true})
}

func sendResetMail(to, name, link, lang string) error {
	if lang == "tr" || lang == "" {
		return sendMail(to, "PurJam şifreni sıfırla", fmt.Sprintf("Merhaba %s,\n\nPurJam hesabın için yeni bir şifre istendi. Yeni şifreni belirlemek için bağlantıyı aç:\n\n%s\n\nBağlantı 1 saat geçerli ve bir kez kullanılabilir. Bunu sen istemediysen bir şey yapmana gerek yok; şifren değişmedi.\n", name, link))
	}
	return sendMail(to, "Reset your PurJam password", fmt.Sprintf("Hi %s,\n\nA new password was requested for your PurJam account. Open this link to choose one:\n\n%s\n\nThe link works once, for 1 hour. If you did not ask for this you can ignore it; your password has not changed.\n", name, link))
}

// resetPassword sets the new password and signs this browser in. With check
// it only says whether the link still works.
func resetPassword(c *gin.Context) {
	var req struct {
		Token, Password string
		Check           bool
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	expired := func() {
		c.JSON(410, gin.H{"error": "Bağlantının süresi dolmuş ya da daha önce kullanılmış. Yeni bir bağlantı iste.", "expired": true})
	}
	authMu.Lock()
	u := resetUser(req.Token, time.Now())
	var name, email string
	if u != nil {
		name, email = u.Name, u.Email
	}
	authMu.Unlock()
	if u == nil {
		expired()
		return
	}
	if req.Check {
		c.JSON(200, gin.H{"name": name, "email": email})
		return
	}
	if why := weakPassword(req.Password, name, email); why != "" {
		c.JSON(400, gin.H{"error": why})
		return
	}
	h, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	authMu.Lock()
	u = resetUser(req.Token, time.Now()) // again: two tabs may race with one link
	if u == nil {
		authMu.Unlock()
		expired()
		return
	}
	if u.Google != "" && u.Verified != u.Email {
		// The address was typed in, not proven, so the linked Google account may
		// be someone else's. Whoever reads this mailbox owns the account now;
		// signing in with a Google account of this address links it again.
		u.Google = ""
	}
	u.PassHash, u.Verified = string(h), u.Email
	u.Epoch++ // every open session ends
	ensureAdmin()
	saveAccounts()
	cp := *u
	authMu.Unlock()
	limitLoginID.forget(strings.ToLower(cp.Name))
	limitLoginID.forget(strings.ToLower(cp.Email))
	limitLoginPC.forget(cp.ID)
	closeSockets(cp.ID)
	adoptGuest(c, cp.ID)
	setSession(c, &cp)
	c.JSON(200, gin.H{"user": userJSON(&cp)})
}
