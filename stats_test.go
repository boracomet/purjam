package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func statSetup(t *testing.T) {
	t.Helper()
	statMu.Lock()
	old, last := statDays, statLast
	statDays, statLast = map[string]*statDay{}, map[string]int64{}
	statMu.Unlock()
	t.Cleanup(func() {
		statMu.Lock()
		statDays, statLast = old, last
		statMu.Unlock()
	})
}

func TestStatMinutesCountOncePerPerson(t *testing.T) {
	statSetup(t)
	at := time.Date(2026, 12, 22, 10, 0, 5, 0, time.UTC)
	statActive("own", "", "TR", at) // two tabs in the same minute
	statActive("own", "", "TR", at.Add(20*time.Second))
	statActive("own", "", "TR", at.Add(70*time.Second))
	statActive("g:1", "aaa", "DE", at)
	statActive("", "bbb", "DE", at)
	statActive("", "bbb", "DE", at.Add(time.Minute))
	d := statDays["2026-12-22"]
	if d.Did["own"]["min"] != 2 || d.Did[statGuest]["min"] != 3 || len(d.Guests) != 2 {
		t.Fatalf("minutes %v, guests %v", d.Did, d.Guests)
	}
	// the next day only the number per country is left of the guests
	statActive("own", "", "TR", at.AddDate(0, 0, 1))
	if d.Guests != nil || d.From["DE"] != 2 || !d.dirty {
		t.Fatalf("the day was not closed: %+v", d)
	}
}

func TestStatCountsWhatIsMade(t *testing.T) {
	statSetup(t)
	cv, own, ed, stu, _ := roleSetup(t)
	_, _, _ = own, ed, stu
	publish("o", cv.ID, Command{Type: "create"})
	publish("o", cv.ID, Command{Type: "create", Tasks: true})
	publish("s", cv.ID, Command{Type: "create"}) // this role may not
	d := statDays[dayOf(time.Now())]
	if d == nil || d.Did["own"]["note"] != 1 || d.Did["own"]["task"] != 1 || d.Did["stu"] != nil {
		t.Fatalf("counted %+v", d)
	}
}

func TestStatForgetKeepsTotals(t *testing.T) {
	statSetup(t)
	statCount("mem", "chat", 3)
	statCount("mem", "bytes", 100)
	if got := statOf("mem"); got[dayOf(time.Now())]["chat"] != 3 {
		t.Fatalf("own numbers %v", got)
	}
	statForget("mem")
	d := statDays[dayOf(time.Now())]
	if d.Did["mem"] != nil || d.Did[statGone]["chat"] != 3 || len(statOf("mem")) != 0 {
		t.Fatalf("after deleting %v", d.Did)
	}
	if n := (tally{"min": 5, "bytes": 9, "chat": 2, "voice": 4}).acts(); n != 2 {
		t.Fatalf("acts %d", n)
	}
}

func TestCountryOnlyFromCloudflare(t *testing.T) {
	ask := func(remote, cc string) string {
		c, _ := gin.CreateTestContext(httptest.NewRecorder())
		c.Request = httptest.NewRequest("GET", "/", nil)
		c.Request.RemoteAddr = remote
		c.Request.Header.Set("CF-IPCountry", cc)
		return country(c)
	}
	for _, x := range [][3]string{
		{"104.16.0.1:443", "TR", "TR"}, {"104.16.0.1:443", "de", "DE"},
		{"104.16.0.1:443", "XX", ""}, {"104.16.0.1:443", "T1", ""}, {"104.16.0.1:443", "", ""},
		{"203.0.113.9:443", "TR", ""}, // anyone can send the header
	} {
		if got := ask(x[0], x[1]); got != x[2] {
			t.Errorf("%s from %s: %q, want %q", x[1], x[0], got, x[2])
		}
	}
}

func TestGuestCodeChangesDaily(t *testing.T) {
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request, _ = http.NewRequest("GET", "/", nil)
	c.Request.RemoteAddr = "203.0.113.9:1"
	at := time.Now()
	a, b := guestCode(c, "", at), guestCode(c, "", at.AddDate(0, 0, 1))
	if a == b || a != guestCode(c, "", at) || len(a) != 12 || a == guestCode(c, "g:1", at) {
		t.Fatalf("codes %q %q", a, b)
	}
}
