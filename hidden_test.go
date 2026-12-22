package main

import (
	"encoding/json"
	"math"
	"slices"
	"strings"
	"testing"
)

// Ways around the hiding of roles.go that were open once. "s" holds the
// restricted role, "e" is an editor, "o" the owner.

func hiddenSection(t *testing.T, can ...string) (cv *Canvas, stu *client, role string) {
	cv, _, _, stu, role = roleSetup(t, can...)
	cv.Board.Cards = []*Card{{ID: "sec", Kind: "section", Title: "GIZLIBOLUM", W: 1000, H: 1000, NoSee: []string{role}},
		{ID: "in", Title: "GIZLIKART", Body: "GIZLIMETIN", X: 800, Y: 100}}
	return cv, stu, role
}

func quiet(t *testing.T, c *client, when string) {
	t.Helper()
	if got := heard(c); strings.Contains(got, "GIZLI") {
		t.Fatalf("%s: something hidden reached the role: %.500s", when, got)
	}
}

func TestSectionTakesNoHiddenCards(t *testing.T) {
	cv, stu, _ := hiddenSection(t, "cards")
	publish("s", cv.ID, Command{Type: "section", X: -10, Y: -10, W: 2000, H: 1000})
	mine := cv.Board.Cards[slices.IndexFunc(cv.Board.Cards, func(c *Card) bool { return c.Author == "Ece" })].ID
	publish("s", cv.ID, Command{Type: "move", ID: mine, X: 5000})
	quiet(t, stu, "section dragged off")
	if cv.Board.card("in").X != 800 {
		t.Fatal("a hidden card was moved")
	}
}

func TestStepsAndLeftoversStayHidden(t *testing.T) {
	cv, stu, _ := hiddenSection(t)
	publish("o", cv.ID, Command{Type: "breakdown", ID: "in", Lines: []string{"GIZLIADIM"}})
	quiet(t, stu, "breakdown beside the section")
	publish("o", cv.ID, Command{Type: "batch", Col: "delete", IDs: []string{"sec"}})
	quiet(t, stu, "section deleted")
	publish("o", cv.ID, Command{Type: "batch", Col: "delete", IDs: []string{"in", cv.Board.Cards[len(cv.Board.Cards)-1].ID}})
	quiet(t, stu, "the last hidden card deleted") // its title stays in the activity list
	if cv.veilFor("r-1") != nil {
		raw, _ := json.Marshal(cv.Board.Cards)
		t.Fatal("something is still hidden: " + string(raw))
	}
	publish("o", cv.ID, Command{Type: "section"})
	cv.Board.Events[0].Time = nowMs() + 5
	publish("o", cv.ID, Command{Type: "section"})
	if got := heard(stu); !strings.Contains(got, "bölüm ekledi") || strings.Contains(got, "GIZLI") {
		t.Fatal("later activity shows, earlier does not:", got)
	}
}

func TestFirstPageWithoutID(t *testing.T) {
	cv, _, _, stu, role := roleSetup(t, "hide", "pages")
	publish("o", cv.ID, Command{Type: "create"})
	cv.Board.Cards[0].Title = "GIZLIKART"
	publish("o", cv.ID, Command{Type: "pageAdd"})
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "page", ID: cv.Board.Pages[0].ID, Lines: []string{role}})
	heard(stu)
	for _, m := range []Command{{Type: "pageRename", Name: "x"}, {Type: "hideFrom", Item: "page"}, {Type: "pageDup"}, {Type: "pageDel"}} {
		publish("s", cv.ID, m)
		quiet(t, stu, m.Type)
	}
	if len(cv.Board.Pages) != 2 || cv.Board.Pages[0].Name != "Sayfa 1" || len(cv.Board.Pages[0].NoSee) != 1 {
		t.Fatalf("the hidden first page was changed: %+v", cv.Board.Pages[0])
	}
	// what is put on a hidden page belongs to it
	old := components
	defer func() { components = old }()
	components = []*Component{{ID: "k", Owner: "own", Title: "GIZLIBILESEN"}}
	publish("o", cv.ID, Command{Type: "page", ID: cv.Board.Pages[0].ID})
	publish("o", cv.ID, Command{Type: "instance", Comp: "k"})
	quiet(t, stu, "component on a hidden page")
}

func TestUndoBringsBackHidden(t *testing.T) {
	cv, _, _, stu, role := roleSetup(t)
	publish("e", cv.ID, Command{Type: "paste", Cards: []*Card{{ID: "q", Title: "GIZLIKART"}}})
	id := cv.Board.Cards[0].ID
	publish("o", cv.ID, Command{Type: "hideFrom", IDs: []string{id}, Lines: []string{role}})
	heard(stu)
	publish("e", cv.ID, Command{Type: "undo"})
	publish("e", cv.ID, Command{Type: "redo"})
	quiet(t, stu, "redo")
	if c := cv.Board.card(id); c == nil || !slices.Equal(c.NoSee, []string{role}) {
		t.Fatalf("redo: %+v", c)
	}

	// deleted on a hidden page that is gone by the time it comes back
	cv.Board.Pages = []*Page{{ID: "p1", NoSee: []string{role}}, {ID: "p2"}}
	cv.Board.Cards = []*Card{{ID: "x", Page: "p1", Title: "GIZLI"}}
	publish("e", cv.ID, Command{Type: "batch", Col: "delete", IDs: []string{"x"}})
	publish("o", cv.ID, Command{Type: "pageDel", ID: "p1"})
	publish("e", cv.ID, Command{Type: "undo"})
	quiet(t, stu, "undo after the page went")
	if c := cv.Board.card("x"); c == nil || c.Page != "p2" {
		t.Fatalf("undo: %+v", c)
	}
}

