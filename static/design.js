'use strict';
/* Design pages: a page of a canvas with frames, shapes, texts and pictures in
   place of cards, for wireframes, web pages and social posts. This file holds
   the design, keeps it in step with the server (design.go) and draws it.
   designtools.js is the mouse and the keys, designpanel.js the toolbar, the
   layers and the panel on the right.

   To stay light with thousands of parts it draws on one <canvas>, only what
   is in view, and sends only the fields that changed. What changes here shows
   at once; a field on its way to the server is not overwritten by an older
   change of someone else, so everyone ends up with the same design.

   A node: t type, p parent (a frame or a group), z order, x y (within its
   frame), w h, r turned; f fill, s stroke … the full list is dNode in
   design.go. A group has no place or size of its own: it is where its
   children are. Node objects are never changed, only replaced. */

const DZ = {
  on: false, page: '', me: '', ready: false, gone: false,
  nodes: new Map(), tree: null, v: 0,
  sel: new Set(), hover: '', tool: 'select', edit: null, guides: [], marquee: null, drag: null,
  out: [], outAt: new Map(), wait: [], seq: 0, mine: new Map(), sendT: 0, asked: -1e6, // on the way to the server
  tx: null, undo: [], redo: [], views: {}, open: new Set(), scale: 2, kind: 'png',
};
const DZ_NAMES = { frame: 'Çerçeve', group: 'Grup', rect: 'Dikdörtgen', ellipse: 'Elips', line: 'Çizgi', text: 'Metin', image: 'Görsel', icon: 'İkon', path: 'Çizim' };
const DZ_FONTS = { '': '"Inter", ui-sans-serif, -apple-system, "Segoe UI", Roboto, sans-serif', serif: 'Georgia, "Times New Roman", serif', mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace', round: 'ui-rounded, "SF Pro Rounded", "Nunito", "Arial Rounded MT Bold", sans-serif' };
const DZ_SHADOWS = [null, [0, 1, 4, .16], [0, 6, 18, .18], [0, 18, 44, .26]];

document.querySelector('#stage').insertAdjacentHTML('afterend', '<div id="dz" class="dz" hidden><canvas id="dzC"></canvas><canvas id="dzO"></canvas></div>');
const dzEl = $('#dz'), dzC = $('#dzC'), dzO = $('#dzO'), dzX = dzC.getContext('2d'), dzOX = dzO.getContext('2d');
const dzMeasure = document.createElement('canvas').getContext('2d');

const dzNode = id => DZ.nodes.get(id);
const dzCan = () => DZ.ready && can('cards');
const dzId = () => Array.from(crypto.getRandomValues(new Uint8Array(9)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const dzR = v => Math.round(v * 100) / 100;
const dzTurn = r => dzR(((r % 360) + 360) % 360) % 360 || null; // a full turn is no turn
const dzName = n => n.n || (n.t === 'text' && n.tx ? n.tx.trim().split('\n')[0].slice(0, 40) : '') || tr(n.t === 'line' && n.a ? 'Ok' : DZ_NAMES[n.t]);

/* ---------- the tree ---------- */

function dzTree() { // parent → its children, the lowest first
  if (DZ.tree) return DZ.tree;
  const t = new Map([['', []]]);
  for (const n of DZ.nodes.values()) {
    const p = n.p && DZ.nodes.has(n.p) ? n.p : '';
    t.has(p) ? t.get(p).push(n.id) : t.set(p, [n.id]);
  }
  for (const list of t.values()) list.sort((a, b) => dzNode(a).z - dzNode(b).z || (a < b ? -1 : 1));
  return DZ.tree = t;
}
const dzKids = id => dzTree().get(id) || [];
const dzBoxy = n => n.t === 'frame' || n.t === 'group';
function dzAll(ids) { // these and everything in them, parents first
  const out = [], list = [...ids].reverse();
  while (list.length) { const id = list.pop(); if (!dzNode(id)) continue; out.push(id); list.push(...[...dzKids(id)].reverse()); }
  return out;
}
const dzFrameOf = id => { let n = dzNode(dzNode(id)?.p); while (n && n.t === 'group') n = dzNode(n.p); return n || null; };
function dzOff(id) { // where the frame it lies in begins
  let x = 0, y = 0;
  for (let f = dzFrameOf(id); f; f = dzFrameOf(f.id)) { x += f.x; y += f.y; }
  return { x, y };
}
const dzPath = id => { const out = []; for (let n = dzNode(id); n; n = dzNode(n.p)) out.unshift(n.id); return out; };
// What has a place of its own when these move: a frame carries its children, a group does not.
function dzMovers(ids) {
  const out = [];
  const go = id => { const n = dzNode(id); if (!n) return; if (n.t === 'group') dzKids(id).forEach(go); else out.push(id); };
  [...ids].forEach(go);
  return out;
}
const dzTop = ids => ids.filter(id => !dzPath(id).slice(0, -1).some(p => ids.includes(p))); // without those inside another of them
const dzShut = id => dzPath(id).some(p => dzNode(p).lock || dzNode(p).hid);
const dzNextZ = p => { const k = dzKids(p); return k.length ? Math.floor(dzNode(k[k.length - 1]).z) + 1 : 1; };

/* ---------- places ---------- */

const dzRot = (x, y, deg) => { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; };
function dzRect(id) { const n = dzNode(id), o = dzOff(id); return { x: n.x + o.x, y: n.y + o.y, w: n.w, h: n.h, r: n.r || 0 }; }
function dzAround({ x, y, w, h, r }) { // the upright box around a turned one
  if (!r) return { x, y, w, h };
  const a = r * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)), W = w * c + h * s, H = w * s + h * c;
  return { x: x + (w - W) / 2, y: y + (h - H) / 2, w: W, h: H };
}
function dzUnion(list) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of list) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const dzBounds = ids => dzUnion(dzMovers(ids).map(id => dzAround(dzRect(id))));
// The box with the handles: one thing keeps its angle, several stand upright.
function dzSelBox(ids = [...DZ.sel]) {
  if (ids.length === 1 && dzNode(ids[0]) && dzNode(ids[0]).t !== 'group') return dzRect(ids[0]);
  const b = dzBounds(ids); return b && { ...b, r: 0 };
}

