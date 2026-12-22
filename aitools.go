package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// What a connected AI can do. Reading looks through the person's own eyes:
// what their role does not see is not there. Writing goes through an agent
// (agent.go), which sends the same commands as a browser would.

type aiCall struct {
	k    *AIKey
	base string
	ctx  context.Context
}

type aiTool struct {
	name, title, about, schema string
	write, destroys, again     bool
	run                        func(*aiCall, json.RawMessage) (any, error)
}

var errReadOnly = errors.New("This connection may only read. The person can allow changes in PurJam: account menu, Connect your AI.")

// colours by the names an AI would use; there is no telling purple apart, so it has its place too
var (
	noteColors  = []string{"yellow", "blue", "green", "salmon", "purple", "gray"}
	shapeColor  = []string{"white", "gray", "red", "orange", "yellow", "green", "teal", "blue", "lilac", "pink"}
	energyNames = []string{"", "low", "medium", "high"}
	colorAlias  = map[string]string{"red": "salmon", "orange": "salmon", "pink": "salmon", "white": "gray", "teal": "green", "lilac": "purple"}
	shapeAlias  = map[string]string{"salmon": "red", "purple": "lilac"}
)

func colorOf(name, kind string) int {
	name = strings.ToLower(strings.TrimSpace(name))
	list, alias := noteColors, colorAlias
	if kind == "shape" {
		list, alias = shapeColor, shapeAlias
	}
	if a := alias[name]; a != "" {
		name = a
	}
	return max(0, slices.Index(list, name))
}

func colorName(c *Card) string {
	list := noteColors
	if c.Kind == "shape" {
		list = shapeColor
	}
	if c.Color >= 0 && c.Color < len(list) {
		return list[c.Color]
	}
	return ""
}

func readArgs(raw json.RawMessage, into any) error {
	d := json.NewDecoder(bytes.NewReader(raw))
	if err := d.Decode(into); err != nil {
		return fmt.Errorf("The arguments do not fit the schema: %v", err)
	}
	return nil
}

/* ---------- which canvas ---------- */

func (a *aiCall) mayOpen(cv *Canvas) bool {
	return (len(a.k.Canvases) == 0 || slices.Contains(a.k.Canvases, cv.ID)) && visible(cv, a.k.User) && !closedToLinks(cv) && canEnter(cv, "", a.k.User)
}

func (a *aiCall) mayWrite(cv *Canvas) bool {
	return a.k.Write && cv.can(roleOf(cv, a.k.User), "cards")
}

// canvas finds one by id, link or name; without any it is the one the person
// has open, else their first. Called with mu held.
func (a *aiCall) canvas(ref string) (*Canvas, error) {
	ref = strings.TrimSpace(ref)
	if i := strings.Index(ref, "#c="); i >= 0 {
		ref = ref[i+3:]
	}
	if ref == "" {
		hub.Lock()
		open := map[string]int64{} // the tab used last wins
		for id, c := range hub.clients {
			if c.uid == a.k.User && !c.dead && !isAgent(id) {
				open[c.canvas] = max(open[c.canvas], c.used)
			}
		}
		hub.Unlock()
		var first, now *Canvas
		for _, cv := range canvases {
			if !a.mayOpen(cv) {
				continue
			}
			if open[cv.ID] > 0 && (now == nil || open[cv.ID] > open[now.ID]) {
				now = cv
			}
			if first == nil || (cv.Owner == a.k.User && first.Owner != a.k.User) {
				first = cv
			}
		}
		if now != nil {
			return now, nil
		}
		if first == nil {
			return nil, errors.New("This connection has no canvas to work on.")
		}
		return first, nil
	}
	var found []*Canvas
	for _, cv := range canvases {
		if !a.mayOpen(cv) {
			continue
		}
		if cv.ID == ref {
			return cv, nil
		}
		if strings.EqualFold(cv.Name, ref) {
			found = append(found, cv)
		}
	}
	switch len(found) {
	case 0:
		return nil, errors.New("There is no canvas like that open to this connection. Use list_canvases.")
	case 1:
		return found[0], nil
	}
	return nil, errors.New("More than one canvas has that name. Use the id from list_canvases.")
}

func (a *aiCall) link(cv *Canvas) string { return a.base + "/app#c=" + cv.ID }

/* ---------- reading ---------- */

type outTask struct {
	Text string `json:"text"`
	Done bool   `json:"done,omitempty"`
}

type outItem struct {
	ID   string `json:"id"`
	Ref  string `json:"ref,omitempty"`
	Text string `json:"text"`
	Note string `json:"note,omitempty"`
	URL  string `json:"url,omitempty"`
	Tone string `json:"tone,omitempty"`
}

type outColumn struct {
	Name  string    `json:"name"`
	Items []outItem `json:"items"`
}

type outCard struct {
	ID       string      `json:"id"`
	Kind     string      `json:"kind"`
	Title    string      `json:"title,omitempty"`
	Text     string      `json:"text,omitempty"`
	Tasks    []outTask   `json:"tasks,omitempty"`
	Columns  []outColumn `json:"columns,omitempty"`
	Events   []*CalItem  `json:"events,omitempty"`
	Board    string      `json:"board_key,omitempty"`
	Color    string      `json:"color,omitempty"`
	Energy   string      `json:"energy,omitempty"`
	Minutes  int         `json:"minutes,omitempty"`
	Due      string      `json:"due,omitempty"`
	Finished bool        `json:"finished,omitempty"`
	Locked   bool        `json:"locked,omitempty"`
	Section  string      `json:"section,omitempty"`
	By       string      `json:"by,omitempty"`
	Comments []string    `json:"comments,omitempty"`
	X        int         `json:"x"`
	Y        int         `json:"y"`
	W        int         `json:"w"`
	H        int         `json:"h"`
}

func kindName(c *Card) string {
	switch {
	case c.Cols != nil && c.Live > 0:
		return "board"
	case c.Cols != nil:
		return "kanban"
	case c.Image != "":
		return "image"
	case c.Kind == "shape" && c.Shape == "text":
		return "text"
	case c.Kind == "pin":
		return "comment"
	case c.Kind == "draw":
		return "drawing"
	case c.Kind == "" && c.Tasks:
		return "tasks"
	case c.Kind == "":
		return "note"
	}
	return c.Kind
}

func short(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return cut(s, n) + "…"
}

// describe tells an AI about a card; full gives all of its text.
func describe(c *Card, section string, full bool) outCard {
	max := 400
	if full {
		max = 30000
	}
	w, h := aiSize(c)
	o := outCard{ID: c.ID, Kind: kindName(c), Title: c.Title, Color: colorName(c), Minutes: c.Minutes, Due: c.Due, Finished: c.Finished, Locked: c.Locked, Section: section, By: c.Author,
		X: int(c.X), Y: int(c.Y), W: int(w), H: int(h)}
	if c.Energy > 0 && c.Energy < len(energyNames) {
		o.Energy = energyNames[c.Energy]
	}
	switch {
	case c.Cols != nil:
		o.Text = short(c.Body, max)
		o.Board = strings.TrimPrefix(c.Ref, "live:")
		for _, k := range c.Cols {
			col := outColumn{Name: k.Name, Items: []outItem{}}
			for _, it := range k.Items {
				col.Items = append(col.Items, outItem{it.ID, it.Ref, it.Text, it.Note, it.URL, it.Tone})
			}
			o.Columns = append(o.Columns, col)
		}
	case c.Kind == "calendar":
		o.Events = c.Cal
	case c.Kind == "doc" || c.Kind == "table":
		o.Text = short(blocksText(c.Blocks), max)
	case c.Kind == "draw":
		o.Title = ""
	case c.Kind == "" && c.Tasks:
		for i, l := range strings.Split(c.Body, "\n") {
			if strings.TrimSpace(l) != "" {
				o.Tasks = append(o.Tasks, outTask{l, i < len(c.Done) && c.Done[i]})
			}
		}
	default:
		o.Text = short(c.Body, max)
	}
	for _, k := range c.Comments {
		if full || len(o.Comments) < 5 {
			o.Comments = append(o.Comments, k.Who+": "+short(k.Text, max)+map[bool]string{true: " (resolved)"}[k.Done])
		}
	}
	return o
}

func cardWords(c *Card) string {
	p := []string{c.Title, c.Body, blocksText(c.Blocks)}
	for _, k := range c.Cols {
		p = append(p, k.Name)
		for _, it := range k.Items {
			p = append(p, it.Text, it.Note)
		}
	}
	for _, it := range c.Cal {
		p = append(p, it.Text)
	}
	for _, k := range c.Comments {
		p = append(p, k.Text)
	}
	return strings.ToLower(strings.Join(p, "\n"))
}

func pageOf(b *BoardState, c *Card) string {
	if c.Page == "" && len(b.Pages) > 0 {
		return b.Pages[0].ID
	}
	return c.Page
}

// sectionOf is the smallest section a card lies in.
func sectionOf(cards []*Card, c *Card) string {
	id, size := "", math.Inf(1)
	for _, s := range cards {
		if s.Kind == "section" && s != c && c.X >= s.X && c.X < s.X+s.W && c.Y >= s.Y && c.Y < s.Y+s.H && s.W*s.H < size {
			id, size = s.ID, s.W*s.H
		}
	}
	return id
}

