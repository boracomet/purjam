package main

import (
	"bytes"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// supportSetup has three accounts, a memory of tickets of its own and a
// function that calls the API as one of them.
func supportSetup(t *testing.T) func(who, method, path, ctype string, body []byte) (int, string) {
	t.Helper()
	oldDir, oldBlobs := dataDir, blobs
	dataDir, blobs = t.TempDir(), diskBlobs{}
	authMu.Lock()
	people := accounts.Users
	accounts.Users = []*User{{ID: "ada", Name: "Ada"}, {ID: "eve", Name: "Eve"}, {ID: "root", Name: "Root", Admin: true}}
	users := map[string]*User{}
	for _, u := range accounts.Users {
		users[u.ID] = u
	}
	authMu.Unlock()
	supportMu.Lock()
	old := tickets
	tickets = nil
	supportMu.Unlock()
	limitSupport.mu.Lock()
	limitSupport.m = map[string]*bucket{} // what another test sent does not count here
	limitSupport.mu.Unlock()
	t.Cleanup(func() {
		dataDir, blobs = oldDir, oldBlobs
		authMu.Lock()
		accounts.Users = people
		authMu.Unlock()
		supportMu.Lock()
		tickets = old
		supportMu.Unlock()
	})
	gin.SetMode(gin.TestMode)
	r := gin.New()
	r.GET("/api/support", supportMine)
	r.POST("/api/support", supportPost)
	r.POST("/api/support/:id", supportPost)
	r.POST("/api/support/:id/state", supportState)
	r.GET("/api/support/file/:name", supportFile)
	r.Group("/api/admin", requireAdmin).GET("/tickets", adminTickets)
	return func(who, method, path, ctype string, body []byte) (int, string) {
		req := httptest.NewRequest(method, path, bytes.NewReader(body))
		req.Header.Set("Content-Type", ctype)
		if u := users[who]; u != nil {
			w := httptest.NewRecorder()
			c, _ := gin.CreateTestContext(w)
			c.Request = httptest.NewRequest("GET", "/", nil)
			setSession(c, u)
			for _, k := range w.Result().Cookies() {
				req.AddCookie(k)
			}
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		return w.Code, w.Body.String()
	}
}

func ticketForm(fields map[string]string, files map[string][]byte) (string, []byte) {
	var b bytes.Buffer
	w := multipart.NewWriter(&b)
	for k, v := range fields {
		w.WriteField(k, v)
	}
	for k, v := range files {
		f, _ := w.CreateFormFile("file", k)
		f.Write(v)
	}
	w.Close()
	return w.FormDataContentType(), b.Bytes()
}

func TestTicketFromQuestionToAnswer(t *testing.T) {
	call := supportSetup(t)
	png := append([]byte("\x89PNG\r\n\x1a\n"), make([]byte, 40)...)
	ct, body := ticketForm(map[string]string{"kind": "bug", "text": "Kart kayboldu", "lang": "tr"}, map[string][]byte{"ekran.png": png, "kotu.html": []byte("<script>alert(1)</script>")})
	if code, _ := call("", "POST", "/api/support", ct, body); code != http.StatusUnauthorized {
		t.Fatalf("a guest got %d", code)
	}
	code, out := call("ada", "POST", "/api/support", ct, body)
	if code != 200 {
		t.Fatalf("new ticket: %d %s", code, out)
	}
	var in struct {
		Ticket struct {
			ID, State, Subject string
			News               bool
			Msgs               []TicketMsg
		}
	}
	json.Unmarshal([]byte(out), &in)
	tk := in.Ticket
	if tk.State != "open" || tk.Subject != "Kart kayboldu" || tk.News || len(tk.Msgs) != 1 || len(tk.Msgs[0].Files) != 2 {
		t.Fatalf("ticket %+v", tk)
	}
	if mine, team := supportNews("root", true); mine != 0 || team != 1 {
		t.Fatalf("the admin sees %d %d", mine, team)
	}

	// its files: for its owner and the admins, and nothing but pictures and videos opens in the page
	for _, f := range tk.Msgs[0].Files {
		for who, want := range map[string]int{"ada": 200, "root": 200, "eve": 404, "": 401} {
			if code, _ := call(who, "GET", "/api/support/file/"+f.File, "", nil); code != want {
				t.Errorf("%s opens %s: %d, want %d", who, f.Name, code, want)
			}
		}
		if (f.Kind == "image") != (f.Name == "ekran.png") {
			t.Errorf("%s is %s", f.Name, f.Kind)
		}
	}

	// others neither read nor write it, and nobody answers for the team but an admin
	ct, body = ticketForm(map[string]string{"text": "ben de"}, nil)
	if code, _ := call("eve", "POST", "/api/support/"+tk.ID, ct, body); code != 404 {
		t.Errorf("a stranger wrote: %d", code)
	}
	if _, out := call("eve", "GET", "/api/support", "", nil); strings.Contains(out, tk.ID) {
		t.Error("a stranger read it")
	}
	if code, _ := call("ada", "GET", "/api/admin/tickets", "", nil); code != 403 {
		t.Errorf("a member read all tickets: %d", code)
	}
	ct, body = ticketForm(map[string]string{"text": "Bakıyoruz", "team": "1"}, nil)
	if code, _ := call("ada", "POST", "/api/support/"+tk.ID, ct, body); code != 403 {
		t.Errorf("a member answered as the team: %d", code)
	}
	if code, out := call("root", "POST", "/api/support/"+tk.ID, ct, body); code != 200 || !strings.Contains(out, `"answered"`) {
		t.Fatalf("answer: %d %s", code, out)
	}
	if mine, _ := supportNews("ada", false); mine != 1 {
		t.Error("the answer is not news to its owner")
	}
	if _, out := call("ada", "GET", "/api/support", "", nil); strings.Contains(out, "Root") || !strings.Contains(out, "Bakıyoruz") {
		t.Errorf("the owner reads %s", out)
	}
	call("ada", "POST", "/api/support/"+tk.ID+"/state", "application/json", []byte(`{"state":"read"}`))
	if mine, _ := supportNews("ada", false); mine != 0 {
		t.Error("still news after reading")
	}
	if code, _ := call("eve", "POST", "/api/support/"+tk.ID+"/state", "application/json", []byte(`{"state":"closed"}`)); code != 404 {
		t.Errorf("a stranger closed it: %d", code)
	}

	// it goes with the account, files too
	supportForget("ada")
	if len(tickets) != 0 || len(blobs.List("support")) != 0 {
		t.Errorf("left behind: %d tickets, %d files", len(tickets), len(blobs.List("support")))
	}
}

func TestTicketNeedsWords(t *testing.T) {
	call := supportSetup(t)
	ct, body := ticketForm(map[string]string{"kind": "idea", "text": "  "}, nil)
	if code, _ := call("eve", "POST", "/api/support", ct, body); code != 400 {
		t.Fatalf("an empty ticket: %d", code)
	}
	if len(tickets) != 0 {
		t.Fatal("it was kept")
	}
}

// All in one millisecond, or with the clock set back: what comes later is later.
func TestTicketTimesNeverTie(t *testing.T) {
	ahead := nowMs() + 60_000
	tk := &Ticket{State: "open", Read: ahead, Msgs: []*TicketMsg{{Time: ahead}}}
	if !tk.teamNews() || tk.news() {
		t.Fatal("a question is news to the team only")
	}
	at := tk.tick()
	tk.Msgs, tk.TeamAt = append(tk.Msgs, &TicketMsg{Team: true, Time: at}), at
	if !tk.news() || tk.teamNews() {
		t.Error("an answer is news to the owner only")
	}
	if tk.Read = tk.tick(); tk.news() {
		t.Error("still news after reading")
	}
	at = tk.tick()
	tk.Msgs, tk.Read = append(tk.Msgs, &TicketMsg{Time: at}), at
	if !tk.teamNews() || tk.news() {
		t.Error("a second question is news to the team only")
	}
}
