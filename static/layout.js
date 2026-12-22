/* Lining things up: guides while you drag, align and distribute for a
   selection, and sections that keep what is in them in a row, a column or a
   grid and fit themselves around it. */
'use strict';

const li = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const FLOW_I = {
  row: li('<rect x="3" y="7" width="5" height="10" rx="1.5"/><rect x="9.5" y="7" width="5" height="10" rx="1.5"/><rect x="16" y="7" width="5" height="10" rx="1.5"/>'),
  col: li('<rect x="7" y="3" width="10" height="5" rx="1.5"/><rect x="7" y="9.5" width="10" height="5" rx="1.5"/><rect x="7" y="16" width="10" height="5" rx="1.5"/>'),
  grid: li('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
};
const ALIGN_I = {
  left: li('<path d="M4 3v18"/><rect x="7" y="6" width="12" height="4" rx="1"/><rect x="7" y="14" width="7" height="4" rx="1"/>'),
  center: li('<path d="M12 3v3M12 10v4M12 18v3"/><rect x="6" y="6" width="12" height="4" rx="1"/><rect x="8.5" y="14" width="7" height="4" rx="1"/>'),
  right: li('<path d="M20 3v18"/><rect x="5" y="6" width="12" height="4" rx="1"/><rect x="10" y="14" width="7" height="4" rx="1"/>'),
  top: li('<path d="M3 4h18"/><rect x="6" y="7" width="4" height="12" rx="1"/><rect x="14" y="7" width="4" height="7" rx="1"/>'),
  middle: li('<path d="M3 12h3M10 12h4M18 12h3"/><rect x="6" y="6" width="4" height="12" rx="1"/><rect x="14" y="8.5" width="4" height="7" rx="1"/>'),
  bottom: li('<path d="M3 20h18"/><rect x="6" y="5" width="4" height="12" rx="1"/><rect x="14" y="10" width="4" height="7" rx="1"/>'),
  spreadH: li('<path d="M4 4v16M20 4v16"/><rect x="9.5" y="7" width="5" height="10" rx="1"/>'),
  spreadV: li('<path d="M4 4h16M4 20h16"/><rect x="7" y="9.5" width="10" height="5" rx="1"/>'),
  tidy: li('<rect x="4" y="4" width="4" height="4" rx="1"/><rect x="10" y="4" width="4" height="4" rx="1"/><rect x="16" y="4" width="4" height="4" rx="1"/><rect x="4" y="10" width="4" height="4" rx="1"/><rect x="10" y="10" width="4" height="4" rx="1"/><rect x="16" y="10" width="4" height="4" rx="1"/><rect x="4" y="16" width="4" height="4" rx="1"/>'),
};
const boundsOf = rs => { const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y)); return { x, y, w: Math.max(...rs.map(r => r.x + r.w)) - x, h: Math.max(...rs.map(r => r.y + r.h)) - y }; };