/* ---------- texts ---------- */

const dzFamily = n => (n.fn ? `"${n.fn}", ` : '') + (DZ_FONTS[n.ff || ''] || DZ_FONTS['']); // a font it came with is used where it is there
const dzFont = (n, k = 1) => `${n.it ? 'italic ' : ''}${n.fw || 400} ${(n.fs || 16) * k}px ${dzFamily(n)}`;
const dzLH = n => Math.max(1, Math.round((n.fs || 16) * (n.lh || 1.3))); // whole pixels for each line, as Figma has them: a design is as tall here as there
const dzLineCache = new WeakMap();
function dzSetFont(c, n) { c.font = dzFont(n); if ('letterSpacing' in c) c.letterSpacing = (n.ls || 0) + 'px'; }
function dzLines(n) {
  let had = dzLineCache.get(n); if (had) return had;
  dzSetFont(dzMeasure, n);
  const wide = s => dzMeasure.measureText(s).width, out = [];
  for (const line of (n.tx || '').split('\n')) {
    if (n.aw || !line) { out.push(line); continue; }
    let cur = '';
    for (const word of line.split(/(?<=\s)|(?<=\p{L}-)(?=\p{L})|(?<=—)/u)) { // where a web page breaks a line too
      if (cur && wide((cur + word).trimEnd()) > n.w + .02) { out.push(cur.trimEnd()); cur = ''; }
      cur += word;
      while (wide(cur.trimEnd()) > n.w + .02 && cur.trimEnd().length > 1) { // a word wider than the box
        let i = 1; while (i < cur.length && wide(cur.slice(0, i + 1)) <= n.w) i++;
        out.push(cur.slice(0, i)); cur = cur.slice(i);
      }
    }
    out.push(cur.trimEnd());
  }
  had = { lines: out, w: out.reduce((m, l) => Math.max(m, wide(l)), 0) };
  dzLineCache.set(n, had);
  return had;
}
// The size a text wants after a change: its height, and its width while that is free.
function dzTextFit(n) {
  const t = dzLines(n), s = { h: t.lines.length * dzLH(n) };
  if (n.aw) { s.w = Math.max(4, Math.ceil(t.w)); const d = n.w - s.w; if (d && n.al) s.x = dzR(n.x + (n.al === 'center' ? d / 2 : d)); }
  return s;
}

