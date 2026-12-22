package main

import (
	"context"
	"encoding/json"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/gin-gonic/gin"
)

// The WebSocket hub, as in my.pursae.com's board_server.go, with one room per
// canvas. A browser opens /ws?canvas=ID&token=T. The server sends
// {id, canvas, board, canvases} on connect, {board} after each change on that
// canvas, {canvases} when the list changes and {pointer, peer} for cursor
// moves; clients send Commands. A locked canvas without a valid token gets
// {locked, canvases} and the socket closes.

type client struct {
	send   chan []byte
	board  chan []byte   // the newest board not sent yet; an older one waiting is replaced
	quit   chan struct{} // closed by cutOff: send what is queued, then close the socket
	dead   bool          // cut off: it hears nothing more. Guarded by hub
	canvas string
	uid    string // "" for a guest
	role   string // on this canvas: owner, edit or view
	// The page understands patches. A tab opened before they existed gets whole boards.
	patches bool
	used    int64  // when its person last did something there. Guarded by hub
	design  string // the design page open there, see design.go. Guarded by hub
}

var hub = struct {
	sync.Mutex
	clients map[string]*client
}{clients: map[string]*client{}}

func marshal(v any) []byte { out, _ := json.Marshal(v); return out }

// sendTo, broadcast and broadcastBoard are called with mu held (lock order: mu, then hub).
func sendTo(id string, msg []byte) {
	hub.Lock()
	defer hub.Unlock()
	if c := hub.clients[id]; c != nil {
		c.push(msg)
	}
}

func newClient(canvas, uid, role string) *client {
	return &client{send: make(chan []byte, 64), board: make(chan []byte, 1), quit: make(chan struct{}), canvas: canvas, uid: uid, role: role, used: nowMs()}
}

// push queues a message; a client too slow to keep up misses it. Called with
// hub locked.
func (c *client) push(msg []byte) {
	if c.dead {
		return
	}
	select {
	case c.send <- msg:
	default:
	}
}

// cutOff ends a client's connection from this side, after msg (if any) tells
// it why: whoever lost access must stop hearing the canvas even if their
// browser ignores the message. Called with hub locked.
func (c *client) cutOff(msg []byte) {
	if c.dead {
		return
	}
	if msg != nil {
		c.push(msg)
	}
	c.dead = true
	close(c.quit)
}

// closeSockets ends every open tab of an account: signed out everywhere,
// disabled or deleted. The tabs reconnect as whoever their cookie says.
func closeSockets(uid string) {
	if isGuest(uid) {
		return
	}
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.uid == uid {
			c.cutOff(nil)
		}
	}
}

func broadcast(msg []byte, canvas string) {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if canvas == "" || c.canvas == canvas {
			c.push(msg)
		}
	}
}

// broadcastBoard sends the whole board. A slow client skips the versions in
// between but always gets the last one. Called with mu held, so there is one
// sender at a time.
func broadcastBoard(cv *Canvas) {
	cv.rev++
	cv.hiddenNow() // before anyone gets the activity list
	msgs := cv.boards()
	hub.Lock()
	defer hub.Unlock()
	for id, c := range hub.clients {
		if c.canvas != cv.ID || c.dead {
			continue
		}
		msg, _ := msgs(id, c.role)
		select {
		case <-c.board:
		default:
		}
		c.board <- msg
	}
}

// boards makes the board message for a role once, however many tabs hold it,
// and says whether something is hidden from that role. Called with mu held.
// While a vote is open each person's own marks go in front of it.
func (cv *Canvas) boards() func(id, role string) (msg []byte, veiled bool) {
	cv.markRoles()
	veils, made := map[string]bool{}, map[string][]byte{}
	return func(id, role string) ([]byte, bool) {
		key := role
		if role == roleOwner || (cv.Hush[role] == 0 && cv.role(role) == nil && !strings.HasPrefix(role, "r-")) {
			key = "" // the whole board, the same for all of these
		}
		if made[key] == nil {
			v := cv.veilFor(role)
			veils[key] = v != nil
			made[key] = []byte(`{"v":` + strconv.FormatInt(cv.rev, 10) + `,"board":` + string(cv.boardFor(role, v)) + `}`)
		}
		if own := cv.Board.votesOf(id); own != "" {
			return append([]byte("{"+own), made[key][1:]...), veils[key]
		}
		return made[key], veils[key]
	}
}

