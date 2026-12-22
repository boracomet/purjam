package main

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// withFiles gives the test a data folder of its own holding these files.
func withFiles(t *testing.T, names ...string) {
	t.Helper()
	oldDir, oldBlobs := dataDir, blobs
	dataDir, blobs = t.TempDir(), diskBlobs{}
	t.Cleanup(func() { dataDir, blobs = oldDir, oldBlobs })
	for _, n := range names {
		p := filepath.Join(dataDir, n)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte("0123456789"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestValidEmbed(t *testing.T) {
	for _, u := range []string{"https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M", "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
		"https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://vimeo.com/76979871", "https://docs.google.com/document/d/1aBcDeFgHiJkLmNoPqRsTuVwXyZ"} {
		if !validEmbed(u) {
			t.Error("refused:", u)
		}
	}
	for _, u := range []string{"", "javascript:alert(1)", "https://evil.example/watch?v=dQw4w9WgXcQ", "https://open.spotify.com.evil.example/track/4cOdK2wGLETKBW3PvgPWqT",
		"https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT\"onload=x", "http://vimeo.com/76979871", "https://vimeo.com/76979871#<script>"} {
		if validEmbed(u) {
			t.Error("accepted:", u)
		}
	}
}

func TestChatFiles(t *testing.T) {
	const pic, clip, doc = "0a0a0a0a-0000-4000-8000-000000000001.png", "0a0a0a0a-0000-4000-8000-000000000002.mp4", "0a0a0a0a-0000-4000-8000-000000000003.xlsx"
	withFiles(t, "uploads/"+pic, "files/"+clip, "files/"+doc)
	cv := &Canvas{ID: "c", Board: &BoardState{People: map[string]*Peer{"a": {Name: "Bora"}}}}
	files := []*ChatFile{{URL: "/uploads/" + pic, Name: "a.png", Kind: "file"}, {URL: "/files/" + clip, Name: "b.mp4", W: 640, H: 360}, {URL: "/files/" + doc, Name: "c.xlsx", Size: 10}, nil,
		{URL: "https://evil.example/x.png", Name: "x"}, {URL: "/files/0a0a0a0a-0000-4000-8000-000000000009.pdf", Name: "yok"}, {URL: "/files/../users.json", Name: "x"}}
	chatCommand("a", "u1", roleEdit, cv, Command{Type: "chatSend", Col: "genel", Files: files})
	g := cv.channel("genel")
	if len(g.Msgs) != 1 || len(g.Msgs[0].Files) != 3 {
		t.Fatalf("only files kept here may be sent: %+v", g.Msgs)
	}
	if f := g.Msgs[0].Files; f[0].Kind != "image" || f[1].Kind != "video" || f[1].W != 640 || f[2].Kind != "file" {
		t.Fatal("the kind comes from the address")
	}
	chatCommand("a", "u1", roleView, cv, Command{Type: "chatSend", Col: "genel", Files: files}) // nothing but files
	chatCommand("a", "u1", roleView, cv, Command{Type: "chatSend", Col: "genel", Name: "selam", Files: files})
	if len(g.Msgs) != 2 || g.Msgs[1].Files != nil || g.Msgs[1].Text != "selam" {
		t.Fatal("a viewer writes but sends no files")
	}
}

func TestImageEdit(t *testing.T) {
	const was, now = "0a0a0a0a-0000-4000-8000-000000000001.png", "0a0a0a0a-0000-4000-8000-000000000002.png"
	withFiles(t, "uploads/"+was, "uploads/"+now)
	cv, _, _, _, _ := roleSetup(t)
	c := &Card{ID: "k", Image: "/uploads/" + was, Credit: "Foto: Ada, CC BY", W: 400, H: 240, Done: []bool{}, Locked: true}
	cv.Board.Cards = []*Card{c, {ID: "n", Title: "not", Done: []bool{}}}
	edit := Command{Type: "imageEdit", ID: "k", Image: "/uploads/" + now, X: 5, Y: 6, W: 240, H: 240}
	publish("e", cv.ID, edit)
	if c.Image != "/uploads/"+was {
		t.Fatal("a locked picture stays")
	}
	c.Locked = false
	publish("e", cv.ID, Command{Type: "imageEdit", ID: "k", Image: "https://evil.example/x.png", W: 1, H: 1})
	publish("e", cv.ID, Command{Type: "imageEdit", ID: "n", Image: "/uploads/" + now, W: 100, H: 100})
	if c.Image != "/uploads/"+was || cv.Board.Cards[1].Image != "" {
		t.Fatal("only a stored picture, only on a picture")
	}
	publish("e", cv.ID, edit)
	if c.Image != "/uploads/"+now || c.Credit == "" || c.W != 240 || c.X != 5 {
		t.Fatalf("the new picture with its old credit line: %+v", c)
	}
}

func TestLookGoesToTheOthers(t *testing.T) {
	cv, own, ed, stu, _ := roleSetup(t, "comment")
	publish("o", cv.ID, Command{Type: "look", Item: "present", X: 1, Y: 2, W: 300, H: 200})
	if !strings.Contains(heard(ed), `"look":"present"`) || !strings.Contains(heard(stu), `"look":"present"`) {
		t.Fatal("the others are taken along")
	}
	heard(own)
	publish("s", cv.ID, Command{Type: "look", Item: "gather", W: 300, H: 200})
	if strings.Contains(heard(ed), `"look"`) || strings.Contains(heard(own), `"look"`) {
		t.Fatal("a role without present calls nobody")
	}
}

func TestTableLimits(t *testing.T) {
	rows := make([][]string, 130)
	for i := range rows {
		for j := range 25 {
			rows[i] = append(rows[i], fmt.Sprint(i, j))
		}
	}
	if out := cleanBlocks([]*Block{{T: "table", Rows: rows}}); len(out) != 1 || len(out[0].Rows) != 100 || len(out[0].Rows[0]) != 20 {
		t.Fatal("a table holds 100 rows and 20 columns")
	}
}

func TestMediaTypes(t *testing.T) {
	const clip, pdf, page = "0a0a0a0a-0000-4000-8000-000000000001.mp4", "0a0a0a0a-0000-4000-8000-000000000002.pdf", "0a0a0a0a-0000-4000-8000-000000000003.html"
	withFiles(t, "files/"+clip, "files/"+pdf, "files/"+page)
	cv := hubSetup(t)
	cv.Board.Cards = []*Card{{ID: "v", Kind: "video", Title: "klip", File: "/files/" + clip}, {ID: "p", Kind: "pdf", Title: "belge", File: "/files/" + pdf}, {ID: "h", Kind: "file", Title: "sayfa.html", File: "/files/" + page}}
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/files/:name", serveCanvasFile)
	get := func(p, rng string) *httptest.ResponseRecorder {
		w, q := httptest.NewRecorder(), httptest.NewRequest("GET", p, nil)
		if rng != "" {
			q.Header.Set("Range", rng)
		}
		r.ServeHTTP(w, q)
		return w
	}
	for p, want := range map[string]string{clip: "video/mp4", pdf: "application/pdf"} {
		if w := get("/files/"+p, ""); w.Code != 200 || w.Header().Get("Content-Type") != want || strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment") {
			t.Errorf("%s: %d %v", p, w.Code, w.Header())
		}
	}
	for _, p := range []string{page, pdf + "?dl=1", clip + "?dl=1"} {
		if w := get("/files/"+p, ""); w.Code != 200 || !strings.HasPrefix(w.Header().Get("Content-Disposition"), "attachment") {
			t.Errorf("%s must be a download: %d %v", p, w.Code, w.Header())
		}
	}
	if w := get("/files/"+clip, "bytes=2-4"); w.Code != 206 || w.Body.String() != "234" {
		t.Errorf("range: %d %q", w.Code, w.Body.String())
	}
}

func TestS3RangePassedOn(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Range") != "bytes=2-4" || !strings.Contains(r.Header.Get("Authorization"), "Signature=") {
			w.WriteHeader(400)
			return
		}
		w.Header().Set("Content-Range", "bytes 2-4/10")
		w.WriteHeader(206)
		_, _ = w.Write([]byte("234"))
	}))
	defer srv.Close()
	s := &s3Blobs{bucket: "b", endpoint: srv.URL, region: "eu", key: "k", secret: "s"}
	gin.SetMode(gin.TestMode)
	for rng, want := range map[string]bool{"bytes=2-4": true, "bytes=0-1": false} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/files/x.mp4", nil)
		c.Request.Header.Set("Range", rng)
		if got := s.serveRange(c, "files/x.mp4", "video/mp4", "private"); got != want || (want && (w.Code != 206 || w.Body.String() != "234" || w.Header().Get("Content-Range") != "bytes 2-4/10")) {
			t.Errorf("%s: %v %d %q", rng, got, w.Code, w.Body.String())
		}
	}
}

