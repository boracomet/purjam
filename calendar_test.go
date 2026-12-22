package main

import "testing"

// A time turns a calendar into a week, unless someone chose the view; a moved
// plan stays as long as it was.
func TestCalendarHours(t *testing.T) {
	c := &Card{ID: "c", Kind: "calendar", Cal: []*CalItem{}}
	b := &BoardState{Cards: []*Card{c}}
	run := func(m Command) bool { return b.calendar(c, m, "Bora") }
	if !run(Command{Type: "calAdd", Col: "2026-12-22", Name: "spor"}) || c.View != "" {
		t.Fatal("a plan without a time must leave the month alone", c.View)
	}
	if !run(Command{Type: "calAdd", Col: "2026-12-23", To: "14:30-16:00", Name: "görüşme"}) || c.View != "week" {
		t.Fatal("a time brings the hours", c.View)
	}
	it := c.Cal[1]
	if it.Time != "14:30" || it.End != "16:00" {
		t.Fatal(it)
	}
	for _, bad := range []string{"16:00-14:30", "25:00", "14:30-", "14:30-99:00", "-"} {
		if run(Command{Type: "calAdd", Col: "2026-12-23", To: bad, Name: "x"}) {
			t.Error("took the time", bad)
		}
	}
	for _, x := range []struct{ to, start, end string }{
		{"09:00", "09:00", "10:30"}, {"", "09:00", "10:30"}, {"23:00", "23:00", "23:59"}, {"-", "", ""}, {"08:15", "08:15", ""},
	} {
		if !run(Command{Type: "calMove", Item: it.ID, Col: "2026-12-24", To: x.to}) || it.Time != x.start || it.End != x.end {
			t.Error(x, it.Time, it.End)
		}
	}
	if !run(Command{Type: "calView", Name: "month"}) || !run(Command{Type: "calAdd", Col: "2026-12-23", To: "10:00", Name: "y"}) || c.View != "month" {
		t.Error("a chosen month must stay", c.View)
	}
	if run(Command{Type: "calView", Name: "year"}) || run(Command{Type: "calHours", To: "20-8"}) || run(Command{Type: "calHours", To: "8-25"}) || !run(Command{Type: "calHours", To: "0-24"}) || c.Hours != "0-24" {
		t.Error("view and hours are checked", c.Hours)
	}
}
