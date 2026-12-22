'use strict';
/* Design pages: the mouse, the keys, the handles and writing on them.
   See design.js. */

const DZ_BLUE = '#0d99ff', DZ_RED = '#f24822';
const dzIsFrameTop = n => n.t === 'frame' && !(n.p && dzNode(n.p));

/* ---------- what is under the pointer ---------- */

function dzInside(id, p, slack = 0) {
  const r = dzRect(id), n = dzNode(id), q = dzRot(p.x - r.x - r.w / 2, p.y - r.y - r.h / 2, -r.r), e = n.t === 'line' || n.t === 'path' ? Math.max(slack, (n.sw || 2) / 2 + 4 / S.view.z) : 0;
  if (Math.abs(q.x) > r.w / 2 + e || Math.abs(q.y) > r.h / 2 + e) return false;
  if (n.t === 'path' && Math.max(r.w, r.h) * S.view.z > 40) { // a large drawing only where it is drawn
    const c = dzMeasure, t = dzPathOf(n), x = q.x + r.w / 2, y = q.y + r.h / 2; c.lineWidth = Math.max(n.sw || 0, 8 / S.view.z);
    return !!((n.f || n.f2) && c.isPointInPath(t, x, y, n.eo ? 'evenodd' : 'nonzero')) || c.isPointInStroke(t, x, y);
  }
  return n.t !== 'ellipse' || (q.x / (r.w / 2)) ** 2 + (q.y / (r.h / 2)) ** 2 <= 1;
}
function dzLeafAt(p, skip) { // the topmost thing there, as deep as it goes; frames only where nothing in them is hit
  const look = ids => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const n = dzNode(ids[i]); if (n.hid || n.lock || skip?.has(n.id)) continue;
      if (n.t === 'group') { const hit = look(dzKids(n.id)); if (hit) return hit; continue; }
      const here = dzInside(n.id, p, 5 / S.view.z);
      if (n.t === 'frame') { const hit = (here || n.nc) && look(dzKids(n.id)); if (hit) return hit; }
      if (here) return n.id;
    }
    return '';
  };
  return look(dzKids(''));
}
function dzFrameAt(p, skip) { // the deepest frame there
  let out = '';
  const look = ids => { for (let i = ids.length - 1; i >= 0; i--) { const n = dzNode(ids[i]); if (n.t !== 'frame' || n.hid || n.lock || skip?.has(n.id) || !dzInside(n.id, p)) continue; out = n.id; look(dzKids(n.id)); return; } };
  look(dzKids('')); return out;
}
// Which of the things around a leaf a click means: the outermost one within
// its frame, or, once something in a group is chosen, what lies beside that.
function dzPick(leaf, deep) {
  if (!leaf) return '';
  const path = dzPath(leaf); if (deep || path.length === 1) return leaf;
  let i = dzIsFrameTop(dzNode(path[0])) ? 1 : 0;
  for (const id of DZ.sel) { const at = path.indexOf(dzNode(id)?.p); if (at >= i) i = at + 1; }
  return path[Math.min(i, path.length - 1)];
}
function dzTitleAt(x, y) { // a frame's name above it
  for (const id of [...dzKids('')].reverse()) {
    const n = dzNode(id); if (n.t !== 'frame' || n.hid) continue;
    const sx = n.x * S.view.z + S.view.x, sy = n.y * S.view.z + S.view.y, w = n.w * S.view.z;
    if (x >= sx - 2 && x <= sx + Math.min(Math.max(w, 24), 8 + dzTitleW(n)) && y >= sy - 21 && y < sy) return id;
  }
  return '';
}
const dzTitleW = n => { dzOX.font = '500 11.5px Inter, ui-sans-serif, sans-serif'; return dzOX.measureText(dzName(n)).width; };

/* ---------- the handles ---------- */

const DZ_HANDLES = [['nw', 0, 0], ['ne', 1, 0], ['se', 1, 1], ['sw', 0, 1], ['n', .5, 0], ['e', 1, .5], ['s', .5, 1], ['w', 0, .5]];
const dzScreen = p => ({ x: p.x * S.view.z + S.view.x, y: p.y * S.view.z + S.view.y });
function dzCorner(b, fx, fy) { const q = dzRot((fx - .5) * b.w, (fy - .5) * b.h, b.r || 0); return { x: b.x + b.w / 2 + q.x, y: b.y + b.h / 2 + q.y }; }
const dzLineSel = () => { const n = DZ.sel.size === 1 && dzNode([...DZ.sel][0]); return n && n.t === 'line' ? n : null; };
function dzHandleAt(x, y) {
  if (!DZ.sel.size || !dzCan() || [...DZ.sel].some(dzShut)) return null;
  const b = dzSelBox(); if (!b) return null;
  const near = (p, d) => Math.abs(p.x - x) <= d && Math.abs(p.y - y) <= d;
  if (dzLineSel()) { for (const [k, fx] of [['e', 1], ['w', 0]]) if (near(dzScreen(dzCorner(b, fx, .5)), 8)) return { line: k }; return null; }
  const w = b.w * S.view.z, h = b.h * S.view.z;
  const frame = [...DZ.sel].some(id => dzNode(id).t === 'frame');
  if (!frame && near(dzRotSpot(b), 9)) return { rot: true };
  // seen from the middle of the box, in screen pixels; inwards a handle takes a quarter of a small thing at most, so that can still be moved
  const p = toWorld(x, y), z = S.view.z, q = dzRot((p.x - b.x - b.w / 2) * z, (p.y - b.y - b.h / 2) * z, -(b.r || 0)), inX = Math.min(7, w / 4), inY = Math.min(7, h / 4);
  const onX = fx => { const d = fx ? q.x - w / 2 : -q.x - w / 2; return d <= 7 && d >= -inX; }, onY = fy => { const d = fy ? q.y - h / 2 : -q.y - h / 2; return d <= 7 && d >= -inY; };
  for (const [k, fx, fy] of DZ_HANDLES.slice(0, 4)) if (onX(fx) && onY(fy)) return { h: k, fx, fy };
  // the sides, all along the edge
  const side = dzSides(w, h), midX = Math.abs(q.x) < w / 2 - inX, midY = Math.abs(q.y) < h / 2 - inY;
  for (const [k, fx, fy] of DZ_HANDLES.slice(4)) {
    if (!side[fx === .5 ? 'y' : 'x']) continue;
    const off = fx === .5 ? Math.abs(q.y - (fy - .5) * h) : Math.abs(q.x - (fx - .5) * w);
    if ((fx === .5 ? midX : midY) && off <= 4) return { h: k, fx, fy };
  }
  return null;
}
// Which sides can be pulled: small things only by their corners, but one line of text by its ends too.
function dzSides(w, h) { const n = DZ.sel.size === 1 && dzNode([...DZ.sel][0]), text = n && n.t === 'text'; return { x: h > (text ? 15 : 28) && w > 20, y: w > 28 && h > 28 }; }
function dzRotSpot(b) { const bottom = dzCorner(b, .5, 1), d = dzRot(0, 22, b.r || 0), s = dzScreen(bottom); return { x: s.x + d.x, y: s.y + d.y }; }
function dzCursor(h) {
  if (!h) return ''; if (h.rot) return 'grab'; if (h.line) return 'move';
  const a = ({ n: 90, s: 90, e: 0, w: 0, nw: 45, se: 45, ne: 135, sw: 135 }[h.h] + (dzSelBox()?.r || 0) + 360) % 180;
  return a < 22.5 || a >= 157.5 ? 'ew-resize' : a < 67.5 ? 'nwse-resize' : a < 112.5 ? 'ns-resize' : 'nesw-resize';
}

