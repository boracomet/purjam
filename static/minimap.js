/* A small map above the buttons at the bottom right: where the content is and
   which part of it is on the screen. Press or drag on it to go there. It starts
   closed every time, and then takes no more room than its button. */
'use strict';

const mapBtn = $('#mapBtn'), mapPop = $('#mapPop'), mapCv = $('canvas', mapPop);
const MAP_W = 168, MAP_H = 108, MAP_PAD = 9;
let mapRaf = 0, mapDrag = null, mapAt = null; // mapAt: how the map lies over the canvas { k, x, y }

const mapSoon = () => { if (!mapPop.hidden && !mapRaf) mapRaf = requestAnimationFrame(() => { mapRaf = 0; drawMap(); }); };
function toggleMap(on = mapPop.hidden) {
  mapPop.hidden = !on;
  mapBtn.classList.toggle('on', on); mapBtn.setAttribute('aria-expanded', on); document.body.classList.toggle('mapOpen', on);
  if (on) drawMap();
}
const viewBox = () => ({ x: -S.view.x / S.view.z, y: -S.view.y / S.view.z, w: innerWidth / S.view.z, h: innerHeight / S.view.z });
function mapColor(c, css) {
  if (c.kind === 'shape') return c.shape === 'text' ? css.dim : (SHAPE_COLORS[c.color] || SHAPE_COLORS[0])[c.color ? 1 : 2];
  if (c.kind === 'doc' && !c.color) return css.doc;
  if (c.kind === 'doc') return css.c[c.color - 1] || css.doc;
  if (c.kind === 'section' || (!c.kind && !c.cols && !c.image)) return css.c[c.color] || css.c[0];
  return css.other;
}
function drawMap() {
  if (!S.board || mapPop.hidden) return;
  const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim(), dark = document.documentElement.dataset.theme === 'dark';
  const css = { c: [0, 1, 2, 3, 4, 5].map(i => v('--c' + i)), dim: v('--dim'), accent: v('--accent'), doc: dark ? '#8a8a8a' : '#c9c9c9', other: dark ? '#6d6d6d' : '#b4b4b4' };
  const items = DZ.on ? dzKids('').filter(id => !dzNode(id).hid).map(id => ({ c: { kind: 'design' }, ...dzRect(id) })) : visible().map(c => ({ c, ...rectOf(c) })), see = viewBox();
  if (!mapDrag) { // while it is dragged the map holds still under the finger
    const x0 = Math.min(see.x, ...items.map(r => r.x)), y0 = Math.min(see.y, ...items.map(r => r.y)), x1 = Math.max(see.x + see.w, ...items.map(r => r.x + r.w)), y1 = Math.max(see.y + see.h, ...items.map(r => r.y + r.h));
    const k = Math.min((MAP_W - 2 * MAP_PAD) / (x1 - x0), (MAP_H - 2 * MAP_PAD) / (y1 - y0));
    mapAt = { k, x: MAP_W / 2 - (x0 + x1) / 2 * k, y: MAP_H / 2 - (y0 + y1) / 2 * k };
  }
  const d = devicePixelRatio || 1, g = mapCv.getContext('2d'), { k, x, y } = mapAt;
  if (mapCv.width !== Math.round(MAP_W * d)) { mapCv.width = Math.round(MAP_W * d); mapCv.height = Math.round(MAP_H * d); }
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, MAP_W, MAP_H);
  const box = (r, least) => { g.beginPath(); g.roundRect(r.x * k + x, r.y * k + y, Math.max(least, r.w * k), Math.max(least, r.h * k), least); };
  for (const r of items.sort((a, b) => (b.c.kind === 'section') - (a.c.kind === 'section'))) { // sections lie behind
    g.fillStyle = mapColor(r.c, css); g.globalAlpha = r.c.kind === 'section' ? .22 : mapColor(r.c, css) === css.other ? .5 : .8;
    box(r, 2); g.fill();
  }
  g.globalAlpha = .07; g.fillStyle = css.accent; box(see, 4); g.fill();
  g.globalAlpha = .75; g.strokeStyle = css.accent; g.lineWidth = 1; g.stroke();
}

const mapPoint = e => { const r = mapCv.getBoundingClientRect(); return { x: (e.clientX - r.left - mapAt.x) / mapAt.k, y: (e.clientY - r.top - mapAt.y) / mapAt.k }; };
const mapGo = p => { S.view = { ...S.view, x: innerWidth / 2 - p.x * S.view.z, y: innerHeight / 2 - p.y * S.view.z }; applyView(); };
mapCv.addEventListener('pointerdown', e => {
  if (e.button || !S.board || !mapAt) return;
  e.preventDefault(); cancelAnimationFrame(animateView.raf); // a glide on its way would pull it back
  const p = mapPoint(e), see = viewBox(), inside = p.x >= see.x && p.x <= see.x + see.w && p.y >= see.y && p.y <= see.y + see.h;
  // taken by the frame it moves with the pointer; anywhere else the view jumps there first
  mapDrag = inside ? { dx: see.x + see.w / 2 - p.x, dy: see.y + see.h / 2 - p.y } : { dx: 0, dy: 0 };
  mapCv.setPointerCapture(e.pointerId);
  if (!inside) mapGo(p);
});
mapCv.addEventListener('pointermove', e => { if (mapDrag) { const p = mapPoint(e); mapGo({ x: p.x + mapDrag.dx, y: p.y + mapDrag.dy }); } });
for (const t of ['pointerup', 'pointercancel']) mapCv.addEventListener(t, () => { mapDrag = null; mapSoon(); });
mapBtn.onclick = () => toggleMap();
// looking around while writing a document: the caret stays where it is
for (const el of [mapBtn, mapPop, $('.zoom')]) el.addEventListener('mousedown', e => { if (S.editing) e.preventDefault(); });

const _applyViewMap = applyView;
applyView = function (...a) { _applyViewMap(...a); mapSoon(); };
const _renderMap = render;
render = function (...a) { _renderMap(...a); mapSoon(); };
addEventListener('resize', mapSoon);
