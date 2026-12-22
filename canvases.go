package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

// A canvas is one named board. The list of canvases is ordered as the left
// sidebar shows it. A canvas may carry a password: only its bcrypt hash is
// stored, and a browser that knows the password gets an access token, an HMAC
// of the canvas ID and that hash, so a new password voids every old token.

type Canvas struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Time     int64  `json:"time"`
	PassHash string `json:"passHash,omitempty"`
	// Owner is the account that made the canvas; it alone manages access.
	// Members are accounts that opened it (by link or invite) with their role.
	// LinkRole is what a signed-in newcomer gets, Guests what someone without
	// an account gets ("off" keeps them out).
	Owner    string            `json:"owner,omitempty"`
	Members  map[string]string `json:"members,omitempty"`
	LinkRole string            `json:"linkRole,omitempty"`
	Roles    []*Role           `json:"roles,omitempty"` // the owner's own roles, see roles.go
	Guests   string            `json:"guests,omitempty"`
	Expires  int64             `json:"expires,omitempty"` // a trial canvas: deleted after this (ms)
	Board    *BoardState       `json:"board"`
	// A canvas PurJam made itself: which one, and the language it is in now (see samples.go).
	Sample string     `json:"sample,omitempty"`
	Lang   string     `json:"lang,omitempty"`
	Chat   []*Channel `json:"chat,omitempty"` // text channels, see chat.go
	// What keeps hidden things hidden (see roles.go): until when a role gets no
	// activity lines, from whom a deleted card or page was hidden, and the role
	// of someone who left.
	Hush map[string]int64    `json:"hush,omitempty"`
	Lost map[string][]string `json:"lost,omitempty"`
	Left map[string]string   `json:"left,omitempty"`
	undo map[string]*history // per tab, not saved
	rev  int64               // counts what was sent, so patches and boards keep their order
}

type CanvasInfo struct {
	ID     string    `json:"id"`
	Name   string    `json:"name"`
	Cards  int       `json:"cards"`
	People int       `json:"people"`
	Locked bool      `json:"locked"`
	Role   string    `json:"role"`
	Mine   bool      `json:"mine,omitempty"`
	Owner  string    `json:"owner,omitempty"` // the owner's name
	Pages  []PageRef `json:"pages,omitempty"` // to go straight to one; none while it has a single unnamed page
}

// PageRef is a page in the canvas list: what it takes to show and open it.
type PageRef struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Kind string `json:"kind,omitempty"`
}

// pageRefs are the pages this role may know of. A canvas behind a password
// tells nobody but its owner: the list goes out before the password is asked.
func (c *Canvas) pageRefs(role string) []PageRef {
	if role == "" || (c.PassHash != "" && role != roleOwner) {
		return nil
	}
	var out []PageRef
	for _, p := range c.Board.Pages {
		if c.sees(role, p.ID) {
			out = append(out, PageRef{p.ID, p.Name, p.Kind})
		}
	}
	return out
}

var (
	canvases []*Canvas
	secret   []byte // signs access tokens; kept in the data folder
)

func findCanvas(id string) *Canvas {
	for _, c := range canvases {
		if c.ID == id {
			return c
		}
	}
	return nil
}

// Roles, strongest first. A viewer may look, move around, talk and comment;
// an editor may change the canvas; the owner also manages who gets in.
const (
	roleOwner = "owner"
	roleEdit  = "edit"
	roleView  = "view"
)

func cleanRole(r string) string {
	if r == roleEdit {
		return roleEdit
	}
	return roleView
}

// roleOf is the role an account (uid, "" for a guest) has on the canvas, or ""
// when it may not enter. A signed-in newcomer gets LinkRole: anyone with the
// link may come in, like FigJam's "anyone with the link". Called with mu held.
func roleOf(c *Canvas, uid string) string {
	if orphaned(c) {
		return "" // its owner's account is gone: nobody gets in through the link
	}
	if strings.HasPrefix(c.Owner, "g:") { // a guest's trial canvas is theirs alone until they sign up
		if c.Owner == uid {
			return roleOwner
		}
		return ""
	}
	if !isGuest(uid) {
		if c.Owner == uid {
			return roleOwner
		}
		if r, ok := c.Members[uid]; ok {
			return c.asRole(r)
		}
		if c.LinkRole == "off" {
			return "" // only invited accounts
		}
		if r, ok := c.Left[uid]; ok { // leaving and coming back by the link changes no role
			return c.asRole(r)
		}
		return c.asRole(c.LinkRole)
	}
	switch c.Guests {
	case "off":
		return ""
	case roleEdit:
		return roleEdit
	}
	return roleView
}

// orphaned reports a canvas whose owning account was deleted.
func orphaned(c *Canvas) bool {
	return c.Owner != "" && !isGuest(c.Owner) && !accountExists(c.Owner)
}