/* ---------- drawing ---------- */

const dzImgs = new Map();
function dzImg(src) {
  let im = dzImgs.get(src);
  if (!im) { im = new Image(); im.onload = () => dzPaint(); im.onerror = () => { im.bad = true; dzPaint(); }; im.src = src; dzImgs.set(src, im); }
  return im;
}
function dzShape(c, n, inset = 0) {
  const w = Math.max(0, n.w - inset * 2), h = Math.max(0, n.h - inset * 2);
  c.beginPath();
  if (n.t === 'ellipse') c.ellipse(n.w / 2, n.h / 2, w / 2, h / 2, 0, 0, 7);
  else if (n.rad) c.roundRect(inset, inset, w, h, Math.max(0, Math.min(n.rad - inset, w / 2, h / 2)));
  else c.rect(inset, inset, w, h);
}
function dzPaintOf(c, n) {
  if (!n.f2) return n.f;
  const a = (n.fa ?? 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), l = (Math.abs(n.w * dx) + Math.abs(n.h * dy)) / 2;
  const g = c.createLinearGradient(n.w / 2 - dx * l, n.h / 2 - dy * l, n.w / 2 + dx * l, n.h / 2 + dy * l);
  g.addColorStop(0, n.f || '#ffffff00'); g.addColorStop(1, n.f2);
  return g;
}
// One node at the place the context stands at. o: k screen pixels per unit, alpha, still (an export).
function dzDrawNode(c, n, o) {
  const sh = DZ_SHADOWS[n.sh || 0];
  if (sh && n.t !== 'group') { const k = o.k * (o.dpr || 1); c.shadowColor = `rgba(0,0,0,${sh[3]})`; c.shadowOffsetX = sh[0] * k; c.shadowOffsetY = sh[1] * k; c.shadowBlur = sh[2] * k; }
  const flat = () => { if (sh) c.shadowColor = 'transparent'; };
  if (n.t === 'text') {
    if (DZ.edit?.id === n.id && !o.still) { flat(); return; }
    const { lines } = dzLines(n), lh = dzLH(n), size = (n.fs || 16) * o.k;
    const top = n.va === 'bottom' ? n.h - lines.length * lh : n.va === 'middle' ? (n.h - lines.length * lh) / 2 : 0;
    c.fillStyle = n.f || '#1e1e1e';
    if (size < 3 && !o.still) { // too small to read: a bar for each line
      c.globalAlpha *= .35;
      lines.slice(0, 200).forEach((l, i) => l && c.fillRect(0, top + i * lh + lh * .3, Math.min(n.w, l.length * (n.fs || 16) * .5), lh * .4));
      flat(); return;
    }
    if (n.d) { c.fill(dzPathOf(n)); flat(); return; } // its letters as they came
    dzSetFont(c, n); c.textBaseline = 'alphabetic'; c.textAlign = n.al || 'left';
    const x = n.al === 'center' ? n.w / 2 : n.al === 'right' ? n.w : 0, base = lh / 2 + (n.fs || 16) * .35;
    lines.forEach((l, i) => {
      const y = top + i * lh + base; c.fillText(l, x, y);
      if (n.ul && l) { const w = c.measureText(l).width; c.fillRect(x - (n.al === 'center' ? w / 2 : n.al === 'right' ? w : 0), y + (n.fs || 16) * .12, w, Math.max(1, (n.fs || 16) * .06)); }
    });
    flat(); return;
  }
  if (n.t === 'line') {
    const sw = n.sw || 2; c.strokeStyle = c.fillStyle = n.s || '#1e1e1e'; c.lineWidth = sw; c.lineCap = n.sd ? 'butt' : 'round';
    c.setLineDash(n.sd ? [sw * 3, sw * 2] : []);
    const head = n.a ? Math.max(8, sw * 3.5) : 0, y = n.h / 2;
    c.beginPath(); c.moveTo(n.a === 2 ? head * .7 : 0, y); c.lineTo(n.w - head * .7, y); c.stroke(); c.setLineDash([]);
    const tip = (x, d) => { c.beginPath(); c.moveTo(x, y); c.lineTo(x - d * head, y - head * .55); c.lineTo(x - d * head, y + head * .55); c.closePath(); c.fill(); };
    if (n.a) tip(n.w, 1); if (n.a === 2) tip(0, -1);
    flat(); return;
  }
  if (n.t === 'icon') {
    const p = DZ_ICONS[n.ic]; if (p) { const k = Math.min(n.w, n.h) / 24; c.translate((n.w - 24 * k) / 2, (n.h - 24 * k) / 2); c.scale(k, k); c.strokeStyle = n.s || '#1e1e1e'; c.lineWidth = n.sw || 1.8; c.lineCap = c.lineJoin = 'round'; c.stroke(dzPath2D(p)); }
    flat(); return;
  }
  if (n.t === 'path') { // its line keeps its width however the drawing is pulled
    const p = dzPathOf(n); if (n.f || n.f2) { c.fillStyle = dzPaintOf(c, n); c.fill(p, n.eo ? 'evenodd' : 'nonzero'); flat(); }
    if (n.s && n.sw) { c.strokeStyle = n.s; c.lineWidth = n.sw; c.lineCap = n.rc ? 'round' : 'butt'; c.lineJoin = n.rc ? 'round' : 'miter'; c.setLineDash(n.sd ? [n.sw * 3, n.sw * 2] : []); c.stroke(p); c.setLineDash([]); }
    flat(); return;
  }
  if (n.t === 'image') {
    dzShape(c, n); c.fillStyle = n.f || '#e4e4e7'; if (!n.src || n.f || sh) c.fill(); flat();
    const im = n.src && dzImg(n.src);
    if (im && im.naturalWidth && !im.bad) {
      c.save(); dzShape(c, n); c.clip();
      const k = (n.fit === 'contain' ? Math.min : Math.max)(n.w / im.naturalWidth, n.h / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      c.imageSmoothingQuality = 'high'; c.drawImage(im, (n.w - w) / 2, (n.h - h) / 2, w, h); c.restore();
    } else { // a place for a picture
      c.save(); dzShape(c, n); c.clip(); c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = Math.max(1, Math.min(n.w, n.h) / 120);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(n.w, n.h); c.moveTo(n.w, 0); c.lineTo(0, n.h); c.stroke(); c.restore();
    }
  } else if (n.f || n.f2) { dzShape(c, n); c.fillStyle = dzPaintOf(c, n); c.fill(); flat(); }
  if (n.s && n.sw) { // the line lies inside, as the size says
    dzShape(c, n, Math.min(n.sw, n.w, n.h) / 2); c.strokeStyle = n.s; c.lineWidth = n.sw; c.lineCap = 'butt'; c.lineJoin = n.rad ? 'round' : 'miter'; c.setLineDash(n.sd ? [n.sw * 3, n.sw * 2] : []); c.stroke(); c.setLineDash([]);
  }
  flat();
}
const dzPathCache = new WeakMap();
const dzPathK = n => [n.vw ? n.w / n.vw : 1, n.vh ? n.h / n.vh : 1];
function dzPathOf(n) {
  let p = dzPathCache.get(n); if (p) return p;
  const [kx, ky] = dzPathK(n); p = new Path2D(); try { p.addPath(new Path2D(n.d || ''), new DOMMatrix([kx, 0, 0, ky, 0, 0])); } catch { }
  dzPathCache.set(n, p); return p;
}
const dzP2 = new Map();
const dzPath2D = d => dzP2.get(d) || (dzP2.set(d, new Path2D(d)), dzP2.get(d));
// A list of siblings; (ox, oy) is where their frame begins, see the part of the design in view.
function dzDrawList(c, ids, ox, oy, see, o) {
  for (const id of ids) {
    const n = dzNode(id); if (n.hid) continue;
    const alpha = o.alpha * (n.o ?? 1);
    if (n.t === 'group') { dzDrawList(c, dzKids(id), ox, oy, see, { ...o, alpha }); continue; }
    const pad = n.sh ? 60 : (n.sw || 0) * 4 + 2, b = dzAround({ x: ox + n.x, y: oy + n.y, w: n.w, h: n.h, r: n.r || 0 });
    const seen = b.x - pad < see.x + see.w && b.x + b.w + pad > see.x && b.y - pad < see.y + see.h && b.y + b.h + pad > see.y;
    const big = Math.max(n.w, n.h) * o.k > .8;
    if (n.t === 'frame') {
      if (!seen && !n.nc) continue;
      c.save(); c.globalAlpha = alpha; c.translate(ox + n.x, oy + n.y);
      if (seen) dzDrawNode(c, n, o);
      if (!n.nc) { dzShape(c, n); c.clip(); }
      c.translate(-ox - n.x, -oy - n.y);
      const kids = dzKids(id);
      if (kids.length && big) dzDrawList(c, kids, ox + n.x, oy + n.y, n.nc ? see : dzCross(see, b), { ...o, alpha });
      c.restore(); o.n = (o.n || 0) + 1;
      continue;
    }
    if (!seen || !big) continue;
    c.save(); c.globalAlpha = alpha; c.translate(ox + n.x, oy + n.y);
    if (n.r) { c.translate(n.w / 2, n.h / 2); c.rotate(n.r * Math.PI / 180); c.translate(-n.w / 2, -n.h / 2); }
    dzDrawNode(c, n, o);
    c.restore();
  }
}
const dzCross = (a, b) => { const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y); return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) }; };