// reveal sends everyone the board and channels again after what they may see
// changed. Called with mu held.
func (cv *Canvas) reveal() {
	cv.quietCall()
	broadcastBoard(cv)
	cv.chatRefresh()
}

// broadcastCards sends only the cards a drag or typing touched, not the whole
// board. Boards and patches carry a growing number (v), so a browser drops a
// patch older than the board it has; one too slow for the patches gets the
// whole board instead, and so does one that something is hidden from: a card
// may have moved into or out of its sight. Called with mu held.
func broadcastCards(cv *Canvas, cards []*Card) {
	cv.rev++
	if len(cards) == 0 {
		return
	}
	raw, _ := json.Marshal(cards)
	msg := []byte(`{"v":` + strconv.FormatInt(cv.rev, 10) + `,"patch":` + string(raw) + `}`)
	msgs, veils := cv.boards(), map[string]bool{}
	for _, r := range cv.rolesHere() {
		veils[r] = cv.veilFor(r) != nil
	}
	hub.Lock()
	defer hub.Unlock()
	for id, c := range hub.clients {
		if c.canvas != cv.ID || c.dead {
			continue
		}
		if c.patches && !veils[c.role] && len(c.board) == 0 && len(c.send) < cap(c.send)-8 { // no older board waiting, and room left for messages that come only once
			c.push(msg)
			continue
		}
		whole, _ := msgs(id, c.role)
		select {
		case <-c.board:
		default:
		}
		c.board <- whole
	}
}

// touched lists the cards a frequent command can change, or false when it may
// change more than that.
func touched(b *BoardState, m Command) (map[string]bool, bool) {
	ids := map[string]bool{m.ID: true}
	switch {
	case m.Type == "move":
		if c := b.card(m.ID); c != nil && c.Kind == "section" {
			if m.IDs == nil {
				return nil, false
			}
			for _, id := range m.IDs {
				ids[id] = true
			}
		}
		return ids, true
	case m.Type == "write" || m.Type == "resize":
		return ids, true
	case m.Type == "batch" && (m.Col == "move" || m.Col == "flow"):
		for _, mv := range m.Moves {
			ids[mv.ID] = true
		}
		return ids, true
	}
	return nil, false
}

// broadcastList sends each tab its own canvas list (and its role, which may
// have changed). One that may no longer be on its canvas is cut off. Called
// with mu held.
func broadcastList() {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.dead {
			continue
		}
		msg := map[string]any{"canvases": canvasList(c.uid, c.canvas)}
		if cv := findCanvas(c.canvas); cv != nil {
			c.role = roleOf(cv, c.uid)
			if c.role == "" {
				c.cutOff(noAccessMsg(c.uid, true))
				continue
			}
			cv.roleInfo(msg, c.role)
			if c.role == roleOwner {
				msg["access"] = accessInfo(cv)
			}
		}
		c.push(marshal(msg))
	}
}

// noAccessMsg tells a tab it may not be on a canvas; an account is offered
// its own canvas instead. Called with mu held.
func noAccessMsg(uid string, known bool) []byte {
	msg := map[string]any{"noAccess": true, "known": known}
	if !isGuest(uid) {
		msg["home"] = homeCanvas(uid).ID
	}
	return marshal(msg)
}

// broadcastComponents sends each tab the components of its own account.
func broadcastComponents() {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		c.push(marshal(map[string]any{"components": componentsOf(c.uid)}))
	}
}

