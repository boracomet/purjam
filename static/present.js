/* Presenting: every section is a slide, in reading order. The others on the
   canvas are taken along and may step out. "Bring everyone to me" is the same
   thing once. The server only passes the message on (see look in media.go). */
'use strict';

const PR = { on: false, i: 0, list: [], beat: 0, follow: null, left: new Set(), back: null, seen: 0 };
const secIn = (a, b) => a !== b && a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
function inRows(list) { // in reading order: row by row, each from the left
  const rows = [];
  for (const s of [...list].sort((a, b) => a.y - b.y)) { const row = rows.find(r => s.y < r[0].y + r[0].h / 2); row ? row.push(s) : rows.push([s]); }
  return rows.flatMap(r => r.sort((a, b) => a.x - b.x));
}
function slidesNow() {
  const all = S.board.cards.filter(c => c.kind === 'section' && !c.hidden);
  return inRows(all.filter(a => !all.some(b => secIn(a, b)))).map(s => s.id);
}
// Where a slide is and its name, nothing once it is gone. On a design page slides are frames: designshow.js.
function slideOf(id) { const c = card(id); return c && { ...rectOf(c), name: c.title }; }
const prMask = document.createElement('div'); prMask.id = 'prMask'; prMask.hidden = true;
const prBar = document.createElement('div'); prBar.id = 'prBar'; prBar.hidden = true; prBar.setAttribute('role', 'toolbar');
const lookBar = document.createElement('div'); lookBar.id = 'lookBar'; lookBar.hidden = true; lookBar.setAttribute('role', 'status');
document.body.append(prMask, prBar, lookBar);
const viewOf = (r, pad, foot) => { const z = Math.max(.05, Math.min(4, (innerWidth - pad * 2) / r.w, (innerHeight - pad - foot) / r.h)); return { z, x: (innerWidth - r.w * z) / 2 - r.x * z, y: pad + (innerHeight - pad - foot - r.h * z) / 2 - r.y * z }; };

function slideView(r) { const small = innerWidth < 700; return viewOf(r, small ? 16 : 40, small ? 84 : 76); }