function dzOverlay(c) {
  const z = S.view.z, at = dzScreen;
  c.lineJoin = 'miter'; c.setLineDash([]);
  // names of the frames
  c.font = '500 11.5px Inter, ui-sans-serif, sans-serif'; c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const dim = getComputedStyle(document.documentElement).getPropertyValue('--dim');
  const deck = new Map(dzDeck().map((id, i) => [id, i + 1])); // slides have their number in front
  for (const id of dzKids('')) {
    const n = dzNode(id); if (n.t !== 'frame' || n.hid) continue;
    const p = at(n), w = n.w * z; if (p.x > innerWidth || p.x + w < 0 || p.y < 0 || p.y > innerHeight + 20 || w < 24) continue;
    c.fillStyle = DZ.sel.has(id) || DZ.hover === id ? DZ_BLUE : dim;
    let s = deck.has(id) ? `${deck.get(id)}  ${dzSlideName(n)}` : dzName(n); while (s.length > 1 && c.measureText(s).width > w) s = s.slice(0, -2).trimEnd() + '…';
    c.fillText(s, p.x, p.y - 7);
  }
  const box = (b, width) => { const p = at({ x: b.x + b.w / 2, y: b.y + b.h / 2 }); c.save(); c.translate(p.x, p.y); c.rotate((b.r || 0) * Math.PI / 180); c.lineWidth = width; c.strokeRect(-b.w * z / 2, -b.h * z / 2, b.w * z, b.h * z); c.restore(); };
  c.strokeStyle = DZ_BLUE;
  if (DZ.hover && !DZ.sel.has(DZ.hover) && dzNode(DZ.hover) && !DZ.drag) { const b = dzSelBox([DZ.hover]); if (b) box(b, 2); }
  if (DZ.dropIn && dzNode(DZ.dropIn)) box(dzRect(DZ.dropIn), 2);
  if (DZ.sel.size && !DZ.edit) {
    if (DZ.sel.size > 1 && DZ.sel.size < 300) for (const id of DZ.sel) { const b = dzSelBox([id]); if (b) box(b, 1); }
    const b = dzSelBox(), moving = DZ.drag?.kind === 'move' && DZ.drag.moved;
    if (b && !moving) {
      box(b, 1.25);
      const line = dzLineSel(), knob = (p, round) => { c.fillStyle = '#fff'; c.lineWidth = 1.25; c.beginPath(); round ? c.arc(p.x, p.y, 4.5, 0, 7) : c.rect(p.x - 3.75, p.y - 3.75, 7.5, 7.5); c.fill(); c.stroke(); };
      if (dzCan() && ![...DZ.sel].some(dzShut)) {
        if (line) { knob(at(dzCorner(b, 0, .5)), true); knob(at(dzCorner(b, 1, .5)), true); }
        else {
          if (![...DZ.sel].some(id => dzNode(id).t === 'frame')) knob(dzRotSpot(b), true);
          for (const [k, fx, fy] of DZ_HANDLES) if (k.length === 2) knob(at(dzCorner(b, fx, fy)));
        }
      }
      // how large it is
      if (!line && !(b.w * z < 30 && b.h * z < 30)) {
        const a = dzAround(b), p = at({ x: a.x + a.w / 2, y: a.y + a.h }), s = DZ.drag?.kind === 'rot' ? `${dzR(b.r)}°` : `${Math.round(b.w)} × ${Math.round(b.h)}`, w = c.measureText(s).width + 12, y = p.y + (dzCan() && dzNode([...DZ.sel][0]).t !== 'frame' ? 32 : 8);
        c.fillStyle = DZ_BLUE; c.beginPath(); c.roundRect(p.x - w / 2, y, w, 18, 4); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.fillText(s, p.x, y + 13); c.textAlign = 'left';
      }
    }
  }
  if (DZ.drag?.kind === 'new' && DZ.drag.id && dzNode(DZ.drag.id)) { const b = dzRect(DZ.drag.id); c.strokeStyle = DZ_BLUE; box(b, 1.25); }
  c.strokeStyle = DZ_RED; c.lineWidth = 1;
  for (const g of DZ.guides) { const a = at({ x: g.x0, y: g.y0 }), b = at({ x: g.x1, y: g.y1 }); c.beginPath(); c.moveTo(Math.round(a.x) + .5, Math.round(a.y) + .5); c.lineTo(Math.round(b.x) + .5, Math.round(b.y) + .5); c.stroke(); }
  if (DZ.marquee) { const m = DZ.marquee, p = at(m); c.fillStyle = 'rgba(13,153,255,.1)'; c.strokeStyle = DZ_BLUE; c.fillRect(p.x, p.y, m.w * z, m.h * z); c.strokeRect(p.x, p.y, m.w * z, m.h * z); }
}

/* ---------- lining up ---------- */

function dzSnapTo(skip, parent) { // edges and middles of what is around
  const xs = [], ys = [], add = b => { for (const f of [0, .5, 1]) { xs.push([b.x + b.w * f, b.y, b.y + b.h]); ys.push([b.y + b.h * f, b.x, b.x + b.w]); } };
  const z = S.view.z, see = { x: -S.view.x / z, y: -S.view.y / z, w: innerWidth / z, h: innerHeight / z };
  if (parent && dzNode(parent)?.t === 'frame') add(dzRect(parent));
  let n = 0;
  const go = ids => { for (const id of ids) { const k = dzNode(id); if (n > 400 || skip.has(id) || k.hid) continue; if (k.t === 'group') { const b = dzBounds([id]); if (b) { add(b); n++; } continue; } const b = dzAround(dzRect(id)); if (b.x < see.x + see.w && b.x + b.w > see.x && b.y < see.y + see.h && b.y + b.h > see.y) { add(b); n++; } } };
  go(dzKids(parent || ''));
  return { xs, ys };
}
// How far a box should go so that one of these edges (0, .5, 1) lies on a line.
function dzSnap(b, to, fx = [0, .5, 1], fy = [0, .5, 1]) {
  const near = 6 / S.view.z, best = { x: null, y: null }; DZ.guides = [];
  const find = (list, at, size, fs) => { let d = near, hit = null; for (const f of fs) for (const l of list) { const e = l[0] - (at + size * f); if (Math.abs(e) < d - 1e-6) { d = Math.abs(e); hit = e; } } return hit; };
  if (to) { best.x = find(to.xs, b.x, b.w, fx); best.y = find(to.ys, b.y, b.h, fy); }
  const x = b.x + (best.x || 0), y = b.y + (best.y || 0);
  if (best.x != null) for (const f of fx) for (const l of to.xs) if (Math.abs(l[0] - (x + b.w * f)) < .01) DZ.guides.push({ x0: l[0], x1: l[0], y0: Math.min(l[1], y), y1: Math.max(l[2], y + b.h) });
  if (best.y != null) for (const f of fy) for (const l of to.ys) if (Math.abs(l[0] - (y + b.h * f)) < .01) DZ.guides.push({ y0: l[0], y1: l[0], x0: Math.min(l[1], x), x1: Math.max(l[2], x + b.w) });
  DZ.guides = DZ.guides.slice(0, 12);
  return { dx: best.x || 0, dy: best.y || 0, hitX: best.x != null, hitY: best.y != null };
}

/* ---------- moving, sizing, turning ---------- */