// clientOf is the tab's account and role. Called with mu held.
func clientOf(id string) (uid, role string) {
	hub.Lock()
	defer hub.Unlock()
	if c := hub.clients[id]; c != nil {
		if c.dead { // on its way out: nothing it still sends counts
			return c.uid, ""
		}
		return c.uid, c.role
	}
	return "", ""
}

// accessInfo is what the owner sees in the share window. Called with mu held.
func accessInfo(cv *Canvas) map[string]any {
	type member struct {
		ID     string `json:"id"`
		Name   string `json:"name"`
		Email  string `json:"email,omitempty"`
		Avatar string `json:"avatar,omitempty"`
		Role   string `json:"role"`
	}
	ms := []member{}
	for uid, r := range cv.Members {
		n := userCard(uid)
		ms = append(ms, member{uid, n.Name, n.Email, n.Avatar, cv.asRole(r)})
	}
	sort.Slice(ms, func(i, j int) bool { return ms[i].Name < ms[j].Name })
	return map[string]any{"linkRole": cv.asLinkRole(cv.LinkRole), "guests": cv.Guests, "members": ms, "roles": cv.Roles, "perms": perms}
}

// rolesHere lists the roles of the tabs open on a canvas. Called with mu held.
func (cv *Canvas) rolesHere() []string {
	hub.Lock()
	defer hub.Unlock()
	var out []string
	for _, c := range hub.clients {
		if c.canvas == cv.ID && !slices.Contains(out, c.role) {
			out = append(out, c.role)
		}
	}
	return out
}

// tame keeps places and sizes within the canvas: a number too large to add to
// would leave a board that cannot be saved.
func (m *Command) tame() {
	for _, n := range []*float64{&m.X, &m.Y, &m.W, &m.H} {
		*n = clampF(*n, -maxPlace, maxPlace)
	}
	for i := range m.Moves {
		m.Moves[i].X, m.Moves[i].Y = clampF(m.Moves[i].X, -maxPlace, maxPlace), clampF(m.Moves[i].Y, -maxPlace, maxPlace)
	}
}

const maxPlace = 1e7

