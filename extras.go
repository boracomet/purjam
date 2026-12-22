package main

import (
	"bytes"
	"encoding/json"
	"slices"
	"strings"
	"time"
)

// Undo and redo, batch changes on many cards, comments, breaking a card into
// steps, the body doubling room and the finished-today counts.

type Move struct {
	ID string  `json:"id"`
	X  float64 `json:"x"`
	Y  float64 `json:"y"`
}

type Comment struct {
	ID   string `json:"id"`
	Who  string `json:"who"`
	Text string `json:"text"`
	Time int64  `json:"time"`
	Done bool   `json:"done,omitempty"` // "resolved": out of the way, not deleted
}

/* ---------- undo / redo ---------- */

// A snapshot is the board's cards (without their leases), links and route,
// enough to tell what one command changed.
type snapshot struct {
	order []string
	cards map[string][]byte
	links []byte
	route []byte
}

type cardChange struct {
	id            string
	before, after []byte // nil: the card did not exist
}

type undoEntry struct {
	kind, card   string
	group        string // steps of one tool call of an AI
	at           time.Time
	changes      []cardChange
	order        [2][]string
	links, route [2][]byte
}

type history struct{ undo, redo []*undoEntry }

// Commands that change nothing worth undoing, or only for a moment.
var noUndo = map[string]bool{"pointer": true, "voiceJoin": true, "voiceLeave": true, "voiceMute": true, "callMove": true, "rtc": true, "join": true, "leave": true, "edit": true, "release": true, "ping": true,
	"hideFrom": true, "voteStart": true, "voteEnd": true, "voteClear": true, "vote": true, "unvote": true, "focusShare": true, "focusStop": true,
	"page": true, "pageAdd": true, "pageRename": true, "pageDup": true, "pageDel": true, "pageMove": true}

func takeSnapshot(b *BoardState) *snapshot {
	s := &snapshot{cards: make(map[string][]byte, len(b.Cards))}
	for _, c := range b.Cards {
		cp := *c
		cp.Owner = ""
		s.order = append(s.order, c.ID)
		s.cards[c.ID], _ = json.Marshal(&cp)
	}
	s.links, _ = json.Marshal(b.Links)
	s.route, _ = json.Marshal(b.Route)
	return s
}

// takeSnapshotOf holds only these cards, for commands that touch no others,
// nor the order, the links or the route.
func takeSnapshotOf(b *BoardState, ids map[string]bool) *snapshot {
	s := &snapshot{cards: make(map[string][]byte, len(ids))}
	for _, c := range b.Cards {
		if ids[c.ID] {
			cp := *c
			cp.Owner = ""
			s.cards[c.ID], _ = json.Marshal(&cp)
		}
	}
	return s
}