function dzSelect(ids, add) {
  if (!add) DZ.sel.clear();
  for (const id of ids) add && DZ.sel.has(id) ? DZ.sel.delete(id) : dzNode(id) && DZ.sel.add(id);
  // never something together with what it lies in
  if (DZ.sel.size > 1) for (const id of [...DZ.sel]) if (dzPath(id).slice(0, -1).some(p => DZ.sel.has(p))) DZ.sel.delete(id);
  dzPaint(1); dzPanels();
}
// Puts things into another frame (or group) without moving them on the screen.
function dzInto(ids, p, z) {
  const ops = [], o = p ? (() => { const f = dzNode(p); const b = dzOff(p); return f.t === 'frame' ? { x: b.x + f.x, y: b.y + f.y } : b; })() : { x: 0, y: 0 };
  let top = z ?? dzNextZ(p);
  for (const id of ids) {
    const was = dzOff(id);
    ops.push({ id, s: { p: p || null, z: top++ } });
    for (const m of dzMovers([id])) { const n = dzNode(m), s = { x: dzR(n.x + was.x - o.x), y: dzR(n.y + was.y - o.y) }; const op = ops.find(q => q.id === m); if (op) Object.assign(op.s, s); else ops.push({ id: m, s }); }
  }
  dzDo(ops);
}
const dzOrder = ids => { const at = new Map(); let i = 0; const go = list => list.forEach(id => { at.set(id, i++); go(dzKids(id)); }); go(dzKids('')); return [...ids].sort((a, b) => at.get(a) - at.get(b)); };

// Everything in a selection from one box to another. scale: texts grow with it.
function dzResize(start, a, b, scale) {
  const kx = a.w ? b.w / a.w : 1, ky = a.h ? b.h / a.h : 1, ops = [];
  for (const [id, r] of start) {
    const n = r.n, turned = Math.abs(((r.r % 180) + 180) % 180 - 90) < 45, fx = turned ? ky : kx, fy = turned ? kx : ky;
    const cx = b.x + (r.x + r.w / 2 - a.x) * kx, cy = b.y + (r.y + r.h / 2 - a.y) * ky, s = {};
    s.w = dzR(Math.max(1, r.w * fx)); s.h = n.t === 'line' ? n.h : dzR(Math.max(1, r.h * fy));
    if (n.t === 'text') {
      if (scale) { s.fs = dzR(Math.max(1, (n.fs || 16) * Math.sqrt(kx * ky))); if (n.ls) s.ls = dzR(n.ls * kx); Object.assign(s, dzTextFit({ ...n, ...s, al: '' })); }
      else { if (Math.abs(fx - 1) > .001) s.aw = null; Object.assign(s, dzTextFit({ ...n, ...s, aw: s.aw === null ? null : n.aw, al: '' })); }
    } else if (scale && n.t !== 'frame') { if (n.rad) s.rad = dzR(n.rad * kx); if (n.sw && n.t !== 'icon') s.sw = dzR(Math.max(.5, n.sw * kx)); }
    s.x = dzR(cx - s.w / 2 - r.ox); s.y = dzR(cy - s.h / 2 - r.oy);
    ops.push({ id, s });
  }
  dzDo(ops);
}
const dzStart = ids => dzMovers(ids).map(id => { const o = dzOff(id); return [id, { ...dzRect(id), ox: o.x, oy: o.y, n: dzNode(id) }]; });

/* ---------- the pointer ---------- */

const dzTouch = new Map(); let dzPinch = null, dzPtr = 0;
function dzTellPointer(e) {
  if (!S.live) return;
  const go = () => { dzPtr = performance.now(); const w = toWorld(e.clientX, e.clientY); send({ type: 'pointer', x: Math.round(w.x), y: Math.round(w.y), ...(S.say ? { name: S.say } : {}) }); };
  clearTimeout(dzTellPointer.t); const wait = 50 - (performance.now() - dzPtr); wait <= 0 ? go() : dzTellPointer.t = setTimeout(go, wait);
}
const dzPanning = e => e.button === 1 || S.space || DZ.tool === 'hand';

dzO.addEventListener('pointerdown', e => {
  followOff(); dzPop(''); if (DZ.edit) dzEndText();
  if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  e.preventDefault();
  if (e.pointerType === 'touch') {
    dzTouch.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dzTouch.size === 2) { dzCancel(); const [a, b] = [...dzTouch.values()]; dzPinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.view.z, w: toWorld((a.x + b.x) / 2, (a.y + b.y) / 2) }; return; }
  }
  if (e.button === 2 || DZ.drag) return;
  dzO.setPointerCapture(e.pointerId);
  const p = toWorld(e.clientX, e.clientY), d = DZ.drag = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, p, moved: false };
  if (dzPanning(e) || !DZ.ready) { d.kind = 'pan'; d.v = { ...S.view }; dzEl.classList.add('panning'); return; }
  if (DZ.tool !== 'select' && dzCan()) {
    if (DZ.tool === 'text') { DZ.drag = null; const hit = dzLeafAt(p); if (dzNode(hit)?.t === 'text') { dzSelect([hit]); dzEditText(hit); } else dzNewText(p); return; }
    d.kind = 'new'; dzNewStart(d, p); return;
  }
  const h = dzHandleAt(e.clientX, e.clientY);
  if (h) {
    dzBegin(); const ids = [...DZ.sel]; Object.assign(d, h, { kind: h.rot ? 'rot' : h.line ? 'line' : 'size', box: dzSelBox(), start: dzStart(ids), ids });
    d.to = dzSnapTo(new Set(dzAll(ids)), dzNode(ids[0]).p || ''); return;
  }
  const title = dzTitleAt(e.clientX, e.clientY), leaf = title || dzLeafAt(p), hit = title || dzPick(leaf, e.metaKey || e.ctrlKey);
  const bare = hit && !title && dzIsFrameTop(dzNode(hit)) && dzKids(hit).length && !DZ.sel.has(hit); // the ground of a frame: draw a box around things in it
  if (hit && !bare) {
    if (e.shiftKey) { dzSelect([hit], true); if (!DZ.sel.has(hit)) { DZ.drag = null; return; } }
    else if (!DZ.sel.has(hit)) dzSelect([hit]); else d.maybe = hit; // on several: only this one, if it is not a drag
    if (!dzCan()) return;
    d.kind = 'move'; d.copy = e.altKey; return;
  }
  d.kind = 'box'; d.add = e.shiftKey; d.had = new Set(DZ.sel); d.frame = bare ? hit : '';
  if (!e.shiftKey && !bare) dzSelect([]);
});