func TestHiddenVote(t *testing.T) {
	cv, own, ed, stu, _ := roleSetup(t, "comment")
	cv.Board.Cards = []*Card{{ID: "a", Title: "bir", Done: []bool{}}, {ID: "b", Title: "iki", Done: []bool{}}}
	publish("o", cv.ID, Command{Type: "voteStart", Index: 3})
	publish("e", cv.ID, Command{Type: "vote", ID: "a"})
	publish("e", cv.ID, Command{Type: "vote", ID: "a"})
	heard(own)
	heard(ed)
	heard(stu)
	publish("o", cv.ID, Command{Type: "vote", ID: "b"})
	boss, voter, other := heard(own), heard(ed), heard(stu)
	if !strings.Contains(boss, `"votes":["b"]`) || !strings.Contains(voter, `"votes":["a","a"]`) || !strings.Contains(other, `"votes":[]`) {
		t.Fatalf("each person sees their own votes:\n%.200s\n%.200s\n%.200s", boss, voter, other)
	}
	for _, s := range []string{boss, voter, other} {
		if !strings.Contains(s, `"marks":[]`) || !strings.Contains(s, `"voters":2`) || strings.Contains(s, `"card":`) {
			t.Fatalf("nobody sees who voted for what: %.900s", s)
		}
	}
	publish("o", cv.ID, Command{Type: "voteEnd"})
	if s := heard(stu); strings.Contains(s, `"votes":`) || strings.Count(s, `"card":"a"`) != 2 || !strings.Contains(s, `"card":"b"`) {
		t.Fatalf("the result comes to everyone at the end: %.900s", s)
	}
}