// closedToLinks reports a canvas nobody else can open by its link: an
// orphan, or a guest's trial canvas.
func closedToLinks(c *Canvas) bool { return orphaned(c) || strings.HasPrefix(c.Owner, "g:") }

// visible reports whether the canvas is in this account's own list: the ones
// it made and the ones it has opened. Called with mu held.
func visible(c *Canvas, uid string) bool {
	if uid == "" {
		return false
	}
	if isGuest(uid) {
		return c.Owner == uid
	}
	_, member := c.Members[uid]
	return c.Owner == uid || member
}

// remember adds a signed-in newcomer to the canvas's members, so it shows in
// their list from now on. Called with mu held; reports a change.
func remember(c *Canvas, uid string) bool {
	if isGuest(uid) || c.Owner == uid {
		return false
	}
	if _, ok := c.Members[uid]; ok {
		return false
	}
	if c.Members == nil {
		c.Members = map[string]string{}
	}
	c.Members[uid] = roleOf(c, uid)
	delete(c.Left, uid)
	return true
}

// leave takes a member off the canvas and remembers their role, so opening the
// link again does not give them another. Called with mu held.
func (c *Canvas) leave(uid string) {
	if r, ok := c.Members[uid]; ok && r != c.LinkRole {
		if c.Left == nil {
			c.Left = map[string]string{}
		}
		c.Left[uid] = r
	}
	delete(c.Members, uid)
}

// homeCanvas is the canvas to open for an account with no canvas named: its
// first own canvas, or a fresh empty one. Called with mu held.
func homeCanvas(uid string) *Canvas {
	for _, c := range canvases {
		if c.Owner == uid {
			return c
		}
	}
	for _, c := range canvases {
		if visible(c, uid) {
			return c
		}
	}
	return sampleCanvas(sampleFirst, uid, langFor(uid))
}

// canvasList is the sidebar list for one account: its own canvases and the
// ones shared with it. A guest sees only the canvas it is on. Called with mu held.
func canvasList(uid, current string) []CanvasInfo {
	out := []CanvasInfo{}
	for _, c := range canvases {
		if visible(c, uid) || (isGuest(uid) && c.ID == current) {
			role := roleOf(c, uid)
			out = append(out, CanvasInfo{c.ID, c.Name, len(c.Board.Cards), c.Board.heads(), c.PassHash != "", role, c.Owner == uid, userCard(c.Owner).Name, c.pageRefs(role)})
		}
	}
	return out
}

// claimCanvases gives canvases made before accounts owned them to the first
// admin, so nothing is left without an owner. Called with mu held, at start.
func claimCanvases(owner string) bool {
	changed := false
	for _, c := range canvases {
		if c.Owner == "" && owner != "" {
			c.Owner, changed = owner, true
		}
		if c.LinkRole == "" { // like a new canvas: only invited people
			c.LinkRole, changed = "off", true
		}
		if c.Guests == "" {
			c.Guests, changed = "off", true
		}
	}
	return changed
}

func cleanName(name, def string) string {
	name = strings.TrimSpace(name)
	if r := []rune(name); len(r) > 48 {
		name = string(r[:48])
	}
	if name == "" {
		return def
	}
	return name
}

func newCanvas(name, owner string) *Canvas {
	// New canvases are private: only the people the owner invites get in.
	c := &Canvas{ID: randomID(), Name: cleanName(name, "Yeni canvas"), Time: nowMs(), Board: emptyBoard(), Owner: owner, LinkRole: "off", Guests: "off"}
	canvases = append(canvases, c)
	return c
}

// sampleCanvas is an empty canvas PurJam makes for someone, named in their language.
func sampleCanvas(kind, owner, lang string) *Canvas {
	c := newCanvas(sampleName(kind, lang), owner)
	c.Sample, c.Lang = kind, lang
	return c
}

func canvasToken(c *Canvas) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(c.ID + ":" + c.PassHash))
	return hex.EncodeToString(m.Sum(nil))
}

// unlocked reports whether a browser with this token is past the password.
func unlocked(c *Canvas, token string) bool {
	return c.PassHash == "" || hmac.Equal([]byte(token), []byte(canvasToken(c)))
}

// canEnter reports whether this account (or guest) with this token may open
// the canvas; see allowed for what it may do there. Called with mu held.
func canEnter(c *Canvas, token, uid string) bool {
	r := roleOf(c, uid)
	return r == roleOwner || (r != "" && unlocked(c, token))
}

func checkPassword(c *Canvas, password string) bool {
	return c.PassHash == "" || bcrypt.CompareHashAndPassword([]byte(c.PassHash), []byte(password)) == nil
}

// setPassword sets or, with an empty password, removes the canvas password.
func setPassword(c *Canvas, password string) error {
	if password == "" {
		c.PassHash = ""
		return nil
	}
	h, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	c.PassHash = string(h)
	return nil
}
