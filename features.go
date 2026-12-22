package main

import "strings"

// Sections, documents, stamps and voting: the FigJam-style pieces.

// Block is one paragraph of a document card: a heading, a list item, a to-do,
// a quote, code, a divider or a table.
type Block struct {
	T    string     `json:"t"`
	Text string     `json:"text,omitempty"`
	Done bool       `json:"done,omitempty"`
	Rows [][]string `json:"rows,omitempty"`
}

// Stamp is one person's emoji on a card, as FigJam's stamps.
type Stamp struct {
	Who string `json:"who"`
	E   string `json:"e"`
}

// Vote is a voting session: while open, everyone may put up to Max votes on
// cards and is shown only their own (see sealed); the result comes at the end.
type Vote struct {
	Open  bool       `json:"open"`
	Max   int        `json:"max"`
	By    string     `json:"by"`
	Marks []VoteMark `json:"marks"`
	// Voters is how many have voted so far, all that is told while it is open
	Voters int `json:"voters,omitempty"`
}

type VoteMark struct {
	Card string `json:"card"`
	Who  string `json:"who"`
}

var blockTypes = map[string]bool{"h1": true, "h2": true, "h3": true, "p": true, "ul": true, "ol": true, "todo": true, "quote": true, "code": true, "hr": true, "table": true, "gif": true}

var stampSet = map[string]bool{"👍": true, "❤️": true, "⭐": true, "🔥": true, "😂": true, "🎉": true, "❓": true, "✅": true}

func cut(s string, max int) string {
	if r := []rune(s); len(r) > max {
		return string(r[:max])
	}
	return s
}

// cleanBlocks keeps a document within sane limits.
func cleanBlocks(in []*Block) []*Block {
	out := []*Block{}
	for _, b := range in {
		if b == nil || !blockTypes[b.T] || len(out) >= 400 {
			continue
		}
		nb := &Block{T: b.T, Text: cut(b.Text, 4000), Done: b.Done && b.T == "todo"}
		if b.T == "gif" && !allowedMedia(b.Text) {
			continue
		}
		if b.T == "table" {
			for i, row := range b.Rows {
				if i >= 100 {
					break
				}
				r := []string{}
				for j, cell := range row {
					if j >= 20 {
						break
					}
					r = append(r, cut(cell, 300))
				}
				nb.Rows = append(nb.Rows, r)
			}
			nb.Text = ""
		}
		out = append(out, nb)
	}
	return out
}

// moveSection moves a section and the cards it held when the drag began
// (the client sends their ids), so a card the section only passes over or
// near is left where it is. Without ids, cards whose top-left lies inside move.
func (b *BoardState) moveSection(s *Card, x, y float64, client string, ids []string) {
	dx, dy := x-s.X, y-s.Y
	kids := map[string]bool{}
	for _, id := range ids {
		kids[id] = true
	}
	for _, c := range b.Cards {
		if c == s || c.Locked || (c.Owner != "" && c.Owner != client) {
			continue
		}
		w, h := c.W, c.H
		if w == 0 {
			w, h = 240, 160 // a note: the page measures it, here its usual size will do
		}
		inside := c.X >= s.X && c.X+w <= s.X+s.W && c.Y >= s.Y && c.Y+h <= s.Y+s.H
		if (ids != nil && kids[c.ID]) || (ids == nil && inside) {
			c.X = clampF(c.X+dx, -maxPlace, maxPlace)
			c.Y = clampF(c.Y+dy, -maxPlace, maxPlace)
		}
	}
	s.X, s.Y = x, y
}

// sealed is an open vote as it is sent: without anyone's marks, so nobody
// votes with the crowd, or reads the others' votes off the wire.
func (v *Vote) sealed() *Vote {
	if v == nil || !v.Open {
		return v
	}
	who := map[string]bool{}
	for _, m := range v.Marks {
		who[m.Who] = true
	}
	return &Vote{Open: true, Max: v.Max, By: v.By, Marks: []VoteMark{}, Voters: len(who)}
}

// votesOf adds a person's own marks to a message that carries the board while
// a vote is open. Called with mu held.
func (b *BoardState) votesOf(id string) string {
	p := b.People[id]
	if b.Vote == nil || !b.Vote.Open || p == nil {
		return ""
	}
	out := []string{}
	for _, m := range b.Vote.Marks {
		if m.Who == p.Name {
			out = append(out, m.Card)
		}
	}
	return `"votes":` + string(marshal(out)) + `,`
}

// emotes are what may be flung over the canvas; two raised hands that meet
// are a high five (static/emote.js).
var emotes = map[string]bool{"👏": true, "❤️": true, "😂": true, "🎉": true, "🔥": true, "👀": true, "💯": true, "✋": true}

// emote shows the others an emoji for a moment. Nothing is kept. Called with
// mu held.
func (cv *Canvas) emote(id string, m Command) {
	p := cv.Board.People[id]
	if p == nil || !emotes[m.Name] {
		return
	}
	broadcast(marshal(map[string]any{"emote": m.Name, "from": id, "name": p.Name, "page": p.Page, "canvas": cv.ID,
		"x": clampF(m.X, -1e6, 1e6), "y": clampF(m.Y, -1e6, 1e6)}), cv.ID)
}

// social runs the commands anyone may send on any card, even one being
// edited or locked: stamps and votes, plus starting and ending a vote.
func (b *BoardState) social(peer *Peer, m Command) (handled, changed bool) {
	switch m.Type {
	case "voteStart":
		b.Vote = &Vote{Open: true, Max: clampInt(m.Index, 1, 10), By: peer.Name, Marks: []VoteMark{}}
		b.note(peer.Name, "Oylama", "oylama başlattı")
		return true, true
	case "voteEnd":
		if b.Vote == nil {
			return true, false
		}
		b.Vote.Open = false
		b.note(peer.Name, "Oylama", "oylamayı bitirdi")
		return true, true
	case "voteClear":
		b.Vote = nil
		return true, true
	case "vote", "unvote":
		if b.Vote == nil || !b.Vote.Open || b.card(m.ID) == nil {
			return true, false
		}
		if m.Type == "unvote" {
			for i := len(b.Vote.Marks) - 1; i >= 0; i-- {
				if v := b.Vote.Marks[i]; v.Card == m.ID && v.Who == peer.Name {
					b.Vote.Marks = append(b.Vote.Marks[:i], b.Vote.Marks[i+1:]...)
					return true, true
				}
			}
			return true, false
		}
		used := 0
		for _, v := range b.Vote.Marks {
			if v.Who == peer.Name {
				used++
			}
		}
		if used >= b.Vote.Max {
			return true, false
		}
		b.Vote.Marks = append(b.Vote.Marks, VoteMark{Card: m.ID, Who: peer.Name})
		return true, true
	case "stamp":
		c := b.card(m.ID)
		e := strings.TrimSpace(m.Name)
		if c == nil || !stampSet[e] {
			return true, false
		}
		for i, s := range c.Stamps {
			if s.Who == peer.Name && s.E == e {
				c.Stamps = append(c.Stamps[:i], c.Stamps[i+1:]...)
				return true, true
			}
		}
		if len(c.Stamps) < 200 {
			c.Stamps = append(c.Stamps, Stamp{Who: peer.Name, E: e})
		}
		return true, true
	}
	return false, false
}

// note adds a line to the activity log, keeping the last hundred.
func (b *BoardState) note(who, title, verb string) {
	b.Events = append([]Activity{{nowMs(), who, title, verb}}, b.Events...)
	if len(b.Events) > 100 {
		b.Events = b.Events[:100]
	}
}