func publish(id, canvas string, m Command) {
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(canvas)
	if cv == nil {
		return
	}
	m.tame()
	uid, role := clientOf(id)
	perm := permFor(m)
	if m.Type != "leave" && (role == "" || (perm != "" && !cv.can(role, perm))) {
		if m.Type != "pointer" {
			sendTo(id, marshal(map[string]string{"denied": m.Type}))
		}
		return
	}
	switch m.Type { // watching someone's screen changes nothing on the board
	case "follow":
		if cv.follow(id, m.To) {
			broadcastBoard(cv)
		}
		return
	case "view":
		cv.showView(id, m)
		return
	}
	if m.Type != "leave" && m.Type != "pointer" && m.Type != "rtc" {
		if v := cv.veilFor(role); v != nil {
			if v.refuses(cv.Board, m) {
				sendTo(id, marshal(map[string]string{"denied": m.Type}))
				return
			}
			v.settlePage(cv.Board, cv.Board.People[id])
		}
	}
	if roleCommand(id, role, cv, m) || designCommand(id, role, cv, m) {
		return
	}
	var was map[string][]string // what is hidden from whom before this command
	if m.Type != "pointer" && m.Type != "rtc" {
		was = cv.hiddenNow()
		cv.guard(role, cv.veilFor(role), was, &m)
	}
	owner := role == roleOwner
	// Canvas commands act on the canvas this tab is on, which it was let into.
	switch m.Type {
	case "canvasCreate":
		if isGuest(uid) {
			sendTo(id, marshal(map[string]string{"denied": m.Type}))
			return
		}
		c := newCanvas(m.Name, uid)
		scheduleSave()
		broadcastList()
		sendTo(id, marshal(map[string]string{"created": c.ID}))
		return
	case "canvasRename":
		if isGuest(uid) { // an editor account may rename, a guest may not
			sendTo(id, marshal(map[string]string{"denied": m.Type}))
			return
		}
		cv.Name = cleanName(m.Name, cv.Name)
		scheduleSave()
		broadcastList()
		return
	case "canvasAccess": // owner: Item = guests (off, view, edit), Name = link role
		if !owner {
			return
		}
		if m.Item == "off" || m.Item == roleView || m.Item == roleEdit {
			cv.Guests = m.Item
		}
		if m.Name != "" {
			cv.LinkRole = cv.asLinkRole(m.Name)
		}
		scheduleSave()
		kickGuests(cv)
		broadcastList()
		cv.reveal()
		return
	case "memberRole": // owner: ID = account, Item = view, edit or remove
		if !owner {
			return
		}
		if _, ok := cv.Members[m.ID]; !ok {
			return
		}
		if m.Item == "remove" {
			delete(cv.Members, m.ID)
			delete(cv.Left, m.ID)
			hub.Lock()
			for _, c := range hub.clients {
				if c.canvas == cv.ID && c.uid == m.ID {
					c.cutOff(marshal(map[string]string{"gone": cv.ID, "to": homeCanvas(m.ID).ID, "why": "removed"}))
				}
			}
			hub.Unlock()
		} else {
			cv.Members[m.ID] = cv.asRole(m.Item)
		}
		scheduleSave()
		broadcastList()
		cv.dropLeases()
		cv.reveal()
		return
	case "canvasLeave": // a member takes a shared canvas out of their list
		if owner || isGuest(uid) {
			return
		}
		cv.leave(uid)
		scheduleSave()
		sendTo(id, marshal(map[string]string{"gone": cv.ID, "to": homeCanvas(uid).ID, "why": "left"}))
		broadcastList()
		return
	case "canvasLock":
		if !owner {
			return
		}
		if len(m.Password) > 72 || setPassword(cv, m.Password) != nil {
			return
		}
		scheduleSave()
		broadcastList()
		// Everyone here is already in; give them the new token so a reconnect works.
		broadcast(marshal(map[string]any{"token": canvasToken(cv), "canvas": cv.ID, "locked": cv.PassHash != ""}), cv.ID)
		return
	case "canvasDelete":
		// Only the canvas the command names, so a stale tab cannot delete
		// whatever canvas it happens to be on; a copy is kept in backups.
		if !owner || m.ID != cv.ID {
			return
		}
		backupNow("del")
		removeCanvas(cv, "")
		scheduleSave()
		broadcastList()
		return
	}

	if aiCommand(uid, role, cv, m) {
		return
	}
	if m.Type == "look" {
		cv.look(id, m)
		return
	}
	if m.Type == "emote" {
		cv.emote(id, m)
		return
	}
	if strings.HasPrefix(m.Type, "chat") && chatCommand(id, uid, role, cv, m) {
		return
	}
	if handled, changed := componentCommand(id, uid, cv, m); handled {
		if changed != nil {
			cv.hushed(was)
			scheduleSave()
			broadcastComponents()
			for _, c := range changed {
				broadcastBoard(c)
			}
			broadcastList()
		}
		return
	}

	if m.Type == "voiceJoin" && !cv.mayTalkIn(role, m.Col) {
		return
	}
	if m.Type == "rtc" { // voice signalling: only between two people in the call
		from, to := cv.Board.People[id], cv.Board.People[m.To]
		if cv.can(role, "voice") && from != nil && to != nil && from.Voice && to.Voice && from.Room == to.Room && len(m.Signal) < 64<<10 {
			sendTo(m.To, marshal(map[string]any{"rtc": id, "signal": m.Signal}))
		}
		return
	}

	if m.Type == "undo" || m.Type == "redo" {
		if cv.undoRedo(id, m.Type == "redo") {
			scheduleSave()
			broadcastBoard(cv)
			broadcastList()
		} else {
			sendTo(id, marshal(map[string]string{"nothing": m.Type}))
		}
		return
	}

	b := cv.Board
	if ids, ok := touched(b, m); ok { // dragging and typing: many times a second, few cards
		before := takeSnapshotOf(b, ids)
		if !b.apply(id, m) {
			return
		}
		cv.hushed(was)
		cv.record(id, m, before, takeSnapshotOf(b, ids))
		scheduleSave()
		var cards []*Card
		for _, c := range b.Cards {
			if ids[c.ID] {
				cards = append(cards, c)
			}
		}
		broadcastCards(cv, cards)
		return
	}
	var before *snapshot
	if !noUndo[m.Type] {
		before = takeSnapshot(b)
	}
	changed := b.apply(id, m)
	if len(was) > 0 && changed {
		cv.hushed(was)
		cv.noteLost(was)
		for i, c := range b.Cards {
			switch {
			case m.Type == "breakdown" && i == len(b.Cards)-1: // the steps of a hidden card
				cv.stayHidden(c, was[m.ID])
			case m.Type == "delete" || (m.Type == "batch" && m.Col == "delete"): // a hidden section is gone, not what lay in it
				cv.stayHidden(c, was[c.ID])
			}
		}
	}
	if changed && before != nil {
		cv.record(id, m, before, takeSnapshot(b))
		if !isAgent(id) { // what an AI does is counted as calls (mcp.go)
			statCount(uid, feature(m), 1)
		}
	}
	if m.Type == "leave" {
		cv.forget(id)
		b.tidyCall()
	}
	if m.Type != "pointer" {
		if changed {
			scheduleSave()
		}
		broadcastBoard(cv)
		if m.Type == "join" || m.Type == "leave" || m.Type == "create" || m.Type == "delete" || m.Type == "dump" || (changed && len(m.Type) > 4 && strings.HasPrefix(m.Type, "page")) {
			broadcastList() // card and people counts and page names in the panel
		}
		return
	}
	p := b.People[id]
	if p == nil {
		return
	}
	pointers := map[string][]byte{}
	for _, r := range cv.rolesHere() {
		pointers[r] = marshal(map[string]any{"pointer": id, "peer": cv.veilFor(r).peer(p)})
	}
	hub.Lock()
	defer hub.Unlock()
	for key, c := range hub.clients {
		if _, joined := b.People[key]; key == id || !joined || c.canvas != canvas {
			continue
		}
		c.push(pointers[c.role])
	}
}

