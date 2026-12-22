package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// Feedback and support: someone with an account writes to the people who run
// this PurJam, with pictures, videos or other files, follows the answer on
// their account page, and the admins answer from the panel. Both sides are
// told: on an open canvas, by a push message and by e-mail where those are on.
//
// Attachments are kept apart from canvas files ("support/…") and open only to
// the ticket's owner and the admins.

type TicketFile struct {
	Name string `json:"name"`
	File string `json:"file"` // the stored name
	Kind string `json:"kind"` // image, video or file
	Size int64  `json:"size"`
}

type TicketMsg struct {
	ID    string        `json:"id"`
	Team  bool          `json:"team,omitempty"` // from the admins
	Who   string        `json:"who"`
	Text  string        `json:"text"`
	Files []*TicketFile `json:"files,omitempty"`
	Time  int64         `json:"time"`
}

type Ticket struct {
	ID      string       `json:"id"`
	User    string       `json:"user"`
	Kind    string       `json:"kind"` // bug, idea or question
	Subject string       `json:"subject"`
	State   string       `json:"state"` // open (waiting for the admins), answered or closed
	Lang    string       `json:"lang,omitempty"`
	About   string       `json:"about,omitempty"` // browser and version, to look into a problem
	Time    int64        `json:"time"`
	Msgs    []*TicketMsg `json:"msgs"`
	Read    int64        `json:"read"`     // when its owner last looked
	TeamAt  int64        `json:"teamRead"` // when an admin last looked
}

const (
	maxTicketFiles = 5
	maxTicketBody  = 95 << 20 // of one message with its files; Cloudflare passes on 100 MB
	maxTicketMsgs  = 200
	maxTickets     = 100 // per account
)

var (
	supportMu    sync.Mutex // a leaf: nothing else is locked while it is held
	tickets      []*Ticket
	limitSupport = newLimiter("support", 20, time.Hour, 8) // messages per account
	fileEnd      = regexp.MustCompile(`^\.[a-z0-9]{1,8}$`)
	ticketKinds  = []string{"bug", "idea", "question"}
)

func loadSupport() {
	raw, ok := readStore("tickets", "tickets.json")
	if !ok {
		return
	}
	supportMu.Lock()
	defer supportMu.Unlock()
	if err := json.Unmarshal(raw, &tickets); err != nil {
		log.Fatalf("destek talepleri okunamadı: %v", err)
	}
}

// saveSupport is called with supportMu held.
func saveSupport() {
	raw, _ := json.Marshal(tickets)
	dbPut("tickets", raw)
}

// findTicket is called with supportMu held.
func findTicket(id string) *Ticket {
	for _, t := range tickets {
		if t.ID == id {
			return t
		}
	}
	return nil
}

// last is the time of the newest message from one side, 0 when there is none.
func (t *Ticket) last(team bool) int64 {
	for _, m := range slices.Backward(t.Msgs) {
		if m.Team == team {
			return m.Time
		}
	}
	return 0
}

// tick is the time for what happens on a ticket now: always later than all that
// happened on it before, so an answer in the same millisecond as the question,
// or as a look at it, is still news. Called with supportMu held.
func (t *Ticket) tick() int64 {
	return max(nowMs(), t.last(true)+1, t.last(false)+1, t.Read+1, t.TeamAt+1)
}

func (t *Ticket) news() bool     { return t.last(true) > t.Read }
func (t *Ticket) teamNews() bool { return t.State != "closed" && t.last(false) > t.TeamAt }

// view is what a page gets: a copy, so nothing is shared after the lock.
func (t *Ticket) view(team bool) gin.H {
	msgs := make([]TicketMsg, len(t.Msgs))
	for i, m := range t.Msgs {
		msgs[i] = *m
		if m.Team && !team {
			msgs[i].Who = "" // it is the team that answers
		}
	}
	out := gin.H{"id": t.ID, "kind": t.Kind, "subject": t.Subject, "state": t.State, "time": t.Time, "msgs": msgs, "news": t.news()}
	if team {
		u := userCard(t.User)
		out["news"], out["about"], out["lang"] = t.teamNews(), t.About, t.Lang
		out["user"] = gin.H{"id": t.User, "name": u.Name, "email": u.Email, "avatar": u.Avatar}
	}
	return out
}

