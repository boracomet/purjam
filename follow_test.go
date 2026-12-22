package main

import (
	"strings"
	"testing"
)

func TestFollow(t *testing.T) {
	cv, own, ed, stu, _ := roleSetup(t, "comment")
	view := Command{Type: "view", X: 1, Y: 2, W: 300, H: 200}
	publish("s", cv.ID, Command{Type: "follow", To: "o"}) // needs no permission
	if got := heard(own); !strings.Contains(got, `"follow":"o"`) {
		t.Fatalf("the watched person is not told: %s", got)
	}
	heard(ed)
	heard(stu)
	publish("o", cv.ID, view)
	if !strings.Contains(heard(stu), `"view":"o"`) {
		t.Fatal("who watches gets the view")
	}
	if heard(ed) != "" || heard(own) != "" {
		t.Fatal("nobody else does")
	}
	publish("s", cv.ID, Command{Type: "follow"})
	heard(stu)
	publish("o", cv.ID, view)
	if heard(stu) != "" {
		t.Fatal("still sent after they stopped")
	}
}

// Never in a circle, however long.
func TestFollowNoCircle(t *testing.T) {
	cv, _, _, _, _ := roleSetup(t, "comment")
	p := cv.Board.People
	publish("o", cv.ID, Command{Type: "follow", To: "e"})
	publish("e", cv.ID, Command{Type: "follow", To: "s"})
	publish("s", cv.ID, Command{Type: "follow", To: "o"})
	if p["s"].Follow != "o" || p["o"].Follow != "e" || p["e"].Follow != "" {
		t.Fatalf("%q %q %q", p["o"].Follow, p["e"].Follow, p["s"].Follow)
	}
	for _, to := range []string{"s", "nobody"} { // not yourself, not someone who is not here
		publish("s", cv.ID, Command{Type: "follow", To: to})
		if p["s"].Follow != "" {
			t.Fatalf("follows %q", p["s"].Follow)
		}
	}
}
