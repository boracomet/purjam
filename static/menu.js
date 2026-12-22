/* Right click on the empty canvas: FigJam's menu, with what applies here.
   Cards keep the browser's own menu (their images and links need it). */
'use strict';

const MOD = /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const ctxMenu = document.createElement('div'); ctxMenu.id = 'ctxMenu'; ctxMenu.className = 'darkMenu'; ctxMenu.hidden = true; ctxMenu.setAttribute('role', 'menu'); document.body.append(ctxMenu);
const ctxSubs = () => ({
  tools: widgetsNow().slice(0, 17).map(w => [w[0], '', () => usePlus('wd', w[0])]),
  tpl: PLUS_TEMPLATES.map(t => [t.name, '', () => usePlus('tpl', t.name)]),
});
function ctxItems() {
  const edit = canEditHere(), locked = S.board.cards.some(c => c.locked);
  return [
    ...(edit ? [['Yapıştır', MOD + 'V', pasteHere], '-'] : []),
    ...(edit ? [['Tüm kilitleri aç', '⌥⇧' + MOD + 'L', unlockAll, !locked]] : []),
    ['İmleçle sohbet', '/', startSay],
    ['Sohbeti aç', '⇧D', () => openChat()],
    ['Sunumu başlat', '⌥⇧P', startPresent],
    ...(can('present') ? [['Herkesi yanıma getir', '', gather]] : []),
    '-',
    [document.body.classList.contains('noUI') ? 'Arayüzü göster' : 'Arayüzü gizle', MOD + '\\', toggleUI],
    [document.body.classList.contains('noComments') ? 'Yorumları göster' : 'Yorumları gizle', '⇧C', toggleComments],
    ...(edit ? [[snapOn() ? 'Hizalama kılavuzlarını kapat' : 'Hizalama kılavuzlarını aç', '', () => { localStorage.snap = snapOn() ? 'off' : 'on'; }]] : []),
    ['Ara ve atla', MOD + 'K', () => $('#searchBtn').click()],
    ...(edit ? ['-', ['Araçlar', 'tools'], ['Şablonlar', 'tpl']] : []),
  ];
}
let ctxAt = null, ctxActs = [];
function openCtxMenu(x, y) {
  ctxAt = { x, y }; ctxActs = [];
  const subs = ctxSubs(), row = it => {
    if (it === '-') return '<hr>';
    if (typeof it[1] === 'string' && subs[it[1]]) return `<div class="cmSub"><button role="menuitem" aria-haspopup="true"><span>${esc(it[0])}</span><svg viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg></button><div class="darkMenu" role="menu">${subs[it[1]].map(row).join('')}</div></div>`;
    ctxActs.push(it[2]);
    return `<button role="menuitem" data-cx="${ctxActs.length - 1}"${it[3] ? ' disabled' : ''}><span>${esc(it[0])}</span>${keyFor(it[1], it[0]) ? `<kbd>${esc(keyFor(it[1], it[0]))}</kbd>` : ''}</button>`;
  };
  ctxMenu.innerHTML = ctxItems().map(row).join(''); ctxMenu.hidden = false;
  queueMicrotask(() => { // after i18n.js has put in the translation: it changes the width
    const w = ctxMenu.offsetWidth, h = ctxMenu.offsetHeight;
    ctxMenu.style.left = Math.max(8, Math.min(x, innerWidth - w - 8)) + 'px'; ctxMenu.style.top = Math.max(8, Math.min(y, innerHeight - h - 8)) + 'px';
    ctxMenu.classList.toggle('flip', x + w + 230 > innerWidth);
    for (const s of $$('.cmSub > .darkMenu', ctxMenu)) s.style.top = Math.min(-8, innerHeight - 8 - s.offsetHeight - s.parentElement.getBoundingClientRect().top) + 'px'; // never past the bottom
  });
}
function closeCtxMenu() { ctxMenu.hidden = true; }
stage.addEventListener('contextmenu', e => {
  if (!S.board || S.locked || S.editing) return;
  const c = card(e.target.closest('.card')?.dataset.id);
  if (c && c.kind !== 'section') return;
  e.preventDefault(); openCtxMenu(e.clientX, e.clientY);
});
ctxMenu.addEventListener('contextmenu', e => e.preventDefault());
ctxMenu.addEventListener('click', e => {
  const b = e.target.closest('[data-cx]'); if (!b) return;
  closeCtxMenu(); lastPt = ctxAt; ctxActs[+b.dataset.cx]?.();
});
addEventListener('pointerdown', e => { if (!ctxMenu.hidden && !e.target.closest('#ctxMenu')) closeCtxMenu(); }, true);
addEventListener('wheel', e => { if (!ctxMenu.hidden && !e.target.closest('#ctxMenu')) closeCtxMenu(); }, { capture: true, passive: true });
addEventListener('blur', closeCtxMenu);

