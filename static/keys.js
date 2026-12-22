/* Keyboard shortcuts: the defaults, and each person's own on top of them.
   The scripts that act on a key know only its default. A listener that runs
   before all of them turns a key the person chose into that default key, so
   nothing else has to know. Loaded before app.js for that reason. */
'use strict';

// A design page (designtools.js) has keys, a clipboard and drops of its own.
// It is asked first, before any listener of the canvas.
let dzEarly = null;
for (const t of ['keydown', 'copy', 'cut', 'paste', 'drop', 'contextmenu']) addEventListener(t, e => dzEarly?.(e), true);

// [id, default key, name]; keys are written "alt+shift+p", "mod" is ⌘ or Ctrl
const KEYS = [
  ['Araçlar', [['select', 'v', 'Seç'], ['hand', 'h', 'Kaydır'], ['note', 'n', 'Not'], ['tasks', 't', 'Görev listesi'], ['doc', 'y', 'Belge'], ['shape', 's', 'Şekil ekle'], ['pen', 'm', 'Kalem'], ['section', 'u', 'Bölüm çiz'],
    ['table', 'shift+t', 'Tablo'], ['kanban', 'g', 'Kanban'], ['calendar', 'p', 'Takvim planlayıcı'], ['stamp', 'e', 'Damga'], ['emote', 'shift+e', 'Emoji fırlat'], ['image', 'i', 'Resim ekle'], ['gif', 'q', 'GIF kütüphanesi'], ['eraser', 'shift+m', 'Silgi'], ['dup', 'mod+d', 'Çoğalt'], ['link', 'l', 'Kartları bağla'], ['comps', 'k', 'Bileşenler']]],
  ['Görünüm', [['search', 'mod+k', 'Ara ve atla'], ['side', 'c', 'Canvaslar ve katmanlar'], ['drawer', 'd', 'Not defteri'], ['fit', 'f', 'Ekrana sığdır'], ['full', '0', '%100 yakınlık'], ['in', '+', 'Yakınlaştır'], ['out', '-', 'Uzaklaştır'],
    ['present', 'alt+shift+p', 'Sunumu başlat'], ['ui', 'mod+\\', 'Arayüzü gizle ya da göster'], ['notes', 'shift+c', 'Yorumları gizle ya da göster'], ['help', '?', 'Kısayollar']]],
  ['Sohbet', [['chat', 'shift+d', 'Sohbet kanalları'], ['say', '/', 'İmleçle sohbet']]],
  ['Hizalama', [['flow', 'shift+a', 'Bölüme otomatik düzen ver, seçileni bölüme al'], ['left', 'alt+a', 'Sola hizala'], ['right', 'alt+d', 'Sağa hizala'], ['top', 'alt+w', 'Üste hizala'], ['bottom', 'alt+s', 'Alta hizala'],
    ['center', 'alt+h', 'Yatay ortala'], ['middle', 'alt+v', 'Dikey ortala']]],
  ['Odak', [['focus', 'shift+f', 'Odak modu'], ['what', 'w', 'Şimdi ne yapayım?'], ['today', 'j', 'Bugün paneli'], ['split', 'x', 'Seçili kartı küçük adımlara böl'], ['dump', 'b', 'Beyin boşaltma'], ['route', 'r', 'Odak rotası çiz'], ['start', 'o', 'Odak rotasını başlat']]],
];
// Not to be changed: people's hands and the browser rely on these.
const FIXED_KEYS = [['Çift tık', 'Boş alanda: yeni not · Kartta: düzenle'], ['Boşluk', 'Kaydır'], ['⌘Z / ⌘⇧Z', 'Geri al / yinele'], ['⌘A', 'Hepsini seç'], ['Shift+tık · sürükle', 'Çoklu seçim'], ['Enter', 'Seçili kartı düzenle'], ['⌘Enter', 'Yanına yeni not, şekilde bağlı yeni şekil'], ['Oklar · Shift+ok', 'Seçileni 1 ya da 10 birim kaydır'], ['Alt+sürükle', 'Kopyasını çıkar'], ['Delete', 'Seçili öğeyi sil'], ['Esc', 'Kapat / vazgeç']];
const DEFAULT_KEYS = KEYS.flatMap(([, list]) => list.map(([id, def, name]) => ({ id, def, name })));
const MUST_KEYS = new Set(['ui', 'help']); // with the interface hidden, a key is the only way back

// What has no key of its own until someone gives it one: these run directly.
const freeKeys = () => [
  { id: 'text', name: 'Metin', edit: true, fn: () => setTool('text') }, { id: 'comment', name: 'Yorum', fn: () => setTool('comment') },
  { id: 'calm', name: 'Sakin mod', fn: () => toggleCalm() }, { id: 'theme', name: 'Temayı değiştir', fn: () => cycleTheme() },
  ...ACTIONS.filter(a => !a[1]).map(([name, , fn]) => ({ id: 'a:' + name, name, fn })),
].map(k => ({ def: '', ...k }));
const allKeys = () => [...DEFAULT_KEYS, ...freeKeys()];

