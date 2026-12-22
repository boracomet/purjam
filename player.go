package main

import (
	"net/url"
	"path"
	"regexp"
	"strings"
)

// The turntable: one per canvas. Everyone on the canvas hears the same
// record from the same moment (the client seeks to Pos + time since At);
// each person can still mute it on their own side. Records are YouTube
// or Spotify links (played by their own players) or audio files uploaded to the canvas.

type Record struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Src   string `json:"src"`
	Kind  string `json:"kind"` // "yt" or "audio"
}

type Player struct {
	Records []*Record `json:"records"`
	Cur     string    `json:"cur"` // the record on the platter
	Playing bool      `json:"playing"`
	Pos     float64   `json:"pos"`             // seconds into the record at At
	At      int64     `json:"at"`              // server time (ms) when it started or stopped
	By      string    `json:"by,omitempty"`    // who put it on
	Vinyl   string    `json:"vinyl,omitempty"` // the record's look, the same for everyone
	Deck    string    `json:"deck,omitempty"`  // the turntable's body
}

var vinylLooks = map[string]bool{"black": true, "red": true, "blue": true, "mint": true, "gold": true, "clear": true, "marble": true, "splatter": true, "rainbow": true}
var deckLooks = map[string]bool{"wood": true, "walnut": true, "cream": true, "black": true, "mint": true, "pink": true}

// The ready-made records every canvas has: tracks bundled with PurJam.
var library = []*Record{
	{ID: "lib-highball", Title: "Highball", Src: "/static/music/highball.mp3", Kind: "audio"},
	{ID: "lib-jay", Title: "Jay", Src: "/static/music/jay.mp3", Kind: "audio"},
}

var ytID = regexp.MustCompile(`^[\w-]{6,64}$`)
var audioExt = map[string]string{".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".wav": "audio/wav", ".flac": "audio/flac", ".webm": "audio/webm", ".weba": "audio/webm", ".opus": "audio/ogg"}

func validYouTube(raw string) bool {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Scheme != "https" || len(raw) > 400 {
		return false
	}
	h := strings.ToLower(u.Hostname())
	if h != "youtu.be" && h != "youtube.com" && !strings.HasSuffix(h, ".youtube.com") {
		return false
	}
	q := u.Query()
	return ytID.MatchString(q.Get("v")) || ytID.MatchString(q.Get("list")) || (h == "youtu.be" && ytID.MatchString(strings.TrimPrefix(u.Path, "/"))) ||
		regexp.MustCompile(`^/(embed|live|shorts)/[\w-]{6,64}$`).MatchString(u.Path)
}

func validAudioFile(src string) bool {
	name := strings.TrimPrefix(src, "/files/")
	return strings.HasPrefix(src, "/files/") && fileName.MatchString(name) && audioExt[strings.ToLower(path.Ext(name))] != "" && blobExists("files/"+name)
}

// isRecord tells whether an uploaded file is a record on some canvas's turntable.
func isRecord(src string) bool {
	for _, cv := range canvases {
		if p := cv.Board.Player; p != nil {
			for _, r := range p.Records {
				if r.Src == src {
					return true
				}
			}
		}
	}
	return false
}

func (b *BoardState) player(peer *Peer, m Command) (handled, changed bool) {
	if !strings.HasPrefix(m.Type, "player") {
		return false, false
	}
	if b.Player == nil {
		b.Player = &Player{Records: []*Record{}}
	}
	p := b.Player
	rec := func(id string) *Record {
		for _, r := range library {
			if r.ID == id {
				return r
			}
		}
		for _, r := range p.Records {
			if r.ID == id {
				return r
			}
		}
		return nil
	}
	switch m.Type {
	case "playerAdd":
		if len(p.Records) >= 40 {
			p.Records = p.Records[1:] // the oldest one makes room
		}
		kind := ""
		if validYouTube(m.Image) {
			kind = "yt"
		} else if spotifyURL.MatchString(strings.TrimSpace(m.Image)) {
			kind = "spotify"
		} else if validAudioFile(m.Image) {
			kind = "audio"
		}
		if kind == "" {
			return true, false
		}
		src := strings.TrimSpace(m.Image)
		var r *Record
		for _, x := range p.Records { // the same link again: reuse its record
			if x.Src == src {
				r = x
			}
		}
		if r == nil {
			r = &Record{ID: randomID(), Title: cleanName(m.Name, "Plak"), Src: src, Kind: kind}
			p.Records = append(p.Records, r)
		}
		if p.Cur == "" {
			p.Cur = r.ID
		}
		if m.Item == "play" { // put it on right away
			p.Cur, p.Playing, p.Pos, p.At, p.By = r.ID, true, 0, nowMs(), peer.Name
		}
		return true, true
	case "playerDel":
		keep := []*Record{}
		for _, r := range p.Records {
			if r.ID != m.ID {
				keep = append(keep, r)
			}
		}
		p.Records = keep
		if rec(p.Cur) == nil {
			p.Cur, p.Playing = "", false
			if len(keep) > 0 {
				p.Cur = keep[0].ID
			}
		}
		return true, true
	case "playerPlay": // put a record on (or resume) from m.W seconds
		if rec(m.ID) == nil || (m.Name != "" && m.Name != p.Cur) { // Name: "after this record" (it ended); a late duplicate is dropped
			return true, false
		}
		p.Cur, p.Playing, p.Pos, p.At, p.By = m.ID, true, clampF(m.W, 0, 36000), nowMs(), peer.Name
		return true, true
	case "playerStyle": // Name: "vinyl:red" or "deck:mint"
		what, look, _ := strings.Cut(m.Name, ":")
		if what == "vinyl" && vinylLooks[look] {
			p.Vinyl = look
		} else if what == "deck" && deckLooks[look] {
			p.Deck = look
		} else {
			return true, false
		}
		return true, true
	case "playerStop":
		p.Playing, p.Pos, p.At = false, clampF(m.W, 0, 36000), nowMs()
		return true, true
	case "playerCard": // the turntable on the canvas: one at most
		for _, c := range b.Cards {
			if c.Kind == "player" {
				return true, false
			}
		}
		b.Cards = append(b.Cards, &Card{ID: randomID(), Author: peer.Name, Title: "Plak çalar", Done: []bool{}, Kind: "player", X: m.X, Y: m.Y, Time: nowMs()})
		return true, true
	}
	return true, false
}
