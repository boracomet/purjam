/* Shapes and connectors, laid out like the FigJam shape bar: a colour,
   four connector styles, seven basic shapes and "More shapes". Shapes are
   resizable cards with centred text; connectors are the existing links,
   drawn elbow, curved, straight with an arrow, or as a plain line. */
'use strict';

const SHAPE_COLORS = [
  ['Beyaz', '#ffffff', '#a8a8a8'], ['Gri', '#e9e9e9', '#8c8c8c'], ['Kırmızı', '#ffcdc8', '#e5534b'], ['Turuncu', '#ffdcb8', '#ee8a2c'],
  ['Sarı', '#fff1a6', '#d9a900'], ['Yeşil', '#cdeecb', '#3ea34a'], ['Turkuaz', '#c3eee7', '#1ea38e'], ['Mavi', '#c9e2ff', '#3d8bf2'],
  ['Lila', '#e4d8ff', '#8b67d6'], ['Pembe', '#ffd3eb', '#df559e'],
];
const BASIC_SHAPES = [['rect', 'Kare'], ['circle', 'Daire'], ['diamond', 'Karo'], ['tri', 'Üçgen'], ['triDown', 'Ters üçgen'], ['pill', 'Hap'], ['cyl', 'Silindir']];
const MORE_SHAPES = [['star', 'Yıldız'], ['hex', 'Altıgen'], ['para', 'Paralelkenar'], ['bubble', 'Konuşma balonu'], ['plus', 'Artı'], ['arrowR', 'Ok']];
const CONNECTORS = [
  ['elbow', 'Dirsekli bağlayıcı', '<path d="M5 19h4a3 3 0 0 0 3-3V8a3 3 0 0 1 3-3h4"/><path d="M16 2.5L19 5l-3 2.5"/>'],
  ['curve', 'Eğri bağlayıcı', '<path d="M4 19c6 0 4-13 13-14"/><path d="M14 3l3.2 2-2.2 3"/>'],
  ['arrow', 'Ok', '<path d="M5 19L19 5"/><path d="M11 5h8v8"/>'],
  ['line', 'Çizgi', '<path d="M5 19L19 5"/>'],
];
const SHAPE_SIZE = { pill: [170, 80], cyl: [110, 130], para: [170, 100], arrowR: [170, 100], bubble: [160, 120] };

// The outline of a shape inside a w×h box, in pixels so nothing is stretched.
function shapeOutline(k, w, h) {
  const s = 1.5, W = w - s, H = h - s, P = pts => `<polygon points="${pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ')}"/>`;
  switch (k) {
    case 'circle': return `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - s}" ry="${h / 2 - s}"/>`;
    case 'diamond': return P([[w / 2, s], [W, h / 2], [w / 2, H], [s, h / 2]]);
    case 'tri': return P([[w / 2, s], [W, H], [s, H]]);
    case 'triDown': return P([[s, s], [W, s], [w / 2, H]]);
    case 'pill': return `<rect x="${s}" y="${s}" width="${w - 2 * s}" height="${h - 2 * s}" rx="${Math.min(w, h) / 2 - s}"/>`;
    case 'cyl': {
      const ry = Math.min(h * 0.13, 22), rx = w / 2 - s;
      return `<path d="M${s} ${ry + s}A${rx} ${ry} 0 0 1 ${W} ${ry + s}V${H - ry}A${rx} ${ry} 0 0 1 ${s} ${H - ry}Z"/><path class="cylTop" d="M${s} ${ry + s}A${rx} ${ry} 0 0 0 ${W} ${ry + s}"/>`;
    }
    case 'star': {
      const p = [];
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.42 : 1; p.push([w / 2 + Math.cos(a) * r * (w / 2 - s), h * 0.53 + Math.sin(a) * r * (h * 0.53 - s)]); }
      return P(p);
    }
    case 'hex': return P([[w * 0.25, s], [w * 0.75, s], [W, h / 2], [w * 0.75, H], [w * 0.25, H], [s, h / 2]]);
    case 'para': return P([[w * 0.2, s], [W, s], [w * 0.8, H], [s, H]]);
    case 'plus': { const a = w / 3, b = h / 3; return P([[a, s], [2 * a, s], [2 * a, b], [W, b], [W, 2 * b], [2 * a, 2 * b], [2 * a, H], [a, H], [a, 2 * b], [s, 2 * b], [s, b], [a, b]]); }
    case 'arrowR': return P([[s, h * 0.3], [w * 0.62, h * 0.3], [w * 0.62, s], [W, h / 2], [w * 0.62, H], [w * 0.62, h * 0.7], [s, h * 0.7]]);
    case 'bubble': { const bh = h * 0.8, r = 10; return `<path d="M${s + r} ${s}H${W - r}Q${W} ${s} ${W} ${s + r}V${bh - r}Q${W} ${bh} ${W - r} ${bh}H${w * 0.42}L${w * 0.22} ${H}L${w * 0.26} ${bh}H${s + r}Q${s} ${bh} ${s} ${bh - r}V${s + r}Q${s} ${s} ${s + r} ${s}Z"/>`; }
    default: return `<rect x="${s}" y="${s}" width="${w - 2 * s}" height="${h - 2 * s}" rx="4"/>`;
  }
}
const SHAPE_ICONS = Object.fromEntries([...BASIC_SHAPES, ...MORE_SHAPES].map(([k]) => {
  const [w, h] = k === 'pill' || k === 'para' || k === 'arrowR' ? [22, 13] : k === 'cyl' ? [17, 20] : [19, 19];
  return [k, `<svg class="shIco" viewBox="0 0 ${w} ${h}" style="width:${w}px;height:${h}px">${shapeOutline(k, w, h)}</svg>`];
}));