func sameOrder(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

// record keeps what a command changed on its tab's undo stack. A drag or a
// burst of typing on one card becomes one step.
func (cv *Canvas) record(client string, m Command, pre, post *snapshot) {
	e := &undoEntry{kind: m.Type, card: m.ID, group: m.Group, at: time.Now()}
	for id, before := range pre.cards {
		if after, ok := post.cards[id]; !ok {
			e.changes = append(e.changes, cardChange{id, before, nil})
		} else if !bytes.Equal(before, after) {
			e.changes = append(e.changes, cardChange{id, before, after})
		}
	}
	for id, after := range post.cards {
		if _, ok := pre.cards[id]; !ok {
			e.changes = append(e.changes, cardChange{id, nil, after})
		}
	}
	if !sameOrder(pre.order, post.order) {
		e.order = [2][]string{pre.order, post.order}
	}
	if !bytes.Equal(pre.links, post.links) {
		e.links = [2][]byte{pre.links, post.links}
	}
	if !bytes.Equal(pre.route, post.route) {
		e.route = [2][]byte{pre.route, post.route}
	}
	if len(e.changes) == 0 && e.order[0] == nil && e.links[0] == nil && e.route[0] == nil {
		return
	}
	if cv.undo == nil {
		cv.undo = map[string]*history{}
	}
	h := cv.undo[client]
	if h == nil {
		h = &history{}
		cv.undo[client] = h
	}
	h.redo = nil
	if n := len(h.undo); n > 0 {
		last := h.undo[n-1]
		mergeable := (e.kind == "move" || e.kind == "write" || e.kind == "resize" || e.kind == "batch" && m.Col == "move") &&
			last.kind == e.kind && last.card == e.card && e.at.Sub(last.at) < 2*time.Second && e.order[0] == nil
		if m.Type == "batch" && m.Col == "flow" && e.at.Sub(last.at) < 3*time.Second && e.order[0] == nil {
			mergeable = true // tidying up after a step is part of that step
		}
		if e.group != "" || last.group != "" {
			mergeable = e.group == last.group
			if mergeable {
				if last.order[0] == nil {
					last.order = e.order
				} else if e.order[0] != nil {
					last.order[1] = e.order[1]
				}
				if last.route[0] == nil {
					last.route = e.route
				} else if e.route[0] != nil {
					last.route[1] = e.route[1]
				}
			}
		}
		if mergeable {
			for _, ch := range e.changes {
				found := false
				for i := range last.changes {
					if last.changes[i].id == ch.id {
						last.changes[i].after = ch.after
						found = true
					}
				}
				if !found {
					last.changes = append(last.changes, ch)
				}
			}
			if e.links[0] != nil {
				if last.links[0] == nil {
					last.links[0] = e.links[0]
				}
				last.links[1] = e.links[1]
			}
			last.at = e.at
			return
		}
	}
	h.undo = append(h.undo, e)
	if len(h.undo) > 60 {
		h.undo = h.undo[len(h.undo)-60:]
	}
}

func (cv *Canvas) forget(client string) {
	if !isAgent(client) { // an AI comes and goes; what it did can still be undone
		delete(cv.undo, client)
	}
}

// undoRedo puts the cards of this tab's last step back (or forward again).
func (cv *Canvas) undoRedo(client string, redo bool) bool {
	_, role := clientOf(client)
	return cv.undoAs(client, role, redo)
}

// undoAs does it with the sight of a role: an AI may have left by then.
func (cv *Canvas) undoAs(client, role string, redo bool) bool {
	h := cv.undo[client]
	if h == nil {
		return false
	}
	from, to := &h.undo, &h.redo
	side := 0 // undo restores "before"
	if redo {
		from, to, side = &h.redo, &h.undo, 1
	}
	if len(*from) == 0 {
		return false
	}
	e := (*from)[len(*from)-1]
	*from = (*from)[:len(*from)-1]
	*to = append(*to, e)

	b := cv.Board
	v, was := cv.veilFor(role), cv.hiddenNow()
	oldLinks, oldRoute := b.Links, b.Route
	back := []*Card{}
	for _, ch := range e.changes {
		want := ch.before
		if redo {
			want = ch.after
		}
		idx := -1
		for i, c := range b.Cards {
			if c.ID == ch.id {
				idx = i
			}
		}
		if idx >= 0 && b.Cards[idx].Owner != "" && b.Cards[idx].Owner != client {
			continue // someone else is editing it now
		}
		if v.hides(ch.id) || (idx < 0 && ch.before != nil && ch.after != nil) {
			continue // hidden from this tab since, or deleted by someone
		}
		if want == nil {
			if idx >= 0 {
				b.Cards = append(b.Cards[:idx], b.Cards[idx+1:]...)
			}
			continue
		}
		var c Card
		if json.Unmarshal(want, &c) != nil {
			continue
		}
		if idx >= 0 {
			c.Owner, c.NoSee = b.Cards[idx].Owner, b.Cards[idx].NoSee // undo never shows what was hidden since
			*b.Cards[idx] = c
		} else {
			if len(b.Pages) > 0 && b.page(c.Page) == nil { // its page is gone: it comes back where this person is
				c.Page = b.pageFor(client)
			}
			b.Cards = append(b.Cards, &c)
			back = append(back, &c)
		}
	}
	for _, c := range back { // what was hidden when it went is hidden when it returns
		if roles, ok := cv.Lost[c.ID]; ok {
			c.NoSee = nil
			cv.stayHidden(c, roles)
			delete(cv.Lost, c.ID)
		}
	}
	cv.noteLost(was)
	if order := e.order[side]; order != nil {
		pos := map[string]int{}
		for i, id := range order {
			pos[id] = i
		}
		sorted := make([]*Card, 0, len(b.Cards))
		rest := []*Card{}
		byID := map[string]*Card{}
		for _, c := range b.Cards {
			byID[c.ID] = c
			if _, ok := pos[c.ID]; !ok {
				rest = append(rest, c)
			}
		}
		for _, id := range order {
			if c := byID[id]; c != nil {
				sorted = append(sorted, c)
			}
		}
		b.Cards = append(sorted, rest...)
	} else if !redo {
		// A card brought back keeps its old place in the stack.
		b.sortLike(e)
	}
	if raw := e.links[side]; raw != nil {
		var links []*Link
		if json.Unmarshal(raw, &links) == nil {
			b.Links = links
		}
	}
	if raw := e.route[side]; raw != nil {
		var route []string
		if json.Unmarshal(raw, &route) == nil {
			b.Route = route
		}
	}
	if b.Links == nil {
		b.Links = []*Link{}
	}
	if b.Route == nil {
		b.Route = []string{}
	}
	if v != nil { // connectors and stops this person does not see are not theirs to take back
		for _, l := range oldLinks {
			if (v.ids[l.From] || v.ids[l.To]) && !slices.ContainsFunc(b.Links, func(x *Link) bool { return x.ID == l.ID }) {
				b.Links = append(b.Links, l)
			}
		}
		for _, id := range oldRoute {
			if v.ids[id] && !slices.Contains(b.Route, id) {
				b.Route = append(b.Route, id)
			}
		}
	}
	return true
}

// sortLike keeps sections at the back after an undo brought one back.
func (b *BoardState) sortLike(e *undoEntry) {
	back, front := []*Card{}, []*Card{}
	for _, c := range b.Cards {
		if c.Kind == "section" {
			back = append(back, c)
		} else {
			front = append(front, c)
		}
	}
	b.Cards = append(back, front...)
}

/* ---------- other commands ---------- */

func (b *BoardState) win(who string) {
	if who == "" {
		return
	}
	for _, p := range b.People { // an AI ticking things off is nobody's streak
		if p.AI && p.Name == who {
			return
		}
	}
	if b.Wins == nil {
		b.Wins = map[string]map[string]int{}
	}
	days := b.Wins[who]
	if days == nil {
		days = map[string]int{}
		b.Wins[who] = days
	}
	now := time.Now()
	days[now.Format("2006-01-02")]++
	limit := now.AddDate(0, 0, -120).Format("2006-01-02")
	for d := range days {
		if d < limit {
			delete(days, d)
		}
	}
}

// extra runs the commands added after the FigJam pieces.
func (b *BoardState) extra(peer *Peer, client string, m Command) (handled, changed bool) {
	free := func(c *Card) bool { return c != nil && !c.Locked && (c.Owner == "" || c.Owner == client) }
	switch m.Type {
	case "voiceJoin":
		peer.Voice, peer.Muted, peer.Room = true, false, m.Col
		b.tidyCall()
		if b.Call == nil && peer.Room == "" {
			b.Call = &Call{X: m.X, Y: m.Y, Since: nowMs(), By: peer.Name}
		}
		return true, true
	case "voiceLeave":
		peer.Voice, peer.Muted, peer.Room = false, false, ""
		b.tidyCall()
		return true, true
	case "voiceMute":
		peer.Muted = m.Index == 1
		return true, true
	case "callMove":
		if b.Call == nil || !peer.Voice || peer.Room != "" {
			return true, false
		}
		b.Call.X, b.Call.Y = m.X, m.Y
		return true, true
	case "focusShare":
		peer.Focus = cut(strings.TrimSpace(m.Name), 80)
		if peer.Focus == "" {
			peer.Focus = "Odaklanıyor"
		}
		peer.Until = nowMs() + int64(clampInt(m.Index, 1, 240))*60000
		return true, false
	case "focusStop":
		peer.Focus, peer.Until = "", 0
		return true, false

	case "batch": // the same change on many selected cards
		ids := map[string]bool{}
		for _, id := range m.IDs {
			ids[id] = true
		}
		switch m.Col {
		case "move":
			for _, mv := range m.Moves {
				if c := b.card(mv.ID); free(c) {
					c.X, c.Y = mv.X, mv.Y
					changed = true
				}
			}
		case "color":
			for _, c := range b.Cards {
				if ids[c.ID] && free(c) {
					c.Color = clampInt(m.Color, 0, colorCount-1)
					changed = true
				}
			}
		case "flow": // a section with a layout: its size and where its things go, worked out by the page
			s := b.card(m.ID)
			if !free(s) || s.Kind != "section" {
				return true, false
			}
			switch m.Item {
			case "row", "col", "grid":
				s.Layout, s.Gap = m.Item, clampInt(m.Index, 0, 400)
				s.W, s.H = clampF(m.W, 80, sectionMax), clampF(m.H, 80, sectionMax)
			case "off":
				s.Layout, s.Gap = "", 0
			default:
				return true, false
			}
			for _, mv := range m.Moves {
				if c := b.card(mv.ID); free(c) {
					c.X, c.Y = mv.X, mv.Y
				}
			}
			changed = true
		case "unlock":
			for _, c := range b.Cards {
				if ids[c.ID] && c.Locked {
					c.Locked = false
					changed = true
				}
			}
		case "finish":
			for _, c := range b.Cards {
				if ids[c.ID] && free(c) && c.Kind == "" && c.Cols == nil && c.Image == "" && !c.Finished {
					c.Finished = true
					b.win(peer.Name)
					changed = true
				}
			}
		case "delete":
			keep := []*Card{}
			gone := map[string]bool{}
			for _, c := range b.Cards {
				if ids[c.ID] && free(c) {
					gone[c.ID] = true
				} else {
					keep = append(keep, c)
				}
			}
			if len(gone) == 0 {
				return true, false
			}
			b.Cards = keep
			links := []*Link{}
			for _, l := range b.Links {
				if !gone[l.From] && !gone[l.To] {
					links = append(links, l)
				}
			}
			b.Links = links
			route := []string{}
			for _, id := range b.Route {
				if !gone[id] {
					route = append(route, id)
				}
			}
			b.Route = route
			b.note(peer.Name, strings.Repeat("•", min(len(gone), 5)), "birden çok öğe sildi")
			changed = true
		}
		return true, changed

	case "comment":
		c := b.card(m.ID)
		text := cut(strings.TrimSpace(m.Name), 1000)
		if c == nil || text == "" || len(c.Comments) >= 200 {
			return true, false
		}
		c.Comments = append(c.Comments, &Comment{ID: randomID(), Who: peer.Name, Text: text, Time: nowMs()})
		b.note(peer.Name, c.Title, "yorum yazdı")
		return true, true
	case "resolve": // what was talked about is settled (Index 1), or open again
		c := b.card(m.ID)
		if c == nil {
			return true, false
		}
		changed := false
		for _, x := range c.Comments {
			if x.Done != (m.Index == 1) {
				x.Done, changed = m.Index == 1, true
			}
		}
		if changed && m.Index == 1 {
			b.note(peer.Name, c.Title, "yorumu çözdü")
		}
		return true, changed
	case "uncomment":
		c := b.card(m.ID)
		if c == nil {
			return true, false
		}
		for i, x := range c.Comments {
			if x.ID == m.Item && x.Who == peer.Name {
				c.Comments = append(c.Comments[:i], c.Comments[i+1:]...)
				return true, true
			}
		}
		return true, false

	case "breakdown": // a big job in small steps: a task list beside it, linked
		c := b.card(m.ID)
		if c == nil {
			return true, false
		}
		var lines []string
		for _, l := range m.Lines {
			if l = cut(strings.TrimSpace(l), 200); l != "" && len(lines) < 12 {
				lines = append(lines, l)
			}
		}
		if len(lines) == 0 {
			return true, false
		}
		w := c.W
		if w < 260 {
			w = 260
		}
		n := &Card{ID: randomID(), Author: peer.Name, Title: cut("Adımlar: "+c.Title, 80), Tasks: true, Body: strings.Join(lines, "\n"),
			Done: make([]bool, len(lines)), X: c.X + w + 90, Y: c.Y, Color: c.Color, Energy: 1, Time: nowMs()}
		if c.Kind != "" || c.Cols != nil || c.Image != "" {
			n.Color = 1
		}
		b.Cards = append(b.Cards, n)
		b.Links = append(b.Links, &Link{ID: randomID(), From: c.ID, To: n.ID})
		b.note(peer.Name, c.Title, "küçük adımlara böldü")
		return true, true
	}
	return false, false
}

// Call is the voice bubble on the canvas. It exists while at least one person
// is in it and goes away (the bubble pops) when the last one leaves. A voice
// channel has no bubble; it lives in the list of channels.
type Call struct {
	X     float64 `json:"x"`
	Y     float64 `json:"y"`
	Since int64   `json:"since"`
	By    string  `json:"by"`
}

func (b *BoardState) tidyCall() {
	for _, p := range b.People {
		if p.Voice && p.Room == "" {
			return
		}
	}
	b.Call = nil
}
