package main

import (
	"strings"
	"testing"
)

func TestChatChannels(t *testing.T) {
	cv := &Canvas{ID: "c", Board: &BoardState{People: map[string]*Peer{"a": {Name: "Bora"}, "b": {Name: "Emma"}}}}
	do := func(who, uid, role string, m Command) { chatCommand(who, uid, role, cv, m) }

	do("a", "u1", roleEdit, Command{Type: "chatSend", Col: "genel", Name: "  selam  "})
	do("a", "u1", roleEdit, Command{Type: "chatSend", Col: "yok", Name: "x"})
	do("nobody", "u1", roleEdit, Command{Type: "chatSend", Col: "genel", Name: "x"})
	g := cv.channel("genel")
	if len(g.Msgs) != 1 || g.Msgs[0].Text != "selam" || g.Msgs[0].Who != "Bora" {
		t.Fatalf("send: %+v", g.Msgs)
	}
	id := g.Msgs[0].ID
	do("b", "u2", roleEdit, Command{Type: "chatDel", Col: "genel", ID: id})
	do("b", "", roleEdit, Command{Type: "chatDel", Col: "genel", ID: id})
	if len(g.Msgs) != 1 {
		t.Fatal("only its writer or the owner may delete a message")
	}
	do("b", "u2", roleOwner, Command{Type: "chatDel", Col: "genel", ID: id})
	if len(g.Msgs) != 0 {
		t.Fatal("the owner may delete any message")
	}

	do("a", "u1", roleEdit, Command{Type: "chatAdd", Name: "  #Yeni Fikirler "})
	if len(cv.Chat) != 2 || cv.Chat[1].Name != "yeni-fikirler" {
		t.Fatalf("add: %+v", cv.Chat)
	}
	cv.Board.Cards = []*Card{{ID: "x", Kind: "chat", Body: "genel"}, {ID: "y"}}
	do("a", "u1", roleEdit, Command{Type: "chatDrop", Col: "genel"})
	if len(cv.Chat) != 1 || len(cv.Board.Cards) != 1 {
		t.Fatal("a channel goes with its cards")
	}
	do("a", "u1", roleEdit, Command{Type: "chatDrop", Col: cv.Chat[0].ID})
	if len(cv.Chat) != 1 {
		t.Fatal("the last channel stays")
	}
	last := cv.Chat[0]
	for i := 0; i < maxChatMsgs+20; i++ {
		last.Msgs = append(last.Msgs, &ChatMsg{ID: "m", Text: "x"})
	}
	chatLimit.forget("b")
	do("b", "u2", roleEdit, Command{Type: "chatSend", Col: last.ID, Name: strings.Repeat("ş", 3000)})
	if n := len(last.Msgs); n != maxChatMsgs || len([]rune(last.Msgs[n-1].Text)) > 2000 {
		t.Fatalf("caps: %d", n)
	}
	for i := 0; i < 30; i++ {
		do("b", "u2", roleEdit, Command{Type: "chatSend", Col: last.ID, Name: "spam"})
	}
	spam := 0
	for _, x := range last.Msgs {
		if x.Text == "spam" {
			spam++
		}
	}
	if spam > 11 {
		t.Fatalf("flood of %d got through", spam)
	}
	if v := cv.chatView("u1", roleEdit); len(v["channels"].([]map[string]any)[0]["msgs"].([]*ChatMsg)) != chatRecent {
		t.Fatal("connect sends the recent ones only")
	}
}

func TestSectionLayout(t *testing.T) {
	s := &Card{ID: "s", Kind: "section", W: 500, H: 500}
	in, half := &Card{ID: "in", X: 10, Y: 10}, &Card{ID: "half", X: 400, Y: 10}
	b := &BoardState{People: map[string]*Peer{"a": {Name: "Bora"}}, Cards: []*Card{s, in, half}}
	b.apply("a", Command{Type: "move", ID: "s", X: 100, Y: 0})
	if in.X != 110 || half.X != 400 {
		t.Fatalf("a section carries only what is wholly inside: %v %v", in.X, half.X)
	}
	cv := &Canvas{ID: "c", Board: b}
	step := func(m Command) {
		pre := takeSnapshot(b)
		b.apply("a", m)
		cv.record("a", m, pre, takeSnapshot(b))
	}
	step(Command{Type: "move", ID: "in", X: 200, Y: 50})
	step(Command{Type: "batch", Col: "flow", ID: "s", Item: "row", Index: 24, W: 700, H: 300, Moves: []Move{{ID: "in", X: 124, Y: 24}}})
	if s.Layout != "row" || s.Gap != 24 || s.W != 700 || in.X != 124 {
		t.Fatalf("flow: %+v", s)
	}
	cv.undoRedo("a", false)
	if c := b.card("in"); c.X != 110 || b.card("s").Layout != "" {
		t.Fatal("tidying up is one undo step with the move before it")
	}
	if b.apply("a", Command{Type: "batch", Col: "flow", ID: "s", Item: "nope"}) || b.apply("a", Command{Type: "batch", Col: "flow", ID: "in", Item: "row"}) {
		t.Fatal("bad flow commands must be refused")
	}
}

