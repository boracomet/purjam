package main

import (
	"crypto/sha256"
	"encoding/base64"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

// The content security policy of the pages. Scripts come from this server
// only, plus the few inline ones a page is shipped with, named by their hash:
// text that slipped into a page as HTML would still run nothing. Images may
// come from anywhere on https (GIFs, photos, pictures in a pasted link), and
// frames only from the services a canvas can embed.

var (
	inlineScript = regexp.MustCompile(`(?s)<script>(.*?)</script>`)
	plainHost    = regexp.MustCompile(`^[a-zA-Z0-9.\-]+(:\d+)?$|^\[[a-fA-F0-9:]+\](:\d+)?$`)
)

const cspFrames = "https://www.youtube-nocookie.com https://open.spotify.com https://player.vimeo.com https://www.loom.com https://docs.google.com https://www.figma.com"

// setCSP names the policy for this page. ancestors is who may frame it.
func setCSP(c *gin.Context, page []byte, ancestors string) {
	scripts := "'self'"
	for _, m := range inlineScript.FindAllSubmatch(page, -1) {
		h := sha256.Sum256(m[1])
		scripts += " 'sha256-" + base64.StdEncoding.EncodeToString(h[:]) + "'"
	}
	if c.GetHeader("CF-Ray") != "" { // behind Cloudflare, whose visitor counts (Web Analytics) are a script it adds
		scripts += " https://static.cloudflareinsights.com"
	}
	sockets := "" // 'self' does not cover websockets in older Safari
	if h := c.Request.Host; plainHost.MatchString(h) {
		sockets = " ws://" + h + " wss://" + h
	}
	c.Header("Content-Security-Policy", strings.Join([]string{
		"default-src 'self'",
		"script-src " + scripts,
		"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
		"font-src 'self' data: https://fonts.gstatic.com",
		"img-src 'self' https: data: blob:",
		"media-src 'self' data: blob:",
		"connect-src 'self' https: data: blob:" + sockets,
		"frame-src 'self' blob: " + cspFrames,
		"worker-src 'self' blob:",
		"object-src 'none'",
		"base-uri 'self'",
		"form-action 'self'",
		"frame-ancestors " + ancestors,
	}, "; "))
}