func ticketViews(team bool, uid string) []gin.H {
	supportMu.Lock()
	defer supportMu.Unlock()
	mine := []*Ticket{}
	for _, t := range tickets {
		if team || t.User == uid {
			mine = append(mine, t)
		}
	}
	at := func(t *Ticket) int64 { return t.Msgs[len(t.Msgs)-1].Time }
	sort.SliceStable(mine, func(i, j int) bool { return at(mine[i]) > at(mine[j]) })
	out := make([]gin.H, len(mine))
	for i, t := range mine {
		out[i] = t.view(team)
	}
	return out
}

// supportNews counts tickets with something new: for a person their own, for
// an admin also those waiting for an answer.
func supportNews(uid string, admin bool) (mine, team int) {
	supportMu.Lock()
	defer supportMu.Unlock()
	for _, t := range tickets {
		if t.User == uid && t.news() {
			mine++
		}
		if admin && t.teamNews() {
			team++
		}
	}
	return mine, team
}

func supportMine(c *gin.Context) {
	if u := signedIn(c); u != nil {
		c.JSON(http.StatusOK, gin.H{"tickets": ticketViews(false, u.ID)})
	}
}

func adminTickets(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"tickets": ticketViews(true, "")})
}

var errTicketFile = errors.New("Dosya çok büyük ya da okunamadı (en çok 25 MB, video 50 MB)")

// ticketFiles stores what was attached.
func ticketFiles(c *gin.Context, in []*multipart.FileHeader) ([]*TicketFile, error) {
	out := []*TicketFile{}
	for _, fh := range in[:min(len(in), maxTicketFiles)] {
		ext := strings.ToLower(filepath.Ext(fh.Filename))
		if !fileEnd.MatchString(ext) {
			ext = ""
		}
		limit := int64(maxFile)
		if videoExt[ext] != "" {
			limit = maxVideo
		}
		if fh.Size > limit {
			return out, errTicketFile
		}
		f, err := fh.Open()
		if err != nil {
			return out, errTicketFile
		}
		data, err := io.ReadAll(io.LimitReader(f, limit+1))
		f.Close()
		if err != nil || int64(len(data)) > limit {
			return out, errTicketFile
		}
		if ok, _ := limitBytes.allowN(clientIP(c), float64(len(data))); !ok {
			return out, errors.New("Çok fazla dosya yüklendi; biraz sonra yeniden dene")
		}
		kind := "file"
		if e, pic := imageExt[http.DetectContentType(data)]; pic {
			kind, ext = "image", e
		} else if videoExt[ext] != "" {
			kind = "video"
		}
		name := hexToken(12) + ext
		if err := blobs.Put("support/"+name, data, "application/octet-stream"); err != nil {
			log.Printf("destek dosyası kaydedilemedi: %v", err)
			return out, errors.New("Kaydedilemedi")
		}
		out = append(out, &TicketFile{Name: cleanName(cut(fh.Filename, 120), "Dosya"), File: name, Kind: kind, Size: int64(len(data))})
	}
	return out, nil
}

func dropTicketFiles(files []*TicketFile) {
	for _, f := range files {
		if err := blobs.Delete("support/" + f.File); err != nil {
			log.Printf("destek dosyası silinemedi (%s): %v", f.File, err)
		}
	}
}

