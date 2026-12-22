package main

import (
	"strconv"
	"strings"
)

// Copy and paste between canvases (and from FigJam, via the browser's
// clipboard). The client sends full cards; nothing in them is trusted: every
// card gets a new id, its fields are clamped as if it had been made here, and
// media must already be ours or an allowed host. Connectors come along when
// both of their ends are pasted.

const pasteMax = 300

var pasteKinds = map[string]bool{"": true, "shape": true, "section": true, "doc": true, "calendar": true, "draw": true, "pin": true, "file": true, "table": true, "mermaid": true, "code": true, "link": true, "embed": true, "video": true, "pdf": true}

func (b *BoardState) paste(who string, m Command) bool {
	if len(m.Cards) == 0 || len(m.Cards) > pasteMax {
		return false
	}
	ids := map[string]string{} // old id → new id
	var front, back []*Card
	now := nowMs()
	for _, in := range m.Cards {
		c := cleanPasted(in, who, now)
		if c == nil {
			continue
		}
		ids[in.ID] = c.ID
		if c.Kind == "section" {
			back = append(back, c)
		} else {
			front = append(front, c)
		}
	}
	if len(front)+len(back) == 0 {
		return false
	}
	b.Cards = append(append(back, b.Cards...), front...)
	for _, l := range m.Links {
		if l == nil || len(b.Links) >= maxLinks {
			continue
		}
		from, to := ids[l.From], ids[l.To]
		if from == "" || to == "" || from == to {
			continue
		}
		st := l.Style
		if !linkStyles[st] {
			st = ""
		}
		b.Links = append(b.Links, &Link{ID: randomID(), From: from, To: to, Style: st})
	}
	// the "+" beside a shape: what is pasted hangs on that card
	if from := b.card(m.ID); from != nil && len(front) == 1 && len(b.Links) < maxLinks {
		st := m.Item
		if !linkStyles[st] {
			st = ""
		}
		b.Links = append(b.Links, &Link{ID: randomID(), From: from.ID, To: front[0].ID, Style: st})
		b.note(who, from.Title, "bağlı bir şekil ekledi")
		return true
	}
	n := len(front) + len(back)
	if m.Group != "" { // an AI, card by card: one line at the end
		if n == 1 && m.NewID != "" && b.card(m.NewID) == nil {
			c := append(front, back...)[0]
			c.ID, c.Ref = m.NewID, cut(m.Cards[0].Ref, 200)
		}
		return true
	}
	b.Events = append([]Activity{{now, who, plural(n), "yapıştırdı"}}, b.Events...)
	return true
}

func plural(n int) string {
	if n == 1 {
		return "1 öğe"
	}
	return strconv.Itoa(n) + " öğe"
}

