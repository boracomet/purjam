package main

import (
	"strings"
	"testing"
)

// The canvas list names each canvas's pages, so that one can be opened from
// another canvas. A page hidden from a role stays out of its list, and a
// canvas behind a password names no pages to anyone but its owner.
func TestCanvasListPages(t *testing.T) {
	cv, own, _, stu, role := roleSetup(t)
	names := func(uid string) string {
		for _, c := range canvasList(uid, "") {
			if c.ID == cv.ID {
				var out []string
				for _, p := range c.Pages {
					out = append(out, p.Name+p.Kind)
				}
				return strings.Join(out, ",")
			}
		}
		return "no canvas"
	}
	if got := names("own"); got != "" {
		t.Fatal("a canvas with a single unnamed page lists", got)
	}
	publish("o", cv.ID, Command{Type: "pageAdd", Name: "GIZLI", Item: pageDesign})
	if got := heard(own); !strings.Contains(got, `"pages":[{"id":"`+cv.Board.Pages[0].ID+`","name":"Sayfa 1"},`) {
		t.Fatalf("a new page did not reach the lists: %.600s", got)
	}
	hidden := cv.Board.Pages[1].ID
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "page", ID: hidden, Lines: []string{role}})
	if a, b := names("own"), names("stu"); a != "Sayfa 1,GIZLIdesign" || b != "Sayfa 1" {
		t.Fatalf("owner sees %q, the role %q", a, b)
	}
	heard(stu)
	publish("o", cv.ID, Command{Type: "pageRename", ID: hidden, Name: "GIZLI2"})
	publish("o", cv.ID, Command{Type: "pageAdd", Name: "Notlar"})
	quiet(t, stu, "page commands")
	cv.Members["stu"] = "r-gone" // a role that was deleted: whatever is hidden from anyone
	if got := names("stu"); got != "Sayfa 1,Notlar" {
		t.Fatal("a deleted role sees", got)
	}
	heard(own)
	publish("o", cv.ID, Command{Type: "page", ID: hidden})
	if got := heard(own); strings.Contains(got, `"canvases"`) {
		t.Fatal("looking at another page sent the lists again")
	}
	cv.PassHash = "x"
	if a, b, c := names("own"), names("stu"), names("mem"); a != "Sayfa 1,GIZLI2design,Notlar" || b != "" || c != "" {
		t.Fatalf("behind a password: owner %q, role %q, editor %q", a, b, c)
	}
}
