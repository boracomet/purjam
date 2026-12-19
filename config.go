package main

import (
	"crypto/tls"
	"encoding/json"
	"fmt"
	"log"
	"mime"
	"net"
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
		"mailOn": mailReady(),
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
	set(&cfg.GoogleID, req.GoogleID)
	set(&cfg.GoogleSecret, req.GoogleSecret)
	set(&cfg.PublicURL, req.PublicURL)
	set(&cfg.SMTPHost, req.SMTPHost)
	set(&cfg.SMTPUser, req.SMTPUser)
	set(&cfg.SMTPPass, req.SMTPPass)
	set(&cfg.SMTPFrom, req.SMTPFrom)
	if req.SMTPPort != nil && *req.SMTPPort >= 0 && *req.SMTPPort < 65536 {
		cfg.SMTPPort = *req.SMTPPort
	}
	if cfg.PublicURL != "" && !strings.HasPrefix(cfg.PublicURL, "http://") && !strings.HasPrefix(cfg.PublicURL, "https://") {
		cfgMu.Unlock()
		c.JSON(400, gin.H{"error": "Site adresi http:// ya da https:// ile başlamalı"})
		return
	}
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

func sendInviteMail(to, from, canvas, role, link string) error {
	what := "görüntüleyebilirsin"
	if role == roleEdit {
		what = "düzenleyebilirsin"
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
// any other port upgrades with STARTTLS when the server offers it.
func sendMail(to, subject, body string) error {
	c := conf()
	if strings.ContainsAny(to+subject, "\r\n") {
		return fmt.Errorf("geçersiz adres")
	}
	addr := net.JoinHostPort(c.SMTPHost, strconv.Itoa(c.SMTPPort))
	msg := "From: PurJam <" + c.SMTPFrom + ">\r\nTo: " + to + "\r\nSubject: " + mime.QEncoding.Encode("utf-8", subject) +
		"\r\nDate: " + time.Now().Format(time.RFC1123Z) + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: 8bit\r\n\r\n" +
		strings.ReplaceAll(body, "\n", "\r\n")
	var auth smtp.Auth
	if c.SMTPUser != "" {
		auth = smtp.PlainAuth("", c.SMTPUser, c.SMTPPass, c.SMTPHost)
	}
	if c.SMTPPort != 465 {
		return smtp.SendMail(addr, auth, c.SMTPFrom, []string{to}, []byte(msg))
	}
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: 10 * time.Second}, "tcp", addr, &tls.Config{ServerName: c.SMTPHost})
	if err != nil {
		return err
	}
	cl, err := smtp.NewClient(conn, c.SMTPHost)
	if err != nil {
		return err
	}
	defer cl.Close()
	if auth != nil {
		if err := cl.Auth(auth); err != nil {
			return err
		}
	}
	if err := cl.Mail(c.SMTPFrom); err != nil {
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