func TestOldVersionStaysHidden(t *testing.T) {
	cv, _, _, _, role := roleSetup(t)
	cv.Board.Cards = []*Card{{ID: "x", Page: "p1"}, {ID: "gone", Page: "p2", NoSee: []string{role}}}
	cv.Board.Pages = []*Page{{ID: "p1", NoSee: []string{role}}, {ID: "p2"}}
	publish("o", cv.ID, Command{Type: "batch", Col: "delete", IDs: []string{"gone"}})
	cv.bringBack(&BoardState{Cards: []*Card{{ID: "x"}, {ID: "gone"}, {ID: "free"}}}) // from before there were pages
	if v := cv.veilFor(role); !v.hides("x") || !v.hides("gone") || v.hides("free") {
		t.Fatal("an older version shows what is hidden")
	}
}

func TestRolesDoNotWiden(t *testing.T) {
	cv, _, _, _, role := roleSetup(t, "share", "voice", "cards")
	cv.Board.Cards = []*Card{{ID: "x", Title: "GIZLI", NoSee: []string{role}}, {ID: "a"}, {ID: "b"}}
	inviteGrant(&Invite{Canvas: cv.ID, ByID: "stu", Role: roleView}, "alt")
	if _, ok := cv.Members["alt"]; ok {
		t.Fatal("invited someone who would see more than the inviter")
	}
	cv.LinkRole = roleEdit
	publish("s", cv.ID, Command{Type: "canvasLeave"})
	if roleOf(cv, "stu") != role {
		t.Fatal("leaving gave another role")
	}
	remember(cv, "stu")
	if cv.Members["stu"] != role {
		t.Fatal("coming back gave another role")
	}
	cv.Members["old"] = "r-gone"
	if r := roleOf(cv, "old"); len(cv.permsOf(r)) != 0 || !cv.veilFor(r).hides("x") {
		t.Fatal("a role that is gone still gives something")
	}

	// links and route: what the role does not see is not its to change
	publish("s", cv.ID, Command{Type: "link", ID: "a", To: "b"})
	publish("o", cv.ID, Command{Type: "link", ID: "a", To: "x"})
	publish("o", cv.ID, Command{Type: "route", Route: []string{"x", "a"}})
	publish("s", cv.ID, Command{Type: "undo"})
	publish("s", cv.ID, Command{Type: "route", Route: []string{"a"}})
	if len(cv.Board.Links) != 1 || cv.Board.Links[0].To != "x" || !slices.Contains(cv.Board.Route, "x") {
		t.Fatalf("links %d route %v", len(cv.Board.Links), cv.Board.Route)
	}

	// no more talking once the role may not
	publish("s", cv.ID, Command{Type: "voiceJoin"})
	publish("o", cv.ID, Command{Type: "voiceJoin"})
	publish("o", cv.ID, Command{Type: "roleSave", ID: role, Name: "x", Lines: []string{"cards"}})
	if cv.Board.People["s"].Voice || !cv.Board.People["o"].Voice {
		t.Fatal("still in the call")
	}

	// cards only: no ticking, no pins, no files, nothing hidden from others
	publish("s", cv.ID, Command{Type: "batch", Col: "finish", IDs: []string{"a"}})
	publish("s", cv.ID, Command{Type: "paste", Cards: []*Card{{ID: "p", Kind: "pin", Comments: []*Comment{{Text: "x"}}}, {ID: "n", Title: "yeni", NoSee: []string{roleEdit}}}})
	if cv.Board.card("a").Finished || len(cv.Board.Cards) != 4 || len(cv.Board.Cards[3].NoSee) != 0 {
		t.Fatal("paste or batch does more than the role may")
	}
}

func TestLongFocusAndHugeNumbers(t *testing.T) {
	cv, _, _, stu, role := roleSetup(t, "cards")
	cv.Board.Cards = []*Card{{ID: "x", Title: "GIZLI" + strings.Repeat("a", 100), NoSee: []string{role}}, {ID: "k", X: 1}}
	publish("o", cv.ID, Command{Type: "focusShare", Name: cv.Board.Cards[0].Title})
	quiet(t, stu, "focus")
	publish("s", cv.ID, Command{Type: "section"})
	id := cv.Board.Cards[slices.IndexFunc(cv.Board.Cards, func(c *Card) bool { return c.Kind == "section" })].ID
	for _, x := range []float64{-math.MaxFloat64, math.MaxFloat64, -math.MaxFloat64} {
		publish("s", cv.ID, Command{Type: "move", ID: id, X: x, IDs: []string{"k"}})
	}
	if _, err := json.Marshal(cv.Board); err != nil {
		t.Fatal("the board can not be saved:", err)
	}
}