dzO.addEventListener('pointermove', e => {
  dzTellPointer(e);
  if (dzTouch.has(e.pointerId)) dzTouch.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (dzPinch && dzTouch.size === 2) {
    const [a, b] = [...dzTouch.values()], z = Math.min(20, Math.max(.03, dzPinch.z * Math.hypot(a.x - b.x, a.y - b.y) / Math.max(1, dzPinch.d)));
    S.view = { z, x: (a.x + b.x) / 2 - dzPinch.w.x * z, y: (a.y + b.y) / 2 - dzPinch.w.y * z }; applyView(); return;
  }
  DZ.at = { x: e.clientX, y: e.clientY };
  const d = DZ.drag;
  if (!d) {
    const h = DZ.tool === 'select' && dzHandleAt(e.clientX, e.clientY), p = toWorld(e.clientX, e.clientY);
    dzO.style.cursor = dzPanning(e) ? '' : DZ.tool !== 'select' ? (DZ.tool === 'text' ? 'text' : 'crosshair') : dzCursor(h);
    let over = ''; if (DZ.tool === 'select' && !h && !S.space) { over = dzTitleAt(e.clientX, e.clientY); if (!over) { over = dzPick(dzLeafAt(p), e.metaKey || e.ctrlKey); if (over && dzIsFrameTop(dzNode(over)) && dzKids(over).length) over = ''; } }
    if (over !== DZ.hover) { DZ.hover = over; dzPaint(1); }
    return;
  }
  if (e.pointerId !== d.pid) return;
  if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < (e.pointerType === 'touch' ? 8 : 3)) return;
  const first = !d.moved; d.moved = true;
  const p = toWorld(e.clientX, e.clientY), dx = p.x - d.p.x, dy = p.y - d.p.y;
  if (d.kind === 'pan') { S.view = { ...S.view, x: d.v.x + e.clientX - d.sx, y: d.v.y + e.clientY - d.sy }; applyView(); return; }
  if (d.kind === 'new') { dzNewDrag(d, p, e); return; }
  if (d.kind === 'box') {
    const m = DZ.marquee = { x: Math.min(p.x, d.p.x), y: Math.min(p.y, d.p.y), w: Math.abs(dx), h: Math.abs(dy) };
    const inIt = id => { const b = dzBounds([id]); return b && b.x < m.x + m.w && b.x + b.w > m.x && b.y < m.y + m.h && b.y + b.h > m.y; };
    const whole = id => { const b = dzRect(id); return b.x >= m.x && b.y >= m.y && b.x + b.w <= m.x + m.w && b.y + b.h <= m.y + m.h; };
    const got = []; // things in a frame, or the frame itself once all of it is in the box
    for (const id of d.frame ? dzKids(d.frame) : dzKids('')) { const n = dzNode(id); if (n.hid || n.lock) continue; if (n.t === 'frame' && !d.frame) { if (whole(id)) got.push(id); else if (inIt(id)) got.push(...dzKids(id).filter(k => !dzNode(k).lock && !dzNode(k).hid && inIt(k))); } else if (inIt(id)) got.push(id); }
    DZ.sel = new Set(d.add ? [...d.had, ...got] : got); dzPaint(1); dzPanels(); return;
  }
  if (d.kind === 'move') {
    if (first) {
      if ([...DZ.sel].some(dzShut)) { DZ.drag = null; toast('Bu parça kilitli'); return; }
      dzBegin(); if (d.copy) DZ.sel = new Set(dzClone([...DZ.sel]));
      const ids = dzOrder(DZ.sel); d.ids = ids; d.start = dzStart(ids); d.box = dzBounds(ids); d.all = new Set(dzAll(ids));
      d.free = ids.filter(id => dzNode(dzNode(id).p)?.t !== 'group' && !dzIsFrameTop(dzNode(id))); // these may go into another frame
      d.home = dzNode(ids[0]).p || ''; d.to = dzSnapTo(d.all, d.home); DZ.hover = '';
    }
    let mx = dx, my = dy; if (e.shiftKey) Math.abs(dx) > Math.abs(dy) ? my = 0 : mx = 0;
    if (d.free.length) {
      const f = dzFrameAt(p, d.all);
      if (f !== d.home) { const go = d.free.filter(id => (dzNode(id).p || '') !== f); if (go.length) dzInto(go, f); d.home = f; d.to = dzSnapTo(d.all, f); DZ.dropIn = f; clearTimeout(d.t); d.t = setTimeout(() => { DZ.dropIn = ''; dzPaint(1); }, 900); }
    }
    const b = { ...d.box, x: d.box.x + mx, y: d.box.y + my }, sn = dzSnap(b, e.metaKey || e.ctrlKey ? null : d.to);
    mx += sn.dx; my += sn.dy;
    if (!sn.hitX) mx = Math.round(b.x) - d.box.x; if (!sn.hitY) my = Math.round(b.y) - d.box.y;
    dzDo(d.start.map(([id, r]) => { const o = dzOff(id); return { id, s: { x: dzR(r.x + mx - o.x), y: dzR(r.y + my - o.y) } }; }));
    dzPaint(1); return;
  }
  if (d.kind === 'rot') {
    const c = { x: d.box.x + d.box.w / 2, y: d.box.y + d.box.h / 2 }, a0 = Math.atan2(d.p.y - c.y, d.p.x - c.x), a = Math.atan2(p.y - c.y, p.x - c.x);
    let turn = (a - a0) * 180 / Math.PI, to = (d.box.r || 0) + turn;
    const step = e.shiftKey ? 15 : 1; to = Math.round(to / step) * step; if (!e.shiftKey && Math.abs(to - Math.round(to / 45) * 45) < 3) to = Math.round(to / 45) * 45; turn = to - (d.box.r || 0);
    dzDo(d.start.filter(([, r]) => r.n.t !== 'frame').map(([id, r]) => { const q = dzRot(r.x + r.w / 2 - c.x, r.y + r.h / 2 - c.y, turn); return { id, s: { x: dzR(c.x + q.x - r.w / 2 - r.ox), y: dzR(c.y + q.y - r.h / 2 - r.oy), r: dzTurn(r.r + turn) } }; }));
    dzPaint(1); return;
  }
  if (d.kind === 'line') {
    const [id, r] = d.start[0], fixed = dzCorner(r, d.line === 'e' ? 0 : 1, .5); dzLineTo(id, d.line === 'e' ? fixed : dzAngled(fixed, p, e.shiftKey), d.line === 'e' ? dzAngled(fixed, p, e.shiftKey) : fixed, r); return;
  }
  if (d.kind === 'size') {
    const one = d.start.length === 1 && d.start[0], b = d.box, corner = d.h.length === 2, n = one && one[1].n;
    const keep = corner && (!one || n.t === 'text' || n.t === 'image' || n.t === 'icon' || n.t === 'path') ? !e.shiftKey || n?.t === 'text' : e.shiftKey;
    let q = p;
    if (!b.r) { const near = { x: d.fx === .5 ? b.x : p.x, y: d.fy === .5 ? b.y : p.y, w: 0, h: 0 }, sn = dzSnap(near, e.metaKey || e.ctrlKey || keep ? null : d.to, d.fx === .5 ? [] : [0], d.fy === .5 ? [] : [0]); q = { x: sn.hitX ? p.x + sn.dx : Math.round(p.x), y: sn.hitY ? p.y + sn.dy : Math.round(p.y) }; }
    const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, l = dzRot(q.x - c.x, q.y - c.y, -(b.r || 0)); // within the box, from its middle
    let x0 = -b.w / 2, x1 = b.w / 2, y0 = -b.h / 2, y1 = b.h / 2;
    if (d.fx === 0) x0 = Math.min(l.x, x1 - 1); if (d.fx === 1) x1 = Math.max(l.x, x0 + 1); if (d.fy === 0) y0 = Math.min(l.y, y1 - 1); if (d.fy === 1) y1 = Math.max(l.y, y0 + 1);
    if (e.altKey) { if (d.fx !== .5) { const k = d.fx ? x1 : -x0; x0 = -k; x1 = k; } if (d.fy !== .5) { const k = d.fy ? y1 : -y0; y0 = -k; y1 = k; } }
    if (keep && b.w && b.h) {
      const k = corner ? Math.max((x1 - x0) / b.w, (y1 - y0) / b.h) : d.fx === .5 ? (y1 - y0) / b.h : (x1 - x0) / b.w, w = b.w * k, h = b.h * k;
      if (e.altKey) { x0 = -w / 2; x1 = w / 2; y0 = -h / 2; y1 = h / 2; }
      else { if (d.fx === 0) x0 = x1 - w; else if (d.fx === 1) x1 = x0 + w; else { x0 = -w / 2; x1 = w / 2; } if (d.fy === 0) y0 = y1 - h; else if (d.fy === 1) y1 = y0 + h; else { y0 = -h / 2; y1 = h / 2; } }
    }
    const m = dzRot((x0 + x1) / 2, (y0 + y1) / 2, b.r || 0), w = x1 - x0, h = y1 - y0, to = { x: c.x + m.x - w / 2, y: c.y + m.y - h / 2, w, h };
    if (!one) { dzResize(d.start, b, to, corner && keep); dzFlowStep(true); return; }
    const [id, r] = one, s = { w: dzR(w), h: dzR(h) };
    if (n.t === 'text') {
      if (corner) { s.fs = dzR(Math.max(1, (n.fs || 16) * w / b.w)); Object.assign(s, dzTextFit({ ...n, ...s, al: '' })); }
      else if (d.fx !== .5) { s.aw = null; Object.assign(s, { h: dzTextFit({ ...n, ...s, aw: null }).h }); }
      else { const least = dzTextFit({ ...n, al: '' }).h; s.h = Math.max(least, s.h); s.w = n.w; }
      // the side across from the handle stays where it is
      const ax = 1 - d.fx, ay = 1 - d.fy, a = dzCorner(r, ax, ay), v = dzRot((ax - .5) * s.w, (ay - .5) * s.h, b.r || 0);
      to.x = a.x - v.x - s.w / 2; to.y = a.y - v.y - s.h / 2;
    }
    s.x = dzR(to.x - r.ox); s.y = dzR(to.y - r.oy); dzSet(id, s); dzFlowStep(true);
  }
});
function dzUp(e) {
  dzTouch.delete(e.pointerId); if (dzPinch) { if (dzTouch.size < 2) dzPinch = null; return; }
  const d = DZ.drag; if (!d || d.pid !== e.pointerId) return;
  DZ.drag = null; DZ.guides = []; DZ.dropIn = ''; dzEl.classList.remove('panning');
  if (d.kind === 'new') dzNewEnd(d);
  if (d.kind === 'box') { DZ.marquee = null; if (!d.moved && d.frame) dzSelect([d.frame], d.add); }
  if (d.kind === 'move' && !d.moved && d.maybe && DZ.sel.size > 1) dzSelect([d.maybe]);
  if (DZ.tx) dzEnd();
  dzPaint(1); dzPanels();
}
dzO.addEventListener('pointerup', dzUp);
dzO.addEventListener('pointercancel', dzUp);
dzO.addEventListener('pointerleave', () => { if (DZ.hover) { DZ.hover = ''; dzPaint(1); } });
function dzCancel() { // a drag given up: everything as it was
  const d = DZ.drag; DZ.drag = null; DZ.guides = []; DZ.marquee = null; DZ.dropIn = ''; dzEl.classList.remove('panning');
  if (DZ.tx) { const had = DZ.undo.length; dzEnd(); if (DZ.undo.length > had) { dzDo(DZ.undo.pop().back, true); DZ.redo = []; } }
  dzPaint(1); return !!d;
}
dzEl.addEventListener('wheel', e => {
  e.preventDefault(); followOff();
  if (e.ctrlKey || e.metaKey) dzZoom(e.clientX, e.clientY, S.view.z * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .01));
  else { S.view.x -= e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX; S.view.y -= e.shiftKey && !e.deltaX ? 0 : e.deltaY; applyView(); }
}, { passive: false });
function dzZoom(x, y, z) { z = Math.min(20, Math.max(.03, z)); const w = toWorld(x, y); S.view = { x: x - w.x * z, y: y - w.y * z, z }; applyView(); }

