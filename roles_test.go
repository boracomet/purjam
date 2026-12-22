package main

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"
)

// roleSetup is a canvas with an owner, an editor and someone holding a role of
// the owner's own, all with a tab open.
func roleSetup(t *testing.T, can ...string) (cv *Canvas, own, ed, stu *client, role string) {
	t.Helper()
	cv = hubSetup(t)
	cardMu.Lock()
	userCards["stu"] = User{ID: "stu", Name: "Ece"}
	cardMu.Unlock()
	cv.Roles = []*Role{{ID: "r-1", Name: "Öğrenci", Can: can}}
	cv.Members["stu"] = "r-1"
	own, ed, stu = newClient(cv.ID, "own", roleOwner), newClient(cv.ID, "mem", roleEdit), newClient(cv.ID, "stu", "r-1")
	own.patches, ed.patches, stu.patches = true, true, true
	hub.clients = map[string]*client{"o": own, "e": ed, "s": stu}
	for id, n := range map[string]string{"o": "Bora", "e": "Ada", "s": "Ece"} {
		cv.Board.People[id] = &Peer{Name: n}
	}
	return cv, own, ed, stu, "r-1"
}

// heard is everything a tab was sent since the last call.
func heard(c *client) string {
	var out strings.Builder
	for {
		select {
		case m := <-c.send:
			out.Write(m)
		case m := <-c.board:
			out.Write(m)
		default:
			return out.String()
		}
	}
}

func TestOwnRolePermissions(t *testing.T) {
	cv, _, _, stu, _ := roleSetup(t, "cards", "comment")
	publish("s", cv.ID, Command{Type: "create", X: 10, Y: 10})
	if len(cv.Board.Cards) != 1 {
		t.Fatal("a role with cards may add one")
	}
	id := cv.Board.Cards[0].ID
	heard(stu)
	for _, m := range []Command{{Type: "delete", ID: id}, {Type: "batch", Col: "delete", IDs: []string{id}}, {Type: "chatSend", Col: "genel", Name: "x"},
		{Type: "pageAdd"}, {Type: "voiceJoin"}, {Type: "hideFrom", IDs: []string{id}, Lines: []string{roleEdit}}, {Type: "roleSave", ID: "r-1", Name: "Ben", Lines: perms}} {
		publish("s", cv.ID, m)
		if m.Type != "roleSave" && !strings.Contains(heard(stu), `"denied":"`+m.Type+`"`) {
			t.Errorf("%s %s: not refused", m.Type, m.Col)
		}
	}
	if len(cv.Board.Cards) != 1 || len(cv.Board.Pages) != 0 || len(cv.role("r-1").Can) != 2 || cv.Board.Cards[0].NoSee != nil {
		t.Fatal("a refused command changed something")
	}
	if allowed(cv, "", "stu", "files") || allowed(cv, "", "stu", "share") || !allowed(cv, "", "stu", "cards") || !allowed(cv, "", "mem", "files") || allowed(cv, "", "mem", "hide") {
		t.Fatal("the rights outside the socket differ")
	}
}

func TestRoleSaveAndDelete(t *testing.T) {
	cv, own, _, stu, role := roleSetup(t)
	publish("o", cv.ID, Command{Type: "roleSave", Name: "Müşteri", Lines: []string{"comment", "yok", "comment"}})
	if len(cv.Roles) != 2 || !slices.Equal(cv.Roles[1].Can, []string{"comment"}) || !strings.Contains(heard(own), `"roleMade":"`+cv.Roles[1].ID) {
		t.Fatalf("roles: %+v", cv.Roles[1])
	}
	publish("o", cv.ID, Command{Type: "roleSave", ID: role, Name: "Sınıf", Lines: []string{"tick", "chat"}})
	if got := heard(stu); !strings.Contains(got, `"roleName":"Sınıf"`) || !strings.Contains(got, `"can":["tick","chat"]`) {
		t.Fatal("whoever holds a role hears of its change:", got)
	}
	heard(own)
	publish("o", cv.ID, Command{Type: "roleDel", ID: role})
	if cv.role(role) == nil || !strings.Contains(heard(own), "roleUsed") {
		t.Fatal("a role someone holds must stay")
	}
	publish("o", cv.ID, Command{Type: "memberRole", ID: "stu", Item: roleView})
	cv.Board.Cards = []*Card{{ID: "c1", NoSee: []string{role, roleView}}}
	publish("o", cv.ID, Command{Type: "roleDel", ID: role})
	if cv.role(role) != nil || !slices.Equal(cv.Board.Cards[0].NoSee, []string{roleView}) {
		t.Fatal("role not deleted cleanly")
	}
}

