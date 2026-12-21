package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"time"
)

// Text channels, as in Discord: a canvas has a few named channels everyone on
// it can read and write in, viewers too. They are kept beside the board, not on
// it, so a message costs one small broadcast instead of a whole board. A "chat"
// card shows one channel on the canvas; its Body is the channel's id.

type Channel struct {
	ID   string     `json:"id"`
	Name string     `json:"name"`
	Msgs []*ChatMsg `json:"msgs"`
}

type ChatMsg struct {
	ID       string `json:"id"`
	By       string `json:"by,omitempty"` // whose it is, see chatKey
	Who      string `json:"who"`
	Color    int    `json:"color"`
	Avatar   string `json:"avatar,omitempty"`
	Verified bool   `json:"verified,omitempty"`
	Text     string `json:"text"`
	Time     int64  `json:"time"`
}

const (
	maxChannels = 20
	maxChatMsgs = 500 // per channel; the oldest go first
	chatRecent  = 50  // sent on connect, the rest when someone scrolls up
	sectionMax  = 20000.0
)

// a burst of ten, then one a second
var chatLimit = newLimiter("chat", 60, time.Minute, 10)

// chatKey marks a person's own messages without giving away who they are:
// another canvas has another key for the same person.
func chatKey(cv *Canvas, uid string) string {
	if uid == "" {
		return ""
	}
	h := hmac.New(sha256.New, secret)
	h.Write([]byte("chat:" + cv.ID + ":" + uid))
	return hex.EncodeToString(h.Sum(nil))[:16]
}

func (cv *Canvas) channels() []*Channel {
	if len(cv.Chat) == 0 {
		cv.Chat = []*Channel{{ID: "genel", Name: "genel", Msgs: []*ChatMsg{}}}
	}
	return cv.Chat
}

func (cv *Canvas) channel(id string) *Channel {
	for _, ch := range cv.channels() {
		if ch.ID == id {
			return ch
		}
	}
	return nil
}

func (ch *Channel) recent() map[string]any {
	msgs := ch.Msgs
	if len(msgs) > chatRecent {
		msgs = msgs[len(msgs)-chatRecent:]
	}
	if msgs == nil {
		msgs = []*ChatMsg{}
	}
	return map[string]any{"id": ch.ID, "name": ch.Name, "msgs": msgs, "more": len(ch.Msgs) > len(msgs)}
}

// chatView is what someone gets on connect. Called with mu held.
func (cv *Canvas) chatView(uid string) map[string]any {
	list := []map[string]any{}
	for _, ch := range cv.channels() {
		list = append(list, ch.recent())
	}
	return map[string]any{"me": chatKey(cv, uid), "channels": list}
}

// chatNames tells everyone the list of channels, without their messages.
func (cv *Canvas) chatNames() {
	list := []map[string]string{}
	for _, ch := range cv.channels() {
		list = append(list, map[string]string{"id": ch.ID, "name": ch.Name})
	}
	broadcast(marshal(map[string]any{"chatList": list, "canvas": cv.ID}), cv.ID)
}

func channelName(s string) string {
	s = strings.ToLower(strings.Join(strings.Fields(strings.TrimLeft(strings.TrimSpace(s), "#")), "-"))
	return cut(s, 32)
}

// chatCommand runs the chat… commands. Called with mu held, after publish has
// checked that a viewer may send them.
func chatCommand(id, uid, role string, cv *Canvas, m Command) bool {
	peer := cv.Board.People[id]
	if peer == nil {
		return true
	}
	ch := cv.channel(m.Col)
	switch m.Type {
	case "chatSend":
		text := cut(strings.TrimSpace(m.Name), 2000)
		if ch == nil || text == "" {
			return true
		}
		if ok, _ := chatLimit.allow(id); !ok {
			sendTo(id, marshal(map[string]string{"chatSlow": ch.ID, "text": text}))
			return true
		}
		msg := &ChatMsg{ID: randomID(), By: chatKey(cv, uid), Who: peer.Name, Color: peer.Color, Avatar: peer.Avatar, Verified: peer.Verified, Text: text, Time: nowMs()}
		ch.Msgs = append(ch.Msgs, msg)
		if over := len(ch.Msgs) - maxChatMsgs; over > 0 {
			ch.Msgs = append([]*ChatMsg{}, ch.Msgs[over:]...)
		}
		broadcast(marshal(map[string]any{"chatMsg": msg, "ch": ch.ID, "canvas": cv.ID}), cv.ID)
	case "chatDel": // your own; the owner may delete any
		if ch == nil {
			return true
		}
		key, gone := chatKey(cv, uid), false
		for i, x := range ch.Msgs {
			if x.ID == m.ID && (role == roleOwner || (key != "" && x.By == key)) {
				ch.Msgs = append(append([]*ChatMsg{}, ch.Msgs[:i]...), ch.Msgs[i+1:]...)
				gone = true
				break
			}
		}
		if !gone {
			return true
		}
		broadcast(marshal(map[string]string{"chatGone": m.ID, "ch": ch.ID, "canvas": cv.ID}), cv.ID)
	case "chatMore":
		if ch != nil {
			sendTo(id, marshal(map[string]any{"chatAll": ch.Msgs, "ch": ch.ID, "canvas": cv.ID}))
		}
		return true
	case "chatTyping":
		if ch != nil {
			broadcast(marshal(map[string]string{"chatTyping": peer.Name, "from": id, "ch": ch.ID, "canvas": cv.ID}), cv.ID)
		}
		return true
	case "chatAdd":
		name := channelName(m.Name)
		if name == "" || len(cv.channels()) >= maxChannels {
			return true
		}
		n := &Channel{ID: randomID(), Name: name, Msgs: []*ChatMsg{}}
		cv.Chat = append(cv.Chat, n)
		cv.chatNames()
		sendTo(id, marshal(map[string]string{"chatMade": n.ID, "canvas": cv.ID}))
	case "chatRename":
		name := channelName(m.Name)
		if ch == nil || name == "" {
			return true
		}
		ch.Name = name
		cv.chatNames()
	case "chatDrop": // its messages go with it, so do its cards; the last one stays
		if ch == nil || len(cv.Chat) < 2 {
			return true
		}
		list := []*Channel{}
		for _, x := range cv.Chat {
			if x != ch {
				list = append(list, x)
			}
		}
		cv.Chat = list
		cards := []*Card{}
		for _, c := range cv.Board.Cards {
			if c.Kind != "chat" || c.Body != ch.ID {
				cards = append(cards, c)
			}
		}
		if len(cards) != len(cv.Board.Cards) {
			cv.Board.Cards = cards
			broadcastBoard(cv)
		}
		cv.chatNames()
	default:
		return false // "chatCard" is a board command
	}
	scheduleSave()
	return true
}
