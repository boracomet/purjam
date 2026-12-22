package main

import (
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log"
	"mime"
	"net"
	"net/mail"
	"net/smtp"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Server settings an admin can make in the admin panel: Google sign-in and
// SMTP for e-mail. They are kept in the database; an environment variable is
// used for any setting left empty there, so existing setups keep working.
// Secrets are never sent back to the browser, only whether they are set.

type serverConfig struct {
	GoogleID     string `json:"googleId,omitempty"`
	GoogleSecret string `json:"googleSecret,omitempty"`
	PublicURL    string `json:"publicUrl,omitempty"`
	SMTPHost     string `json:"smtpHost,omitempty"`
	SMTPPort     int    `json:"smtpPort,omitempty"`
	SMTPUser     string `json:"smtpUser,omitempty"`
	SMTPPass     string `json:"smtpPass,omitempty"`
	SMTPFrom     string `json:"smtpFrom,omitempty"`
	UnsplashKey  string `json:"unsplashKey,omitempty"`
}

var (
	cfgMu sync.Mutex
	cfg   serverConfig
)

func loadConfig() {
	if raw, ok := dbGet("config"); ok {
		if err := json.Unmarshal(raw, &cfg); err != nil {
			log.Printf("ayarlar okunamadı: %v", err)
		}
	}
}

// setting is the stored value, or the environment variable when none is stored.
func setting(stored, envKey string) string {
	if stored != "" {
		return stored
	}
	return os.Getenv(envKey)
}

func conf() serverConfig {
	cfgMu.Lock()
	defer cfgMu.Unlock()
	c := cfg
	c.GoogleID = setting(c.GoogleID, "GOOGLE_CLIENT_ID")
	c.GoogleSecret = setting(c.GoogleSecret, "GOOGLE_CLIENT_SECRET")
	c.PublicURL = strings.TrimRight(setting(c.PublicURL, "PUBLIC_URL"), "/")
	c.SMTPHost = setting(c.SMTPHost, "SMTP_HOST")
	c.UnsplashKey = setting(c.UnsplashKey, "UNSPLASH_ACCESS_KEY")
	if c.SMTPPort == 0 {
		c.SMTPPort, _ = strconv.Atoi(os.Getenv("SMTP_PORT"))
	}
	if c.SMTPPort == 0 {
		c.SMTPPort = 587
	}
	c.SMTPUser = setting(c.SMTPUser, "SMTP_USER")
	c.SMTPPass = setting(c.SMTPPass, "SMTP_PASS")
	c.SMTPFrom = setting(c.SMTPFrom, "SMTP_FROM")
	if c.SMTPFrom == "" {
		c.SMTPFrom = c.SMTPUser
	}
	return c
}

func mailReady() bool { c := conf(); return c.SMTPHost != "" && c.SMTPFrom != "" }

// configView is what the admin panel shows: values, but secrets only as set or not.
func configView(c *gin.Context) gin.H {
	v := conf()
	return gin.H{
		"googleId": v.GoogleID, "googleSecretSet": v.GoogleSecret != "", "googleOn": v.GoogleID != "" && v.GoogleSecret != "",
		"callback":  publicURL(c) + "/auth/google/callback",
		"publicUrl": v.PublicURL,
		"smtpHost":  v.SMTPHost, "smtpPort": v.SMTPPort, "smtpUser": v.SMTPUser, "smtpPassSet": v.SMTPPass != "", "smtpFrom": v.SMTPFrom,
		"mailOn":     mailReady(),
		"unsplashOn": unsplashKey() != "",
	}
}

func adminConfig(c *gin.Context) {
	if c.Request.Method == "GET" {
		c.JSON(200, configView(c))
		return
	}
	// A nil field is left as it is; an empty string clears it.
	var req struct {
		GoogleID     *string `json:"googleId"`
		GoogleSecret *string `json:"googleSecret"`
		PublicURL    *string `json:"publicUrl"`
		SMTPHost     *string `json:"smtpHost"`
		SMTPPort     *int    `json:"smtpPort"`
		SMTPUser     *string `json:"smtpUser"`
		SMTPPass     *string `json:"smtpPass"`
		SMTPFrom     *string `json:"smtpFrom"`
		UnsplashKey  *string `json:"unsplashKey"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	set := func(dst *string, v *string) {
		if v != nil {
			*dst = strings.TrimSpace(*v)
		}
	}
	cfgMu.Lock()
	next := cfg // checked first, so a refused change is not half applied
	set(&next.GoogleID, req.GoogleID)
	set(&next.GoogleSecret, req.GoogleSecret)
	set(&next.PublicURL, req.PublicURL)
	set(&next.SMTPHost, req.SMTPHost)
	set(&next.SMTPUser, req.SMTPUser)
	set(&next.SMTPPass, req.SMTPPass)
	set(&next.SMTPFrom, req.SMTPFrom)
	set(&next.UnsplashKey, req.UnsplashKey)
	if req.UnsplashKey != nil { // a new key starts afresh
		photoMu.Lock()
		unsplashRest = time.Time{}
		photoMu.Unlock()
	}
	if req.SMTPPort != nil && *req.SMTPPort >= 0 && *req.SMTPPort < 65536 {
		next.SMTPPort = *req.SMTPPort
	}
	if next.PublicURL != "" && !strings.HasPrefix(next.PublicURL, "http://") && !strings.HasPrefix(next.PublicURL, "https://") {
		cfgMu.Unlock()
		c.JSON(400, gin.H{"error": "Site adresi http:// ya da https:// ile başlamalı"})
		return
	}
	cfg = next
	raw, _ := json.Marshal(cfg)
	cfgMu.Unlock()
	if err := dbPut("config", raw); err != nil {
		c.JSON(500, gin.H{"error": "Kaydedilemedi"})
		return
	}
	c.JSON(200, configView(c))
}

// adminMailTest sends a test e-mail to the admin's own address.
func adminMailTest(c *gin.Context) {
	u := currentUser(c)
	if u.Email == "" {
		c.JSON(400, gin.H{"error": "Hesabında e-posta adresi yok"})
		return
	}
	if !mailReady() {
		c.JSON(400, gin.H{"error": "Önce SMTP sunucusunu ve gönderen adresini kaydet"})
		return
	}
	if err := sendMail(u.Email, "PurJam e-posta denemesi", "Merhaba "+u.Name+",\n\nPurJam e-posta ayarların çalışıyor.\n"); err != nil {
		c.JSON(502, gin.H{"error": "Gönderilemedi: " + err.Error()})
		return
	}
	c.JSON(200, gin.H{"sent": u.Email})
}

func sendInviteMail(to, from, canvas, role, roleName, link string) error {
	what := "görüntüleyebilirsin"
	if role == roleEdit {
		what = "düzenleyebilirsin"
	}
	if roleName != "" {
		what = "“" + roleName + "” rolüyle kullanabilirsin"
	}
	subj := from + " seni PurJam'e davet etti"
	body := fmt.Sprintf("Merhaba,\n\n%s seni PurJam'de bir canvasa davet etti", from)
	if canvas != "" {
		subj = from + " seni “" + canvas + "” canvasına davet etti"
		body = fmt.Sprintf("Merhaba,\n\n%s seni PurJam'deki “%s” canvasına davet etti", from, canvas)
	}
	body += ". Bağlantıyı açınca canvası " + what + ":\n\n" + link + "\n\nBağlantı 7 gün geçerli.\n"
	return sendMail(to, subj, body)
}

// sendMail sends a plain-text e-mail. Port 465 speaks TLS from the start;
// any other port upgrades with STARTTLS when the server offers it. The whole
// exchange has half a minute, so a silent server cannot hold a request.
func sendMail(to, subject, body string) error {
	c := conf()
	if strings.ContainsAny(to+subject, "\r\n") {
		return fmt.Errorf("geçersiz adres")
	}
	from := c.SMTPFrom
	if a, err := mail.ParseAddress(from); err == nil { // "PurJam <x@y>" is fine too
		from = a.Address
	}
	domain := from[strings.LastIndex(from, "@")+1:]
	msg := "From: PurJam <" + from + ">\r\nTo: " + to + "\r\nSubject: " + mime.QEncoding.Encode("utf-8", subject) +
		"\r\nDate: " + time.Now().Format(time.RFC1123Z) + "\r\nMessage-ID: <" + hexToken(16) + "@" + domain + ">" +
		"\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n" +
		strings.ReplaceAll(body, "\n", "\r\n")

	conn, err := net.DialTimeout("tcp", net.JoinHostPort(c.SMTPHost, strconv.Itoa(c.SMTPPort)), 10*time.Second)
	if err != nil {
		return err
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(30 * time.Second))
	tlsConf := &tls.Config{ServerName: c.SMTPHost}
	if c.SMTPPort == 465 {
		conn = tls.Client(conn, tlsConf)
	}
	cl, err := smtp.NewClient(conn, c.SMTPHost)
	if err != nil {
		return err
	}
	defer cl.Close()
	if ok, _ := cl.Extension("STARTTLS"); ok && c.SMTPPort != 465 {
		if err := cl.StartTLS(tlsConf); err != nil {
			return err
		}
	}
	if c.SMTPUser != "" { // PlainAuth itself refuses to send the password without TLS
		if err := cl.Auth(smtp.PlainAuth("", c.SMTPUser, c.SMTPPass, c.SMTPHost)); err != nil {
			return err
		}
	}
	if err := cl.Mail(from); err != nil {
		return err
	}
	if err := cl.Rcpt(to); err != nil {
		return err
	}
	w, err := cl.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write([]byte(msg)); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return cl.Quit()
}
