'use strict';
/* ---------- Turkish / English ----------
   The interface is written in Turkish. With English chosen, every piece of
   interface text is swapped for its English as it reaches the page: text
   nodes and the title, aria-label, placeholder and data-tip attributes, plus
   confirm/alert/prompt. What people write (stickies, docs, names, comments)
   is left alone. The choice is kept per browser, shared with the landing page;
   with none made, the browser's language decides. */

const LANGS = ['tr', 'en'];
const LANG = (() => {
  try { const s = localStorage.getItem('purjam-lang'); if (LANGS.includes(s)) return s; } catch (_) {}
  return (navigator.language || 'tr').toLowerCase().startsWith('tr') ? 'tr' : 'en';
})();
const LOCALE = LANG === 'en' ? 'en-US' : 'tr-TR';
document.documentElement.lang = LANG;
let EN = {}, EN_RX = [];

function setLang(l) {
  if (!LANGS.includes(l) || l === LANG) return;
  try { localStorage.setItem('purjam-lang', l); } catch (_) {}
  location.reload();
}

// tr: the English for a piece of interface text, or the text unchanged.
function tr(s) {
  if (LANG !== 'en' || typeof s !== 'string') return s;
  const t = s.trim();
  if (!t) return s;
  let out = look(t);
  if (out === undefined) {
    // an emoji or symbol in front, a shortcut key behind ("🔒 Şifre koy", "Çizgi · L")
    const m = t.match(/^([^\p{L}\d“"(]*)(.+?)((?: · [A-Z⌘⇧⌥0-9]{1,4})|(?: \([A-Z⌘⇧?+\-0-9]{1,4}\)))?$/u);
    if (m && (m[1] || m[3])) { const core = look(m[2]); if (core !== undefined) out = m[1] + core + (m[3] || ''); }
  }
  return out === undefined ? s : s.replace(t, out);
}
function look(t) {
  if (EN[t] !== undefined) return EN[t];
  for (const [rx, rep] of EN_RX) if (rx.test(t)) return t.replace(rx, rep);
  return undefined;
}

if (LANG === 'en') {
  // Where people's own words live: never translated.
  const USER = '.noteContent, .secTitle, .kbItem, .kbTitle, .kbIn, .calItem, .dBlocks, .docBody, .shapeText, .pkText, .pkHead b, .tdText, .ckText, .tText, .fileTxt b, .cmText, .cmBody, #canvasTitle, .tlPage span, #sideBody .name, .rName, .nt b, .who, .plcTxt, .plRow b, .imgCredit, textarea, input, [contenteditable], script, style, code, kbd';
  const ATTRS = ['title', 'aria-label', 'placeholder', 'data-tip'];
  const doText = n => {
    const p = n.parentElement;
    if (!p || p.closest(USER)) return;
    const v = tr(n.data);
    if (v !== n.data) n.data = v;
  };
  const doEl = el => {
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v) { const t = tr(v); if (t !== v) el.setAttribute(a, t); }
    }
    if (el.tagName === 'INPUT' && (el.type === 'button' || el.type === 'submit') && el.value) el.value = tr(el.value);
  };
  const walk = root => {
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1) return;
    doEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? doText(n) : doEl(n);
  };
  const mo = new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'childList') m.addedNodes.forEach(walk);
      else if (m.type === 'characterData') doText(m.target);
      else if (m.type === 'attributes') doEl(m.target);
    }
  });
  const start = () => {
    walk(document.body);
    document.title = tr(document.title);
    mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    // the tab title: "Kayıt ol · PurJam", and canvas names stay as they are
    const tt = document.querySelector('title');
    if (tt) new MutationObserver(() => { const v = tr(document.title); if (v !== document.title) document.title = v; }).observe(tt, { childList: true, characterData: true, subtree: true });
  };
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  for (const f of ['confirm', 'alert', 'prompt']) {
    const orig = window[f].bind(window);
    window[f] = (msg, ...rest) => orig(tr(msg), ...rest);
  }
}
