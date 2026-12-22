package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"log"
	"net"
	"net/url"
	"regexp"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

// "Connect your AI": the ways a person's own assistant (Claude, ChatGPT,
// Claude Code, Codex, Cursor…) gets into their canvases through /mcp.
//
// Either they make an app password here and give it to the assistant, or the
// assistant sends them to /connect (OAuth 2.1 with PKCE) where they sign in
// and say yes. Both end in an AIKey: a token of which only the hash is kept,
// with what it may do and on which canvases. A key acts as its person and
// never beyond their role. Changing the password, or signing out everywhere,
// ends every key too.

type AIKey struct {
	ID       string   `json:"id"`
	User     string   `json:"user"`
	Name     string   `json:"name"`
	Hash     string   `json:"hash"`
	Write    bool     `json:"write"`              // may change canvases, not only read them
	Canvases []string `json:"canvases,omitempty"` // only these; none means all of the person's
	OAuth    bool     `json:"oauth,omitempty"`
	Epoch    int      `json:"epoch"`
	Time     int64    `json:"time"`
	Used     int64    `json:"used,omitempty"`
}

const maxAIKeys = 20

var (
	aiMu   sync.Mutex
	aiKeys []*AIKey
)

func loadAIKeys() {
	if raw, ok := readStore("aikeys", "aikeys.json"); ok {
		if err := json.Unmarshal(raw, &aiKeys); err != nil {
			log.Printf("yapay zeka anahtarları okunamadı: %v", err)
		}
	}
}

// saveAIKeys is called with aiMu held.
func saveAIKeys() {
	raw, _ := json.Marshal(aiKeys)
	dbPut("aikeys", raw)
}

func aiHash(token string) string {
	h := sha256.Sum256([]byte("purjam-ai:" + token))
	return hex.EncodeToString(h[:])
}

func secretToken(prefix string) string {
	b := make([]byte, 32)
	rand.Read(b)
	return prefix + base64.RawURLEncoding.EncodeToString(b)
}

// userEpoch is the account's sign-out counter, or -1 when it is gone or disabled.
func userEpoch(uid string) int {
	authMu.Lock()
	defer authMu.Unlock()
	if u := findUser(uid); u != nil && !u.Disabled {
		return u.Epoch
	}
	return -1
}

// alive reports whether the key still opens anything.
func (k *AIKey) alive() bool { return k.Epoch == userEpoch(k.User) }

// makeAIKey stores a new key and returns its token, which is never seen again.
func makeAIKey(u *User, name string, write bool, only []string, oauth bool) (string, *AIKey) {
	mu.Lock()
	keep := []string{}
	for _, id := range only {
		if cv := findCanvas(id); cv != nil && visible(cv, u.ID) && !slices.Contains(keep, id) {
			keep = append(keep, id)
		}
	}
	mu.Unlock()
	if len(only) > 0 && len(keep) == 0 {
		return "", nil // never widen "these" to "all"
	}
	if len(keep) == 0 {
		keep = nil
	}
	token := secretToken("pj_")
	k := &AIKey{ID: randomID(), User: u.ID, Name: cut(cleanName(name, "Yapay zeka"), 24), Hash: aiHash(token), Write: write, Canvases: keep, OAuth: oauth, Epoch: userEpoch(u.ID), Time: nowMs()}
	aiMu.Lock()
	defer aiMu.Unlock()
	mine := 0
	for _, x := range aiKeys {
		if x.User == u.ID && x.Epoch == k.Epoch {
			mine++
		}
	}
	if mine >= maxAIKeys {
		return "", nil
	}
	aiKeys = slices.DeleteFunc(aiKeys, func(x *AIKey) bool { return x.User == u.ID && x.Epoch != k.Epoch }) // dead ones
	aiKeys = append(aiKeys, k)
	saveAIKeys()
	return token, k
}

// aiKeyFor finds the living key of a request's bearer token.
func aiKeyFor(c *gin.Context) *AIKey {
	kind, token, _ := strings.Cut(c.GetHeader("Authorization"), " ")
	token = strings.TrimSpace(token)
	if !strings.EqualFold(kind, "Bearer") || !strings.HasPrefix(token, "pj_") || len(token) > 100 {
		return nil
	}
	h := aiHash(token)
	aiMu.Lock()
	var found *AIKey
	for _, k := range aiKeys {
		if subtle.ConstantTimeCompare([]byte(k.Hash), []byte(h)) == 1 {
			if now := nowMs(); now-k.Used > 60*1000 {
				k.Used = now
				saveAIKeys()
			}
			cp := *k
			found = &cp
		}
	}
	aiMu.Unlock()
	if found == nil || !found.alive() {
		return nil
	}
	return found
}