func disconnect(id, canvas string) {
	hub.Lock()
	_, ok := hub.clients[id]
	delete(hub.clients, id)
	hub.Unlock()
	if ok {
		publish(id, canvas, Command{Type: "leave"})
	}
}

func boardSocket(c *gin.Context) {
	release, ok := socketOpen(clientIP(c))
	if !ok {
		tooMany(c, time.Minute)
		return
	}
	defer release()
	conn, err := websocket.Accept(c.Writer, c.Request, &websocket.AcceptOptions{CompressionMode: websocket.CompressionNoContextTakeover, CompressionThreshold: 1024})
	if err != nil {
		return
	}
	defer conn.CloseNow()
	// messages per connection: cursor moves are frequent, floods are not
	msgs := &limiter{rate: 60, burst: 300, m: map[string]*bucket{}}
	dropped := 0
	conn.SetReadLimit(1 << 20)
	id := randomID()
	user := currentUser(c)
	uid := guestID(c)
	if user != nil {
		uid = user.ID
	}

	mu.Lock()
	if speak(uid, pageLang(c)) { // its samples, in the language it uses now
		scheduleSave()
	}
	cv := findCanvas(c.Query("canvas"))
	if cv == nil || roleOf(cv, uid) == "" {
		if isGuest(uid) { // a guest needs a link to a canvas that lets guests in
			msg := noAccessMsg(uid, cv != nil && !closedToLinks(cv))
			mu.Unlock()
			wctx, done := context.WithTimeout(c.Request.Context(), 5*time.Second)
			conn.Write(wctx, websocket.MessageText, msg)
			done()
			conn.Close(4003, "no access")
			return
		}
		if cv != nil { // an account opened a canvas that is not open to it: say so, offer its own
			msg := noAccessMsg(uid, !closedToLinks(cv))
			scheduleSave()
			mu.Unlock()
			wctx, done := context.WithTimeout(c.Request.Context(), 5*time.Second)
			conn.Write(wctx, websocket.MessageText, msg)
			done()
			conn.Close(4003, "no access")
			return
		}
		cv = homeCanvas(uid)
		scheduleSave()
	}
	if !canEnter(cv, c.Query("token"), uid) {
		msg := marshal(map[string]any{"locked": cv.ID, "name": cv.Name, "canvases": canvasList(uid, cv.ID)})
		mu.Unlock()
		wctx, done := context.WithTimeout(c.Request.Context(), 5*time.Second)
		conn.Write(wctx, websocket.MessageText, msg)
		done()
		conn.Close(4001, "locked")
		return
	}
	if remember(cv, uid) {
		scheduleSave()
	}
	canvas, role := cv.ID, roleOf(cv, uid)
	extra := trialInfo(cv, uid)
	if extra != "" && cv.Expires != 0 {
		cv.Expires = 0 // its guest is back: it stays while open
		scheduleSave()
	}
	if role == roleOwner {
		extra += `,"access":` + string(marshal(accessInfo(cv)))
	}
	if user != nil {
		if mine, team := supportNews(uid, user.Admin); mine+team > 0 {
			extra += `,"supportNews":[` + strconv.Itoa(mine) + `,` + strconv.Itoa(team) + `]`
		}
	}
	extra += `,"chat":` + string(marshal(cv.chatView(uid, role)))
	info := map[string]any{}
	cv.roleInfo(info, role)
	extra += "," + strings.TrimSuffix(strings.TrimPrefix(string(marshal(info)), "{"), "}")
	hello := []byte(`{"id":"` + id + `","canvas":"` + canvas + `","v":` + strconv.FormatInt(cv.rev, 10) + extra + `,"board":` + string(cv.boardFor(role, cv.veilFor(role))) + `,"canvases":` + string(marshal(canvasList(uid, canvas))) + `,"components":` + string(marshal(componentsOf(uid))) + `}`)
	cl := newClient(canvas, uid, role)
	cl.patches = c.Query("patch") == "1"
	hub.Lock()
	hub.clients[id] = cl
	hub.Unlock()
	if uid != "" {
		broadcastList() // the owner's share window shows the newcomer
	}
	mu.Unlock()

	ctx, cancel := context.WithCancel(c.Request.Context())
	defer cancel()
	defer disconnect(id, canvas)

	go func() {
		defer cancel()
		write := func(msg []byte) bool {
			wctx, done := context.WithTimeout(ctx, 10*time.Second)
			defer done()
			return conn.Write(wctx, websocket.MessageText, msg) == nil
		}
		// a board queued before a message goes out before it
		board := func() bool {
			select {
			case msg := <-cl.board:
				return write(msg)
			default:
				return true
			}
		}
		if !write(hello) {
			return
		}
		for {
			select {
			case <-ctx.Done():
				return
			case msg := <-cl.board:
				if !write(msg) {
					return
				}
			case msg := <-cl.send:
				if !board() || !write(msg) {
					return
				}
			case <-cl.quit: // the reason is queued already
				for {
					select {
					case msg := <-cl.send:
						if !write(msg) {
							return
						}
					default:
						conn.Close(websocket.StatusNormalClosure, "bye")
						return
					}
				}
			}
		}
	}()

	who, from, minute := guestCode(c, uid, time.Now()), country(c), int64(0)
	for {
		rctx, done := context.WithTimeout(ctx, 150*time.Second) // idle limit; clients ping every 30 s
		_, data, err := conn.Read(rctx)
		done()
		if err != nil {
			return
		}
		if ok, _ := msgs.allow(""); !ok {
			if dropped++; dropped > 600 { // a client that keeps flooding is cut off
				conn.Close(websocket.StatusPolicyViolation, "rate limit")
				return
			}
			continue
		}
		var m Command
		if json.Unmarshal(data, &m) != nil {
			continue
		}
		if m.Type == "canvasCreate" {
			if ok, _ := limitCanvas.allow(uid); !ok {
				continue
			}
		}
		if m.Type == "canvasLock" { // hashing a password is slow on purpose, and holds every canvas up
			if ok, _ := limitAuth.allow(clientIP(c)); !ok {
				continue
			}
		}
		switch m.Type {
		case "ping": // answered, so the browser can tell a dead connection from a quiet one
			hub.Lock()
			cl.push([]byte(`{"pong":true}`))
			hub.Unlock()
		case "disconnect":
			return
		default:
			hub.Lock()
			cl.used = nowMs()
			hub.Unlock()
			if at := time.Now(); at.Unix()/60 != minute {
				if minute != 0 && at.Unix()/86400 != minute/1440 { // a new day, a new code
					who = guestCode(c, uid, at)
				}
				minute = at.Unix() / 60
				statActive(uid, who, from, at)
			}
			if m.Type == "join" {
				m.Key = chatKey(cv, uid)
			}
			if m.Type == "join" && user != nil { // an account's name cannot be changed here
				me := userCard(user.ID)
				m.Name, m.Verified, m.Avatar = me.Name, true, me.Avatar
			}
			designReady(canvas, m)
			publish(id, canvas, m)
		}
	}
}

