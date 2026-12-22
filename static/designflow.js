'use strict';
/* Design pages: frames that lay out what is in them, like flexbox and grid do on a web page.
   lay: 'row' | 'col' | 'grid'. The places it works out are written into the nodes like any other
   change, by the one who made the change: drawing, syncing, undo and saving know nothing of it. */

const dzAuto = n => !!n && n.t === 'frame' && !!n.lay;
const dzInAuto = n => !!n && !n.abs && dzAuto(dzNode(n.p));
const DZ_WORLD = { node: id => dzNode(id), kids: id => dzKids(id), bounds: id => dzBounds([id]), off: id => dzOff(id) };

// Lays out the frame `root` and the ones in it: the changes it takes.
// What fills a direction in which its frame is as large as its content has no size of its own there:
// it counts with what is in it, so that a row grows and shrinks with its longest text.
const DZ_HUG = -1;
const dzPadOf = (n, up) => (up ? (n.pt || 0) + (n.pb || 0) : (n.pl || 0) + (n.pr || 0)); // no filling frame gets smaller than this
const dzFills = (k, key) => !!k[key] && k.t !== 'group';
const dzHollow = (k, key) => dzFills(k, key) && !dzAuto(k) && k.t !== 'text'; // a box, a picture: takes any size
function dzFlowRun(root, at = DZ_WORLD) {
  const memo = new Map(), ops = [], N = v => v || 0, sum = a => a.reduce((s, v) => s + v, 0);
  const kin = n => at.kids(n.id).map(at.node).filter(k => k && !k.hid && !k.abs);
  const fit = (n, w) => { if (n.d && (w === DZ_HUG || Math.abs(w - n.w) < .6)) return { w: n.w, h: n.h }; const key = n.id + '|' + w; let t = memo.get(key); if (!t) memo.set(key, t = w === DZ_HUG ? dzTextFit({ ...n, aw: true, al: '' }) : dzTextFit({ ...n, w: Math.max(1, w), aw: null, al: '' })); return t; };
  // how large something is when it is given this width or height (null: as it likes, DZ_HUG: as what is in it)
  const size = (n, w, h) => {
    if (dzAuto(n)) return flow(n, w, h);
    if (n.t === 'group') { const b = at.bounds(n.id); return b ? { w: b.w, h: b.h } : { w: 0, h: 0 }; }
    if (n.t === 'text') { if (w === DZ_HUG) return { w: fit(n, w).w, h: fit(n, w).h }; const H = w != null && w !== n.w ? fit(n, w).h : n.h; return { w: w ?? n.w, h: h > 0 ? Math.max(h, H) : H }; }
    const s = { w: w > 0 ? w : n.w, h: h > 0 ? h : n.h }; if (!n.r || w != null || h != null) return s;
    const b = dzAround({ x: 0, y: 0, ...s, r: n.r }); return { w: b.w, h: b.h };
  };
  // the largest of these in a direction that is not given; g: the width each has been given
  const most = (list, key, len, g = []) => { const solid = list.some(k => !dzHollow(k, key)); return Math.max(0, ...list.map((k, i) => dzHollow(k, key) && solid ? 0 : size(k, len === 'w' ? (dzFills(k, key) ? DZ_HUG : null) : g[i] ?? null, len === 'h' && dzFills(k, key) ? DZ_HUG : null)[len])); };
  const flow = (n, W, H) => {
    const key = n.id + '|' + W + '|' + H; if (memo.has(key)) return memo.get(key);
    const wide = W === DZ_HUG ? null : W ?? (n.hw ? null : n.w), high = H === DZ_HUG ? null : H ?? (n.hh ? null : n.h), px = dzPadOf(n), py = dzPadOf(n, true), inW = wide == null ? null : Math.max(0, wide - px), inH = high == null ? null : Math.max(0, high - py);
    const kids = kin(n), gap = N(n.gap), line = n.gr ?? gap, put = []; let w = 0, h = 0;
    // as large as its content just this once: what fills it counts with its own content
    const bare = (k, key, asks) => asks === DZ_HUG && !n[key === 'sx' ? 'hw' : 'hh'] && dzHollow(k, key), asked = (k, key, asks) => asks === DZ_HUG && !n[key === 'sx' ? 'hw' : 'hh'] && dzFills(k, key) ? DZ_HUG : null;
    const along = (room, sizes) => { const all = sum(sizes) + gap * Math.max(0, sizes.length - 1); if (n.jc === 'between' && sizes.length > 1 && room > all) return [0, (room - sum(sizes)) / (sizes.length - 1)]; return [n.jc === 'center' ? (room - all) / 2 : n.jc === 'end' ? room - all : 0, gap]; };
    const across = (room, v) => n.ai === 'center' ? (room - v) / 2 : n.ai === 'end' ? room - v : 0;
    const share = (room, own, key) => { // what is left goes to those that take it
      const f = kids.filter(k => dzFills(k, key)); if (room == null || !f.length) return own;
      const least = Math.max(1, ...f.map(k => dzAuto(k) ? dzPadOf(k, key === 'sy') : 0)), free = room - sum(own.filter((_, i) => !f.includes(kids[i]))) - gap * (kids.length - 1), each = Math.max(least, free / f.length); return own.map((v, i) => f.includes(kids[i]) ? each : v);
    };
    if (n.lay === 'col') {
      w = inW ?? most(kids, 'sx', 'w'); const ws = kids.map(k => dzFills(k, 'sx') ? w : null), own = kids.map((k, i) => bare(k, 'sy', H) ? { ...size(k, ws[i], null), h: 0 } : size(k, ws[i], asked(k, 'sy', H)));
      const hs = share(inH, own.map(s => s.h), 'sy'); h = inH ?? sum(hs) + gap * Math.max(0, kids.length - 1);
      let [y, space] = along(h, hs); kids.forEach((k, i) => { put.push([k, across(w, own[i].w), y, ws[i], dzFills(k, 'sy') && inH != null ? hs[i] : null, own[i].w, hs[i]]); y += hs[i] + space; });
    } else if (n.lay === 'grid') {
      const cols = Math.max(1, n.gc || 2), span = k => Math.min(cols, Math.max(1, k.cs || 1)), rows = []; let row = [], c = 0;
      for (const k of kids) { const s = span(k); if (c + s > cols) { rows.push(row); row = []; c = 0; } row.push([k, c, s]); c += s; } if (row.length) rows.push(row);
      const cell = inW == null ? Math.max(1, ...(kids.every(k => dzHollow(k, 'sx')) ? kids : kids.filter(k => !dzHollow(k, 'sx'))).map(k => (most([k], 'sx', 'w') - gap * (span(k) - 1)) / span(k))) : Math.max(1, (inW - gap * (cols - 1)) / cols); w = inW ?? cell * cols + gap * (cols - 1);
      let y = 0; for (const r of rows) {
        const ks = r.map(q => q[0]), cw = r.map(([, , s]) => cell * s + gap * (s - 1)), gs = ks.map((k, i) => dzFills(k, 'sx') ? cw[i] : null), rh = most(ks, 'sy', 'h', gs);
        ks.forEach((k, i) => { const g2 = dzFills(k, 'sy') ? rh : null, s = size(k, gs[i], g2); put.push([k, r[i][1] * (cell + gap) + across(cw[i], s.w), y + (g2 == null ? across(rh, s.h) : 0), gs[i], g2, s.w, g2 ?? s.h]); }); y += rh + line;
      }
      h = inH ?? Math.max(0, y - (rows.length ? line : 0));
    } else {
      const wrap = n.wr && inW != null, own = kids.map(k => wrap && dzFills(k, 'sx') ? inW : bare(k, 'sx', W) ? 0 : size(k, asked(k, 'sx', W), null).w), lines = []; let l = [], used = 0; // where lines break, what fills takes one of its own
      if (wrap) { kids.forEach((k, i) => { if (l.length && used + own[i] > inW + .01) { lines.push(l); l = []; used = 0; } l.push(i); used += own[i] + gap; }); if (l.length) lines.push(l); } else if (kids.length) lines.push(kids.map((_, i) => i));
      const all = wrap ? own : share(inW, own, 'sx'), rows = lines.map(list => { const ks = list.map(i => kids[i]), ws = list.map(i => all[i]), gs = ks.map((k, j) => dzFills(k, 'sx') && inW != null ? ws[j] : null); return { ks, ws, gs, h: most(ks, 'sy', 'h', gs) }; });
      w = inW ?? Math.max(0, ...rows.map(r => sum(r.ws) + gap * Math.max(0, r.ws.length - 1))); if (rows.length === 1 && inH != null && !wrap) rows[0].h = inH; h = inH ?? sum(rows.map(r => r.h)) + line * Math.max(0, rows.length - 1);
      let y = wrap && inH != null ? across(inH, sum(rows.map(r => r.h)) + line * (rows.length - 1)) : 0;
      for (const r of rows) { let [x, space] = along(w, r.ws); r.ks.forEach((k, j) => { const g = dzFills(k, 'sy') ? r.h : null, H = g ?? size(k, r.gs[j], null).h; put.push([k, x, y + (g == null ? across(r.h, H) : 0), r.gs[j], g, r.ws[j], H]); x += r.ws[j] + space; }); y += r.h + line; }
    }
    const out = { w: wide ?? w + px, h: high ?? h + py, put: put.map(([k, x, y, ...s]) => [k, x + N(n.pl), y + N(n.pt), ...s]) }; memo.set(key, out); return out;
  };
  const write = (n, W, H) => { // the places, from the outside in
    const r = flow(n, W, H), s = {}; if (dzR(r.w) !== n.w) s.w = dzR(r.w); if (dzR(r.h) !== n.h) s.h = dzR(r.h); if (Object.keys(s).length) ops.push({ id: n.id, s });
    for (const [k, x, y, gw, gh, bw, bh] of r.put) {
      if (k.t === 'group') { const b = at.bounds(k.id), o = at.off(k.id); if (!b) continue; const dx = x - (b.x - o.x), dy = y - (b.y - o.y); if (Math.abs(dx) + Math.abs(dy) > .01) for (const id of dzMovers([k.id])) { const m = at.node(id); ops.push({ id, s: { x: dzR(m.x + dx), y: dzR(m.y + dy) } }); } continue; }
      const q = {}, sz = gw == null && gh == null && k.r && !dzAuto(k) ? { w: k.w, h: k.h } : { w: bw, h: bh }, X = dzR(x + (bw - sz.w) / 2), Y = dzR(y + (bh - sz.h) / 2); if (X !== k.x) q.x = X; if (Y !== k.y) q.y = Y;
      if (!dzAuto(k)) { if (gw != null && dzR(gw) !== k.w) q.w = dzR(gw); if (gw != null && k.t === 'text') { if (k.aw) q.aw = null; if (dzR(bh) !== k.h) q.h = dzR(bh); } if (gh != null && dzR(bh) !== k.h) q.h = dzR(bh); }
      if (Object.keys(q).length) ops.push({ id: k.id, s: q }); if (dzAuto(k)) write(k, gw, gh);
    }
  };
  const n = at.node(root); if (dzAuto(n)) write(n, null, null); return ops;
}

