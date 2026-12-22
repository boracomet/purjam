'use strict';
// Emotes: emoji flung over the canvas that everyone sees and nobody has to
// clean up. They live beside the stamps (E): choose one, then click, or hold to
// keep them coming; ⇧E flings the last one from the cursor. Two raised hands
// that meet are a high five.

const EMOTES = ['👏', '❤️', '😂', '🎉', '🔥', '👀', '💯', '✋'];
const HAND = '✋', EMOTE_MS = 130;
let emoteOn = false, emoteNow = EMOTES.includes(localStorage.emote) ? localStorage.emote : '👏';
let flingT = 0, flingAt = null, lastFling = 0, flingId = -1, overAt = null;
const handsUp = new Map(); // who → { x, y, t, el, name }

/* ---------- showing one ---------- */

const emoScreen = (x, y) => [x * S.view.z + S.view.x, y * S.view.z + S.view.y];
function emoFly(e, x, y, n = 1) {
  const [sx, sy] = emoScreen(x, y);
  if (sx < -40 || sy < -40 || sx > innerWidth + 40 || sy > innerHeight + 200 || document.hidden) return;
  const calm = aiStill.matches;
  for (let i = 0; i < n && document.querySelectorAll('.emo').length < 90; i++) {
    const el = document.createElement('div'); el.className = 'emo'; el.textContent = e; document.body.append(el);
    const dx = (Math.random() - .5) * 110, up = 150 + Math.random() * 130, r = (Math.random() - .5) * 50, k = .8 + Math.random() * .6;
    const at = (x2, y2, s, deg) => `translate(${sx + x2}px, ${sy + y2}px) translate(-50%, -50%) scale(${s}) rotate(${deg}deg)`;
    el.animate(calm ? [{ transform: at(0, 0, 1, 0), opacity: 1 }, { transform: at(0, 0, 1, 0), opacity: 0 }] : [
      { transform: at(0, 0, .3, 0), opacity: 0 }, { transform: at(dx * .2, -up * .2, k * 1.15, r * .3), opacity: 1, offset: .14 },
      { transform: at(dx * .9, -up * .7, k, -r), opacity: 1, offset: .62 }, { transform: at(dx * .6, -up, k * .9, r), opacity: 0 }],
    { duration: calm ? 900 : 1300 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.4,1)' }).finished.catch(() => {}).then(() => el.remove());
  }
}
function handDown(who) { const h = handsUp.get(who); if (!h) return; clearTimeout(h.off); h.el.remove(); handsUp.delete(who); }
function handUp(who, name, x, y) {
  let h = handsUp.get(who);
  if (!h) {
    h = { el: document.createElement('div') }; h.el.className = 'emo emoHand'; h.el.textContent = HAND;
    const s = document.createElement('small'); s.dataset.user = ''; s.textContent = name; h.el.append(s); document.body.append(h.el); handsUp.set(who, h);
  }
  Object.assign(h, { x, y, name, t: performance.now() });
  clearTimeout(h.off); h.off = setTimeout(() => handDown(who), 3500);
  placeHand(h);
  for (const [other, o] of handsUp) {
    if (other === who || Math.hypot(o.x - x, o.y - y) > 170) continue;
    const mx = (o.x + x) / 2, my = (o.y + y) / 2, [sx, sy] = emoScreen(mx, my);
    handDown(who); handDown(other);
    if (sx > 0 && sy > 0 && sx < innerWidth && sy < innerHeight) { if (!aiStill.matches) burst(sx, sy); emoFly('🙌', mx, my, 5); }
    if (who === S.me || other === S.me) {
      if (flingAt) flingEnd();
      const el = document.createElement('div'); el.className = 'emo emoFive'; el.dataset.user = ''; el.setAttribute('role', 'status');
      el.textContent = tr('{} ile çak!').replace('{}', who === S.me ? o.name : name);
      el.style.transform = `translate(${Math.min(innerWidth - 90, Math.max(90, sx))}px, ${Math.min(innerHeight - 40, sy + 46)}px) translate(-50%, -50%)`;
      document.body.append(el); setTimeout(() => el.remove(), 2200);
    }
    break;
  }
}
function placeHand(h) { const [x, y] = emoScreen(h.x, h.y); h.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -60%)`; }
const _applyViewE = applyView;
applyView = function (...a) { _applyViewE(...a); for (const h of handsUp.values()) placeHand(h); };

const _onMessageE = onMessage;
onMessage = function (m) {
  _onMessageE(m);
  if (!m.emote || m.from === S.me || m.canvas !== S.canvas || peerPage(S.board?.people[m.from]) !== curPage()) return;
  if (m.emote === HAND) handUp(m.from, m.name, m.x, m.y); else emoFly(m.emote, m.x, m.y);
};

/* ---------- flinging one ---------- */

function fling(cx, cy) {
  if (!can('comment') || !S.board) return;
  const w = toWorld(cx, cy), hand = emoteNow === HAND;
  lastFling = performance.now();
  send({ type: 'emote', name: emoteNow, x: Math.round(w.x), y: Math.round(w.y) });
  if (hand) handUp(S.me, S.name, w.x, w.y); else emoFly(emoteNow, w.x, w.y);
}
function flingEnd() { clearInterval(flingT); flingT = 0; flingAt = null; flingId = -1; }
const setFling = on => { emoteOn = on; document.body.classList.toggle('flinging', on && S.tool === 'stamp'); };

addEventListener('pointermove', e => { overAt = [e.clientX, e.clientY]; if (flingAt && e.pointerId === flingId) flingAt = overAt; }, { capture: true, passive: true });
stage.addEventListener('pointerdown', e => {
  if (!emoteOn || S.tool !== 'stamp' || e.button) return;
  e.stopImmediatePropagation(); e.preventDefault();
  flingAt = [e.clientX, e.clientY]; flingId = e.pointerId;
  fling(...flingAt); clearInterval(flingT);
  flingT = setInterval(() => { if (flingAt) fling(...flingAt); }, EMOTE_MS);
}, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { if (e.pointerId === flingId) flingEnd(); }, true);
addEventListener('blur', flingEnd);

document.addEventListener('keydown', e => {
  if (!e.shiftKey || e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== 'e' || e.target.closest('input, textarea, [contenteditable]') || !$('#modal').hidden) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (performance.now() - lastFling > EMOTE_MS) fling(...(overAt || [innerWidth / 2, innerHeight / 2]));
}, true);

/* ---------- choosing one: a second row under the stamps ---------- */

openStampPop = function () {
  const pop = $('#stampPop'), b = $('#stampBtn').getBoundingClientRect(), may = canEditHere();
  pop.innerHTML = `${may ? `<div class="spRow"><small>Damga</small>${STAMPS.map(e => `<button data-pick="${e}" class="${!emoteOn && e === S.stamp ? 'on' : ''}" title="${e} damgası">${e}</button>`).join('')}</div>` : ''}
    <div class="spRow"><small>Fırlat</small>${EMOTES.map(e => `<button data-emote="${e}" class="${emoteOn && e === emoteNow ? 'on' : ''}" ${e === HAND ? 'title="Çak! Biri yanında elini kaldırsın"' : ''}>${e}</button>`).join('')}</div>
    <span class="spHint">${emoteOn ? (emoteNow === HAND ? 'Basılı tut; elleriniz buluşunca çakarsınız' : 'Tıkla ya da basılı tut · herkes görür, iz bırakmaz') : 'Karta tıkla: damga bas · tekrar tıkla: kaldır'}</span>`;
  pop.hidden = false;
  pop.style.left = Math.min(innerWidth - pop.offsetWidth - 8, Math.max(8, b.left + b.width / 2 - pop.offsetWidth / 2)) + 'px';
  pop.style.top = b.top - pop.offsetHeight - 10 + 'px';
};
$('#stampPop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.emote) { emoteNow = localStorage.emote = b.dataset.emote; setFling(true); openStampPop(); }
  else if (b.dataset.pick) { setFling(false); openStampPop(); }
});
const _setToolE = setTool;
setTool = function (t) { if (t !== 'stamp') flingEnd(); _setToolE(t); setFling(emoteOn); };
