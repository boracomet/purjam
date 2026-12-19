package main

import (
	"context"
	"encoding/json"
	"sync"
	"time"
	"unicode/utf8"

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

func broadcastList() {
	broadcast(marshal(map[string]any{"canvases": canvasList()}), "")
}

func publish(id, canvas string, m Command) {
	mu.Lock()
	defer mu.Unlock()
	cv := findCanvas(canvas)
	if cv == nil {
		return
	}
	// Canvas commands act on the canvas this tab is on, which it was let into.
	switch m.Type {
	case "canvasCreate":
		c := newCanvas(m.Name)
		scheduleSave()
		broadcastList()
		sendTo(id, marshal(map[string]string{"created": c.ID}))
		return
	case "canvasRename":
		cv.Name = cleanName(m.Name, cv.Name)
		scheduleSave()
		broadcastList()
		return
	case "canvasLock":
		if utf8.RuneCountInString(m.Password) > 200 || setPassword(cv, m.Password) != nil {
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
		if len(canvases) < 2 || m.ID != cv.ID {
			return
		}
		backupNow("del")
		keep := []*Canvas{}
		for _, c := range canvases {
			if c != cv {
				keep = append(keep, c)
			}
		}
		canvases = keep
		scheduleSave()
		broadcast(marshal(map[string]string{"gone": cv.ID, "to": canvases[0].ID}), cv.ID)
		broadcastList()
		return
	}

	if handled, changed := componentCommand(id, cv, m); handled {
		if changed != nil {
			scheduleSave()
			broadcast(marshal(map[string]any{"components": components}), "")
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
	conn, err := websocket.Accept(c.Writer, c.Request, nil)
	if err != nil {
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(1 << 20)
	id := randomID()
	user := currentUser(c)

	mu.Lock()
	cv := findCanvas(c.Query("canvas"))
	if cv == nil {
		cv = canvases[0]
	}
	if !canEnter(cv, c.Query("token")) {
		msg := marshal(map[string]any{"locked": cv.ID, "name": cv.Name, "canvases": canvasList()})
		mu.Unlock()
		wctx, done := context.WithTimeout(c.Request.Context(), 5*time.Second)
		conn.Write(wctx, websocket.MessageText, msg)
		done()
		conn.Close(4001, "locked")
		return
	}
	canvas := cv.ID
	hello := []byte(`{"id":"` + id + `","canvas":"` + canvas + `","board":` + string(cv.Board.json()) + `,"canvases":` + string(marshal(canvasList())) + `,"components":` + string(marshal(components)) + `}`)
	mu.Unlock()
	cl := &client{send: make(chan []byte, 64), canvas: canvas}
	hub.Lock()
	hub.clients[id] = cl
	hub.Unlock()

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
		var m Command
		if json.Unmarshal(data, &m) != nil {
			continue
		}
		switch m.Type {
		case "ping":
		case "disconnect":
			return
		default:
			if m.Type == "join" && user != nil { // an account's name cannot be changed here
				m.Name, m.Verified = user.Name, true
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
	mu.Lock()
	cv := findCanvas(c.Param("id"))
	var hash string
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
