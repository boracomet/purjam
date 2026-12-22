package main

import (
	"crypto/hmac"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// "Continue with Google" (OpenID Connect, authorization-code flow). It turns
// on when GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set. In the Google
// Cloud console the OAuth client's authorised redirect URI must be
// <PUBLIC_URL>/auth/google/callback; PUBLIC_URL defaults to the address the
// request came in on (http://localhost:8080 while developing).
//
// A Google sign-in matches an account by its Google id, then by a verified
// email address (so a password account with the same email gets linked),
// and otherwise opens a new account, under the same invite rule as
// registering with a password.

func googleEnabled() bool {
	c := conf()
	return c.GoogleID != "" && c.GoogleSecret != ""
}

func publicURL(c *gin.Context) string {
	if u := conf().PublicURL; u != "" {
		return u
	}
	scheme := "http"
	if c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https" {
		scheme = "https"
	}
	return scheme + "://" + c.Request.Host
}

// httpsReq reports a request that came over HTTPS, directly or through a
// TLS-terminating proxy, so cookies get the Secure flag.
func httpsReq(c *gin.Context) bool {
	return c.Request.TLS != nil || c.GetHeader("X-Forwarded-Proto") == "https"
}

// safeNext keeps redirects on this site.
func safeNext(s string) string {
	if s == "" || !strings.HasPrefix(s, "/") || strings.HasPrefix(s, "//") || strings.Contains(s, "\\") {
		return "/"
	}
	for _, r := range s { // browsers drop tabs and newlines, so "/\t/evil.com" would become "//evil.com"
		if r < 0x20 || r == 0x7f {
			return "/"
		}
	}
	return s
}

const googleStateCookie = "gst"

func googleStart(c *gin.Context) {
	if !googleEnabled() {
		c.Redirect(http.StatusFound, "/login?error="+url.QueryEscape("Google ile giriş bu sunucuda ayarlı değil"))
		return
	}
	state := hexToken(16)
	next := safeNext(c.Query("next"))
	invite := c.Query("invite")
	v := state + "|" + url.QueryEscape(next) + "|" + url.QueryEscape(invite)
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(googleStateCookie, v+"|"+sign("google:"+v), 600, "/auth/google", "", httpsReq(c), true)
	q := url.Values{
		"client_id":     {conf().GoogleID},
		"redirect_uri":  {publicURL(c) + "/auth/google/callback"},
		"response_type": {"code"},
		"scope":         {"openid email profile"},
		"state":         {state},
		"prompt":        {"select_account"},
	}
	c.Redirect(http.StatusFound, "https://accounts.google.com/o/oauth2/v2/auth?"+q.Encode())
}

func googleFail(c *gin.Context, msg string) {
	c.Redirect(http.StatusFound, "/login?error="+url.QueryEscape(msg))
}

