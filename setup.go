package main

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/gin-gonic/gin"
)

// First run: until the first account exists, every page sends people to
// /setup, and that account (the admin) can only be made with the setup
// token. The token comes from SETUP_TOKEN, or is made once and kept in
// $DATA/setup-token; the server logs it and `purjam setup-token` prints it.
// So someone who finds a fresh server first cannot make themselves admin.

func setupTokenPath() string { return filepath.Join(dataDir, "setup-token") }

// setupToken returns the token, making and saving one if there is none.
func setupToken() string {
	if t := strings.TrimSpace(os.Getenv("SETUP_TOKEN")); t != "" {
		return t
	}
	if raw, err := os.ReadFile(setupTokenPath()); err == nil {
		if t := strings.TrimSpace(string(raw)); len(t) >= 16 {
			return t
		}
	}
	t := randomID() + randomID()
	if err := os.WriteFile(setupTokenPath(), []byte(t+"\n"), 0o600); err != nil {
		log.Printf("setup token kaydedilemedi: %v", err)
	}
	return t
}

func setupOK(given string) bool {
	given = strings.TrimSpace(given)
	return given != "" && subtle.ConstantTimeCompare([]byte(given), []byte(setupToken())) == 1
}

// needsSetup: no account exists yet.
func needsSetup() bool {
	authMu.Lock()
	defer authMu.Unlock()
	return len(accounts.Users) == 0
}

// setupDone forgets the saved token once the admin exists.
func setupDone() { os.Remove(setupTokenPath()) }

// announceSetup logs where and how to finish the first run.
func announceSetup() {
	if !needsSetup() {
		setupDone()
		return
	}
	where := strings.TrimRight(os.Getenv("PUBLIC_URL"), "/")
	if where == "" {
		where = "http://localhost" + env("ADDR", ":8080")
	}
	from := "SETUP_TOKEN"
	if os.Getenv("SETUP_TOKEN") == "" {
		from = setupTokenPath()
	}
	log.Printf("KURULUM: henüz hesap yok. %s/setup adresinde admin hesabını aç.", where)
	log.Printf("KURULUM: setup token: %s  (kaynak: %s; tekrar görmek için: purjam setup-token)", setupToken(), from)
}

// setupGate sends every page to /setup while no account exists.
func setupGate(c *gin.Context) {
	if c.Request.Method == http.MethodGet && needsSetup() {
		p := c.Request.URL.Path
		if p == "/" || p == "/app" || p == "/try" || p == "/welcome" || p == "/welcome-v1" || p == "/login" || p == "/signup" || p == "/forgot" || p == "/reset" || p == "/account" || p == "/admin" {
			c.Redirect(http.StatusFound, "/setup")
			c.Abort()
			return
		}
	}
	c.Next()
}

// runCLI handles `purjam <command>`; it reports whether a command ran.
func runCLI(args []string) bool {
	if len(args) == 0 {
		return false
	}
	switch args[0] {
	case "setup-token":
		dataDir = env("DATA", "data")
		if err := os.MkdirAll(dataDir, 0o755); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		openDB()
		if raw, ok := readStore("accounts", "accounts.json"); ok {
			var a struct{ Users []json.RawMessage }
			if json.Unmarshal(raw, &a) == nil && len(a.Users) > 0 {
				fmt.Println("Kurulum tamamlanmış: bu sunucuda zaten bir admin hesabı var.")
				return true
			}
		}
		fmt.Println(setupToken())
		return true
	case "version", "--version", "-v":
		fmt.Println("PurJam", version)
		return true
	case "help", "--help", "-h":
		fmt.Println("purjam               sunucuyu başlatır (ADDR, DATA, DATABASE_URL… için .env.example)")
		fmt.Println("purjam setup-token   ilk kurulumun setup token'ını yazar")
		fmt.Println("purjam version       sürümü yazar")
		return true
	}
	return false
}