let dzRaf = 0, dzWhat = 0; // 1 the handles, 2 the design too
function dzPaint(what = 2) { if (!DZ.on) return; dzWhat |= what; dzRaf ||= requestAnimationFrame(dzDraw); }
function dzDraw() {
  dzRaf = 0; const what = dzWhat; dzWhat = 0; if (!DZ.on) return;
  const w = innerWidth, h = innerHeight, d = Math.min(3, devicePixelRatio || 1);
  for (const c of [dzC, dzO]) if (c.width !== Math.round(w * d) || c.height !== Math.round(h * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const { x, y, z } = S.view;
  if (what & 2) {
    const t0 = performance.now();
    dzX.setTransform(1, 0, 0, 1, 0, 0); dzX.clearRect(0, 0, dzC.width, dzC.height);
    dzX.setTransform(d * z, 0, 0, d * z, d * x, d * y);
    dzDrawList(dzX, dzKids(''), 0, 0, { x: -x / z, y: -y / z, w: w / z, h: h / z }, { k: z, dpr: d, alpha: 1 });
    DZ.ms = performance.now() - t0;
  }
  dzOX.setTransform(d, 0, 0, d, 0, 0); dzOX.clearRect(0, 0, w, h);
  dzOverlay(dzOX);
  dzPlaceEdit();
}

/* ---------- changes ---------- */

function dzMerge(ops) { // into the design here, nothing else
  for (const op of ops) {
    const n = dzNode(op.id);
    if (op.d) {
      if (!n) continue;
      for (const id of dzAll([op.id])) { DZ.nodes.delete(id); if (DZ.sel.delete(id)) DZ.panel = ''; DZ.edit?.id === id && dzEndText(true); }
      DZ.tree = null; continue;
    }
    if (!n && !op.s.t) continue; // deleted meanwhile
    const m = n ? { ...n } : { id: op.id, x: 0, y: 0, w: 0, h: 0, z: 0 };
    for (const k in op.s) if (op.s[k] === null) delete m[k]; else m[k] = op.s[k];
    if (m.z == null) m.z = 0; if (m.x == null) m.x = 0; if (m.y == null) m.y = 0; if (m.w == null) m.w = 0; if (m.h == null) m.h = 0;
    DZ.nodes.set(op.id, m);
    if (!n || n.p !== m.p || n.z !== m.z) DZ.tree = null;
  }
}
// Changes made here: [{ id, s: {field: value or null} } or { id, d: true }].
// Within dzBegin … dzEnd they are one step to undo.
function dzDo(ops, silent, flow) { // flow: worked out by dzFlowStep, not done by hand
  if (!ops.length || !dzCan()) return;
  const alone = !DZ.tx && !silent; if (alone) dzBegin();
  const real = [];
  for (const op of ops) {
    const n = dzNode(op.id);
    if (op.d) { if (!n) continue; for (const id of dzAll([op.id])) dzNote(id); real.push({ id: op.id, d: true }); dzMerge([op]); continue; }
    if (!n && !op.s.t) continue;
    const s = {}; for (const k in op.s) if (!n || (n[k] ?? null) !== op.s[k]) s[k] = op.s[k];
    if (!Object.keys(s).length) continue;
    if (n && n.d && n.t === 'text' && !('d' in s) && dzReshaped(n, s)) s.d = s.vw = s.vh = null;
    dzNote(op.id); if (DZ.tx && !flow) { DZ.tx.hand ||= new Set(); for (const k in s) DZ.tx.hand.add(op.id + '.' + k); } const one = { id: op.id, s }; real.push(one); dzMerge([one]);
  }
  for (const op of real) dzQueue(op);
  if (alone) dzEnd();
  dzPaint(); dzPanels();
}
// Letters that came as outlines hold until something changes how they would be written.
const dzReshaped = (n, s) => ['tx', 'fs', 'fw', 'ff', 'fn', 'it', 'ul', 'al', 'va', 'lh', 'ls', 'aw'].some(k => k in s) || (s.w != null && Math.abs(s.w - n.w) > .6) || (s.h != null && n.va && Math.abs(s.h - n.h) > .6);
const dzSet = (id, s) => dzDo([{ id, s }]);
const dzNote = id => { if (DZ.tx && !DZ.tx.has(id)) DZ.tx.set(id, dzNode(id) || null); };
function dzBegin() { if (DZ.tx) dzEnd(); DZ.tx = new Map(); }
function dzEnd() {
  if (DZ.tx) dzFlowStep();
  const tx = DZ.tx; DZ.tx = null; if (!tx) return;
  const back = dzDiff([...tx].map(([id, was]) => [id, dzNode(id) || null, was])), again = dzDiff([...tx].map(([id, was]) => [id, was, dzNode(id) || null]));
  if (!back.length) return;
  DZ.undo.push({ back, again }); if (DZ.undo.length > 200) DZ.undo.shift(); DZ.redo = [];
}
function dzDiff(list) { // [id, from, to] → the changes that lead there
  const made = [], set = [], gone = [];
  for (const [id, a, b] of list) {
    if (a && !b) gone.push({ id, d: true });
    else if (!a && b) { const { id: _, ...s } = b; made.push({ id, s: { ...s } }); }
    else if (a && b) { const s = {}; for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (a[k] !== b[k]) s[k] = b[k] ?? null; if (Object.keys(s).length) set.push({ id, s }); }
  }
  const byId = new Map(made.map(o => [o.id, o])), depth = o => { let d = 0; for (let p = byId.get(o.s.p); p && d < 60; p = byId.get(p.s.p)) d++; return d; };
  return [...made.map(o => [depth(o), o]).sort((a, b) => a[0] - b[0]).map(x => x[1]), ...set, ...gone];
}
function dzUndo(redo) {
  if (DZ.edit) dzEndText(); if (DZ.tx) dzEnd();
  const from = redo ? DZ.redo : DZ.undo, step = from.pop();
  if (!step) { toast(redo ? 'Yinelenecek bir şey yok' : 'Geri alınacak bir şey yok'); return; }
  dzDo(redo ? step.again : step.back, true);
  (redo ? DZ.undo : DZ.redo).push(step);
}

/* ---------- to and from the server ---------- */

function dzQueue(op) {
  if (op.s) for (const k in op.s) DZ.mine.set(op.id + '.' + k, Infinity);
  const last = DZ.outAt.get(op.id);
  if (last && op.s && last.s && !('p' in op.s)) { Object.assign(last.s, op.s); return; } // a new parent keeps its place in the line: it may be made just before
  const o = op.d ? op : { id: op.id, s: { ...op.s } };
  DZ.out.push(o); DZ.outAt.set(op.id, o);
  if (!DZ.sendT) DZ.sendT = setTimeout(dzFlush, Math.max(50, Math.min(600, DZ.out.length / 3)));
}
function dzFlush() {
  clearTimeout(DZ.sendT); DZ.sendT = 0;
  if (!DZ.ready || !DZ.out.length || S.ws?.readyState !== 1 || DZ.me !== S.me) return; // kept until the connection is back
  const all = DZ.out; DZ.out = []; DZ.outAt.clear();
  for (let i = 0; i < all.length;) {
    const ops = []; let size = 0;
    while (i < all.length && ops.length < 1500 && size < 400000) { ops.push(all[i]); size += 60 + (all[i].s ? JSON.stringify(all[i].s).length * 1.5 : 0); i++; }
    const n = ++DZ.seq;
    for (const op of ops) if (op.s) for (const k in op.s) DZ.mine.set(op.id + '.' + k, n);
    DZ.wait.push({ n, ops, at: performance.now() });
    send({ type: 'dOps', id: DZ.page, n, ops });
  }
}
function dzAsk() { // the whole design, again
  if (performance.now() - DZ.asked < 400) return;
  DZ.asked = performance.now(); send({ type: 'dOpen', id: DZ.page });
}
function dzHear(m) {
  if (m.design !== DZ.page || !DZ.on) return;
  if (m.gone) { DZ.gone = true; dzPanels(true); return; }
  if (m.nodes) {
    DZ.nodes = new Map(m.nodes.map(n => [n.id, n])); DZ.tree = null; DZ.v = m.v; DZ.asked = -1e6; DZ.gone = false;
    // what the server may not have had yet goes out again
    const left = [];
    for (const b of DZ.wait) for (const op of b.ops) {
      if (op.d) { left.push(op); continue; }
      const s = {}; for (const k in op.s) if (DZ.mine.get(op.id + '.' + k) === b.n) s[k] = op.s[k];
      if (Object.keys(s).length) left.push({ id: op.id, s });
    }
    const out = [...left, ...DZ.out]; DZ.wait = []; DZ.out = []; DZ.outAt.clear(); DZ.mine.clear();
    const first = !DZ.ready; DZ.ready = true;
    dzMerge(out); out.forEach(dzQueue);
    for (const id of DZ.sel) if (!dzNode(id)) DZ.sel.delete(id);
    if (first) dzShow();
    dzPaint(); dzPanels(true); return;
  }
  if (!DZ.ready) return;
  if (m.ack != null) {
    const i = DZ.wait.findIndex(b => b.n === m.ack);
    if (i >= 0) for (const op of DZ.wait.splice(i, 1)[0].ops) if (op.s) for (const k in op.s) if (DZ.mine.get(op.id + '.' + k) === m.ack) DZ.mine.delete(op.id + '.' + k);
    if (m.no) { toast(m.no === 'full' ? 'Tasarım doldu: yeni parça eklemek için bir şeyler sil ya da yeni bir tasarım sayfası aç' : 'Bunun için iznin yok'); DZ.undo.pop(); dzAsk(); return; }
    if (m.ops) dzTheirs(m.ops);
  } else dzTheirs(m.ops);
  if (m.v > DZ.v + 1) dzAsk(); // something got lost on the way
  DZ.v = Math.max(DZ.v, m.v);
}
function dzTheirs(ops) {
  dzMerge(ops.map(op => {
    if (op.d || !DZ.mine.size) return op;
    const s = {}; for (const k in op.s) if (!DZ.mine.has(op.id + '.' + k)) s[k] = op.s[k];
    return { id: op.id, s };
  }));
  dzPaint(); dzPanels();
}
setInterval(() => {
  if (!DZ.on || S.ws?.readyState !== 1) return;
  if (!DZ.ready) { if (!DZ.gone && performance.now() - DZ.asked > 5000) dzAsk(); return; }
  if (DZ.wait[0] && performance.now() - DZ.wait[0].at > 6000) dzAsk();
}, 3000);
setInterval(() => { if (DZ.on && DZ.ready && !DZ.wait.length && !DZ.out.length) send({ type: 'dSync', id: DZ.page, v: DZ.v }); }, 20000);
document.addEventListener('visibilitychange', () => { if (document.hidden && DZ.on) dzFlush(); });

/* ---------- coming and going ---------- */

// Called whenever the pages or the page in view may have changed.
function dzSync() {
  const p = S.board && !S.locked && pagesOf().find(p => p.id === curPage());
  if (p?.kind !== 'design') { if (DZ.on) dzLeave(); return; }
  if (DZ.on && DZ.page === p.id && DZ.me === S.me) return;
  if (DZ.on && DZ.page === p.id) { DZ.me = S.me; DZ.asked = -1e6; dzAsk(); return; } // connected again
  const from = DZ.on; if (from) dzDrop();
  else { const v = 'bview:' + S.canvas; if (!localStorage[v]) localStorage[v] = JSON.stringify(S.view); }
  stopEditing(); closeEditor(); setTool('select');
  Object.assign(DZ, { on: true, page: p.id, me: S.me, ready: false, gone: false, nodes: new Map(), tree: null, v: 0, tool: 'select', hover: '', undo: [], redo: [], out: [], wait: [], tx: null, drag: null, guides: [], marquee: null, asked: -1e6, panel: '', open: new Set() });
  DZ.sel.clear(); DZ.mine.clear(); DZ.outAt.clear();
  document.body.classList.add('designing'); dzEl.hidden = false; dzEl.append($('#cursors'));
  dzAsk(); dzTools(); dzPanels(true); renderSide(); dzPaint();
}
function dzDrop() { // leave the design, not yet the mode
  if (DZ.edit) dzEndText();
  dzFlush();
  try { localStorage['dview:' + DZ.page] = JSON.stringify(S.view); } catch {}
}
function dzLeave() {
  dzDrop(); send({ type: 'dClose' });
  DZ.on = DZ.ready = false; DZ.page = ''; DZ.nodes = new Map(); DZ.tree = null; DZ.sel.clear(); dzImgs.clear();
  document.body.classList.remove('designing', 'dzPick'); dzEl.hidden = true; $('#stage').append($('#cursors'));
  dzPop(''); 
  const k = 'bview:' + S.canvas; let v; try { v = JSON.parse(localStorage[k] || 'null'); } catch {}
  localStorage.removeItem(k);
  if (S.board && v && isFinite(v.z)) { S.view = v; applyView(); } else if (S.board) fit(false);
  renderSide();
}
function dzShow() { // the first look: where this browser left it, or all of it
  try { const v = JSON.parse(localStorage['dview:' + DZ.page] || 'null'); if (v && isFinite(v.x) && v.z > 0) { S.view = v; applyView(); return; } } catch {}
  dzFit(false);
}
// The room between the panels.
function dzRoom() {
  if (innerWidth < 760) return { x: 12, y: 70, w: innerWidth - 24, h: innerHeight - 160 };
  const l = dzPop.open ? 320 : S.side || $('#tl').classList.contains('open') ? 284 : 24, r = 284;
  return { x: l, y: 76, w: innerWidth - l - r, h: innerHeight - 76 - 84 };
}
function dzFit(animate = true, ids = dzKids('')) {
  const b = dzBounds(ids.filter(id => !dzNode(id).hid)), m = dzRoom();
  const to = !b ? { x: m.x + m.w / 2 - 300, y: m.y + m.h / 2 - 300, z: 1 } : (() => {
    const z = Math.min(2, Math.max(.03, Math.min(m.w / Math.max(b.w, 1), (m.h - 20) / Math.max(b.h, 1)) * .92));
    return { z, x: m.x + m.w / 2 - (b.x + b.w / 2) * z, y: m.y + 10 + (m.h - 10) / 2 - (b.y + b.h / 2) * z };
  })();
  animate ? animateView(to) : (S.view = to, applyView());
}

const _onMessageD = onMessage;
onMessage = function (m) { if (m.design) { dzHear(m); return; } _onMessageD(m); };
const _paintPagesD = paintPages;
paintPages = function () { _paintPagesD(); dzSync(); };
// To another canvas: leave the design while its connection and its place are
// still here, or the last change and the view of both canvases would be lost.
const _switchCanvasD = switchCanvas;
switchCanvas = function (id) { if (DZ.on && id && id !== S.canvas) dzLeave(); _switchCanvasD(id); };
const _applyViewD = applyView;
applyView = function (...a) {
  _applyViewD(...a); if (!DZ.on) return;
  dzPaint(); clearTimeout(dzPaint.t); dzPaint.t = setTimeout(() => { if (DZ.on) try { localStorage['dview:' + DZ.page] = JSON.stringify(S.view); } catch {} }, 400);
};
const _fitD = fit;
fit = function (animate = true) { DZ.on ? dzFit(animate) : _fitD(animate); };
addEventListener('resize', () => dzPaint());
darkMQ.addEventListener('change', () => dzPaint());