// supportPost takes a new ticket, or with an id a message on one. An admin
// answers for the team with team=1.
func supportPost(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	if ok, wait := limitSupport.allow(u.ID); !ok && !u.Admin {
		tooMany(c, wait)
		return
	}
	bigUploads <- struct{}{} // its files are held in memory while they are stored
	defer func() { <-bigUploads }()
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, maxTicketBody)
	form, err := c.MultipartForm()
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Dosyalar toplamda en çok 90 MB olabilir"})
		return
	}
	field := func(k string, n int) string { return cut(strings.TrimSpace(c.PostForm(k)), n) }
	id, team := c.Param("id"), field("team", 1) == "1"
	text, subject, kind := field("text", 5000), strings.Join(strings.Fields(field("subject", 120)), " "), field("kind", 10)
	if team && !u.Admin {
		c.JSON(http.StatusForbidden, gin.H{"error": "Bu sayfa yalnızca adminler için"})
		return
	}
	if text == "" && (id == "" || len(form.File["file"]) == 0) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Önce ne olduğunu birkaç kelimeyle yaz"})
		return
	}
	refuse := func() (int, string) { // checked before the files are stored and again after
		if id != "" {
			t := findTicket(id)
			if t == nil || (!team && t.User != u.ID) {
				return http.StatusNotFound, "Talep bulunamadı"
			}
			if len(t.Msgs) >= maxTicketMsgs {
				return http.StatusBadRequest, "Bu talep çok uzadı; yeni bir tane aç"
			}
			return 0, ""
		}
		n := 0
		for _, t := range tickets {
			if t.User == u.ID {
				n++
			}
		}
		if n >= maxTickets {
			return http.StatusBadRequest, "Çok fazla talebin var; var olan birine yaz"
		}
		return 0, ""
	}
	supportMu.Lock()
	code, why := refuse()
	supportMu.Unlock()
	if code != 0 {
		c.JSON(code, gin.H{"error": why})
		return
	}
	files, err := ticketFiles(c, form.File["file"])
	if err != nil {
		dropTicketFiles(files)
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	msg := &TicketMsg{ID: randomID(), Team: team, Who: u.Name, Text: text, Files: files}

	supportMu.Lock()
	if code, why = refuse(); code != 0 {
		supportMu.Unlock()
		dropTicketFiles(files)
		c.JSON(code, gin.H{"error": why})
		return
	}
	what := "more"
	t := findTicket(id)
	if t == nil {
		if !slices.Contains(ticketKinds, kind) {
			kind = "question"
		}
		if subject == "" {
			subject = short(strings.Join(strings.Fields(text), " "), 60)
		}
		what = "new"
		t = &Ticket{ID: randomID(), User: u.ID, Kind: kind, Subject: subject, Time: nowMs(),
			Lang: field("lang", 20), About: cut(field("about", 200)+" · "+c.Request.UserAgent(), 400)}
		tickets = append(tickets, t)
	}
	now := t.tick() // not before the lock: its owner may have looked while the files were stored
	msg.Time = now
	t.Msgs = append(t.Msgs, msg)
	if team {
		t.State, t.TeamAt = "answered", now
		what = "answer"
	} else {
		t.State, t.Read = "open", now
	}
	saveSupport()
	view, cp := t.view(team), *t
	supportMu.Unlock()
	link := publicURL(c)
	go tellSupport(&cp, what, link)
	c.JSON(http.StatusOK, gin.H{"ticket": view})
}

// supportState marks a ticket read, closes it or opens it again.
func supportState(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct {
		Team  bool   `json:"team"`
		State string `json:"state"` // "read", "closed" or "open"
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Geçersiz istek"})
		return
	}
	supportMu.Lock()
	defer supportMu.Unlock()
	t := findTicket(c.Param("id"))
	if t == nil || (req.Team && !u.Admin) || (!req.Team && t.User != u.ID) {
		c.JSON(http.StatusNotFound, gin.H{"error": "Talep bulunamadı"})
		return
	}
	if req.Team {
		t.TeamAt = t.tick()
	} else {
		t.Read = t.tick()
	}
	if req.State == "closed" || req.State == "open" {
		t.State = req.State
	}
	saveSupport()
	c.JSON(http.StatusOK, gin.H{"ticket": t.view(req.Team)})
}

// supportFile opens an attachment for the ticket's owner or an admin.
// Pictures and videos show in the page; anything else is only downloaded.
func supportFile(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var f *TicketFile
	supportMu.Lock()
	for _, t := range tickets {
		if t.User != u.ID && !u.Admin {
			continue
		}
		for _, m := range t.Msgs {
			for _, x := range m.Files {
				if x.File == c.Param("name") {
					f = x
				}
			}
		}
	}
	supportMu.Unlock()
	if f == nil {
		c.Status(http.StatusNotFound)
		return
	}
	key, ctype := "support/"+f.File, ""
	switch f.Kind {
	case "image":
		ctype = map[string]string{".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp"}[fileExt(f.File)]
	case "video":
		ctype = videoExt[fileExt(f.File)]
	}
	if ctype == "" || c.Query("dl") != "" {
		sendFile(c, key, f.Name)
		return
	}
	c.Header("Content-Security-Policy", "sandbox")
	serveBlob(c, key, ctype, "private, max-age=86400")
}

// supportForget removes a deleted account's tickets and their files.
func supportForget(uid string) {
	supportMu.Lock()
	var files []*TicketFile
	n := len(tickets)
	tickets = slices.DeleteFunc(tickets, func(t *Ticket) bool {
		if t.User != uid {
			return false
		}
		for _, m := range t.Msgs {
			files = append(files, m.Files...)
		}
		return true
	})
	if len(tickets) != n {
		saveSupport()
	}
	supportMu.Unlock()
	dropTicketFiles(files)
}

