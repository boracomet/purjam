package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"

	"golang.org/x/crypto/bcrypt"
)

// A canvas is one named board. The list of canvases is ordered as the left
// sidebar shows it. A canvas may carry a password: only its bcrypt hash is
// stored, and a browser that knows the password gets an access token, an HMAC
// of the canvas ID and that hash, so a new password voids every old token.

type Canvas struct {
	ID       string              `json:"id"`
	Name     string              `json:"name"`
	Time     int64               `json:"time"`
	PassHash string              `json:"passHash,omitempty"`
	Board    *BoardState         `json:"board"`
	undo     map[string]*history // per tab, not saved
}

type CanvasInfo struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Cards  int    `json:"cards"`
	People int    `json:"people"`
	Locked bool   `json:"locked"`
}

var (
	canvases []*Canvas
	secret   []byte // signs access tokens; kept in the data folder
)

func findCanvas(id string) *Canvas {
	for _, c := range canvases {
		if c.ID == id {
			return c
		}
	}
	return nil
}

// canvasList is called with mu held.
func canvasList() []CanvasInfo {
	out := make([]CanvasInfo, 0, len(canvases))
	for _, c := range canvases {
		out = append(out, CanvasInfo{c.ID, c.Name, len(c.Board.Cards), len(c.Board.People), c.PassHash != ""})
	}
	return out
}

func cleanName(name, def string) string {
	name = strings.TrimSpace(name)
	if r := []rune(name); len(r) > 48 {
		name = string(r[:48])
	}
	if name == "" {
		return def
	}
	return name
}

func newCanvas(name string) *Canvas {
	c := &Canvas{ID: randomID(), Name: cleanName(name, "Yeni canvas"), Time: nowMs(), Board: emptyBoard()}
	canvases = append(canvases, c)
	return c
}

func canvasToken(c *Canvas) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(c.ID + ":" + c.PassHash))
	return hex.EncodeToString(m.Sum(nil))
}

// canEnter reports whether a browser with this token may open the canvas.
func canEnter(c *Canvas, token string) bool {
	return c.PassHash == "" || hmac.Equal([]byte(token), []byte(canvasToken(c)))
}

func checkPassword(c *Canvas, password string) bool {
	return c.PassHash == "" || bcrypt.CompareHashAndPassword([]byte(c.PassHash), []byte(password)) == nil
}

// setPassword sets or, with an empty password, removes the canvas password.
func setPassword(c *Canvas, password string) error {
	if password == "" {
		c.PassHash = ""
		return nil
	}
	h, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	c.PassHash = string(h)
	return nil
}
