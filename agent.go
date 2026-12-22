package main

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"sync"
	"time"
)

// An agent is someone's AI at work on a canvas. It sits in the hub like a
// browser tab: the same commands, the same permissions, the same undo. So
// everyone there sees it arrive, sees its cursor go from card to card with a
// word on what it is doing, and sees the cards appear one by one. When no one
// is looking it does not dawdle.

type agent struct {
	id     string // the same for a key on a canvas, so its undo outlives a pause
	key    string
	uid    string
	canvas string
	name   string
	cl     *client
	run    sync.Mutex // one tool call at a time

	mu      sync.Mutex
	last    time.Time
	stopped time.Time // the person pressed stop
	// the tool call under way
	ctx   context.Context // gone when the AI hung up
	group string
	step  time.Duration
	say   string
	did   map[string]int
	box   [4]float64
	page  string
}

var (
	agentsMu sync.Mutex
	agents   = map[string]*agent{}
)

const (
	agentIdle = 3 * time.Minute // then it leaves the canvas
	agentHold = 90 * time.Second
)

var errStopped = errors.New("The person pressed Stop on the canvas. Do not go on: ask them what they want changed first.")

func isAgent(id string) bool { return strings.HasPrefix(id, "ai-") }

// agentOn gives this key's agent on a canvas, joining if it is not there.
// The caller has checked that the key may be there.
func agentOn(k *AIKey, cv *Canvas) *agent {
	id := "ai-" + k.ID[:8] + "-" + cv.ID
	agentsMu.Lock()
	defer agentsMu.Unlock()
	if a := agents[id]; a != nil {
		hub.Lock()
		here := hub.clients[id] == a.cl && !a.cl.dead
		hub.Unlock()
		if here {
			a.touch()
			return a
		}
		delete(agents, id)
	}
	a := &agent{id: id, key: k.ID, uid: k.User, canvas: cv.ID, name: k.Name, last: time.Now()}
	first, _, _ := strings.Cut(userCard(k.User).Name, " ")
	mu.Lock()
	role := roleOf(cv, k.User)
	a.cl = newClient(cv.ID, k.User, role)
	key := chatKey(cv, "ai:"+k.ID)
	page := ""
	for _, p := range cv.Board.People { // on the page its person is looking at
		if p.Key == chatKey(cv, k.User) {
			page = p.Page
		}
	}
	mu.Unlock()
	hub.Lock()
	hub.clients[id] = a.cl
	hub.Unlock()
	agents[id] = a
	publish(id, cv.ID, Command{Type: "join", Name: cut(a.name, 20) + " · " + cut(first, 8), Color: 0, Verified: true, Key: key, AI: true})
	if page != "" {
		publish(id, cv.ID, Command{Type: "page", ID: page})
	}
	return a
}

func (a *agent) touch() { a.mu.Lock(); a.last = time.Now(); a.mu.Unlock() }

func (a *agent) leave() {
	agentsMu.Lock()
	if agents[a.id] == a {
		delete(agents, a.id)
	}
	agentsMu.Unlock()
	disconnect(a.id, a.canvas)
	time.AfterFunc(30*time.Minute, func() { // long enough to take back what it did
		agentsMu.Lock()
		_, back := agents[a.id]
		agentsMu.Unlock()
		mu.Lock()
		defer mu.Unlock()
		if cv := findCanvas(a.canvas); cv != nil && !back {
			delete(cv.undo, a.id)
		}
	})
}

// endAgents sends a key's agents away: it was revoked.
func endAgents(key string) {
	agentsMu.Lock()
	out := []*agent{}
	for _, a := range agents {
		if a.key == key {
			out = append(out, a)
		}
	}
	agentsMu.Unlock()
	for _, a := range out {
		a.stop()
		a.leave()
	}
}

func init() {
	go func() {
		for range time.Tick(20 * time.Second) {
			agentsMu.Lock()
			out := []*agent{}
			for _, a := range agents {
				a.mu.Lock()
				if a.group == "" && time.Since(a.last) > agentIdle {
					out = append(out, a)
				}
				a.mu.Unlock()
			}
			agentsMu.Unlock()
			for _, a := range out {
				a.leave()
			}
		}
	}()
}

func (a *agent) stop() { a.mu.Lock(); a.stopped = time.Now(); a.mu.Unlock() }

func (a *agent) halted() bool {
	a.mu.Lock()
	defer a.mu.Unlock()
	return time.Since(a.stopped) < agentHold
}

// watched reports whether a person has the canvas open.
func watched(canvas string) bool {
	hub.Lock()
	defer hub.Unlock()
	for id, c := range hub.clients {
		if c.canvas == canvas && !c.dead && !isAgent(id) {
			return true
		}
	}
	return false
}

// tell reaches everyone on the canvas, and the agent's own person wherever
// they are in the app.
func (a *agent) tell(v map[string]any) {
	mu.Lock()
	cv := findCanvas(a.canvas)
	if cv == nil {
		mu.Unlock()
		return
	}
	blind := map[string]bool{} // roles that something is hidden from hear only that it is at work
	for _, r := range cv.rolesHere() {
		blind[r] = cv.veilFor(r) != nil
	}
	v["from"], v["name"], v["canvas"], v["canvasName"] = a.id, a.name, a.canvas, cv.Name
	theirs := marshal(v)
	v["mine"] = true
	mine := marshal(v)
	mu.Unlock()
	hub.Lock()
	defer hub.Unlock()
	for id, c := range hub.clients {
		if isAgent(id) {
			continue
		}
		if c.uid == a.uid {
			c.push(mine)
		} else if c.canvas == a.canvas && !blind[c.role] {
			c.push(theirs)
		}
	}
}