/* ---------- drawing something new ---------- */

function dzTool(t) { if (t !== 'select' && t !== 'hand' && !dzCan()) return; if (DZ.edit) dzEndText(); DZ.tool = t; dzO.style.cursor = ''; dzTools(); dzPanels(true); if (t !== 'select') { DZ.hover = ''; dzPaint(1); } }
const DZ_NEW = { frame: { f: '#ffffff' }, rect: { f: '#d9d9de' }, ellipse: { f: '#d9d9de' }, line: { s: '#1e1e1e', sw: 2 }, arrow: { s: '#1e1e1e', sw: 2, a: 1 }, image: { f: '#e4e4e7' } };
const dzAngled = (a, b, on) => { if (!on) return b; const l = Math.hypot(b.x - a.x, b.y - a.y), k = Math.PI / 12, t = Math.round(Math.atan2(b.y - a.y, b.x - a.x) / k) * k; return { x: a.x + Math.cos(t) * l, y: a.y + Math.sin(t) * l }; };
function dzLineTo(id, a, b) {
  const o = dzOff(id), n = dzNode(id), w = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), r = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  dzSet(id, { x: dzR((a.x + b.x) / 2 - w / 2 - o.x), y: dzR((a.y + b.y) / 2 - n.h / 2 - o.y), w: dzR(w), r: dzTurn(r) });
}
function dzNewStart(d, p) {
  d.frame = DZ.tool === 'frame' ? '' : dzFrameAt(p); d.to = dzSnapTo(new Set(), d.frame);
  if (DZ.tool !== 'line' && DZ.tool !== 'arrow') { const s = dzSnap({ x: p.x, y: p.y, w: 0, h: 0 }, d.to, [0], [0]); d.p = { x: s.hitX ? p.x + s.dx : Math.round(p.x), y: s.hitY ? p.y + s.dy : Math.round(p.y) }; }
}
function dzMake(d) {
  dzBegin(); const o = d.frame ? { x: dzOff(d.frame).x + dzNode(d.frame).x, y: dzOff(d.frame).y + dzNode(d.frame).y } : { x: 0, y: 0 };
  d.id = dzId(); d.t = DZ.tool === 'arrow' ? 'line' : DZ.tool;
  dzDo([{ id: d.id, s: { t: d.t, ...(d.frame ? { p: d.frame } : {}), z: dzNextZ(d.frame), x: dzR(d.p.x - o.x), y: dzR(d.p.y - o.y), w: 1, h: d.t === 'line' ? 0 : 1, ...DZ_NEW[DZ.tool] } }]);
  dzSelect([d.id]);
}
function dzNewDrag(d, p, e) {
  if (!d.id) dzMake(d); if (!dzNode(d.id)) return;
  if (d.t === 'line') { dzLineTo(d.id, d.p, dzAngled(d.p, p, e.shiftKey)); return; }
  const sn = dzSnap({ x: p.x, y: p.y, w: 0, h: 0 }, e.shiftKey ? null : d.to, [0], [0]); let x = sn.hitX ? p.x + sn.dx : Math.round(p.x), y = sn.hitY ? p.y + sn.dy : Math.round(p.y);
  if (e.shiftKey) { const s = Math.max(Math.abs(x - d.p.x), Math.abs(y - d.p.y)); x = d.p.x + (x < d.p.x ? -s : s); y = d.p.y + (y < d.p.y ? -s : s); }
  const o = dzOff(d.id); dzSet(d.id, { x: dzR(Math.min(x, d.p.x) - o.x), y: dzR(Math.min(y, d.p.y) - o.y), w: dzR(Math.max(1, Math.abs(x - d.p.x))), h: dzR(Math.max(1, Math.abs(y - d.p.y))) });
}
function dzNewEnd(d) {
  if (!d.id) { // only a click: a usual size
    dzMake(d); const [w, h] = { frame: [390, 844], line: [120, 0], image: [240, 180] }[d.t] || [120, 120];
    dzSet(d.id, { w, h });
  }
  if (d.t === 'frame') { const b = dzRect(d.id), inside = dzKids('').filter(id => { if (id === d.id || dzNode(id).t === 'frame') return false; const k = dzBounds([id]); return k && k.x >= b.x && k.y >= b.y && k.x + k.w <= b.x + b.w && k.y + k.h <= b.y + b.h; }); if (inside.length) dzInto(inside, d.id); }
  dzEnd(); dzTool('select'); dzSelect([d.id]);
}

/* ---------- writing ---------- */