func cleanPasted(in *Card, who string, now int64) *Card {
	if in == nil || !pasteKinds[in.Kind] {
		return nil
	}
	c := &Card{ID: randomID(), Author: who, Time: now, Kind: in.Kind,
		Title: cut(in.Title, 300), Body: cut(in.Body, 20000), Tasks: in.Tasks,
		X: clampF(in.X, -1e6, 1e6), Y: clampF(in.Y, -1e6, 1e6),
		Energy: clampInt(in.Energy, 0, 3), Minutes: clampInt(in.Minutes, 0, 600), Finished: in.Finished,
		Due: in.Due, Done: []bool{}, NoSee: in.NoSee}
	if !dateRe.MatchString(c.Due) {
		c.Due = ""
	}
	for i, d := range in.Done {
		if i >= 500 {
			break
		}
		c.Done = append(c.Done, d)
	}
	if in.Gif != "" && allowedMedia(in.Gif) {
		c.Gif = in.Gif
	}
	switch c.Kind {
	case "":
		c.Color = clampInt(in.Color, 0, colorCount-1)
		if in.Image != "" {
			if !allowedMedia(in.Image) {
				return nil
			}
			c.Image, c.Credit = in.Image, cut(in.Credit, 120)
			c.W, c.H = clampF(in.W, 40, 2000), clampF(in.H, 40, 2000)
		}
		if len(in.Cols) > 0 {
			for _, col := range in.Cols {
				if col == nil || len(c.Cols) >= 20 {
					continue
				}
				k := &KCol{ID: randomID(), Name: cut(col.Name, 80), Items: []*KItem{}}
				for _, it := range col.Items {
					if it != nil && len(k.Items) < 200 {
						x := &KItem{ID: randomID(), Text: it.Text, Note: it.Note, URL: it.URL, Tone: it.Tone}
						x.clean()
						k.Items = append(k.Items, x)
					}
				}
				c.Cols = append(c.Cols, k)
			}
		}
	case "shape":
		if !shapeKinds[in.Shape] {
			return nil
		}
		c.Shape = in.Shape
		if textStyle.MatchString(in.Style) {
			c.Style = in.Style
		}
		c.Color = clampInt(in.Color, 0, shapeColors-1)
		c.W, c.H = clampF(in.W, 12, 3000), clampF(in.H, 12, 3000)
	case "section":
		c.Title = cleanName(in.Title, "Bölüm")
		c.Color = clampInt(in.Color, 0, colorCount-1)
		c.W, c.H = clampF(in.W, 80, sectionMax), clampF(in.H, 80, sectionMax)
		if in.Layout == "row" || in.Layout == "col" || in.Layout == "grid" {
			c.Layout, c.Gap = in.Layout, clampInt(in.Gap, 0, 400)
		}
	case "mermaid":
		c.W, c.H = clampF(in.W, 60, 4000), clampF(in.H, 60, 4000)
	case "code":
		c.W, c.H = clampF(in.W, 120, 4000), clampF(in.H, 40, 4000)
	case "link":
		if !linkURL.MatchString(c.Body) {
			return nil
		}
	case "embed":
		if !validEmbed(c.Body) {
			return nil
		}
		c.W, c.H = clampF(in.W, 200, 4000), clampF(in.H, 100, 4000)
	case "video", "pdf":
		if !validMedia(c.Kind, in.File) {
			return nil
		}
		c.File, c.Size = in.File, in.Size
		c.W, c.H = clampF(in.W, 120, 4000), clampF(in.H, 80, 4000)
	case "doc":
		c.Color = clampInt(in.Color, 0, colorCount)
		c.Blocks = cleanBlocks(in.Blocks)
		if len(c.Blocks) == 0 {
			c.Blocks = []*Block{{T: "h1"}, {T: "p"}}
		}
		if in.W > 0 {
			c.W, c.H = clampF(in.W, 200, 4000), clampF(in.H, 160, 6000)
		}
	case "table":
		c.Blocks = cleanBlocks(in.Blocks)
		if len(c.Blocks) != 1 || c.Blocks[0].T != "table" || len(c.Blocks[0].Rows) == 0 {
			c.Blocks = []*Block{{T: "table", Rows: [][]string{{"", "", ""}, {"", "", ""}, {"", "", ""}}}}
		}
	case "calendar":
		c.Cal = []*CalItem{}
		if in.View == "week" || in.View == "month" {
			c.View = in.View
		}
		if okHours(in.Hours) {
			c.Hours = in.Hours
		}
		for _, it := range in.Cal {
			if it == nil || len(c.Cal) >= 500 || !dateRe.MatchString(it.Date) || (it.Time != "" && !timeRe.MatchString(it.Time)) {
				continue
			}
			end := it.End
			if !timeRe.MatchString(end) || end <= it.Time || it.Time == "" {
				end = ""
			}
			c.Cal = append(c.Cal, &CalItem{ID: randomID(), Date: it.Date, Time: it.Time, End: end, Text: cut(it.Text, 300), Done: it.Done})
		}
	case "draw":
		if len(in.Body) > 60000 || !drawPath.MatchString(in.Body) {
			return nil
		}
		c.Body = in.Body
		c.Color = clampInt(in.Color, 0, 7)
		c.Minutes = clampInt(in.Minutes, 1, 3)
		c.W, c.H = clampF(in.W, 4, 6000), clampF(in.H, 4, 6000)
	case "pin":
		for _, k := range in.Comments {
			if k == nil || len(c.Comments) >= 200 {
				continue
			}
			t := cut(strings.TrimSpace(k.Text), 1000)
			if t != "" {
				c.Comments = append(c.Comments, &Comment{ID: randomID(), Who: cut(k.Who, 60), Text: t, Time: k.Time})
			}
		}
		if len(c.Comments) == 0 {
			return nil
		}
	case "file":
		name := strings.TrimPrefix(in.File, "/files/")
		if !strings.HasPrefix(in.File, "/files/") || !fileName.MatchString(name) || !blobExists("files/"+name) {
			return nil
		}
		c.File, c.Size = in.File, in.Size
	}
	return c
}
