package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Usage numbers for the admin panel: how long people are active, what they
// use and from which countries. Only counts are kept, one small document a
// day ("stats:2026-12-22"), never what anyone wrote or looked at and no
// address. The country is the two letters Cloudflare adds to a request.
//
// Guests have no account, so they are counted together. To count each once a
// day, today's document knows them by a code made with the server's secret
// and the date; when the day is over only the number per country stays.

type tally map[string]int64 // "min" (active minutes), "voice" (minutes), "note", "chat", "ai", "file", "bytes", …

type statDay struct {
	Did    map[string]tally  `json:"did,omitempty"`    // account, statGuest or statGone → what they did
	Guests map[string]string `json:"guests,omitempty"` // today only: code → country
	From   map[string]int    `json:"from,omitempty"`   // country ("" unknown) → guests, once the day is over
	dirty  bool
}

const (
	statGuest  = "guest" // everyone without an account
	statGone   = "gone"  // accounts deleted since
	statKeep   = 400     // days
	statPrefix = "stats:"
	maxGuests  = 50000 // told apart in a day
)

var (
	statMu   sync.Mutex // a leaf: nothing else is locked while it is held
	statDays = map[string]*statDay{}
	statLast = map[string]int64{} // person → the last minute counted, so two tabs count once
)

func dayOf(t time.Time) string { return t.UTC().Format("2006-01-02") }

func loadStats() {
	raw, err := dbPrefix(statPrefix)
	if err != nil { // counting on from nothing would save over today's numbers
		log.Fatalf("istatistikler okunamadı: %v", err)
	}
	statMu.Lock()
	defer statMu.Unlock()
	for k, v := range raw {
		d := &statDay{}
		if json.Unmarshal(v, d) == nil {
			statDays[strings.TrimPrefix(k, statPrefix)] = d
		}
	}
	closeDays(dayOf(time.Now()))
}

// closeDays forgets who the guests of past days were and drops days that are
// too old. Called with statMu held.
func closeDays(today string) {
	for k, d := range statDays {
		if k == today || d.Guests == nil {
			continue
		}
		if d.From == nil {
			d.From = map[string]int{}
		}
		for _, from := range d.Guests {
			d.From[from]++
		}
		d.Guests, d.dirty = nil, true
	}
}

// statToday is the document of the day. Called with statMu held.
func statToday(at time.Time) *statDay {
	k := dayOf(at)
	d := statDays[k]
	if d == nil {
		d = &statDay{}
		statDays[k] = d
		statLast = map[string]int64{}
		closeDays(k)
	}
	if d.Did == nil {
		d.Did = map[string]tally{}
	}
	return d
}

func (d *statDay) add(who, what string, n int64) {
	if d.Did[who] == nil {
		d.Did[who] = tally{}
	}
	d.Did[who][what] += n
	d.dirty = true
}

// statCount adds to what an account (or the guests together) did today.
func statCount(uid, what string, n int64) {
	if what == "" || n <= 0 {
		return
	}
	if isGuest(uid) {
		uid = statGuest
	}
	statMu.Lock()
	defer statMu.Unlock()
	statToday(time.Now()).add(uid, what, n)
}

// statActive counts a minute in which someone did something on a canvas.
// code tells guests apart, from is their country.
func statActive(uid, code, from string, at time.Time) {
	who, key := uid, uid
	if isGuest(uid) {
		who, key = statGuest, "g|"+code
	}
	min := at.Unix() / 60
	statMu.Lock()
	defer statMu.Unlock()
	d := statToday(at)
	if statLast[key] == min {
		return
	}
	if who == statGuest {
		if d.Guests == nil {
			d.Guests = map[string]string{}
		}
		if _, known := d.Guests[code]; !known && len(d.Guests) >= maxGuests {
			return
		}
		d.Guests[code] = from
	}
	statLast[key] = min
	d.add(who, "min", 1)
}

// guestCode stands for a guest for one day: it cannot be turned back into a
// cookie or an address, and tomorrow's is another.
func guestCode(c *gin.Context, uid string, at time.Time) string {
	if uid == "" {
		uid = clientIP(c)
	}
	h := hmac.New(sha256.New, secret)
	h.Write([]byte("guest-day:" + dayOf(at) + ":" + uid))
	return hex.EncodeToString(h.Sum(nil))[:12]
}

// country is where a request comes from, "" when unknown. The header is
// believed only from Cloudflare, like the address (clientIP).
func country(c *gin.Context) string {
	if ip := lastHop(c); ip == nil || !fromCloudflare(ip) {
		return ""
	}
	cc := strings.ToUpper(strings.TrimSpace(c.GetHeader("CF-IPCountry")))
	if len(cc) != 2 || cc == "XX" || cc[0] < 'A' || cc[0] > 'Z' || cc[1] < 'A' || cc[1] > 'Z' { // XX unknown, T1 Tor
		return ""
	}
	return cc
}

