package main

import (
	"encoding/json"
	"slices"
	"strings"
)

// Roles the owner makes, beside "may edit" and "may view": a name and what it
// may do. A member (or everyone who comes by the link) holds one. Cards,
// sections, pages and channels can also be hidden from chosen roles: those
// never reach the browser of someone who holds one.

type Role struct {
	ID   string   `json:"id"`
	Name string   `json:"name"`
	Can  []string `json:"can"`
}

const maxRoles = 20

// What a role may be allowed, in the order the editor shows them.
var perms = []string{"cards", "delete", "tick", "files", "comment", "chat", "channels", "voice", "player", "pages", "vote", "present", "share", "history", "hide"}

var viewPerms = []string{"comment", "chat", "voice"}

func (cv *Canvas) role(id string) *Role {
	for _, r := range cv.Roles {
		if r.ID == id {
			return r
		}
	}
	return nil
}

// asRole is cleanRole that also knows this canvas's own roles.
func (cv *Canvas) asRole(r string) string {
	if cv.role(r) != nil || strings.HasPrefix(r, "r-") { // one that is gone may do nothing and sees nothing hidden
		return r
	}
	return cleanRole(r)
}

func (cv *Canvas) asLinkRole(r string) string {
	if r == "off" {
		return r
	}
	return cv.asRole(r)
}

// permsOf lists what a role may do on this canvas. Called with mu held.
func (cv *Canvas) permsOf(role string) []string {
	switch role {
	case roleOwner:
		return perms
	case roleEdit:
		return perms[:len(perms)-1] // hiding is the owner's, or a role's that has it
	case roleView:
		return viewPerms
	}
	if r := cv.role(role); r != nil {
		return r.Can
	}
	return nil
}

func (cv *Canvas) can(role, perm string) bool { return slices.Contains(cv.permsOf(role), perm) }

// allowed reports whether this account may do that on the canvas, for the
// requests that do not come over the socket. Called with mu held.
func allowed(c *Canvas, token, uid, perm string) bool {
	r := roleOf(c, uid)
	return r == roleOwner || (r != "" && c.can(r, perm) && unlocked(c, token))
}

// Commands anyone on the canvas may send, and the permission the others need.
// A command in neither list changes cards.
var freeCmd = map[string]bool{"join": true, "leave": true, "pointer": true, "page": true, "follow": true, "view": true, "rtc": true, "voiceLeave": true,
	"focusShare": true, "focusStop": true, "vote": true, "unvote": true, "chatMore": true, "canvasCreate": true, "canvasLeave": true, "aiStop": true, "aiUndo": true,
	"dOpen": true, "dClose": true, "dSync": true}

var cmdPerm = map[string]string{
	"delete": "delete", "tick": "tick", "finish": "tick", "calDone": "tick",
	"image": "files", "file": "files", "video": "files", "pdf": "files", "imageEdit": "files",
	"comment": "comment", "resolve": "comment", "emote": "comment", "pin": "comment", "stamp": "comment",
	"chatSend": "chat", "chatDel": "chat", "chatTyping": "chat", "chatAdd": "channels", "chatRename": "channels", "chatDrop": "channels",
	"voiceJoin": "voice", "voiceMute": "voice", "callMove": "voice",
	"playerAdd": "player", "playerCard": "player", "playerDel": "player", "playerPlay": "player", "playerStop": "player", "playerStyle": "player",
	"pageAdd": "pages", "pageRename": "pages", "pageDup": "pages", "pageDel": "pages", "pageMove": "pages", "canvasRename": "pages",
	"voteStart": "vote", "voteEnd": "vote", "voteClear": "vote", "look": "present", "hideFrom": "hide",
}

func permFor(m Command) string {
	if freeCmd[m.Type] {
		return ""
	}
	if m.Type == "batch" && m.Col == "delete" {
		return "delete"
	}
	if m.Type == "batch" && m.Col == "finish" {
		return "tick"
	}
	if p := cmdPerm[m.Type]; p != "" {
		return p
	}
	return "cards"
}

/* ---------- what a role does not see ---------- */

// A veil is what is hidden from one role: cards, pages and channels by id.
// anyRole asks for what is hidden from at least one role.
type veil struct{ ids map[string]bool }

