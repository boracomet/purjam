package main

import "testing"

// A canvas whose owner's account was deleted opens for nobody through its link.
func TestOrphanedCanvasClosed(t *testing.T) {
	cardMu.Lock()
	userCards = map[string]User{"u1": {ID: "u1"}}
	cardMu.Unlock()
	live := &Canvas{Owner: "u1", Guests: roleEdit}
	gone := &Canvas{Owner: "u2", Guests: roleEdit}
	trial := &Canvas{Owner: "g:abc"}
	if roleOf(live, "") != roleEdit || roleOf(live, "u1") != roleOwner {
		t.Fatal("live canvas should stay open")
	}
	if roleOf(gone, "") != "" || roleOf(gone, "u1") != "" || roleOf(gone, "u2") != "" {
		t.Fatal("orphaned canvas should be closed")
	}
	if roleOf(trial, "g:abc") != roleOwner {
		t.Fatal("guest trial canvas should stay with its guest")
	}
	if roleOf(trial, "g:other") != "" || roleOf(trial, "u1") != "" || roleOf(trial, "") != "" {
		t.Fatal("guest trial canvas should be closed to everyone else")
	}
}
