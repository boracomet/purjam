package main

import (
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"

	"github.com/gin-gonic/gin"
)

//go:embed static
var staticFS embed.FS

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

func main() {
	addr := env("ADDR", ":8080")
	loadData(env("DATA", "data"))
	loadAccounts()
	loadGifs()
	loadPublishes()
	startBackups()

	if os.Getenv("GIN_MODE") == "" {
		gin.SetMode(gin.ReleaseMode)
	}
	r := gin.New()
	r.MaxMultipartMemory = 8 << 20
	r.Use(gin.Recovery())

	static, _ := fs.Sub(staticFS, "static")
	index, err := fs.ReadFile(static, "index.html")
	if err != nil {
		log.Fatal(err)
	}

	r.GET("/", func(c *gin.Context) {
		c.Header("Cache-Control", "no-cache")
		c.Data(http.StatusOK, "text/html; charset=utf-8", index)
	})
	r.GET("/welcome", func(c *gin.Context) {
		page, err := fs.ReadFile(static, "landing.html")
		if err != nil {
			c.Status(http.StatusNotFound)
			return
		}
		c.Header("Cache-Control", "no-cache")
		c.Data(http.StatusOK, "text/html; charset=utf-8", page)
	})
	r.StaticFS("/static", http.FS(static))
	r.GET("/p/:slug", publishPage(static))
	r.POST("/api/p/:slug", viewPublish)
	r.GET("/api/p/:slug/media/:dir/:name", publishMedia)
	r.GET("/api/sounds", listSounds)
	r.Static("/sounds", soundsDir)
	r.GET("/api/me", me)
	r.POST("/api/register", register)
	r.POST("/api/login", login)
	r.POST("/api/logout", logout)
	r.POST("/api/invite/accept", acceptInvite)

	// Everything with canvas content is closed when login is required.
	in := r.Group("/", requireLogin)
	in.GET("/ws", boardSocket)
	in.POST("/api/canvas/:id/unlock", unlockCanvas)
	in.POST("/api/canvas/:id/upload", uploadImage)
	in.GET("/api/canvas/:id/history", canvasHistory)
	in.POST("/api/canvas/:id/restore", restoreCanvas)
	in.POST("/api/search", searchAll)
	in.POST("/api/invite", makeInvite)
	in.POST("/api/publish", makePublish)
	in.POST("/api/canvas/:id/file", uploadFile)
	in.GET("/files/:name", serveCanvasFile)
	in.POST("/api/settings", setAuthSettings)
	in.Static("/uploads", uploadsDir())
	in.GET("/api/gifs", searchGifs)
	in.GET("/api/gifs/library", gifLibrary)
	in.POST("/api/gifs/use", useGif)

	log.Printf("PurJam: http://localhost%s", addr)
	if err := r.Run(addr); err != nil {
		log.Fatal(err)
	}
}