function dzNewText(p) {
  const f = dzFrameAt(p), id = dzId(); dzBegin();
  const o = f ? { x: dzOff(f).x + dzNode(f).x, y: dzOff(f).y + dzNode(f).y } : { x: 0, y: 0 }, fs = f ? 20 : 24;
  dzDo([{ id, s: { t: 'text', ...(f ? { p: f } : {}), z: dzNextZ(f), x: dzR(Math.round(p.x) - o.x), y: dzR(Math.round(p.y - fs * .65) - o.y), w: 4, h: Math.round(fs * 1.3), fs, f: '#1e1e1e', tx: '', aw: true } }]);
  dzTool('select'); dzSelect([id]); dzEditText(id, true);
}
function dzEditText(id, fresh) {
  const n = dzNode(id); if (!n || !dzCan() || dzShut(id)) return;
  if (!fresh) dzBegin();
  const ta = document.createElement('textarea'); ta.className = 'dzText'; ta.value = n.tx || ''; ta.spellcheck = false; ta.maxLength = 9000; ta.setAttribute('aria-label', tr('Metin'));
  dzEl.append(ta); DZ.edit = { id, ta };
  ta.addEventListener('input', () => { const n = dzNode(id); if (n) dzSet(id, { tx: ta.value, ...dzTextFit({ ...n, tx: ta.value }) }); dzPlaceEdit(); });
  ta.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); dzEndText(); } });
  ta.addEventListener('blur', () => setTimeout(() => { if (DZ.edit?.ta === ta && document.activeElement !== ta && !document.activeElement?.closest?.('#dzProps')) dzEndText(); }));
  dzPlaceEdit(); ta.focus(); ta.select(); dzPaint();
}
function dzPlaceEdit() {
  const n = DZ.edit && dzNode(DZ.edit.id); if (!n) return;
  const r = dzRect(n.id), z = S.view.z, ta = DZ.edit.ta, t = dzLines(n), top = n.va === 'bottom' ? n.h - t.lines.length * dzLH(n) : n.va === 'middle' ? (n.h - t.lines.length * dzLH(n)) / 2 : 0;
  const spare = n.aw ? (n.fs || 16) : 0, dx = n.al === 'center' ? -spare / 2 : n.al === 'right' ? -spare : 0;
  const m = dzScreen({ x: r.x + n.w / 2, y: r.y + n.h / 2 });
  Object.assign(ta.style, { width: n.w + spare + 'px', height: Math.max(dzLH(n), t.lines.length * dzLH(n)) + 4 + 'px', font: dzFont(n), lineHeight: dzLH(n) + 'px', letterSpacing: (n.ls || 0) + 'px', textAlign: n.al || 'left', color: n.f || '#1e1e1e', whiteSpace: n.aw ? 'pre' : 'pre-wrap',
    transform: `translate(${m.x}px, ${m.y}px) rotate(${n.r || 0}deg) scale(${z}) translate(${dx - n.w / 2}px, ${top - n.h / 2}px)` });
}
function dzEndText(gone) {
  const ed = DZ.edit; if (!ed) return; DZ.edit = null; ed.ta.remove();
  const n = dzNode(ed.id);
  if (n && !gone && !(n.tx || '').trim()) dzDo([{ id: ed.id, d: true }]);
  if (DZ.tx && !gone) dzEnd();
  dzPaint(); dzPanels();
}
dzEl.addEventListener('dblclick', e => {
  if (e.target !== dzO || DZ.tool !== 'select' || !DZ.ready) return;
  const title = dzTitleAt(e.clientX, e.clientY); if (title) { dzRename(title); return; }
  const leaf = dzLeafAt(toWorld(e.clientX, e.clientY)); if (!leaf) return;
  if (dzNode(leaf).t === 'text') { dzSelect([leaf]); dzEditText(leaf); return; }
  const path = dzPath(leaf), i = path.findIndex(id => DZ.sel.has(id)); // one step into the group
  if (i >= 0 && path[i + 1]) dzSelect([path[i + 1]]);
});
function dzRename(id) { const n = dzNode(id); if (n && dzCan()) askText('Yeniden adlandır', dzName(n), v => dzSet(id, { n: v })); }

/* ---------- things to do with what is chosen ---------- */

// Copies of these, beside them in the tree (or from a list copied elsewhere).
function dzClone(ids, dx = 0, dy = 0) {
  const list = dzAll(ids).map(dzNode), map = new Map(list.map(n => [n.id, dzId()])), top = new Set(ids), zs = new Map(), ops = [];
  for (const n of list) { const { id, ...s } = n; const p = map.get(n.p) || n.p; if (top.has(id)) { const z = zs.get(p) ?? dzNextZ(p); s.z = z; zs.set(p, z + 1); } if (p) s.p = p; ops.push({ id: map.get(id), s: { ...s } }); }
  dzDo(ops);
  const out = ids.map(id => map.get(id)); if (dx || dy) dzNudge(dx, dy, out);
  return out;
}
const dzNudge = (dx, dy, ids = [...DZ.sel]) => dzDo(dzMovers(ids).filter(id => !dzShut(id)).map(id => { const n = dzNode(id); return { id, s: { x: dzR(n.x + dx), y: dzR(n.y + dy) } }; }));
function dzDelete() {
  if (!can('delete')) { toast('Bunun için iznin yok'); return; }
  const ids = [...DZ.sel].filter(id => !dzShut(id)); if (!ids.length) return;
  dzBegin(); const homes = new Set(ids.map(id => dzNode(id)?.p).filter(Boolean)); dzDo(ids.map(id => ({ id, d: true })));
  dzSweep(homes); dzEnd(); dzSelect([]);
}
function dzSweep(homes) { for (let id of homes) while (dzNode(id)?.t === 'group' && !dzKids(id).length) { const p = dzNode(id).p; dzDo([{ id, d: true }]); id = p; } } // a group with nothing in it
function dzDup() { if (!DZ.sel.size) return; dzBegin(); const ids = dzOrder(DZ.sel), b = dzBounds(ids), frame = ids.every(id => dzIsFrameTop(dzNode(id))); const out = dzClone(ids, frame ? Math.round(b.w + 80) : 10, frame ? 0 : 10); dzEnd(); dzSelect(out); }
function dzGroup() {
  const ids = dzOrder(DZ.sel); if (ids.length < 2) return;
  if (ids.some(id => dzIsFrameTop(dzNode(id)))) { toast('Çerçeveler gruplanmaz; içindeki parçaları seç'); return; }
  const p = dzNode(ids[ids.length - 1]).p || '', id = dzId(); dzBegin();
  const homes = new Set(ids.map(i => dzNode(i).p).filter(Boolean));
  dzDo([{ id, s: { t: 'group', ...(p ? { p } : {}), z: dzNode(ids[ids.length - 1]).z + .001 } }]); dzInto(ids, id, 1); dzSweep(homes); dzEnd(); dzSelect([id]);
}
function dzUngroup() {
  const gs = [...DZ.sel].filter(id => dzNode(id).t === 'group'); if (!gs.length) return;
  dzBegin(); const out = [...DZ.sel].filter(id => !gs.includes(id));
  for (const g of gs) {
    const { p, z } = dzNode(g), kids = [...dzKids(g)], sib = dzKids(p || ''), up = dzNode(sib[sib.indexOf(g) + 1]), step = ((up ? up.z : z + 1) - z) / (kids.length + 1);
    dzDo(kids.map((id, i) => ({ id, s: { p: p || null, z: z + step * i, ...(dzNode(g).o != null ? { o: dzR((dzNode(id).o ?? 1) * dzNode(g).o) } : {}) } }))); dzDo([{ id: g, d: true }]); out.push(...kids);
  }
  dzEnd(); dzSelect(out);
}
function dzStack(how) { // front, back, up, down
  dzBegin();
  const byHome = new Map(); for (const id of dzOrder(DZ.sel)) { const p = dzNode(id).p || ''; byHome.set(p, [...(byHome.get(p) || []), id]); }
  for (const [p, ids] of byHome) {
    let list = dzKids(p).filter(id => !ids.includes(id)); const all = dzKids(p), at = how === 'up' ? all.indexOf(ids[ids.length - 1]) + 1 : all.indexOf(ids[0]) - 1;
    const i = how === 'front' ? list.length : how === 'back' ? 0 : how === 'up' ? Math.min(list.length, list.indexOf(all[at]) + 1 || list.length) : Math.max(0, list.indexOf(all[Math.max(0, at)]));
    dzBetween(ids, list, i);
  }
  dzEnd();
}
function dzBetween(ids, list, i) { // gives ids an order between list[i-1] and list[i]
  dzEndOrder();
  const a = list[i - 1] ? dzNode(list[i - 1]).z : null, b = list[i] ? dzNode(list[i]).z : null;
  if (a != null && b != null && (b - a) / (ids.length + 1) < 1e-5) { const all = [...list.slice(0, i), ...ids, ...list.slice(i)]; dzDo(all.map((id, k) => ({ id, s: { z: k + 1 } }))); return; }
  const from = a ?? (b ?? 1) - ids.length - 1, step = a != null && b != null ? (b - a) / (ids.length + 1) : 1;
  dzDo(ids.map((id, k) => ({ id, s: { z: from + step * (k + 1) } })));
}
function dzAlign(how) {
  const ids = dzTop([...DZ.sel]).filter(id => !dzShut(id)); if (!ids.length) return;
  const f = ids.length === 1 && dzFrameOf(ids[0]), box = f ? dzRect(f.id) : dzBounds(ids); if (ids.length === 1 && !f) return;
  const move = (id, dx, dy) => dzMovers([id]).map(m => ({ id: m, s: { x: dzR(dzNode(m).x + dx), y: dzR(dzNode(m).y + dy) } }));
  if (how === 'dx' || how === 'dy') { // the same room between them
    const k = how === 'dx' ? 'x' : 'y', s = how === 'dx' ? 'w' : 'h', bs = ids.map(id => [id, dzBounds([id])]).sort((a, b) => a[1][k] - b[1][k]); if (bs.length < 3) return;
    const gap = (box[s] - bs.reduce((t, [, b]) => t + b[s], 0)) / (bs.length - 1); let at = box[k];
    dzDo(bs.flatMap(([id, b]) => { const d = at - b[k]; at += b[s] + gap; return move(id, k === 'x' ? d : 0, k === 'y' ? d : 0); })); return;
  }
  dzDo(ids.flatMap(id => { const b = dzBounds([id]); return move(id, { l: box.x - b.x, c: box.x + box.w / 2 - b.x - b.w / 2, r: box.x + box.w - b.x - b.w }[how] || 0, { t: box.y - b.y, m: box.y + box.h / 2 - b.y - b.h / 2, b: box.y + box.h - b.y - b.h }[how] || 0); }));
}

