package main

import (
	"strings"
	"testing"
)

func TestCodeLinkStickerAndUnlock(t *testing.T) {
	b := &BoardState{People: map[string]*Peer{"a": {Name: "Bora"}}}
	str := func(s string) *string { return &s }
	do := func(m Command) bool { return b.apply("a", m) }

	m := Command{Type: "code", W: 300, H: 80}
	m.Data.Body = str("let a = 1")
	if !do(m) || b.Cards[0].Kind != "code" || b.Cards[0].Body != "let a = 1" {
		t.Fatal("code card")
	}
	for _, bad := range []string{"javascript:alert(1)", "https://a b", `https://x"onclick=`, "ftp://x", ""} {
		m := Command{Type: "linkCard", Name: "x"}
		m.Data.Body = str(bad)
		if do(m) {
			t.Fatalf("link %q must be refused", bad)
		}
		if cleanPasted(&Card{Kind: "link", Body: bad}, "Bora", 1) != nil {
			t.Fatalf("pasted link %q must be refused", bad)
		}
	}
	m = Command{Type: "linkCard", Name: "Site"}
	m.Data.Body = str("https://example.com/a?b=1")
	if !do(m) {
		t.Fatal("link card")
	}
	id := b.Cards[1].ID
	do(Command{Type: "edit", ID: id})
	w := Command{Type: "write", ID: id}
	w.Data.Body = str("javascript:alert(1)")
	do(w)
	if b.card(id).Body != "https://example.com/a?b=1" {
		t.Fatal("a write must not turn a link into a script")
	}
	if !do(Command{Type: "shape", Item: "stBulb", W: 100, H: 100}) || do(Command{Type: "shape", Item: "stNope", W: 100, H: 100}) {
		t.Fatal("stickers")
	}
	do(Command{Type: "release", ID: id})
	do(Command{Type: "lock", ID: id})
	do(Command{Type: "batch", Col: "unlock", IDs: []string{id}})
	if b.card(id).Locked {
		t.Fatal("unlock all")
	}
	do(Command{Type: "pointer", Name: strings.Repeat("x", 500)})
	if len(b.People["a"].Say) != 120 {
		t.Fatal("cursor chat is capped")
	}
}