// personPage is the page the person has open here. Called with mu held.
func (a *aiCall) personPage(cv *Canvas) string {
	key := chatKey(cv, a.k.User)
	for _, p := range cv.Board.People {
		if p.Key == key && cv.Board.page(p.Page) != nil && !cv.Board.isDesign(p.Page) {
			return p.Page
		}
	}
	return cv.Board.cardPage()
}

func findPage(b *BoardState, ref string) (string, error) {
	for _, p := range b.Pages {
		if p.ID == ref || strings.EqualFold(p.Name, ref) {
			if p.Kind == pageDesign {
				return "", errors.New("“" + p.Name + "” is a design page: it holds frames and shapes, not cards, and cannot be read or changed from here.")
			}
			return p.ID, nil
		}
	}
	return "", errors.New("There is no page like that on this canvas.")
}

func toolList(a *aiCall, _ json.RawMessage) (any, error) {
	type row struct {
		ID    string   `json:"id"`
		Name  string   `json:"name"`
		Link  string   `json:"link"`
		Cards int      `json:"cards"`
		Pages []string `json:"pages,omitempty"`
		Write bool     `json:"can_write"`
		Open  bool     `json:"open_now,omitempty"`
	}
	mu.Lock()
	defer mu.Unlock()
	now, _ := a.canvas("")
	rows := []row{}
	for _, cv := range canvases {
		if !a.mayOpen(cv) {
			continue
		}
		b := cv.veilFor(roleOf(cv, a.k.User)).view(cv.Board)
		r := row{ID: cv.ID, Name: cv.Name, Link: a.link(cv), Cards: len(b.Cards), Write: a.mayWrite(cv), Open: cv == now}
		for _, p := range b.Pages {
			r.Pages = append(r.Pages, p.Name)
		}
		rows = append(rows, r)
	}
	return map[string]any{"canvases": rows, "today": time.Now().Format("2006-01-02 Monday")}, nil
}