const anyRole = "*"

func hiddenFrom(list []string, role string) bool {
	if role == anyRole {
		return len(list) > 0
	}
	return len(list) > 0 && slices.Contains(list, role)
}

// veilFor is nil when the role sees everything. Called with mu held.
func (cv *Canvas) veilFor(role string) *veil {
	if role == roleOwner {
		return nil
	}
	if strings.HasPrefix(role, "r-") && cv.role(role) == nil {
		role = anyRole
	}
	v := &veil{ids: map[string]bool{}}
	b := cv.Board
	for _, ch := range cv.Chat {
		if hiddenFrom(ch.NoSee, role) {
			v.ids[ch.ID] = true
		}
	}
	first := ""
	for i, p := range b.Pages {
		if i == 0 {
			first = p.ID
		}
		if hiddenFrom(p.NoSee, role) {
			v.ids[p.ID] = true
		}
	}
	pageOf := func(c *Card) string {
		if c.Page == "" {
			return first
		}
		return c.Page
	}
	var secs []*Card // hidden sections: what lies in one is hidden with it
	hide := func(c *Card) {
		if !v.ids[c.ID] {
			v.ids[c.ID] = true
			if c.Kind == "section" {
				secs = append(secs, c)
			}
		}
	}
	for _, c := range b.Cards {
		if hiddenFrom(c.NoSee, role) || (len(v.ids) > 0 && (v.ids[pageOf(c)] || (c.Kind == "chat" && v.ids[c.Body]))) {
			hide(c)
		}
	}
	for i := 0; i < len(secs); i++ {
		s := secs[i]
		for _, c := range b.Cards {
			if c != s && pageOf(c) == pageOf(s) && c.X >= s.X && c.X < s.X+s.W && c.Y >= s.Y && c.Y < s.Y+s.H {
				hide(c)
			}
		}
	}
	if len(v.ids) == 0 {
		return nil
	}
	return v
}

// hides reports whether something is behind the veil; a nil veil hides nothing.
func (v *veil) hides(id string) bool { return v != nil && v.ids[id] }

// refuses reports a command that touches something its sender should not know of.
func (v *veil) refuses(b *BoardState, m Command) bool {
	if v == nil {
		return false
	}
	if m.Type == "paste" { // the ids of its cards are only names for its own connectors
		return v.ids[m.ID]
	}
	if m.ID == "" && len(b.Pages) > 0 && (strings.HasPrefix(m.Type, "page") || (m.Type == "hideFrom" && m.Item == "page")) && v.ids[b.Pages[0].ID] {
		return true // no id means the first page
	}
	for _, id := range []string{m.ID, m.To, m.Item, m.Col} {
		if v.ids[id] {
			return true
		}
	}
	for _, list := range [][]string{m.IDs, m.Lines, m.Route, m.Order} {
		for _, id := range list {
			if v.ids[id] {
				return true
			}
		}
	}
	for _, mv := range m.Moves {
		if v.ids[mv.ID] {
			return true
		}
	}
	if m.Type == "pageDel" || m.Type == "pageDup" { // not with hidden cards on it
		id := m.ID
		if id == "" && len(b.Pages) > 0 {
			id = b.Pages[0].ID
		}
		for _, c := range b.Cards {
			if c.Page == id && v.ids[c.ID] {
				return true
			}
		}
	}
	return false
}

// settlePage keeps someone off a hidden page, so what they add lands where
// they can see it.
func (v *veil) settlePage(b *BoardState, p *Peer) {
	if v == nil || p == nil || len(b.Pages) == 0 || (b.page(p.Page) != nil && !v.ids[p.Page]) {
		return
	}
	for _, pg := range b.Pages {
		if !v.ids[pg.ID] {
			p.Page = pg.ID
			return
		}
	}
}

// peer is a person as this role may see them: not the name of the card they
// are focusing on, which may be a hidden one.
func (v *veil) peer(p *Peer) *Peer {
	if v == nil || p == nil || (p.Focus == "" && !p.AI) {
		return p
	}
	cp := *p
	if p.Focus != "" {
		cp.Focus = "Odakta"
	}
	if p.AI { // it says what it is working on
		cp.Say = ""
	}
	return &cp
}

