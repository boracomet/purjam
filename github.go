package main

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// githubRepo is the project's public repository, linked from the landing page.
const githubRepo = "boracomet/purjam"

// The star count is asked of GitHub at most once an hour, so visitors never
// reach GitHub's rate limit; an unknown count (private repo, no network) is null.
var stars struct {
	sync.Mutex
	n    *int
	when time.Time
}

func githubStars(c *gin.Context) {
	stars.Lock()
	defer stars.Unlock()
	if time.Since(stars.when) > time.Hour {
		stars.when = time.Now()
		stars.n = nil
		cl := http.Client{Timeout: 4 * time.Second}
		req, _ := http.NewRequest("GET", "https://api.github.com/repos/"+githubRepo, nil)
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("User-Agent", "purjam")
		if res, err := cl.Do(req); err == nil {
			var r struct {
				Stars *int `json:"stargazers_count"`
			}
			if res.StatusCode == 200 && json.NewDecoder(http.MaxBytesReader(nil, res.Body, 1<<20)).Decode(&r) == nil {
				stars.n = r.Stars
			}
			res.Body.Close()
		}
	}
	c.Header("Cache-Control", "public, max-age=600")
	c.JSON(200, gin.H{"repo": "https://github.com/" + githubRepo, "stars": stars.n})
}