func dropAIKeys(match func(*AIKey) bool) int {
	aiMu.Lock()
	gone := []string{}
	aiKeys = slices.DeleteFunc(aiKeys, func(k *AIKey) bool {
		if match(k) {
			gone = append(gone, k.ID)
			return true
		}
		return false
	})
	if len(gone) > 0 {
		saveAIKeys()
	}
	aiMu.Unlock()
	for _, id := range gone {
		endAgents(id)
	}
	return len(gone)
}

/* ---------- the window in the app ---------- */

func aiCanvases(uid string) []gin.H {
	mu.Lock()
	defer mu.Unlock()
	out := []gin.H{}
	for _, cv := range canvases {
		if visible(cv, uid) && canEnter(cv, "", uid) && !closedToLinks(cv) {
			out = append(out, gin.H{"id": cv.ID, "name": cv.Name, "role": roleOf(cv, uid)})
		}
	}
	return out
}

func aiOverview(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	type key struct {
		ID       string   `json:"id"`
		Name     string   `json:"name"`
		Write    bool     `json:"write"`
		Canvases []string `json:"canvases"`
		OAuth    bool     `json:"oauth"`
		Time     int64    `json:"time"`
		Used     int64    `json:"used"`
	}
	epoch, keys := userEpoch(u.ID), []key{}
	aiMu.Lock()
	for _, k := range aiKeys {
		if k.User == u.ID && k.Epoch == epoch {
			keys = append(keys, key{k.ID, k.Name, k.Write, k.Canvases, k.OAuth, k.Time, k.Used})
		}
	}
	aiMu.Unlock()
	sort.Slice(keys, func(i, j int) bool { return keys[i].Time > keys[j].Time })
	c.JSON(200, gin.H{"url": publicURL(c) + "/mcp", "keys": keys, "canvases": aiCanvases(u.ID), "max": maxAIKeys})
}

func aiKeyNew(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct {
		Name     string   `json:"name"`
		Write    bool     `json:"write"`
		Canvases []string `json:"canvases"`
	}
	if c.ContentType() != "application/json" || c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	token, k := makeAIKey(u, req.Name, req.Write, req.Canvases, false)
	if k == nil {
		c.JSON(400, gin.H{"error": "Bağlantı eklenemedi. En çok 20 yapay zeka bağlayabilirsin; kullanmadığın birini kaldır."})
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"token": token, "id": k.ID, "name": k.Name})
}

func aiKeyDrop(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct {
		ID string `json:"id"`
	}
	if c.ContentType() != "application/json" || c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	if dropAIKeys(func(k *AIKey) bool { return k.ID == req.ID && k.User == u.ID }) == 0 {
		c.JSON(404, gin.H{"error": "Bağlantı bulunamadı"})
		return
	}
	c.JSON(200, gin.H{"ok": true})
}

/* ---------- OAuth: "sign in and allow" ---------- */

// A client registers itself (RFC 7591). Nothing is stored: its id carries its
// name and addresses, signed.
type oauthClient struct {
	Name string   `json:"n"`
	Back []string `json:"r"`
}

func (o oauthClient) id() string {
	raw, _ := json.Marshal(o)
	p := base64.RawURLEncoding.EncodeToString(raw)
	return p + "." + sign("oauthclient:"+p)
}

func readClient(id string) *oauthClient {
	p, sig, ok := strings.Cut(id, ".")
	if !ok || subtle.ConstantTimeCompare([]byte(sig), []byte(sign("oauthclient:"+p))) != 1 {
		return nil
	}
	raw, err := base64.RawURLEncoding.DecodeString(p)
	var o oauthClient
	if err != nil || json.Unmarshal(raw, &o) != nil {
		return nil
	}
	return &o
}

var appScheme = regexp.MustCompile(`^[a-z][a-z0-9+.\-]{2,40}$`)

func loopback(h string) bool {
	ip := net.ParseIP(h)
	return h == "localhost" || (ip != nil && ip.IsLoopback())
}

