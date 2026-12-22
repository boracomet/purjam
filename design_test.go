package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func designSetup(t *testing.T) (*Canvas, string) {
	t.Helper()
	oldDir, oldBlobs, oldDB, oldKind := dataDir, blobs, db, dbKind
	dataDir, blobs = t.TempDir(), diskBlobs{}
	t.Setenv("DATABASE_URL", "")
	openDB()
	cv := hubSetup(t)
	mu.Lock()
	designs = map[string]*Design{}
	mu.Unlock()
	hub.clients["o"] = newClient(cv.ID, "own", roleOwner)
	hub.clients["m"] = newClient(cv.ID, "mem", roleEdit)
	publish("o", cv.ID, Command{Type: "pageAdd", Name: "Afiş", Item: "design"})
	t.Cleanup(func() {
		designIO.Lock()
		mu.Lock()
		designs = map[string]*Design{}
		if designTimer != nil {
			designTimer.Stop()
			designTimer = nil
		}
		db.Close()
		dataDir, blobs, db, dbKind = oldDir, oldBlobs, oldDB, oldKind
		mu.Unlock()
		designIO.Unlock()
	})
	return cv, cv.Board.Pages[1].ID
}

func do(id string, cv *Canvas, m Command) {
	designReady(cv.ID, m)
	publish(id, cv.ID, m)
}

func ops(t *testing.T, s string) []DesignOp {
	t.Helper()
	var out []DesignOp
	if err := json.Unmarshal([]byte(s), &out); err != nil {
		t.Fatal(err)
	}
	return out
}

// dHeard empties a tab's queue and gives the design messages in it.
func dHeard(id string) (out []map[string]any) {
	for c := hub.clients[id]; ; {
		select {
		case raw := <-c.send:
			var m map[string]any
			if json.Unmarshal(raw, &m); m["design"] != nil || m["denied"] != nil {
				out = append(out, m)
			}
		default:
			return
		}
	}
}

func TestDesignOps(t *testing.T) {
	cv, page := designSetup(t)
	do("o", cv, Command{Type: "dOpen", ID: page})
	do("m", cv, Command{Type: "dOpen", ID: page})
	if got := dHeard("o"); len(got) != 1 || len(got[0]["nodes"].([]any)) != 0 {
		t.Fatalf("a new design should open empty: %v", got)
	}
	dHeard("m")
	do("o", cv, Command{Type: "dOps", ID: page, N: 7, Ops: ops(t, `[
		{"id":"f","s":{"t":"frame","x":10,"y":20,"w":300,"h":200,"f":"#ffffff","evil":"<b>"}},
		{"id":"a","s":{"t":"rect","p":"f","x":5,"w":50,"h":50,"f":"red","z":1}},
		{"id":"g","s":{"t":"group","p":"f"}},
		{"id":"b","s":{"t":"text","p":"g","tx":"satır 1\nsatır 2"}}]`)})
	mine, theirs := dHeard("o"), dHeard("m")
	if len(mine) != 1 || mine[0]["ack"] != 7.0 || len(theirs) != 1 || len(theirs[0]["ops"].([]any)) != 4 {
		t.Fatalf("mine %v theirs %v", mine, theirs)
	}
	if mine[0]["v"] != theirs[0]["v"] {
		t.Fatal("both should have the same version")
	}
	if s := string(marshal(mine[0]["ops"])); !strings.Contains(s, `"f":null`) {
		t.Fatalf("the sender should hear that its colour was refused: %s", s)
	}
	raw := string(designs[page].list())
	if strings.Contains(raw, "evil") || strings.Contains(raw, "red") || !strings.Contains(raw, `satır 1\nsatır 2`) {
		t.Fatal(raw)
	}
	// only the field that changed goes to the others
	do("m", cv, Command{Type: "dOps", ID: page, N: 1, Ops: ops(t, `[{"id":"a","s":{"x":9}}]`)})
	if s := string(marshal(dHeard("o")[0]["ops"])); s != `[{"id":"a","s":{"x":9}}]` {
		t.Fatal(s)
	}
	// a frame cannot be put into its own group
	do("o", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"f","s":{"p":"g"}}]`)})
	if designs[page].nodes["f"].p != "" {
		t.Fatal("a loop was made")
	}
	// deleting takes along what is inside; a late change to it brings nothing back
	do("o", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"f","d":true},{"id":"b","s":{"x":1}}]`)})
	if len(designs[page].nodes) != 0 || designs[page].size != 0 {
		t.Fatalf("left over: %v, %d bytes", designs[page].nodes, designs[page].size)
	}
	// what a browser missed it can ask for
	dHeard("m")
	do("m", cv, Command{Type: "dSync", ID: page, V: designs[page].rev})
	do("m", cv, Command{Type: "dSync", ID: page, V: 1})
	if got := dHeard("m"); len(got) != 1 || got[0]["nodes"] == nil {
		t.Fatal("only an old version is sent again")
	}
}

