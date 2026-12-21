package main

import (
	"strings"
	"testing"
)

func TestMermaidCard(t *testing.T) {
	b := &BoardState{People: map[string]*Peer{"a": {Name: "Bora"}}}
	m := Command{Type: "mermaid", Name: "Akış", W: 500, H: 99999}
	if b.apply("a", m) {
		t.Fatal("a diagram without code must be refused")
	}
	code := "flowchart TD\n A-->B" + strings.Repeat(" ", 30000)
	m.Data.Body = &code
	if !b.apply("a", m) || len(b.Cards) != 1 {
		t.Fatal("diagram not added")
	}
	c := b.Cards[0]
	if c.Kind != "mermaid" || c.H != 4000 || len(c.Body) > 20000 {
		t.Fatalf("diagram not bounded: %v %v %d", c.Kind, c.H, len(c.Body))
	}
	if !b.apply("a", Command{Type: "resize", ID: c.ID, W: 300, H: 200}) || c.W != 300 {
		t.Fatal("a diagram can be resized")
	}
	if p := cleanPasted(c, "Bora", 1); p == nil || p.Kind != "mermaid" || p.Body != c.Body || p.W != 300 {
		t.Fatal("a diagram survives copy and paste")
	}
}