/* ---------- copy and paste, pictures ---------- */

const DZ_MIME = 'text/x-purjam-design';
function dzCopy(e, cut) {
  if (!DZ.sel.size) return;
  const ids = dzOrder(DZ.sel), nodes = dzAll(ids).map(id => { const n = { ...dzNode(id) }; if (ids.includes(id)) delete n.p; return n; });
  for (const id of dzMovers(ids)) { const n = nodes.find(k => k.id === id), o = dzOff(id); n.x += o.x; n.y += o.y; } // places on the page
  e.clipboardData.setData(DZ_MIME, JSON.stringify({ page: DZ.page, nodes }));
  e.clipboardData.setData('text/plain', nodes.filter(n => n.t === 'text').map(n => n.tx).join('\n') || ids.map(id => dzName(dzNode(id))).join('\n'));
  e.preventDefault(); if (cut && dzCan()) dzDelete();
}
// Puts nodes with places of their own on the page: at (x, y), or where they were, moved a little.
function dzAdd(nodes, at, frame) {
  const map = new Map(nodes.map(n => [n.id, dzId()])), tops = nodes.filter(n => !map.has(n.p)); let z = dzNextZ(frame || '');
  const o = frame ? { x: dzOff(frame).x + dzNode(frame).x, y: dzOff(frame).y + dzNode(frame).y } : { x: 0, y: 0 }, under = new Set(); // those counting from the page
  const byId = new Map(nodes.map(n => [n.id, n])), loose = n => { for (let p = byId.get(n.p); p; p = byId.get(p.p)) if (p.t === 'frame') return false; return true; };
  const ops = nodes.map(({ id, p, ...s }) => {
    const n = byId.get(id), up = map.get(p) || frame; if (loose(n)) { s.x = dzR((s.x || 0) + (at?.x || 0) - o.x); s.y = dzR((s.y || 0) + (at?.y || 0) - o.y); }
    if (!map.has(p)) s.z = z++;
    return { id: map.get(id), s: { ...s, ...(up ? { p: up } : {}) } };
  });
  dzDo(ops); return tops.map(n => map.get(n.id));
}
const dzMiddle = () => { const m = dzRoom(); return toWorld(m.x + m.w / 2, m.y + m.h / 2); };
function dzPaste(e) {
  const d = e.clipboardData, raw = d.getData(DZ_MIME); if (!dzCan()) return;
  if (raw) {
    let q; try { q = JSON.parse(raw); } catch { return; }
    const list = q.nodes, ids = new Set(list.map(n => n.id)), b = dzUnion(list.filter(n => n.t !== 'group' && !dzUnderFrame(list, n)).map(n => dzAround({ ...n, r: n.r || 0 }))); if (!b) return;
    const m = dzMiddle(), z = S.view.z, seen = q.page === DZ.page && b.x < (innerWidth - S.view.x) / z && b.x + b.w > -S.view.x / z && b.y < (innerHeight - S.view.y) / z && b.y + b.h > -S.view.y / z;
    dzPaste.n = dzPaste.raw === raw ? dzPaste.n + 1 : 1; dzPaste.raw = raw;
    const at = seen ? { x: 16 * dzPaste.n, y: 16 * dzPaste.n } : { x: Math.round(m.x - b.x - b.w / 2), y: Math.round(m.y - b.y - b.h / 2) };
    const frames = list.some(n => n.t === 'frame' && !ids.has(n.p)), f = frames ? '' : dzFrameAt({ x: b.x + b.w / 2 + at.x, y: b.y + b.h / 2 + at.y });
    dzBegin(); const got = dzAdd(list, at, f); dzEnd(); dzSelect(got); return;
  }
  const files = [...d.files].filter(f => f.type.startsWith('image/')); if (files.length) { dzUpload(files); return; }
  const text = d.getData('text/plain').trim(); if (!text) return;
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)?(<!DOCTYPE[^>]*>\s*)?<svg[\s>]/i.test(text)) { dzOpenSvg(text, 'SVG'); return; }
  const m = dzMiddle(), f = dzFrameAt(m), n = { id: 'a', t: 'text', tx: text.slice(0, 9000), fs: 20, f: '#1e1e1e', w: 420, h: 0, x: 0, y: 0 };
  if (!text.includes('\n') && text.length < 40) n.aw = true;
  Object.assign(n, dzTextFit(n)); dzBegin(); const got = dzAdd([n], { x: Math.round(m.x - n.w / 2), y: Math.round(m.y - n.h / 2) }, f); dzEnd(); dzSelect(got);
}
const dzUnderFrame = (list, n) => { const by = new Map(list.map(k => [k.id, k])); for (let p = by.get(n.p); p; p = by.get(p.p)) if (p.t === 'frame') return true; return false; };

