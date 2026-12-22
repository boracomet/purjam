package main

import (
	"encoding/json"
	"io/fs"
	"regexp"
	"slices"
	"strings"
	"testing"
)

func boardText(b *BoardState) string { raw, _ := json.Marshal(b); return string(raw) }

func TestSampleFiles(t *testing.T) {
	names, texts := sampleNames(), sampleTexts()
	files, _ := fs.Glob(staticFS, "static/i18n/*.js")
	for _, f := range files { // every language of the interface has names
		code := strings.TrimSuffix(strings.TrimPrefix(f, "static/i18n/"), ".js")
		for _, k := range sampleKinds {
			if n := names[code][k]; n == "" || cleanName(n, "") != n {
				t.Errorf("%s: %s name %q is missing or too long", code, k, n)
			}
		}
		base, _, _ := strings.Cut(code, "_") // its own texts, or those of the same language elsewhere
		if got, _, _ := strings.Cut(sampleTextLang(code), "_"); got != base {
			t.Errorf("%s has no texts of its own language: it reads %s", code, sampleTextLang(code))
		}
	}
	for code, lines := range texts {
		if len(lines) != len(texts["tr"]) {
			t.Fatalf("%s has %d lines, tr has %d", code, len(lines), len(texts["tr"]))
		}
		for i, l := range lines {
			if l == "" || strings.Count(l, "\n") != strings.Count(texts["tr"][i], "\n") { // a line of a task list is a task
				t.Errorf("%s line %d does not match %q: %q", code, i+1, texts["tr"][i], l)
			}
			if j := slices.Index(lines, l); j != i { // looked up by value, so each must be its own
				t.Errorf("%s lines %d and %d are the same: %q", code, j+1, i+1, l)
			}
		}
	}
	for code, want := range map[string]string{"de_AT": "de_DE", "es_MX": "es_ES", "pt_PT": "pt_BR", "en_GB": "en", "ca_valencia": "ca", "bn_IN": "bn_BD", "xx": "en", "tr": "tr"} {
		if got := sampleTextLang(code); got != want {
			t.Errorf("%s reads %s, want %s", code, got, want)
		}
	}
}

func TestSamplesTranslated(t *testing.T) {
	turkish := regexp.MustCompile(`[ğışĞŞİ]`)
	made := map[string]bool{"Ayşe": true, "İrem": true}
	for _, mk := range []func() *Canvas{demoStudent, demoSoftware, demoAgency, func() *Canvas {
		return &Canvas{Name: "Ana pano", Board: initialBoard()} // as saved before Sample was
	}} {
		cv := mk()
		before, name := boardText(cv.Board), cv.Name
		if !cv.translate("en") || cv.Name == name {
			t.Fatalf("%s was not translated", name)
		}
		for _, s := range regexp.MustCompile(`"(?:[^"\\]|\\.)*"`).FindAllString(boardText(cv.Board), -1) {
			for n := range made {
				s = strings.ReplaceAll(s, n, "")
			}
			if s = strings.ReplaceAll(s, "Kadıköy", ""); turkish.MatchString(s) {
				t.Errorf("%s: still Turkish: %s", name, s)
			}
		}
		for code := range sampleTexts() {
			cv.translate(code)
			cv.translate("tr")
			if got := boardText(cv.Board); got != before {
				for i := range got {
					if i >= len(before) || got[i] != before[i] {
						t.Errorf("%s: tr → %s → tr is not the same: …%.90s", name, code, got[max(0, i-40):])
						break
					}
				}
				before = got
			}
		}
	}
}

func TestSamplesLeaveOwnWords(t *testing.T) {
	cv := demoStudent()
	cv.Name = "Benim planım"
	cv.Board.Cards[1].Body = "Kendi yazdığım"
	cv.Board.Cards = append(cv.Board.Cards, &Card{ID: "x", Title: "Mola", Author: "Bora"})
	first := &Canvas{ID: "f", Name: "İlk canvasım", Owner: "ada", Board: emptyBoard()}
	first.Board.Cards = append(first.Board.Cards, &Card{ID: "y", Title: "Mola"})
	cv.Owner = "ada"
	other := demoAgency()
	other.Owner = "root"
	withCanvases(t, cv, first, other)
	mu.Lock()
	defer mu.Unlock()
	defer delete(userLang, "ada")
	if speak("ada", "") || !speak("ada", "de_AT") {
		t.Fatal("samples should change with a known language only")
	}
	if speak("ada", "de_AT") {
		t.Error("the same language again is no change")
	}
	if cv.Name != "Benim planım" || cv.Board.Cards[1].Body != "Kendi yazdığım" || cv.Board.card("x").Title != "Mola" || first.Board.Cards[0].Title != "Mola" {
		t.Error("someone's own words were translated")
	}
	if cv.Board.Cards[1].Title != "Mathe-Hausaufgaben" || first.Name != "Mein erstes Canvas" {
		t.Errorf("not translated: %q, %q", cv.Board.Cards[1].Title, first.Name)
	}
	if other.Name != "Örnek · Kreatif ajans: kampanya" {
		t.Error("another account's canvas changed")
	}
	if n := addDemoCanvases("ada"); n != 2 { // the student one is there, renamed
		t.Errorf("added %d examples, want 2", n)
	}
	if got := canvases[len(canvases)-1].Name; got != "Beispiel · Kreativagentur: Kampagne" {
		t.Errorf("new example is named %q", got)
	}
}
