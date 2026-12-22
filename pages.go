package main

import (
	"encoding/json"
	"strings"
)

// Pages, as in FigJam: a canvas holds one or more pages, each with its own
// cards. A canvas starts with no page list (everything on one implicit page);
// the first page command turns that into "Sayfa 1" and stamps every card with
// it. From then on a new card lands on the page its maker is looking at.

type Page struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	NoSee []string `json:"noSee,omitempty"` // roles that do not see this page
	Kind  string   `json:"kind,omitempty"`  // "" for cards, or "design" (see design.go)
	Files []string `json:"files,omitempty"` // the pictures a design uses, so that they count
}

// Commands that put new cards on the board; a full board refuses them.
var growing = map[string]bool{"create": true, "kanban": true, "shape": true, "section": true, "doc": true, "table": true, "mermaid": true, "code": true, "linkCard": true, "chatCard": true, "calendar": true,
	"image": true, "draw": true, "pin": true, "file": true, "dump": true, "paste": true, "breakdown": true, "playerCard": true, "pageDup": true, "embed": true, "video": true, "pdf": true}

func (b *BoardState) full() bool { return len(b.Cards) >= maxCards }

// apply runs a command, then puts any new card on its maker's page.
func (b *BoardState) apply(client string, m Command) bool {
	if growing[m.Type] && b.full() {
		return false
	}
	defer func() {
		if len(b.Events) > 100 {
			b.Events = b.Events[:100]
		}
	}()
	if strings.HasPrefix(m.Type, "page") {
		return b.pages(client, m)
	}
	changed := b.applyCmd(client, m)
	if changed && len(b.Pages) > 0 {
		page := b.pageFor(client)
		for _, c := range b.Cards {
			if c.Page == "" {
				c.Page = page
			}
		}
	}
	return changed
}

// pageFor is where this person's new cards go: the page they are on, or the
// first ("" while there are none). A design page holds no cards.
func (b *BoardState) pageFor(client string) string {
	if p := b.People[client]; p != nil && b.page(p.Page) != nil && !b.isDesign(p.Page) {
		return p.Page
	}
	return b.cardPage()
}

func (b *BoardState) page(id string) *Page {
	for _, p := range b.Pages {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// startPages gives a canvas its first real page and moves every card onto it.
func (b *BoardState) startPages() {
	if len(b.Pages) > 0 {
		return
	}
	first := &Page{ID: randomID(), Name: "Sayfa 1"}
	b.Pages = []*Page{first}
	for _, c := range b.Cards {
		c.Page = first.ID
	}
}

func (b *BoardState) pages(client string, m Command) bool {
	peer := b.People[client]
	switch m.Type {
	case "page": // the page this person is looking at (for new cards and cursors)
		if peer == nil {
			return false
		}
		peer.Page = cut(m.ID, 64)
		return true
	case "pageAdd":
		if len(b.Pages) >= 50 {
			return false
		}
		b.startPages()
		p := &Page{ID: randomID(), Name: cleanName(m.Name, "Sayfa")}
		if m.Item == pageDesign {
			p.Kind = pageDesign
		}
		b.Pages = append(b.Pages, p)
		if peer != nil {
			peer.Page = p.ID
		}
		return true
	case "pageRename":
		b.startPages()
		if p := b.page(m.ID); p != nil {
			p.Name = cleanName(m.Name, p.Name)
			return true
		}
		if m.ID == "" { // the implicit first page
			b.Pages[0].Name = cleanName(m.Name, b.Pages[0].Name)
			return true
		}
		return false
	case "pageDup":
		b.startPages()
		id := m.ID
		if id == "" {
			id = b.Pages[0].ID
		}
		src := b.page(id)
		if src == nil || len(b.Pages) >= 50 {
			return false
		}
		n := 0
		for _, c := range b.Cards {
			if c.Page == src.ID {
				n++
			}
		}
		if len(b.Cards)+n > maxCards {
			return false
		}
		p := &Page{ID: randomID(), Name: cleanName(src.Name+" kopyası", "Sayfa"), NoSee: append([]string{}, src.NoSee...), Kind: src.Kind, Files: src.Files}
		// the new page goes right after the one it copies
		for i, x := range b.Pages {
			if x == src {
				b.Pages = append(b.Pages[:i+1], append([]*Page{p}, b.Pages[i+1:]...)...)
				break
			}
		}
		ids := map[string]string{}
		var copies []*Card
		for _, c := range b.Cards {
			if c.Page != src.ID {
				continue
			}
			raw, _ := json.Marshal(c)
			var n Card
			if json.Unmarshal(raw, &n) != nil {
				continue
			}
			n.ID, n.Page, n.Owner = randomID(), p.ID, ""
			ids[c.ID] = n.ID
			copies = append(copies, &n)
		}
		b.Cards = append(b.Cards, copies...)
		for _, l := range append([]*Link{}, b.Links...) {
			if ids[l.From] != "" && ids[l.To] != "" {
				b.Links = append(b.Links, &Link{ID: randomID(), From: ids[l.From], To: ids[l.To], Style: l.Style})
			}
		}
		if peer != nil {
			peer.Page = p.ID
		}
		return true
	case "pageDel":
		b.startPages()
		id := m.ID
		if id == "" {
			id = b.Pages[0].ID
		}
		if len(b.Pages) < 2 || b.page(id) == nil {
			return false
		}
		if len(b.Pages)-len(b.designPages()) < 2 && !b.isDesign(id) { // cards need a page to be on
			return false
		}
		gone := map[string]bool{}
		keep := b.Cards[:0]
		for _, c := range b.Cards {
			if c.Page == id {
				gone[c.ID] = true
			} else {
				keep = append(keep, c)
			}
		}
		b.Cards = keep
		links := b.Links[:0]
		for _, l := range b.Links {
			if !gone[l.From] && !gone[l.To] {
				links = append(links, l)
			}
		}
		b.Links = links
		route := []string{}
		for _, r := range b.Route {
			if !gone[r] {
				route = append(route, r)
			}
		}
		b.Route = route
		pages := []*Page{}
		for _, p := range b.Pages {
			if p.ID != id {
				pages = append(pages, p)
			}
		}
		b.Pages = pages
		return true
	case "pageMove": // m.Index: the page's new place in the list
		b.startPages()
		from := -1
		for i, p := range b.Pages {
			if p.ID == m.ID {
				from = i
			}
		}
		to := m.Index
		if from < 0 || to < 0 || to >= len(b.Pages) || to == from {
			return false
		}
		p := b.Pages[from]
		b.Pages = append(b.Pages[:from], b.Pages[from+1:]...)
		b.Pages = append(b.Pages[:to], append([]*Page{p}, b.Pages[to:]...)...)
		return true
	}
	return false
}
