package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// The board model, ported from my.pursae.com's team board (board.go). Each
// canvas has one board shared by every browser on it, guarded by mu. On top of the original cards, edit
// leases and activity log it adds links between cards, a focus route and the
// ADHD fields (energy, minutes, finished).

type Card struct {
	ID       string     `json:"id"`
	Page     string     `json:"page,omitempty"` // which page of the canvas it is on
	Title    string     `json:"title"`
	Body     string     `json:"body"`
	Tasks    bool       `json:"tasks"`
	Done     []bool     `json:"done"`
	X        float64    `json:"x"`
	Y        float64    `json:"y"`
	Color    int        `json:"color"`
	Energy   int        `json:"energy"`  // 0 none, 1 low, 2 medium, 3 high
	Minutes  int        `json:"minutes"` // time estimate, 0 = none
	Finished bool       `json:"finished"`
	Hidden   bool       `json:"hidden"`          // layer hidden on the canvas
	Locked   bool       `json:"locked"`          // layer locked: no move, edit or delete
	NoSee    []string   `json:"noSee,omitempty"` // roles this card is hidden from, see roles.go
	Comp     string     `json:"comp,omitempty"`  // component this card is an instance of
	Image    string     `json:"image,omitempty"` // an image card: its URL, sized W×H
	W        float64    `json:"w,omitempty"`
	H        float64    `json:"h,omitempty"`
	Author   string     `json:"author"`
	Time     int64      `json:"time"`
	Owner    string     `json:"owner,omitempty"` // the tab that holds the edit lease
	Cols     []*KCol    `json:"cols,omitempty"`  // a kanban board: its columns, left to right
	Kind     string     `json:"kind,omitempty"`  // "calendar" for a calendar planner
	View     string     `json:"view,omitempty"`  // a calendar's: "week", "month", or "" for a month until a plan gets a time
	Hours    string     `json:"hours,omitempty"` // the hours its week shows, "8-20"
	Cal      []*CalItem `json:"cal,omitempty"`   // a calendar's entries
	Due      string     `json:"due,omitempty"`
	Blocks   []*Block   `json:"blocks,omitempty"` // a document card's paragraphs
	Stamps   []Stamp    `json:"stamps,omitempty"`
	Comments []*Comment `json:"comments,omitempty"`
	Gif      string     `json:"gif,omitempty"`    // a GIF shown at the top of a note
	Credit   string     `json:"credit,omitempty"` // licence line of a Creative Commons image
	Shape    string     `json:"shape,omitempty"`  // for Kind "shape": rect, circle, diamond, …
	File     string     `json:"file,omitempty"`   // for Kind "file": where the file is kept
	Size     int64      `json:"size,omitempty"`   // a file card's size in bytes
	Layout   string     `json:"layout,omitempty"` // a section that lines up what is in it: row, col or grid
	Gap      int        `json:"gap,omitempty"`    // and the space it leaves between two things
	Ref      string     `json:"ref,omitempty"`    // a live board's key, see live.go
	Live     int64      `json:"live,omitempty"`   // and when an AI last brought it up to date
	Style    string     `json:"style,omitempty"`  // a text's look: "font size [b] [s] [l] align", see textStyle
}

// CalItem is one entry on a calendar planner: a day, an optional time and text.
type CalItem struct {
	ID   string `json:"id"`
	Date string `json:"date"`
	Time string `json:"time,omitempty"`
	End  string `json:"end,omitempty"`
	Text string `json:"text"`
	Done bool   `json:"done,omitempty"`
}

var (
	drawPath = regexp.MustCompile(`^M[0-9MLQ .\-]*$`)
	// a text's look: font, size, then optional bold, strikethrough, list, and the alignment
	textStyle = regexp.MustCompile(`^$|^(sans|serif|mono|hand) (s|m|l|xl|xxl)( b)?( s)?( l)? (left|center|right)$`)
	dateRe    = regexp.MustCompile(`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`)
	hoursRe   = regexp.MustCompile(`^(\d|1\d|2[0-3])-(\d|1\d|2[0-4])$`)
	timeRe    = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
)

// KCol is one kanban column; KItem is a small card inside it.
type KCol struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Items []*KItem `json:"items"`
}

type KItem struct {
	ID   string `json:"id"`
	Text string `json:"text"`
	// on a live board, see live.go
	Ref  string `json:"ref,omitempty"`
	Note string `json:"note,omitempty"`
	URL  string `json:"url,omitempty"`
	Tone string `json:"tone,omitempty"`
}

type Link struct {
	ID    string `json:"id"`
	From  string `json:"from"`
	To    string `json:"to"`
	Style string `json:"style,omitempty"` // elbow, curve (default), arrow, line
}