let myKeys = {}; // id → key, only what differs from the default; '' for none
try { myKeys = JSON.parse(localStorage.keys || '{}') || {}; } catch {}
const keyOf = k => myKeys[k.id] ?? k.def;

/* ---------- a key press as text, and back ---------- */

const lowKey = s => s.toLowerCase().replace('i̇', 'i'); // İ
function comboOf(e) {
  const mod = e.metaKey || e.ctrlKey;
  let k = lowKey(e.key || '');
  if (mod) return 'mod+' + k;
  if (e.altKey) { // the letter itself is another character then
    k = /^(?:Key|Digit)(.)$/.exec(e.code || '')?.[1].toLowerCase();
    return k ? 'alt+' + (e.shiftKey ? 'shift+' : '') + k : '';
  }
  if (k === '=') k = '+';
  return (e.shiftKey && /^\p{L}$/u.test(k) ? 'shift+' : '') + k;
}
const showKey = (c, mod = typeof MOD === 'string' ? MOD : '⌘') => c.replace('alt+', '⌥').replace('shift+', '⇧').replace('mod+', mod).replace(/\p{L}$/u, x => x === 'ı' ? x : x.toUpperCase());
function pressKey(target, c, repeat) {
  const key = c.slice(c.lastIndexOf('+', c.length - 2) + 1), has = m => c.startsWith(m + '+') || c.includes('+' + m + '+');
  const shiftKey = has('shift');
  return target.dispatchEvent(new KeyboardEvent('keydown', { key: shiftKey ? key.toUpperCase() : key, code: /^[a-z]$/.test(key) ? 'Key' + key.toUpperCase() : /^\d$/.test(key) ? 'Digit' + key : '',
    shiftKey, altKey: has('alt'), metaKey: has('mod'), repeat, bubbles: true, cancelable: true, composed: true }));
}

/* ---------- the key someone sees: in menus, tooltips and the search ---------- */

function keyFor(text, name) {
  const t = (text || '').replace('Ctrl+', '⌘');
  const k = t ? DEFAULT_KEYS.find(k => showKey(k.def, '⌘') === t) : name && freeKeys().find(k => k.name === name || tr(k.name) === name);
  return k ? showKey(keyOf(k)) : text;
}
let keyTitles = []; // [button, its default key]: "Bugün (J)"
function paintKeyTitles() {
  for (const [el, def] of keyTitles) {
    const base = el.title.replace(/ \([^()]{1,4}\)$/, ''), key = keyFor(def);
    el.title = key ? `${base} (${key})` : base;
  }
}
document.addEventListener('DOMContentLoaded', () => {
  keyTitles = [...document.querySelectorAll('[title$=")"]')].map(el => [el, / \(([^()]{1,4})\)$/.exec(el.title)?.[1].replace('Ctrl+', '⌘')]).filter(([, t]) => DEFAULT_KEYS.some(k => showKey(k.def, '⌘') === t));
  paintKeyTitles();
});

/* ---------- keeping them: with the account, or in this browser for a guest ---------- */

function keepKeys() {
  localStorage.keys = JSON.stringify(myKeys); localStorage.keysOf = S.user?.id || 'guest';
  paintKeyTitles();
  if (S.user) fetch('/api/account/keys', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ keys: myKeys }) }).then(r => { if (!r.ok) throw 0; }).catch(() => toast('Kısayollar kaydedilemedi'));
}
// Once it is known who is here. A guest who signs in brings along the keys they chose.
function loadKeys() {
  const kept = S.auth?.keys || {}, mine = localStorage.keysOf === 'guest';
  if (S.user && mine && !Object.keys(kept).length && Object.keys(myKeys).length) { keepKeys(); return; }
  if (S.user) myKeys = { ...kept }; else if (!mine) myKeys = {}; // signed out: not an old account's
  localStorage.keys = JSON.stringify(myKeys); localStorage.keysOf = S.user?.id || 'guest';
  paintKeyTitles();
}

/* ---------- the listener ---------- */