// begin starts a tool call that will take about n steps.
func (a *agent) begin(say string, n int) error {
	if a.halted() {
		return errStopped
	}
	step := time.Duration(0)
	if watched(a.canvas) {
		step = min(450*time.Millisecond, max(50*time.Millisecond, 9*time.Second/time.Duration(max(n, 1))))
	}
	a.mu.Lock()
	a.group, a.step, a.say, a.did, a.box, a.page = randomID(), step, cut(strings.TrimSpace(say), 90), map[string]int{}, [4]float64{}, ""
	a.last = time.Now()
	a.mu.Unlock()
	a.tell(map[string]any{"ai": "start", "say": a.say, "steps": n})
	return nil
}

func (a *agent) end() {
	mu.Lock()
	if cv := findCanvas(a.canvas); cv != nil {
		if p := cv.Board.People[a.id]; p != nil {
			a.page = cv.Board.pageFor(a.id)
			if n := a.did["add"] + a.did["edit"] + a.did["move"] + a.did["delete"]; n > 0 {
				cv.Board.note(p.Name, plural(n), "canvası düzenledi")
				scheduleSave()
				broadcastBoard(cv)
			}
		}
	}
	mu.Unlock()
	a.point(a.box[2]+30, a.box[1], "")
	a.mu.Lock()
	a.group = ""
	a.last = time.Now()
	did, box := a.did, a.box
	a.mu.Unlock()
	a.tell(map[string]any{"ai": "end", "did": did, "say": a.say, "page": a.page, "x": box[0], "y": box[1], "w": box[2] - box[0], "h": box[3] - box[1]})
}

func (a *agent) point(x, y float64, say string) {
	publish(a.id, a.canvas, Command{Type: "pointer", X: x, Y: y, Name: say})
}

func (a *agent) denied() bool {
	no := false
	for {
		select {
		case raw := <-a.cl.send:
			var m struct {
				Denied string `json:"denied"`
			}
			if json.Unmarshal(raw, &m) == nil && m.Denied != "" {
				no = true
			}
		default:
			return no
		}
	}
}

// do runs one command, as if this agent had clicked it.
func (a *agent) do(m Command) error {
	if a.halted() {
		return errStopped
	}
	hub.Lock()
	dead := a.cl.dead || hub.clients[a.id] != a.cl
	hub.Unlock()
	if dead {
		return errors.New("Access to this canvas has ended.")
	}
	a.denied() // what is left from before
	m.Group = a.group
	publish(a.id, a.canvas, m)
	if a.denied() {
		return errors.New("This person's role on the canvas does not allow that (" + m.Type + ").")
	}
	return nil
}

// act shows one step: the cursor goes there, the thing happens, the page
// draws it in.
func (a *agent) act(kind, card string, x, y, w, h float64, m Command) error {
	if a.ctx != nil && a.ctx.Err() != nil {
		return a.ctx.Err()
	}
	if a.step > 0 {
		a.point(x+min(w, 260)*0.7, y+min(h, 200)*0.6, a.say)
		time.Sleep(a.step * 6 / 10)
	}
	if err := a.do(m); err != nil {
		return err
	}
	if a.did[kind]++; a.did["add"]+a.did["edit"]+a.did["move"]+a.did["delete"]+a.did["link"] == 1 {
		a.box = [4]float64{x, y, x + w, y + h}
	} else {
		a.box = [4]float64{min(a.box[0], x), min(a.box[1], y), max(a.box[2], x+w), max(a.box[3], y+h)}
	}
	if a.step > 0 {
		a.tell(map[string]any{"ai": kind, "card": card, "item": m.Item, "x": x, "y": y, "w": w, "h": h, "ms": a.step.Milliseconds()})
		time.Sleep(a.step * 4 / 10)
	}
	return nil
}

// aiCommand is what a person says to an agent: stop, or take its last step
// back. Its own person may, and the canvas's owner. Called with mu held.
func aiCommand(uid, role string, cv *Canvas, m Command) bool {
	if m.Type != "aiStop" && m.Type != "aiUndo" {
		return false
	}
	aiMu.Lock()
	mine := role == roleOwner
	for _, k := range aiKeys {
		mine = mine || (k.User == uid && !isGuest(uid) && m.ID == "ai-"+k.ID[:8]+"-"+cv.ID)
	}
	aiMu.Unlock()
	if !mine || !isAgent(m.ID) || !strings.HasSuffix(m.ID, "-"+cv.ID) {
		return true
	}
	if m.Type == "aiStop" {
		go func() { // agentsMu comes before mu
			agentsMu.Lock()
			a := agents[m.ID]
			agentsMu.Unlock()
			if a != nil {
				a.stop()
			}
		}()
		return true
	}
	if cv.can(role, "cards") && cv.undoAs(m.ID, role, false) {
		scheduleSave()
		broadcastBoard(cv)
	}
	return true
}
