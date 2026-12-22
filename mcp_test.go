package main

import (
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

type aiRig struct {
	t      *testing.T
	r      *gin.Engine
	cv     *Canvas
	cookie []*http.Cookie
}

func aiSetup(t *testing.T) *aiRig {
	gin.SetMode(gin.TestMode)
	cv := hubSetup(t)
	authMu.Lock()
	oldAcc := accounts
	accounts = accountsFile{Users: []*User{{ID: "own", Name: "Bora Test"}, {ID: "mem", Name: "Emma Test"}}}
	authMu.Unlock()
	aiMu.Lock()
	oldKeys := aiKeys
	aiKeys = nil
	aiMu.Unlock()
	t.Cleanup(func() {
		agentsMu.Lock()
		agents = map[string]*agent{}
		agentsMu.Unlock()
		authMu.Lock()
		accounts = oldAcc
		authMu.Unlock()
		aiMu.Lock()
		aiKeys = oldKeys
		aiMu.Unlock()
	})
	r := gin.New()
	r.Any("/mcp", mcp)
	r.GET("/.well-known/oauth-protected-resource", oauthResource)
	r.GET("/.well-known/oauth-authorization-server", oauthServer)
	r.POST("/oauth/register", oauthRegister)
	r.POST("/oauth/token", oauthToken)
	r.GET("/api/ai", aiOverview)
	r.POST("/api/ai/key", aiKeyNew)
	r.POST("/api/ai/drop", aiKeyDrop)
	r.GET("/api/ai/ask", connectAsk)
	r.POST("/api/ai/allow", connectAllow)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	c.Request = httptest.NewRequest("POST", "/", nil)
	setSession(c, &User{ID: "own"})
	return &aiRig{t, r, cv, w.Result().Cookies()}
}

func (g *aiRig) http(method, path, body, kind string, head map[string]string, signed bool) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if kind != "" {
		req.Header.Set("Content-Type", kind)
	}
	for k, v := range head {
		req.Header.Set(k, v)
	}
	if signed {
		for _, c := range g.cookie {
			req.AddCookie(c)
		}
	}
	w := httptest.NewRecorder()
	g.r.ServeHTTP(w, req)
	return w
}

func (g *aiRig) rpc(token, method string, params any) (map[string]any, *httptest.ResponseRecorder) {
	raw, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
	w := g.http("POST", "/mcp", string(raw), "application/json", map[string]string{"Authorization": "Bearer " + token}, false)
	var out map[string]any
	json.Unmarshal(w.Body.Bytes(), &out)
	return out, w
}

func (g *aiRig) call(token, tool, args string) (map[string]any, string, bool) {
	g.t.Helper()
	out, w := g.rpc(token, "tools/call", map[string]any{"name": tool, "arguments": json.RawMessage(args)})
	res, _ := out["result"].(map[string]any)
	if res == nil {
		g.t.Fatalf("%s: %s", tool, w.Body)
	}
	data, _ := res["structuredContent"].(map[string]any)
	text := res["content"].([]any)[0].(map[string]any)["text"].(string)
	return data, text, res["isError"].(bool)
}

func (g *aiRig) key(write bool, only ...string) string {
	g.t.Helper()
	token, k := makeAIKey(&User{ID: "own"}, "Claude", write, only, false)
	if k == nil {
		g.t.Fatal("no key")
	}
	return token
}

