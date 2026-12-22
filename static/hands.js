/* What hands do without thinking, as in FigJam: duplicate (⌘D, or drag with
   Alt), nudge with the arrows, ⌘Enter for the next note, a "+" on each side of
   a shape for the next step of a diagram, and an eraser beside the pen. */
'use strict';

const handsFree = e => !!S.board && !S.locked && !S.editing && !S.focus && !S.docFull && $('#modal').hidden && canEditHere() && !e.target.closest?.('input, textarea, select, [contenteditable], [role="menu"], [role="tablist"], [role="listbox"], #side, .chatWin');
const pickedIds = () => S.multi.size ? [...S.multi] : S.sel ? [S.sel] : [];
const boxOf = cards => cards.length ? boundsOf(cards.map(rectOf)) : null;
// selects the first new cards that arrive, then calls back
function onceNew(done, ms = 2500) {
  const had = new Set(S.board.cards.map(c => c.id)), until = performance.now() + ms, on = S.canvas;
  (function look() {
    if (S.canvas !== on || !S.board) return;
    const fresh = S.board.cards.filter(c => !had.has(c.id));
    if (fresh.length) done(fresh); else if (performance.now() < until) setTimeout(look, 40);
  })();
}

/* ---------- duplicate ---------- */
function duplicate(dx, dy, ids) {
  const was = [S.multi, S.sel];
  if (ids) { S.multi = new Set(ids); S.sel = null; }
  const { cards, links } = copiedCards();
  if (ids) [S.multi, S.sel] = was;
  const ok = cards.filter(c => c.kind !== 'player' && c.kind !== 'chat');
  if (!ok.length) { if (cards.length) toast('Bu kart çoğaltılamıyor'); return; }
  if (ok.length > 300) { toast('Bir seferde en çok 300 öğe çoğaltılabilir'); return; }
  if (dx === undefined) { dx = Math.round(boxOf(ok).w) + 24; dy = 0; }
  onceNew(fresh => { S.multi = new Set(fresh.map(c => c.id)); S.sel = null; if (fresh.length === 1) { S.sel = fresh[0].id; S.multi.clear(); } render(); });
  send({ type: 'paste', cards: ok.map(c => ({ ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) })), links });
}

// Alt and drag: the original stays, a picture of it follows the pointer.
let altDrag = null;
stage.addEventListener('pointerdown', e => {
  if (!e.altKey || e.button !== 0 || S.tool !== 'select' || S.space || !handsFree(e) || e.target.closest('.handle, .social')) return;
  const c = card(e.target.closest('.card')?.dataset.id); if (!c) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const ids = S.multi.has(c.id) ? [...S.multi] : [c.id];
  altDrag = { pid: e.pointerId, sx: e.clientX, sy: e.clientY, ids, dx: 0, dy: 0, els: null };
  stage.setPointerCapture(e.pointerId);
}, true);
function altEnd(put) {
  const d = altDrag; if (!d) return; altDrag = null;
  d.els?.forEach(x => x.el.remove()); snapEnd(); document.body.classList.remove('copying');
  if (!d.els) { if (put) { S.multi.clear(); S.sel = d.ids[0]; render(); } return; }
  if (put) duplicate(d.dx, d.dy, d.ids);
}
stage.addEventListener('pointermove', e => {
  const d = altDrag; if (!d || e.pointerId !== d.pid) return;
  e.stopImmediatePropagation();
  let dx = (e.clientX - d.sx) / S.view.z, dy = (e.clientY - d.sy) / S.view.z;
  if (!d.els) {
    if (Math.hypot(dx, dy) * S.view.z < 4) return;
    const was = [S.multi, S.sel]; S.multi = new Set(d.ids); S.sel = null;
    const all = copiedCards().cards; [S.multi, S.sel] = was;
    d.els = all.slice(0, 200).map(c => {
      const r = rectOf(c), src = cardEls.get(c.id), el = src && !/^(embed|video|pdf|player|chat)$/.test(c.kind) ? src.cloneNode(true) : document.createElement('div');
      delete el.dataset.id; el.querySelectorAll('.handle, .shPlus').forEach(h => h.remove());
      if (!el.className) { el.className = 'card'; Object.assign(el.style, { width: r.w + 'px', height: r.h + 'px' }); }
      el.classList.remove('sel', 'culled'); el.classList.add('copyGhost'); el.style.zIndex = 9000; world.append(el);
      return { el, x: r.x, y: r.y };
    });
    d.box = boxOf(all); snapStart([]); document.body.classList.add('copying');
  }
  const s = snapTo({ ...d.box, x: d.box.x + dx, y: d.box.y + dy }, e); dx += s.x; dy += s.y;
  d.dx = Math.round(dx); d.dy = Math.round(dy);
  for (const x of d.els) { x.el.style.left = x.x + d.dx + 'px'; x.el.style.top = x.y + d.dy + 'px'; }
}, true);
stage.addEventListener('pointerup', e => { if (altDrag?.pid === e.pointerId) { e.stopImmediatePropagation(); altEnd(true); } }, true);
stage.addEventListener('pointercancel', e => { if (altDrag?.pid === e.pointerId) altEnd(false); }, true);