// view is the board without what the veil hides. The activity list names
// cards by their title only, so whoever is kept from something gets none.
func (v *veil) view(b *BoardState) *BoardState {
	if v == nil {
		return b
	}
	out := *b
	out.Cards, out.Links, out.Route, out.Events = []*Card{}, []*Link{}, []string{}, []Activity{}
	for _, c := range b.Cards {
		if !v.ids[c.ID] {
			out.Cards = append(out.Cards, c)
		}
	}
	for _, l := range b.Links {
		if !v.ids[l.From] && !v.ids[l.To] {
			out.Links = append(out.Links, l)
		}
	}
	for _, id := range b.Route {
		if !v.ids[id] {
			out.Route = append(out.Route, id)
		}
	}
	out.Pages = nil
	for _, p := range b.Pages {
		if !v.ids[p.ID] {
			out.Pages = append(out.Pages, p)
		}
	}
	if b.Vote != nil {
		vote := *b.Vote
		vote.Marks = []VoteMark{}
		for _, k := range b.Vote.Marks {
			if !v.ids[k.Card] {
				vote.Marks = append(vote.Marks, k)
			}
		}
		out.Vote = &vote
	}
	out.People = map[string]*Peer{}
	for id, p := range b.People {
		out.People[id] = v.peer(p)
	}
	return &out
}

// markRoles notes beside everyone who is here which role they hold, for the
// list of people. Called with mu held.
func (cv *Canvas) markRoles() {
	for id, p := range cv.Board.People {
		if _, role := clientOf(id); role != "" {
			p.Role = role
		}
	}
}

// boardFor is the board as one role gets it: without what is hidden from it,
// and without activity lines from a time something was.
func (cv *Canvas) boardFor(role string, v *veil) []byte {
	out := v.view(cv.Board)
	if out.Vote != nil && out.Vote.Open {
		cp := *out
		cp.Vote = out.Vote.sealed()
		out = &cp
	}
	if till := cv.Hush[role]; till > 0 && v == nil && role != roleOwner {
		cp := *out
		cp.Events = []Activity{}
		for _, e := range out.Events {
			if e.Time > till {
				cp.Events = append(cp.Events, e)
			}
		}
		out = &cp
	}
	return out.json()
}

// otherRoles are all but the owner's.
func (cv *Canvas) otherRoles() []string {
	out := []string{roleEdit, roleView}
	for _, r := range cv.Roles {
		out = append(out, r.ID)
	}
	return out
}

// hiddenNow lists, by id, the roles each hidden thing is hidden from, and
// notes that these roles get no activity lines up to now: a line names a card
// by its title, also after the card itself is gone.
func (cv *Canvas) hiddenNow() map[string][]string {
	var out map[string][]string
	for _, r := range cv.otherRoles() {
		v := cv.veilFor(r)
		if v == nil {
			continue
		}
		if cv.Hush == nil {
			cv.Hush = map[string]int64{}
		}
		cv.Hush[r] = nowMs()
		if out == nil {
			out = map[string][]string{}
		}
		for id := range v.ids {
			out[id] = append(out[id], r)
		}
	}
	return out
}

// hushed keeps the line a command just wrote from the roles that had something
// hidden from them before it.
func (cv *Canvas) hushed(was map[string][]string) {
	now := nowMs()
	for _, roles := range was {
		for _, r := range roles {
			cv.Hush[r] = now
		}
	}
}

// stayHidden hides a card itself from the roles that, where it lies, would now see it.
func (cv *Canvas) stayHidden(c *Card, roles []string) {
	for _, r := range roles {
		if !cv.veilFor(r).hides(c.ID) {
			c.NoSee = cv.cleanNoSee(append(slices.Clone(c.NoSee), r), "")
		}
	}
}