func TestHiddenCardNeverLeaves(t *testing.T) {
	cv, own, ed, stu, role := roleSetup(t, "cards", "delete", "pages", "history", "share", "chat")
	b := cv.Board
	b.Cards = []*Card{
		{ID: "sec", Kind: "section", Title: "GIZLIBOLUM", X: 0, Y: 0, W: 500, H: 500},
		{ID: "in", Title: "GIZLIKART", Body: "GIZLIMETIN", X: 100, Y: 100},
		{ID: "out", Title: "acik", X: 900, Y: 100},
		{ID: "far", Title: "acik2", X: 1200, Y: 100},
	}
	b.Links = []*Link{{ID: "l1", From: "in", To: "out"}, {ID: "l2", From: "out", To: "far"}}
	b.Route = []string{"in", "out"}
	b.Events = []Activity{{1, "Bora", "GIZLIKART", "ekledi"}}
	b.Vote = &Vote{Open: true, Marks: []VoteMark{{Card: "in", Who: "Ada"}}}
	b.People["o"].Focus = "GIZLIKART"

	publish("o", cv.ID, Command{Type: "hideFrom", IDs: []string{"sec"}, Lines: []string{role, "yok"}})
	secret := func(when string) {
		t.Helper()
		if got := heard(stu); strings.Contains(got, "GIZLI") || strings.Contains(got, `"in"`) || strings.Contains(got, `"sec"`) {
			t.Fatalf("%s: a hidden card reached the role: %s", when, got)
		}
	}
	if got := heard(stu); !strings.Contains(got, `"out"`) || strings.Contains(got, "GIZLI") || strings.Contains(got, `"in"`) || strings.Contains(got, "l1") || !strings.Contains(got, "l2") {
		t.Fatal("the role's board:", got)
	}
	if got := heard(ed); !strings.Contains(got, "GIZLIMETIN") {
		t.Fatal("others keep seeing it")
	}
	x := 5.0
	for _, m := range []Command{{Type: "move", ID: "in", X: 120, Y: 120}, {Type: "write", ID: "in"}, {Type: "comment", ID: "in", Name: "x"},
		{Type: "breakdown", ID: "in", Lines: []string{"a"}}, {Type: "pointer", X: x, Y: x}, {Type: "focusShare", Name: "GIZLIKART"}} {
		publish("o", cv.ID, m)
		secret(m.Type)
	}
	heard(own)
	publish("o", cv.ID, Command{Type: "undo"})
	secret("undo")

	// it can not be reached by guessing its id either
	at := *b.card("in")
	for _, m := range []Command{{Type: "delete", ID: "in"}, {Type: "move", ID: "in", X: 900, Y: 900}, {Type: "link", ID: "out", To: "in"},
		{Type: "batch", Col: "delete", IDs: []string{"out", "in"}}, {Type: "batch", Col: "move", Moves: []Move{{ID: "in", X: 900}}}} {
		publish("s", cv.ID, m)
	}
	if now := b.card("in"); now == nil || now.X != at.X || b.card("out") == nil {
		t.Fatal("a role changed a card hidden from it")
	}

	// moved out of the section it can be seen, moved in again it is gone
	heard(stu)
	publish("o", cv.ID, Command{Type: "move", ID: "in", X: 700, Y: 100})
	if !strings.Contains(heard(stu), "GIZLIKART") {
		t.Fatal("outside the hidden section the card shows")
	}
	publish("o", cv.ID, Command{Type: "move", ID: "in", X: 100, Y: 100})
	secret("moved back")

	// a card an editor moved before it was hidden stays hidden after undo
	publish("e", cv.ID, Command{Type: "move", ID: "far", X: 1300, Y: 100})
	publish("o", cv.ID, Command{Type: "hideFrom", IDs: []string{"far"}, Lines: []string{role}})
	publish("e", cv.ID, Command{Type: "undo"})
	if c := b.card("far"); c.X != 1200 || !slices.Equal(c.NoSee, []string{role}) {
		t.Fatalf("undo: %+v", c)
	}
	// a copy is hidden like the original
	publish("e", cv.ID, Command{Type: "paste", Cards: []*Card{{ID: "far", Title: "kopya", X: 2000, NoSee: []string{role, "yok"}}}})
	if last := b.Cards[len(b.Cards)-1]; last.Title != "kopya" || !slices.Equal(last.NoSee, []string{role}) {
		t.Fatalf("copy: %+v", last)
	}
	// an old version does not show it again, and the role may not bring one back
	old := &BoardState{Cards: []*Card{{ID: "far"}, {ID: "sec", Kind: "section"}}}
	cv.keepHidden(old)
	if len(old.Cards[0].NoSee) != 1 || len(old.Cards[1].NoSee) != 1 {
		t.Fatal("restoring forgets what is hidden")
	}
	if cv.veilFor(anyRole).hides("in") != true || cv.veilFor(roleEdit) != nil || cv.veilFor(roleOwner) != nil {
		t.Fatal("veils")
	}
}

