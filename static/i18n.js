'use strict';
/* ---------- Internationalization (165 languages) ----------
   The interface is written in Turkish. With any other language chosen,
   i18n.js synchronously loads /static/i18n/<code>.js and swaps interface text
   as it reaches the page: text nodes and the title, aria-label, placeholder
   and data-tip attributes, plus confirm/alert/prompt. What people write
   (stickies, docs, names, comments) is left alone. The choice is kept per
   browser in localStorage 'purjam-lang', shared with the landing page; with
   none made, the browser's navigator.languages decides (falling back to en). */

const LANG = detectLang();
const LANG_META = langMeta(LANG);
const LOCALE = langToLocale(LANG);
document.documentElement.lang = langToHtmlTag(LANG);
document.documentElement.dir = LANG_META.dir || 'ltr';

let EN = {}, EN_RX = [];
const PHRASES = {}, PHRASES_EN = {}; // texts with holes: the language's own, and in English (phrases.js)

// Load only the chosen language's dictionary synchronously before first render.
if (LANG !== 'tr') {
  const selfScript = document.currentScript || document.querySelector('script[src*="/static/i18n.js"]');
  const qs = selfScript && selfScript.src.includes('?') ? '?' + selfScript.src.split('?')[1] : '';
  document.write('<script src="/static/phrases.js' + qs + '"><\/script>');
  document.write('<script src="/static/i18n/' + encodeURIComponent(LANG) + '.js' + qs + '"><\/script>');
}

// tr: the active language's translation for a piece of interface text, or unchanged.
function tr(s) {
  if (LANG === 'tr' || typeof s !== 'string') return s;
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
  const own = phrase(LANG.startsWith('en') ? PHRASES_EN : PHRASES, t);
  if (own !== undefined) return own;
  for (const [rx, rep] of EN_RX) if (rx.test(t)) return t.replace(rx, rep);
  return phrase(PHRASES_EN, t); // English, not Turkish, where the language has nothing yet
}
const holesOf = new Map(); // dictionary → [regex, kinds of its holes, translation], the most exact first
function phrase(dict, t) {
  if (dict[t] !== undefined) return dict[t];
  if (!holesOf.has(dict)) holesOf.set(dict, Object.entries(dict).filter(([k]) => /\{[nt]?\}/.test(k)).sort(([a], [b]) => b.replace(/\{[nt]?\}/g, '').length - a.replace(/\{[nt]?\}/g, '').length)
    .map(([k, v]) => [new RegExp('^' + k.split(/\{[nt]?\}/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).reduce((a, x, i) => a + (k.match(/\{[nt]?\}/g)[i - 1] === '{n}' ? '(\\d+)' : '(.+?)') + x) + '$', 's'), k.match(/\{[nt]?\}/g), v]));
  for (const [rx, kinds, v] of holesOf.get(dict)) {
    const m = rx.exec(t); if (!m) continue;
    const forms = v.split('|'), n = m[1 + kinds.indexOf('{n}')];
    const form = !kinds.includes('{n}') ? forms[0] : forms[Math.min({ one: 0, few: 1 }[plural(+n)] ?? 9, forms.length - 1)]; // one|few|many
    return form.replace(/\{(\d)\}/g, (_, i) => kinds[i - 1] === '{t}' ? tr(m[i]) : m[i]);
  }
  return undefined;
}
const PLURAL = (() => { try { return new Intl.PluralRules(LOCALE); } catch { return null; } })();
const plural = n => PLURAL && !LANG.startsWith('en') ? PLURAL.select(n) : n === 1 ? 'one' : 'other';

if (LANG !== 'tr') {
  // Where people's own words (and language picker names) live: never translated.
  const USER = '.noteContent, .dzFigs b, .dzFigName, .dgBox img, #dgCode, .secTitle, .kbItem, .kbTitle, .kbIn, .calItem, .dBlocks, .docBody, .shapeText, .pkText, .pkHead b, .tdText, .ckText, .tText, .fileTxt b, .cmText, .cmBody, #canvasTitle, .tlPage span, #sideBody .name, .rName, .nt b, .who, .plcTxt, .plRow b, .imgCredit, .specName, .specTitle:not(.ph), #fTitle, .logItem b, .vRes b, .compArt, .pgInner, .pgHead h1, .person b, [data-user], .lpList, textarea, input, [contenteditable], script, style, code, kbd';
  const ATTRS = ['title', 'aria-label', 'placeholder', 'data-tip'];
  // What was put on the page already: some translations are Turkish words of
  // their own ("Dil" is "Leave" in Albanian), so output is never translated again.
  const done = new WeakMap();
  const doText = n => {
    const p = n.parentElement;
    if (!p || done.get(n) === n.data || p.closest(USER)) return;
    const v = tr(n.data);
    if (v !== n.data) { done.set(n, v); n.data = v; }
  };
  const doEl = el => {
    for (const a of ATTRS) {
      const v = el.getAttribute(a), had = done.get(el);
      if (v && had?.[a] !== v) { const t = tr(v); if (t !== v) { done.set(el, { ...had, [a]: t }); el.setAttribute(a, t); } }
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