function shapeHTML(c, handles) {
  if (isTag(c.shape) || isSticker(c.shape)) {
    const b = rectOf(c), grips = handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : '';
    return `${stickerSVG(c.shape, b.w, b.h, c.color)}<div class="shapeText${isTag(c.shape) ? ' ' + c.shape : ''}" style="${isTag(c.shape) ? `color:${tagText(c.color)};font-size:${Math.max(8, Math.min(b.h * 0.42, 40))}px` : ''}">${esc(c.title || '')}</div>${grips}`;
  }
  const r = rectOf(c), col = SHAPE_COLORS[c.color] || SHAPE_COLORS[0];
  const pad = c.shape === 'tri' ? `padding:${r.h * 0.38}px ${r.w * 0.2}px 8px` : c.shape === 'triDown' ? `padding:8px ${r.w * 0.2}px ${r.h * 0.38}px` : c.shape === 'diamond' ? `padding:${r.h * 0.18}px ${r.w * 0.18}px` : c.shape === 'bubble' ? 'padding-bottom:22%' : '';
  return `<svg class="shapeSvg" viewBox="0 0 ${r.w} ${r.h}" style="fill:${col[1]};stroke:${col[2]}">${shapeOutline(c.shape, r.w, r.h)}</svg>
    <div class="shapeText" style="${pad}">${esc(c.title || '')}</div>${handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''}`;
}
function shapeCtxHTML(c) {
  const st = isTag(c.shape) || isSticker(c.shape), col = st ? ['', INK[c.color] || '#1e1e1e', 'rgba(255,255,255,.5)'] : SHAPE_COLORS[c.color] || SHAPE_COLORS[0];
  return `<button class="dotBtn" data-c="colors" title="Renk"><i style="background:${col[1]};border-color:${col[2]}"></i></button>${st ? '' : `<button data-c="shapeKind" title="Şekli değiştir">${SHAPE_ICONS[c.shape] || SHAPE_ICONS.rect}</button>`}<button data-c="rename" title="Yazı (Enter)">${I.pen}</button><span class="sep"></span>`;
}
function shapeColorPop(c) {
  const st = isTag(c.shape) || isSticker(c.shape);
  return `<div class="ctxPop shared">${SHAPE_COLORS.map(([n, f, s], i) => `<button data-color="${i}" class="${c.color === i ? 'on' : ''}" style="background:${st ? INK[i] || '#1e1e1e' : f};box-shadow:inset 0 0 0 1.5px ${s}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`;
}
function shapeKindPop(c) {
  return `<div class="ctxPop shared shapeKinds">${[...BASIC_SHAPES, ...MORE_SHAPES].map(([k, n]) => `<button data-skind="${k}" class="${c.shape === k ? 'on' : ''}" title="${n}" aria-label="${n}">${SHAPE_ICONS[k]}</button>`).join('')}</div>`;
}

/* ---------- connectors ---------- */