func TestMCPProtocol(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	w := g.http("POST", "/mcp", `{}`, "application/json", nil, false)
	if w.Code != 401 || !strings.Contains(w.Header().Get("WWW-Authenticate"), `resource_metadata="http://example.com/.well-known/oauth-protected-resource"`) {
		t.Fatal(w.Code, w.Header())
	}
	if _, w := g.rpc("pj_wrong", "ping", nil); w.Code != 401 {
		t.Error("a made-up token got in")
	}
	auth := map[string]string{"Authorization": "Bearer " + tok}
	if w := g.http("GET", "/mcp", "", "", auth, false); w.Code != 405 {
		t.Error("GET", w.Code)
	}
	if w := g.http("POST", "/mcp", `{"jsonrpc":"2.0","method":"notifications/initialized"}`, "application/json", auth, false); w.Code != 202 || w.Body.Len() != 0 {
		t.Error("notification", w.Code, w.Body)
	}
	auth["Origin"] = "https://evil.example"
	if w := g.http("POST", "/mcp", `{"jsonrpc":"2.0","id":1,"method":"ping"}`, "application/json", auth, false); w.Code != 403 {
		t.Error("another site may call", w.Code)
	}
	delete(auth, "Origin")

	old, _ := g.rpc(tok, "initialize", map[string]any{"protocolVersion": "2025-06-18", "capabilities": map[string]any{}})
	if r := old["result"].(map[string]any); r["protocolVersion"] != "2025-06-18" || r["serverInfo"] == nil || r["resultType"] != nil {
		t.Error(old)
	}
	meta := map[string]any{"_meta": map[string]any{"io.modelcontextprotocol/protocolVersion": mcpNew}}
	d, _ := g.rpc(tok, "server/discover", meta)
	if r := d["result"].(map[string]any); r["resultType"] != "complete" || r["ttlMs"] == nil || r["supportedVersions"].([]any)[0] != mcpNew {
		t.Error(d)
	}
	auth["MCP-Protocol-Version"] = "2025-06-18"
	raw, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": meta})
	if w := g.http("POST", "/mcp", string(raw), "application/json", auth, false); w.Code != 400 || !strings.Contains(w.Body.String(), "-32020") {
		t.Error("header mismatch", w.Code, w.Body)
	}
	if _, w := g.rpc(tok, "tools/list", map[string]any{"_meta": map[string]any{"io.modelcontextprotocol/protocolVersion": "2099-01-01"}}); w.Code != 400 || !strings.Contains(w.Body.String(), "-32022") {
		t.Error(w.Code, w.Body)
	}

	list, _ := g.rpc(tok, "tools/list", nil)
	all := list["result"].(map[string]any)["tools"].([]any)
	for _, x := range all { // every schema is a proper one
		if s := x.(map[string]any)["inputSchema"].(map[string]any); s["type"] != "object" || s["properties"] == nil {
			t.Error(x)
		}
	}
	ro := g.key(false)
	list, _ = g.rpc(ro, "tools/list", nil)
	if n := len(list["result"].(map[string]any)["tools"].([]any)); n != 3 || len(all) != len(aiTools) {
		t.Error("tools", n, len(all))
	}
	if _, text, bad := g.call(ro, "add_cards", `{"cards":[{"title":"x"}]}`); !bad || !strings.Contains(text, "only read") {
		t.Error(text)
	}
	p, _ := g.rpc(tok, "prompts/get", map[string]any{"name": "repo_status", "arguments": map[string]string{"repo": "a/b"}})
	if s := string(marshal(p)); !strings.Contains(s, "(a/b)") {
		t.Error(s)
	}
	if p, _ := g.rpc(tok, "prompts/get", map[string]any{"name": "plan"}); p["error"] == nil {
		t.Error("a missing argument went through")
	}
}

