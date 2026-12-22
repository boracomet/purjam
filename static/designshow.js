'use strict';
/* Design pages: presenting. Every frame is a slide, in reading order, drawn live and over the whole
   screen. The bar, the keys and taking the others along are those of present.js. */

const _slidesNowD = slidesNow, _slideOfD = slideOf, _slideViewD = slideView, _startPresentD = startPresent;
slidesNow = function () { return DZ.on ? dzReading(dzTopFrames()) : _slidesNowD(); };
slideOf = function (id) { if (!DZ.on) return _slideOfD(id); const n = dzNode(id); return n && dzIsFrameTop(n) && !n.hid ? { ...dzRect(id), name: dzName(n) } : null; };
slideView = function (r) { return DZ.on ? viewOf(r, 0, 0) : _slideViewD(r); };
startPresent = function () {
  if (!DZ.on || PR.on) { _startPresentD(); return; }
  if (!DZ.ready) return;
  if (!dzTopFrames().length) { toast('Sunum için önce çerçeve ekle: her çerçeve bir slayt olur'); return; }
  if (DZ.edit) dzEndText();
  const one = [...DZ.sel][0], from = one && dzPath(one)[0]; dzPop(''); dzTool('select'); dzSelect([]);
  if (from && dzNode(from)?.t === 'frame') PR.last = from; // starts with the one being worked on
  _startPresentD(); dzStir();
};

// The slide has the screen to itself: the bar goes away until the mouse moves.
let dzStillT = 0;
function dzStir() {
  document.body.classList.remove('prStill'); clearTimeout(dzStillT);
  if (PR.on && DZ.on) dzStillT = setTimeout(() => { if (PR.on && !prBar.matches(':hover, :focus-within')) document.body.classList.add('prStill'); }, 2200);
}
addEventListener('pointermove', () => { if (PR.on) dzStir(); }, { passive: true });

dzEl.addEventListener('pointerdown', e => {
  if (!PR.on) { unfollow(); return; } // moving about yourself is stepping out of someone's presentation
  e.preventDefault(); e.stopImmediatePropagation(); if (e.button === 0) showSlide(e.clientX < innerWidth / 3 ? -1 : 1);
}, true);
for (const t of ['pointermove', 'pointerup', 'dblclick']) dzEl.addEventListener(t, e => { if (PR.on) { e.stopImmediatePropagation(); if (t === 'pointermove') dzStir(); } }, true);
dzEl.addEventListener('wheel', e => { if (PR.on) { e.preventDefault(); e.stopImmediatePropagation(); } else unfollow(); }, { capture: true, passive: false });

const dzShowMenu = b => tlMenu(b, [
  { label: 'Sunumu başlat', key: MOD === '⌘' ? '⌥⇧P' : 'Alt+⇧P', run: () => startPresent() },
  { label: 'PDF olarak indir', off: DZ.saving, run: () => dzPdfSave([]) },
]);