// into: a picture that gets this file; otherwise new ones, at a place or in the middle.
async function dzUpload(files, at, into) {
  let p = at || dzMiddle(); const page = DZ.page;
  for (const f of files) {
    if (/\.svg$/i.test(f.name) || f.type === 'image/svg+xml') { if (f.size > 20 << 20) toast('Bu dosya çok büyük'); else if (!into) await dzOpenSvg(await f.text(), f.name.replace(/\.svg$/i, ''), at); continue; }
    if (/\.fig$/i.test(f.name)) { if (!into) await dzOpenFig(f); return; }
    if (!f.type.startsWith('image/')) { toast('Yalnızca PNG, JPEG, GIF, WebP, SVG ya da .fig'); continue; }
    const j = { url: await dzSendPic(f, true) }; if (!j.url) continue;
    if (DZ.page !== page) return;
    if (into && dzNode(into)) { dzSet(into, { src: j.url }); return; }
    const im = dzImg(j.url); try { await im.decode(); } catch {}
    const fr = dzFrameAt(p), most = fr ? Math.min(dzNode(fr).w, dzNode(fr).h * 2) : 640, k = Math.min(1, most / (im.naturalWidth || 400)), w = Math.round((im.naturalWidth || 400) * k), h = Math.round((im.naturalHeight || 300) * k);
    const got = dzAdd([{ id: 'a', t: 'image', src: j.url, n: f.name.replace(/\.[^.]+$/, '').slice(0, 60), x: 0, y: 0, w, h }], { x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2) }, fr); dzSelect(got); p = { x: p.x + 24, y: p.y + 24 };
  }
}
// A picture to the server: its address, or nothing.
async function dzSendPic(f, say) {
  if (!can('files')) { if (say) toast('Bunun için iznin yok'); return ''; }
  const fd = new FormData(); fd.append('file', f);
  try { const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/upload?token=${encodeURIComponent(token(S.canvas))}`, { method: 'POST', body: fd }), j = await r.json(); if (r.ok) return j.url; if (say) toast(j.error || 'Yüklenemedi'); } catch { if (say) toast('Yüklenemedi'); }
  return '';
}
const dzFile = document.createElement('input'); dzFile.type = 'file'; const DZ_ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml,.svg'; dzFile.multiple = true;
function dzPickFile(into, only) { dzFile.accept = only || (into ? DZ_ACCEPT : DZ_ACCEPT + ',.fig'); dzFile.onchange = () => { dzUpload([...dzFile.files], null, into); dzFile.value = ''; }; dzFile.multiple = !into; dzFile.click(); }

/* ---------- keys, and what the rest of the app would do with them ---------- */

const DZ_KEYS = { v: 'select', h: 'hand', f: 'frame', r: 'rect', o: 'ellipse', l: 'line', t: 'text' };
dzEarly = e => {
  if ($('#dzView')) return; // a site is being looked at, it has the keys
  if (!DZ.on) return;
  const own = e.target.closest?.('input, textarea, select, [contenteditable]'), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
  if (PR.on) { if (e.type !== 'keydown') stop(); return; } // presenting: the keys go through the slides (present.js), nothing is changed
  const other = !$('#modal').hidden || document.body.classList.contains('chatFull') || !!e.target.closest?.('#modal, .chatBox, #drawer, #plusPop');
  if (e.type === 'drop') {
    if (!e.target.closest?.('#dz')) return; stop(); dragDepth = 0; $('#dropHint').hidden = true;
    if (dzCan() && e.dataTransfer.files.length) dzUpload([...e.dataTransfer.files], toWorld(e.clientX, e.clientY)); return;
  }
  if (e.type === 'contextmenu') { if (e.target.closest?.('#dz') && !own) { stop(); dzMenu(e.clientX, e.clientY); } return; }
  if (other || own) return;
  if (e.type === 'copy' || e.type === 'cut') { if (!String(getSelection())) { dzCopy(e, e.type === 'cut'); e.stopImmediatePropagation(); } return; }
  if (e.type === 'paste') { stop(); dzPaste(e); return; }
  if (e.type !== 'keydown' || e.isComposing) return;
  const mod = (e.metaKey || e.ctrlKey) && !e.getModifierState?.('AltGraph'), k = (e.key || '').toLowerCase(), n = e.shiftKey ? 10 : 1, has = DZ.sel.size > 0;
  if (k === ' ' || ['shift', 'alt', 'control', 'meta', 'tab'].includes(k)) return;
  if (mod) {
    const act = { z: () => dzUndo(e.shiftKey), y: () => dzUndo(true), d: dzDup, g: () => e.shiftKey ? dzUngroup() : dzGroup(), a: () => { const f = has && dzNode([...DZ.sel][0])?.p || ''; dzSelect(dzKids(f).filter(id => !dzShut(id))); },
      ']': () => dzStack('up'), '[': () => dzStack('down'), e: () => dzExport([...DZ.sel]), '=': () => dzZoom(innerWidth / 2, innerHeight / 2, S.view.z * 1.25), '+': () => dzZoom(innerWidth / 2, innerHeight / 2, S.view.z * 1.25), '-': () => dzZoom(innerWidth / 2, innerHeight / 2, S.view.z / 1.25) }[k];
    if (act) { stop(); act(); } return;
  }
  if (k === 'escape') {
    if (dzPop.open) { stop(); dzPop(''); } else if (DZ.drag && dzCancel()) stop(); else if (DZ.tool !== 'select') { stop(); dzTool('select'); }
    else if (has && $('#appMenu').hidden && $('#tlMenu').hidden && $('#peoplePop').hidden && $('#timerPop').hidden) { stop(); const p = DZ.sel.size === 1 && dzNode([...DZ.sel][0]).p; dzSelect(p && !dzIsFrameTop(dzNode(p)) ? [p] : []); } // one step out of a group
    return;
  }
  if (e.target.closest?.('button, a, [role="button"], .dzRow') && (k === 'enter')) return;
  if (['?', '/'].includes(k) || (k === 'd' && e.shiftKey) || (k === 'c' && !e.altKey)) return; // the app's own
  if (k === 'pageup' || k === 'pagedown') return;
  if (e.altKey && e.shiftKey && e.code === 'KeyP') return; // presents
  stop(); // N would make a note no one sees
  if (e.altKey) { const a = { KeyA: 'l', KeyD: 'r', KeyW: 't', KeyS: 'b', KeyH: 'c', KeyV: 'm' }[e.code]; if (a) dzAlign(a); if (a || !['[', ']'].includes(k)) return; } // on a Turkish keyboard the brackets need Alt
  if (e.shiftKey && (e.code === 'Digit1' || e.code === 'Digit2')) { dzFit(true, e.code === 'Digit2' && has ? [...DZ.sel] : undefined); return; }
  if (e.shiftKey && k === 'l') { dzTool('arrow'); return; }
  if (e.shiftKey && k === 'a') { dzLayAuto(); return; }
  if (DZ_KEYS[k] && !e.repeat) { dzTool(DZ_KEYS[k]); return; }
  if (k === 'i') { if (dzCan()) dzPickFile(); return; }
  if (k === 'p') { dzPop('parts'); return; }
  if (k === '0') { dzZoom(innerWidth / 2, innerHeight / 2, 1); return; }
  if (k === '+' || k === '=') { dzZoom(innerWidth / 2, innerHeight / 2, S.view.z * 1.25); return; }
  if (k === '-') { dzZoom(innerWidth / 2, innerHeight / 2, S.view.z / 1.25); return; }
  if (!has) return;
  if (k === 'delete' || k === 'backspace') dzDelete();
  else if (k === ']') dzStack('front'); else if (k === '[') dzStack('back');
  else if (k === 'enter') { const id = [...DZ.sel][0], t = dzNode(id).t; if (t === 'text') dzEditText(id); else if (dzKids(id).length) dzSelect(dzKids(id)); }
  else if (k.startsWith('arrow') && DZ.sel.size === 1 && dzInAuto(dzNode([...DZ.sel][0]))) { // in such a frame it changes places
    const f = dzNode(dzNode([...DZ.sel][0]).p); if (f.lay === 'col' ? k === 'arrowup' || k === 'arrowdown' : k === 'arrowleft' || k === 'arrowright') dzStack(k === 'arrowup' || k === 'arrowleft' ? 'down' : 'up');
  }
  else if (k.startsWith('arrow')) { // a row of presses is one step to undo
    if (!DZ.tx) dzBegin(); dzNudge(k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0); dzNudgeTx();
  }
};
function dzNudgeTx() { clearTimeout(dzNudgeTx.t); dzNudgeTx.t = setTimeout(() => { dzNudgeTx.t = 0; if (DZ.tx && !DZ.drag && !DZ.edit) dzEnd(); }, 500); }