func TestAIPlans(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	d, text, bad := g.call(tok, "add_cards", `{"section":"Lansman","cards":[{"ref":"a","title":"Bir","tasks":["x",{"text":"y","done":true}]},{"ref":"b","title":"İki","color":"red","minutes":25},{"ref":"c","kind":"shape","title":"Üç","color":"red"},{"ref":"d","kind":"doc","text":"# Başlık\n- bir\n- [x] iki\n| a | b |\n|---|---|\n| 1 | 2 |"}],"links":[{"from":"a","to":"b"},{"from":"b","to":"c"}]}`)
	if bad {
		t.Fatal(text)
	}
	b := g.cv.Board
	ids := d["ids"].(map[string]any)
	if len(b.Cards) != 5 || len(b.Links) != 2 {
		t.Fatal(len(b.Cards), len(b.Links))
	}
	a, two, three, doc := b.card(ids["a"].(string)), b.card(ids["b"].(string)), b.card(ids["c"].(string)), b.card(ids["d"].(string))
	if !a.Tasks || a.Body != "x\ny" || !a.Done[1] || two.Color != 3 || three.Color != 2 || doc.Blocks[2].T != "todo" || len(doc.Blocks[3].Rows) != 2 {
		t.Errorf("%+v %+v %+v %+v", a, two, three, doc)
	}
	sec := b.card(ids["section"].(string))
	for _, c := range []*Card{a, two, three, doc} {
		if sectionOf(b.Cards, c) != sec.ID {
			t.Error("outside its section", c.Title, c.X, c.Y, sec)
		}
	}
	if !(a.X+260 < two.X && two.X+260 < three.X) {
		t.Error("the steps are not left to right", a.X, two.X, three.X)
	}
	if !strings.HasPrefix(a.Author, "Claude") {
		t.Error("author", a.Author)
	}

	// one call, one step back
	if _, text, bad := g.call(tok, "update_cards", `{"cards":[{"id":"`+a.ID+`","title":"Yeni","tasks":[{"text":"x","done":true}]},{"id":"`+two.ID+`","finished":true},{"id":"yok","title":"z"}]}`); bad || !strings.Contains(text, "no card yok") {
		t.Error(text)
	}
	if a = b.card(a.ID); a.Title != "Yeni" || !a.Done[0] || a.Owner != "" || !b.card(two.ID).Finished {
		t.Errorf("%+v", a)
	}
	if len(b.Wins) != 0 {
		t.Error("an AI's ticks counted as someone's streak")
	}
	g.call(tok, "undo", `{}`)
	if a = b.card(a.ID); a.Title != "Bir" || len(a.Done) != 2 || b.card(two.ID).Finished {
		t.Errorf("%+v", a)
	}
	agentsMu.Lock()
	var ag *agent
	for _, x := range agents {
		ag = x
	}
	agentsMu.Unlock()
	ag.leave() // and the person can still take it back
	hub.clients["o"] = newClient(g.cv.ID, "own", roleOwner)
	hub.clients["m"] = newClient(g.cv.ID, "mem", roleEdit)
	publish("m", g.cv.ID, Command{Type: "aiUndo", ID: ag.id})
	if len(b.Cards) != 5 {
		t.Error("someone else undid it")
	}
	publish("o", g.cv.ID, Command{Type: "aiUndo", ID: ag.id})
	if len(b.Cards) != 0 || len(b.Links) != 0 {
		t.Error("not undone in one step", len(b.Cards), len(b.Links))
	}
}

func TestAIArrangesAndConnects(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	b := g.cv.Board
	b.Cards = []*Card{{ID: "a", Title: "a", X: 0}, {ID: "b", Title: "b", X: 50}, {ID: "c", Title: "c", X: 90}, {ID: "l", Title: "kilitli", Locked: true, X: 1000}}
	d, text, bad := g.call(tok, "arrange", `{"groups":[{"title":"İş","ids":["a","b"]},{"title":"Ev","ids":["c","l"]}]}`)
	if bad || d["done"].(float64) != 3 || !strings.Contains(text, "is locked") {
		t.Fatal(text)
	}
	ids := d["ids"].(map[string]any)
	if sectionOf(b.Cards, b.card("a")) != ids["İş"] || sectionOf(b.Cards, b.card("b")) != ids["İş"] || sectionOf(b.Cards, b.card("c")) != ids["Ev"] || b.card("l").X != 1000 {
		t.Error(text)
	}
	if _, text, bad := g.call(tok, "connect_cards", `{"links":[{"from":"a","to":"l"},{"from":"a","to":"yok"}]}`); bad || len(b.Links) != 1 || !strings.Contains(text, "no card yok") {
		t.Error(text)
	}
	g.call(tok, "connect_cards", `{"remove":[{"from":"l","to":"a"}]}`)
	if len(b.Links) != 0 {
		t.Error("the link is still there")
	}
	if _, _, bad := g.call(tok, "delete_cards", `{"ids":["a","l"]}`); bad || b.card("a") != nil || b.card("l") == nil {
		t.Error("deleting")
	}
}