function sidePoint(r, side) {
  return side === 'l' ? { x: r.x - 6, y: r.y + r.h / 2 } : side === 'r' ? { x: r.x + r.w + 6, y: r.y + r.h / 2 } : side === 't' ? { x: r.x + r.w / 2, y: r.y - 6 } : { x: r.x + r.w / 2, y: r.y + r.h + 6 };
}
function linkPath(style, ra, rb) {
  const ca = { x: ra.x + ra.w / 2, y: ra.y + ra.h / 2 }, cb = { x: rb.x + rb.w / 2, y: rb.y + rb.h / 2 };
  if (style === 'elbow') {
    const horiz = Math.abs(cb.x - ca.x) - (ra.w + rb.w) / 2 > Math.abs(cb.y - ca.y) - (ra.h + rb.h) / 2;
    if (horiz) {
      const a = sidePoint(ra, cb.x > ca.x ? 'r' : 'l'), b = sidePoint(rb, cb.x > ca.x ? 'l' : 'r'), m = (a.x + b.x) / 2;
      return elbowRound([a, { x: m, y: a.y }, { x: m, y: b.y }, b]);
    }
    const a = sidePoint(ra, cb.y > ca.y ? 'b' : 't'), b = sidePoint(rb, cb.y > ca.y ? 't' : 'b'), m = (a.y + b.y) / 2;
    return elbowRound([a, { x: a.x, y: m }, { x: b.x, y: m }, b]);
  }
  const a = anchor(ra, cb.x, cb.y), b = anchor(rb, ca.x, ca.y);
  if (style === 'arrow' || style === 'line') return `M${a.x} ${a.y} L${b.x} ${b.y}`;
  return curve(a, b);
}
// An orthogonal path with softly rounded corners.
function elbowRound(p) {
  let d = `M${p[0].x} ${p[0].y}`;
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], b = p[i], c = p[i + 1];
    const r = Math.min(10, Math.hypot(b.x - a.x, b.y - a.y) / 2, Math.hypot(c.x - b.x, c.y - b.y) / 2);
    const u = (q, t) => { const L = Math.hypot(q.x - b.x, q.y - b.y) || 1; return { x: b.x + (q.x - b.x) / L * t, y: b.y + (q.y - b.y) / L * t }; };
    const p1 = u(a, r), p2 = u(c, r);
    d += ` L${p1.x} ${p1.y} Q${b.x} ${b.y} ${p2.x} ${p2.y}`;
  }
  const z = p[p.length - 1];
  return d + ` L${z.x} ${z.y}`;
}

/* ---------- the shape bar ---------- */

S.shapeKind = localStorage.shapeKind || 'rect';
S.shapeColor = +(localStorage.shapeColor || 0);
S.linkStyle = localStorage.linkStyle || 'elbow';

function renderShapeBar() {
  const bar = $('#shapeBar');
  const show = (S.tool === 'shape' || S.tool === 'link') && !S.locked;
  bar.hidden = !show;
  $('#shapeTool').classList.toggle('on', S.tool === 'shape' || S.tool === 'link');
  if (!show) { $('#shapePop').hidden = true; return; }
  const col = SHAPE_COLORS[S.shapeColor] || SHAPE_COLORS[0];
  const more = MORE_SHAPES.some(([k]) => k === S.shapeKind);
  bar.innerHTML = `<button class="sbColor" data-sb="color" title="Renk" aria-label="Şekil rengi"><i style="background:${col[1]};border-color:${col[2]}"></i><svg viewBox="0 0 24 24" class="chev"><path d="M8 10l4 4 4-4"/></svg></button>
    <span class="sep"></span>
    ${CONNECTORS.map(([k, n, p]) => `<button data-conn="${k}" class="${S.tool === 'link' && S.linkStyle === k ? 'on' : ''}" title="${n} · L" aria-label="${n}"><svg viewBox="0 0 24 24">${p}</svg></button>`).join('')}
    ${BASIC_SHAPES.map(([k, n]) => `<button data-shape="${k}" class="${S.tool === 'shape' && S.shapeKind === k ? 'on' : ''}" title="${n} · S" aria-label="${n}">${SHAPE_ICONS[k]}</button>`).join('')}
    <span class="sep"></span>
    <button class="sbMore${S.tool === 'shape' && more ? ' on' : ''}" data-sb="more">${S.tool === 'shape' && more ? SHAPE_ICONS[S.shapeKind] + ' ' : ''}Daha fazla şekil</button>`;
}
function shapeBarPop(kind) {
  const pop = $('#shapePop');
  if (!pop.hidden && pop.dataset.kind === kind) { pop.hidden = true; return; }
  pop.dataset.kind = kind;
  pop.innerHTML = kind === 'color'
    ? SHAPE_COLORS.map(([n, f, s], i) => `<button data-scol="${i}" class="sw${S.shapeColor === i ? ' on' : ''}" style="background:${f};box-shadow:inset 0 0 0 1.5px ${s}" title="${n}" aria-label="${n}"></button>`).join('')
    : MORE_SHAPES.map(([k, n]) => `<button data-shape="${k}" class="mo${S.shapeKind === k ? ' on' : ''}" title="${n}">${SHAPE_ICONS[k]}<span>${n}</span></button>`).join('');
  pop.className = 'pill shapePop ' + kind;
  pop.hidden = false;
  const anchorEl = $(`#shapeBar [data-sb="${kind}"]`).getBoundingClientRect();
  pop.style.left = Math.max(8, anchorEl.left + anchorEl.width / 2 - pop.offsetWidth / 2) + 'px';
}
$('#shapeBar').addEventListener('pointerdown', e => e.stopPropagation());
$('#shapePop').addEventListener('pointerdown', e => e.stopPropagation());
function onShapeClick(e) {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.sb) { shapeBarPop(b.dataset.sb); return; }
  if (b.dataset.scol) {
    S.shapeColor = +b.dataset.scol; localStorage.shapeColor = S.shapeColor; $('#shapePop').hidden = true;
    const c = card(S.sel); if (c?.kind === 'shape') quickWrite(c, { color: S.shapeColor });
    renderShapeBar(); return;
  }
  if (b.dataset.conn) {
    S.linkStyle = b.dataset.conn; localStorage.linkStyle = S.linkStyle; $('#shapePop').hidden = true;
    if (S.selLink) send({ type: 'linkStyle', id: S.selLink, item: S.linkStyle });
    setTool('link'); return;
  }
  if (b.dataset.shape) { S.shapeKind = b.dataset.shape; localStorage.shapeKind = S.shapeKind; $('#shapePop').hidden = true; setTool('shape'); }
}
$('#shapeBar').addEventListener('click', onShapeClick);
$('#shapePop').addEventListener('click', onShapeClick);