/* ---------- the arrows move what is selected ---------- */
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
let nudgeT = 0, nudgeSent = 0, movingIds = new Set();
const nudgeSend = () => { clearTimeout(nudgeT); nudgeT = 0; nudgeSent = performance.now(); const moves = [...movingIds].map(card).filter(Boolean).map(c => ({ id: c.id, x: c.x, y: c.y })); if (moves.length) send({ type: 'batch', col: 'move', id: 'group', moves }); };
function nudgeDone() { if (!movingIds.size) return; nudgeSend(); const ids = [...movingIds]; movingIds = new Set(); flowAll(ids); }
function nudge(dx, dy) {
  const ids = new Set(pickedIds());
  for (const id of [...ids]) { const c = card(id); if (c?.kind === 'section') sectionKids(c).forEach(k => ids.add(k.id)); }
  const cards = [...ids].map(card).filter(c => c && !c.locked && !(c.owner && c.owner !== S.me));
  if (!cards.length) return;
  for (const c of cards) {
    c.x += dx; c.y += dy; movingIds.add(c.id); drop(c.id, c.x, c.y);
    const d = disp[c.id]; if (d) { Object.assign(d, { x: c.x, y: c.y, tx: c.x, ty: c.y }); place(c.id); }
    lastPos[c.id] = { x: c.x, y: c.y, t: performance.now() };
  }
  renderLinks(); renderCtx(); renderMulti();
  const wait = SEND_MS - (performance.now() - nudgeSent);
  if (wait <= 0) nudgeSend(); else if (!nudgeT) nudgeT = setTimeout(nudgeSend, wait);
  clearTimeout(nudge.t); nudge.t = setTimeout(nudgeDone, 500);
}

/* ---------- the next card beside this one ---------- */
// The first free place that way: what lies there is stepped over.
function freeSpot(r, side, w, h, gap) {
  const step = { r: [1, 0], l: [-1, 0], b: [0, 1], t: [0, -1] }[side];
  const at = { x: side === 'r' ? r.x + r.w + gap : side === 'l' ? r.x - w - gap : r.x + (r.w - w) / 2, y: side === 'b' ? r.y + r.h + gap : side === 't' ? r.y - h - gap : r.y + (r.h - h) / 2, w, h };
  const others = visible().filter(c => c.kind !== 'section' && c.kind !== 'draw' && c.kind !== 'pin').map(rectOf);
  for (let i = 0; i < 40; i++) {
    const hit = others.find(o => o.x < at.x + w - 1 && o.x + o.w > at.x + 1 && o.y < at.y + h - 1 && o.y + o.h > at.y + 1); if (!hit) break;
    if (step[0]) at.x = step[0] > 0 ? hit.x + hit.w + gap : hit.x - w - gap; else at.y = step[1] > 0 ? hit.y + hit.h + gap : hit.y - h - gap;
  }
  return { x: Math.round(at.x), y: Math.round(at.y) };
}
// bring a place into view, only if it is outside
function showSpot(r) {
  const v = S.view, x = r.x * v.z + v.x, y = r.y * v.z + v.y, w = r.w * v.z, h = r.h * v.z;
  const dx = x < 40 ? 40 - x : x + w > innerWidth - 40 ? innerWidth - 40 - x - w : 0, dy = y < 80 ? 80 - y : y + h > innerHeight - 110 ? innerHeight - 110 - y - h : 0;
  if (dx || dy) animateView({ ...v, x: v.x + dx, y: v.y + dy }, 260);
}
function nextNote(c) {
  const r = rectOf(c), at = freeSpot({ ...r, h: CARD_H }, 'r', CARD_W, CARD_H, 24); at.y = c.kind ? at.y : Math.round(r.y);
  if (S.editing) stopEditing();
  S.multi.clear();
  onceNew(fresh => { const n = fresh.find(x => x.owner === S.me) || fresh[0]; S.sel = n.id; render(); });
  send({ type: 'create', ...at, tasks: !!c.tasks, color: c.kind ? S.lastColor : c.color });
  showSpot({ ...at, w: CARD_W, h: CARD_H });
}
function nextShape(c, side, at) {
  const r = rectOf(c); at ||= freeSpot(r, side, r.w, r.h, 80);
  onceNew(fresh => { const n = fresh.find(x => x.kind === 'shape'); if (!n) return; S.multi.clear(); S.sel = n.id; render(); editShapeText(n); });
  send({ type: 'paste', id: c.id, item: S.linkStyle || 'elbow', cards: [{ id: 'n', kind: 'shape', shape: c.shape, color: c.color, w: r.w, h: r.h, ...at, title: '', body: '', done: [] }], links: [] });
  showSpot({ ...at, w: r.w, h: r.h });
}
const growsShape = c => c?.kind === 'shape' && c.shape !== 'text' && !isTag(c.shape) && !isSticker(c.shape) && !c.locked;