/* ---------- telling both sides ---------- */

type supportWords struct{ title, got, answer, fresh, more string }

var supportTexts = map[bool]supportWords{
	true:  {"PurJam destek", "Talebin alındı", "Talebin yanıtlandı", "Yeni destek talebi", "Talebe yeni mesaj"},
	false: {"PurJam support", "We got your request", "Your request has an answer", "New support request", "New message on a request"},
}

// tellSupport sends the news of a ticket: its owner hears that it arrived and
// that it was answered, the admins hear of everything its owner writes.
func tellSupport(t *Ticket, what, base string) {
	defer func() {
		if x := recover(); x != nil { // runs apart from the request
			log.Printf("destek bildirimi: %v", x)
		}
	}()
	tr := t.Lang == "tr" || t.Lang == ""
	w := supportTexts[tr]
	authMu.Lock()
	var owner User
	admins := []User{}
	for _, u := range accounts.Users {
		if u.ID == t.User {
			owner = *u
		}
		if u.Admin && !u.Disabled {
			admins = append(admins, *u)
		}
	}
	authMu.Unlock()
	if owner.ID != "" && !owner.Disabled && what != "more" {
		line, key := w.got, "supGot"
		if what == "answer" {
			line, key = w.answer, "supAnswer"
		}
		tellOne(owner.ID, what, t, key, line, w.title, "/account#support")
		link := base + "/account#support"
		body := fmt.Sprintf("Merhaba %s,\n\n“%s” talebin bize ulaştı. Yanıtlayınca haber vereceğiz.\n\nTaleplerin: %s\n", owner.Name, t.Subject, link)
		if !tr {
			body = fmt.Sprintf("Hi %s,\n\nYour request “%s” has reached us. We will let you know when we answer.\n\nYour requests: %s\n", owner.Name, t.Subject, link)
		}
		if what == "answer" {
			body = fmt.Sprintf("Merhaba %s,\n\n“%s” talebini yanıtladık. Okumak ve cevap yazmak için:\n\n%s\n", owner.Name, t.Subject, link)
			if !tr {
				body = fmt.Sprintf("Hi %s,\n\nWe answered your request “%s”. Read it and reply here:\n\n%s\n", owner.Name, t.Subject, link)
			}
		}
		mailSupport(&owner, w.title+": "+line, body)
	}
	if what == "answer" {
		return
	}
	for _, a := range admins {
		if a.ID == t.User && what == "more" { // their own words
			continue
		}
		key, i := "supNew", supportTexts[true].fresh
		en := supportTexts[false].fresh
		if what == "more" {
			key, i, en = "supMore", supportTexts[true].more, supportTexts[false].more
		}
		tellOne(a.ID, "team", t, key, i, "PurJam destek", "/admin#support")
		mailSupport(&a, i+" / "+en+": "+t.Subject, fmt.Sprintf("%s: “%s”\n\n%s/admin#support\n", owner.Name, t.Subject, base))
	}
}

// tellOne tells one person on their open canvases and on their devices.
func tellOne(uid, what string, t *Ticket, key, line, title, link string) {
	hub.Lock()
	for id, c := range hub.clients {
		if c.uid == uid && !isAgent(id) {
			c.push(marshal(gin.H{"support": gin.H{"id": t.ID, "subject": t.Subject, "what": what, "key": key}}))
		}
	}
	hub.Unlock()
	epoch := userEpoch(uid)
	pushMu.Lock()
	subs := []*PushSub{}
	for _, s := range pushSubs {
		if s.User == uid && s.Epoch == epoch {
			subs = append(subs, s)
		}
	}
	pushMu.Unlock()
	for _, s := range subs {
		say, head := line, title
		if s.Words[key] != "" { // the device's own language
			say, head = s.Words[key], s.Words["supTitle"]
		}
		pushSend(s, pushNote{Kind: "support", Title: head, Body: say + ": " + short(t.Subject, 100), Tag: "support-" + t.ID, URL: link}, 24*3600)
	}
}

// mailSupport writes only to an address that is proven to be theirs.
func mailSupport(u *User, subject, body string) {
	if !mailReady() || u.Email == "" || !strings.EqualFold(u.Verified, u.Email) {
		return
	}
	if err := sendMail(u.Email, subject, body); err != nil {
		log.Printf("destek e-postası: %v", err)
	}
}