func googleCallback(c *gin.Context) {
	raw, err := c.Cookie(googleStateCookie)
	c.SetCookie(googleStateCookie, "", -1, "/auth/google", "", httpsReq(c), true)
	parts := strings.Split(raw, "|")
	if err != nil || len(parts) != 4 || !hmac.Equal([]byte(sign("google:"+strings.Join(parts[:3], "|"))), []byte(parts[3])) || parts[0] != c.Query("state") {
		googleFail(c, "Google girişi zaman aşımına uğradı, tekrar dene")
		return
	}
	next, _ := url.QueryUnescape(parts[1])
	invite, _ := url.QueryUnescape(parts[2])
	if e := c.Query("error"); e != "" {
		googleFail(c, "Google girişi iptal edildi")
		return
	}
	info, err := googleUserInfo(c, c.Query("code"))
	if err != nil {
		log.Printf("google girişi: %v", err)
		googleFail(c, "Google ile giriş yapılamadı")
		return
	}
	if !info.EmailVerified || info.Email == "" {
		googleFail(c, "Google hesabının e-postası doğrulanmamış")
		return
	}
	email := strings.ToLower(info.Email)

	authMu.Lock()
	var u *User
	fresh := false
	for _, x := range accounts.Users {
		if x.Google == info.Sub {
			u = x
			if strings.EqualFold(x.Email, email) {
				x.Verified = x.Email
			}
		}
	}
	if u == nil {
		for _, x := range accounts.Users {
			if x.Email != "" && strings.EqualFold(x.Email, email) {
				if x.Google != "" {
					// Another Google account typed this address in. It belongs to the
					// person signing in now, so that account loses it (it still opens
					// with its own Google account) and this one starts fresh. Linking
					// would have handed them an account someone else is signed in to.
					x.Email, x.Verified = "", ""
					continue
				}
				if x.PassHash != "" && x.Verified != x.Email { // that address was never proven on this account: no silent takeover
					authMu.Unlock()
					googleFail(c, "Bu e-postayla şifreli bir hesap var: önce e-posta ve şifrenle giriş yap")
					return
				}
				u = x
				u.Google, u.Verified = info.Sub, x.Email
			}
		}
	}
	iv := findInvite(invite)
	if u == nil {
		if len(accounts.Users) == 0 { // the admin is made at /setup, with the setup token
			authMu.Unlock()
			googleFail(c, "Önce /setup sayfasında admin hesabını oluştur")
			return
		}
		if accounts.RequireLogin && len(accounts.Users) > 0 && iv == nil {
			authMu.Unlock()
			googleFail(c, "Kayıt için geçerli bir davet bağlantısı gerekiyor")
			return
		}
		u = &User{ID: randomID(), Name: uniqueName(info.Name, email), Email: email, Verified: email, Google: info.Sub, Time: nowMs(), Country: country(c)}
		addUser(u)
		fresh = true
	}
	if u.Disabled {
		authMu.Unlock()
		googleFail(c, "Bu hesap kapatılmış")
		return
	}
	if info.Picture != "" && strings.HasPrefix(info.Picture, "https://") {
		u.Avatar = info.Picture
	}
	u.Seen = nowMs()
	saveAccounts()
	cp := *u
	u = &cp
	authMu.Unlock()
	adoptGuest(c, u.ID)
	if fresh {
		afterSignup(u, pageLang(c))
	}
	setSession(c, u)
	if iv != nil {
		next = "/#invite=" + iv.Code // the app opens the invited canvas
	}
	c.Redirect(http.StatusFound, safeNext(next))
}

// uniqueName gives a new Google account a display name nobody has yet.
// Called with authMu held.
func uniqueName(name, email string) string {
	name = strings.TrimSpace(name)
	if n := []rune(name); len(n) < 2 {
		name = strings.Split(email, "@")[0]
	} else if len(n) > 32 {
		name = string(n[:32])
	}
	taken := func(s string) bool {
		for _, u := range accounts.Users {
			if strings.EqualFold(u.Name, s) {
				return true
			}
		}
		return false
	}
	out := name
	for i := 2; taken(out); i++ {
		out = fmt.Sprintf("%s %d", name, i)
	}
	return out
}

type googleInfo struct {
	Sub           string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

// googleUserInfo trades the code for an access token and asks Google who it
// belongs to. Both calls go straight to Google over TLS.
func googleUserInfo(c *gin.Context, code string) (*googleInfo, error) {
	if code == "" {
		return nil, fmt.Errorf("kod yok")
	}
	client := &http.Client{Timeout: 15 * time.Second}
	res, err := client.PostForm("https://oauth2.googleapis.com/token", url.Values{
		"code":          {code},
		"client_id":     {conf().GoogleID},
		"client_secret": {conf().GoogleSecret},
		"redirect_uri":  {publicURL(c) + "/auth/google/callback"},
		"grant_type":    {"authorization_code"},
	})
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	var tok struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, 1<<16)).Decode(&tok); err != nil || tok.AccessToken == "" {
		return nil, fmt.Errorf("token alınamadı: %s %v", tok.Error, err)
	}
	req, _ := http.NewRequest("GET", "https://openidconnect.googleapis.com/v1/userinfo", nil)
	req.Header.Set("Authorization", "Bearer "+tok.AccessToken)
	res2, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res2.Body.Close()
	var info googleInfo
	if err := json.NewDecoder(io.LimitReader(res2.Body, 1<<16)).Decode(&info); err != nil || info.Sub == "" {
		return nil, fmt.Errorf("kullanıcı bilgisi alınamadı: %v", err)
	}
	return &info, nil
}
