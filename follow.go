package main

// Watching someone's screen, as in Figma: whoever is watched sends the part of
// the canvas they see, and it goes to the people watching them, nobody else.

// follow notes whose screen a person watches, "" for nobody, and says whether
// that changed. Called with mu held.
func (cv *Canvas) follow(id, to string) bool {
	people := cv.Board.People
	p := people[id]
	if p == nil {
		return false
	}
	if q := people[to]; to == id || q == nil || q.AI {
		to = ""
	}
	if p.Follow == to {
		return false
	}
	// Two screens that follow each other would never rest: whoever watched this
	// person, directly or through others, stops.
	for at := people[to]; at != nil; at = people[at.Follow] {
		if at.Follow == id {
			at.Follow = ""
			break
		}
	}
	p.Follow = to
	return true
}

// showView passes on what a person sees. Called with mu held.
func (cv *Canvas) showView(id string, m Command) {
	var msg []byte
	for other, p := range cv.Board.People {
		if p.Follow != id {
			continue
		}
		if msg == nil {
			msg = marshal(map[string]any{"view": id, "x": m.X, "y": m.Y, "w": clampF(m.W, 1, 1e6), "h": clampF(m.H, 1, 1e6)})
		}
		sendTo(other, msg)
	}
}