// Wrap the tool switch so the bar follows the tool.
const baseSetTool = setTool;
setTool = function (t) {
  baseSetTool(t);
  renderShapeBar();
};
$('#shapeTool').onclick = e => { e.stopPropagation(); setTool(S.tool === 'shape' || S.tool === 'link' ? 'select' : 'shape'); };

function shapeDrawEnd(d, x, y, W, H, square) {
  if (W < 12 && H < 12) { [W, H] = SHAPE_SIZE[S.shapeKind] || [120, 120]; x = d.wx - W / 2; y = d.wy - H / 2; }
  else if (square) { W = H = Math.max(W, H); }
  send({ type: 'shape', item: S.shapeKind, x: Math.round(x), y: Math.round(y), w: Math.round(W), h: Math.round(H), color: S.shapeColor });
  setTool('select');
  // Select the new shape and open its text, as FigJam does.
  const before = new Set(S.board.cards.map(c => c.id));
  const wait = setInterval(() => {
    const c = S.board?.cards.find(c => c.kind === 'shape' && !before.has(c.id));
    if (c) { clearInterval(wait); S.sel = c.id; render(); editShapeText(c); }
  }, 40);
  setTimeout(() => clearInterval(wait), 1500);
}

/* ---------- text inside a shape ---------- */

function editShapeText(c) {
  if (c.locked) return toast('Katman kilitli');
  const el = cardEls.get(c.id); if (!el) return;
  closeShapeText();
  const r = el.getBoundingClientRect(), z = S.view.z;
  const ta = document.createElement('textarea');
  ta.id = 'shapeEdit'; ta.value = c.title || ''; ta.dataset.id = c.id;
  ta.setAttribute('aria-label', 'Şekil yazısı');
  Object.assign(ta.style, { left: r.left + 'px', top: r.top + r.height / 2 - 20 * z + 'px', width: r.width + 'px', fontSize: 16 * z + 'px' });
  document.body.append(ta);
  el.classList.add('typing');
  const fit = () => { if (ta.classList.contains('textEdit')) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta.style.top = r.top + r.height / 2 - ta.scrollHeight / 2 + 'px'; };
  ta.addEventListener('input', fit);
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); ta.blur(); }
  });
  ta.addEventListener('blur', () => closeShapeText());
  fit(); ta.focus(); ta.select();
}
function closeShapeText() {
  const ta = $('#shapeEdit'); if (!ta) return;
  ta.id = ''; // so a second call does nothing
  const c = card(ta.dataset.id);
  if (c && ta.value.trim() !== (c.title || '')) send({ type: 'rename', id: c.id, name: ta.value.trim() });
  cardEls.get(ta.dataset.id)?.classList.remove('typing');
  ta.remove();
}
// Double-click a shape: edit its text, not open the note editor.
addEventListener('dblclick', e => {
  const el = e.target.closest?.('#stage .card.shape'); if (!el || S.tool !== 'select') return;
  e.stopImmediatePropagation(); e.preventDefault();
  editShapeText(card(el.dataset.id));
}, true);
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, [contenteditable]') || S.editing || !$('#modal').hidden) return;
  const k = e.key.toLowerCase();
  if (k === 'enter' && card(S.sel)?.kind === 'shape') { e.preventDefault(); e.stopImmediatePropagation(); editShapeText(card(S.sel)); return; }
  if (k === 's' && !e.metaKey && !e.ctrlKey && !e.altKey && !S.locked) { e.preventDefault(); e.stopImmediatePropagation(); setTool('shape'); }
}, true);
addEventListener('wheel', () => closeShapeText(), { passive: true });
addEventListener('pointerdown', e => { if (!e.target.closest('#shapePop, #shapeBar')) $('#shapePop').hidden = true; }, true);

ACTIONS.splice(3, 0, ['Şekil ekle', 'S', () => setTool('shape')]);
renderShapeBar();
