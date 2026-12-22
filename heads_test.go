package main

import (
	"encoding/json"
	"testing"
)

// One person in two tabs is counted once; people without a key stay apart, and
// a client cannot name its own key.
func TestHeads(t *testing.T) {
	b := &BoardState{People: map[string]*Peer{
		"a": {Name: "Bora", Key: "k1"}, "b": {Name: "Bora", Key: "k1"},
		"c": {Name: "Emma", Key: "k2"}, "d": {Name: "Misafir"}, "e": {Name: "Misafir"},
	}}
	if n := b.heads(); n != 4 {
		t.Fatalf("heads = %d, want 4", n)
	}
	var m Command
	if err := json.Unmarshal([]byte(`{"type":"join","name":"x","key":"k1","Key":"k1"}`), &m); err != nil || m.Key != "" {
		t.Fatalf("a client set the key: %q %v", m.Key, err)
	}
	cv := &Canvas{ID: "c1"}
	if chatKey(cv, "u1") != chatKey(cv, "u1") || chatKey(cv, "u1") == chatKey(cv, "u2") {
		t.Fatal("keys do not tell people apart")
	}
}