func TestDesignAccess(t *testing.T) {
	cv, page := designSetup(t)
	cv.Guests = roleView
	hub.clients["g"] = newClient(cv.ID, "", roleView)
	for _, id := range []string{"o", "m", "g"} {
		do(id, cv, Command{Type: "dOpen", ID: page})
	}
	if got := dHeard("g"); len(got) != 1 || got[0]["nodes"] == nil {
		t.Fatal("a viewer should see the design")
	}
	do("g", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"x","s":{"t":"rect"}}]`)})
	if len(designs[page].nodes) != 0 {
		t.Fatal("a viewer changed the design")
	}
	dHeard("m")
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "page", ID: page, Lines: []string{roleEdit}})
	do("o", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"x","s":{"t":"rect"}}]`)})
	do("m", cv, Command{Type: "dOpen", ID: page})
	for _, m := range dHeard("m") {
		if m["denied"] == nil {
			t.Fatalf("someone it is hidden from still hears it: %v", m)
		}
	}
	// deleting takes its own right
	cv.Roles = []*Role{{ID: "r-1", Name: "Çizer", Can: []string{"cards"}}}
	cv.Members["mem"] = "r-1"
	hub.clients["m"].role = "r-1"
	publish("o", cv.ID, Command{Type: "hideFrom", Item: "page", ID: page})
	do("m", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"x","d":true}]`)})
	do("m", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"y","s":{"t":"image","src":"/uploads/0b0b0b0b-0000-4000-8000-000000000001.png"}}]`)})
	if len(designs[page].nodes) != 1 || designs[page].nodes["x"].raw == nil {
		t.Fatal("a role did what it may not")
	}
}

func TestDesignPages(t *testing.T) {
	cv, page := designSetup(t)
	publish("o", cv.ID, Command{Type: "join", Name: "Ada"})
	publish("o", cv.ID, Command{Type: "page", ID: page})
	publish("o", cv.ID, Command{Type: "create"})
	if first := cv.Board.Pages[0].ID; len(cv.Board.Cards) != 1 || cv.Board.Cards[0].Page != first {
		t.Fatal("a card landed on a design page")
	}
	publish("o", cv.ID, Command{Type: "pageDel", ID: cv.Board.Pages[0].ID})
	if len(cv.Board.Pages) != 2 {
		t.Fatal("the last page for cards was deleted")
	}
	do("o", cv, Command{Type: "dOps", ID: page, Ops: ops(t, `[{"id":"x","s":{"t":"rect","w":5}}]`)})
	do("o", cv, Command{Type: "pageDup", ID: page})
	if len(cv.Board.Pages) != 3 || cv.Board.Pages[2].Kind != pageDesign {
		t.Fatal("no copy")
	}
	twin := cv.Board.Pages[2].ID
	do("o", cv, Command{Type: "dOps", ID: twin, Ops: ops(t, `[{"id":"x","s":{"w":9}}]`)})
	if !strings.Contains(string(designs[page].list()), `"w":5`) || !strings.Contains(string(designs[twin].list()), `"w":9`) {
		t.Fatal("the copy and its original are tied")
	}
}

func TestDesignSaveAndRestore(t *testing.T) {
	cv, page := designSetup(t)
	pic := "/uploads/0b0b0b0b-0000-4000-8000-000000000001.png"
	set := func(s string) { do("o", cv, Command{Type: "dOps", ID: page, Ops: ops(t, s)}) }
	do("o", cv, Command{Type: "dOpen", ID: page})
	set(`[{"id":"x","s":{"t":"image","w":1,"src":"` + pic + `"}}]`)
	flushDesigns()
	mu.Lock()
	saveNow()
	mu.Unlock()
	if raw, _ := dbGet("canvases"); strings.Contains(string(raw), `"w":1`) {
		t.Fatal("the design is written with the canvases")
	}
	if !canvasFiles(cv)[pic[1:]] {
		t.Fatal("its picture is not counted")
	}
	// out of memory once nobody looks, and back from its row
	do("o", cv, Command{Type: "dClose"})
	designs[page].idle = time.Now().Add(-2 * designKeep)
	flushDesigns()
	if designs[page] == nil || designs[page].dirty {
		if designs[page] != nil {
			t.Fatal("not saved")
		}
	} else {
		t.Fatal("still in memory")
	}
	do("o", cv, Command{Type: "dOpen", ID: page})
	if !strings.Contains(string(designs[page].list()), pic) {
		t.Fatal("lost on the way")
	}

	os.MkdirAll(backupDir(), 0o755)
	backupDesigns(nil)
	backupDesigns(nil)
	if n := len(designCopies(page)); n != 1 {
		t.Fatalf("an untouched design was copied %d times", n)
	}
	first := designCopies(page)[0]
	time.Sleep(5 * time.Millisecond)
	set(`[{"id":"x","s":{"w":2}}]`)
	backupDesigns(nil)
	if n := len(designCopies(page)); n != 2 {
		t.Fatalf("%d copies", n)
	}
	dHeard("o")
	restoreDesigns(cv.ID, []string{page}, first+1)
	if got := dHeard("o"); !strings.Contains(string(designs[page].list()), `"w":1`) || len(got) != 1 {
		t.Fatal("the old version did not come back to the open tab")
	}
	flushDesigns()

	// a page that is gone: its row goes, its copy stays while a backup names it
	mu.Lock()
	name := backupNow("")
	mu.Unlock()
	publish("o", cv.ID, Command{Type: "pageDel", ID: page})
	do("o", cv, Command{Type: "dClose"})
	backupDesigns(nil)
	if _, ok := dbGet(designKey + page); ok {
		t.Fatal("the row of a deleted page stays")
	}
	pruneDesigns()
	if len(designCopies(page)) == 0 {
		t.Fatal("the copy went while a backup still needs it")
	}
	os.Remove(filepath.Join(backupDir(), name+".json"))
	pruneDesigns()
	if len(designCopies(page)) != 0 {
		t.Fatal("copies of a design nobody can bring back stay")
	}
}