type Peer struct {
	Name     string   `json:"name"`
	Password string   `json:"password"`
	Color    int      `json:"color"`
	X        *float64 `json:"x,omitempty"`
	Y        *float64 `json:"y,omitempty"`
	Focus    string   `json:"focus,omitempty"`    // body doubling: what they are working on
	Until    int64    `json:"until,omitempty"`    // and when their timer ends
	Verified bool     `json:"verified,omitempty"` // the name comes from an account
	Avatar   string   `json:"avatar,omitempty"`   // the account's photo, set by the server
	Key      string   `json:"key,omitempty"`      // the same person in another tab or on another device has the same key
	Voice    bool     `json:"voice,omitempty"`    // in a voice call
	Room     string   `json:"room,omitempty"`     // which one: a voice channel, or "" for the call on the canvas
	Muted    bool     `json:"muted,omitempty"`
	Page     string   `json:"page,omitempty"`   // the page they are looking at
	Role     string   `json:"role,omitempty"`   // what they are here, see markRoles
	AI       bool     `json:"ai,omitempty"`     // someone's AI at work, see agent.go
	Say      string   `json:"say,omitempty"`    // cursor chat: what they are typing beside their cursor
	Follow   string   `json:"follow,omitempty"` // whose screen they are watching, see follow.go
}

// heads counts who is here; one person in two tabs is one.
func (b *BoardState) heads() int {
	seen := map[string]bool{}
	for id, p := range b.People {
		if p.AI {
			continue
		}
		if p.Key != "" {
			id = "key:" + p.Key
		}
		seen[id] = true
	}
	return len(seen)
}

type Activity struct {
	Time  int64  `json:"time"`
	Who   string `json:"who"`
	Title string `json:"title"`
	Verb  string `json:"verb"`
}

type BoardState struct {
	Cards  []*Card                   `json:"cards"`
	Links  []*Link                   `json:"links"`
	Route  []string                  `json:"route"`
	People map[string]*Peer          `json:"people"`
	Events []Activity                `json:"events"`
	Vote   *Vote                     `json:"vote,omitempty"`
	Wins   map[string]map[string]int `json:"wins,omitempty"`   // person → day → things finished
	Call   *Call                     `json:"call,omitempty"`   // the voice bubble, while anyone is in it
	Player *Player                   `json:"player,omitempty"` // the turntable: records and what is playing
	Pages  []*Page                   `json:"pages,omitempty"`  // FigJam-style pages; empty means one implicit page
}

type Command struct {
	Signal   json.RawMessage `json:"signal,omitempty"` // WebRTC offer, answer or candidate, relayed as is
	Type     string          `json:"type"`
	X        float64         `json:"x"`
	Y        float64         `json:"y"`
	Tasks    bool            `json:"tasks"`
	ID       string          `json:"id"`
	To       string          `json:"to"`
	Index    int             `json:"index"`
	Lines    []string        `json:"lines"`
	Route    []string        `json:"route"`
	Order    []string        `json:"order"`
	Image    string          `json:"image"`
	Credit   string          `json:"credit"`
	W        float64         `json:"w"`
	H        float64         `json:"h"`
	Comp     string          `json:"comp"`
	Name     string          `json:"name"`
	Password string          `json:"password"`
	Color    int             `json:"color"`
	Item     string          `json:"item"`
	Size     int64           `json:"size"`
	Col      string          `json:"col"`
	IDs      []string        `json:"ids"`
	Moves    []Move          `json:"moves"`
	Cards    []*Card         `json:"cards"` // "paste": cards copied from any canvas (or FigJam)
	Links    []*Link         `json:"links"` // "paste": connectors between those cards
	Files    []*ChatFile     `json:"files"` // "chatSend": what comes with the message
	Ops      []DesignOp      `json:"ops"`   // "dOps": changes to a design, see design.go
	N        int64           `json:"n"`     // likewise: which message this is, for the answer
	V        int64           `json:"v"`     // "dSync": the version of the design this browser has
	Verified bool            `json:"-"`     // set by the server for a signed-in account
	Key      string          `json:"-"`     // set by the server: who this is, see Peer.Key
	Avatar   string          `json:"-"`     // likewise: the account's photo
	AI       bool            `json:"-"`     // likewise: someone's AI, see agent.go
	Group    string          `json:"-"`     // likewise: commands undone as one step
	NewID    string          `json:"-"`     // likewise: the id of the one card pasted
	Put      *KItem          `json:"-"`     // likewise: "kbPut", an item of a live board
	Data     struct {
		Title   *string  `json:"title"`
		Body    *string  `json:"body"`
		Done    []bool   `json:"done"`
		Color   *int     `json:"color"`
		Energy  *int     `json:"energy"`
		Minutes *int     `json:"minutes"`
		Due     *string  `json:"due"`
		Blocks  []*Block `json:"blocks"`
		Gif     *string  `json:"gif"`
		Style   *string  `json:"style"`
	} `json:"data"`
}

const colorCount = 6

// Shapes and connectors, as in the FigJam shape bar.
const shapeColors = 10

