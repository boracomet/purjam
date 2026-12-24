package main

import (
	"net/http"
	"sort"
	"strings"

	"github.com/gin-gonic/gin"
)

// What is open to the outside: which links there are, for the admins, and
// that none of them ends up in a search engine.

// searchable: only the landing page, in each of its languages, and the sign-in pages may be found by a
// search. Anything a link opens (a canvas, an invite, a published section and
// its files) and everything else says noindex. robots.txt must not block
// these addresses: a crawler that is kept out never reads the noindex, and
// may list the bare address it saw on another site.
func searchable(path string) bool {
	switch path {
	case "/", "/welcome", "/login", "/signup", "/robots.txt", "/sitemap.xml", "/favicon.ico", "/manifest.webmanifest", "/sw.js":
		return true
	}
	return strings.HasPrefix(path, "/static/") || landingPath(path)
}

func noIndex(c *gin.Context) {
	if !searchable(c.Request.URL.Path) {
		c.Header("X-Robots-Tag", "noindex, nofollow, noarchive")
	}
}

// adminLinks lists the published sections, the canvases that open by link and
// the invites still waiting. Invite codes stay out: one lets its holder in.
func adminLinks(c *gin.Context) {
	type pub struct {
		Slug     string `json:"slug"`
		Canvas   string `json:"canvas"`
		Name     string `json:"name"`
		Section  string `json:"section"`
		Owner    string `json:"owner"`
		OwnerID  string `json:"uid"`
		By       string `json:"by"`
		Time     int64  `json:"time"`
		Exp      int64  `json:"exp"`
		Password bool   `json:"password"`
	}
	type open struct {
		ID      string `json:"id"`
		Name    string `json:"name"`
		Owner   string `json:"owner"`
		OwnerID string `json:"uid"`
		Link    string `json:"link"` // off, view, edit, or "role" with its name
		Role    string `json:"role,omitempty"`
		Guests  string `json:"guests"`
		Locked  bool   `json:"locked"`
	}
	type invite struct {
		Canvas string `json:"canvas"`
		By     string `json:"by"`
		Exp    int64  `json:"exp"`
	}
	pubs, opens, invites := []pub{}, []open{}, []invite{}
	var live []Publish
	pubMu.Lock()
	for _, p := range publishes {
		if p.Exp > nowMs() {
			live = append(live, *p)
		}
	}
	pubMu.Unlock()
	var asked []Invite
	authMu.Lock()
	for _, iv := range accounts.Invites {
		if iv.Exp > nowMs() {
			asked = append(asked, *iv)
		}
	}
	authMu.Unlock()

	mu.Lock()
	for _, p := range live {
		cv := findCanvas(p.Canvas)
		if cv == nil {
			continue // its page says it is gone
		}
		for _, k := range cv.Board.Cards {
			if k.ID == p.Section {
				pubs = append(pubs, pub{p.Slug, cv.ID, cv.Name, k.Title, userCard(cv.Owner).Name, cv.Owner, p.By, p.Time, p.Exp, p.Hash != ""})
			}
		}
	}
	for _, cv := range canvases {
		if cv.LinkRole == "off" && cv.Guests == "off" {
			continue
		}
		o := open{ID: cv.ID, Name: cv.Name, Owner: userCard(cv.Owner).Name, OwnerID: cv.Owner, Link: cv.asLinkRole(cv.LinkRole), Guests: cv.Guests, Locked: cv.PassHash != ""}
		for _, r := range cv.Roles {
			if r.ID == o.Link {
				o.Link, o.Role = "role", r.Name
			}
		}
		opens = append(opens, o)
	}
	for _, iv := range asked {
		name := ""
		if cv := findCanvas(iv.Canvas); cv != nil {
			name = cv.Name
		}
		invites = append(invites, invite{name, iv.By, iv.Exp})
	}
	mu.Unlock()
	sort.Slice(pubs, func(i, j int) bool { return pubs[i].Time > pubs[j].Time })
	sort.Slice(invites, func(i, j int) bool { return invites[i].Exp > invites[j].Exp })
	c.JSON(http.StatusOK, gin.H{"published": pubs, "open": opens, "invites": invites})
}

// adminUnlink closes one: a published section by its slug, or a canvas to
// everyone who was not invited by name.
func adminUnlink(c *gin.Context) {
	var req struct {
		Slug   string `json:"slug"`
		Canvas string `json:"canvas"`
	}
	c.ShouldBindJSON(&req)
	done := false
	if req.Slug != "" {
		pubMu.Lock()
		if p := findPublish(req.Slug); p != nil {
			p.Exp, done = 0, true
			savePublishes()
		}
		pubMu.Unlock()
	} else {
		mu.Lock()
		if cv := findCanvas(req.Canvas); cv != nil {
			cv.LinkRole, cv.Guests, done = "off", "off", true
			kickGuests(cv)
			scheduleSave()
			broadcastList()
		}
		mu.Unlock()
	}
	if !done {
		c.JSON(http.StatusNotFound, gin.H{"error": "Bu bağlantı artık açık değil"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"ok": true})
}