// A voice channel is a room of its own: no messages, no card, its own call.
func TestVoiceChannels(t *testing.T) {
	cv, _, _, _, role := roleSetup(t, "cards", "voice", "chat", "hide")
	publish("o", cv.ID, Command{Type: "chatAdd", Name: "Ses Odası", Item: "voice"})
	room := cv.Chat[len(cv.Chat)-1]
	if room.Kind != "voice" || room.Name != "ses-odası" {
		t.Fatalf("made %+v", room)
	}
	publish("o", cv.ID, Command{Type: "chatSend", Col: room.ID, Name: "x"})
	publish("o", cv.ID, Command{Type: "chatCard", Item: room.ID, Name: "x", W: 300, H: 300})
	publish("o", cv.ID, Command{Type: "chatDrop", Col: "genel"}) // the last one to write in
	if len(room.Msgs) != 0 || cv.channel("genel") == nil {
		t.Fatal("a voice channel took a message or the last text channel went")
	}
	for _, c := range cv.Board.Cards {
		if c.Kind == "chat" {
			t.Fatal("a voice channel became a card")
		}
	}

	people := cv.Board.People
	publish("o", cv.ID, Command{Type: "voiceJoin", Col: room.ID})
	publish("s", cv.ID, Command{Type: "voiceJoin", Col: room.ID})
	if people["o"].Room != room.ID || !people["s"].Voice || cv.Board.Call != nil {
		t.Fatal("in the room, without a bubble on the canvas")
	}
	publish("o", cv.ID, Command{Type: "voiceJoin"}) // over to the canvas
	if people["o"].Room != "" || cv.Board.Call == nil {
		t.Fatal("moved to the call on the canvas")
	}
	publish("o", cv.ID, Command{Type: "voiceJoin", Col: room.ID}) // and back: the bubble pops
	if cv.Board.Call != nil {
		t.Fatal("an empty bubble")
	}
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "channel", ID: room.ID, Lines: []string{role}})
	if people["s"].Voice {
		t.Fatal("still in a room it no longer sees")
	}
	publish("s", cv.ID, Command{Type: "voiceJoin", Col: room.ID})
	publish("s", cv.ID, Command{Type: "voiceJoin", Col: "genel"})
	if people["s"].Voice {
		t.Fatal("got into a hidden room or a text channel")
	}
	publish("o", cv.ID, Command{Type: "chatDrop", Col: room.ID})
	if people["o"].Voice || cv.channel(room.ID) != nil {
		t.Fatal("the room is gone, the call too")
	}
}

// Everyone on the canvas learns who holds which role; only the owner gets the
// account ids that change it, and a guest learns nothing of who is away.
func TestPeopleRoles(t *testing.T) {
	cv, own, ed, stu, _ := roleSetup(t, "chat", "comment")
	mu.Lock()
	defer mu.Unlock()
	cv.reveal()
	for name, c := range map[string]*client{"owner": own, "editor": ed, "student": stu} {
		got := heard(c)
		if !strings.Contains(got, `"role":"r-1"`) || !strings.Contains(got, "Öğrenci") {
			t.Errorf("%s does not see the roles: %s", name, got)
		}
		if strings.Contains(got, `"id":"stu"`) != (name == "owner") {
			t.Errorf("%s and the account ids: %s", name, got)
		}
	}
	if p := cv.Board.People; p["o"].Role != roleOwner || p["e"].Role != roleEdit || p["s"].Role != "r-1" {
		t.Errorf("roles here: %+v %+v %+v", p["o"], p["e"], p["s"])
	}
	guest := string(marshal(cv.chatView("", roleView)))
	if strings.Contains(guest, "Öğrenci") || strings.Contains(guest, "Ece") {
		t.Errorf("a guest is told of people who are away: %s", guest)
	}
}