/* ---------- "+" on the sides of a selected shape ---------- */
const PLUS_SIDES = [['t', 'Üstüne bağlı şekil ekle'], ['r', 'Sağına bağlı şekil ekle'], ['b', 'Altına bağlı şekil ekle'], ['l', 'Soluna bağlı şekil ekle']];
const _shapeHTMLHands = shapeHTML;
shapeHTML = function (c, handles) {
  const html = _shapeHTMLHands(c, handles);
  return handles && growsShape(c) && canEditHere() ? html + PLUS_SIDES.map(([s, t]) => `<button class="shPlus ${s}" data-shplus="${s}" title="${t}" aria-label="${t}"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button>`).join('') : html;
};
let plusDrag = null; // a click adds a shape; a drag draws a connector from here
stage.addEventListener('pointerdown', e => {
  const b = e.target.closest('[data-shplus]'); if (!b || e.button !== 0 || !handsFree(e)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  plusDrag = { id: b.closest('.card').dataset.id, side: b.dataset.shplus, pid: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
  stage.setPointerCapture(e.pointerId);
}, true);
stage.addEventListener('pointermove', e => {
  const p = plusDrag; if (!p || p.pid !== e.pointerId) return;
  e.stopImmediatePropagation();
  const A = card(p.id); if (!A) return;
  if (!p.moved && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5) return;
  p.moved = true; const w = toWorld(e.clientX, e.clientY);
  $('#ghost').setAttribute('d', curve(anchor(rectOf(A), w.x, w.y), w));
}, true);
function plusEnd(e, ok) {
  const p = plusDrag; if (!p || p.pid !== e.pointerId) return;
  e.stopImmediatePropagation(); plusDrag = null; $('#ghost').setAttribute('d', '');
  const c = card(p.id); if (!c || !ok) return;
  if (!p.moved) { nextShape(c, p.side); return; }
  const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card'), to = card(under?.dataset.id);
  if (to && to.kind !== 'section') { if (to.id !== c.id) send({ type: 'link', id: c.id, to: to.id, item: S.linkStyle || 'elbow' }); return; }
  const w = toWorld(e.clientX, e.clientY), r = rectOf(c); // dropped on nothing: the new shape goes there
  nextShape(c, p.side, { x: Math.round(w.x - r.w / 2), y: Math.round(w.y - r.h / 2) });
}
stage.addEventListener('pointerup', e => plusEnd(e, true), true);
stage.addEventListener('pointercancel', e => plusEnd(e, false), true);

/* ---------- the eraser: a stroke it touches goes, whole ---------- */
let rub = null;
const strokePts = new WeakMap(); // card → its points
function ptsOf(c) {
  let p = strokePts.get(c);
  if (!p) { const n = (c.body.match(/-?\d+(?:\.\d+)?/g) || []).map(Number); p = []; for (let i = 0; i + 1 < n.length; i += 2) p.push([n[i], n[i + 1]]); strokePts.set(c, p); }
  return p;
}
function segDist(px, py, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}
function rubAt(sx, sy) {
  const w = toWorld(sx, sy);
  for (const c of S.board.cards) {
    if (c.kind !== 'draw' || c.hidden || c.locked || rub.ids.has(c.id)) continue;
    const reach = PEN_SIZES[c.minutes || 1] / 2 + 9 / S.view.z, x = w.x - c.x, y = w.y - c.y;
    if (x < -reach || y < -reach || x > c.w + reach || y > c.h + reach) continue;
    const p = ptsOf(c);
    if (p.some((q, i) => segDist(x, y, p[Math.max(0, i - 1)], q) < reach)) { rub.ids.add(c.id); cardEls.get(c.id)?.classList.add('rubbed'); }
  }
}
stage.addEventListener('pointerdown', e => {
  if (S.tool !== 'eraser' || e.button !== 0 || S.space || !S.board || S.locked || (e.pointerType === 'touch' && touches.size > 1)) return;
  if (!can('delete')) { deniedToast('delete'); return; }
  e.stopPropagation(); e.preventDefault();
  stage.setPointerCapture?.(e.pointerId);
  rub = { pid: e.pointerId, ids: new Set(), x: e.clientX, y: e.clientY }; rubAt(e.clientX, e.clientY);
}, true);
addEventListener('pointermove', e => {
  if (!rub || e.pointerId !== rub.pid) return;
  if (touches.size > 1) { rubEnd(false); return; } // a pinch after all
  const n = Math.ceil(Math.hypot(e.clientX - rub.x, e.clientY - rub.y) / 8) || 1, x0 = rub.x, y0 = rub.y;
  for (let i = 1; i <= n; i++) rubAt(x0 + (e.clientX - x0) * i / n, y0 + (e.clientY - y0) * i / n);
  rub.x = e.clientX; rub.y = e.clientY;
});
function rubEnd(ok) {
  const r = rub; rub = null; if (!r) return;
  if (ok && r.ids.size) send({ type: 'batch', col: 'delete', ids: [...r.ids] });
  setTimeout(() => r.ids.forEach(id => cardEls.get(id)?.classList.remove('rubbed')), ok ? 1500 : 0); // back, if the server said no
}
addEventListener('pointerup', e => { if (rub?.pid === e.pointerId) rubEnd(true); });
addEventListener('pointercancel', e => { if (rub?.pid === e.pointerId) rubEnd(false); });

/* ---------- keys ---------- */
addEventListener('keydown', e => {
  if (e.key === 'Escape' && altDrag) { e.preventDefault(); e.stopImmediatePropagation(); altEnd(false); return; }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === 'Enter' && !e.shiftKey && !e.altKey && S.board && !S.locked && $('#modal').hidden && canEditHere()) {
    const typed = $('#shapeEdit'), c = card(typed?.dataset.id || S.editing || S.sel);
    const inNote = S.editing && e.target.closest?.('#editor') && c && !c.kind;
    if (!c || !(typed || inNote || handsFree(e))) return;
    if (growsShape(c)) { e.preventDefault(); e.stopImmediatePropagation(); closeShapeText(); nextShape(c, 'r'); }
    else if (!c.kind || c.kind === 'shape') { e.preventDefault(); e.stopImmediatePropagation(); nextNote(c); }
    return;
  }
  if (!handsFree(e)) return;
  if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'd') { e.preventDefault(); e.stopImmediatePropagation(); if (pickedIds().length) duplicate(); else toast('Önce bir kart seç'); return; }
  const a = ARROWS[e.key];
  if (a && !mod && !e.altKey && pickedIds().length) { e.preventDefault(); e.stopImmediatePropagation(); const n = e.shiftKey ? 10 : 1; nudge(a[0] * n, a[1] * n); }
}, true);
addEventListener('pagehide', nudgeDone);
ACTIONS.push(['Çoğalt', '⌘D', () => duplicate()], ['Silgi', '⇧M', () => setTool('eraser')]);
