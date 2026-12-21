package main

import (
	"encoding/json"
	"testing"
)

func TestDragSendsOnlyTheMovedCard(t *testing.T) {
	b := &BoardState{}
	for _, id := range []string{"a", "b", "c"} {
		b.Cards = append(b.Cards, &Card{ID: id, Title: id})
	}
	cv := &Canvas{ID: "patch-test", Board: b}
	c := newClient(cv.ID, "", roleEdit)
	c.patches = true
	hub.Lock()
	hub.clients["p1"] = c
	hub.Unlock()
	defer func() { hub.Lock(); delete(hub.clients, "p1"); hub.Unlock() }()

	ids, ok := touched(b, Command{Type: "move", ID: "b"})
	if !ok || len(ids) != 1 || !ids["b"] {
		t.Fatalf("touched: %v %v", ids, ok)
	}
	broadcastCards(cv, []*Card{b.Cards[1]})
	broadcastBoard(cv)
	var patch struct {
		V     int64
		Patch []*Card
	}
	if err := json.Unmarshal(<-c.send, &patch); err != nil || patch.V != 1 || len(patch.Patch) != 1 || patch.Patch[0].ID != "b" {
		t.Fatalf("patch: %+v %v", patch, err)
	}
	var full struct {
		V     int64
		Board *BoardState
	}
	if err := json.Unmarshal(<-c.board, &full); err != nil || full.V != 2 || len(full.Board.Cards) != 3 {
		t.Fatalf("board: %+v %v", full, err)
	}
	// a browser too slow for patches gets one whole board instead
	for range cap(c.send) * 2 {
		broadcastCards(cv, []*Card{b.Cards[1]})
	}
	if c.dead || len(c.board) != 1 {
		t.Fatal("a slow browser must fall back to the newest board")
	}
	b.Cards[0].Kind = "section"
	if _, ok := touched(b, Command{Type: "move", ID: "a"}); ok {
		t.Fatal("a section moved without a list carries unknown cards")
	}
}
