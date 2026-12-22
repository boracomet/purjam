package main

import (
	"net/http"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
)

// A note taken in one tap (/note), on the phone's home screen or shared to
// PurJam from another app, without opening the canvas. The page keeps what
// could not be sent and sends it later, so the note's id comes from it: the
// same note never lands twice.

var noteID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

const inboxRef = "inbox" // Card.Ref of what came in this way: the next one goes beside it

// noteInfo tells the page who is signed in and where they may write.
func noteInfo(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	list := []gin.H{}
	for _, cv := range aiCanvases(u.ID) {
		mu.Lock()
		x := findCanvas(cv["id"].(string))
		ok := x != nil && x.can(cv["role"].(string), "cards")
		mu.Unlock()
		if ok {
			list = append(list, gin.H{"id": cv["id"], "name": cv["name"]})
		}
	}
	c.JSON(http.StatusOK, gin.H{"user": u.ID, "canvases": list})
}

func noteNew(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var in struct {
		ID     string `json:"id"`
		Canvas string `json:"canvas"`
		Text   string `json:"text"`
		Tasks  bool   `json:"tasks"`
	}
	if c.ShouldBindJSON(&in) != nil || !noteID.MatchString(in.ID) || strings.TrimSpace(in.Text) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Not boş"})
		return
	}
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(in.Canvas)
	if cv == nil || !visible(cv, u.ID) || !canEnter(cv, "", u.ID) || closedToLinks(cv) || !cv.can(roleOf(cv, u.ID), "cards") {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bu canvasa not ekleyemiyorsun"})
		return
	}
	b := cv.Board
	if b.card(in.ID) != nil { // it had arrived, only the answer was lost
		c.JSON(http.StatusOK, gin.H{"ok": true})
		return
	}
	title, body := noteParts(in.Text, in.Tasks)
	n := cleanPasted(&Card{Title: title, Body: body, Tasks: in.Tasks && body != ""}, u.Name, nowMs())
	n.ID, n.Ref = in.ID, inboxRef
	page, near := "", (*box)(nil)
	if len(b.Pages) > 0 {
		page = b.Pages[0].ID
	}
	for _, x := range b.Cards {
		if x.Ref == inboxRef && x.Kind == "" && pageOf(b, x) == page {
			w, h := aiSize(x)
			near = &box{x.X, x.Y, w, h}
		}
	}
	w, h := aiSize(n)
	n.X, n.Y = freeSpot(b, page, w, h, near, nil)
	b.Cards = append(b.Cards, n)
	b.note(u.Name, n.Title, "hızlı not ekledi")
	scheduleSave()
	broadcastBoard(cv)
	broadcastList()
	c.JSON(http.StatusOK, gin.H{"ok": true})
}

// noteParts makes a card of plain text: a short first line is its title, and
// as a list every other line is something to do.
func noteParts(text string, tasks bool) (title, body string) {
	text = strings.TrimSpace(strings.ReplaceAll(text, "\r\n", "\n"))
	title, body, _ = strings.Cut(text, "\n")
	title, body = strings.TrimSpace(title), strings.TrimSpace(body)
	if r := []rune(title); len(r) > 120 {
		title, body = strings.TrimSpace(string(r[:60]))+"…", text
	}
	if tasks {
		var lines []string
		for _, l := range strings.Split(body, "\n") {
			if l = strings.TrimSpace(strings.TrimLeft(l, "-*•☐ \t")); l != "" {
				lines = append(lines, l)
			}
		}
		body = strings.Join(lines, "\n")
	}
	return title, body
}
