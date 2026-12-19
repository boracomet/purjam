package main

import (
	"testing"
	"time"
)

func TestTrialSweep(t *testing.T) {
	mu.Lock()
	saved := canvases
	canvases = nil
	mine := newCanvas("Deneme canvası", "g:a")
	open := newCanvas("Deneme canvası", "g:b")
	acct := newCanvas("Hesap", "u1")
	mu.Unlock()
	defer func() { mu.Lock(); canvases = saved; mu.Unlock() }()

	hub.Lock()
	hub.clients["x"] = &client{send: make(chan []byte, 4), canvas: open.ID, uid: "g:b"}
	hub.Unlock()
	defer func() { hub.Lock(); delete(hub.clients, "x"); hub.Unlock() }()

	now := time.Now()
	sweepOnce(now) // left: clock starts; open: kept
	if mine.Expires == 0 || open.Expires != 0 {
		t.Fatalf("after first sweep: mine=%d open=%d", mine.Expires, open.Expires)
	}
	sweepOnce(now.Add(59 * time.Minute))
	if findCanvas(mine.ID) == nil {
		t.Fatal("deleted before the hour was up")
	}
	sweepOnce(now.Add(61 * time.Minute))
	if findCanvas(mine.ID) != nil {
		t.Fatal("not deleted an hour after leaving")
	}
	if findCanvas(open.ID) == nil || findCanvas(acct.ID) == nil {
		t.Fatal("deleted a canvas that is open or belongs to an account")
	}
}