func TestLiveBoard(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	set := func(cols string) *Card {
		t.Helper()
		d, text, bad := g.call(tok, "set_board", `{"key":"github:a/b","title":"a/b","summary":"iyi","columns":`+cols+`}`)
		if bad {
			t.Fatal(text)
		}
		return g.cv.Board.card(d["ids"].(map[string]any)["board"].(string))
	}
	c := set(`[{"name":"Açık","items":[{"ref":"pr-1","text":"Giriş","url":"https://x.test/1","tone":"green"},{"ref":"pr-2","text":"Harita"}]},{"name":"Bitti","items":[]}]`)
	id := c.Cols[0].Items[0].ID
	hub.clients["o"] = newClient(g.cv.ID, "own", roleOwner)
	publish("o", g.cv.ID, Command{Type: "join", Name: "Bora"})
	publish("o", g.cv.ID, Command{Type: "kbAdd", ID: c.ID, Col: c.Cols[0].ID, Name: "elle"})
	publish("o", g.cv.ID, Command{Type: "kbPut", ID: c.ID, Col: c.Cols[0].ID, Name: "sahte"})
	c = set(`[{"name":"Açık","items":[{"ref":"pr-3","text":"Yeni","url":"javascript:alert(1)","tone":"x"}]},{"name":"Bitti","items":[{"ref":"pr-1","text":"Giriş","tone":"green"}]}]`)
	if len(g.cv.Board.Cards) != 1 || c.Live == 0 || c.Body != "iyi" {
		t.Fatalf("%+v", c)
	}
	open, done := c.Cols[0].Items, c.Cols[1].Items
	if len(open) != 2 || open[0].Text != "Yeni" || open[0].URL != "" || open[0].Tone != "" || open[1].Text != "elle" || len(done) != 1 || done[0].ID != id {
		t.Errorf("%s", marshal(c.Cols))
	}
}

func TestAICalendarAndKanban(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	d, text, bad := g.call(tok, "edit_calendar", `{"add":[{"date":"2026-03-02","time":"09:00","end":"10:30","text":"Toplantı"},{"date":"2026-03-03","text":"Yürüyüş"}]}`)
	if bad {
		t.Fatal(text)
	}
	c := g.cv.Board.card(d["ids"].(map[string]any)["calendar"].(string))
	if len(c.Cal) != 2 || c.Cal[0].End != "10:30" {
		t.Fatalf("%s", marshal(c.Cal))
	}
	g.call(tok, "edit_calendar", `{"update":[{"id":"`+c.Cal[0].ID+`","date":"2026-03-05","done":true}],"remove":["`+c.Cal[1].ID+`"]}`)
	c = g.cv.Board.card(c.ID)
	if len(c.Cal) != 1 || c.Cal[0].Date != "2026-03-05" || c.Cal[0].Time != "09:00" || c.Cal[0].End != "10:30" || !c.Cal[0].Done {
		t.Errorf("%s", marshal(c.Cal))
	}
	d, _, _ = g.call(tok, "add_cards", `{"cards":[{"ref":"k","kind":"kanban","title":"İş","columns":[{"name":"Yap","items":["bir"]},{"name":"Bitti"}]}]}`)
	k := d["ids"].(map[string]any)["k"].(string)
	item := g.cv.Board.card(k).Cols[0].Items[0].ID
	if _, text, bad := g.call(tok, "edit_kanban", `{"card":"`+k+`","move":[{"item":"`+item+`","column":"bitti"}],"add":[{"column":"Yap","text":"iki"}]}`); bad {
		t.Error(text)
	}
	if c := g.cv.Board.card(k); c.Cols[0].Items[0].Text != "iki" || c.Cols[1].Items[0].Text != "bir" {
		t.Errorf("%s", marshal(c.Cols))
	}
}