func TestHiddenPageAndChannel(t *testing.T) {
	cv, own, _, stu, role := roleSetup(t, "cards", "chat", "hide")
	publish("o", cv.ID, Command{Type: "create", X: 1, Y: 1})
	publish("o", cv.ID, Command{Type: "pageAdd", Name: "Acik"})
	first := cv.Board.Pages[0].ID
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "page", ID: first, Lines: []string{role}})
	heard(stu)
	publish("s", cv.ID, Command{Type: "create", X: 5, Y: 5})
	mine := cv.Board.Cards[len(cv.Board.Cards)-1]
	if mine.Page != cv.Board.Pages[1].ID {
		t.Fatal("a new card must land on a page its maker sees")
	}
	var msg struct{ Board *BoardState }
	if json.Unmarshal(<-stu.board, &msg) != nil || len(msg.Board.Pages) != 1 || len(msg.Board.Cards) != 1 || msg.Board.Cards[0].ID != mine.ID {
		t.Fatalf("hidden page: %+v", msg.Board)
	}

	publish("o", cv.ID, Command{Type: "chatAdd", Name: "yonetim"})
	ch := cv.Chat[len(cv.Chat)-1]
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "channel", ID: ch.ID, Lines: []string{role}})
	heard(stu)
	publish("o", cv.ID, Command{Type: "chatSend", Col: ch.ID, Name: "GIZLIMESAJ"})
	publish("o", cv.ID, Command{Type: "chatCard", Item: ch.ID, Name: "GIZLIKANAL"})
	publish("s", cv.ID, Command{Type: "chatMore", Col: ch.ID})
	publish("s", cv.ID, Command{Type: "chatSend", Col: ch.ID, Name: "merhaba"})
	if got := heard(stu); strings.Contains(got, "GIZLI") {
		t.Fatal("a hidden channel reached the role:", got)
	}
	if len(ch.Msgs) != 1 || !strings.Contains(heard(own), "GIZLIMESAJ") {
		t.Fatal("channel messages")
	}
	// nobody hides something from themselves
	publish("s", cv.ID, Command{Type: "hideFrom", IDs: []string{mine.ID}, Lines: []string{role, roleEdit}})
	if !slices.Equal(mine.NoSee, []string{roleEdit}) {
		t.Fatal("hide:", mine.NoSee)
	}
}