/* ---------- guides while dragging ---------- */
const guides = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); guides.id = 'guides'; stage.append(guides);
let snapRects = [];
const snapOn = () => localStorage.snap !== 'off';
// What the dragged things may line up with: everything else in view
function snapStart(ids) {
  const mine = new Set(ids), a = toWorld(0, 0), b = toWorld(innerWidth, innerHeight);
  snapRects = !snapOn() ? [] : S.board.cards.filter(c => !mine.has(c.id) && !c.hidden && !['pin', 'draw', 'player'].includes(c.kind)).map(c => ({ x: c.x, y: c.y, ...sizeOf(c) }))
    .filter(r => r.x < b.x && r.y < b.y && r.x + r.w > a.x && r.y + r.h > a.y).slice(0, 400);
}
function snapEnd() { snapRects = []; if (guides.firstChild) guides.innerHTML = ''; $$('.flowInto').forEach(el => el.classList.remove('flowInto')); }
// How far to nudge the box so an edge, a middle or a gap matches. ⌘ or Ctrl lets go.
function snapTo(box, e) {
  const none = { x: 0, y: 0 };
  markFlow(box);
  if (!snapRects.length || e.metaKey || e.ctrlKey || !(box.w > 0)) { if (guides.firstChild) guides.innerHTML = ''; return none; }
  const near = 6 / S.view.z, out = { x: 0, y: 0 };
  for (const [p, s] of [['x', 'w'], ['y', 'h']]) {
    const mine = [box[p], box[p] + box[s] / 2, box[p] + box[s]];
    let best = near, by = null;
    for (const r of snapRects) for (const [k, v] of [r[p], r[p] + r[s] / 2, r[p] + r[s]].entries()) for (const [j, m] of mine.entries()) {
      if ((k === 1) !== (j === 1)) continue; // middles with middles, edges with edges
      if (Math.abs(v - m) < best - 0.01) { best = Math.abs(v - m); by = v - m; }
    }
    if (by === null) by = gapNudge(box, p, s, near);
    out[p] = by === null ? 0 : by;
  }
  out.x = Math.round(box.x + out.x) - box.x; out.y = Math.round(box.y + out.y) - box.y;
  drawGuides({ ...box, x: box.x + out.x, y: box.y + out.y });
  return out;
}
// neighbours in the same row (or column), nearest first
function beside(box, p, s) {
  const q = p === 'x' ? 'y' : 'x', t = s === 'w' ? 'h' : 'w', row = snapRects.filter(r => r[q] < box[q] + box[t] && r[q] + r[t] > box[q]);
  return { before: row.filter(r => r[p] + r[s] <= box[p] + 8).sort((a, b) => b[p] + b[s] - a[p] - a[s]), after: row.filter(r => r[p] >= box[p] + box[s] - 8).sort((a, b) => a[p] - b[p]) };
}
function gapNudge(box, p, s, near) {
  const { before: [l, ll], after: [r, rr] } = beside(box, p, s), end = o => o[p] + o[s], want = [];
  if (l && r) want.push((end(l) + r[p] - box[s]) / 2);
  if (l && ll && l[p] > end(ll)) want.push(end(l) + l[p] - end(ll));
  if (r && rr && rr[p] > end(r)) want.push(r[p] - (rr[p] - end(r)) - box[s]);
  const by = want.map(v => v - box[p]).filter(v => Math.abs(v) < near).sort((a, b) => Math.abs(a) - Math.abs(b))[0];
  return by === undefined ? null : by;
}
function drawGuides(b) {
  const X = v => v * S.view.z + S.view.x, Y = v => v * S.view.z + S.view.y; let html = '';
  const line = (x1, y1, x2, y2) => { html += `<path d="M${X(x1)} ${Y(y1)}L${X(x2)} ${Y(y2)}"/>`; };
  for (const [k, v] of [b.x, b.x + b.w / 2, b.x + b.w].entries()) {
    const on = snapRects.filter(r => (k === 1 ? [r.x + r.w / 2] : [r.x, r.x + r.w]).some(u => Math.abs(u - v) < 0.6)); if (!on.length) continue;
    line(v, Math.min(b.y, ...on.map(r => r.y)), v, Math.max(b.y + b.h, ...on.map(r => r.y + r.h)));
  }
  for (const [k, v] of [b.y, b.y + b.h / 2, b.y + b.h].entries()) {
    const on = snapRects.filter(r => (k === 1 ? [r.y + r.h / 2] : [r.y, r.y + r.h]).some(u => Math.abs(u - v) < 0.6)); if (!on.length) continue;
    line(Math.min(b.x, ...on.map(r => r.x)), v, Math.max(b.x + b.w, ...on.map(r => r.x + r.w)), v);
  }
  for (const [p, s] of [['x', 'w'], ['y', 'h']]) { // equal gaps: a bar in each
    const { before: [l, ll], after: [r, rr] } = beside(b, p, s), end = o => o[p] + o[s], q = p === 'x' ? 'y' : 'x', t = s === 'w' ? 'h' : 'w', mid = b[q] + b[t] / 2;
    const gl = l ? b[p] - end(l) : -1, gr = r ? r[p] - end(b) : -1, same = (a, c) => a > 1 && Math.abs(a - c) < 1.1, bars = [];
    if (same(gl, gr)) bars.push([end(l), b[p]], [end(b), r[p]]);
    if (l && ll && same(gl, l[p] - end(ll))) bars.push([end(ll), l[p]], [end(l), b[p]]);
    if (r && rr && same(gr, rr[p] - end(r))) bars.push([end(b), r[p]], [end(r), rr[p]]);
    for (const [u, w] of bars) { const tick = 5 / S.view.z; if (p === 'x') { line(u, mid, w, mid); line(u, mid - tick, u, mid + tick); line(w, mid - tick, w, mid + tick); } else { line(mid, u, mid, w); line(mid - tick, u, mid + tick, u); line(mid - tick, w, mid + tick, w); } }
  }
  guides.innerHTML = html;
}

