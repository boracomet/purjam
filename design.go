package main

import (
	"bytes"
	"encoding/json"
	"log"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

// Design pages: a page of a canvas that holds frames, shapes, texts and
// pictures instead of cards (static/design.js draws them). What is drawn is
// kept out of the canvases' own document, which is written whole on every
// save: each design has a row of its own ("design:<page>"), is read when
// someone opens it, written only when it changed, and leaves the memory once
// nobody looks at it. People on it get only the parts that changed.
//
// Locks: designIO is held while a design is read from or written to the
// database, and is always taken before mu, never after it. The designs in
// memory are guarded by mu.

const pageDesign = "design" // Page.Kind

const (
	maxDesignNodes = 8000
	maxDesignBytes = 6 << 20
	maxNodeText    = 10000
	maxNodePath    = 200 << 10
	designKey      = "design:"
)

type designNode struct {
	p   string // its frame or group, "" at the top
	raw []byte
}

type Design struct {
	nodes map[string]designNode
	size  int
	rev   int64 // counts what was sent, so a browser notices what it missed
	dirty bool
	idle  time.Time // nobody has looked at it since then
}

// DesignOp is one change: S sets these fields of a node (null clears one; a
// node that is not there yet is made when S names its type), D deletes it
// with everything in it.
type DesignOp struct {
	ID string                     `json:"id"`
	S  map[string]json.RawMessage `json:"s,omitempty"`
	D  bool                       `json:"d,omitempty"`
}

var (
	designIO    sync.Mutex
	designs     = map[string]*Design{} // page id → what is open now
	designTimer *time.Timer
)

/* ---------- a node ---------- */

// dNode is everything a node may hold; anything else sent is dropped.
type dNode struct {
	ID   string   `json:"id"`
	T    string   `json:"t"`
	P    string   `json:"p,omitempty"`  // parent
	N    string   `json:"n,omitempty"`  // name
	Z    float64  `json:"z"`            // order among its siblings
	X    float64  `json:"x"`            // within its frame
	Y    float64  `json:"y"`            //
	W    float64  `json:"w"`            //
	H    float64  `json:"h"`            //
	R    float64  `json:"r,omitempty"`  // turned, degrees
	F    string   `json:"f,omitempty"`  // fill
	F2   string   `json:"f2,omitempty"` // to this colour: a gradient
	FA   *float64 `json:"fa,omitempty"` // the gradient's direction; 0 is not the same as none
	S    string   `json:"s,omitempty"`  // stroke
	SW   float64  `json:"sw,omitempty"`
	SD   bool     `json:"sd,omitempty"` // dashed
	Rad  float64  `json:"rad,omitempty"`
	O    *float64 `json:"o,omitempty"` // opacity
	Sh   int      `json:"sh,omitempty"`
	Hid  bool     `json:"hid,omitempty"`
	Lock bool     `json:"lock,omitempty"`
	NC   bool     `json:"nc,omitempty"` // a frame that does not clip
	TX   string   `json:"tx,omitempty"`
	FS   float64  `json:"fs,omitempty"`
	FW   int      `json:"fw,omitempty"`
	FF   string   `json:"ff,omitempty"`
	FN   string   `json:"fn,omitempty"` // the font it had where it was made, used by those who have it
	AL   string   `json:"al,omitempty"`
	VA   string   `json:"va,omitempty"`
	LH   float64  `json:"lh,omitempty"`
	LS   float64  `json:"ls,omitempty"`
	IT   bool     `json:"it,omitempty"`
	UL   bool     `json:"ul,omitempty"`
	AW   bool     `json:"aw,omitempty"` // the text box is as wide as its text
	Src  string   `json:"src,omitempty"`
	Fit  string   `json:"fit,omitempty"`
	IC   string   `json:"ic,omitempty"` // icon name
	A    int      `json:"a,omitempty"`  // arrowheads: 1 at the end, 2 at both
	D    string   `json:"d,omitempty"`  // a drawing, or a text's letters as they came: SVG path data, made for a box of vw x vh
	VW   float64  `json:"vw,omitempty"`
	VH   float64  `json:"vh,omitempty"`
	EO   bool     `json:"eo,omitempty"` // filled by the even-odd rule
	RC   bool     `json:"rc,omitempty"` // its line has round ends and corners

	// a frame that lays out what is in it, worked out in the browser (static/designflow.js)
	Lay string   `json:"lay,omitempty"` // row, col or grid
	Gap float64  `json:"gap,omitempty"`
	GR  *float64 `json:"gr,omitempty"` // between the lines, where it differs
	PT  float64  `json:"pt,omitempty"` // room at the edges
	PR  float64  `json:"pr,omitempty"`
	PB  float64  `json:"pb,omitempty"`
	PL  float64  `json:"pl,omitempty"`
	JC  string   `json:"jc,omitempty"` // along it: center, end, between
	AI  string   `json:"ai,omitempty"` // across: center, end
	WR  bool     `json:"wr,omitempty"` // a row that breaks into lines
	GC  int      `json:"gc,omitempty"` // columns of a grid
	HW  bool     `json:"hw,omitempty"` // as wide, as high as what is in it
	HH  bool     `json:"hh,omitempty"`
	MB  bool     `json:"mb,omitempty"` // one below the other on a phone
	// and something in such a frame
	SX  bool `json:"sx,omitempty"` // takes the room there is
	SY  bool `json:"sy,omitempty"`
	CS  int  `json:"cs,omitempty"`  // columns it spans
	Abs bool `json:"abs,omitempty"` // stays where it is put

	Ln string `json:"ln,omitempty"` // where it leads, on a site
}

var (
	designTypes = map[string]bool{"frame": true, "group": true, "rect": true, "ellipse": true, "line": true, "text": true, "image": true, "icon": true, "path": true}
	designColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$`)
	designImage = regexp.MustCompile(`^/uploads/[a-f0-9-]{16,40}\.(png|jpg|gif|webp)$`)
	designPath  = regexp.MustCompile(`^[MmLlHhVvCcSsQqTtAaZz0-9eE+\-., \n]*$`)
	designLink  = regexp.MustCompile(`^(https?://|mailto:|tel:|/|#)[^\s"'<>]*$`)
	designName  = regexp.MustCompile(`^[A-Za-z0-9_-]{1,40}$`)
	designFont  = regexp.MustCompile(`^[\p{L}\p{N}][\p{L}\p{N} ._+-]{0,59}$`)
)

func (n *dNode) clean() bool {
	if !designTypes[n.T] || !designName.MatchString(n.ID) {
		return false
	}
	if n.P != "" && !designName.MatchString(n.P) {
		n.P = ""
	}
	between := func(v *float64, lo, hi float64) {
		if math.IsNaN(*v) {
			*v = 0
		}
		*v = math.Round(min(hi, max(lo, *v))*1000) / 1000
	}
	between(&n.X, -1e6, 1e6)
	between(&n.Y, -1e6, 1e6)
	between(&n.W, 0, 1e5)
	between(&n.H, 0, 1e5)
	n.R = math.Mod(n.R, 360)
	between(&n.R, -360, 360)
	if n.FA != nil {
		between(n.FA, -360, 360)
	}
	between(&n.SW, 0, 500)
	between(&n.Rad, 0, 1e5)
	between(&n.FS, 0, 2000)
	between(&n.LH, 0, 10)
	between(&n.LS, -100, 500)
	between(&n.VW, 0, 1e5)
	between(&n.VH, 0, 1e5)
	if len(n.D) > maxNodePath || !designPath.MatchString(n.D) {
		n.D = ""
	}
	n.Z = min(1e12, max(-1e12, n.Z))
	if n.O != nil {
		between(n.O, 0, 1)
	}
	for _, c := range []*string{&n.F, &n.F2, &n.S} {
		if *c != "" && !designColor.MatchString(*c) {
			*c = ""
		}
	}
	oneOf := func(s *string, all ...string) {
		if !slices.Contains(all, *s) {
			*s = ""
		}
	}
	oneOf(&n.FF, "serif", "mono", "round", "hand")
	if n.FN != "" && !designFont.MatchString(n.FN) {
		n.FN = ""
	}
	oneOf(&n.AL, "center", "right")
	oneOf(&n.VA, "middle", "bottom")
	oneOf(&n.Fit, "contain")
	oneOf(&n.Lay, "row", "col", "grid")
	oneOf(&n.JC, "center", "end", "between")
	oneOf(&n.AI, "center", "end")
	for _, v := range []*float64{&n.PT, &n.PR, &n.PB, &n.PL} {
		between(v, 0, 1e4)
	}
	between(&n.Gap, -1e4, 1e4)
	if n.GR != nil {
		between(n.GR, -1e4, 1e4)
	}
	n.GC, n.CS = min(24, max(0, n.GC)), min(24, max(0, n.CS))
	if len(n.Ln) > 500 || !designLink.MatchString(n.Ln) {
		n.Ln = ""
	}
	n.Sh, n.A, n.FW = min(3, max(0, n.Sh)), min(2, max(0, n.A)), min(900, max(0, n.FW))
	n.N, n.TX = cutText(n.N, 80), cutText(n.TX, maxNodeText)
	if n.Src != "" && !designImage.MatchString(n.Src) {
		n.Src = ""
	}
	if n.IC != "" && !designName.MatchString(n.IC) {
		n.IC = ""
	}
	return true
}

// cutText keeps line breaks and spaces, unlike cut.
func cutText(s string, most int) string {
	if len(s) <= most {
		return s
	}
	for most > 0 && !utf8.RuneStart(s[most]) {
		most--
	}
	return s[:most]
}

/* ---------- changing a design (all with mu held) ---------- */

func (d *Design) put(n *dNode) {
	raw, _ := json.Marshal(n)
	d.size += len(raw) - len(d.nodes[n.ID].raw)
	d.nodes[n.ID] = designNode{n.P, raw}
}

// loops reports whether putting id into p would put it into itself.
func (d *Design) loops(id, p string) bool {
	for i := 0; p != ""; i++ {
		if p == id || i > 60 {
			return true
		}
		p = d.nodes[p].p
	}
	return false
}

func (d *Design) remove(id string) {
	kids := map[string][]string{}
	for k, n := range d.nodes {
		if n.p != "" {
			kids[n.p] = append(kids[n.p], k)
		}
	}
	for list := []string{id}; len(list) > 0; {
		k := list[len(list)-1]
		list = append(list[:len(list)-1], kids[k]...)
		d.size -= len(d.nodes[k].raw)
		delete(d.nodes, k)
	}
}

// apply runs the changes and gives back what really changed, for the others,
// and what came out different from what was asked, for the sender. full says
// that something new did not fit.
func (d *Design) apply(ops []DesignOp) (done, fix []DesignOp, full bool) {
	for _, op := range ops {
		old, had := d.nodes[op.ID]
		if op.D {
			if had {
				d.remove(op.ID)
				done = append(done, DesignOp{ID: op.ID, D: true})
			}
			continue
		}
		if !had && op.S["t"] == nil { // deleted meanwhile
			fix = append(fix, DesignOp{ID: op.ID, D: true})
			continue
		}
		grow := 0
		for _, v := range op.S {
			grow += len(v)
		}
		if (!had && len(d.nodes) >= maxDesignNodes) || d.size+grow > maxDesignBytes {
			full = true
			continue
		}
		all := map[string]json.RawMessage{}
		if had {
			json.Unmarshal(old.raw, &all)
			delete(op.S, "t") // what it is does not change
		}
		for k, v := range op.S {
			if string(v) == "null" {
				delete(all, k)
			} else {
				all[k] = v
			}
		}
		all["id"], _ = json.Marshal(op.ID)
		merged, _ := json.Marshal(all)
		var n dNode
		if json.Unmarshal(merged, &n) != nil || !n.clean() {
			if had {
				fix = append(fix, whole(op.ID, old.raw))
			} else {
				fix = append(fix, DesignOp{ID: op.ID, D: true})
			}
			continue
		}
		if n.P != old.p || !had {
			if _, ok := d.nodes[n.P]; (n.P != "" && !ok) || d.loops(n.ID, n.P) {
				n.P = old.p
			}
		}
		d.put(&n)
		now := map[string]json.RawMessage{}
		json.Unmarshal(d.nodes[n.ID].raw, &now)
		out := DesignOp{ID: n.ID, S: map[string]json.RawMessage{}}
		wrong := DesignOp{ID: n.ID, S: map[string]json.RawMessage{}}
		for k, v := range op.S {
			is := now[k]
			if is == nil {
				is = json.RawMessage("null")
			}
			if out.S[k] = is; !sameJSON(is, v) {
				wrong.S[k] = is
			}
		}
		done = append(done, out)
		if len(wrong.S) > 0 {
			fix = append(fix, wrong)
		}
	}
	return done, fix, full
}

// sameJSON: a value left out because it is empty is the same as that empty value.
func sameJSON(is, v json.RawMessage) bool {
	if bytes.Equal(is, v) {
		return true
	}
	if string(is) == "null" {
		return slices.Contains([]string{`0`, `""`, `false`}, string(v))
	}
	var a, b any
	return json.Unmarshal(is, &a) == nil && json.Unmarshal(v, &b) == nil && a == b
}

func whole(id string, raw []byte) DesignOp {
	op := DesignOp{ID: id}
	json.Unmarshal(raw, &op.S)
	return op
}

func (d *Design) list() []byte {
	var b bytes.Buffer
	b.Grow(d.size + len(d.nodes) + 2)
	b.WriteByte('[')
	for _, n := range d.nodes {
		if b.Len() > 1 {
			b.WriteByte(',')
		}
		b.Write(n.raw)
	}
	b.WriteByte(']')
	return b.Bytes()
}

func (d *Design) files() []string {
	var out []string
	for _, n := range d.nodes {
		if !bytes.Contains(n.raw, []byte(`"src":`)) {
			continue
		}
		var x struct{ Src string }
		if json.Unmarshal(n.raw, &x) == nil && x.Src != "" && !slices.Contains(out, x.Src) {
			out = append(out, x.Src)
		}
	}
	sort.Strings(out)
	return out
}

func readDesign(raw []byte) (*Design, error) {
	d := &Design{nodes: map[string]designNode{}, rev: nowMs(), idle: time.Now()}
	if len(raw) == 0 {
		return d, nil
	}
	var list []*dNode
	if err := json.Unmarshal(raw, &list); err != nil {
		return nil, err
	}
	for _, n := range list {
		if n != nil && n.clean() {
			d.put(n)
		}
	}
	for id, n := range d.nodes { // nothing may hang in the air
		if _, ok := d.nodes[n.p]; n.p != "" && (!ok || d.loops(id, n.p)) {
			var x dNode
			json.Unmarshal(n.raw, &x)
			x.P = ""
			d.put(&x)
		}
	}
	return d, nil
}

/* ---------- on the socket ---------- */

func (b *BoardState) isDesign(page string) bool {
	p := b.page(page)
	return p != nil && p.Kind == pageDesign
}

// cardPage is the first page that holds cards.
func (b *BoardState) cardPage() string {
	for _, p := range b.Pages {
		if p.Kind != pageDesign {
			return p.ID
		}
	}
	return ""
}

// sees reports whether a role may see a page. Called with mu held.
func (cv *Canvas) sees(role, page string) bool {
	p := cv.Board.page(page)
	if p == nil {
		return false
	}
	if role != roleOwner && strings.HasPrefix(role, "r-") && cv.role(role) == nil {
		role = anyRole
	}
	return role == roleOwner || !hiddenFrom(p.NoSee, role)
}

// designReady reads the design a command is about into memory, before mu is
// taken for the command itself.
func designReady(canvas string, m Command) {
	switch m.Type {
	case "dOpen", "dOps", "dSync", "pageDup":
	default:
		return
	}
	mu.Lock()
	cv := findCanvas(canvas)
	need := cv != nil && cv.Board.isDesign(m.ID) && designs[m.ID] == nil
	mu.Unlock()
	if need {
		openDesign(m.ID)
	}
}

func openDesign(page string) {
	designIO.Lock()
	defer designIO.Unlock()
	mu.Lock()
	have := designs[page] != nil
	mu.Unlock()
	if have {
		return
	}
	var raw []byte
	if db != nil {
		var err error
		if raw, _, err = dbRead(designKey + page); err != nil { // not "empty": that would be saved over it
			log.Printf("tasarım okunamadı (%s): %v", page, err)
			return
		}
	}
	d, err := readDesign(raw)
	if err != nil {
		log.Printf("tasarım bozuk (%s): %v", page, err)
		return
	}
	mu.Lock()
	designs[page] = d
	designSoon()
	mu.Unlock()
}

// designCommand runs dOpen, dClose, dSync and dOps, and copies a design with
// its page. Called with mu held, by publish.
func designCommand(id, role string, cv *Canvas, m Command) bool {
	b := cv.Board
	look := func(page string) {
		hub.Lock()
		if c := hub.clients[id]; c != nil {
			c.design = page
		}
		hub.Unlock()
	}
	switch m.Type {
	case "dClose":
		look("")
		return true
	case "dOpen", "dSync", "dOps":
	case "pageDup":
		src := designs[m.ID]
		if !b.isDesign(m.ID) {
			return false
		}
		if src == nil { // it could not be read: no empty copy
			sendTo(id, marshal(map[string]string{"denied": m.Type}))
			return true
		}
		at := slices.IndexFunc(b.Pages, func(p *Page) bool { return p.ID == m.ID })
		if !b.apply(id, m) {
			return true
		}
		n := &Design{nodes: make(map[string]designNode, len(src.nodes)), size: src.size, rev: nowMs(), dirty: true, idle: time.Now()}
		for k, v := range src.nodes {
			n.nodes[k] = v
		}
		designs[b.Pages[at+1].ID] = n
		designSoon()
		scheduleSave()
		broadcastBoard(cv)
		return true
	default:
		return false
	}
	d := designs[m.ID]
	if d == nil || !b.isDesign(m.ID) || !cv.sees(role, m.ID) {
		sendTo(id, marshal(map[string]any{"design": m.ID, "gone": true}))
		return true
	}
	send := func() {
		sendTo(id, []byte(`{"design":`+string(marshal(m.ID))+`,"v":`+strconv.FormatInt(d.rev, 10)+`,"nodes":`+string(d.list())+`}`))
	}
	switch m.Type {
	case "dOpen":
		look(m.ID)
		send()
	case "dSync": // V = what this browser has
		if m.V != d.rev {
			send()
		}
	case "dOps":
		ack := map[string]any{"design": m.ID, "ack": m.N}
		mayDelete, mayFile := cv.can(role, "delete"), cv.can(role, "files")
		if slices.ContainsFunc(m.Ops, func(op DesignOp) bool { return (op.D && !mayDelete) || (op.S["src"] != nil && !mayFile) }) {
			ack["no"] = "denied"
			sendTo(id, marshal(ack))
			return true
		}
		done, fix, full := d.apply(m.Ops)
		if full {
			ack["no"] = "full"
		}
		if len(fix) > 0 {
			ack["ops"] = fix
		}
		if len(done) > 0 {
			d.rev++
			d.dirty = true
			designSoon()
			msg := marshal(map[string]any{"design": m.ID, "v": d.rev, "ops": done})
			hub.Lock()
			for key, c := range hub.clients {
				if key != id && c.canvas == cv.ID && c.design == m.ID && cv.sees(c.role, m.ID) {
					c.push(msg)
				}
			}
			hub.Unlock()
		}
		ack["v"] = d.rev
		sendTo(id, marshal(ack))
	}
	return true
}

/* ---------- saving ---------- */

// designSoon gathers changes for a moment, then writes the designs that
// changed. Called with mu held.
func designSoon() {
	if designTimer != nil {
		return
	}
	designTimer = time.AfterFunc(2*time.Second, func() {
		flushDesigns()
		mu.Lock()
		designTimer = nil
		if len(designs) > 0 { // still open somewhere: look again
			designTimer = time.AfterFunc(20*time.Second, func() {
				mu.Lock()
				designTimer = nil
				designSoon()
				mu.Unlock()
			})
		}
		mu.Unlock()
	})
}

const designKeep = time.Minute // in memory after the last person left

func flushDesigns() {
	designIO.Lock()
	defer designIO.Unlock()
	mu.Lock()
	writeDesigns(false)
	mu.Unlock()
}

// writeDesigns is called with designIO and mu held. mu is let go while the
// database writes, unless the server is closing (hold).
func writeDesigns(hold bool) {
	hub.Lock()
	open := map[string]bool{}
	for _, c := range hub.clients {
		if !c.dead {
			open[c.design] = true
		}
	}
	hub.Unlock()
	ids := make([]string, 0, len(designs))
	for id := range designs {
		ids = append(ids, id)
	}
	for _, id := range ids {
		d := designs[id]
		if open[id] {
			d.idle = time.Now()
		}
		if d.dirty {
			raw := d.list()
			d.dirty = false
			if p := designPage(id); p != nil {
				if files := d.files(); !slices.Equal(files, p.Files) { // counted with the canvas's files
					p.Files = files
					scheduleSave()
				}
			}
			if !hold {
				mu.Unlock()
			}
			err := dbPut(designKey+id, raw)
			if !hold {
				mu.Lock()
			}
			if err != nil {
				d.dirty = true
			}
		}
		if !d.dirty && !open[id] && (designPage(id) == nil || time.Since(d.idle) > designKeep) {
			delete(designs, id)
		}
	}
}

func designPage(id string) *Page {
	for _, cv := range canvases {
		if p := cv.Board.page(id); p != nil && p.Kind == pageDesign {
			return p
		}
	}
	return nil
}

/* ---------- backups ---------- */

// Designs are not in the hourly copy of the canvases. One that changed since
// its last copy gets a file of its own, named by when it changed, so an
// untouched design costs nothing however old it is.

func designDir() string { return filepath.Join(backupDir(), "designs") }

func designCopies(page string) []int64 { // oldest first
	files, _ := filepath.Glob(filepath.Join(designDir(), page, "*.json"))
	var out []int64
	for _, f := range files {
		if t, err := strconv.ParseInt(strings.TrimSuffix(filepath.Base(f), ".json"), 10, 64); err == nil {
			out = append(out, t)
		}
	}
	slices.Sort(out)
	return out
}

func designCopy(page string, t int64) string {
	return filepath.Join(designDir(), page, strconv.FormatInt(t, 10)+".json")
}

// backupDesigns copies what changed, and deletes the designs whose page is
// gone; their copies stay as long as a backup of the canvases names the page.
// With no canvas given it looks at all of them. Called without locks.
func backupDesigns(only *Canvas) {
	flushDesigns()
	if db == nil {
		return
	}
	designIO.Lock()
	defer designIO.Unlock()
	rows, err := db.Query(`SELECT k, t FROM kv WHERE k LIKE 'design:%'`)
	if err != nil {
		log.Printf("tasarımlar yedeklenemedi: %v", err)
		return
	}
	at := map[string]int64{}
	for rows.Next() {
		var k string
		var t int64
		if rows.Scan(&k, &t) == nil {
			at[strings.TrimPrefix(k, designKey)] = t
		}
	}
	rows.Close()
	live := livePages(only)
	for page, t := range at {
		if !designName.MatchString(page) || (only != nil && !live[page]) {
			continue
		}
		path := designCopy(page, t)
		if _, err := os.Stat(path); err != nil {
			raw, ok := dbGet(designKey + page)
			if !ok {
				continue
			}
			os.MkdirAll(filepath.Dir(path), 0o755)
			if err := os.WriteFile(path+".tmp", raw, 0o644); err != nil {
				log.Printf("tasarım yedeklenemedi: %v", err)
				continue
			}
			if os.Rename(path+".tmp", path) != nil {
				continue
			}
		}
		if only == nil && !live[page] {
			if _, err := db.Exec(`DELETE FROM kv WHERE k = $1`, designKey+page); err != nil {
				log.Printf("silinen sayfanın tasarımı kaldırılamadı: %v", err)
			}
		}
	}
}

// livePages lists the design pages there are, on one canvas or on all, and
// those still in memory.
func livePages(only *Canvas) map[string]bool {
	mu.Lock()
	defer mu.Unlock()
	out := map[string]bool{}
	for _, cv := range canvases {
		if only != nil && cv != only {
			continue
		}
		for _, p := range cv.Board.Pages {
			if p.Kind == pageDesign {
				out[p.ID] = true
			}
		}
	}
	if only == nil {
		for id := range designs {
			out[id] = true
		}
	}
	return out
}

// backupTime is when an hourly copy was taken: the file's own time, but never
// after its hour, should the files have been copied somewhere since.
func backupTime(path string) int64 {
	base := strings.TrimSuffix(filepath.Base(path), ".json")
	if len(base) < 13 {
		return 0
	}
	hour, err := time.ParseInLocation("2006-01-02_15", base[:13], time.Local)
	if err != nil {
		return 0
	}
	t := hour.Add(time.Hour).UnixMilli()
	if info, err := os.Stat(path); err == nil {
		t = min(t, info.ModTime().UnixMilli())
	}
	return t
}

// designAt is the copy that was current at that time, or 0.
func designAt(copies []int64, t int64) int64 {
	var out int64
	for _, c := range copies {
		if c <= t {
			out = c
		}
	}
	return out
}

// pruneDesigns keeps the newest copy of each design and those a backup of the
// canvases still goes with.
func pruneDesigns() {
	dirs, _ := filepath.Glob(filepath.Join(designDir(), "*"))
	if len(dirs) == 0 {
		return
	}
	backups, _ := filepath.Glob(filepath.Join(backupDir(), "*.json"))
	live := livePages(nil)
	var texts [][]byte // read only when a page is gone
	for _, dir := range dirs {
		page := filepath.Base(dir)
		if !live[page] {
			if texts == nil {
				texts = [][]byte{}
				for _, f := range backups {
					raw, err := os.ReadFile(f)
					if err != nil {
						return
					}
					texts = append(texts, raw)
				}
			}
			if !slices.ContainsFunc(texts, func(raw []byte) bool { return bytes.Contains(raw, []byte(page)) }) {
				os.RemoveAll(dir)
				continue
			}
		}
		copies := designCopies(page)
		if len(copies) < 2 {
			continue
		}
		keep := map[int64]bool{copies[len(copies)-1]: true}
		for _, f := range backups {
			keep[designAt(copies, backupTime(f))] = true
		}
		for _, c := range copies {
			if !keep[c] {
				os.Remove(designCopy(page, c))
			}
		}
	}
}

// restoreDesigns puts the designs of these pages back as they were at that
// time. A page without a copy from then keeps what it has. Called without locks.
func restoreDesigns(canvas string, pages []string, at int64) {
	for _, page := range pages {
		c := designAt(designCopies(page), at)
		if c == 0 {
			continue
		}
		raw, err := os.ReadFile(designCopy(page, c))
		if err != nil {
			continue
		}
		d, err := readDesign(raw)
		if err != nil {
			continue
		}
		d.dirty = true
		designIO.Lock()
		mu.Lock()
		if old := designs[page]; old != nil {
			d.rev = max(d.rev, old.rev+1)
		}
		designs[page] = d
		designSoon()
		msg := []byte(`{"design":` + string(marshal(page)) + `,"v":` + strconv.FormatInt(d.rev, 10) + `,"nodes":` + string(d.list()) + `}`)
		if cv := findCanvas(canvas); cv != nil {
			hub.Lock()
			for _, cl := range hub.clients {
				if cl.canvas == canvas && cl.design == page && cv.sees(cl.role, page) {
					cl.push(msg)
				}
			}
			hub.Unlock()
		}
		mu.Unlock()
		designIO.Unlock()
	}
}

// designsOf is what the design pages of these boards hold, for an export.
// Called without locks.
func designsOf(pages []string) map[string]json.RawMessage {
	flushDesigns()
	out := map[string]json.RawMessage{}
	if db == nil {
		return out
	}
	for _, page := range pages {
		if raw, ok := dbGet(designKey + page); ok {
			out[page] = raw
		}
	}
	return out
}

func (b *BoardState) designPages() []string {
	var out []string
	for _, p := range b.Pages {
		if p.Kind == pageDesign {
			out = append(out, p.ID)
		}
	}
	return out
}
