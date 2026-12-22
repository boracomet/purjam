'use strict';
/* Design pages: presentations. Every frame is a slide, in reading order. The bar, the keys and taking
   the others along are those of present.js; here are the slides themselves and what helps making them:
   a page that starts with a first slide, a place for the next one beside the last, numbers in the
   order they play, and a button to start. */

/* ---------- showing them ---------- */

// A slide is drawn once, ahead of time, and only its picture moves: the next one always comes from the
// right, wherever its frame lies on the page, and nothing is drawn while it moves.
const dzShowEl = document.createElement('div'); dzShowEl.id = 'dzShow'; dzShowEl.hidden = true; document.body.append(dzShowEl);
const dzPics = new Map(); // slide → { cv, k, old }
let dzNowAt = '', dzMoving = 0, dzAheadT = 0, dzStillT = 0;

function dzPic(id) {
  const r = dzRect(id), k = Math.min(innerWidth / r.w, innerHeight / r.h), d = Math.min(2, devicePixelRatio || 1), w = Math.floor(r.w * k * d + .01) / d, h = Math.floor(r.h * k * d + .01) / d;
  let p = dzPics.get(id); if (!p) { p = { cv: document.createElement('canvas') }; dzPics.set(id, p); p.cv.style.visibility = 'hidden'; dzShowEl.append(p.cv); }
  const size = [w, h, d].join(); if (!p.old && p.size === size) return p.cv;
  p.old = false; p.size = size; p.cv.width = w * d; p.cv.height = h * d;
  Object.assign(p.cv.style, { width: w + 'px', height: h + 'px', left: Math.round((innerWidth - w) / 2) + 'px', top: Math.round((innerHeight - h) / 2) + 'px' });
  const c = p.cv.getContext('2d'), z = k * d; c.fillStyle = '#ffffff'; c.fillRect(0, 0, p.cv.width, p.cv.height);
  c.setTransform(z, 0, 0, z, -r.x * z, -r.y * z); dzDrawList(c, [id], 0, 0, r, { k: z, dpr: 1, alpha: 1, still: true });
  return p.cv;
}
function dzAhead(ms = 60) { // the ones beside it, while nothing moves
  clearTimeout(dzAheadT);
  dzAheadT = setTimeout(() => {
    if (!PR.on || !DZ.on) return; if (dzMoving) { dzAhead(); return; }
    const near = [PR.i, PR.i + 1, PR.i - 1].map(i => PR.list[i]).filter(id => id && dzNode(id));
    for (const [id, p] of dzPics) if (!near.includes(id)) { p.cv.width = 0; p.cv.remove(); dzPics.delete(id); }
    const todo = near.find(id => { const p = dzPics.get(id); return !p || p.old || !p.warm; }); if (!todo) return;
    const cv = dzPic(todo); createImageBitmap(cv, 0, 0, 1, 1).catch(() => {}); // has it drawn now, not when it is first seen
    dzPics.get(todo).warm = true; dzAhead(30);
  }, ms);
}
const _slideMoveD = slideMove;
slideMove = function (r) {
  if (!DZ.on) { _slideMoveD(r); return; }
  const id = PR.list[PR.i], was = dzNowAt, way = Math.sign(PR.i - PR.list.indexOf(was)), old = was !== id && PR.list.includes(was) && dzPics.get(was)?.cv, cv = dzPic(id);
  for (const p of dzPics.values()) { p.cv.getAnimations().forEach(a => a.cancel()); p.cv.style.visibility = p.cv === cv || p.cv === old ? 'visible' : 'hidden'; }
  dzNowAt = id; clearTimeout(dzMoving); dzMoving = 0; dzAhead();
  if (!old) return;
  const end = () => { dzMoving = 0; old.style.visibility = 'hidden'; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { end(); return; }
  const how = { duration: 340, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'both' }, at = x => ({ transform: `translate3d(${x * innerWidth}px, 0, 0)` });
  cv.animate([at(way), at(0)], how); old.animate([at(0), at(-way)], how); dzMoving = setTimeout(end, 350);
};
const _slidesNowD = slidesNow, _slideOfD = slideOf, _startPresentD = startPresent, _stopPresentD = stopPresent, _dzDrawD = dzDraw;
slidesNow = function () { return DZ.on ? dzReading(dzTopFrames()) : _slidesNowD(); };
slideOf = function (id) { if (!DZ.on) return _slideOfD(id); const n = dzNode(id); return n && dzIsFrameTop(n) && !n.hid ? { ...dzRect(id), name: dzSlideName(n) } : null; };
startPresent = function () {
  if (!DZ.on || PR.on) { _startPresentD(); return; }
  if (!DZ.ready) return;
  if (!dzTopFrames().length) { toast('Sunum için önce çerçeve ekle: her çerçeve bir slayt olur'); return; }
  if (DZ.edit) dzEndText();
  const one = [...DZ.sel][0], from = one && dzPath(one)[0]; dzPop(''); dzTool('select'); dzSelect([]);
  PR.last = from && dzNode(from)?.t === 'frame' ? from : ''; // the one being worked on, or the first
  dzNowAt = ''; dzShowEl.hidden = false; _startPresentD(); dzStir();
  for (const id of dzAll(PR.list)) { const src = dzNode(id).src; if (src) dzImg(src).decode().catch(() => {}); }
  if (!localStorage.dzShown) { localStorage.dzShown = '1'; toast(matchMedia('(pointer: coarse)').matches ? 'Kaydırarak ilerle, bitince ✕ ile çık' : 'Ok tuşlarıyla ilerle, Esc ile çık'); }
};
stopPresent = function () {
  const on = PR.on; _stopPresentD(); if (!on) return;
  clearTimeout(dzAheadT); clearTimeout(dzStillT); clearTimeout(dzMoving); dzMoving = 0; dzShowEl.hidden = true; document.body.classList.remove('prStill');
  for (const p of dzPics.values()) { p.cv.width = 0; p.cv.remove(); } dzPics.clear(); dzPaint();
};
dzDraw = function () { // while presenting, a change of the design goes into the pictures
  mapSoon(); // the small map, when it is open
  if (!PR.on) { _dzDrawD(); dzHelp(); return; }
  const what = dzWhat; dzRaf = dzWhat = 0; if (!(what & 2)) return;
  for (const p of dzPics.values()) p.old = true;
  if (dzMoving) dzAhead(); else { if (dzPics.has(dzNowAt) && dzNode(dzNowAt)) dzPic(dzNowAt); dzAhead(); }
};

// The slide has the screen to itself: the bar goes away until the mouse moves.
function dzStir() {
  document.body.classList.remove('prStill'); clearTimeout(dzStillT);
  if (PR.on && DZ.on) dzStillT = setTimeout(() => { if (PR.on && !prBar.matches(':hover, :focus-within')) document.body.classList.add('prStill'); }, 2200);
}
addEventListener('pointermove', () => { if (PR.on) dzStir(); }, { passive: true });
let dzPress = null; // a tap on the right goes on, on the left third back; a swipe pulls the slides along
dzShowEl.addEventListener('pointerdown', e => { e.preventDefault(); dzPress = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; });
dzShowEl.addEventListener('pointerup', e => {
  const t = dzPress; dzPress = null; if (!t || !PR.on) return; const dx = e.clientX - t.x;
  showSlide(Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(e.clientY - t.y) ? (dx < 0 ? 1 : -1) : e.clientX < innerWidth / 3 ? -1 : 1);
});
dzShowEl.addEventListener('wheel', e => e.preventDefault(), { passive: false });
// moving about yourself is stepping out of someone else's presentation
dzEl.addEventListener('pointerdown', () => unfollow(), true); dzEl.addEventListener('wheel', () => unfollow(), { capture: true, passive: true });

/* ---------- making them ---------- */

// The slides of a page made for presenting: all its frames are wide ones. Empty for any other design.
function dzDeck() {
  const ids = dzTopFrames(), wide = id => { const n = dzNode(id); return n.w >= 1200 && Math.abs(n.w / n.h - 16 / 9) < .02; };
  return ids.length && ids.every(wide) ? dzReading(ids) : [];
}
// What a slide is called: its own name, or what stands largest on it.
function dzSlideName(n) {
  if (n.n) return n.n;
  const big = dzAll([n.id]).map(dzNode).filter(t => t.t === 'text' && !t.hid && (t.tx || '').trim()).sort((a, b) => (b.fs || 16) - (a.fs || 16))[0];
  return big ? big.tx.trim().split('\n')[0].slice(0, 40) : n.t === 'frame' ? tr('Slayt') : dzName(n);
}
function dzNextSpot(deck) { // beside the last one; after five a new row
  const last = dzRect(deck.at(-1)), row = deck.map(dzRect).filter(r => Math.abs(r.y - last.y) < last.h / 2), w = last.w, h = last.h;
  const at = row.length < 5 ? { x: last.x + w + 120, y: last.y, w, h } : { x: Math.min(...row.map(r => r.x)), y: Math.max(...row.map(r => r.y)) + h + 200, w, h };
  const rest = dzKids('').filter(id => !deck.includes(id)).map(id => dzAround(dzRect(id)));
  for (let i = 0; i < 20 && rest.some(r => r.x < at.x + w && r.x + r.w > at.x && r.y < at.y + h && r.y + r.h > at.y); i++) at.x += w + 120;
  return at;
}
function dzNewSlide() {
  if (!dzCan()) return; if (DZ.edit) dzEndText();
  const deck = dzDeck(), like = deck.length ? dzNode(deck.at(-1)) : null, m = dzMiddle(), b = deck.length ? dzNextSpot(deck) : { x: Math.round(m.x - 960), y: Math.round(m.y - 540), w: 1920, h: 1080 }, q = b.w / 1920;
  const f = like?.f || '#ffffff', n = parseInt(f.slice(1, 7), 16), dark = ((n >> 16) * 299 + (n >> 8 & 255) * 587 + (n & 255) * 114) / 1000 < 140, ink = dark ? '#ffffff' : '#17151f', dim = dark ? '#d2cedd' : '#6b6776';
  const ff = like && dzAll([like.id]).map(dzNode).filter(n => n.t === 'text').sort((a, b) => (b.fs || 16) - (a.fs || 16))[0]?.ff; // the letters of the slide before
  const id = dzId(), title = dzId(), text = (own, z, x, y, w, h, tx, fs, o) => ({ id: own, s: { t: 'text', p: id, z, x: x * q, y: y * q, w: w * q, h: h * q, tx: tr(tx), fs: Math.round(fs * q), ...(ff ? { ff } : {}), ...o } });
  dzBegin();
  dzDo([{ id, s: { t: 'frame', z: dzNextZ(''), x: b.x, y: b.y, w: b.w, h: b.h, f, ...(like?.f2 ? { f2: like.f2, ...(like.fa != null ? { fa: like.fa } : {}) } : {}) } },
    ...(deck.length ? [text(title, 1, 120, 110, 1680, 96, 'Başlık', 72, { f: ink, fw: 700 }), text(dzId(), 2, 120, 260, 1680, 60, 'Buraya bir iki cümle yaz.', 36, { f: dim, lh: 1.5 })]
      : [text(title, 1, 160, 400, 1600, 160, 'Sunumun adı', 128, { f: ink, fw: 700 }), text(dzId(), 2, 160, 590, 1600, 60, 'Kısa bir açıklama', 40, { f: dim })])]);
  dzEnd(); dzTool('select');
  const room = dzRoom(), z = Math.min(1, room.w / (b.w * 1.42), room.h / (b.h * 1.2)); // with the place for the next one in view
  animateView({ z, x: room.x + (room.w - b.w * 1.36 * z) / 2 - b.x * z, y: room.y + (room.h - b.h * z) / 2 - b.y * z });
  dzSelect([title]); if (!matchMedia('(pointer: coarse)').matches) dzEditText(title); // type right away; a phone's keyboard would cover it
}
// A new page for a presentation: it opens with its first slide.
let dzDeckFrom = null;
function addDeck() { dzDeckFrom = { page: curPage(), at: Date.now() }; addPage('design', tr('Sunum')); }
const _dzStartCardD = dzStartCard;
dzStartCard = function () {
  if (dzDeckFrom && DZ.ready && DZ.page !== dzDeckFrom.page) { const soon = Date.now() - dzDeckFrom.at < 15000; dzDeckFrom = null; if (soon && !DZ.nodes.size && dzCan()) dzNewSlide(); }
  _dzStartCardD();
};
const _dzFrameNewD = dzFrameNew;
dzFrameNew = function (name) { if (name === 'Sunum' && (!DZ.nodes.size || dzDeck().length)) dzNewSlide(); else _dzFrameNewD(name); };

const dzNext = document.createElement('button'); dzNext.className = 'dzNext'; dzNext.hidden = true; dzNext.setAttribute('aria-label', 'Yeni slayt');
dzNext.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>Yeni slayt</span>'; dzEl.append(dzNext);
dzNext.addEventListener('click', () => { dzNext.blur(); dzNewSlide(); });
$('#shareBtn').insertAdjacentHTML('beforebegin', '<button class="dzGo" id="dzGo" title="Sunumu başlat (⌥⇧P)" aria-label="Sunumu başlat" hidden><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg><span>Sunumu başlat</span></button>');
const dzGo = $('#dzGo'); dzGo.addEventListener('click', () => { dzGo.blur(); dzSelect([]); startPresent(); }); // from the beginning; the shortcut starts with the slide being worked on
function dzHelp() { // where the next slide goes, and the button once there is something to show
  const deck = DZ.on && DZ.ready ? dzDeck() : []; dzGo.hidden = !(DZ.on && DZ.ready && (deck.length || dzTopFrames().length));
  const on = deck.length && deck.length < 200 && dzCan() && DZ.tool === 'select' && !DZ.drag, r = on && dzNextSpot(deck), v = S.view, w = on && r.w * .34 * v.z, h = on && r.h * v.z;
  dzNext.hidden = !on || w < 26; if (dzNext.hidden) return;
  dzNext.style.cssText = `width:${w}px;height:${h}px;transform:translate(${r.x * v.z + v.x}px,${r.y * v.z + v.y}px)`; dzNext.classList.toggle('small', w < 78);
}

W_ART.deck = () => '<span class="mini mSlides"><i></i><i></i><i><svg viewBox="0 0 24 24"><path d="M8 5.2v13.6L19 12z"/></svg></i></span>';
const _dzToolsD = dzTools; dzTools = function () { _dzToolsD(); dzHelp(); };
const _exportPNGD = exportPNG;
exportPNG = function (print) { return DZ.on && print ? dzPdfSave([]) : _exportPNGD(print); };