func TestResolveAndEmote(t *testing.T) {
	cv, own, ed, _, _ := roleSetup(t, "comment")
	c := &Card{ID: "a", Title: "bir", Done: []bool{}}
	cv.Board.Cards = []*Card{c}
	publish("e", cv.ID, Command{Type: "comment", ID: "a", Name: "tamam mı?"})
	publish("s", cv.ID, Command{Type: "resolve", ID: "a", Index: 1})
	if len(c.Comments) != 1 || !c.Comments[0].Done {
		t.Fatal("whoever may comment may resolve")
	}
	publish("e", cv.ID, Command{Type: "comment", ID: "a", Name: "bir şey daha"})
	if c.Comments[1].Done {
		t.Fatal("a new comment is open")
	}
	publish("e", cv.ID, Command{Type: "resolve", ID: "a"})
	if c.Comments[0].Done {
		t.Fatal("opened again")
	}
	heard(own)
	heard(ed)
	publish("s", cv.ID, Command{Type: "emote", Name: "🎉", X: 3, Y: 4})
	if s := heard(ed); !strings.Contains(s, `"emote":"🎉"`) {
		t.Fatal("the others see it", s)
	}
	heard(own)
	publish("s", cv.ID, Command{Type: "emote", Name: "<img>"})
	publish("v", cv.ID, Command{Type: "emote", Name: "nope"})
	if s := heard(own); strings.Contains(s, "emote") {
		t.Fatal("only the known ones", s)
	}
}