// Where among the others in an automatic frame something dropped at this point (of the frame) goes.
function dzFlowSpot(f, rest, x, y) {
  const flat = f.lay !== 'grid' && !(f.lay === 'row' && f.wr), box = id => { const n = dzNode(id), b = n.t === 'group' ? dzBounds([id]) : null, o = b && dzOff(id); return b ? { x: b.x - o.x, y: b.y - o.y, w: b.w, h: b.h } : n; }; let i = 0;
  rest.forEach((id, k) => { const b = box(id); if (flat ? (f.lay === 'col' ? y > b.y + b.h / 2 : x > b.x + b.w / 2) : y > b.y + b.h || (y >= b.y && x > b.x + b.w / 2)) i = k + 1; }); return i;
}

// Before a step ends: what was done by hand means something to the frames around it, then they are laid out again.
function dzFlowStep(live) {
  const tx = DZ.tx; if (!tx || !tx.size || tx.still) return; const hand = tx.hand || new Set(), roots = new Map(), order = new Map(), by = (id, ...ks) => ks.some(k => hand.has(id + '.' + k)), fix = [];
  const climb = id => { for (let n = dzNode(id), i = 0; n && i < 60; n = dzNode(n.p), i++) if (dzAuto(n) && !dzInAuto(n)) roots.set(n.id, i); };
  for (const [id, old] of tx) {
    const n = dzNode(id); climb(id); if (old?.p) climb(old.p); if (!n) continue; const s = {};
    if (old && dzAuto(n)) { if (n.hw && old.hw && by(id, 'w') && !by(id, 'hw')) s.hw = null; if (n.hh && old.hh && by(id, 'h') && !by(id, 'hh')) s.hh = null; }
    // stretched by hand it keeps that size
    if (old && n.p === old.p && dzInAuto(n)) { if (n.sx && old.sx && by(id, 'w') && !by(id, 'sx')) s.sx = null; if (n.sy && old.sy && by(id, 'h') && !by(id, 'sy') && n.t !== 'text') s.sy = null; }
    if (!dzInAuto(n) && (n.sx || n.sy) && !n.abs && old && n.p !== old.p) { if (n.sx) s.sx = null; if (n.sy) s.sy = null; }
    if (n.t !== 'group' && dzNode(n.p)?.lay === 'grid' && dzInAuto(n) && (!old || old.p !== n.p) && !n.sx && !n.hw && !n.aw && !by(id, 'sx') && n.t !== 'icon') s.sx = true;
    if (Object.keys(s).length) fix.push({ id, s });
    if (!live && !tx.order) { // moved: it goes where it was let go
      let top = n; while (top && !dzInAuto(top) && dzNode(top.p)?.t === 'group') top = dzNode(top.p);
      if (dzInAuto(top) && (!old || by(id, 'x', 'y', 'p')) && !by(top.p, 'lay')) order.set(top.p, (order.get(top.p) || new Set()).add(top.id));
    }
  }
  if (!roots.size) return;
  if (fix.length) dzDo(fix, false, true);
  for (const [p, moved] of order) {
    const f = dzNode(p), all = dzKids(p); if (!all.some(id => !moved.has(id))) { // all of them: by where they are now
      const c = id => { const b = dzBounds([id]); return f.lay === 'col' ? b.y + b.h / 2 : f.lay === 'row' && !f.wr ? b.x + b.w / 2 : Math.round(b.y / 8) * 1e5 + b.x; }; if ([...moved].every(id => tx.get(id) !== null)) dzOrderAs(p, [...all].sort((a, b) => c(a) - c(b))); continue;
    }
    const list = all.filter(id => !moved.has(id)), rest = [...list], spots = [...moved].filter(id => all.includes(id)).sort((a, b) => all.indexOf(a) - all.indexOf(b)).map(id => { const b = dzBounds([id]), o = dzOff(id); return [id, b ? dzFlowSpot(f, rest, b.x - o.x + b.w / 2, b.y - o.y + b.h / 2) : rest.length]; });
    spots.sort((a, b) => a[1] - b[1]); spots.forEach(([id, i], k) => list.splice(i + k, 0, id)); dzOrderAs(p, list);
  }
  for (const [id] of [...roots].sort((a, b) => dzPath(b[0]).length - dzPath(a[0]).length)) dzDo(dzFlowRun(id), false, true);
}
const dzOrderAs = (p, list) => { if (list.some((id, i) => dzKids(p)[i] !== id)) dzDo(list.map((id, i) => ({ id, s: { z: i + 1 } })), false, true); };