// feature names what a board command made, for the panel's list of what is used.
func feature(m Command) string {
	switch m.Type {
	case "create":
		if m.Tasks {
			return "task"
		}
		return "note"
	case "dump", "paste":
		return "note"
	case "tick", "finish":
		return "done"
	case "kanban", "table":
		return "table"
	case "mermaid", "code":
		return "code"
	case "image", "video", "pdf", "file", "embed", "linkCard":
		return "media"
	case "kbAdd":
		return "task"
	case "calAdd":
		return "calendar"
	case "comment", "pin":
		return "comment"
	case "shape", "draw", "section", "doc":
		return m.Type
	}
	return ""
}

// statForget takes an account's name off its numbers when it is deleted; the
// totals stay.
func statForget(uid string) {
	statMu.Lock()
	defer statMu.Unlock()
	for _, d := range statDays {
		for what, n := range d.Did[uid] {
			d.add(statGone, what, n)
		}
		delete(d.Did, uid)
	}
	delete(statLast, uid)
}

// statOf is everything counted for one account, for its own data export.
func statOf(uid string) map[string]tally {
	statMu.Lock()
	defer statMu.Unlock()
	out := map[string]tally{}
	for k, d := range statDays {
		if t := d.Did[uid]; t != nil {
			cp := tally{}
			for what, n := range t {
				cp[what] = n
			}
			out[k] = cp
		}
	}
	return out
}

// saveStats writes the days that changed and drops those past keeping.
func saveStats() {
	oldest := dayOf(time.Now().AddDate(0, 0, -statKeep))
	statMu.Lock()
	out, old := map[string][]byte{}, []string{}
	for k, d := range statDays {
		if k < oldest {
			old = append(old, k)
			delete(statDays, k)
		} else if d.dirty {
			out[k], _ = json.Marshal(d)
			d.dirty = false
		}
	}
	statMu.Unlock()
	for k, raw := range out {
		if dbPut(statPrefix+k, raw) != nil {
			statMu.Lock()
			if d := statDays[k]; d != nil {
				d.dirty = true
			}
			statMu.Unlock()
		}
	}
	for _, k := range old {
		dbDrop(statPrefix + k)
	}
}

// statLoop counts minutes in voice channels and saves, once a minute.
func statLoop() {
	for range time.Tick(time.Minute) {
		for _, uid := range talking() {
			statCount(uid, "voice", 1)
		}
		saveStats()
	}
}

// talking lists who is in a voice channel now: each account once, each guest.
func talking() []string {
	mu.Lock()
	defer mu.Unlock()
	hub.Lock()
	defer hub.Unlock()
	seen, out := map[string]bool{}, []string{}
	for id, c := range hub.clients {
		if c.dead || isAgent(id) || (!isGuest(c.uid) && seen[c.uid]) {
			continue
		}
		if cv := findCanvas(c.canvas); cv != nil && cv.Board.People[id] != nil && cv.Board.People[id].Voice {
			seen[c.uid] = true
			out = append(out, c.uid)
		}
	}
	return out
}

/* ---------- storage ---------- */

type ownerRoom struct {
	Size     int64 `json:"size"`
	Files    int   `json:"files"`
	Canvases int   `json:"canvases"`
	Cards    int   `json:"cards"`
}

type roomView struct {
	owners map[string]*ownerRoom // each file once per owner
	boards map[string]int64      // canvas → bytes
	kinds  map[string]int64      // image, play (sound and video), doc, support → bytes, every stored file
}

var (
	roomMu sync.Mutex
	roomAt time.Time
	room   roomView
)

func fileKind(key string) string {
	ext := fileExt(key)
	switch {
	case strings.HasPrefix(key, "uploads/"), ext == ".svg", ext == ".heic", ext == ".avif", ext == ".bmp":
		return "image"
	case audioExt[ext] != "", videoExt[ext] != "":
		return "play"
	}
	return "doc"
}

// roomNow counts who holds how much, at most once a minute.
func roomNow() roomView {
	roomMu.Lock()
	defer roomMu.Unlock()
	if time.Since(roomAt) < usageKeep {
		return room
	}
	v := roomView{map[string]*ownerRoom{}, map[string]int64{}, map[string]int64{}}
	sizes := blobSizes() // outside mu: a bucket listing is a network call
	for k, n := range sizes {
		v.kinds[fileKind(k)] += n
	}
	for _, x := range blobs.List("support") {
		v.kinds["support"] += x.Size
	}
	mu.Lock()
	seen := map[string]bool{}
	for _, cv := range canvases {
		o := v.owners[cv.Owner]
		if o == nil {
			o = &ownerRoom{}
			v.owners[cv.Owner] = o
		}
		o.Canvases++
		o.Cards += len(cv.Board.Cards)
		for k := range canvasFiles(cv) {
			n, ok := sizes[k]
			if !ok {
				continue
			}
			v.boards[cv.ID] += n
			if !seen[cv.Owner+"|"+k] {
				seen[cv.Owner+"|"+k] = true
				o.Size += n
				o.Files++
			}
		}
	}
	mu.Unlock()
	room, roomAt = v, time.Now()
	return v
}

/* ---------- the panel ---------- */

func statRange(c *gin.Context) []string {
	n, _ := strconv.Atoi(c.Query("days"))
	if n != 7 && n != 90 && n != 365 {
		n = 30
	}
	now, out := time.Now(), make([]string, n)
	for i := range out {
		out[i] = dayOf(now.AddDate(0, 0, i-n+1))
	}
	return out
}