// goodBack: https, this computer, or an app's own scheme (cursor://…). Never
// one a browser runs or reads itself.
func goodBack(s string) bool {
	u, err := url.Parse(s)
	if err != nil || len(s) > 400 || u.Fragment != "" || u.User != nil || strings.ContainsAny(s, "\\ \t\r\n\"'<>") {
		return false
	}
	switch u.Scheme {
	case "https":
		return u.Host != ""
	case "http":
		return loopback(u.Hostname())
	case "javascript", "data", "vbscript", "file", "blob", "about", "filesystem", "view-source", "mailto", "tel", "sms":
		return false
	}
	return appScheme.MatchString(u.Scheme) && strings.HasPrefix(s, u.Scheme+"://")
}

// allows compares exactly; a program on this computer may pick any port.
func (o *oauthClient) allows(back string) bool {
	if !goodBack(back) {
		return false
	}
	for _, r := range o.Back {
		if r == back {
			return true
		}
		a, err1 := url.Parse(r)
		b, err2 := url.Parse(back)
		if err1 == nil && err2 == nil && a.Scheme == "http" && b.Scheme == "http" && a.Hostname() == b.Hostname() && loopback(a.Hostname()) && a.Path == b.Path && a.RawQuery == b.RawQuery {
			return true
		}
	}
	return false
}

func oauthResource(c *gin.Context) {
	base := publicURL(c)
	c.JSON(200, gin.H{"resource": base + "/mcp", "authorization_servers": []string{base}, "scopes_supported": []string{"canvas"},
		"bearer_methods_supported": []string{"header"}, "resource_name": "PurJam"})
}

func oauthServer(c *gin.Context) {
	base := publicURL(c)
	c.JSON(200, gin.H{"issuer": base, "authorization_endpoint": base + "/connect", "token_endpoint": base + "/oauth/token", "registration_endpoint": base + "/oauth/register",
		"response_types_supported": []string{"code"}, "grant_types_supported": []string{"authorization_code"}, "code_challenge_methods_supported": []string{"S256"},
		"token_endpoint_auth_methods_supported": []string{"none"}, "scopes_supported": []string{"canvas"}, "authorization_response_iss_parameter_supported": true})
}

func oauthRegister(c *gin.Context) {
	var req struct {
		Name string   `json:"client_name"`
		Back []string `json:"redirect_uris"`
	}
	bad := func(code, why string) { c.JSON(400, gin.H{"error": code, "error_description": why}) }
	if c.ShouldBindJSON(&req) != nil {
		bad("invalid_client_metadata", "not JSON")
		return
	}
	if len(req.Back) == 0 || len(req.Back) > 8 {
		bad("invalid_redirect_uri", "one to eight redirect_uris")
		return
	}
	for _, r := range req.Back {
		if !goodBack(r) {
			bad("invalid_redirect_uri", "https, loopback or an app scheme: "+cut(r, 200))
			return
		}
	}
	o := oauthClient{cut(cleanName(req.Name, "Yapay zeka"), 24), req.Back}
	c.Header("Cache-Control", "no-store")
	c.JSON(201, gin.H{"client_id": o.id(), "client_id_issued_at": time.Now().Unix(), "client_name": o.Name, "redirect_uris": o.Back,
		"token_endpoint_auth_method": "none", "grant_types": []string{"authorization_code"}, "response_types": []string{"code"}})
}

type askConnect struct {
	Client    string `json:"client_id" form:"client_id"`
	Back      string `json:"redirect_uri" form:"redirect_uri"`
	Type      string `json:"response_type" form:"response_type"`
	Challenge string `json:"code_challenge" form:"code_challenge"`
	Method    string `json:"code_challenge_method" form:"code_challenge_method"`
	State     string `json:"state" form:"state"`
	Resource  string `json:"resource" form:"resource"`
}

var challengeRe = regexp.MustCompile(`^[A-Za-z0-9_\-]{43}$`)

func sameResource(c *gin.Context, r string) bool {
	base := publicURL(c)
	r = strings.TrimRight(r, "/")
	return r == "" || r == base || r == base+"/mcp"
}

// check gives the client, or why this request cannot be answered.
func (a *askConnect) check(c *gin.Context) (*oauthClient, string) {
	o := readClient(a.Client)
	switch {
	case o == nil:
		return nil, "Bu bağlantı isteği tanınmadı. Yapay zekandan yeniden bağlanmayı dene."
	case !o.allows(a.Back):
		return nil, "Bu isteğin döneceği adres kayıtlı değil. Güvenlik için durduruldu."
	case a.Type != "code" || a.Method != "S256" || !challengeRe.MatchString(a.Challenge) || len(a.State) > 2000 || !sameResource(c, a.Resource):
		return nil, "Bağlantı isteği eksik ya da hatalı. Yapay zekandan yeniden bağlanmayı dene."
	}
	return o, ""
}