/* ---------- switching it on ---------- */

// What a frame's things already look like becomes its layout: their order, the space between and around them.
function dzLayOn(ids, lay) {
  dzBegin(); dzEndOrder();
  for (const id of ids) {
    const f = dzNode(id); if (f?.t !== 'frame') continue; if (!lay) { dzDo([{ id, s: { lay: null, hw: null, hh: null, wr: null } }]); continue; }
    if (f.lay) { dzDo([{ id, s: { lay, wr: null, ...(lay === 'grid' ? { gc: f.gc || Math.min(4, Math.max(2, dzKids(id).length)) } : {}) } }, ...(lay === 'grid' ? dzKids(id).filter(k => !dzBoxGroup(k)).map(k => ({ id: k, s: { sx: true, ...(dzNode(k).hw ? { hw: null } : {}) } })) : [])]); continue; }
    const o = dzOff(id), at = new Map(dzKids(id).map(k => [k, dzBounds([k])]).filter(x => x[1]).map(([k, b]) => [k, { x: b.x - o.x - f.x, y: b.y - o.y - f.y, w: b.w, h: b.h }])), box = dzUnion([...at.values()]), s = { lay, gap: 16, pt: 24, pr: 24, pb: 24, pl: 24 }, col = lay === 'col';
    // something filling the whole frame behind the rest is its ground
    const list = [...at.keys()], ground = list.length > 1 && dzNode(list[0]).t === 'rect' && !dzNode(list[0]).r && Math.abs(at.get(list[0]).w - f.w) < 1 && Math.abs(at.get(list[0]).h - f.h) < 1 && list[0];
    if (ground) { const g = dzNode(ground); if (!f.f || (g.o ?? 1) === 1) { for (const k of ['f', 'f2', 'fa', 's', 'sw', 'rad']) if (g[k] !== undefined) s[k] = g[k]; dzDo([{ id: ground, d: true }]); at.delete(ground); } }
    const inner = ground ? dzUnion([...at.values()]) : box, R = v => Math.max(0, Math.round(v)), key = col ? 'y' : 'x', len = col ? 'h' : 'w';
    if (inner) {
      s.pl = R(inner.x); s.pt = R(inner.y); s.pr = R(Math.min(f.w - inner.x - inner.w, inner.x || 24)); s.pb = R(Math.min(f.h - inner.y - inner.h, inner.y || 24));
      const seq = [...at].sort((a, b) => lay === 'grid' ? Math.round(a[1].y / 12) - Math.round(b[1].y / 12) || a[1].x - b[1].x : a[1][key] - b[1][key]), gaps = seq.slice(1).map(([, b], i) => b[key] - seq[i][1][key] - seq[i][1][len]).filter(g => g >= 0); if (gaps.length && lay !== 'grid') s.gap = R(gaps.reduce((t, g) => t + g, 0) / gaps.length);
      dzOrderAs(id, seq.map(x => x[0]));
      const how = dzLaySide([...at.values()], col); if (lay !== 'grid' && how) { s.ai = how; if (col) s.pr = R(f.w - inner.x - inner.w); else s.pb = R(f.h - inner.y - inner.h); }
      if (lay === 'grid') { s.gc = Math.min(6, Math.max(1, seq.filter(x => Math.abs(x[1].y - seq[0][1].y) < 12).length)) || 2; if (s.gc < 2 && at.size > 1) s.gc = 2; dzDo(seq.filter(([k]) => !dzBoxGroup(k)).map(([k]) => ({ id: k, s: { sx: true, ...(dzNode(k).hw ? { hw: null } : {}) } }))); }
    }
    dzDo([{ id, s }]);
  }
  dzEnd();
}
function dzLaySide(bs, col) { // which side they are lined up on: '' (left or top), center or end
  const same = f => bs.every(b => Math.abs(f(b) - f(bs[0])) < 2), p = col ? 'x' : 'y', l = col ? 'w' : 'h';
  return bs.length < 2 || same(b => b[p]) ? '' : same(b => b[p] + b[l] / 2) ? 'center' : same(b => b[p] + b[l]) ? 'end' : '';
}
const dzBoxGroup = id => dzNode(id).t === 'group';
const dzEndOrder = () => { if (DZ.tx) DZ.tx.order = true; };
// Shift+A: the frame itself, or a new one around what is chosen.
function dzLayAuto() {
  const ids = dzTop(dzOrder(DZ.sel)); if (!ids.length || !dzCan()) return;
  if (ids.every(id => dzNode(id).t === 'frame')) { const on = ids.every(id => dzNode(id).lay); if (!on || ids.length === 1) { if (!on) dzLayOn(ids.filter(id => !dzNode(id).lay), dzLayGuess(dzKids(ids[0]))); return; } }
  if (ids.some(id => dzIsFrameTop(dzNode(id)) && dzNode(id).lock)) return; const p = dzNode(ids.at(-1)).p || '', home = p && dzNode(p).t === 'group' ? dzFrameOf(ids[0])?.id || '' : p, b = dzBounds(ids), o = home ? { x: dzOff(home).x + dzNode(home).x, y: dzOff(home).y + dzNode(home).y } : { x: 0, y: 0 }, id = dzId(), lay = dzLayGuess(ids);
  dzBegin(); const homes = new Set(ids.map(i => dzNode(i).p).filter(Boolean)), auto = dzAuto(dzNode(home)); dzDo([{ id, s: { t: 'frame', nc: true, ...(home ? { p: home } : {}), z: dzNode(ids.at(-1)).z + .001, x: dzR(b.x - o.x), y: dzR(b.y - o.y), w: dzR(b.w), h: dzR(b.h) } }]);
  dzInto(ids, id, 1); dzSweep(homes); const tx = DZ.tx; dzLayIn(id, lay); if (auto) tx.order = true; dzEnd(); dzSelect([id]);
}
function dzLayIn(id, lay) { // the same as dzLayOn within a step already begun, snug around its things
  const at = dzKids(id).map(k => [k, dzBounds([k])]).filter(x => x[1]), col = lay === 'col', key = col ? 'y' : 'x', len = col ? 'h' : 'w'; at.sort((a, b) => a[1][key] - b[1][key]); dzEndOrder(); dzOrderAs(id, at.map(x => x[0]));
  const gaps = at.slice(1).map(([, b], i) => b[key] - at[i][1][key] - at[i][1][len]).filter(g => g >= 0), how = dzLaySide(at.map(x => x[1]), col);
  dzDo([{ id, s: { lay, gap: gaps.length ? Math.round(gaps.reduce((t, g) => t + g, 0) / gaps.length) : 12, hw: true, hh: true, ...(how ? { ai: how } : {}) } }]);
}
function dzLayGuess(ids) { // beside or below each other?
  const bs = ids.map(id => dzBounds([id])).filter(Boolean); if (bs.length < 2) return 'col'; const b = dzUnion(bs), wide = bs.reduce((s, x) => s + x.w, 0) / (b.w || 1), high = bs.reduce((s, x) => s + x.h, 0) / (b.h || 1); return wide <= 1.02 && high > 1.02 ? 'row' : high <= 1.02 && wide > 1.02 ? 'col' : b.w > b.h ? 'row' : 'col';
}