// The menu cannot press ⌘V: read the clipboard (the browser asks first) and
// hand it to the same code a paste goes through.
async function pasteHere() {
  const dt = new DataTransfer();
  try {
    if (navigator.clipboard.read) {
      for (const it of await navigator.clipboard.read()) for (const t of it.types) {
        const blob = await it.getType(t);
        if (t.startsWith('text/')) dt.setData(t, await blob.text()); else if (t.startsWith('image/')) dt.items.add(new File([blob], 'image.' + t.slice(6), { type: t }));
      }
    } else dt.setData('text/plain', await navigator.clipboard.readText());
  } catch { toast(tr('Pano okunamadı. Yapıştırmak için şunu kullan:') + ' ' + MOD + 'V'); return; }
  lastPt = ctxAt || lastPt;
  if (!dt.types.length) { toast('Panoda bir şey yok'); return; }
  stage.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}
function unlockAll() {
  const ids = S.board.cards.filter(c => c.locked).map(c => c.id);
  if (!ids.length) { toast('Kilitli bir şey yok'); return; }
  send({ type: 'batch', col: 'unlock', ids }); toast('Tüm kilitler açıldı');
}
function toggleUI() {
  const off = document.body.classList.toggle('noUI');
  if (off) toast(`${tr('Arayüz gizlendi. Geri getirmek için:')} ${keyFor(MOD + '\\')}`);
}
function toggleComments() { const off = document.body.classList.toggle('noComments'); toast(off ? 'Yorumlar gizlendi' : 'Yorumlar görünüyor'); }

/* ---------- cursor chat: say something right beside your pointer ---------- */
S.say = '';
const sayBox = document.createElement('div'); sayBox.id = 'sayBox'; sayBox.hidden = true;
sayBox.innerHTML = '<span></span><input maxlength="120" autocomplete="off">'; document.body.append(sayBox);
const sayIn = $('input', sayBox); let sayT = 0;
const saySpot = () => { const p = lastPt || { x: innerWidth / 2, y: innerHeight / 2 }; sayBox.style.left = Math.min(p.x + 14, innerWidth - sayBox.offsetWidth - 8) + 'px'; sayBox.style.top = Math.min(p.y + 16, innerHeight - 50) + 'px'; return p; };
function tellSay(text) { S.say = text; const p = saySpot(), w = toWorld(p.x, p.y); send({ type: 'pointer', x: Math.round(w.x), y: Math.round(w.y), ...(text ? { name: text } : {}) }); }
function startSay() {
  if (!S.board) return;
  sayBox.hidden = false; $('span', sayBox).textContent = S.name || ''; sayBox.style.setProperty('--pc', PEER_COLORS[(S.board.people[S.me]?.color || 0) % 8]);
  sayIn.placeholder = tr('Bir şey yaz…'); sayIn.setAttribute('aria-label', tr('İmleçle sohbet')); sayIn.value = ''; saySpot(); sayIn.focus(); sayLater(8000);
}
function endSay() { clearTimeout(sayT); if (sayBox.hidden) return; sayBox.hidden = true; sayIn.blur(); if (S.say) tellSay(''); }
const sayLater = ms => { clearTimeout(sayT); sayT = setTimeout(endSay, ms); };
sayIn.addEventListener('input', () => { tellSay(sayIn.value); sayLater(6000); });
sayIn.addEventListener('blur', () => { if (!sayBox.hidden) endSay(); });
sayIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') endSay(); if (e.key === 'Enter') { sayIn.value ? (sayIn.value = '', sayLater(4000)) : endSay(); } });
addEventListener('pointermove', () => { if (!sayBox.hidden) saySpot(); }, { passive: true });

addEventListener('keydown', e => {
  if (e.key === 'Escape' && !ctxMenu.hidden) { e.stopImmediatePropagation(); closeCtxMenu(); return; }
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && e.key === '\\') { e.preventDefault(); e.stopImmediatePropagation(); toggleUI(); return; }
  if (e.target.closest('input, textarea, select, [contenteditable]') || !$('#modal').hidden || !S.board || S.locked || S.editing || S.docFull) return;
  if (mod && e.shiftKey && e.altKey && e.code === 'KeyL' && canEditHere()) { e.preventDefault(); e.stopImmediatePropagation(); unlockAll(); return; }
  if (mod || e.altKey) return;
  if (e.shiftKey && k === 'c') { e.preventDefault(); e.stopImmediatePropagation(); toggleComments(); }
  if (e.shiftKey && k === 'd') { e.preventDefault(); e.stopImmediatePropagation(); openChat(); }
  if (e.key === '/') { e.preventDefault(); e.stopImmediatePropagation(); startSay(); }
}, true);
