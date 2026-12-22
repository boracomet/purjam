package main

import (
	"embed"
	"maps"
	"slices"
	"strings"
	"sync"

	"github.com/gin-gonic/gin"
)

// The canvases PurJam makes itself (the how-to board, the three examples, a
// person's first canvas and a trial one) are written in Turkish in the code and
// shown in their owner's language. samples/names.txt has the canvas names in
// every language of the interface; samples/<code>.txt has what is written on
// them, line by line as in samples/tr.txt. A regional language without a
// file of its own gets its relative's (de_AT: de_DE); a new one, English.
//
// When the owner comes with another language, whatever is still as PurJam wrote
// it changes over. What people wrote or changed themselves never does.

//go:embed samples
var samplesFS embed.FS

// The columns of names.txt, after the language code.
const (
	sampleStudent  = "student"
	sampleSoftware = "software"
	sampleAgency   = "agency"
	sampleMain     = "main"
	sampleFirst    = "first"
	sampleTrial    = "trial"
)

var sampleKinds = []string{sampleStudent, sampleSoftware, sampleAgency, sampleMain, sampleFirst, sampleTrial}

const pinTitle = 60 // the length of a pin's title, see demoBuilder.pin

// The made-up people on the examples. Only their cards are translated.
var sampleCast = map[string]bool{"": true, "PurJam": true, "Ayşe": true, "Mert": true, "Deniz": true, "Elif": true, "Can": true, "Zeynep": true, "Ozan": true, "İrem": true, "Burak": true, "Müşteri": true}

// sampleNames is language → kind → canvas name.
var sampleNames = sync.OnceValue(func() map[string]map[string]string {
	raw, err := samplesFS.ReadFile("samples/names.txt")
	if err != nil {
		panic(err)
	}
	out := map[string]map[string]string{"tr": {
		sampleStudent: "Örnek · Öğrenci: dönem planı", sampleSoftware: "Örnek · Yazılım ekibi: sprint", sampleAgency: "Örnek · Kreatif ajans: kampanya",
		sampleMain: "Ana pano", sampleFirst: "İlk canvasım", sampleTrial: "Deneme canvası",
	}}
	for _, line := range strings.Split(strings.TrimSpace(string(raw)), "\n") {
		f := strings.Split(line, "|")
		out[f[0]] = map[string]string{}
		for i, k := range sampleKinds {
			out[f[0]][k] = f[i+1]
		}
	}
	return out
})

func sampleName(kind, lang string) string {
	if n := sampleNames()[lang][kind]; n != "" {
		return n
	}
	return sampleNames()["tr"][kind]
}

// sampleTexts is language → the lines of its file.
var sampleTexts = sync.OnceValue(func() map[string][]string {
	files, err := samplesFS.ReadDir("samples")
	if err != nil {
		panic(err)
	}
	out := map[string][]string{}
	for _, f := range files {
		code := strings.TrimSuffix(f.Name(), ".txt")
		if code == "names" {
			continue
		}
		raw, err := samplesFS.ReadFile("samples/" + f.Name())
		if err != nil {
			panic(err)
		}
		out[code] = strings.Split(strings.ReplaceAll(strings.TrimSuffix(string(raw), "\n"), `\n`, "\x00"), "\n")
		for i, l := range out[code] {
			out[code][i] = strings.ReplaceAll(l, "\x00", "\n")
		}
	}
	return out
})

// sampleTextLang is the language the texts come in for someone who uses lang.
func sampleTextLang(lang string) string {
	texts := sampleTexts()
	if _, ok := texts[lang]; ok {
		return lang
	}
	base, _, _ := strings.Cut(lang, "_")
	for _, code := range slices.Sorted(maps.Keys(texts)) { // de_AT: de_DE, ca_valencia: ca
		if b, _, _ := strings.Cut(code, "_"); b == base {
			return code
		}
	}
	return "en"
}

// pageLang is the interface language of this browser: langs.js leaves it in a
// cookie. "" when it is not known.
func pageLang(c *gin.Context) string {
	v, err := c.Cookie("purjam-lang")
	if err != nil || sampleNames()[v] == nil {
		return ""
	}
	return v
}