/* ---------- align and distribute a selection ---------- */
const ALIGNS = [['left', 'Sola hizala', '⌥A'], ['center', 'Yatayda ortala', '⌥H'], ['right', 'Sağa hizala', '⌥D'], ['top', 'Üste hizala', '⌥W'], ['middle', 'Dikeyde ortala', '⌥V'], ['bottom', 'Alta hizala', '⌥S'], ['spreadH', 'Yatayda eşit aralıkla dağıt', ''], ['spreadV', 'Dikeyde eşit aralıkla dağıt', ''], ['tidy', 'Düzgün ızgaraya diz', '']];
const alignPop = () => `<div class="ctxPop alignPop">${ALIGNS.map(([k, n, key]) => `<button data-align="${k}" title="${n}" aria-label="${n}"${key ? ` data-key="${key}"` : ''}>${ALIGN_I[k]}</button>`).join('')}</div>`;
const movable = c => c && !c.locked && !(c.owner && c.owner !== S.me);
function alignCards(ids, how) {
  const inside = new Set(); // what a selected section carries goes with it
  for (const id of ids) { const c = card(id); if (c?.kind === 'section') sectionKids(c).forEach(k => inside.add(k.id)); }
  const items = ids.filter(id => !inside.has(id)).map(card).filter(movable).map(c => ({ id: c.id, x: c.x, y: c.y, ...sizeOf(c) }));
  if (items.length < 2) { toast('Hizalamak için en az iki öğe seç'); return; }
  const b = boundsOf(items), to = new Map(items.map(r => [r.id, { x: r.x, y: r.y }]));
  const spread = (p, s) => { const o = [...items].sort((a, c) => a[p] + a[s] / 2 - c[p] - c[s] / 2), gap = (b[s] - o.reduce((n, r) => n + r[s], 0)) / (o.length - 1); let at = b[p]; for (const r of o) { to.get(r.id)[p] = at; at += r[s] + gap; } };
  if (how === 'spreadH') spread('x', 'w');
  else if (how === 'spreadV') spread('y', 'h');
  else if (how === 'tidy') { const g = gridOf(items, 0, 24); for (const [id, p] of g.at) to.set(id, { x: b.x + p.x, y: b.y + p.y }); }
  else for (const r of items) {
    const t = to.get(r.id);
    if (how === 'left') t.x = b.x; if (how === 'center') t.x = b.x + (b.w - r.w) / 2; if (how === 'right') t.x = b.x + b.w - r.w;
    if (how === 'top') t.y = b.y; if (how === 'middle') t.y = b.y + (b.h - r.h) / 2; if (how === 'bottom') t.y = b.y + b.h - r.h;
  }
  glide(to, moves => send({ type: 'batch', col: 'move', id: 'align', moves }));
  flowAll();
}
// Put cards in their new places (a section with what is in it) and tell the server
function glide(to, tell) {
  const all = new Map();
  for (const [id, p] of to) {
    const c = card(id), dx = Math.round(p.x) - c.x, dy = Math.round(p.y) - c.y; if (!dx && !dy) continue;
    if (c.kind === 'section') for (const k of sectionKids(c)) if (!to.has(k.id)) all.set(k.id, { x: k.x + dx, y: k.y + dy });
    all.set(id, { x: c.x + dx, y: c.y + dy });
  }
  const moves = [...all].map(([id, p]) => ({ id, x: p.x, y: p.y }));
  tell(moves);
  for (const m of moves) {
    const c = card(m.id); c.x = m.x; c.y = m.y; drop(c.id, c.x, c.y); lastPos[c.id] = { x: c.x, y: c.y, t: performance.now() };
    if (disp[c.id]) Object.assign(disp[c.id], { tx: c.x, ty: c.y });
  }
  kick(); render();
}