function startPresent() {
  if (!S.board || PR.on) return;
  const list = slidesNow();
  if (!list.length) { toast('Sunum için önce bölüm ekle: her bölüm bir slayt olur'); return; }
  if (S.editing) stopEditing();
  S.sel = null; S.multi.clear(); lookOff(); closeChat(); togglePlus(false); $('#timerPop').hidden || $('#timerChip').click();
  Object.assign(PR, { on: true, list, i: Math.max(0, list.indexOf(PR.last)), back: { ...S.view } });
  document.body.classList.add('presenting'); prMask.hidden = prBar.hidden = false; render();
  document.documentElement.requestFullscreen?.().then(() => setTimeout(() => PR.on && showSlide(), 80), () => {});
  showSlide(); PR.beat = setInterval(tellSlide, 5000);
}
function stopPresent() {
  if (!PR.on) return;
  PR.on = false; PR.last = PR.list[PR.i]; clearInterval(PR.beat); document.body.classList.remove('presenting'); prMask.hidden = prBar.hidden = true;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (can('present')) send({ type: 'look', item: 'stop' });
  animateView(PR.back);
}
const slideRect = () => slideOf(PR.list[PR.i]);
function showSlide(step = 0) {
  PR.list = PR.list.filter(id => slideOf(id)); if (!PR.list.length) { stopPresent(); return; }
  PR.i = Math.max(0, Math.min(PR.list.length - 1, PR.i + step));
  const c = slideRect(); animateView(slideView(c), 380); tellSlide();
  prBar.innerHTML = `<button data-pr="-1" ${PR.i ? '' : 'disabled'} title="Önceki" aria-label="Önceki">${emSVG('<path d="M14.5 6l-6 6 6 6"/>')}</button><span><b data-user>${esc(c.name)}</b><small>${PR.i + 1} / ${PR.list.length}</small></span><button data-pr="1" ${PR.i < PR.list.length - 1 ? '' : 'disabled'} title="Sonraki" aria-label="Sonraki">${emSVG('<path d="M9.5 6l6 6-6 6"/>')}</button><button data-pr="x" title="Sunumu bitir (Esc)" aria-label="Sunumu bitir (Esc)">${I.x}</button>`;
}
function tellSlide() { const r = slideRect(); if (PR.on && r && can('present')) send({ type: 'look', item: 'present', x: r.x, y: r.y, w: r.w, h: r.h }); }
prBar.addEventListener('click', e => { const a = e.target.closest('[data-pr]')?.dataset.pr; if (a === 'x') stopPresent(); else if (a) showSlide(+a); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && PR.on) stopPresent(); });
addEventListener('resize', () => { if (PR.on) showSlide(); });
const _applyViewP = applyView;
applyView = function () {
  _applyViewP();
  if (!PR.on) return;
  const r = slideRect(), v = S.view; if (!r) return;
  Object.assign(prMask.style, { left: r.x * v.z + v.x + 'px', top: r.y * v.z + v.y + 'px', width: r.w * v.z + 'px', height: r.h * v.z + 'px', borderRadius: 8 * v.z + 'px' });
};
addEventListener('keydown', e => {
  const typing = e.target.closest?.('input, textarea, select, [contenteditable]');
  if (PR.on) {
    if (e.metaKey || e.ctrlKey || typing) return;
    const go = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, Enter: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Backspace: -1 }[e.key];
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') stopPresent(); else if (e.key === 'Home') { PR.i = 0; showSlide(); } else if (e.key === 'End') { PR.i = PR.list.length - 1; showSlide(); } else if (go) showSlide(go);
    return;
  }
  if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyP' && !typing && $('#modal').hidden && S.board && !S.locked) { e.preventDefault(); e.stopImmediatePropagation(); startPresent(); }
}, true);
// The canvas behind stays put: a tap on the right half goes on, on the left half back
stage.addEventListener('pointerdown', e => {
  if (!PR.on || e.target.closest('.emBody, video, iframe')) return;
  if (e.target.closest('.emShield')) return; // a video on the slide may be played
  e.preventDefault(); e.stopImmediatePropagation(); if (e.button === 0) showSlide(e.clientX < innerWidth / 3 ? -1 : 1);
}, true);
stage.addEventListener('wheel', e => { if (PR.on) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
stage.addEventListener('dblclick', e => { if (PR.on) e.stopImmediatePropagation(); }, true);

/* ---------- being taken along ---------- */
function gather() {
  if (!S.board || !can('present')) return;
  const n = persons().length - 1; if (n < 1) { toast('Bu canvasta şu an başka kimse yok'); return; }
  const a = toWorld(0, 0), b = toWorld(innerWidth, innerHeight);
  send({ type: 'look', item: 'gather', x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }); toast('Herkes yanına çağrıldı');
}
const busyHere = () => S.editing || !$('#modal').hidden || !picBox.hidden || PR.on || document.activeElement?.closest?.('input, textarea, [contenteditable]');
function goLook(m) {
  if (m.page && S.full?.pages?.some(p => p.id === m.page) && S.page !== m.page) setPage(m.page);
  animateView(viewOf(m, m.look === 'present' ? 56 : 0, m.look === 'present' ? 76 : 0), 500);
}
function lookSay(name, text, buttons) {
  lookBar.innerHTML = `<span><b data-user>${esc(name)}</b> ${esc(tr(text))}</span>${buttons.map(([a, t]) => `<button data-look="${a}">${esc(tr(t))}</button>`).join('')}`; lookBar.hidden = false;
}
function lookOff() { lookBar.hidden = true; PR.follow = null; clearTimeout(PR.seen); }
const _onMessageP = onMessage;
onMessage = function (m) {
  _onMessageP(m);
  if (!m.look || m.from === S.me || m.canvas !== S.canvas) return;
  if (m.look === 'gather') {
    if (PR.on) return;
    PR.back = { ...S.view }; PR.call = m;
    if (busyHere()) lookSay(m.name, 'seni yanına çağırıyor', [['go', 'Git'], ['off', 'Kapat']]);
    else { goLook(m); lookSay(m.name, 'seni yanına getirdi', [['back', 'Geri dön'], ['off', 'Kapat']]); }
    clearTimeout(PR.seen); PR.seen = setTimeout(lookOff, 9000); return;
  }
  if (m.look === 'stop') { PR.left.delete(m.from); if (PR.follow?.from === m.from || PR.call?.from === m.from) lookOff(); return; }
  if (PR.on) return;
  const was = PR.follow, same = was && was.from === m.from && was.x === m.x && was.y === m.y && was.w === m.w && was.h === m.h; PR.call = m;
  clearTimeout(PR.seen); PR.seen = setTimeout(lookOff, 13000);
  if (PR.left.has(m.from) || (!was && busyHere())) { if (lookBar.hidden || was) { PR.follow = null; lookSay(m.name, 'sunum yapıyor', [['go', 'Takip et']]); } return; }
  PR.follow = m; if (!same) { goLook(m); lookSay(m.name, 'sunum yapıyor', [['leave', 'Takibi bırak']]); }
};
function unfollow() { if (!PR.follow) return; PR.left.add(PR.follow.from); PR.follow = null; lookSay(PR.call.name, 'sunum yapıyor', [['go', 'Takip et']]); }
lookBar.addEventListener('click', e => {
  const a = e.target.closest('[data-look]')?.dataset.look; if (!a) return;
  if (a === 'leave') { unfollow(); return; }
  if (a === 'go') { PR.left.delete(PR.call.from); if (S.editing) stopEditing(); goLook(PR.call); if (PR.call.look === 'present') { PR.follow = PR.call; lookSay(PR.call.name, 'sunum yapıyor', [['leave', 'Takibi bırak']]); } else lookOff(); return; }
  if (a === 'back') animateView(PR.back);
  lookOff();
});
// moving the view yourself is stepping out
stage.addEventListener('wheel', () => unfollow(), { passive: true });
stage.addEventListener('pointerdown', () => unfollow());