let keyRelay = false, keyWait = null; // keyWait: the row waiting for its new key
addEventListener('keydown', e => {
  if (keyRelay) return;
  if (keyWait) { if ($('#modal').hidden || !$('.keyRows')) keyWait = null; else { catchKey(e); return; } }
  if (!Object.keys(myKeys).length || e.isComposing || !e.key || !e.target.closest && e.target !== document) return;
  if (['Shift', 'Alt', 'Control', 'Meta', 'Dead'].includes(e.key) || !$('#modal').hidden) return;
  const mod = e.metaKey || e.ctrlKey;
  if (!mod && e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (V.capture || (V.on && VSET.mode === 'ptt' && e.code === VSET.key)) return; // the voice panel's own key
  const all = allKeys(), find = c => all.find(k => keyOf(k) === c), isDef = c => DEFAULT_KEYS.some(k => k.def === c);
  let c = comboOf(e), k = c && find(c);
  if (!k && /^shift\+/.test(c) && !isDef(c)) { c = c.slice(6); k = find(c); } // Shift+N is N where it means nothing else
  if (!k && !isDef(c)) return;
  if (k && k.def === c) return; // as it always was
  if (k?.fn && (S.editing || S.locked || !S.board || S.docFull || PR.on || !lightBox.hidden || !picBox.hidden)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!k) return; // a default key that now belongs to nothing
  if (k.fn) { if (!e.repeat && (!k.edit || canEditHere())) k.fn(); return; }
  keyRelay = true;
  try { pressKey(e.target, k.def, e.repeat); } finally { keyRelay = false; }
}, true);

/* ---------- the window ---------- */

function showHelp() {
  keyWait = null;
  modal(`<h2>Kısayollar</h2><p>Bir kısayolu değiştirmek için tuşuna tıkla, sonra yeni tuşa bas.</p><div class="keyRows"></div>
    <div class="mFoot"><span class="grow" id="keyMsg" role="status"></span><button data-act="keysReset" data-keep>Varsayılanlara dön</button><button class="primary" data-close>Tamam</button></div>`, act => {
    if (act === 'keysReset') { myKeys = {}; keyWait = null; keepKeys(); paintKeyRows(); keyMsg('Varsayılan kısayollar geri geldi'); }
    return false;
  });
  $('.keyRows').addEventListener('click', e => {
    const b = e.target.closest('[data-key-id]'), r = e.target.closest('[data-key-back]');
    if (b) { keyWait = keyWait === b.dataset.keyId ? null : b.dataset.keyId; paintKeyRows(keyWait || b.dataset.keyId); keyMsg(keyWait ? 'Yeni tuşa bas · Silme tuşu kaldırır · Esc vazgeçer' : ''); }
    if (r) { const k = allKeys().find(k => k.id === r.dataset.keyBack); keyWait = null; giveKey(k, k.def); }
  });
  paintKeyRows();
}
const keyMsg = t => { $('#keyMsg').textContent = t; };
function paintKeyRows(focus) {
  const row = k => {
    const key = keyOf(k), wait = keyWait === k.id, own = key !== k.def;
    return `<div class="keyRow${own ? ' own' : ''}"><span>${esc(k.name)}</span>${own && k.def ? `<button class="keyBack" data-key-back="${esc(k.id)}" title="Varsayılana dön">↺ <kbd>${esc(showKey(k.def))}</kbd></button>` : ''}
      <button class="keyBtn${wait ? ' wait' : ''}" data-key-id="${esc(k.id)}" aria-label="${esc(tr(k.name) + ': ' + (key ? showKey(key) : tr('Tuş ata')))}">${wait ? 'Tuşa bas…' : key ? `<kbd>${esc(showKey(key))}</kbd>` : 'Tuş ata'}</button></div>`;
  };
  const box = $('.keyRows'), by = id => DEFAULT_KEYS.find(k => k.id === id);
  box.innerHTML = KEYS.map(([g, list]) => `<h3>${esc(g)}</h3>${list.map(([id]) => row(by(id))).join('')}`).join('')
    + `<h3>Sabit tuşlar</h3>${FIXED_KEYS.map(([a, b]) => `<div class="keyRow"><span>${esc(b)}</span><kbd>${esc(tr(a))}</kbd></div>`).join('')}`
    + `<h3>Kendi kısayolların</h3><p>Bunların hazır tuşu yok. İstediğine bir tuş ver.</p>${freeKeys().map(row).join('')}`;
  if (focus) $$('[data-key-id]', box).find(b => b.dataset.keyId === focus)?.focus({ preventScroll: true });
}
function catchKey(e) {
  e.preventDefault(); e.stopImmediatePropagation();
  if (e.repeat || ['Shift', 'Alt', 'Control', 'Meta', 'CapsLock', 'AltGraph'].includes(e.key)) return;
  const k = allKeys().find(k => k.id === keyWait);
  if (e.key === 'Escape') { keyWait = null; paintKeyRows(k.id); keyMsg(''); return; }
  if (e.key === 'Backspace' || e.key === 'Delete') { keyWait = null; giveKey(k, ''); return; }
  const c = comboOf(e);
  if (c.startsWith('mod+') && c !== k.def) { keyMsg('⌘ ve Ctrl tarayıcının tuşları. Başka bir tuş dene.'); return; }
  if (!/^(?:mod\+|alt\+)?(?:shift\+)?\S$/u.test(c)) { keyMsg('Bu tuş kullanılamıyor. Harf, rakam ya da işaret dene.'); return; }
  keyWait = null; giveKey(k, c);
}
// A key does one thing: whoever had it gets this one's old key in return.
function giveKey(k, c) {
  const old = keyOf(k), other = c && allKeys().find(x => x.id !== k.id && keyOf(x) === c);
  if ((!c && MUST_KEYS.has(k.id)) || (other && !old && MUST_KEYS.has(other.id))) { paintKeyRows(k.id); keyMsg('Bu kısayol tuşsuz kalamaz'); return; }
  const set = (x, v) => { if (v === x.def) delete myKeys[x.id]; else myKeys[x.id] = v; };
  set(k, c); if (other) set(other, old);
  keepKeys(); paintKeyRows(k.id);
  keyMsg(!other ? 'Kaydedildi' : old ? `Yer değiştirdi: ${tr(other.name)} artık ${showKey(old)}` : `${tr(other.name)} artık tuşsuz`);
}