var shapeKinds = map[string]bool{"text": true, "rect": true, "circle": true, "diamond": true, "tri": true, "triDown": true, "pill": true, "cyl": true,
	"star": true, "hex": true, "para": true, "bubble": true, "plus": true, "arrowR": true,
	// labels and hand-drawn stickers from the "+" panel (static/stickers.js)
	"tagR": true, "tagL": true,
	"stBulb": true, "stClock": true, "stMusic": true, "stHeart": true, "stCheck": true, "stCross": true, "stAsk": true, "stBang": true,
	"stSpark": true, "stRocket": true, "stCoffee": true, "stFlag": true, "stFire": true, "stTrophy": true, "stEye": true, "stSun": true,
	"stMoon": true, "stTarget": true, "stCat": true, "stArrow": true, "stRing": true, "stLine": true, "stGift": true, "stSmile": true}

// linkURL is what a link card may point to.
var linkURL = regexp.MustCompile(`^https?://[^\s"'<>]{1,900}$`)

var linkStyles = map[string]bool{"elbow": true, "curve": true, "arrow": true, "line": true}

// mu guards every canvas and its board.
var mu sync.Mutex

// maxCards caps one canvas, so a script cannot grow it without end.
// maxLinks does the same for its connectors.
const (
	maxCards = 5000
	maxLinks = 10000
)

func nowMs() int64 { return time.Now().UnixMilli() }

func initialBoard() *BoardState {
	now := nowMs()
	cards := []*Card{
		{ID: "a", Title: "Hoş geldin 👋", Body: "Boş alana çift tıkla: yeni not.\nKartı sürükle, çift tıkla: düzenle.\nB: beyin boşaltma, O: odak rotasını başlat.", X: 80, Y: 80, Color: 0, Time: now - 60000},
		{ID: "b", Title: "Bugünün 3 işi", Body: "E-postaları yanıtla\nSunumu bitir\nYürüyüşe çık", Tasks: true, Done: []bool{false, false, false}, X: 420, Y: 80, Color: 2, Energy: 2, Minutes: 25, Time: now - 50000},
		{ID: "c", Title: "Sunumu bitir", Body: "Son iki slayt ve özet.\nMükemmel değil, bitmiş olsun.", X: 760, Y: 80, Color: 1, Energy: 3, Minutes: 45, Time: now - 40000},
		{ID: "d", Title: "Mola", Body: "Su iç, esne, 5 dakika ekransız.", X: 760, Y: 360, Color: 3, Energy: 1, Minutes: 5, Time: now - 30000},
	}
	b := &BoardState{
		Cards:  cards,
		Links:  []*Link{{ID: "l1", From: "b", To: "c"}, {ID: "l2", From: "c", To: "d"}},
		Route:  []string{"b", "c", "d"},
		People: map[string]*Peer{},
	}
	for _, c := range cards {
		b.Events = append([]Activity{{c.Time, "", c.Title, "ekledi"}}, b.Events...)
	}
	return b
}

func emptyBoard() *BoardState {
	return &BoardState{Cards: []*Card{}, Links: []*Link{}, Route: []string{}, People: map[string]*Peer{}, Events: []Activity{}}
}

func randomID() string {
	b := make([]byte, 16)
	rand.Read(b)
	h := hex.EncodeToString(b)
	return h[:8] + "-" + h[8:12] + "-" + h[12:16] + "-" + h[16:20] + "-" + h[20:]
}