// A key reaches what its person may see and change, and only the canvases it was given.
func TestAIKeyLimits(t *testing.T) {
	g := aiSetup(t)
	mu.Lock()
	other := newCanvas("Diğer", "own")
	secret := newCanvas("Yabancı", "mem")
	mu.Unlock()
	one := g.key(true, g.cv.ID)
	if d, _, _ := g.call(one, "list_canvases", `{}`); len(d["canvases"].([]any)) != 1 {
		t.Error(d)
	}
	for _, id := range []string{other.ID, "Diğer", secret.ID} {
		if _, text, bad := g.call(one, "read_canvas", `{"canvas":"`+id+`"}`); !bad {
			t.Error(text)
		}
	}
	if _, _, bad := g.call(one, "create_canvas", `{"name":"x"}`); !bad {
		t.Error("made a canvas beyond its list")
	}
	if token, _ := makeAIKey(&User{ID: "own"}, "x", true, []string{secret.ID}, false); token != "" {
		t.Error("a key for a canvas that is not theirs")
	}
	if _, _, bad := g.call(g.key(true), "read_canvas", `{"canvas":"`+secret.ID+`"}`); !bad {
		t.Error("read someone else's canvas")
	}

	// a viewer's AI reads what they see and writes nothing
	mu.Lock()
	g.cv.Members["mem"] = roleView
	g.cv.Board.Cards = []*Card{{ID: "p", Title: "gizli iş", NoSee: []string{roleView}}, {ID: "q", Title: "açık iş"}}
	mu.Unlock()
	mem, _ := makeAIKey(&User{ID: "mem"}, "Claude", true, nil, false)
	if _, text, _ := g.call(mem, "read_canvas", `{"canvas":"`+g.cv.ID+`"}`); strings.Contains(text, "gizli") || !strings.Contains(text, "açık") {
		t.Error(text)
	}
	if _, text, _ := g.call(mem, "search", `{"query":"iş"}`); strings.Contains(text, "gizli") {
		t.Error(text)
	}
	if _, _, bad := g.call(mem, "add_cards", `{"canvas":"`+g.cv.ID+`","cards":[{"title":"x"}]}`); !bad {
		t.Error("a viewer's AI wrote")
	}
	mu.Lock()
	g.cv.Members["mem"] = roleEdit
	g.cv.Board.Cards[0].NoSee = []string{roleEdit}
	mu.Unlock()
	if _, text, _ := g.call(mem, "update_cards", `{"canvas":"`+g.cv.ID+`","cards":[{"id":"p","title":"x"}]}`); !strings.Contains(text, "no card p") || g.cv.Board.card("p").Title != "gizli iş" {
		t.Error(text)
	}

	// a new password ends every key
	authMu.Lock()
	findUser("own").Epoch++
	authMu.Unlock()
	if _, w := g.rpc(one, "ping", nil); w.Code != 401 {
		t.Error("the key outlived the password", w.Code)
	}
}

func TestAIStop(t *testing.T) {
	g := aiSetup(t)
	tok := g.key(true)
	g.call(tok, "add_cards", `{"cards":[{"title":"x"}]}`)
	agentsMu.Lock()
	for _, a := range agents {
		a.stop()
	}
	agentsMu.Unlock()
	if _, text, bad := g.call(tok, "add_cards", `{"cards":[{"title":"y"}]}`); !bad || !strings.Contains(text, "Stop") || len(g.cv.Board.Cards) != 1 {
		t.Error(text)
	}
	w := g.http("GET", "/api/ai", "", "", nil, true)
	var o struct{ Keys []struct{ ID string } }
	json.Unmarshal(w.Body.Bytes(), &o)
	if len(o.Keys) != 1 || strings.Contains(w.Body.String(), aiKeys[0].Hash) {
		t.Fatal(w.Body)
	}
	if w := g.http("POST", "/api/ai/drop", `{"id":"`+o.Keys[0].ID+`"}`, "application/json", nil, true); w.Code != 200 {
		t.Error(w.Code, w.Body)
	}
	if _, w := g.rpc(tok, "ping", nil); w.Code != 401 || len(agents) != 0 {
		t.Error("a removed key still works", w.Code, len(agents))
	}
}

