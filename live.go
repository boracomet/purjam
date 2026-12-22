package main

// A live board is a kanban card an AI keeps up to date: the state of a
// repository, an inbox, an order list. The AI names each thing with a ref, so
// the next refresh moves, rewrites or removes just what changed. What people
// add to it themselves has no ref and is left alone.

var tones = map[string]bool{"": true, "green": true, "red": true, "yellow": true, "blue": true, "gray": true}

// clean keeps an item's extras to what the page can show.
func (it *KItem) clean() {
	it.Text, it.Note, it.Ref = cut(it.Text, 300), cut(it.Note, 160), cut(it.Ref, 200)
	if !linkURL.MatchString(it.URL) {
		it.URL = ""
	}
	if !tones[it.Tone] {
		it.Tone = ""
	}
}

// liveCols sets a live board's title, summary and columns. Columns are known
// by name; what lay in one that is gone waits in the first.
func (c *Card) liveCols(want *Card) bool {
	if len(want.Cols) == 0 || len(want.Cols) > 12 {
		return false
	}
	c.Title, c.Body, c.Live, c.Time = cut(want.Title, 80), cut(want.Body, 500), nowMs(), nowMs()
	cols, used := []*KCol{}, map[*KCol]bool{}
	for _, w := range want.Cols {
		var k *KCol
		for _, x := range c.Cols {
			if x.Name == cut(w.Name, 40) && !used[x] {
				k = x
				break
			}
		}
		if k == nil {
			k = &KCol{ID: randomID(), Name: cut(w.Name, 40), Items: []*KItem{}}
		}
		used[k] = true
		cols = append(cols, k)
	}
	for _, x := range c.Cols {
		if !used[x] {
			cols[0].Items = append(cols[0].Items, x.Items...)
		}
	}
	c.Cols = cols
	return true
}

// livePut puts one item where it belongs, new or known.
func (c *Card) livePut(col string, at int, it *KItem) bool {
	var to *KCol
	total := 0
	for _, k := range c.Cols {
		if k.ID == col {
			to = k
		}
		total += len(k.Items)
	}
	if to == nil || it == nil {
		return false
	}
	known := false
	for _, k := range c.Cols {
		for i, x := range k.Items {
			if x.ID == it.ID {
				k.Items = append(k.Items[:i], k.Items[i+1:]...)
				known = true
				break
			}
		}
	}
	if !known && total >= 600 {
		return false
	}
	it.clean()
	at = clampInt(at, 0, len(to.Items))
	to.Items = append(to.Items[:at], append([]*KItem{it}, to.Items[at:]...)...)
	c.Time = nowMs()
	return true
}