func clampInt(v, lo, hi int) int {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func clampF(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func (b *BoardState) card(id string) *Card {
	for _, c := range b.Cards {
		if c.ID == id {
			return c
		}
	}
	return nil
}

// apply runs one client command. Only the server grants a card lease, and a tab
// ID, not a display name, owns it. It reports whether the board changed in a
// way worth saving.
func (b *BoardState) applyCmd(client string, m Command) bool {
	peer := b.People[client]
	log := func(c *Card, verb string) {
		c.Time = nowMs()
		if peer != nil {
			c.Author = peer.Name
		}
		who := ""
		if peer != nil {
			who = peer.Name
		}
		if len(b.Events) > 0 && verb == "düzenledi" { // someone filling in a table writes many times: one line
			if l := &b.Events[0]; l.Who == who && l.Title == c.Title && l.Verb == verb && c.Time-l.Time < 5*60*1000 {
				l.Time = c.Time
				return
			}
		}
		b.note(who, c.Title, verb)
	}
	release := func(c *Card) {
		if c.Owner != client {
			return
		}
		c.Owner = ""
		if t := strings.TrimSpace(c.Title); t != "" {
			c.Title = t
		} else {
			c.Title = "Başlıksız"
		}
		if c.Tasks {
			done := []bool{}
			var lines []string
			for i, t := range strings.Split(c.Body, "\n") {
				if strings.TrimSpace(t) != "" {
					done = append(done, i < len(c.Done) && c.Done[i])
					lines = append(lines, t)
				}
			}
			c.Done, c.Body = done, strings.Join(lines, "\n")
		}
		if c.Time == 0 {
			log(c, "ekledi")
		} else if c.Time < 0 {
			log(c, "düzenledi")
		}
	}
	releaseAll := func() {
		for _, c := range b.Cards {
			release(c)
		}
	}

	switch m.Type {
	case "join", "leave":
		if peer != nil {
			releaseAll()
		}
		if m.Type == "leave" {
			delete(b.People, client)
		} else {
			name := strings.TrimSpace(m.Name)
			if r := []rune(name); len(r) > 32 {
				name = string(r[:32])
			}
			if name == "" {
				name = "Misafir"
			}
			b.People[client] = &Peer{Name: name, Color: clampInt(m.Color, 0, 7), Verified: m.Verified, Avatar: m.Avatar, Key: m.Key, AI: m.AI}
		}
		return true
	}
	if peer == nil || m.Type == "ping" {
		return false
	}

	if ok, changed := b.social(peer, m); ok {
		return changed
	}
	if ok, changed := b.player(peer, m); ok {
		return changed
	}
	if ok, changed := b.extra(peer, client, m); ok {
		return changed
	}

	switch m.Type {
	case "pointer":
		x, y := m.X, m.Y
		peer.X, peer.Y = &x, &y
		peer.Say = cut(m.Name, 120)
		return false
	case "create":
		releaseAll()
		title := "Yeni not"
		if m.Tasks {
			title = "Yeni görev listesi"
		}
		b.Cards = append(b.Cards, &Card{ID: randomID(), Author: peer.Name, Title: title, Done: []bool{}, Tasks: m.Tasks,
			X: m.X, Y: m.Y, Color: clampInt(m.Color, 0, colorCount-1), Owner: client})
		return true
	case "kanban":
		releaseAll()
		c := &Card{ID: randomID(), Author: peer.Name, Title: "Kanban", Done: []bool{}, X: m.X, Y: m.Y, Time: nowMs(), Cols: []*KCol{
			{ID: randomID(), Name: "Yapılacak", Items: []*KItem{}},
			{ID: randomID(), Name: "Yapılıyor", Items: []*KItem{}},
			{ID: randomID(), Name: "Bitti", Items: []*KItem{}},
		}}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "kanban ekledi"}}, b.Events...)
		return true
	case "shape":
		if !shapeKinds[m.Item] {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cut(strings.TrimSpace(m.Name), 300), Done: []bool{}, Kind: "shape", Shape: m.Item,
			X: m.X, Y: m.Y, W: clampF(m.W, 24, 3000), H: clampF(m.H, 24, 3000), Color: clampInt(m.Color, 0, shapeColors-1), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, "Şekil", "şekil ekledi"}}, b.Events...)
		return true
	case "linkStyle":
		for _, l := range b.Links {
			if l.ID == m.ID && linkStyles[m.Item] {
				l.Style = m.Item
				return true
			}
		}
		return false
	case "section":
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Bölüm"), Done: []bool{}, Kind: "section",
			X: m.X, Y: m.Y, W: clampF(m.W, 160, 6000), H: clampF(m.H, 120, 6000), Color: clampInt(m.Color, 0, colorCount-1), Time: nowMs()}
		b.Cards = append([]*Card{c}, b.Cards...) // behind everything
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "bölüm ekledi"}}, b.Events...)
		return true
	case "doc":
		releaseAll()
		n := 1
		for _, x := range b.Cards {
			if x.Kind == "doc" {
				n++
			}
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Belge") + " " + strconv.Itoa(n), Done: []bool{}, Kind: "doc", X: m.X, Y: m.Y, Owner: client, Time: nowMs(),
			Blocks: []*Block{{T: "h1"}, {T: "p"}}}
		b.Cards = append(b.Cards, c)
		return true
	case "table": // a FigJam-style table: one table block, 3×3 to start
		rows := [][]string{{"", "", ""}, {"", "", ""}, {"", "", ""}}
		c := &Card{ID: randomID(), Author: peer.Name, Title: "Tablo", Done: []bool{}, Kind: "table", X: m.X, Y: m.Y, Time: nowMs(),
			Blocks: []*Block{{T: "table", Rows: rows}}}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "tablo ekledi"}}, b.Events...)
		return true
	case "mermaid": // a diagram: its code is the body, drawn in the browser
		if m.Data.Body == nil || strings.TrimSpace(*m.Data.Body) == "" {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Diyagram"), Body: cut(*m.Data.Body, 20000), Done: []bool{}, Kind: "mermaid",
			X: m.X, Y: m.Y, W: clampF(m.W, 60, 4000), H: clampF(m.H, 60, 4000), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "diyagram ekledi"}}, b.Events...)
		return true
	case "code": // a block of code
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Kod"), Done: []bool{}, Kind: "code",
			X: m.X, Y: m.Y, W: clampF(m.W, 120, 4000), H: clampF(m.H, 40, 4000), Time: nowMs()}
		if m.Data.Body != nil {
			c.Body = cut(*m.Data.Body, 20000)
		}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "kod ekledi"}}, b.Events...)
		return true
	case "chatCard": // a text channel on the canvas
		if m.Item == "" || len(m.Item) > 40 {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Sohbet"), Body: m.Item, Done: []bool{}, Kind: "chat",
			X: m.X, Y: m.Y, W: clampF(m.W, 220, 1200), H: clampF(m.H, 200, 1600), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "sohbet ekledi"}}, b.Events...)
		return true
	case "embed": // a player of another site: YouTube, Spotify…
		if m.Data.Body == nil || !validEmbed(*m.Data.Body) {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Video"), Body: *m.Data.Body, Done: []bool{}, Kind: "embed",
			X: m.X, Y: m.Y, W: clampF(m.W, 200, 4000), H: clampF(m.H, 100, 4000), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "bağlantı ekledi"}}, b.Events...)
		return true
	case "video", "pdf": // an uploaded video or PDF, shown in place
		if !validMedia(m.Type, m.Image) {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Dosya"), Done: []bool{}, Kind: m.Type, File: m.Image, Size: m.Size,
			X: m.X, Y: m.Y, W: clampF(m.W, 120, 4000), H: clampF(m.H, 80, 4000), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "dosya paylaştı"}}, b.Events...)
		return true
	case "linkCard": // a web address on the canvas
		if m.Data.Body == nil || !linkURL.MatchString(*m.Data.Body) {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Bağlantı"), Body: *m.Data.Body, Done: []bool{}, Kind: "link", X: m.X, Y: m.Y, Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "bağlantı ekledi"}}, b.Events...)
		return true
	case "calendar":
		releaseAll()
		c := &Card{ID: randomID(), Author: peer.Name, Title: "Takvim", Done: []bool{}, X: m.X, Y: m.Y, Time: nowMs(), Kind: "calendar", Cal: []*CalItem{}}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "takvim ekledi"}}, b.Events...)
		return true
	case "image":
		if !allowedMedia(m.Image) {
			return false
		}
		w, h := clampF(m.W, 40, 2000), clampF(m.H, 40, 2000)
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Resim"), Done: []bool{}, Image: m.Image, Credit: cut(m.Credit, 120),
			X: m.X, Y: m.Y, W: w, H: h, Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "resim ekledi"}}, b.Events...)
		return true
	case "draw": // a pen stroke: an SVG path in the card's own box
		if len(m.Name) > 60000 || !drawPath.MatchString(m.Name) {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: "Çizim", Done: []bool{}, Kind: "draw", Body: m.Name,
			X: m.X, Y: m.Y, W: clampF(m.W, 4, 6000), H: clampF(m.H, 4, 6000), Color: clampInt(m.Color, 0, 7), Minutes: clampInt(m.Index, 1, 3), Time: nowMs()}
		b.Cards = append(b.Cards, c)
		return true
	case "pin": // a comment dropped anywhere on the canvas
		text := cut(strings.TrimSpace(m.Name), 1000)
		if text == "" {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cut(text, 60), Done: []bool{}, Kind: "pin", X: m.X, Y: m.Y, Time: nowMs(),
			Comments: []*Comment{{ID: randomID(), Who: peer.Name, Text: text, Time: nowMs()}}}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "yorum bıraktı"}}, b.Events...)
		return true
	case "file":
		if !fileName.MatchString(strings.TrimPrefix(m.Image, "/files/")) || !strings.HasPrefix(m.Image, "/files/") {
			return false
		}
		if !blobExists("files/" + strings.TrimPrefix(m.Image, "/files/")) {
			return false
		}
		c := &Card{ID: randomID(), Author: peer.Name, Title: cleanName(m.Name, "Dosya"), Done: []bool{}, Kind: "file", File: m.Image,
			Size: m.Size, X: m.X, Y: m.Y, Time: nowMs()}
		b.Cards = append(b.Cards, c)
		b.Events = append([]Activity{{c.Time, peer.Name, c.Title, "dosya paylaştı"}}, b.Events...)
		return true
	case "dump": // brain dump: every line becomes a finished note at once, no lease
		n := 0
		for _, line := range m.Lines {
			line = strings.TrimSpace(line)
			if line == "" || n >= 60 {
				continue
			}
			if r := []rune(line); len(r) > 500 {
				line = string(r[:500])
			}
			c := &Card{ID: randomID(), Author: peer.Name, Title: line, Done: []bool{}, Time: nowMs(),
				X: m.X + float64(n%4)*300, Y: m.Y + float64(n/4)*250, Color: clampInt(m.Color, 0, colorCount-1)}
			b.Cards = append(b.Cards, c)
			n++
		}
		if n > 0 {
			b.Events = append([]Activity{{nowMs(), peer.Name, strings.Repeat("•", min(n, 5)), "beyin boşaltmasıyla " + strconv.Itoa(n) + " not ekledi"}}, b.Events...)
		}
		return n > 0
	case "paste":
		return b.paste(peer.Name, m)
	case "link":
		if len(b.Links) >= maxLinks || m.ID == m.To || b.card(m.ID) == nil || b.card(m.To) == nil {
			return false
		}
		for _, l := range b.Links {
			if (l.From == m.ID && l.To == m.To) || (l.From == m.To && l.To == m.ID) {
				return false
			}
		}
		st := m.Item
		if !linkStyles[st] {
			st = ""
		}
		b.Links = append(b.Links, &Link{ID: randomID(), From: m.ID, To: m.To, Style: st})
		return true
	case "unlink":
		keep := []*Link{}
		for _, l := range b.Links {
			if l.ID != m.ID {
				keep = append(keep, l)
			}
		}
		b.Links = keep
		return true
	case "route":
		seen := map[string]bool{}
		route := []string{}
		for _, id := range m.Route {
			if !seen[id] && b.card(id) != nil && len(route) < 50 {
				seen[id] = true
				route = append(route, id)
			}
		}
		b.Route = route
		return true
	case "order": // layer order, bottom first
		pos := map[string]int{}
		for i, id := range m.Order {
			pos[id] = i + 1
		}
		cards := append([]*Card{}, b.Cards...)
		sort.SliceStable(cards, func(i, j int) bool { return pos[cards[i].ID] < pos[cards[j].ID] })
		b.Cards = cards
		return true
	}

	c := b.card(m.ID)
	if c == nil || (c.Owner != "" && c.Owner != client) {
		return false
	}
	if c.Locked && (m.Type == "edit" || m.Type == "move" || m.Type == "delete" || m.Type == "write" || strings.HasPrefix(m.Type, "kb") || strings.HasPrefix(m.Type, "cal")) {
		return false
	}
	if strings.HasPrefix(m.Type, "cal") {
		if c.Kind != "calendar" || (c.Owner != "" && c.Owner != client) {
			return false
		}
		return b.calendar(c, m, peer.Name)
	}
	if strings.HasPrefix(m.Type, "kb") {
		if c.Cols == nil || (c.Owner != "" && c.Owner != client) {
			return false
		}
		return b.kanban(c, m, peer.Name)
	}
	switch m.Type {
	case "hide":
		c.Hidden = !c.Hidden
		if c.Hidden {
			release(c)
		}
	case "lock":
		c.Locked = !c.Locked
		if c.Locked {
			release(c)
		}
	case "resize":
		if c.Image == "" && c.Kind != "section" && c.Kind != "shape" && c.Kind != "doc" && c.Kind != "mermaid" && c.Kind != "code" && c.Kind != "chat" && !mediaKind[c.Kind] {
			return false
		}
		min := 40.0
		if c.Kind == "shape" && c.Shape == "text" {
			min = 12 // a text box hugs one line of small type
		}
		max := 4000.0
		if c.Kind == "section" {
			max = sectionMax
		}
		c.W, c.H = clampF(m.W, min, max), clampF(m.H, min, max)
		c.X, c.Y = m.X, m.Y
	case "imageEdit": // cropped, turned or recoloured in the browser: the new picture takes the card over
		if c.Image == "" || c.Locked || !storedFile(m.Image, "uploads") {
			return false
		}
		c.Image = m.Image // its licence line stays
		c.W, c.H = clampF(m.W, 40, 4000), clampF(m.H, 40, 4000)
		c.X, c.Y = m.X, m.Y
	case "detach":
		c.Comp = ""
		log(c, "bileşenden ayırdı")
	case "edit":
		releaseAll()
		c.Owner = client
	case "write":
		if c.Owner != client {
			return false
		}
		if m.Data.Title != nil {
			c.Title = cut(*m.Data.Title, 300)
		}
		if m.Data.Body != nil && c.Kind != "chat" && c.Kind != "embed" && (c.Kind != "link" || linkURL.MatchString(*m.Data.Body)) {
			c.Body = cut(*m.Data.Body, 20000) // the same limits as paste
		}
		if m.Group != "" && m.Tasks && c.Kind == "" && c.Cols == nil && c.Image == "" { // an AI turns a note into a task list
			c.Tasks = true
		}
		if m.Data.Done != nil {
			if len(m.Data.Done) > 1000 {
				m.Data.Done = m.Data.Done[:1000]
			}
			c.Done = m.Data.Done
		}
		if m.Data.Color != nil {
			if c.Kind == "shape" {
				c.Color = clampInt(*m.Data.Color, 0, shapeColors-1)
			} else if c.Kind == "doc" { // 0 is the plain gray spec, 1–6 the note colors
				c.Color = clampInt(*m.Data.Color, 0, colorCount)
			} else {
				c.Color = clampInt(*m.Data.Color, 0, colorCount-1)
			}
		}
		if m.Data.Energy != nil {
			c.Energy = clampInt(*m.Data.Energy, 0, 3)
		}
		if m.Data.Minutes != nil {
			c.Minutes = clampInt(*m.Data.Minutes, 0, 600)
		}
		if m.Data.Blocks != nil && c.Kind == "doc" {
			c.Blocks = cleanBlocks(m.Data.Blocks)
		}
		if m.Data.Blocks != nil && c.Kind == "table" {
			if bl := cleanBlocks(m.Data.Blocks); len(bl) == 1 && bl[0].T == "table" && len(bl[0].Rows) > 0 {
				c.Blocks = bl
			}
		}
		if m.Data.Gif != nil && (*m.Data.Gif == "" || allowedMedia(*m.Data.Gif)) && c.Kind == "" && c.Cols == nil && c.Image == "" {
			c.Gif = *m.Data.Gif
		}
		if m.Data.Style != nil && c.Kind == "shape" && textStyle.MatchString(*m.Data.Style) {
			c.Style = *m.Data.Style
		}
		if m.Data.Due != nil && (*m.Data.Due == "" || dateRe.MatchString(*m.Data.Due)) {
			c.Due = *m.Data.Due
		}
		if c.Time > 0 {
			c.Time = -c.Time
		}
	case "release":
		release(c)
	case "move":
		if c.Kind == "section" {
			b.moveSection(c, m.X, m.Y, client, m.IDs)
		} else {
			c.X, c.Y = m.X, m.Y
		}
	case "shapeKind":
		if c.Kind != "shape" || !shapeKinds[m.Item] {
			return false
		}
		c.Shape = m.Item
	case "rename": // a section's name or a shape's text, no lease needed
		if c.Kind == "shape" {
			c.Title = cut(strings.TrimSpace(m.Name), 300)
			break
		}
		if c.Kind != "section" && c.Kind != "doc" && c.Kind != "link" && !mediaKind[c.Kind] {
			return false
		}
		c.Title = cleanName(m.Name, c.Title)
	case "tick":
		if c.Owner != "" || m.Index < 0 || m.Index >= 1000 {
			return false
		}
		for len(c.Done) <= m.Index {
			c.Done = append(c.Done, false)
		}
		c.Done[m.Index] = !c.Done[m.Index]
		verb := "bir görevi yeniden açtı"
		if c.Done[m.Index] {
			verb = "bir görevi tamamladı"
			b.win(peer.Name)
		}
		log(c, verb)
	case "finish":
		c.Finished = !c.Finished
		verb := "yeniden açtı"
		if c.Finished {
			verb = "tamamladı"
			b.win(peer.Name)
		}
		log(c, verb)
	case "delete":
		if c.Owner != client {
			return false
		}
		log(c, "sildi")
		keep := []*Card{}
		for _, x := range b.Cards {
			if x != c {
				keep = append(keep, x)
			}
		}
		b.Cards = keep
		links := []*Link{}
		for _, l := range b.Links {
			if l.From != c.ID && l.To != c.ID {
				links = append(links, l)
			}
		}
		b.Links = links
		route := []string{}
		for _, id := range b.Route {
			if id != c.ID {
				route = append(route, id)
			}
		}
		b.Route = route
	default:
		return false
	}
	return true
}

