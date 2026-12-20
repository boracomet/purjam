package main

import "testing"

func TestWeakPassword(t *testing.T) {
	for _, tc := range []struct {
		pw   string
		weak bool
	}{
		{"kısa1A!", true},
		{"abcdefghij", true},                // one kind
		{"Password123!", true},              // common
		{"Galatasaray1905", true},           // common
		{"AhmetYilmaz9!", true},             // name
		{"aaaaaaaaaA1!", true},              // repetitive
		{"Kz8#mQ2vLp", false},               // three+ kinds
		{"mavi deniz sabah kahvesi", false}, // passphrase
		{"Tr3n-Ekspres-Kars", false},
	} {
		if got := weakPassword(tc.pw, "Ahmet Yilmaz", "ahmetyilmaz@example.com") != ""; got != tc.weak {
			t.Errorf("%q: weak=%v, want %v (%s)", tc.pw, got, tc.weak, weakPassword(tc.pw, "Ahmet Yilmaz", "ahmetyilmaz@example.com"))
		}
	}
}
