package main

import (
	"context"
	"encoding/json"
	"sort"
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
	canvas string
	uid    string // "" for a guest
	role   string // on this canvas: owner, edit or view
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
		select {
		case c.send <- msg:
		default:
		}
	}
}

func broadcast(msg []byte, canvas string) {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if canvas != "" && c.canvas != canvas {
			continue
		}
		select {
		case c.send <- msg:
		default: // a slow client misses a frame
		}
	}
}

func broadcastBoard(cv *Canvas) {
	broadcast([]byte(`{"board":`+string(cv.Board.json())+`}`), cv.ID)
}

// broadcastList sends each tab its own canvas list (and its role, which may
// have changed). Called with mu held.
func broadcastList() {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		msg := map[string]any{"canvases": canvasList(c.uid, c.canvas)}
		if cv := findCanvas(c.canvas); cv != nil {
			c.role = roleOf(cv, c.uid)
			msg["role"] = c.role
			if c.role == roleOwner {
				msg["access"] = accessInfo(cv)
			}
		}
		select {
		case c.send <- marshal(msg):
		default:
		}
	}
}

// broadcastComponents sends each tab the components of its own account.
func broadcastComponents() {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		select {
		case c.send <- marshal(map[string]any{"components": componentsOf(c.uid)}):
		default:
		}
	}
}

// clientOf is the tab's account and role. Called with mu held.
func clientOf(id string) (uid, role string) {
	hub.Lock()
	defer hub.Unlock()
	if c := hub.clients[id]; c != nil {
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
		ms = append(ms, member{uid, n.Name, n.Email, n.Avatar, r})
	}
	sort.Slice(ms, func(i, j int) bool { return ms[i].Name < ms[j].Name })
	return map[string]any{"linkRole": linkRole(cv.LinkRole), "guests": cv.Guests, "members": ms}
}

// Viewers may look around, talk and comment, but not change the canvas.
var viewerOK = map[string]bool{
	"join": true, "leave": true, "pointer": true, "page": true, "rtc": true,
	"voiceJoin": true, "voiceLeave": true, "voiceMute": true, "callMove": true,
	"focusShare": true, "focusStop": true, "comment": true, "pin": true,
	"vote": true, "unvote": true, "stamp": true, "canvasCreate": true, "canvasLeave": true,
}

func publish(id, canvas string, m Command) {
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(canvas)
	if cv == nil {
		return
	}
	uid, role := clientOf(id)
	if m.Type != "leave" && (role == "" || (!canEditRole(role) && !viewerOK[m.Type])) {
		if m.Type != "pointer" {
			sendTo(id, marshal(map[string]string{"denied": m.Type}))
		}
		return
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
			cv.LinkRole = linkRole(m.Name)
		}
		scheduleSave()
		kickGuests(cv)
		broadcastList()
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
			hub.Lock()
			for _, c := range hub.clients {
				if c.canvas == cv.ID && c.uid == m.ID {
					select {
					case c.send <- marshal(map[string]string{"gone": cv.ID, "to": homeCanvas(m.ID).ID, "why": "removed"}):
					default:
					}
				}
			}
			hub.Unlock()
		} else {
			cv.Members[m.ID] = cleanRole(m.Item)
		}
		scheduleSave()
		broadcastList()
		return
	case "canvasLeave": // a member takes a shared canvas out of their list
		if owner || isGuest(uid) {
			return
		}
		delete(cv.Members, uid)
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

	if handled, changed := componentCommand(id, uid, cv, m); handled {
		if changed != nil {
			scheduleSave()
			broadcastComponents()
			for _, c := range changed {
				broadcastBoard(c)
			}
			broadcastList()
		}
		return
	}

	if m.Type == "rtc" { // voice signalling: only between two people in the call
		from, to := cv.Board.People[id], cv.Board.People[m.To]
		if from != nil && to != nil && from.Voice && to.Voice && len(m.Signal) < 64<<10 {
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
	var before *snapshot
	if !noUndo[m.Type] {
		before = takeSnapshot(b)
	}
	changed := b.apply(id, m)
	if changed && before != nil {
		cv.record(id, m, before, takeSnapshot(b))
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
		if m.Type == "join" || m.Type == "leave" || m.Type == "create" || m.Type == "delete" || m.Type == "dump" {
			broadcastList() // card and people counts in the sidebar
		}
		return
	}
	p := b.People[id]
	if p == nil {
		return
	}
	pointer := marshal(map[string]any{"pointer": id, "peer": p})
	hub.Lock()
	defer hub.Unlock()
	for key, c := range hub.clients {
		if _, joined := b.People[key]; key == id || !joined || c.canvas != canvas {
			continue
		}
		select {
		case c.send <- pointer:
		default:
		}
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
	conn, err := websocket.Accept(c.Writer, c.Request, nil)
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
	cv := findCanvas(c.Query("canvas"))
	if cv == nil || roleOf(cv, uid) == "" {
		if isGuest(uid) { // a guest needs a link to a canvas that lets guests in
			msg := marshal(map[string]any{"noAccess": true, "known": cv != nil && !closedToLinks(cv)})
			mu.Unlock()
			wctx, done := context.WithTimeout(c.Request.Context(), 5*time.Second)
			conn.Write(wctx, websocket.MessageText, msg)
			done()
			conn.Close(4003, "no access")
			return
		}
		if cv != nil { // an account opened a canvas that is not open to it: say so, offer its own
			home := homeCanvas(uid)
			scheduleSave()
			msg := marshal(map[string]any{"noAccess": true, "known": !closedToLinks(cv), "home": home.ID})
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
	hello := []byte(`{"id":"` + id + `","canvas":"` + canvas + `","role":"` + role + `"` + extra + `,"board":` + string(cv.Board.json()) + `,"canvases":` + string(marshal(canvasList(uid, canvas))) + `,"components":` + string(marshal(componentsOf(uid))) + `}`)
	cl := &client{send: make(chan []byte, 64), canvas: canvas, uid: uid, role: role}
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
		if conn.Write(ctx, websocket.MessageText, hello) != nil {
			return
		}
		for {
			select {
			case <-ctx.Done():
				return
			case msg := <-cl.send:
				wctx, done := context.WithTimeout(ctx, 10*time.Second)
				err := conn.Write(wctx, websocket.MessageText, msg)
				done()
				if err != nil {
					return
				}
			}
		}
	}()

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
		switch m.Type {
		case "ping":
		case "disconnect":
			return
		default:
			if m.Type == "join" && user != nil { // an account's name cannot be changed here
				m.Name, m.Verified, m.Avatar = user.Name, true, userCard(user.ID).Avatar
			}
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
			msg := map[string]any{"noAccess": true, "known": true}
			if !isGuest(c.uid) {
				msg["home"] = homeCanvas(c.uid).ID
			}
			select {
			case c.send <- marshal(msg):
			default:
			}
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
		select {
		case c.send <- marshal(map[string]string{"gone": cv.ID, "to": to}):
		default:
		}
	}
}