// kanban runs one command on a kanban card's columns and items. These need no
// lease: each is a small change, as ticking a task is.
func (b *BoardState) kanban(c *Card, m Command, who string) bool {
	text := func(max int) string {
		t := strings.TrimSpace(m.Name)
		if r := []rune(t); len(r) > max {
			t = string(r[:max])
		}
		return t
	}
	col := func(id string) (int, *KCol) {
		for i, k := range c.Cols {
			if k.ID == id {
				return i, k
			}
		}
		return -1, nil
	}
	item := func(id string) (*KCol, int) {
		for _, k := range c.Cols {
			for i, it := range k.Items {
				if it.ID == id {
					return k, i
				}
			}
		}
		return nil, -1
	}
	switch m.Type {
	case "kbLive", "kbPut": // only from an AI: a browser cannot send Group
		if m.Group == "" {
			return false
		}
		if m.Type == "kbPut" {
			return c.livePut(m.Col, m.Index, m.Put)
		}
		return len(m.Cards) == 1 && c.liveCols(m.Cards[0])
	case "kbTitle":
		if t := text(80); t != "" {
			c.Title = t
			c.Time = nowMs()
		}
	case "kbAdd":
		_, k := col(m.Col)
		t := text(300)
		if k == nil || t == "" || len(k.Items) >= 200 {
			return false
		}
		k.Items = append(k.Items, &KItem{ID: randomID(), Text: t})
		c.Time = nowMs()
	case "kbText":
		k, i := item(m.Item)
		if k == nil {
			return false
		}
		if t := text(300); t != "" {
			k.Items[i].Text = t
		} else {
			k.Items = append(k.Items[:i], k.Items[i+1:]...)
		}
	case "kbDel":
		k, i := item(m.Item)
		if k == nil {
			return false
		}
		k.Items = append(k.Items[:i], k.Items[i+1:]...)
	case "kbMove":
		from, i := item(m.Item)
		ti, to := col(m.Col)
		if from == nil || to == nil {
			return false
		}
		it := from.Items[i]
		from.Items = append(from.Items[:i], from.Items[i+1:]...)
		at := clampInt(m.Index, 0, len(to.Items))
		to.Items = append(to.Items[:at], append([]*KItem{it}, to.Items[at:]...)...)
		if from != to && ti == len(c.Cols)-1 {
			b.Events = append([]Activity{{nowMs(), who, it.Text, "kanbanda bitirdi"}}, b.Events...)
			b.win(who)
			if len(b.Events) > 100 {
				b.Events = b.Events[:100]
			}
		}
	case "kbCol": // rename a column, or add one when col is empty
		if m.Col == "" {
			if len(c.Cols) >= 12 {
				return false
			}
			name := text(40)
			if name == "" {
				name = "Yeni sütun"
			}
			c.Cols = append(c.Cols, &KCol{ID: randomID(), Name: name, Items: []*KItem{}})
			return true
		}
		_, k := col(m.Col)
		if k == nil || text(40) == "" {
			return false
		}
		k.Name = text(40)
	case "kbColDel":
		i, k := col(m.Col)
		if k == nil || len(c.Cols) < 2 {
			return false
		}
		c.Cols = append(c.Cols[:i], c.Cols[i+1:]...)
	case "kbColMove":
		i, k := col(m.Col)
		if k == nil {
			return false
		}
		j := clampInt(m.Index, 0, len(c.Cols)-1)
		c.Cols = append(c.Cols[:i], c.Cols[i+1:]...)
		c.Cols = append(c.Cols[:j], append([]*KCol{k}, c.Cols[j:]...)...)
	default:
		return false
	}
	return true
}