/* ---------- sections with a layout ---------- */
const PAD = 24, GAP = 24;
const flowHow = c => c.kind === 'section' && ['row', 'col', 'grid'].includes(c.layout) ? c.layout : '';
const flowPop = c => `<div class="ctxPop shared flowPop">${[['off', 'Serbest'], ['row', 'Yan yana'], ['col', 'Alt alta'], ['grid', 'Izgara']].map(([k, n]) => `<button data-flow="${k}" class="${(c.layout || 'off') === k ? 'on' : ''}">${k === 'off' ? li('<rect x="4" y="5" width="7" height="6" rx="1.5"/><rect x="13" y="9" width="7" height="5" rx="1.5"/><rect x="6" y="15" width="6" height="5" rx="1.5"/>') : FLOW_I[k]}<span>${n}</span></button>`).join('')}</div>`;
// Rows from top to bottom, each from left to right, as they lie now
function rowsOf(items) {
  const rows = [];
  for (const r of [...items].sort((a, b) => a.y + a.h / 2 - b.y - b.h / 2)) {
    const row = rows.at(-1);
    if (row && r.y + r.h / 2 < row[0].y + row[0].h) row.push(r); else rows.push([r]);
  }
  return rows.map(r => r.sort((a, b) => a.x + a.w / 2 - b.x - b.w / 2));
}
function gridOf(items, cols, gap, order = rowsOf(items).flat()) {
  cols ||= Math.ceil(Math.sqrt(order.length));
  const cw = [], rh = [], at = new Map();
  order.forEach((r, i) => { const c = i % cols, l = Math.floor(i / cols); cw[c] = Math.max(cw[c] || 0, r.w); rh[l] = Math.max(rh[l] || 0, r.h); });
  const before = (a, n) => a.slice(0, n).reduce((s, v) => s + v + gap, 0);
  order.forEach((r, i) => at.set(r.id, { x: before(cw, i % cols), y: before(rh, Math.floor(i / cols)) }));
  return { at, cw, w: before(cw, cw.length) - gap, h: before(rh, rh.length) - gap };
}
// opts: how (a new layout), sized (its frame was just dragged), put (ids just dropped)
function flow(s, opts = {}) {
  const how = opts.how || flowHow(s); if (!how || !movable(s) || !canEditHere()) return false;
  const probe = { ...s, layout: how }, held = S.board.cards.filter(c => !c.hidden && !c.locked && !['pin', 'draw', 'player'].includes(c.kind) && inSection(probe, c));
  if (held.some(c => c.owner && c.owner !== S.me) || (S.editing && held.some(c => c.id === S.editing))) return false; // someone is writing in it: later
  const inner = held.filter(c => c.kind === 'section'), items = held.filter(c => !inner.some(k => k !== c && inSection(k, c))).map(c => ({ id: c.id, x: c.x, y: c.y, ...sizeOf(c) }));
  if (!items.length) { if (opts.how) send({ type: 'batch', col: 'flow', id: s.id, item: how, index: s.gap || GAP, w: s.w, h: s.h, moves: [] }); return false; }
  const put = new Set(opts.put || []), sum = (k, a = items) => a.reduce((n, r) => n + r[k], 0), clamp = v => Math.round(Math.min(160, Math.max(8, v))), n = items.length;
  let gap = opts.how && !s.layout ? GAP : s.gap ?? GAP, at, w, h;
  if (how === 'grid') {
    const rest = items.filter(r => !put.has(r.id)), rows = rowsOf(rest), order = rows.flat();
    for (const r of rowsOf(items.filter(r => put.has(r.id))).flat()) { // a dropped card goes where it was let go
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2; let i = 0;
      for (const row of rows) { const bottom = Math.max(...row.map(o => o.y + o.h)); let stop = false; for (const o of row) { if (cy < row[0].y || (cy < bottom + gap / 2 && cx < o.x + o.w / 2)) { stop = true; break; } i++; } if (stop) break; }
      order.splice(Math.min(i, order.length), 0, r);
    }
    let cols = opts.how || !rows.length ? Math.ceil(Math.sqrt(n)) : rows.length < 2 ? Math.max(rows[0].length, Math.ceil(Math.sqrt(n))) : rows[0].length;
    if (opts.sized) { // as many as fit, then share out what is left
      const room = s.w - 2 * PAD; cols = n;
      while (cols > 1 && gridOf(items, cols, 12, order).w > room) cols--;
      const cw = gridOf(items, cols, 0, order).w; gap = cols > 1 ? clamp((room - cw) / (cols - 1)) : GAP;
    }
    const g = gridOf(items, cols, gap, order); at = g.at; w = g.w; h = g.h;
  } else {
    const [p, d, q, z] = how === 'row' ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'], order = [...items].sort((a, b) => a[p] + a[d] / 2 - b[p] - b[d] / 2);
    if (opts.sized && n > 1) gap = clamp((s[d] - 2 * PAD - sum(d)) / (n - 1));
    let pos = 0; at = new Map(); for (const r of order) { at.set(r.id, { [p]: pos, [q]: 0 }); pos += r[d] + gap; }
    const across = Math.max(...items.map(r => r[z])); w = how === 'row' ? pos - gap : across; h = how === 'row' ? across : pos - gap;
  }
  const to = new Map([...at].map(([id, v]) => [id, { x: s.x + PAD + v.x, y: s.y + PAD + v.y }]));
  w = Math.round(w + 2 * PAD); h = Math.round(h + 2 * PAD); gap = Math.round(gap);
  const off = items.some(r => Math.abs(to.get(r.id).x - r.x) >= 1 || Math.abs(to.get(r.id).y - r.y) >= 1);
  if (!off && w === s.w && h === s.h && how === s.layout && gap === s.gap) return false;
  glide(to, moves => send({ type: 'batch', col: 'flow', id: s.id, item: how, index: gap, w, h, moves }));
  Object.assign(s, { w, h, gap, layout: how }); render();
  return true;
}
// Every section with a layout, the small ones first: they may sit in bigger ones
function flowAll(put) {
  if (!S.board || !canEditHere()) return;
  S.board.cards.filter(c => flowHow(c) && !c.hidden).sort((a, b) => a.w * a.h - b.w * b.h).forEach(s => flow(s, { put }));
}
function setFlow(s, how) {
  if (s.locked) { toast('Katman kilitli'); return; }
  if (how === 'off') { send({ type: 'batch', col: 'flow', id: s.id, item: 'off', moves: [] }); s.layout = ''; return; }
  flow(s, { how });
}
// ⇧A: the selected section gets a layout; loose cards get a section around them
function wrapFlow() {
  const one = S.sel && card(S.sel);
  if (one?.kind === 'section') { setFlow(one, one.layout ? 'off' : 'grid'); return; }
  const items = [...(S.multi.size ? S.multi : one ? [one.id] : [])].map(card).filter(movable).map(c => ({ x: c.x, y: c.y, ...sizeOf(c) }));
  if (!items.length) { toast('Önce bir bölüm ya da birkaç kart seç'); return; }
  const b = boundsOf(items), rows = rowsOf(items).length, how = rows === 1 ? 'row' : rows === items.length ? 'col' : 'grid', n = S.board.cards.filter(c => c.kind === 'section').length + 1;
  const wait = whenAdded('section', c => { S.multi.clear(); S.sel = c.id; flow(c, { how }); render(); });
  send({ type: 'section', x: b.x - PAD, y: b.y - PAD, w: b.w + 2 * PAD, h: b.h + 2 * PAD, name: `${tr('Bölüm')} ${n}`, color: (n - 1) % 6 }); wait();
}
// Which section would take the card being dragged
function markFlow(box) {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, id = S.drag?.id;
  const s = S.board.cards.filter(c => flowHow(c) && c.id !== id && cx >= c.x && cx < c.x + c.w && cy >= c.y && cy < c.y + c.h).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  for (const el of $$('.flowInto')) if (el.dataset.id !== s?.id) el.classList.remove('flowInto');
  if (s) cardEls.get(s.id)?.classList.add('flowInto');
}

