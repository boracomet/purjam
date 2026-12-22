package main

import (
	"crypto/rand"
	"encoding/json"
	"log"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// All canvases are kept as one JSON document in the database (db.go). Saves are
// gathered, at most one a second, so a drag does not write on every frame. People and
// leases are not saved. A board.json from the single-board version becomes
// the first canvas.

var (
	dataDir   string
	saveMu    sync.Mutex
	saveTimer *time.Timer
	lastSaved string
)

const saveEvery = time.Second

type saved struct {
	Canvases   []*Canvas    `json:"canvases"`
	Components []*Component `json:"components"`
}

func tidyBoard(b *BoardState) *BoardState {
	if b == nil {
		return emptyBoard()
	}
	b.People = map[string]*Peer{}
	b.Call = nil
	if b.Cards == nil {
		b.Cards = []*Card{}
	}
	for _, c := range b.Cards {
		c.Owner = ""
		if c.Time < 0 {
			c.Time = -c.Time
		}
		if c.Done == nil {
			c.Done = []bool{}
		}
	}
	if b.Links == nil {
		b.Links = []*Link{}
	}
	if b.Route == nil {
		b.Route = []string{}
	}
	if b.Events == nil {
		b.Events = []Activity{}
	}
	return b
}

func loadData(dir string) {
	dataDir = dir
	if err := os.MkdirAll(dir, 0o755); err != nil {
		log.Fatal(err)
	}
	keyPath := filepath.Join(dir, "secret.key")
	if k, err := os.ReadFile(keyPath); err == nil && len(k) >= 32 {
		secret = k
	} else {
		secret = make([]byte, 32)
		rand.Read(secret)
		if err := os.WriteFile(keyPath, secret, 0o600); err != nil {
			log.Printf("anahtar kaydedilemedi: %v", err)
		}
	}

	openDB()
	if raw, ok := readStore("canvases", "canvases.json"); ok {
		var s saved
		if err := json.Unmarshal(raw, &s); err != nil {
			log.Fatalf("canvases.json bozuk: %v", err)
		}
		for _, c := range s.Canvases {
			c.Board = tidyBoard(c.Board)
			canvases = append(canvases, c)
		}
		components = s.Components
	} else if raw, err := os.ReadFile(filepath.Join(dir, "board.json")); err == nil {
		var b BoardState
		if json.Unmarshal(raw, &b) == nil {
			canvases = []*Canvas{{ID: randomID(), Name: sampleName(sampleMain, "tr"), Sample: sampleMain, Lang: "tr", Time: nowMs(), Board: tidyBoard(&b)}}
			log.Printf("board.json, \"Ana pano\" canvasına taşındı")
			saveNow()
		}
	}
	if components == nil {
		components = seedComponents()
	}
	if len(canvases) == 0 { // a fresh server: a short how-to board, then the examples (seedDemosOnce)
		canvases = []*Canvas{{ID: randomID(), Name: sampleName(sampleMain, "tr"), Sample: sampleMain, Lang: "tr", Time: nowMs(), Board: initialBoard()}}
	}
}

// scheduleSave is called with mu held.
func scheduleSave() {
	saveMu.Lock()
	defer saveMu.Unlock()
	if saveTimer != nil { // one is on its way; pushing it back would never save while people keep working
		return
	}
	saveTimer = time.AfterFunc(saveEvery, func() {
		saveMu.Lock()
		saveTimer = nil
		saveMu.Unlock()
		mu.Lock()
		defer mu.Unlock()
		saveNow()
	})
}

// saveNow is called with mu held (or before the server starts).
func saveNow() {
	out := saved{Components: components}
	for _, cv := range canvases {
		snap := *cv.Board
		snap.People = map[string]*Peer{}
		snap.Call = nil
		cards := make([]*Card, len(cv.Board.Cards))
		for i, c := range cv.Board.Cards {
			cp := *c
			cp.Owner = ""
			cards[i] = &cp
		}
		snap.Cards = cards
		c := *cv
		c.Board = &snap
		out.Canvases = append(out.Canvases, &c)
	}
	raw, err := json.Marshal(&out)
	if err != nil {
		log.Printf("kaydedilemedi: %v", err)
		return
	}
	if string(raw) == lastSaved {
		return
	}
	if dbPut("canvases", raw) == nil {
		lastSaved = string(raw)
	}
}