// noteLost remembers from whom the things that are gone since `was` were
// hidden, for when an undo or an older version brings them back.
func (cv *Canvas) noteLost(was map[string][]string) {
	if len(was) == 0 {
		return
	}
	here := map[string]bool{}
	for _, c := range cv.Board.Cards {
		here[c.ID] = true
	}
	for _, p := range cv.Board.Pages {
		here[p.ID] = true
	}
	for id, roles := range was {
		if here[id] || cv.channel(id) != nil {
			continue
		}
		if cv.Lost == nil || len(cv.Lost) > 5000 {
			cv.Lost = map[string][]string{}
		}
		cv.Lost[id] = roles
	}
}

// guard narrows a command to what its sender's role may do and see, where
// part of it is fine and part is not.
func (cv *Canvas) guard(role string, v *veil, was map[string][]string, m *Command) {
	if v != nil && m.Type == "move" && m.IDs == nil { // no guessing which cards a section takes along
		m.IDs = []string{}
	}
	if v != nil && m.Type == "route" {
		for _, id := range cv.Board.Route {
			if v.ids[id] {
				m.Route = append(m.Route, id)
			}
		}
	}
	if m.Data.Done != nil && !cv.can(role, "tick") {
		m.Data.Done = nil
	}
	if m.Type != "paste" {
		return
	}
	hide, files, comment := cv.can(role, "hide"), cv.can(role, "files"), cv.can(role, "comment")
	m.Cards = slices.DeleteFunc(m.Cards, func(c *Card) bool {
		return c == nil || (!files && (c.Image != "" || c.Kind == "file" || c.Kind == "video" || c.Kind == "pdf")) || (!comment && c.Kind == "pin")
	})
	for _, c := range m.Cards { // a copy of a hidden card stays hidden
		list := append(slices.Clone(was[c.ID]), cv.Lost[c.ID]...)
		if hide {
			list = append(list, c.NoSee...)
		}
		c.NoSee = cv.cleanNoSee(list, role)
	}
}

// roleInfo adds to a message what this tab's role is called and may do, and
// for someone who can hide things, the roles to hide them from.
func (cv *Canvas) roleInfo(msg map[string]any, role string) {
	msg["role"], msg["can"], msg["roleName"] = role, cv.permsOf(role), ""
	if r := cv.role(role); r != nil {
		msg["roleName"] = r.Name
	}
	if cv.can(role, "hide") {
		type named struct {
			ID   string `json:"id"`
			Name string `json:"name"`
		}
		list := []named{}
		for _, r := range cv.Roles {
			if r.ID != role {
				list = append(list, named{r.ID, r.Name})
			}
		}
		msg["roles"] = list
	}
}

func cleanPerms(in []string) []string {
	out := []string{}
	for _, p := range perms {
		if slices.Contains(in, p) {
			out = append(out, p)
		}
	}
	return out
}

// cleanNoSee keeps the roles that exist, and never the sender's own.
func (cv *Canvas) cleanNoSee(in []string, self string) []string {
	var out []string
	for _, r := range in {
		if r != self && (r == roleEdit || r == roleView || cv.role(r) != nil) && !slices.Contains(out, r) {
			out = append(out, r)
		}
	}
	return out
}