// unlockCanvas checks a canvas password and hands out the access token.
func unlockCanvas(c *gin.Context) {
	var req struct {
		Password string `json:"password"`
	}
	if c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	uid := userID(c)
	mu.Lock()
	cv := findCanvas(c.Param("id"))
	var hash string
	if cv != nil && roleOf(cv, uid) == "" {
		cv = nil // no password oracle for canvases this person may not enter anyway
	}
	if cv != nil {
		hash = cv.PassHash
	}
	mu.Unlock()
	if cv == nil {
		c.JSON(404, gin.H{"error": "Canvas bulunamadı"})
		return
	}
	// bcrypt is slow on purpose; check outside the lock against the hash read above.
	probe := &Canvas{PassHash: hash}
	if !checkPassword(probe, req.Password) {
		time.Sleep(400 * time.Millisecond)
		c.JSON(403, gin.H{"error": "Şifre yanlış"})
		return
	}
	mu.Lock()
	token := canvasToken(cv)
	mu.Unlock()
	c.JSON(200, gin.H{"token": token})
}

// kickGuests closes the tabs of guests, and of accounts that are not members,
// on a canvas that no longer lets them in. Called with mu held.
func kickGuests(cv *Canvas) {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.canvas != cv.ID || c.uid == cv.Owner {
			continue
		}
		if _, member := cv.Members[c.uid]; !isGuest(c.uid) && (member || cv.LinkRole != "off") {
			continue
		}
		if !isGuest(c.uid) || cv.Guests == "off" {
			c.cutOff(noAccessMsg(c.uid, true))
		}
	}
}

// removeCanvas takes the canvas out of the list and sends everyone on it to a
// canvas of their own (a guest, or the account named gone, to none). Called
// with mu held; the caller saves.
func removeCanvas(cv *Canvas, gone string) {
	keep := []*Canvas{}
	for _, c := range canvases {
		if c != cv {
			keep = append(keep, c)
		}
	}
	canvases = keep
	hub.Lock()
	var here []*client
	for _, c := range hub.clients {
		if c.canvas == cv.ID {
			here = append(here, c)
		}
	}
	hub.Unlock()
	for _, c := range here {
		to := ""
		if !isGuest(c.uid) && c.uid != gone {
			to = homeCanvas(c.uid).ID
		}
		hub.Lock()
		c.cutOff(marshal(map[string]string{"gone": cv.ID, "to": to}))
		hub.Unlock()
	}
}
