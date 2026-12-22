package main

// Components are reusable card templates shared by every canvas, like Figma
// components: a card placed from one is an instance (Card.Comp). Applying an
// instance's content to its component updates every other instance that no
// one is editing, on every canvas.

type Component struct {
	ID      string `json:"id"`
	Owner   string `json:"owner,omitempty"` // the account it belongs to
	Name    string `json:"name"`
	Title   string `json:"title"`
	Body    string `json:"body"`
	Tasks   bool   `json:"tasks"`
	Color   int    `json:"color"`
	Energy  int    `json:"energy"`
	Minutes int    `json:"minutes"`
}

const maxComponents = 300 // per account

var components []*Component

func seedComponents() []*Component {
	return []*Component{
		{ID: "k-3is", Name: "Bugünün 3 işi", Title: "Bugünün 3 işi", Body: "1. iş\n2. iş\n3. iş", Tasks: true, Color: 2, Energy: 2, Minutes: 25},
		{ID: "k-mola", Name: "Mola", Title: "Mola", Body: "Su iç, esne, 5 dakika ekransız.", Color: 3, Energy: 1, Minutes: 5},
		{ID: "k-toplanti", Name: "Toplantı notu", Title: "Toplantı", Body: "Kim:\nKonu:\nKararlar:\nSonraki adım:", Color: 1},
		{ID: "k-hafta", Name: "Haftalık plan", Title: "Bu hafta", Body: "Pazartesi\nSalı\nÇarşamba\nPerşembe\nCuma", Tasks: true, Color: 4},
	}
}

// componentsOf is one account's components; a guest has none.
func componentsOf(uid string) []*Component {
	out := []*Component{}
	for _, k := range components {
		if uid != "" && k.Owner == uid {
			out = append(out, k)
		}
	}
	return out
}

// claimComponents gives components made before accounts to the setup account.
func claimComponents(owner string) {
	for _, k := range components {
		if k.Owner == "" {
			k.Owner = owner
		}
	}
}

func findComponent(id string) *Component {
	for _, c := range components {
		if c.ID == id {
			return c
		}
	}
	return nil
}

func (k *Component) fill(c *Card) {
	lines := 0
	if k.Body != "" {
		lines = 1
		for _, r := range k.Body {
			if r == '\n' {
				lines++
			}
		}
	}
	if !k.Tasks || len(c.Done) != lines {
		c.Done = make([]bool, lines)
		if !k.Tasks {
			c.Done = []bool{}
		}
	}
	c.Title, c.Body, c.Tasks, c.Color, c.Energy, c.Minutes = k.Title, k.Body, k.Tasks, k.Color, k.Energy, k.Minutes
}

// componentCommand runs a component command for client on canvas cv. It is
// called with mu held and reports which canvases changed (nil when the
// command was not a component command).
func componentCommand(client, uid string, cv *Canvas, m Command) (handled bool, changed []*Canvas) {
	peer := cv.Board.People[client]
	mine := func(k *Component) bool { return k != nil && uid != "" && k.Owner == uid }
	switch m.Type {
	case "instance":
		k := findComponent(m.Comp)
		if !mine(k) || peer == nil || cv.Board.full() {
			return true, nil
		}
		c := &Card{ID: randomID(), Comp: k.ID, Page: cv.Board.pageFor(client), X: m.X, Y: m.Y, Author: peer.Name, Time: nowMs()}
		k.fill(c)
		cv.Board.Cards = append(cv.Board.Cards, c)
		cv.Board.note(peer.Name, c.Title, "bileşenden ekledi")
		return true, []*Canvas{cv}
	case "compCreate":
		c := cv.Board.card(m.ID)
		if c == nil || isGuest(uid) || len(componentsOf(uid)) >= maxComponents {
			return true, nil
		}
		k := &Component{ID: randomID(), Owner: uid, Name: cleanName(m.Name, c.Title)}
		k.Title, k.Body, k.Tasks, k.Color, k.Energy, k.Minutes = c.Title, c.Body, c.Tasks, c.Color, c.Energy, c.Minutes
		components = append(components, k)
		c.Comp = k.ID
		return true, []*Canvas{cv}
	case "compApply":
		c := cv.Board.card(m.ID)
		if c == nil {
			return true, nil
		}
		k := findComponent(c.Comp)
		if !mine(k) {
			return true, nil
		}
		k.Title, k.Body, k.Tasks, k.Color, k.Energy, k.Minutes = c.Title, c.Body, c.Tasks, c.Color, c.Energy, c.Minutes
		for _, other := range canvases {
			if other != cv && !other.can(roleOf(other, uid), "cards") {
				continue // only canvases this account may still change
			}
			touched, v := false, other.veilFor(roleOf(other, uid))
			for _, x := range other.Board.Cards {
				if x.Comp == k.ID && x != c && x.Owner == "" && !x.Locked && !v.hides(x.ID) {
					k.fill(x)
					touched = true
				}
			}
			if touched || other == cv {
				changed = append(changed, other)
			}
		}
		return true, changed
	case "compRename":
		if k := findComponent(m.Comp); mine(k) {
			k.Name = cleanName(m.Name, k.Name)
		}
		return true, []*Canvas{}
	case "compDelete":
		if !mine(findComponent(m.Comp)) {
			return true, nil
		}
		keep := []*Component{}
		for _, k := range components {
			if k.ID != m.Comp {
				keep = append(keep, k)
			}
		}
		components = keep
		for _, other := range canvases {
			touched := false
			for _, x := range other.Board.Cards {
				if x.Comp == m.Comp {
					x.Comp, touched = "", true
				}
			}
			if touched {
				changed = append(changed, other)
			}
		}
		return true, changed
	}
	return false, nil
}