// roleCommand runs roleSave, roleDel (the owner's) and hideFrom. It reports
// whether the command was one of them. Called with mu held.
func roleCommand(id, role string, cv *Canvas, m Command) bool {
	switch m.Type {
	case "roleSave": // ID (empty for a new one), Name, Lines = what it may do
		if role != roleOwner {
			return true
		}
		r := cv.role(m.ID)
		if r == nil {
			if m.ID != "" || len(cv.Roles) >= maxRoles {
				return true
			}
			r = &Role{ID: "r-" + randomID(), Name: "Rol"}
			cv.Roles = append(cv.Roles, r)
			sendTo(id, marshal(map[string]string{"roleMade": r.ID, "canvas": cv.ID}))
		}
		r.Name, r.Can = cleanName(m.Name, r.Name), cleanPerms(m.Lines)
	case "roleDel": // not while someone holds it: they would silently get another
		if role != roleOwner || cv.role(m.ID) == nil {
			return true
		}
		used := cv.LinkRole == m.ID
		for _, r := range cv.Members {
			used = used || r == m.ID
		}
		if used {
			sendTo(id, marshal(map[string]string{"roleUsed": m.ID}))
			return true
		}
		cv.Roles = slices.DeleteFunc(cv.Roles, func(r *Role) bool { return r.ID == m.ID })
		delete(cv.Hush, m.ID)
		drop := func(list []string) []string {
			return slices.DeleteFunc(list, func(r string) bool { return r == m.ID })
		}
		for _, c := range cv.Board.Cards {
			c.NoSee = drop(c.NoSee)
		}
		for _, p := range cv.Board.Pages {
			p.NoSee = drop(p.NoSee)
		}
		for _, ch := range cv.Chat {
			ch.NoSee = drop(ch.NoSee)
		}
	case "hideFrom": // IDs = cards, or Item = page or channel with ID; Lines = the roles that no longer see it
		list := cv.cleanNoSee(m.Lines, role)
		switch m.Item {
		case "page":
			if m.ID == "" { // the implicit first page
				cv.Board.startPages()
				m.ID = cv.Board.Pages[0].ID
			}
			if p := cv.Board.page(m.ID); p != nil {
				p.NoSee = list
			}
		case "channel":
			if ch := cv.channel(m.ID); ch != nil {
				ch.NoSee = list
			}
		default:
			for _, c := range cv.Board.Cards {
				if slices.Contains(m.IDs, c.ID) {
					c.NoSee = list
				}
			}
		}
		cv.dropLeases()
	default:
		return false
	}
	scheduleSave()
	broadcastList() // who may do what
	cv.reveal()
	return true
}

// dropLeases takes a card back from someone it is now hidden from.
func (cv *Canvas) dropLeases() {
	for _, c := range cv.Board.Cards {
		if c.Owner == "" {
			continue
		}
		if _, role := clientOf(c.Owner); role != "" && cv.veilFor(role).hides(c.ID) {
			c.Owner = ""
		}
	}
}

// quietCall takes people out of the call whose role may no longer talk there.
func (cv *Canvas) quietCall() {
	for id, p := range cv.Board.People {
		if p.Voice {
			if _, role := clientOf(id); role != "" && !cv.mayTalkIn(role, p.Room) {
				p.Voice, p.Room = false, ""
			}
		}
	}
	if cv.Board.Call != nil {
		cv.Board.tidyCall()
	}
}

// bringBack puts an older version of the board in place of this one; what is
// hidden now, or was when it was deleted, stays hidden.
func (cv *Canvas) bringBack(old *BoardState) {
	was := cv.hiddenNow()
	people, call := cv.Board.People, cv.Board.Call
	cv.keepHidden(old)
	cv.Board = tidyBoard(old)
	cv.Board.People, cv.Board.Call = people, call
	for _, p := range cv.Board.Pages {
		p.NoSee = cv.cleanNoSee(append(slices.Clone(p.NoSee), cv.Lost[p.ID]...), "")
	}
	for _, c := range cv.Board.Cards {
		cv.stayHidden(c, append(slices.Clone(was[c.ID]), cv.Lost[c.ID]...))
	}
	cv.noteLost(was)
	cv.undo = nil
}

// keepHidden carries what is hidden now over to an older version of the board.
func (cv *Canvas) keepHidden(old *BoardState) {
	cards, pages := map[string][]string{}, map[string][]string{}
	for _, c := range cv.Board.Cards {
		cards[c.ID] = c.NoSee
	}
	for _, p := range cv.Board.Pages {
		pages[p.ID] = p.NoSee
	}
	known := func(list []string) []string { return cv.cleanNoSee(list, "") }
	for _, c := range old.Cards {
		if now, ok := cards[c.ID]; ok {
			c.NoSee = now
		} else {
			c.NoSee = known(c.NoSee)
		}
	}
	for _, p := range old.Pages {
		if now, ok := pages[p.ID]; ok {
			p.NoSee = now
		} else {
			p.NoSee = known(p.NoSee)
		}
	}
}

// chatCast sends a channel's message to everyone who sees the channel.
func (cv *Canvas) chatCast(ch *Channel, msg any) {
	raw, _ := json.Marshal(msg)
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.canvas == cv.ID && (c.role == roleOwner || !hiddenFrom(ch.NoSee, c.role)) {
			c.push(raw)
		}
	}
}
