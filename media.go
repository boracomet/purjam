package main

import (
	"path"
	"regexp"
	"strings"
)

// Media that plays on the canvas. An "embed" card holds the address of a
// player on another site (YouTube, Spotify, Vimeo…) in Body; the browser works
// out the frame from it. A "video" or "pdf" card holds an uploaded file. Files can
// also be sent in a text channel (chat.go).

var spotifyURL = regexp.MustCompile(`^https://open\.spotify\.com/(track|album|playlist|artist|episode|show)/[A-Za-z0-9]{10,40}$`)

// The addresses are the plain ones the browser makes (embedOf in media.js), so
// anything else is refused.
var embedURLs = []*regexp.Regexp{
	spotifyURL,
	regexp.MustCompile(`^https://vimeo\.com/\d{5,12}(/[0-9a-f]{6,16})?$`),
	regexp.MustCompile(`^https://www\.loom\.com/share/[0-9a-f]{20,40}$`),
	regexp.MustCompile(`^https://docs\.google\.com/(document|spreadsheets|presentation)/d/[\w-]{20,100}$`),
	regexp.MustCompile(`^https://www\.figma\.com/(design|file|board|proto|slides)/[A-Za-z0-9]{10,40}$`),
}

func validEmbed(u string) bool {
	if strings.ContainsAny(u, "\"'<> \t\r\n") {
		return false
	}
	for _, re := range embedURLs {
		if re.MatchString(u) {
			return true
		}
	}
	return validYouTube(u)
}

// Video types a browser may play. The type sent comes from this list, never
// from the file, so an uploaded page can not run as one.
var videoExt = map[string]string{".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".ogv": "video/ogg"}

const (
	maxFile  = 25 << 20
	maxVideo = 50 << 20
)

func fileExt(u string) string { return strings.ToLower(path.Ext(u)) }

// storedFile says whether u ("/files/…" or "/uploads/…") is a file kept here.
func storedFile(u, dir string) bool {
	name, ok := strings.CutPrefix(u, "/"+dir+"/")
	return ok && fileName.MatchString(name) && blobExists(dir+"/"+name)
}

// the kinds of card a player or viewer fills
var mediaKind = map[string]bool{"embed": true, "video": true, "pdf": true}

// mediaType is what a video or PDF card's file is sent as, "" when the file is
// not of that kind.
func mediaType(kind, u string) string {
	if kind == "pdf" && fileExt(u) == ".pdf" {
		return "application/pdf"
	}
	if kind == "video" {
		return videoExt[fileExt(u)]
	}
	return ""
}

func validMedia(kind, u string) bool { return mediaType(kind, u) != "" && storedFile(u, "files") }

// ChatFile is a picture, video, sound or any other file sent in a channel.
type ChatFile struct {
	URL  string `json:"url"`
	Name string `json:"name"`
	Kind string `json:"kind"` // image, video, audio, pdf or file: set here, from the address
	Size int64  `json:"size,omitempty"`
	W    int    `json:"w,omitempty"` // a picture's or video's size, so the list does not jump
	H    int    `json:"h,omitempty"`
	Secs int    `json:"secs,omitempty"` // a voice message: how long it is
}

const maxChatFiles = 10 // in one message

func cleanChatFiles(in []*ChatFile) []*ChatFile {
	var out []*ChatFile
	for _, f := range in {
		if f == nil || len(out) >= maxChatFiles {
			continue
		}
		kind := "file"
		switch {
		case storedFile(f.URL, "uploads"):
			kind = "image"
		case !storedFile(f.URL, "files"):
			continue
		case videoExt[fileExt(f.URL)] != "":
			kind = "video"
		case audioExt[fileExt(f.URL)] != "":
			kind = "audio"
		case fileExt(f.URL) == ".pdf":
			kind = "pdf"
		}
		secs := 0
		if kind == "audio" {
			secs = clampInt(f.Secs, 0, 3600)
		}
		out = append(out, &ChatFile{Secs: secs, URL: f.URL, Name: cleanName(cut(f.Name, 120), "Dosya"), Kind: kind, Size: max(f.Size, 0), W: clampInt(f.W, 0, 20000), H: clampInt(f.H, 0, 20000)})
	}
	return out
}

// playable looks a stored file up: its name for a download and, when it is a
// video, a sound or a record that plays in the page, the type to send it as.
// Called with mu held.
func playable(u string) (title, ctype string) {
	for _, cv := range canvases {
		for _, k := range cv.Board.Cards {
			if k.File != u {
				continue
			}
			title = k.Title
			if t := mediaType(k.Kind, u); t != "" {
				ctype = t
			}
		}
		for _, ch := range cv.Chat {
			for _, m := range ch.Msgs {
				for _, f := range m.Files {
					if f.URL != u {
						continue
					}
					title = f.Name
					if t := mediaType(f.Kind, u); t != "" {
						ctype = t
					} else if f.Kind == "audio" && ctype == "" {
						ctype = audioExt[fileExt(u)]
					}
				}
			}
		}
	}
	if ctype == "" && isRecord(u) {
		ctype = audioExt[fileExt(u)]
	}
	return title, ctype
}

// look tells the others where to look: "gather" calls them over once,
// "present" keeps them on the presenter's slide, "stop" ends that. Nothing is
// kept; a presenter repeats it every few seconds. Called with mu held.
func (cv *Canvas) look(id string, m Command) {
	p := cv.Board.People[id]
	if p == nil || (m.Item != "gather" && m.Item != "present" && m.Item != "stop") {
		return
	}
	broadcast(marshal(map[string]any{"look": m.Item, "from": id, "name": p.Name, "page": p.Page, "canvas": cv.ID,
		"x": m.X, "y": m.Y, "w": clampF(m.W, 1, 1e6), "h": clampF(m.H, 1, 1e6)}), cv.ID)
}
