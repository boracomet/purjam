package main

// Trial canvases: someone without an account can try PurJam on a canvas of
// their own. The browser gets a signed guest ID (a cookie), the canvas is
// owned by "g:<id>", and the app keeps asking them to sign up to keep it.
// Signing up or logging in moves the canvas to the account. If they don't, it
// is deleted an hour after they last had it open.

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

const (
	guestCookie = "pj_guest"
	trialTTL    = time.Hour
	trialMax    = 300 // trial canvases at once on the whole server
)

func isGuest(uid string) bool { return uid == "" || strings.HasPrefix(uid, "g:") }

func signGuest(id string) string {
	h := hmac.New(sha256.New, secret)
	h.Write([]byte("guest:" + id))
	return hex.EncodeToString(h.Sum(nil))[:32]
}

// guestID is this browser's guest identity ("g:…"), or "" if it has none.
func guestID(c *gin.Context) string {
	v, err := c.Cookie(guestCookie)
	if err != nil {
		return ""
	}
	id, sig, ok := strings.Cut(v, ".")
	if !ok || id == "" || !hmac.Equal([]byte(signGuest(id)), []byte(sig)) {
		return ""
	}
	return "g:" + id
}

func ensureGuest(c *gin.Context) string {
	if g := guestID(c); g != "" {
		return g
	}
	id := randomID()
	c.SetSameSite(http.SameSiteLaxMode)
	c.SetCookie(guestCookie, id+"."+signGuest(id), 30*24*3600, "/", "", httpsReq(c), true)
	return "g:" + id
}

func isTrial(cv *Canvas) bool { return strings.HasPrefix(cv.Owner, "g:") }

// startTrial opens this guest's trial canvas, making it on the first visit.
func startTrial(c *gin.Context) {
	if currentUser(c) != nil {
		c.Redirect(http.StatusFound, "/app")
		return
	}
	g := ensureGuest(c)
	mu.Lock()
	var cv *Canvas
	n := 0
	for _, x := range canvases {
		if isTrial(x) {
			n++
			if x.Owner == g && cv == nil {
				cv = x
			}
		}
	}
	if cv == nil && n >= trialMax {
		mu.Unlock()
		c.Redirect(http.StatusFound, "/signup")
		return
	}
	if cv == nil {
		lang := pageLang(c)
		if lang == "" {
			lang = "tr"
		}
		cv = sampleCanvas(sampleTrial, g, lang)
		cv.Expires = time.Now().Add(trialTTL).UnixMilli()
		scheduleSave()
	}
	id := cv.ID
	mu.Unlock()
	c.Redirect(http.StatusFound, "/app#c="+id)
}

// adoptGuest moves this browser's trial canvases to the account that just
// signed up or logged in, and forgets the guest ID.
func adoptGuest(c *gin.Context, uid string) {
	g := guestID(c)
	if g == "" || uid == "" {
		return
	}
	mu.Lock()
	moved := false
	for _, cv := range canvases {
		if cv.Owner == g {
			cv.Owner, cv.Expires, moved = uid, 0, true
			cv.markSample()
			if cv.Sample == sampleTrial && cv.Name == sampleName(sampleTrial, cv.Lang) {
				cv.Sample, cv.Name = sampleFirst, sampleName(sampleFirst, cv.Lang)
			}
		}
	}
	if moved {
		scheduleSave()
		broadcastList()
	}
	mu.Unlock()
	c.SetCookie(guestCookie, "", -1, "/", "", httpsReq(c), true)
}

// sweepTrials keeps a trial canvas while its guest has it open and deletes it
// an hour after they left. Runs once a minute.
func sweepTrials() {
	for range time.Tick(time.Minute) {
		sweepOnce(time.Now())
	}
}

func sweepOnce(at time.Time) {
	{
		mu.Lock()
		hub.Lock()
		open := map[string]bool{}
		for _, cl := range hub.clients {
			open[cl.canvas+"|"+cl.uid] = true
		}
		hub.Unlock()
		now := at.UnixMilli()
		keep, gone := canvases[:0:0], []*Canvas{}
		for _, cv := range canvases {
			if isTrial(cv) {
				switch {
				case open[cv.ID+"|"+cv.Owner]:
					cv.Expires = 0
				case cv.Expires == 0:
					cv.Expires = at.Add(trialTTL).UnixMilli()
				case now > cv.Expires:
					gone = append(gone, cv)
					continue
				}
			}
			keep = append(keep, cv)
		}
		if len(gone) > 0 {
			canvases = keep
			scheduleSave()
			for _, cv := range gone {
				hub.Lock()
				for _, cl := range hub.clients {
					if cl.canvas == cv.ID {
						cl.cutOff(marshal(map[string]string{"gone": cv.ID, "to": "", "why": "expired"}))
					}
				}
				hub.Unlock()
			}
		}
		mu.Unlock()
	}
}

// trialInfo is what the app shows on a trial canvas, for its guest owner.
func trialInfo(cv *Canvas, uid string) string {
	if !isTrial(cv) || cv.Owner != uid {
		return ""
	}
	return `,"trial":{"ttl":` + itoa(int(trialTTL/time.Minute)) + `}`
}

func itoa(n int) string {
	if n == 0 {
		return "0"
	}
	s := ""
	for ; n > 0; n /= 10 {
		s = string(rune('0'+n%10)) + s
	}
	return s
}