// timeSpan reads "14:30", "14:30-16:00" or nothing.
func timeSpan(s string) (start, end string, ok bool) {
	start, end, two := strings.Cut(s, "-")
	if s != "" && !timeRe.MatchString(start) || two && (!timeRe.MatchString(end) || end <= start) {
		return "", "", false
	}
	return start, end, true
}

// minutes of a checked "14:30" since midnight.
func minutes(t string) int {
	if len(t) != 5 {
		return 0
	}
	return int(t[0]-'0')*600 + int(t[1]-'0')*60 + int(t[3]-'0')*10 + int(t[4]-'0')
}

func okHours(s string) bool {
	a, b, _ := strings.Cut(s, "-")
	from, _ := strconv.Atoi(a)
	to, _ := strconv.Atoi(b)
	return hoursRe.MatchString(s) && from < to
}

// calendar runs one command on a calendar planner's entries. The date comes in
// Col, the time in To, the text in Name, the entry in Item.
func (b *BoardState) calendar(c *Card, m Command, who string) (ok bool) {
	text := strings.TrimSpace(m.Name)
	if r := []rune(text); len(r) > 200 {
		text = string(r[:200])
	}
	find := func() int {
		for i, it := range c.Cal {
			if it.ID == m.Item {
				return i
			}
		}
		return -1
	}
	start, end, okTime := timeSpan(m.To)
	if (m.Type == "calAdd" || m.Type == "calText") && start != "" && okTime && c.View == "" {
		defer func() {
			if ok {
				c.View = "week" // hours are of use now
			}
		}()
	}
	switch m.Type {
	case "calTitle":
		if text == "" {
			return false
		}
		if r := []rune(text); len(r) > 80 {
			text = string(r[:80])
		}
		c.Title = text
	case "calAdd":
		if !dateRe.MatchString(m.Col) || !okTime || text == "" || len(c.Cal) >= 2000 {
			return false
		}
		c.Cal = append(c.Cal, &CalItem{ID: randomID(), Date: m.Col, Time: start, End: end, Text: text})
		c.Time = nowMs()
	case "calText":
		i := find()
		if i < 0 || !okTime {
			return false
		}
		if text == "" {
			c.Cal = append(c.Cal[:i], c.Cal[i+1:]...)
		} else {
			c.Cal[i].Text, c.Cal[i].Time, c.Cal[i].End = text, start, end
		}
	case "calMove":
		i := find()
		if i < 0 || !dateRe.MatchString(m.Col) || (m.To != "-" && !okTime) {
			return false
		}
		it := c.Cal[i]
		it.Date = m.Col
		switch {
		case m.To == "-": // to the whole day
			it.Time, it.End = "", ""
		case start != "": // as long as it was
			if it.End != "" {
				if to := minutes(start) + minutes(it.End) - minutes(it.Time); to < 24*60 {
					it.End = fmt.Sprintf("%02d:%02d", to/60, to%60)
				} else {
					it.End = "23:59"
				}
			}
			it.Time = start
		}
	case "calView":
		if m.Name != "week" && m.Name != "month" {
			return false
		}
		c.View = m.Name
	case "calHours":
		if !okHours(m.To) {
			return false
		}
		c.Hours = m.To
	case "calDone":
		i := find()
		if i < 0 {
			return false
		}
		c.Cal[i].Done = !c.Cal[i].Done
		if c.Cal[i].Done {
			b.Events = append([]Activity{{nowMs(), who, c.Cal[i].Text, "takvimde tamamladı"}}, b.Events...)
			b.win(who)
			if len(b.Events) > 100 {
				b.Events = b.Events[:100]
			}
		}
	case "calDel":
		i := find()
		if i < 0 {
			return false
		}
		c.Cal = append(c.Cal[:i], c.Cal[i+1:]...)
	default:
		return false
	}
	return true
}

func (b *BoardState) json() []byte {
	out, _ := json.Marshal(b)
	return out
}
