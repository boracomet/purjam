/* Phones and tablets: press and hold for the canvas menu, panels that stay
   above the on-screen keyboard, and new templates shown whole. */
'use strict';

/* ---------- press and hold on empty canvas ---------- */
// Android sends contextmenu by itself, iPhones and iPads do not
let hold = 0, holdAt = null;
const holdOff = () => { clearTimeout(hold); hold = 0; holdAt = null; };
stage.addEventListener('pointerdown', e => {
  holdOff();
  if (e.pointerType !== 'touch' || touches.size > 1 || !S.board || S.locked || S.editing || S.tool !== 'select' && S.tool !== 'hand') return;
  const c = card(e.target.closest('.card')?.dataset.id);
  if (c && c.kind !== 'section') return;
  holdAt = { x: e.clientX, y: e.clientY };
  hold = setTimeout(() => {
    const p = holdAt; holdOff(); if (!p || touches.size !== 1) return;
    S.pan = null; S.drag = null; stage.classList.remove('panning'); lastTap = null; ctxHeld = performance.now();
    navigator.vibrate?.(10); openCtxMenu(p.x, p.y);
  }, 500);
}, true);
stage.addEventListener('pointermove', e => { if (holdAt && Math.hypot(e.clientX - holdAt.x, e.clientY - holdAt.y) > 8) holdOff(); }, true);
for (const t of ['pointerup', 'pointercancel']) addEventListener(t, holdOff, true);
// the finger that opened the menu is lifted over it: that is not a choice
let ctxHeld = 0;
ctxMenu.addEventListener('click', e => { if (performance.now() - ctxHeld < 350) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

/* ---------- the on-screen keyboard ---------- */
if (window.visualViewport) {
  const vv = visualViewport, root = document.documentElement;
  const keyboard = () => {
    const h = vv.scale > 1.05 ? 0 : Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    root.style.setProperty('--kb', (h > 80 ? h : 0) + 'px');
    document.body.classList.toggle('kbOpen', h > 80);
  };
  vv.addEventListener('resize', keyboard); vv.addEventListener('scroll', keyboard); keyboard();
}

/* ---------- the main menu: a tap opens a group in place and closes the others ---------- */
$('#appMenu').addEventListener('click', e => {
  const head = e.target.closest('.amHead'); if (!head || !matchMedia('(max-width: 600px)').matches) return;
  const sub = head.parentElement, open = !sub.classList.contains('open');
  $$('#appMenu .amSub.open').forEach(x => x.classList.remove('open'));
  sub.classList.toggle('open', open); head.setAttribute('aria-expanded', open);
});

/* ---------- a new template on a phone ---------- */
const _messageTouch = onMessage;
onMessage = function (m) {
  _messageTouch(m);
  if (S.fitNew && Date.now() - S.fitNew < 4000 && S.multi.size > 1) { S.fitNew = 0; requestAnimationFrame(() => fitCards([...S.multi])); }
};
function fitCards(ids) {
  const rs = ids.map(card).filter(Boolean).map(rectOf); if (!rs.length) return;
  const x = Math.min(...rs.map(r => r.x)), y = Math.min(...rs.map(r => r.y)), w = Math.max(...rs.map(r => r.x + r.w)) - x, h = Math.max(...rs.map(r => r.y + r.h)) - y;
  const top = 72, z = Math.min(1, (innerWidth - 32) / w, (innerHeight - top - 90) / h);
  animateView({ z, x: (innerWidth - w * z) / 2 - x * z, y: top + (innerHeight - top - 90 - h * z) / 2 - y * z });
}