func toolRead(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct {
		Canvas, Page, Section, Query string
		IDs                          []string `json:"ids"`
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	mu.Lock()
	defer mu.Unlock()
	cv, err := a.canvas(q.Canvas)
	if err != nil {
		return nil, err
	}
	b := cv.veilFor(roleOf(cv, a.k.User)).view(cv.Board)
	page := a.personPage(cv)
	if q.Page != "" {
		if page, err = findPage(b, q.Page); err != nil {
			return nil, err
		}
	}
	type pg struct {
		ID   string `json:"id"`
		Name string `json:"name"`
		This bool   `json:"this_one,omitempty"`
	}
	type ln struct {
		ID   string `json:"id"`
		From string `json:"from"`
		To   string `json:"to"`
	}
	out := struct {
		Canvas map[string]any `json:"canvas"`
		Pages  []pg           `json:"pages,omitempty"`
		Cards  []outCard      `json:"cards"`
		Links  []ln           `json:"links"`
		More   string         `json:"more,omitempty"`
	}{Canvas: map[string]any{"id": cv.ID, "name": cv.Name, "link": a.link(cv), "can_write": a.mayWrite(cv)}, Cards: []outCard{}, Links: []ln{}}
	for _, p := range b.Pages {
		out.Pages = append(out.Pages, pg{p.ID, p.Name, p.ID == page})
	}
	words := strings.ToLower(strings.TrimSpace(q.Query))
	here, size, left, drawn := map[string]bool{}, 0, 0, 0
	for _, c := range b.Cards {
		if len(q.IDs) > 0 {
			if !slices.Contains(q.IDs, c.ID) {
				continue
			}
		} else if pageOf(b, c) != page {
			continue
		}
		if c.Kind == "draw" && len(q.IDs) == 0 {
			drawn++
			continue
		}
		in := sectionOf(b.Cards, c)
		if (q.Section != "" && in != q.Section && c.ID != q.Section) || (words != "" && !strings.Contains(cardWords(c), words)) {
			continue
		}
		o := describe(c, in, len(q.IDs) > 0)
		n := len(marshal(o))
		if size+n > 90000 && len(out.Cards) > 0 {
			left++
			continue
		}
		size += n
		here[c.ID] = true
		out.Cards = append(out.Cards, o)
	}
	for _, l := range b.Links {
		if here[l.From] && here[l.To] && len(out.Links) < 600 {
			out.Links = append(out.Links, ln{l.ID, l.From, l.To})
		}
	}
	if left > 0 {
		out.More = strconv.Itoa(left) + " more cards did not fit: read one section, a query or ids."
	} else if drawn > 0 {
		out.More = strconv.Itoa(drawn) + " pen drawings are not listed."
	}
	return out, nil
}

func toolSearch(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct{ Query string }
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	words := strings.ToLower(strings.TrimSpace(q.Query))
	if utf8.RuneCountInString(words) < 2 {
		return nil, errors.New("Give at least two letters to look for.")
	}
	type hit struct {
		Canvas string  `json:"canvas"`
		Name   string  `json:"canvas_name"`
		Card   outCard `json:"card"`
	}
	hits, more := []hit{}, 0
	mu.Lock()
	defer mu.Unlock()
	for _, cv := range canvases {
		if !a.mayOpen(cv) {
			continue
		}
		v := cv.veilFor(roleOf(cv, a.k.User))
		for _, c := range cv.Board.Cards {
			if v.hides(c.ID) || c.Kind == "draw" || !strings.Contains(cardWords(c), words) {
				continue
			}
			if len(hits) >= 40 {
				more++
				continue
			}
			hits = append(hits, hit{cv.ID, cv.Name, describe(c, "", false)})
		}
	}
	return map[string]any{"found": hits, "more": more}, nil
}

/* ---------- text and size ---------- */

var (
	mdOL   = regexp.MustCompile(`^\d+[.)]\s+`)
	mdTodo = regexp.MustCompile(`^[-*]\s+\[([ xX])\]\s+`)
	mdRule = regexp.MustCompile(`^\|?[\s:|\-]+\|?$`)
)

// blocksOf reads simple Markdown into a document's blocks.
func blocksOf(md string) []*Block {
	out, code := []*Block{}, (*Block)(nil)
	add := func(t, text string) *Block {
		b := &Block{T: t, Text: text}
		out = append(out, b)
		return b
	}
	for _, line := range strings.Split(strings.ReplaceAll(md, "\r", ""), "\n") {
		s := strings.TrimSpace(line)
		if code != nil {
			if strings.HasPrefix(s, "```") {
				code = nil
			} else if code.Text == "" {
				code.Text = line
			} else {
				code.Text += "\n" + line
			}
			continue
		}
		last := (*Block)(nil)
		if len(out) > 0 {
			last = out[len(out)-1]
		}
		switch {
		case s == "":
		case strings.HasPrefix(s, "```"):
			code = add("code", "")
		case strings.HasPrefix(s, "### "):
			add("h3", s[4:])
		case strings.HasPrefix(s, "## "):
			add("h2", s[3:])
		case strings.HasPrefix(s, "# "):
			add("h1", s[2:])
		case strings.HasPrefix(s, "> "):
			add("quote", s[2:])
		case s == "---" || s == "***":
			add("hr", "")
		case mdTodo.MatchString(s):
			m := mdTodo.FindStringSubmatch(s)
			add("todo", s[len(m[0]):]).Done = m[1] != " "
		case strings.HasPrefix(s, "- ") || strings.HasPrefix(s, "* "):
			add("ul", s[2:])
		case mdOL.MatchString(s):
			add("ol", mdOL.ReplaceAllString(s, ""))
		case strings.HasPrefix(s, "|"):
			if mdRule.MatchString(s) && last != nil && last.T == "table" {
				continue
			}
			row := []string{}
			for _, x := range strings.Split(strings.Trim(s, "|"), "|") {
				row = append(row, strings.TrimSpace(x))
			}
			if last == nil || last.T != "table" {
				last = add("table", "")
			}
			last.Rows = append(last.Rows, row)
		default:
			add("p", s)
		}
	}
	return out
}

func blocksText(bs []*Block) string {
	pre := map[string]string{"h1": "# ", "h2": "## ", "h3": "### ", "ul": "- ", "ol": "1. ", "quote": "> "}
	out := []string{}
	for _, b := range bs {
		switch b.T {
		case "todo":
			x := " "
			if b.Done {
				x = "x"
			}
			out = append(out, "- ["+x+"] "+b.Text)
		case "code":
			out = append(out, "```\n"+b.Text+"\n```")
		case "hr":
			out = append(out, "---")
		case "table":
			for _, r := range b.Rows {
				out = append(out, "| "+strings.Join(r, " | ")+" |")
			}
		case "gif":
		default:
			out = append(out, pre[b.T]+b.Text)
		}
	}
	return strings.Join(out, "\n")
}

func textLines(s string, wide int) float64 {
	n := 0
	for _, l := range strings.Split(s, "\n") {
		n += 1 + max(0, utf8.RuneCountInString(l)-1)/wide
	}
	return float64(n)
}

// aiSize is about how large a card is drawn: notes and boards grow in the
// browser, so the server can only reckon.
func aiSize(c *Card) (w, h float64) {
	switch {
	case c.Cols != nil:
		most := 0.0
		for _, k := range c.Cols {
			n := 0.0
			for _, it := range k.Items {
				n += 22 + 19*textLines(it.Text, 26)
				if it.Note != "" {
					n += 17 * textLines(it.Note, 32)
				}
			}
			most = max(most, n)
		}
		h = 150 + most
		if c.Body != "" {
			h += 20 * textLines(c.Body, 34*len(c.Cols))
		}
		return float64(len(c.Cols))*242 + 24, h
	case c.Kind == "file":
		return 260, 72
	case c.Kind == "player":
		return 300, 290
	case c.Kind == "pin":
		return 32, 32
	case c.Kind == "link":
		return 300, 76
	case c.Kind == "calendar":
		return 760, 640
	case c.Kind == "table":
		n := 1
		rows := 0
		for _, b := range c.Blocks {
			rows += len(b.Rows)
			for _, r := range b.Rows {
				n = max(n, len(r))
			}
		}
		return float64(n)*150 + 20, float64(rows)*42 + 20
	case c.W > 0:
		return c.W, c.H
	case c.Kind == "doc":
		return 340, 457
	case c.Kind != "":
		return 300, 200
	}
	h = 96 + 21*textLines(c.Title, 28)
	if c.Body != "" {
		each := 21.0
		if c.Tasks {
			each = 27
		}
		h += each * textLines(c.Body, 30)
	}
	return 260, min(720, max(240, h))
}

/* ---------- writing: what comes in ---------- */

type inTask struct {
	Text string
	Done bool
}

// a task may be given as plain text
func (t *inTask) UnmarshalJSON(raw []byte) error {
	if len(raw) > 0 && raw[0] == '"' {
		return json.Unmarshal(raw, &t.Text)
	}
	type plain inTask
	return json.Unmarshal(raw, (*plain)(t))
}

type inColumn struct {
	Name  string
	Items []inTask
}

type inEvent struct {
	ID, Date, Time, End, Text string
	Done                      *bool
}

type inCard struct {
	Ref, Kind, Title, Text, Color, Energy, Due, Shape, URL string
	Tasks                                                  []inTask
	Minutes                                                int
	Columns                                                []inColumn
	Rows                                                   [][]string
	Events                                                 []inEvent
	W, H                                                   float64
	X, Y                                                   *float64
}

var aiShapes = map[string]string{"rect": "rect", "rectangle": "rect", "circle": "circle", "diamond": "diamond", "pill": "pill", "cylinder": "cyl", "database": "cyl", "triangle": "tri", "hexagon": "hex", "star": "star", "bubble": "bubble", "arrow": "arrowR", "cloud": "rect"}

func oneLine(s string) string { return strings.Join(strings.Fields(s), " ") }

func taskCard(c *Card, tasks []inTask) {
	lines := []string{}
	c.Tasks, c.Done = true, []bool{}
	for _, t := range tasks {
		if s := oneLine(t.Text); s != "" {
			lines = append(lines, s)
			c.Done = append(c.Done, t.Done)
		}
	}
	c.Body = strings.Join(lines, "\n")
}

func calEvent(e inEvent) (*CalItem, error) {
	if !dateRe.MatchString(e.Date) || (e.Time != "" && !timeRe.MatchString(e.Time)) || strings.TrimSpace(e.Text) == "" {
		return nil, errors.New(`Events need a date like "2026-03-14", an optional time like "09:30", and a text.`)
	}
	return &CalItem{Date: e.Date, Time: e.Time, End: e.End, Text: cut(oneLine(e.Text), 200), Done: e.Done != nil && *e.Done}, nil
}

// card turns what an AI asked for into a card, or says what is wrong.
func (in *inCard) card() (*Card, error) {
	c := &Card{ID: randomID(), Title: strings.TrimSpace(in.Title), Body: strings.TrimSpace(in.Text), Minutes: in.Minutes, Due: in.Due, Done: []bool{},
		Energy: max(0, slices.Index(energyNames, strings.ToLower(in.Energy)))}
	kind := strings.ToLower(in.Kind)
	switch {
	case kind != "" && kind != "note" && kind != "tasks":
	case len(in.Tasks) > 0:
		kind = "tasks"
	case len(in.Columns) > 0:
		kind = "kanban"
	case len(in.Rows) > 0:
		kind = "table"
	case len(in.Events) > 0:
		kind = "calendar"
	}
	switch kind {
	case "", "note":
		if c.Title == "" && c.Body == "" {
			return nil, errors.New("A note needs a title or a text.")
		}
	case "tasks":
		if c.Body != "" { // what was said besides the list stays in sight
			c.Title = strings.TrimSpace(c.Title + "\n" + c.Body)
		}
		taskCard(c, in.Tasks)
	case "shape":
		c.Kind, c.Shape = "shape", aiShapes[strings.ToLower(in.Shape)]
		if c.Shape == "" {
			c.Shape = "rect"
		}
		c.Title, c.Body = strings.TrimSpace(c.Title+"\n"+c.Body), ""
		c.W, c.H = 200, max(100, 44+22*textLines(c.Title, 20))
		if c.Shape == "diamond" || c.Shape == "circle" {
			c.W, c.H = 200, 200
		}
	case "text", "heading":
		c.Kind, c.Shape, c.Style = "shape", "text", "sans m left"
		c.Title, c.Body = strings.TrimSpace(c.Title+"\n"+c.Body), ""
		c.W, c.H = 420, 16+26*textLines(c.Title, 44)
		if kind == "heading" {
			c.Style, c.W, c.H = "sans xl b left", 640, 16+52*textLines(c.Title, 30)
		}
		if c.Title == "" {
			return nil, errors.New("A text needs a text.")
		}
	case "doc":
		c.Kind, c.Body = "doc", ""
		c.Blocks = blocksOf(in.Text)
		if c.Title != "" && (len(c.Blocks) == 0 || c.Blocks[0].T != "h1") {
			c.Blocks = append([]*Block{{T: "h1", Text: c.Title}}, c.Blocks...)
		}
		if len(c.Blocks) == 0 {
			return nil, errors.New("A doc needs Markdown in text.")
		}
		if c.Title == "" {
			c.Title = cut(c.Blocks[0].Text, 80)
		}
		c.W, c.H = 440, min(900, max(260, 90+27*textLines(in.Text, 52)))
	case "table":
		c.Kind, c.Body = "table", ""
		if len(in.Rows) == 0 {
			return nil, errors.New("A table needs rows; the first is its header.")
		}
		c.Blocks = []*Block{{T: "table", Rows: in.Rows}}
	case "mermaid", "diagram":
		c.Kind, c.W, c.H = "mermaid", 640, 420
		if c.Body == "" {
			return nil, errors.New("A diagram needs Mermaid code in text.")
		}
	case "code":
		long := 0
		for _, l := range strings.Split(in.Text, "\n") {
			long = max(long, utf8.RuneCountInString(l))
		}
		c.Kind, c.Body = "code", strings.Trim(in.Text, "\n")
		c.W, c.H = math.Round(min(900, max(320, float64(long)*7.85+36))), min(2000, float64(strings.Count(c.Body, "\n")+1)*20+30)
	case "link":
		c.Kind, c.Body = "link", in.URL
		if !linkURL.MatchString(in.URL) {
			return nil, errors.New("A link needs a full url, https://…")
		}
	case "kanban":
		if len(in.Columns) == 0 {
			in.Columns = []inColumn{{Name: "To do"}, {Name: "Doing"}, {Name: "Done"}}
		}
		c.Body = ""
		for _, k := range in.Columns {
			col := &KCol{Name: k.Name, Items: []*KItem{}}
			for _, it := range k.Items {
				col.Items = append(col.Items, &KItem{Text: oneLine(it.Text)})
			}
			c.Cols = append(c.Cols, col)
		}
	case "calendar":
		c.Kind, c.Body, c.Cal = "calendar", "", []*CalItem{}
		for _, e := range in.Events {
			it, err := calEvent(e)
			if err != nil {
				return nil, err
			}
			if it.Time != "" {
				c.View = "week"
			}
			c.Cal = append(c.Cal, it)
		}
	default:
		return nil, errors.New("Unknown kind: " + cut(in.Kind, 40))
	}
	if in.W > 0 && in.H > 0 && c.Kind != "" {
		c.W, c.H = in.W, in.H
	}
	if in.Color != "" {
		c.Color = colorOf(in.Color, c.Kind)
		if c.Kind == "doc" {
			c.Color++ // 0 is the plain one
		}
	}
	return c, nil
}

/* ---------- where things go ---------- */

type box struct{ x, y, w, h float64 }

type edge struct{ from, to int }

// arrange gives each box its place, from 0,0, and the size of it all.
func arrange(sizes []box, layout string, cols int, edges []edge) ([]box, float64, float64) {
	const gap = 40.0
	n := len(sizes)
	out := slices.Clone(sizes)
	lanes := [][]int{} // rows; for "flow" they are columns
	switch layout {
	case "row":
		all := []int{}
		for i := range out {
			all = append(all, i)
		}
		lanes = append(lanes, all)
	case "column":
		for i := range out {
			lanes = append(lanes, []int{i})
		}
	case "flow":
		rank := make([]int, n)
		for range n { // the longest way there; a circle ends after n rounds
			moved := false
			for _, e := range edges {
				if rank[e.to] < rank[e.from]+1 && rank[e.from]+1 < n {
					rank[e.to], moved = rank[e.from]+1, true
				}
			}
			if !moved {
				break
			}
		}
		if len(edges) == 0 {
			return arrange(sizes, "row", 0, nil)
		}
		deep := slices.Max(rank) + 1
		lanes = make([][]int, deep)
		for i, r := range rank {
			lanes[r] = append(lanes[r], i)
		}
		lanes = slices.DeleteFunc(lanes, func(l []int) bool { return len(l) == 0 })
		tall := 0.0
		highs := []float64{}
		for _, l := range lanes {
			h := -gap
			for _, i := range l {
				h += out[i].h + gap
			}
			highs = append(highs, h)
			tall = max(tall, h)
		}
		x := 0.0
		for li, l := range lanes {
			wide, y := 0.0, math.Round((tall-highs[li])/2)
			for _, i := range l {
				out[i].x, out[i].y = x, y
				y += out[i].h + gap
				wide = max(wide, out[i].w)
			}
			x += wide + 110
		}
		return out, x - 110, tall
	default:
		if cols < 1 {
			cols = min(5, int(math.Ceil(math.Sqrt(float64(n)*1.3))))
		}
		for i := range out {
			if i%cols == 0 {
				lanes = append(lanes, nil)
			}
			lanes[len(lanes)-1] = append(lanes[len(lanes)-1], i)
		}
	}
	y, wide := 0.0, 0.0
	for _, l := range lanes {
		x, tall := 0.0, 0.0
		for _, i := range l {
			out[i].x, out[i].y = x, y
			x += out[i].w + gap
			tall = max(tall, out[i].h)
		}
		wide = max(wide, x-gap)
		y += tall + gap
	}
	return out, wide, y - gap
}

// freeSpot looks for empty room of this size, first around the person's
// cursor, then to the right of everything. Called with mu held.
func freeSpot(b *BoardState, page string, w, h float64, near *box, skip map[string]bool) (float64, float64) {
	taken := []box{}
	for _, c := range b.Cards {
		if pageOf(b, c) == page && !skip[c.ID] {
			cw, ch := aiSize(c)
			taken = append(taken, box{c.X, c.Y, cw, ch})
		}
	}
	if len(taken) == 0 {
		return 80, 110 // clear of the bars at the top of a fresh canvas
	}
	free := func(x, y float64) bool {
		for _, t := range taken {
			if x < t.x+t.w+60 && x+w+60 > t.x && y < t.y+t.h+60 && y+h+60 > t.y {
				return false
			}
		}
		return true
	}
	if near != nil {
		cx, cy := near.x+near.w/2-w/2, near.y+near.h/2-h/2
		for ring := 0.0; ring < 14; ring++ {
			best, bx, by := math.Inf(1), 0.0, 0.0
			for i := -ring; i <= ring; i++ {
				for _, p := range [][2]float64{{i, -ring}, {i, ring}, {-ring, i}, {ring, i}} {
					x, y := math.Round(cx+p[0]*160), math.Round(cy+p[1]*160)
					if d := math.Hypot(p[0], p[1]*1.3); d < best && free(x, y) {
						best, bx, by = d, x, y
					}
				}
			}
			if !math.IsInf(best, 1) {
				return bx, by
			}
		}
	}
	right, top := math.Inf(-1), math.Inf(1)
	for _, t := range taken {
		right, top = max(right, t.x+t.w), min(top, t.y)
	}
	return math.Round(right + 120), math.Round(top)
}

/* ---------- writing ---------- */

// work opens a canvas for a change: the agent there, holding its turn.
func (a *aiCall) work(ref, page string) (*agent, *Canvas, func(), error) {
	mu.Lock()
	cv, err := a.canvas(ref)
	if err == nil && !a.mayWrite(cv) {
		err = errors.New("This person may not change “" + cv.Name + "”.")
	}
	mu.Unlock()
	if err != nil {
		return nil, nil, nil, err
	}
	g := agentOn(a.k, cv)
	g.run.Lock()
	g.ctx = a.ctx
	mu.Lock()
	want := a.personPage(cv)
	if page != "" {
		want, err = findPage(cv.veilFor(roleOf(cv, a.k.User)).view(cv.Board), page)
	}
	here := cv.Board.pageFor(g.id)
	mu.Unlock()
	if err != nil {
		g.run.Unlock()
		return nil, nil, nil, err
	}
	if want != here && want != "" {
		publish(g.id, cv.ID, Command{Type: "page", ID: want})
	}
	return g, cv, func() { g.touch(); g.run.Unlock() }, nil
}

// open is a copy of a card the agent may change now.
func (g *agent) open(id string) (*Card, error) {
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(g.canvas)
	if cv == nil {
		return nil, errors.New("The canvas is gone.")
	}
	c := cv.Board.card(id)
	switch {
	case c == nil || cv.veilFor(roleOf(cv, g.uid)).hides(id):
		return nil, errors.New("There is no card " + cut(id, 40) + " here.")
	case c.Locked:
		return nil, errors.New("“" + short(c.Title, 40) + "” is locked.")
	case c.Owner != "" && c.Owner != g.id:
		return nil, errors.New("“" + short(c.Title, 40) + "” is being edited by someone right now.")
	}
	cp := *c
	return &cp, nil
}

// result is what every change answers with.
type result struct {
	Canvas  string            `json:"canvas"`
	Link    string            `json:"link"`
	IDs     map[string]string `json:"ids,omitempty"`
	Done    int               `json:"done"`
	Skipped []string          `json:"skipped,omitempty"`
}

func (a *aiCall) result(cv *Canvas) *result {
	mu.Lock()
	defer mu.Unlock()
	return &result{Canvas: cv.Name, Link: a.link(cv)}
}

func (r *result) skip(err error) { r.Skipped = append(r.Skipped, err.Error()) }

// add puts one card on the canvas, in sight.
func (g *agent) add(c *Card) error {
	w, h := aiSize(c)
	return g.act("add", c.ID, c.X, c.Y, w, h, Command{Type: "paste", Cards: []*Card{c}, NewID: c.ID})
}

func (g *agent) near(a *aiCall, cv *Canvas) *box { // called with mu held
	key, page := chatKey(cv, a.k.User), cv.Board.pageFor(g.id)
	for _, p := range cv.Board.People {
		if p.Key == key && p.X != nil && p.Y != nil && cv.Board.pageOfPeer(p) == page {
			return &box{*p.X, *p.Y, 0, 0}
		}
	}
	return nil
}

func (b *BoardState) pageOfPeer(p *Peer) string {
	if len(b.Pages) > 0 && b.page(p.Page) == nil {
		return b.Pages[0].ID
	}
	return p.Page
}

type inLink struct{ From, To, Style string }

func toolAdd(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct {
		Canvas, Page, Section, Into, Layout, Say string
		SectionColor                             string `json:"section_color"`
		Columns                                  int
		Cards                                    []inCard
		Links                                    []inLink
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if len(q.Cards) == 0 && len(q.Links) == 0 || len(q.Cards) > 60 {
		return nil, errors.New("Give 1 to 60 cards.")
	}
	cards, sizes, at := []*Card{}, []box{}, map[string]int{}
	ids := map[string]string{}
	placed := len(q.Cards) > 0
	for i := range q.Cards {
		in := &q.Cards[i]
		c, err := in.card()
		if err != nil {
			return nil, fmt.Errorf("Card %d: %w Nothing was added.", i+1, err)
		}
		ref := in.Ref
		if ref == "" {
			ref = strconv.Itoa(i + 1)
		}
		ids[ref], at[ref] = c.ID, i
		w, h := aiSize(c)
		sizes = append(sizes, box{0, 0, w, h})
		cards = append(cards, c)
		placed = placed && in.X != nil && in.Y != nil
	}
	links, edges := []Command{}, []edge{}
	for _, l := range q.Links {
		from, to := ids[l.From], ids[l.To]
		if from != "" && to != "" {
			edges = append(edges, edge{at[l.From], at[l.To]})
		}
		if from == "" {
			from = l.From
		}
		if to == "" {
			to = l.To
		}
		if !linkStyles[l.Style] {
			l.Style = "elbow"
		}
		links = append(links, Command{Type: "link", ID: from, To: to, Item: l.Style})
	}
	if q.Layout == "" && len(edges) > 0 {
		q.Layout = "flow"
	}
	var w, h float64
	if placed {
		x0, y0, x1, y1 := math.Inf(1), math.Inf(1), math.Inf(-1), math.Inf(-1)
		for i, in := range q.Cards {
			sizes[i].x, sizes[i].y = *in.X, *in.Y
			x0, y0, x1, y1 = min(x0, *in.X), min(y0, *in.Y), max(x1, *in.X+sizes[i].w), max(y1, *in.Y+sizes[i].h)
		}
		w, h = x1-x0, y1-y0
	} else if len(cards) > 0 {
		sizes, w, h = arrange(sizes, q.Layout, q.Columns, edges)
	}

	g, cv, end, err := a.work(q.Canvas, q.Page)
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	var sec *Card
	ox, oy, grow := 0.0, 0.0, (*Command)(nil)
	if q.Into != "" {
		s, err := g.open(q.Into)
		if err != nil || s.Kind != "section" {
			return nil, errors.New("“into” must be the id of an open section.")
		}
		mu.Lock()
		low := s.Y + 64
		for _, c := range cv.Board.Cards {
			if c.ID != s.ID && sectionOf(cv.Board.Cards, c) == s.ID {
				_, ch := aiSize(c)
				low = max(low, c.Y+ch+40)
			}
		}
		mu.Unlock()
		if !placed {
			ox, oy = s.X+40, low
			if nw, nh := max(s.W, w+80), max(s.H, low-s.Y+h+40); nw > s.W || nh > s.H {
				grow = &Command{Type: "resize", ID: s.ID, X: s.X, Y: s.Y, W: nw, H: nh}
			}
		}
	} else if !placed && len(cards) > 0 {
		mu.Lock()
		page := cv.Board.pageFor(g.id)
		if q.Section != "" {
			ox, oy = freeSpot(cv.Board, page, w+80, h+104, g.near(a, cv), nil)
			sec = &Card{ID: randomID(), Kind: "section", Title: cut(oneLine(q.Section), 48), X: ox, Y: oy, W: w + 80, H: h + 104, Color: colorOf(q.SectionColor, ""), Done: []bool{}}
			if q.SectionColor == "" {
				sec.Color = 1
			}
			ox, oy = ox+40, oy+64
		} else {
			ox, oy = freeSpot(cv.Board, page, w, h, g.near(a, cv), nil)
		}
		mu.Unlock()
	} else if q.Section != "" && len(cards) > 0 {
		x0, y0 := sizes[0].x, sizes[0].y
		for _, s := range sizes {
			x0, y0 = min(x0, s.x), min(y0, s.y)
		}
		sec = &Card{ID: randomID(), Kind: "section", Title: cut(oneLine(q.Section), 48), X: x0 - 40, Y: y0 - 64, W: w + 80, H: h + 104, Color: 1, Done: []bool{}}
	}

	n := len(cards) + len(links)
	if sec != nil {
		n++
	}
	if err := g.begin(q.Say, n); err != nil {
		return nil, err
	}
	defer g.end()
	stop := func(err error) (any, error) {
		r.IDs = nil
		if r.Done > 0 {
			r.IDs = map[string]string{}
			for ref, i := range at {
				if i < r.Done {
					r.IDs[ref] = cards[i].ID
				}
			}
		}
		return r, err
	}
	if grow != nil {
		if err := g.act("edit", grow.ID, grow.X, grow.Y, grow.W, grow.H, *grow); err != nil {
			return stop(err)
		}
	}
	if sec != nil {
		if err := g.add(sec); err != nil {
			return stop(err)
		}
	}
	for i, c := range cards {
		c.X, c.Y = ox+sizes[i].x, oy+sizes[i].y
		if err := g.add(c); err != nil {
			return stop(err)
		}
		r.Done++
	}
	r.IDs = ids
	if sec != nil {
		r.IDs["section"] = sec.ID
	}
	for _, l := range links {
		if err := g.connect(l); errors.Is(err, errStopped) {
			return r, err
		} else if err != nil {
			r.skip(err)
		}
	}
	return r, nil
}

func (g *agent) connect(l Command) error {
	from, err := g.look(l.ID)
	if err != nil {
		return err
	}
	to, err := g.look(l.To)
	if err != nil {
		return err
	}
	if l.ID == l.To {
		return errors.New("A card cannot be linked to itself.")
	}
	fw, fh := aiSize(from)
	x, y := from.X+fw, from.Y+fh/2
	return g.act("link", l.To, min(x, to.X), min(y, to.Y), math.Abs(to.X-x), math.Abs(to.Y-y), l)
}

// look finds a card even when it is locked: links may still go to it.
func (g *agent) look(id string) (*Card, error) {
	c, err := g.open(id)
	if err == nil {
		return c, nil
	}
	mu.Lock()
	defer mu.Unlock()
	if cv := findCanvas(g.canvas); cv != nil && !cv.veilFor(roleOf(cv, g.uid)).hides(id) {
		if c := cv.Board.card(id); c != nil {
			cp := *c
			return &cp, nil
		}
	}
	return nil, err
}

func toolUpdate(a *aiCall, raw json.RawMessage) (any, error) {
	type change struct {
		ID                              string
		Title, Text, Color, Energy, Due *string
		Append                          string
		Minutes                         *int
		Finished                        *bool
		Tasks                           []inTask
		X, Y                            *float64
	}
	var q struct {
		Canvas, Say string
		Cards       []change
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if len(q.Cards) == 0 || len(q.Cards) > 60 {
		return nil, errors.New("Give 1 to 60 cards to change.")
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	if err := g.begin(q.Say, len(q.Cards)); err != nil {
		return nil, err
	}
	defer g.end()
	for _, in := range q.Cards {
		c, err := g.open(in.ID)
		if err != nil {
			r.skip(err)
			continue
		}
		w, h := aiSize(c)
		m := Command{Type: "write", ID: c.ID}
		some := false
		if in.Title != nil {
			m.Data.Title, some = in.Title, true
		}
		body := in.Text
		if in.Append != "" && in.Text == nil {
			s := strings.TrimSpace(c.Body + "\n" + in.Append)
			body = &s
		}
		if body != nil {
			some = true
			switch {
			case c.Kind == "doc":
				md := *body
				if in.Text == nil {
					md = blocksText(c.Blocks) + "\n" + in.Append
				}
				m.Data.Blocks = blocksOf(md)
			case c.Kind == "shape" || c.Kind == "section":
				if in.Title == nil {
					m.Data.Title = body
				}
			default:
				m.Data.Body = body
			}
		}
		if in.Tasks != nil {
			if c.Kind != "" || c.Cols != nil || c.Image != "" || !c.Tasks && strings.TrimSpace(c.Body) != "" {
				r.skip(errors.New("“" + short(c.Title, 40) + "” is not a task list."))
				continue
			}
			t := &Card{}
			taskCard(t, in.Tasks)
			m.Data.Body, m.Data.Done, some = &t.Body, t.Done, true
			m.Tasks = true
		}
		if in.Color != nil {
			n := colorOf(*in.Color, c.Kind)
			if c.Kind == "doc" {
				n++
			}
			m.Data.Color, some = &n, true
		}
		if in.Energy != nil {
			n := max(0, slices.Index(energyNames, strings.ToLower(*in.Energy)))
			m.Data.Energy, some = &n, true
		}
		if in.Minutes != nil {
			m.Data.Minutes, some = in.Minutes, true
		}
		if in.Due != nil {
			m.Data.Due, some = in.Due, true
		}
		if some {
			if err := g.do(Command{Type: "edit", ID: c.ID}); err != nil {
				return r, err
			}
			err := g.act("edit", c.ID, c.X, c.Y, w, h, m)
			g.do(Command{Type: "release", ID: c.ID})
			if err != nil {
				return r, err
			}
		}
		if in.Finished != nil && *in.Finished != c.Finished {
			if err := g.act("edit", c.ID, c.X, c.Y, w, h, Command{Type: "finish", ID: c.ID}); err != nil {
				return r, err
			}
		}
		if in.X != nil && in.Y != nil {
			if err := g.act("move", c.ID, *in.X, *in.Y, w, h, Command{Type: "move", ID: c.ID, X: *in.X, Y: *in.Y}); err != nil {
				return r, err
			}
		}
		r.Done++
	}
	return r, nil
}

func toolArrange(a *aiCall, raw json.RawMessage) (any, error) {
	type group struct {
		Title, Color, Layout string
		IDs                  []string `json:"ids"`
	}
	var q struct {
		Canvas, Layout, Say string
		Columns             int
		IDs                 []string `json:"ids"`
		Groups              []group
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if len(q.IDs) > 0 {
		q.Groups = append(q.Groups, group{Layout: q.Layout, IDs: q.IDs})
	}
	if len(q.Groups) == 0 || len(q.Groups) > 20 {
		return nil, errors.New("Give ids, or 1 to 20 groups.")
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)

	type block struct {
		group
		cards []*Card
		at    []box
	}
	blocks, sizes, moving, steps := []block{}, []box{}, map[string]bool{}, 0
	cx, cy, count := 0.0, 0.0, 0.0
	page := ""
	for _, gr := range q.Groups {
		b := block{group: gr}
		in := []box{}
		for _, id := range gr.IDs {
			c, err := g.open(id)
			if err == nil && c.Kind == "section" {
				err = errors.New("“" + short(c.Title, 40) + "” is a section: give the cards in it.")
			}
			if err != nil || moving[id] || len(moving) >= 200 {
				if err != nil {
					r.skip(err)
				}
				continue
			}
			moving[id] = true
			w, h := aiSize(c)
			in = append(in, box{0, 0, w, h})
			b.cards = append(b.cards, c)
			cx, cy, count = cx+c.X, cy+c.Y, count+1
			page = c.Page
		}
		if len(b.cards) == 0 {
			continue
		}
		at := map[string]int{}
		for i, c := range b.cards {
			at[c.ID] = i
		}
		edges := []edge{}
		if gr.Layout == "flow" {
			mu.Lock()
			for _, l := range cv.Board.Links {
				f, ok1 := at[l.From]
				t, ok2 := at[l.To]
				if ok1 && ok2 {
					edges = append(edges, edge{f, t})
				}
			}
			mu.Unlock()
		}
		var w, h float64
		b.at, w, h = arrange(in, gr.Layout, q.Columns, edges)
		if gr.Title != "" {
			w, h = w+80, h+104
			steps++
		}
		steps += len(b.cards)
		blocks = append(blocks, b)
		sizes = append(sizes, box{0, 0, w, h})
	}
	if len(blocks) == 0 {
		return r, errors.New("None of these cards can be moved.")
	}
	places, w, h := arrange(sizes, "grid", min(3, len(sizes)), nil)
	mu.Lock()
	for _, c := range blocks[0].cards {
		page = pageOf(cv.Board, c)
	}
	ox, oy := freeSpot(cv.Board, page, w, h, &box{cx / count, cy / count, 0, 0}, moving)
	mu.Unlock()
	if page != "" {
		publish(g.id, cv.ID, Command{Type: "page", ID: page})
	}
	if err := g.begin(q.Say, steps); err != nil {
		return nil, err
	}
	defer g.end()
	r.IDs = map[string]string{}
	for i, b := range blocks {
		x, y := ox+places[i].x, oy+places[i].y
		if b.Title != "" {
			s := &Card{ID: randomID(), Kind: "section", Title: cut(oneLine(b.Title), 48), X: x, Y: y, W: sizes[i].w, H: sizes[i].h, Color: i % 6, Done: []bool{}}
			if b.Color != "" {
				s.Color = colorOf(b.Color, "")
			}
			if err := g.add(s); err != nil {
				return r, err
			}
			r.IDs[b.Title] = s.ID
			x, y = x+40, y+64
		}
		for j, c := range b.cards {
			to := b.at[j]
			if _, err := g.open(c.ID); err != nil {
				r.skip(err)
				continue
			}
			if err := g.act("move", c.ID, x+to.x, y+to.y, to.w, to.h, Command{Type: "move", ID: c.ID, X: x + to.x, Y: y + to.y}); err != nil {
				return r, err
			}
			r.Done++
		}
	}
	return r, nil
}

func toolConnect(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct {
		Canvas, Say string
		Links       []inLink
		Remove      []inLink
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if n := len(q.Links) + len(q.Remove); n == 0 || n > 200 {
		return nil, errors.New("Give 1 to 200 links.")
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	if err := g.begin(q.Say, len(q.Links)+len(q.Remove)); err != nil {
		return nil, err
	}
	defer g.end()
	for _, l := range q.Remove {
		mu.Lock()
		id := ""
		for _, x := range cv.Board.Links {
			if x.From == l.From && x.To == l.To || x.From == l.To && x.To == l.From {
				id = x.ID
			}
		}
		mu.Unlock()
		if _, err := g.look(l.From); err != nil || id == "" {
			r.skip(errors.New("There is no such link."))
			continue
		}
		if err := g.do(Command{Type: "unlink", ID: id}); err != nil {
			return r, err
		}
		g.did["link"]++
		r.Done++
	}
	for _, l := range q.Links {
		if !linkStyles[l.Style] {
			l.Style = "elbow"
		}
		if err := g.connect(Command{Type: "link", ID: l.From, To: l.To, Item: l.Style}); errors.Is(err, errStopped) {
			return r, err
		} else if err != nil {
			r.skip(err)
			continue
		}
		r.Done++
	}
	return r, nil
}

func toolDelete(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct {
		Canvas, Say string
		IDs         []string `json:"ids"`
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if len(q.IDs) == 0 || len(q.IDs) > 200 {
		return nil, errors.New("Give 1 to 200 ids.")
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	if err := g.begin(q.Say, len(q.IDs)); err != nil {
		return nil, err
	}
	defer g.end()
	for _, id := range q.IDs {
		c, err := g.open(id)
		if err != nil {
			r.skip(err)
			continue
		}
		w, h := aiSize(c)
		if err := g.act("delete", id, c.X, c.Y, w, h, Command{Type: "batch", Col: "delete", IDs: []string{id}}); err != nil {
			return r, err
		}
		r.Done++
	}
	return r, nil
}

func toolBoard(a *aiCall, raw json.RawMessage) (any, error) {
	type item struct{ Ref, Text, Note, URL, Tone string }
	type column struct {
		Name  string
		Items []item
	}
	var q struct {
		Canvas, Page, Key, Title, Summary, Say string
		Columns                                []column
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	q.Key = cut(strings.TrimSpace(q.Key), 150)
	total := 0
	for _, k := range q.Columns {
		total += len(k.Items)
	}
	if q.Key == "" || len(q.Columns) == 0 || len(q.Columns) > 12 || total > 300 {
		return nil, errors.New("Give a key, and 1 to 12 columns with at most 300 items in all.")
	}
	if q.Title = oneLine(q.Title); q.Title == "" {
		q.Title = q.Key
	}
	want := &Card{ID: randomID(), Title: cut(q.Title, 80), Body: cut(oneLine(q.Summary), 500), Ref: "live:" + q.Key, Done: []bool{}}
	names := map[string]bool{}
	for i := range q.Columns {
		k := &q.Columns[i]
		if k.Name = cut(oneLine(k.Name), 40); k.Name == "" || names[k.Name] {
			return nil, errors.New("Every column needs a name of its own.")
		}
		names[k.Name] = true
		col := &KCol{ID: randomID(), Name: k.Name, Items: []*KItem{}}
		for j := range k.Items {
			it := &k.Items[j]
			it.Text = oneLine(it.Text)
			if it.Ref == "" {
				it.Ref = "text:" + it.Text
			}
			col.Items = append(col.Items, &KItem{Text: it.Text, Note: it.Note}) // to reckon the size
		}
		want.Cols = append(want.Cols, col)
	}

	g, cv, end, err := a.work(q.Canvas, q.Page)
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	w, h := aiSize(want)
	for _, k := range want.Cols {
		k.Items = []*KItem{}
	}
	id := ""
	mu.Lock()
	v := cv.veilFor(roleOf(cv, a.k.User))
	for _, c := range cv.Board.Cards {
		if c.Cols != nil && c.Ref == want.Ref && !v.hides(c.ID) {
			id = c.ID
		}
	}
	if id == "" {
		want.X, want.Y = freeSpot(cv.Board, cv.Board.pageFor(g.id), w, h, g.near(a, cv), nil)
	}
	mu.Unlock()
	if err := g.begin(q.Say, total+1); err != nil {
		return nil, err
	}
	defer g.end()
	if id == "" {
		if err := g.add(want); err != nil {
			return r, err
		}
		id = want.ID
	}
	old, err := g.open(id)
	if err != nil {
		return r, err
	}
	r.IDs = map[string]string{"board": id}
	if err := g.do(Command{Type: "kbLive", ID: id, Cards: []*Card{want}}); err != nil {
		return r, err
	}
	// what is no longer there goes first, so the rest lands in order
	keep := map[string]bool{}
	for _, k := range q.Columns {
		for _, it := range k.Items {
			keep[cut(it.Ref, 200)] = true
		}
	}
	gone := []string{}
	mu.Lock()
	if c := cv.Board.card(id); c != nil {
		for _, k := range c.Cols {
			for _, it := range k.Items {
				if it.Ref != "" && !keep[it.Ref] {
					gone = append(gone, it.ID)
				}
			}
		}
	}
	mu.Unlock()
	spot := func(col, row int) (float64, float64) {
		return old.X + 12 + float64(col)*242, old.Y + 96 + float64(row)*62
	}
	for _, x := range gone {
		px, py := spot(0, 0)
		if err := g.act("edit", id, px, py, 226, 50, Command{Type: "kbDel", ID: id, Item: x}); err != nil {
			return r, err
		}
	}
	for ci, k := range q.Columns {
		for i, in := range k.Items {
			c, err := g.open(id)
			if err != nil {
				return r, err
			}
			it := &KItem{ID: randomID(), Ref: in.Ref, Text: in.Text, Note: in.Note, URL: in.URL, Tone: in.Tone}
			it.clean()
			same := false
			for cj, kk := range c.Cols {
				for j, x := range kk.Items {
					if x.Ref == it.Ref {
						it.ID = x.ID
						same = cj == ci && j == i && *x == *it
					}
				}
			}
			r.Done++
			if same || ci >= len(c.Cols) {
				continue
			}
			x, y := spot(ci, i)
			if err := g.act("edit", id, x, y, 226, 50, Command{Type: "kbPut", ID: id, Col: c.Cols[ci].ID, Index: i, Item: it.ID, Put: it}); err != nil {
				return r, err
			}
		}
	}
	return r, nil
}

func toolCalendar(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct {
		Canvas, Card, Title, Say string
		Add, Update              []inEvent
		Remove                   []string
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if n := len(q.Add) + len(q.Update) + len(q.Remove); n == 0 || n > 100 {
		return nil, errors.New("Give 1 to 100 changes.")
	}
	span := func(it *CalItem) string {
		if it.End > it.Time && timeRe.MatchString(it.End) && it.Time != "" {
			return it.Time + "-" + it.End
		}
		return it.Time
	}
	adds := []*CalItem{}
	for _, e := range q.Add {
		it, err := calEvent(e)
		if err != nil {
			return nil, err
		}
		adds = append(adds, it)
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	var fresh *Card
	mu.Lock()
	page := cv.Board.pageFor(g.id)
	if q.Card == "" {
		v := cv.veilFor(roleOf(cv, a.k.User))
		for _, c := range cv.Board.Cards {
			if c.Kind == "calendar" && !c.Locked && !v.hides(c.ID) && pageOf(cv.Board, c) == page {
				q.Card = c.ID
			}
		}
	}
	if q.Card == "" {
		fresh = &Card{ID: randomID(), Kind: "calendar", Title: cut(oneLine(q.Title), 80), Cal: []*CalItem{}, Done: []bool{}}
		if fresh.Title == "" {
			fresh.Title = "Takvim"
		}
		fresh.X, fresh.Y = freeSpot(cv.Board, page, 760, 640, g.near(a, cv), nil)
		q.Card = fresh.ID
	}
	mu.Unlock()
	if err := g.begin(q.Say, len(q.Add)+len(q.Update)+len(q.Remove)+1); err != nil {
		return nil, err
	}
	defer g.end()
	if fresh != nil {
		if err := g.add(fresh); err != nil {
			return r, err
		}
	}
	c, err := g.open(q.Card)
	if err != nil {
		return r, err
	}
	if c.Kind != "calendar" {
		return r, errors.New("That card is not a calendar.")
	}
	r.IDs = map[string]string{"calendar": c.ID}
	w, h := aiSize(c)
	step := func(m Command) error {
		m.ID = c.ID
		if err := g.act("edit", c.ID, c.X, c.Y, w, h, m); err != nil {
			return err
		}
		r.Done++
		return nil
	}
	for _, id := range q.Remove {
		if err := step(Command{Type: "calDel", Item: id}); err != nil {
			return r, err
		}
	}
	for _, e := range q.Update {
		i := slices.IndexFunc(c.Cal, func(x *CalItem) bool { return x.ID == e.ID })
		if i < 0 {
			r.skip(errors.New("There is no event " + cut(e.ID, 40) + "."))
			continue
		}
		now := *c.Cal[i]
		if e.Text != "" {
			now.Text = oneLine(e.Text)
		}
		if e.Time != "" {
			now.Time, now.End = e.Time, e.End
		}
		if e.Date != "" && e.Date != now.Date {
			if err := step(Command{Type: "calMove", Item: e.ID, Col: e.Date, To: now.Time}); err != nil {
				return r, err
			}
			r.Done--
		}
		if err := step(Command{Type: "calText", Item: e.ID, To: span(&now), Name: now.Text}); err != nil {
			return r, err
		}
		if e.Done != nil && *e.Done != now.Done {
			if err := g.do(Command{Type: "calDone", ID: c.ID, Item: e.ID}); err != nil {
				return r, err
			}
		}
	}
	for _, it := range adds {
		if err := step(Command{Type: "calAdd", Col: it.Date, To: span(it), Name: it.Text}); err != nil {
			return r, err
		}
	}
	return r, nil
}

func toolKanban(a *aiCall, raw json.RawMessage) (any, error) {
	type change struct{ Item, Column, Text string }
	var q struct {
		Canvas, Card, Say string
		Add, Move, Edit   []change
		Remove            []string
	}
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	n := len(q.Add) + len(q.Move) + len(q.Edit) + len(q.Remove)
	if n == 0 || n > 100 {
		return nil, errors.New("Give 1 to 100 changes.")
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	c, err := g.open(q.Card)
	if err != nil {
		return nil, err
	}
	if c.Cols == nil {
		return nil, errors.New("That card is not a kanban.")
	}
	if err := g.begin(q.Say, n); err != nil {
		return nil, err
	}
	defer g.end()
	column := func(name string) (int, *KCol) {
		for i, k := range c.Cols {
			if k.ID == name || strings.EqualFold(k.Name, name) {
				return i, k
			}
		}
		return -1, nil
	}
	has := func(id string) bool {
		for _, k := range c.Cols {
			for _, it := range k.Items {
				if it.ID == id {
					return true
				}
			}
		}
		return false
	}
	step := func(col int, m Command) error {
		m.ID = c.ID
		if err := g.act("edit", c.ID, c.X+12+float64(max(col, 0))*242, c.Y+100, 226, 50, m); err != nil {
			return err
		}
		r.Done++
		return nil
	}
	for _, x := range q.Add {
		i, k := column(x.Column)
		if k == nil {
			r.skip(errors.New("There is no column “" + short(x.Column, 40) + "”."))
			continue
		}
		if err := step(i, Command{Type: "kbAdd", Col: k.ID, Name: oneLine(x.Text)}); err != nil {
			return r, err
		}
	}
	for _, x := range q.Move {
		i, k := column(x.Column)
		if k == nil || !has(x.Item) {
			r.skip(errors.New("There is no such item or column."))
			continue
		}
		if err := step(i, Command{Type: "kbMove", Item: x.Item, Col: k.ID, Index: 1000}); err != nil {
			return r, err
		}
	}
	for _, x := range q.Edit {
		if !has(x.Item) || oneLine(x.Text) == "" {
			r.skip(errors.New("There is no such item, or no text for it."))
			continue
		}
		if err := step(0, Command{Type: "kbText", Item: x.Item, Name: oneLine(x.Text)}); err != nil {
			return r, err
		}
	}
	for _, id := range q.Remove {
		if !has(id) {
			r.skip(errors.New("There is no such item."))
			continue
		}
		if err := step(0, Command{Type: "kbDel", Item: id}); err != nil {
			return r, err
		}
	}
	return r, nil
}

func toolComment(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct{ Canvas, Card, Text string }
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	c, err := g.look(q.Card)
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(q.Text) == "" {
		return nil, errors.New("The comment is empty.")
	}
	if err := g.begin("", 1); err != nil {
		return nil, err
	}
	defer g.end()
	w, h := aiSize(c)
	r := a.result(cv)
	if err := g.act("comment", c.ID, c.X, c.Y, w, h, Command{Type: "comment", ID: c.ID, Name: q.Text}); err != nil {
		return nil, err
	}
	r.Done = 1
	return r, nil
}

func toolSay(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct{ Canvas, Text, Card string }
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	if g.halted() {
		return nil, errStopped
	}
	say := cut(oneLine(q.Text), 90)
	if c, err := g.look(q.Card); q.Card != "" && err == nil {
		w, h := aiSize(c)
		g.point(c.X+w+16, c.Y+min(h, 200)/2, say)
	}
	g.tell(map[string]any{"ai": "say", "say": say})
	r := a.result(cv)
	r.Done = 1
	return r, nil
}

func toolUndo(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct{ Canvas string }
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	g, cv, end, err := a.work(q.Canvas, "")
	if err != nil {
		return nil, err
	}
	defer end()
	r := a.result(cv)
	mu.Lock()
	ok := cv.undoRedo(g.id, false)
	if ok {
		scheduleSave()
		broadcastBoard(cv)
		r.Done = 1
	}
	mu.Unlock()
	if !ok {
		return nil, errors.New("There is nothing of yours to undo here.")
	}
	return r, nil
}

func toolCanvas(a *aiCall, raw json.RawMessage) (any, error) {
	var q struct{ Name string }
	if err := readArgs(raw, &q); err != nil {
		return nil, err
	}
	if len(a.k.Canvases) > 0 {
		return nil, errors.New("This connection was only given certain canvases, so it cannot make new ones.")
	}
	if ok, _ := limitCanvas.allow(a.k.User); !ok {
		return nil, errors.New("Too many new canvases in an hour. Try later.")
	}
	mu.Lock()
	defer mu.Unlock()
	cv := newCanvas(q.Name, a.k.User)
	scheduleSave()
	broadcastList()
	return map[string]any{"id": cv.ID, "name": cv.Name, "link": a.link(cv)}, nil
}

/* ---------- the list ---------- */

const (
	sCanvas = `"canvas":{"type":"string","description":"Canvas id, link or name. Leave out for the one the person has open."}`
	sSay    = `"say":{"type":"string","description":"A few words beside your cursor while you do it, in the person's language, e.g. \"Planning the launch\"."}`
	sPage   = `"page":{"type":"string","description":"Page id or name. Leave out for the page the person is on."}`
	sTasks  = `"tasks":{"type":"array","items":{"type":"object","properties":{"text":{"type":"string"},"done":{"type":"boolean"}},"required":["text"]}}`
	sLink   = `{"type":"object","properties":{"from":{"type":"string"},"to":{"type":"string"},"style":{"type":"string","enum":["elbow","curve","arrow","line"]}},"required":["from","to"]}`
	sColor  = `{"type":"string","enum":["yellow","blue","green","salmon","purple","gray","red","orange","teal","pink","white"]}`
	sEvent  = `{"type":"object","properties":{"date":{"type":"string","description":"YYYY-MM-DD"},"time":{"type":"string","description":"HH:MM"},"end":{"type":"string","description":"HH:MM"},"text":{"type":"string"}},"required":["date","text"]}`
	sLayout = `{"type":"string","enum":["grid","row","column","flow"],"description":"flow puts linked cards left to right in order"}`
)

func schemaOf(props string, need ...string) string {
	raw, _ := json.Marshal(append([]string{}, need...))
	return `{"type":"object","properties":{` + props + `},"required":` + string(raw) + `}`
}

var aiTools []aiTool

func init() {
	aiTools = []aiTool{
		{name: "list_canvases", title: "List canvases", about: "The person's canvases you may open, with today's date. open_now marks the one used when you leave canvas out.", schema: schemaOf(""), run: toolList},
		{name: "read_canvas", title: "Read a canvas", about: "Cards, sections and links on one page: titles, short texts, tasks, columns, places. With ids you get those cards in full.",
			schema: schemaOf(sCanvas + `,` + sPage + `,"section":{"type":"string","description":"Only what is in this section (id)"},"query":{"type":"string","description":"Only cards with these words"},"ids":{"type":"array","items":{"type":"string"}}`), run: toolRead},
		{name: "search", title: "Search all canvases", about: "Finds cards by words on every canvas you may open.", schema: schemaOf(`"query":{"type":"string"}`, "query"), run: toolSearch},
		{name: "add_cards", title: "Add cards", write: true,
			about: "Adds cards, one by one before the person's eyes, in free space near where they are looking. Use section to put them in a new titled section, into for an existing one. Link them by ref. One call is one undo step. Kinds: note (title, text), tasks (title, tasks), text, heading, shape (title, shape), doc (Markdown in text), table (rows), mermaid (code in text), code, link (url), kanban (columns), calendar (events).",
			schema: schemaOf(sCanvas + `,` + sPage + `,` + sSay + `,"section":{"type":"string","description":"Title of a new section around these cards"},"section_color":` + sColor + `,"into":{"type":"string","description":"Id of an existing section to add them to"},"layout":` + sLayout + `,"columns":{"type":"integer","description":"For grid: how many side by side"},
"cards":{"type":"array","maxItems":60,"items":{"type":"object","properties":{"ref":{"type":"string","description":"A name of your own for links, e.g. \"a\""},"kind":{"type":"string","enum":["note","tasks","text","heading","shape","doc","table","mermaid","code","link","kanban","calendar"]},"title":{"type":"string"},"text":{"type":"string"},` + sTasks + `,"color":` + sColor + `,"energy":{"type":"string","enum":["low","medium","high"]},"minutes":{"type":"integer","description":"Time estimate"},"due":{"type":"string","description":"YYYY-MM-DD"},"shape":{"type":"string","enum":["rect","circle","diamond","pill","cylinder","triangle","hexagon","star","bubble","arrow"]},"url":{"type":"string"},"rows":{"type":"array","items":{"type":"array","items":{"type":"string"}}},"columns":{"type":"array","items":{"type":"object","properties":{"name":{"type":"string"},"items":{"type":"array","items":{"type":"string"}}},"required":["name"]}},"events":{"type":"array","items":` + sEvent + `},"x":{"type":"number"},"y":{"type":"number"},"w":{"type":"number"},"h":{"type":"number"}}}},
"links":{"type":"array","items":` + sLink + `,"description":"from and to are refs of these cards, or ids of cards already there"}`), run: toolAdd},
		{name: "update_cards", title: "Change cards", write: true, again: true, about: "Changes only the fields you give. tasks replaces the whole list, so send every task back. append adds to the end of the text.",
			schema: schemaOf(sCanvas+`,`+sSay+`,"cards":{"type":"array","maxItems":60,"items":{"type":"object","properties":{"id":{"type":"string"},"title":{"type":"string"},"text":{"type":"string"},"append":{"type":"string"},`+sTasks+`,"color":`+sColor+`,"energy":{"type":"string","enum":["","low","medium","high"]},"minutes":{"type":"integer"},"due":{"type":"string","description":"YYYY-MM-DD, or empty for none"},"finished":{"type":"boolean"},"x":{"type":"number"},"y":{"type":"number"}},"required":["id"]}}`, "cards"), run: toolUpdate},
		{name: "arrange", title: "Tidy up", write: true, again: true, about: "Moves cards into order without changing them. Give ids and a layout, or groups, each with a title to put it in a new section.",
			schema: schemaOf(sCanvas + `,` + sSay + `,"ids":{"type":"array","items":{"type":"string"}},"layout":` + sLayout + `,"columns":{"type":"integer"},"groups":{"type":"array","maxItems":20,"items":{"type":"object","properties":{"title":{"type":"string"},"color":` + sColor + `,"layout":` + sLayout + `,"ids":{"type":"array","items":{"type":"string"}}},"required":["ids"]}}`), run: toolArrange},
		{name: "connect_cards", title: "Link cards", write: true, again: true, about: "Draws or removes connectors between cards (ids).", schema: schemaOf(sCanvas + `,` + sSay + `,"links":{"type":"array","items":` + sLink + `},"remove":{"type":"array","items":` + sLink + `}`), run: toolConnect},
		{name: "delete_cards", title: "Delete cards", write: true, destroys: true, about: "Deletes cards. Only when the person asked for it. They can undo it.", schema: schemaOf(sCanvas+`,`+sSay+`,"ids":{"type":"array","items":{"type":"string"}}`, "ids"), run: toolDelete},
		{name: "set_board", title: "Show a live board", write: true, again: true,
			about:  "A board you keep up to date, e.g. the state of a GitHub repository. The first call makes it; later calls with the same key move, change and remove only what is different, so give everything each time. Give each item a stable ref (pr-12, issue-7, commit hash). What people added themselves stays.",
			schema: schemaOf(sCanvas+`,`+sPage+`,`+sSay+`,"key":{"type":"string","description":"Always the same for the same thing, e.g. github:owner/name"},"title":{"type":"string"},"summary":{"type":"string","description":"One line on the overall state"},"columns":{"type":"array","maxItems":12,"items":{"type":"object","properties":{"name":{"type":"string"},"items":{"type":"array","items":{"type":"object","properties":{"ref":{"type":"string"},"text":{"type":"string"},"note":{"type":"string","description":"Small second line: who, when"},"url":{"type":"string"},"tone":{"type":"string","enum":["green","red","yellow","blue","gray"]}},"required":["text"]}}},"required":["name","items"]}}`, "key", "title", "columns"), run: toolBoard},
		{name: "edit_calendar", title: "Edit a calendar", write: true, about: "Adds, changes or removes events. Without card it uses the calendar on the page, or makes one.",
			schema: schemaOf(sCanvas + `,` + sSay + `,"card":{"type":"string"},"title":{"type":"string"},"add":{"type":"array","items":` + sEvent + `},"update":{"type":"array","items":{"type":"object","properties":{"id":{"type":"string"},"date":{"type":"string"},"time":{"type":"string"},"end":{"type":"string"},"text":{"type":"string"},"done":{"type":"boolean"}},"required":["id"]}},"remove":{"type":"array","items":{"type":"string"}}`), run: toolCalendar},
		{name: "edit_kanban", title: "Edit a kanban", write: true, about: "Adds, moves, rewrites or removes items on a kanban card. Columns by name, items by id.",
			schema: schemaOf(sCanvas+`,`+sSay+`,"card":{"type":"string"},"add":{"type":"array","items":{"type":"object","properties":{"column":{"type":"string"},"text":{"type":"string"}},"required":["column","text"]}},"move":{"type":"array","items":{"type":"object","properties":{"item":{"type":"string"},"column":{"type":"string"}},"required":["item","column"]}},"edit":{"type":"array","items":{"type":"object","properties":{"item":{"type":"string"},"text":{"type":"string"}},"required":["item","text"]}},"remove":{"type":"array","items":{"type":"string"}}`, "card"), run: toolKanban},
		{name: "comment", title: "Comment on a card", write: true, about: "Leaves a comment on a card, e.g. a question, without changing it.", schema: schemaOf(sCanvas+`,"card":{"type":"string"},"text":{"type":"string"}`, "card", "text"), run: toolComment},
		{name: "say", title: "Say something", write: true, again: true, about: "Shows a few words beside your cursor, e.g. while you fetch data elsewhere. Nothing is kept.", schema: schemaOf(sCanvas+`,"text":{"type":"string"},"card":{"type":"string","description":"Point at this card"}`, "text"), run: toolSay},
		{name: "undo", title: "Undo your last change", write: true, about: "Takes back your own last call on a canvas.", schema: schemaOf(sCanvas), run: toolUndo},
		{name: "create_canvas", title: "New canvas", write: true, about: "Makes a new, private canvas. Prefer the one the person has open.", schema: schemaOf(`"name":{"type":"string"}`, "name"), run: toolCanvas},
	}
}