// userLang is the language each account last used. Guarded by mu.
var userLang = map[string]string{}

// langFor is the language for a canvas made for this account. Called with mu held.
func langFor(uid string) string {
	if l := userLang[uid]; l != "" {
		return l
	}
	return "tr"
}

// markSample recognises a canvas PurJam made before it noted what it made.
func (cv *Canvas) markSample() {
	if cv.Sample != "" {
		return
	}
	for kind, name := range sampleNames()["tr"] {
		if cv.Name == name {
			cv.Sample, cv.Lang = kind, "tr"
		}
	}
}

// speak notes the language an account uses and turns its samples to it.
// Called with mu held; reports a change.
func speak(uid, lang string) bool {
	if uid == "" || lang == "" {
		return false
	}
	if !isGuest(uid) {
		userLang[uid] = lang
	}
	changed := false
	for _, cv := range canvases {
		if cv.Owner == uid {
			changed = cv.translate(lang) || changed
		}
	}
	return changed
}

// translate turns a sample canvas to another language. One that somebody has
// open waits for the next time. Called with mu held; reports a change.
func (cv *Canvas) translate(lang string) bool {
	cv.markSample()
	if cv.Sample == "" || cv.Lang == lang || cv.open() {
		return false
	}
	if cv.Name == sampleName(cv.Sample, cv.Lang) {
		cv.Name = sampleName(cv.Sample, lang)
	}
	from, to := sampleTextLang(cv.Lang), sampleTextLang(lang)
	cv.Lang = lang
	if from != to && cv.Sample != sampleFirst && cv.Sample != sampleTrial { // those two start empty: all on them is people's own
		cv.Board.translate(from, to)
		cv.undo = nil // it holds the cards in the old language
	}
	return true
}

// open reports whether any tab is on the canvas. Called with mu held.
func (cv *Canvas) open() bool {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.canvas == cv.ID && !c.dead {
			return true
		}
	}
	return false
}

func (b *BoardState) translate(from, to string) {
	a, z := sampleTexts()[from], sampleTexts()[to]
	words := make(map[string]string, len(a))
	add := func(k, v string) {
		if _, ok := words[k]; !ok {
			words[k] = v
		}
	}
	for i := range a {
		add(a[i], z[i])
	}
	for i := range a {
		add(cut(a[i], pinTitle), z[i]) // a pin's title is the start of its comment
	}
	client := words[sampleLine(from, "Müşteri")] // the one role among the names
	cast := func(who string) bool { return sampleCast[who] || who == sampleLine(from, "Müşteri") }
	put := func(s *string) {
		if v, ok := words[*s]; ok {
			*s = v
		}
	}
	who := func(s *string) {
		if *s == sampleLine(from, "Müşteri") {
			*s = client
		}
	}
	for _, c := range b.Cards {
		if !cast(c.Author) {
			continue
		}
		who(&c.Author)
		put(&c.Title)
		if c.Kind == "pin" {
			c.Title = cut(c.Title, pinTitle)
		}
		put(&c.Body)
		for _, k := range c.Cols {
			put(&k.Name)
			for _, it := range k.Items {
				put(&it.Text)
			}
		}
		for _, it := range c.Cal {
			put(&it.Text)
		}
		for _, bl := range c.Blocks {
			put(&bl.Text)
			for _, row := range bl.Rows {
				for i := range row {
					put(&row[i])
				}
			}
		}
		for i := range c.Stamps {
			who(&c.Stamps[i].Who)
		}
		for _, m := range c.Comments {
			if cast(m.Who) {
				who(&m.Who)
				put(&m.Text)
			}
		}
	}
	for i := range b.Events {
		if e := &b.Events[i]; cast(e.Who) {
			who(&e.Who)
			put(&e.Title)
			e.Title = cut(e.Title, pinTitle)
		}
	}
}

// sampleLine is a Turkish line in another language.
func sampleLine(lang, tr string) string {
	for i, l := range sampleTexts()["tr"] {
		if l == tr {
			return sampleTexts()[lang][i]
		}
	}
	return tr
}