func TestConnectOAuth(t *testing.T) {
	g := aiSetup(t)
	reg := func(back string) (int, map[string]any) {
		w := g.http("POST", "/oauth/register", `{"client_name":"Claude","redirect_uris":["`+back+`"]}`, "application/json", nil, false)
		var o map[string]any
		json.Unmarshal(w.Body.Bytes(), &o)
		return w.Code, o
	}
	for _, bad := range []string{"javascript:alert(1)", "http://evil.example/cb", "data:text/html,x", "https://u:p@x.test/", "/cb", "javascript://x/%0aalert(1)"} {
		if code, _ := reg(bad); code != 400 {
			t.Error("took", bad)
		}
	}
	back := "https://claude.ai/api/mcp/auth_callback"
	_, o := reg(back)
	id := o["client_id"].(string)
	verifier := strings.Repeat("v", 50)
	sum := sha256.Sum256([]byte(verifier))
	ask := map[string]any{"client_id": id, "redirect_uri": back, "response_type": "code", "code_challenge": base64.RawURLEncoding.EncodeToString(sum[:]), "code_challenge_method": "S256", "state": "s1", "resource": "http://example.com/mcp"}
	allow := func(more map[string]any, signed bool) *httptest.ResponseRecorder {
		m := map[string]any{"allow": true, "write": true}
		for k, v := range ask {
			m[k] = v
		}
		for k, v := range more {
			m[k] = v
		}
		raw, _ := json.Marshal(m)
		return g.http("POST", "/api/ai/allow", string(raw), "application/json", nil, signed)
	}
	if w := allow(nil, false); w.Code != 401 {
		t.Error("allowed without signing in", w.Code)
	}
	for _, more := range []map[string]any{{"redirect_uri": "https://evil.example/"}, {"client_id": id + "x"}, {"code_challenge_method": "plain"}, {"resource": "https://other.test/mcp"}} {
		if w := allow(more, true); w.Code != 400 {
			t.Error(more, w.Code)
		}
	}
	code := func(w *httptest.ResponseRecorder) url.Values {
		var to struct{ To string }
		json.Unmarshal(w.Body.Bytes(), &to)
		u, _ := url.Parse(to.To)
		if !strings.HasPrefix(to.To, back+"?") || u.Query().Get("state") != "s1" || u.Query().Get("iss") != "http://example.com" {
			t.Error(to.To)
		}
		return u.Query()
	}
	if q := code(allow(map[string]any{"allow": false}, true)); q.Get("error") != "access_denied" || q.Get("code") != "" {
		t.Error(q)
	}
	token := func(form url.Values) (int, map[string]any) {
		w := g.http("POST", "/oauth/token", form.Encode(), "application/x-www-form-urlencoded", nil, false)
		var o map[string]any
		json.Unmarshal(w.Body.Bytes(), &o)
		return w.Code, o
	}
	form := func(c, v string) url.Values {
		return url.Values{"grant_type": {"authorization_code"}, "code": {c}, "client_id": {id}, "redirect_uri": {back}, "code_verifier": {v}}
	}
	c := code(allow(nil, true)).Get("code")
	if s, _ := token(form(c, strings.Repeat("w", 50))); s != 400 {
		t.Error("a wrong verifier went through")
	}
	if s, _ := token(form(c, verifier)); s != 400 {
		t.Error("a code worked twice")
	}
	c = code(allow(nil, true)).Get("code")
	s, out := token(form(c, verifier))
	if s != 200 || out["token_type"] != "Bearer" {
		t.Fatal(s, out)
	}
	if _, text, bad := g.call(out["access_token"].(string), "add_cards", `{"cards":[{"title":"x"}]}`); bad {
		t.Error(text)
	}
	// a program on this computer picks its port when it starts
	_, o = reg("http://localhost:1234/callback")
	cl := readClient(o["client_id"].(string))
	if !cl.allows("http://localhost:9999/callback") || cl.allows("http://localhost:9999/other") || cl.allows("http://evil.example:1234/callback") {
		t.Error("loopback addresses")
	}
}
