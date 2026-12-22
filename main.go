package main

import (
	"bytes"
	"context"
	"embed"
	"errors"
	"html"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/gin-gonic/gin"
)

//go:embed static
var staticFS embed.FS

// version is set at release time: -ldflags "-X main.version=0.1.0".
var version = "dev"

// withOrigin fills __ORIGIN__ (the link preview tags) with this site's address.
func withOrigin(c *gin.Context, page []byte) []byte {
	return assetVersions(bytes.ReplaceAll(page, []byte("__ORIGIN__"), []byte(html.EscapeString(publicURL(c)))))
}

// build changes with every start, so each deploy asks for new script and
// style URLs: a CDN that ignores no-cache (Cloudflare's browser TTL) still
// serves the new files at once.
var build = strconv.FormatInt(time.Now().Unix(), 36)

var assetRef = regexp.MustCompile(`((?:src|href)="/static/[^"?]+\.(?:js|css))"`)

func assetVersions(page []byte) []byte {
	return assetRef.ReplaceAll(page, []byte(`$1?v=`+build+`"`))
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	if runCLI(os.Args[1:]) {
		return
	}
	addr := env("ADDR", ":8080")
	if os.Getenv("ADDR") == "" && os.Getenv("PORT") != "" { // PaaS (Railway, Render, Fly, Heroku…) hand out PORT
		addr = ":" + os.Getenv("PORT")
	}
	loadData(env("DATA", "data"))
	openBlobs()
	loadConfig()
	loadAccounts()
	seedDemosOnce()
	if owner := firstAdmin(); owner != "" { // canvases and components from before accounts
		mu.Lock()
		if claimCanvases(owner) {
			claimComponents(owner)
			saveNow()
		}
		mu.Unlock()
	}
	announceSetup()
	loadGifs()
	loadPublishes()
	loadAIKeys()
	loadPush()
	loadStats()
	loadSupport()
	go statLoop()
	go pushLoop()
	startBackups()
	go sweepTrials()

	if os.Getenv("GIN_MODE") == "" {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.New()
	r.MaxMultipartMemory = 8 << 20
	r.Use(gin.Recovery())
	r.Use(limitAll)
	r.Use(noIndex)
	r.Use(setupGate)
	// Baseline headers: no MIME sniffing, no full URLs (canvas IDs, invite codes)
	// leaking in Referer, and no framing of the app by other sites (clickjacking).
	// Published pages (/p/…) may be embedded.
	r.Use(func(c *gin.Context) {
		h := c.Writer.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		if !strings.HasPrefix(c.Request.URL.Path, "/p/") && !strings.HasPrefix(c.Request.URL.Path, "/api/p/") {
			h.Set("X-Frame-Options", "DENY")
		}
		// The app's own scripts and styles change with every release: browsers and
		// a CDN in front (Cloudflare) must check back, or a deploy shows up hours
		// late. Images, fonts and sounds may be kept for a day.
		if p := c.Request.URL.Path; strings.HasPrefix(p, "/static/") {
			if c.Query("v") == build || strings.HasPrefix(p, "/static/vendor/") { // the page asks for this very build: a new one has a new address
				h.Set("Cache-Control", "public, max-age=31536000, immutable")
			} else if strings.HasSuffix(p, ".js") || strings.HasSuffix(p, ".css") || strings.HasSuffix(p, ".html") {
				h.Set("Cache-Control", "no-cache")
			} else {
				h.Set("Cache-Control", "public, max-age=86400")
			}
		}
		// JSON bodies stay small; multipart uploads set their own larger limits.
		if c.Request.Method == http.MethodPost && strings.HasPrefix(c.ContentType(), "application/json") {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
		}
	})

	static, _ := fs.Sub(staticFS, "static")
	index, err := fs.ReadFile(static, "index.html")
	if err != nil {
		log.Fatal(err)
	}

	landing, _ := fs.ReadFile(static, "landing.html")
	app := func(c *gin.Context) {
		c.Header("Cache-Control", "no-cache")
		c.Header("X-Page", "app") // for sw.js: this is what opens without internet
		setCSP(c, index, "'none'")
		c.Data(http.StatusOK, "text/html; charset=utf-8", withOrigin(c, index))
	}
	// Someone not signed in gets the landing page; it sends a canvas or
	// invite link (#c=…, #invite=…) on to the app, which lets guests in
	// where the canvas allows them. Signed in, the app opens their canvas.
	r.GET("/", func(c *gin.Context) {
		if currentUser(c) != nil || landing == nil {
			app(c)
			return
		}
		c.Header("Cache-Control", "no-cache")
		setCSP(c, landing, "'none'")
		c.Data(http.StatusOK, "text/html; charset=utf-8", withOrigin(c, landing))
	})
	r.GET("/app", app)
	r.GET("/try", limit(limitCreate), startTrial)
	page := func(name string) gin.HandlerFunc {
		return func(c *gin.Context) {
			raw, err := fs.ReadFile(static, name)
			if err != nil {
				c.Status(http.StatusNotFound)
				return
			}
			c.Header("Cache-Control", "no-cache")
			c.Header("X-Frame-Options", "DENY")
			setCSP(c, raw, "'none'")
			c.Data(http.StatusOK, "text/html; charset=utf-8", withOrigin(c, raw))
		}
	}
	r.GET("/welcome", page("landing.html"))
	r.GET("/welcome-v1", page("landing-v1.html")) // the landing before 0.3.0, kept as a backup
	r.GET("/setup", func(c *gin.Context) {
		if !needsSetup() {
			c.Redirect(http.StatusFound, "/login")
			return
		}
		page("auth.html")(c)
	})
	r.GET("/login", page("auth.html"))
	r.GET("/signup", page("auth.html"))
	r.GET("/forgot", page("auth.html"))
	r.GET("/reset", page("auth.html"))
	r.GET("/admin", page("admin.html"))
	r.GET("/account", page("account.html"))
	r.GET("/connect", page("connect.html"))
	r.GET("/note", page("note.html"))
	r.POST("/note", func(c *gin.Context) { c.Redirect(http.StatusSeeOther, "/note") }) // shared from a phone's share menu: sw.js takes it before it gets here
	r.GET("/api/note", noteInfo)
	r.GET("/api/push", pushInfo)
	r.POST("/api/push", limit(limitAuth), pushOn)
	r.POST("/api/push/off", limit(limitAuth), pushOff)
	r.POST("/api/note", limit(limitNote), noteNew)
	root := func(name, ctype string) gin.HandlerFunc {
		raw, _ := fs.ReadFile(static, name)
		return func(c *gin.Context) {
			c.Header("Cache-Control", "no-cache")
			c.Data(http.StatusOK, ctype, raw)
		}
	}
	r.GET("/sw.js", root("sw.js", "text/javascript; charset=utf-8"))
	r.GET("/manifest.webmanifest", root("manifest.webmanifest", "application/manifest+json"))
	r.Any("/mcp", mcp)
	r.GET("/.well-known/oauth-protected-resource", oauthResource)
	r.GET("/.well-known/oauth-protected-resource/mcp", oauthResource)
	r.GET("/.well-known/oauth-authorization-server", oauthServer)
	r.POST("/oauth/register", oauthRegister)
	r.POST("/oauth/token", oauthToken)
	ai := r.Group("/api/ai")
	ai.GET("", aiOverview)
	ai.POST("/key", limit(limitAuth), aiKeyNew)
	ai.POST("/drop", limit(limitAuth), aiKeyDrop)
	ai.GET("/ask", connectAsk)
	ai.POST("/allow", limit(limitAuth), connectAllow)
	acc := r.Group("/api/account")
	acc.GET("", accountOverview)
	acc.POST("/profile", limit(limitAuth), accountProfile)
	acc.POST("/password", limit(limitAuth), accountPassword)
	acc.POST("/avatar", limit(limitUpload), accountAvatar)
	acc.POST("/canvas", accountCanvas)
	acc.POST("/keys", accountKeys)
	acc.GET("/export", accountExport)
	acc.POST("/delete", limit(limitAuth), accountDelete)
	r.GET("/api/support", supportMine)
	r.POST("/api/support", limit(limitUpload), supportPost)
	r.POST("/api/support/:id", limit(limitUpload), supportPost)
	r.POST("/api/support/:id/state", supportState)
	r.GET("/api/support/file/:name", supportFile)
	r.GET("/auth/google", limit(limitAuth), googleStart)
	r.GET("/auth/google/callback", limit(limitAuth), googleCallback)
	admin := r.Group("/api/admin", requireAdmin)
	admin.GET("/overview", adminOverview)
	admin.GET("/stats", adminStats)
	admin.GET("/person", adminPerson)
	admin.GET("/tickets", adminTickets)
	admin.GET("/links", adminLinks)
	admin.POST("/unlink", adminUnlink)
	admin.POST("/user", adminUser)
	admin.POST("/canvas", adminCanvas)
	admin.POST("/settings", adminSettings)
	admin.GET("/config", adminConfig)
	admin.POST("/config", adminConfig)
	admin.GET("/unused", limit(limitHistory), adminUnused)
	admin.POST("/unused", limit(limitHistory), adminUnused)
	admin.POST("/mailtest", limit(limitMail), adminMailTest)
	r.StaticFS("/static", http.FS(static))
	r.GET("/p/:slug", publishPage(static))
	r.POST("/api/p/:slug", viewPublish)
	r.GET("/api/p/:slug/media/:dir/:name", publishMedia)
	r.GET("/api/sounds", listSounds)
	r.Static("/sounds", soundsDir)
	r.GET("/api/me", me)
	r.GET("/api/github-stars", githubStars)
	r.POST("/api/register", limit(limitAuth), register)
	r.POST("/api/login", limit(limitAuth), login)
	r.POST("/api/forgot", limit(limitAuth), limit(limitMail), forgotPassword)
	r.POST("/api/reset", limit(limitAuth), resetPassword)
	r.POST("/api/logout", logout)
	r.POST("/api/invite/accept", limit(limitAuth), acceptInvite)

	// Everything with canvas content is closed when login is required.
	in := r.Group("/", requireLogin)
	in.GET("/ws", limit(limitSocket), boardSocket)
	in.POST("/api/canvas/:id/unlock", limit(limitAuth), unlockCanvas)
	in.POST("/api/canvas/:id/upload", limit(limitUpload), uploadImage)
	in.GET("/api/canvas/:id/history", limit(limitHistory), canvasHistory)
	in.POST("/api/canvas/:id/restore", limit(limitHistory), restoreCanvas)
	in.POST("/api/search", searchAll)
	in.POST("/api/invite", limit(limitMail), makeInvite)
	in.POST("/api/publish", limit(limitCreate), makePublish)
	in.POST("/api/canvas/:id/file", limit(limitUpload), uploadFile)
	in.GET("/files/:name", serveCanvasFile)
	in.POST("/api/settings", setAuthSettings)
	in.GET("/uploads/:name", func(c *gin.Context) { serveImage(c, c.Param("name")) })
	in.GET("/api/gifs", searchGifs)
	in.GET("/api/gifs/library", gifLibrary)
	in.POST("/api/gifs/use", useGif)
	in.GET("/api/photos", searchPhotos)
	in.POST("/api/photos/use", photoUsed)

	log.Printf("PurJam %s: http://localhost%s", version, addr)
	srv := &http.Server{Addr: addr, Handler: r, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 2 * time.Minute}
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()
	// A deploy stops the old server with SIGTERM: write what is not saved yet.
	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop
	ctx, done := context.WithTimeout(context.Background(), 3*time.Second)
	defer done()
	srv.Shutdown(ctx)
	designIO.Lock()
	mu.Lock() // kept: nothing changes after the last save
	writeDesigns(true)
	saveNow()
	saveStats()
	log.Print("kaydedildi, kapanıyor")
}
