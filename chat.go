package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"sort"
	"strings"
	"time"
)

// Text channels, as in Discord: a canvas has a few named channels everyone on
// it can read and write in, viewers too. They are kept beside the board, not on
// it, so a message costs one small broadcast instead of a whole board. A "chat"
// card shows one channel on the canvas; its Body is the channel's id.

type Channel struct {
	Kind  string     `json:"kind,omitempty"`  // "voice": a room to talk in, without messages
	NoSee []string   `json:"noSee,omitempty"` // roles that do not see this channel
	ID    string     `json:"id"`
	Name  string     `json:"name"`
	Msgs  []*ChatMsg `json:"msgs"`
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

	Files []*ChatFile `json:"files,omitempty"`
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

// mayTalkIn says whether someone may be in a voice room: "" is the call on the
// canvas itself, anything else a voice channel they can see.
func (cv *Canvas) mayTalkIn(role, room string) bool {
	if !cv.can(role, "voice") {
		return false
	}
	if room == "" {
		return true
	}
	ch := cv.channel(room)
	return ch != nil && ch.Kind == "voice" && (role == roleOwner || !hiddenFrom(ch.NoSee, role))
}

func (ch *Channel) recent() map[string]any {
	msgs := ch.Msgs
	if len(msgs) > chatRecent {
		msgs = msgs[len(msgs)-chatRecent:]
	}
	if msgs == nil {
		msgs = []*ChatMsg{}
	}
	return map[string]any{"id": ch.ID, "kind": ch.Kind, "name": ch.Name, "noSee": ch.NoSee, "msgs": msgs, "more": len(ch.Msgs) > len(msgs)}
}

func (cv *Canvas) textChannels() (n int) {
	for _, ch := range cv.channels() {
		if ch.Kind == "" {
			n++
		}
	}
	return n
}

// chatView is what someone gets on connect. Called with mu held.
func (cv *Canvas) chatView(uid, role string) map[string]any {
	list := []map[string]any{}
	for _, ch := range cv.channels() {
		if role == roleOwner || !hiddenFrom(ch.NoSee, role) {
			list = append(list, ch.recent())
		}
	}
	view := map[string]any{"me": chatKey(cv, uid), "channels": list, "people": cv.chatPeople(uid, role)}
	if !isGuest(uid) { // what the roles are called and may do, for the cards of people
		view["roles"] = append([]*Role{{ID: roleEdit, Can: cv.permsOf(roleEdit)}, {ID: roleView, Can: cv.permsOf(roleView)}}, cv.Roles...)
	}
	return view
}

// chatPeople are the accounts that can be named with @, here or not: the owner
// and the members, with the channels (of those the asker sees) each does not.
// A guest is told only who is online, which the board says.
func (cv *Canvas) chatPeople(uid, role string) []map[string]any {
	out := []map[string]any{}
	if isGuest(uid) {
		return out
	}
	add := func(id, r string) {
		u := userCard(id)
		if isGuest(id) || u.Name == "" || u.Name == "Silinmiş hesap" {
			return
		}
		p := map[string]any{"name": u.Name, "role": r}
		if role == roleOwner && r != roleOwner {
			p["id"] = id // to change their role
		}
		if u.Avatar != "" {
			p["avatar"] = u.Avatar
		}
		var skip []string
		for _, ch := range cv.channels() {
			if r != roleOwner && hiddenFrom(ch.NoSee, r) && (role == roleOwner || !hiddenFrom(ch.NoSee, role)) {
				skip = append(skip, ch.ID)
			}
		}
		if skip != nil {
			p["skip"] = skip
		}
		out = append(out, p)
	}
	add(cv.Owner, roleOwner)
	for id := range cv.Members {
		if id != cv.Owner {
			add(id, roleOf(cv, id))
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i]["name"].(string) < out[j]["name"].(string) })
	return out
}

// chatNames tells everyone the list of channels, without their messages.
func (cv *Canvas) chatNames() {
	chans := cv.channels()
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.canvas != cv.ID {
			continue
		}
		list := []map[string]any{}
		for _, ch := range chans {
			if c.role == roleOwner || !hiddenFrom(ch.NoSee, c.role) {
				list = append(list, map[string]any{"id": ch.ID, "kind": ch.Kind, "name": ch.Name, "noSee": ch.NoSee})
			}
		}
		c.push(marshal(map[string]any{"chatList": list, "canvas": cv.ID}))
	}
}

// chatRefresh gives everyone the channels they see, with the latest messages,
// after that may have changed.
func (cv *Canvas) chatRefresh() {
	hub.Lock()
	defer hub.Unlock()
	for _, c := range hub.clients {
		if c.canvas == cv.ID && !c.dead {
			c.push(marshal(map[string]any{"chatFresh": cv.chatView(c.uid, c.role), "canvas": cv.ID}))
		}
	}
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
		var files []*ChatFile
		if cv.can(role, "files") { // a viewer may write but not upload
			files = cleanChatFiles(m.Files)
		}
		if ch == nil || ch.Kind != "" || (text == "" && len(files) == 0) {
			return true
		}
		if ok, _ := chatLimit.allow(id); !ok {
			sendTo(id, marshal(map[string]any{"chatSlow": ch.ID, "text": text, "files": files}))
			return true
		}
		msg := &ChatMsg{ID: randomID(), By: chatKey(cv, uid), Who: peer.Name, Color: peer.Color, Avatar: peer.Avatar, Verified: peer.Verified, Text: text, Time: nowMs(), Files: files}
		ch.Msgs = append(ch.Msgs, msg)
		if over := len(ch.Msgs) - maxChatMsgs; over > 0 {
			ch.Msgs = append([]*ChatMsg{}, ch.Msgs[over:]...)
		}
		cv.chatCast(ch, map[string]any{"chatMsg": msg, "ch": ch.ID, "canvas": cv.ID})
		if !isAgent(id) {
			statCount(uid, "chat", 1)
		}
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
		cv.chatCast(ch, map[string]string{"chatGone": m.ID, "ch": ch.ID, "canvas": cv.ID})
	case "chatMore":
		if ch != nil {
			sendTo(id, marshal(map[string]any{"chatAll": ch.Msgs, "ch": ch.ID, "canvas": cv.ID}))
		}
		return true
	case "chatTyping":
		if ch != nil {
			cv.chatCast(ch, map[string]string{"chatTyping": peer.Name, "from": id, "ch": ch.ID, "canvas": cv.ID})
		}
		return true
	case "chatAdd":
		name := channelName(m.Name)
		if name == "" || len(cv.channels()) >= maxChannels {
			return true
		}
		n := &Channel{ID: randomID(), Name: name, Msgs: []*ChatMsg{}}
		if m.Item == "voice" {
			n.Kind = "voice"
		}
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
	case "chatDrop": // its messages go with it, so do its cards; the last text channel stays
		if ch == nil || (ch.Kind == "" && cv.textChannels() < 2) {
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
		out := false // a voice channel that goes takes its call with it
		for _, p := range cv.Board.People {
			if p.Voice && p.Room == ch.ID {
				p.Voice, p.Muted, p.Room, out = false, false, "", true
			}
		}
		if out || len(cards) != len(cv.Board.Cards) {
			cv.Board.Cards = cards
			broadcastBoard(cv)
		}
		cv.chatNames()
	case "chatCard": // a board command, for a text channel only
		talk := cv.channel(m.Item)
		return talk != nil && talk.Kind != ""
	default:
		return false
	}
	scheduleSave()
	return true
}
