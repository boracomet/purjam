package main

import (
	"strings"
	"testing"
)

func closed(c *client) bool {
	select {
	case <-c.quit:
		return true
	default:
		return false
	}
}

func hubSetup(t *testing.T) *Canvas {
	t.Helper()
	mu.Lock()
	cardMu.Lock()
	oldCv, oldCards, oldClients := canvases, userCards, hub.clients
	canvases, userCards = nil, map[string]User{"own": {ID: "own"}, "mem": {ID: "mem"}}
	cardMu.Unlock()
	cv := newCanvas("Pano", "own")
	cv.Members = map[string]string{"mem": roleEdit}
	mu.Unlock()
	hub.clients = map[string]*client{}
	t.Cleanup(func() {
		mu.Lock()
		cardMu.Lock()
		canvases, userCards, hub.clients = oldCv, oldCards, oldClients
		cardMu.Unlock()
		mu.Unlock()
	})
	return cv
}

func TestLostAccessClosesSocket(t *testing.T) {
	cv := hubSetup(t)
	own, mem, guest := newClient(cv.ID, "own", roleOwner), newClient(cv.ID, "mem", roleEdit), newClient(cv.ID, "", roleView)
	cv.Guests = roleView
	hub.clients = map[string]*client{"o": own, "m": mem, "g": guest}

	publish("o", cv.ID, Command{Type: "canvasAccess", Item: "off"})
	if !closed(guest) || closed(mem) || closed(own) {
		t.Fatal("closing to guests should cut off guests only")
	}
	publish("o", cv.ID, Command{Type: "memberRole", ID: "mem", Item: "remove"})
	if !closed(mem) || closed(own) {
		t.Fatal("a removed member keeps listening")
	}
	if _, role := clientOf("m"); role != "" {
		t.Fatal("a removed member may still send")
	}
	for len(mem.board) > 0 {
		<-mem.board
	}
	broadcastBoard(cv)
	if len(mem.board) != 0 || len(own.board) != 1 {
		t.Fatal("board went to the wrong tabs")
	}
	closeSockets("own")
	if !closed(own) {
		t.Fatal("signing out everywhere left a tab open")
	}
}

func TestSlowClientGetsNewestBoard(t *testing.T) {
	cv := hubSetup(t)
	c := newClient(cv.ID, "own", roleOwner)
	hub.clients = map[string]*client{"o": c}
	for _, name := range []string{"bir", "iki", "son"} {
		cv.Board.Cards = []*Card{{ID: "x", Title: name}}
		broadcastBoard(cv)
	}
	if msg := string(<-c.board); !strings.Contains(msg, "son") {
		t.Fatalf("got %s", msg)
	}
}

func TestBoardLimits(t *testing.T) {
	b := emptyBoard()
	b.People["me"] = &Peer{Name: "A"}
	for i := 0; i < 130; i++ {
		b.apply("me", Command{Type: "shape", Item: "rect"})
	}
	if len(b.Events) != 100 {
		t.Fatalf("%d events", len(b.Events))
	}
	for len(b.Cards) < maxCards {
		b.Cards = append(b.Cards, &Card{ID: randomID()})
	}
	for kind := range growing {
		b.apply("me", Command{Type: kind, Item: "rect", Name: "x", Lines: []string{"a"}, Cards: []*Card{{ID: "a"}}, Image: "/uploads/a.png"})
	}
	if len(b.Cards) != maxCards {
		t.Fatalf("a full board grew to %d", len(b.Cards))
	}
}
