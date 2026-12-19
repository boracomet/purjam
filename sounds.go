package main

import (
	"os"
	"path/filepath"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
)

// Sound loops for the music widget are plain audio files in the sounds folder
// next to the binary (SOUNDS overrides it). Nothing is bundled: drop mp3, ogg,
// m4a or wav files in and they show up in the widget.

var soundsDir = env("SOUNDS", "sounds")

func listSounds(c *gin.Context) {
	entries, _ := os.ReadDir(soundsDir)
	out := []gin.H{}
	for _, e := range entries {
		ext := strings.ToLower(filepath.Ext(e.Name()))
		if e.IsDir() || (ext != ".mp3" && ext != ".ogg" && ext != ".m4a" && ext != ".wav") {
			continue
		}
		name := strings.TrimSuffix(e.Name(), filepath.Ext(e.Name()))
		name = strings.NewReplacer("-", " ", "_", " ").Replace(name)
		out = append(out, gin.H{"name": name, "url": "/sounds/" + e.Name()})
	}
	sort.Slice(out, func(i, j int) bool { return out[i]["name"].(string) < out[j]["name"].(string) })
	c.JSON(200, out)
}