// acts is how many things were done, without the minutes and bytes.
func (t tally) acts() (n int64) {
	for what, x := range t {
		if what != "min" && what != "voice" && what != "bytes" {
			n += x
		}
	}
	return n
}

// adminStats answers with everything on the overview for the last 7, 30, 90
// or 365 days.
func adminStats(c *gin.Context) {
	type dayRow struct {
		Day     string `json:"d"`
		Members int    `json:"members"`
		Guests  int    `json:"guests"`
		Min     int64  `json:"min"`
		Joined  int    `json:"joined"`
	}
	type person struct {
		Days int   `json:"days"` // on which they did something
		Min  int64 `json:"min"`
		Acts int64 `json:"acts"`
	}
	type place struct {
		Code    string `json:"c"`
		Members int    `json:"members"`
		Active  int    `json:"active"` // members, in the range
		Guests  int    `json:"guests"` // visits: a guest counts once a day
	}
	days := statRange(c)
	joined, home := map[string]int{}, map[string]string{}
	authMu.Lock()
	for _, u := range accounts.Users {
		joined[dayOf(time.UnixMilli(u.Time))]++
		home[u.ID] = u.Country
	}
	authMu.Unlock()
	places := map[string]*place{}
	at := func(code string) *place {
		if places[code] == nil {
			places[code] = &place{Code: code}
		}
		return places[code]
	}
	for _, code := range home {
		at(code).Members++
	}
	rows, people, used, since := []dayRow{}, map[string]*person{}, tally{}, ""
	statMu.Lock()
	for k := range statDays {
		if since == "" || k < since {
			since = k
		}
	}
	for _, k := range days {
		r := dayRow{Day: k, Joined: joined[k]}
		if d := statDays[k]; d != nil {
			for who, t := range d.Did {
				r.Min += t["min"]
				for what, n := range t {
					used[what] += n
				}
				if who == statGuest || who == statGone {
					continue
				}
				r.Members++
				if people[who] == nil {
					people[who] = &person{}
				}
				p := people[who]
				p.Days++
				p.Min += t["min"]
				p.Acts += t.acts()
			}
			for _, code := range d.Guests {
				at(code).Guests++
				r.Guests++
			}
			for code, n := range d.From {
				at(code).Guests += n
				r.Guests += n
			}
		}
		rows = append(rows, r)
	}
	statMu.Unlock()
	for uid := range people {
		if code, ok := home[uid]; ok {
			at(code).Active++
		}
	}
	from := make([]*place, 0, len(places))
	for _, p := range places {
		from = append(from, p)
	}
	sort.Slice(from, func(i, j int) bool {
		if a, b := from[i].Members+from[i].Guests, from[j].Members+from[j].Guests; a != b {
			return a > b
		}
		return from[i].Code < from[j].Code
	})
	r := roomNow()
	members, guests := peopleNow()
	c.JSON(http.StatusOK, gin.H{"days": rows, "people": people, "used": used, "from": from, "since": since,
		"online": gin.H{"members": members, "guests": guests},
		"room":   gin.H{"owners": r.owners, "canvases": r.boards, "kinds": r.kinds, "quota": planQuota()}})
}

// peopleNow counts who has a canvas open: each account once, each guest's
// browser once.
func peopleNow() (members, guests int) {
	hub.Lock()
	defer hub.Unlock()
	seen := map[string]bool{}
	for id, c := range hub.clients {
		if c.dead || isAgent(id) || (c.uid != "" && seen[c.uid]) {
			continue
		}
		seen[c.uid] = true
		if isGuest(c.uid) {
			guests++
		} else {
			members++
		}
	}
	return members, guests
}

// adminPerson is one account's numbers, for the window that opens on a name.
func adminPerson(c *gin.Context) {
	type dayRow struct {
		Day  string `json:"d"`
		Min  int64  `json:"min"`
		Acts int64  `json:"acts"`
	}
	uid := c.Query("id")
	if isGuest(uid) || !accountExists(uid) {
		c.JSON(http.StatusNotFound, gin.H{"error": "Hesap bulunamadı"})
		return
	}
	rows, used := []dayRow{}, tally{}
	statMu.Lock()
	for _, k := range statRange(c) {
		r := dayRow{Day: k}
		if d := statDays[k]; d != nil {
			t := d.Did[uid]
			r.Min, r.Acts = t["min"], t.acts()
			for what, n := range t {
				used[what] += n
			}
		}
		rows = append(rows, r)
	}
	statMu.Unlock()
	mu.Lock()
	shared := 0
	for _, cv := range canvases {
		if _, ok := cv.Members[uid]; ok && cv.Owner != uid {
			shared++
		}
	}
	mu.Unlock()
	aiMu.Lock()
	keys := 0
	for _, k := range aiKeys {
		if k.User == uid {
			keys++
		}
	}
	aiMu.Unlock()
	c.JSON(http.StatusOK, gin.H{"days": rows, "used": used, "shared": shared, "ai": keys})
}