func TestDesignLimits(t *testing.T) {
	d, _ := readDesign(nil)
	var list []DesignOp
	for i := range maxDesignNodes + 5 {
		list = append(list, DesignOp{ID: fmt.Sprint("n", i), S: map[string]json.RawMessage{"t": json.RawMessage(`"rect"`)}})
	}
	if _, _, full := d.apply(list); !full || len(d.nodes) != maxDesignNodes {
		t.Fatalf("%d nodes", len(d.nodes))
	}
	if _, err := readDesign([]byte(`[{"id":"a","t":"group","p":"b"},{"id":"b","t":"group","p":"a"}]`)); err != nil {
		t.Fatal(err)
	}
}

func BenchmarkDesignDrag(b *testing.B) {
	d, _ := readDesign(nil)
	for i := range 5000 {
		d.apply([]DesignOp{{ID: fmt.Sprint("n", i), S: map[string]json.RawMessage{"t": json.RawMessage(`"rect"`), "x": json.RawMessage(fmt.Sprint(i)), "w": json.RawMessage("100"), "h": json.RawMessage("40"), "f": json.RawMessage(`"#0d99ff"`), "n": json.RawMessage(`"Dikdörtgen"`)}}})
	}
	b.Run("op", func(b *testing.B) {
		for i := range b.N {
			d.apply([]DesignOp{{ID: "n42", S: map[string]json.RawMessage{"x": json.RawMessage(fmt.Sprint(i % 1000))}}})
		}
	})
	b.Run("whole", func(b *testing.B) {
		for range b.N {
			b.SetBytes(int64(len(d.list())))
		}
	})
}

// What a frame that lays out its things may say, and what it may not.
func TestDesignLayoutFields(t *testing.T) {
	n := dNode{ID: "a", T: "frame", Lay: "row", Gap: 16, PT: 24, PL: -5, JC: "between", AI: "center", GC: 99, CS: -3, HW: true, SX: true, Ln: "https://example.com/a?b=1#c"}
	if !n.clean() || n.Lay != "row" || n.Gap != 16 || n.PL != 0 || n.JC != "between" || n.GC != 24 || n.CS != 0 || !n.HW || !n.SX || n.Ln == "" {
		t.Fatalf("%+v", n)
	}
	for _, bad := range []string{"javascript:alert(1)", "data:text/html,x", `https://a.com/"onclick=1`, "https://a.com/<b>", " https://a.com", "a.com"} {
		if m := (dNode{ID: "a", T: "text", Ln: bad}); !m.clean() || m.Ln != "" {
			t.Errorf("%q stays as %q", bad, m.Ln)
		}
	}
	if m := (dNode{ID: "a", T: "frame", Lay: "flex", JC: "left", AI: "x"}); !m.clean() || m.Lay+m.JC+m.AI != "" {
		t.Fatalf("%+v", m)
	}
}

// What a file from elsewhere brings along: the name of its font, and noughts that mean something.
func TestDesignFontAndNoughts(t *testing.T) {
	for name, ok := range map[string]bool{"Mona Sans": true, "Çağrı 2.0": true, `a"b`: false, "a;b": false, "url(x)": false, " x": false, "a\nb": false} {
		if m := (dNode{ID: "a", T: "text", FN: name}); !m.clean() || (m.FN == name) != ok {
			t.Errorf("%q becomes %q", name, m.FN)
		}
	}
	var n dNode
	if err := json.Unmarshal([]byte(`{"id":"a","t":"frame","fa":0,"gr":0}`), &n); err != nil || !n.clean() {
		t.Fatal(err)
	}
	raw, _ := json.Marshal(n)
	var m map[string]any
	json.Unmarshal(raw, &m)
	if m["fa"] != 0.0 || m["gr"] != 0.0 {
		t.Fatalf("%s", raw)
	}
	raw, _ = json.Marshal(dNode{ID: "a", T: "frame"})
	m = map[string]any{}
	if json.Unmarshal(raw, &m); m["fa"] != nil || m["gr"] != nil {
		t.Fatalf("%s", raw)
	}
}