type oauthCode struct {
	user, client, back, challenge, name string
	epoch                               int
	write                               bool
	only                                []string
	until                               time.Time
}

var (
	codeMu sync.Mutex
	codes  = map[string]*oauthCode{}
)

func connectAsk(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var a askConnect
	c.ShouldBindQuery(&a)
	o, why := a.check(c)
	if o == nil {
		c.JSON(400, gin.H{"error": why})
		return
	}
	to, _ := url.Parse(a.Back)
	where := to.Host
	if to.Scheme != "https" && to.Scheme != "http" {
		where = to.Scheme + "://"
	}
	c.JSON(200, gin.H{"name": o.Name, "to": where, "local": loopback(to.Hostname()), "user": gin.H{"name": u.Name, "email": u.Email}, "canvases": aiCanvases(u.ID)})
}

// connectAllow is the person's answer. JSON only, with a SameSite cookie:
// another site cannot say yes for them.
func connectAllow(c *gin.Context) {
	u := signedIn(c)
	if u == nil {
		return
	}
	var req struct {
		askConnect
		Allow    bool     `json:"allow"`
		Write    bool     `json:"write"`
		Canvases []string `json:"canvases"`
	}
	if c.ContentType() != "application/json" || c.ShouldBindJSON(&req) != nil {
		c.JSON(400, gin.H{"error": "Geçersiz istek"})
		return
	}
	o, why := req.check(c)
	if o == nil {
		c.JSON(400, gin.H{"error": why})
		return
	}
	to, _ := url.Parse(req.Back)
	q := to.Query()
	q.Set("iss", publicURL(c))
	if req.State != "" {
		q.Set("state", req.State)
	}
	if !req.Allow {
		q.Set("error", "access_denied")
	} else {
		code := secretToken("")
		codeMu.Lock()
		for k, v := range codes {
			if time.Now().After(v.until) {
				delete(codes, k)
			}
		}
		if len(codes) > 5000 {
			codeMu.Unlock()
			c.JSON(503, gin.H{"error": "Sunucu yoğun, biraz sonra yeniden dene"})
			return
		}
		codes[aiHash(code)] = &oauthCode{u.ID, req.Client, req.Back, req.Challenge, o.Name, userEpoch(u.ID), req.Write, req.Canvases, time.Now().Add(3 * time.Minute)}
		codeMu.Unlock()
		q.Set("code", code)
	}
	to.RawQuery = q.Encode()
	c.Header("Cache-Control", "no-store")
	c.JSON(200, gin.H{"to": to.String()})
}

func oauthToken(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	bad := func(code, why string) { c.JSON(400, gin.H{"error": code, "error_description": why}) }
	if c.PostForm("grant_type") != "authorization_code" {
		bad("unsupported_grant_type", "authorization_code only")
		return
	}
	h := aiHash(c.PostForm("code"))
	codeMu.Lock()
	v := codes[h]
	delete(codes, h) // once, whatever comes of it
	codeMu.Unlock()
	sum := sha256.Sum256([]byte(c.PostForm("code_verifier")))
	switch {
	case v == nil || time.Now().After(v.until) || v.epoch != userEpoch(v.user):
		bad("invalid_grant", "the code is unknown, used or expired")
	case (c.PostForm("client_id") != v.client) || c.PostForm("redirect_uri") != v.back:
		bad("invalid_grant", "client or redirect_uri does not match")
	case subtle.ConstantTimeCompare([]byte(base64.RawURLEncoding.EncodeToString(sum[:])), []byte(v.challenge)) != 1:
		bad("invalid_grant", "code_verifier does not match")
	case !sameResource(c, c.PostForm("resource")):
		bad("invalid_target", "unknown resource")
	default:
		token, k := makeAIKey(&User{ID: v.user}, v.name, v.write, v.only, true)
		if k == nil {
			bad("invalid_grant", "this account has too many connections, or no access to the chosen canvases")
			return
		}
		c.JSON(200, gin.H{"access_token": token, "token_type": "Bearer", "scope": "canvas"})
	}
}