// What this tab just changed may leave a gap or not fit any more: tidy up once
// it is drawn. (Undo is left alone: it brings the old arrangement back.)
const RESHAPES = new Set(['create', 'kanban', 'shape', 'doc', 'table', 'mermaid', 'code', 'linkCard', 'chatCard', 'calendar', 'image', 'imageEdit', 'embed', 'video', 'pdf', 'file', 'paste', 'breakdown', 'instance', 'release', 'delete', 'hide', 'lock', 'tick', 'rename', 'kbAdd', 'kbDel', 'kbText', 'kbMove', 'kbCol', 'kbColDel', 'calAdd', 'calDel', 'calText', 'calMove', 'calView', 'calHours']);
let flowUntil = 0, flowT = 0;
const _sendFlow = send;
send = function (m) {
  if (RESHAPES.has(m.type) || (m.type === 'batch' && m.col === 'delete')) { flowUntil = Date.now() + 2500; flowSoon(400); }
  if (m.type === 'undo' || m.type === 'redo') { flowUntil = 0; clearTimeout(flowT); }
  return _sendFlow(m);
};
function flowSoon(ms) { clearTimeout(flowT); flowT = setTimeout(() => { if (!S.drag && !S.group && !S.resize) flowAll(); }, ms); }
const _renderFlow = render;
render = function (...a) { _renderFlow(...a); if (Date.now() < flowUntil) flowSoon(180); };

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || editingText(e) || !$('#modal').hidden || !S.board || S.editing || S.locked || S.docFull || !canEditHere()) return;
  if (e.shiftKey && !e.altKey && e.code === 'KeyA') { e.preventDefault(); e.stopImmediatePropagation(); wrapFlow(); return; }
  const how = e.altKey && !e.shiftKey && { KeyA: 'left', KeyD: 'right', KeyW: 'top', KeyS: 'bottom', KeyH: 'center', KeyV: 'middle' }[e.code];
  if (how && S.multi.size > 1) { e.preventDefault(); e.stopImmediatePropagation(); alignCards([...S.multi], how); }
}, true);
