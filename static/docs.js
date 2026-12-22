/* Documents, the way FigJam does specs: a name box that hugs its text, a full
   page with a breadcrumb on top, and Markdown in and out. */
'use strict';

/* ---------- the name ---------- */
const ruler = document.createElement('canvas').getContext('2d');
function fitName(inp) {
  const cs = getComputedStyle(inp);
  ruler.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  inp.style.width = Math.ceil(ruler.measureText(inp.value || inp.placeholder || ' ').width * 1.02 + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 4) + 'px';
}
// A small box right on the name: Enter or a click elsewhere keeps it, Esc does not
function nameBox(el, value, cb) {
  $('#nameBox')?.blur();
  const r = el.getBoundingClientRect(), z = el.offsetWidth ? r.width / el.offsetWidth : 1, cs = getComputedStyle(el);
  const inp = document.createElement('input');
  inp.id = 'nameBox'; inp.maxLength = 80; inp.value = value; inp.setAttribute('aria-label', tr('Belge adı'));
  Object.assign(inp.style, { left: r.left - 5 + 'px', top: r.top + r.height / 2 - 12 + 'px', font: `${cs.fontWeight} ${Math.max(11, parseFloat(cs.fontSize) * z)}px ${cs.fontFamily}` });
  document.body.append(inp); el.style.visibility = 'hidden';
  let done = false;
  const end = save => { if (done) return; done = true; const v = inp.value.trim(); inp.remove(); el.style.visibility = ''; if (save && v && v !== value) cb(v); };
  inp.addEventListener('input', () => fitName(inp));
  inp.addEventListener('blur', () => end(true));
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
  fitName(inp); inp.focus(); inp.select();
}
addEventListener('wheel', () => $('#nameBox')?.blur(), { passive: true });

/* the two buttons in a document's header */
stage.addEventListener('pointerdown', e => { if (e.target.closest('.specBtns')) e.stopPropagation(); }, true);
function specAction(a, c) {
  if (a === 'full') { openDocFull(c.id); return; }
  const page = cardEls.get(c.id)?.querySelector('.specPage'); if (!page) return;
  if (c.locked) { toast('Katman kilitli'); return; }
  Object.assign(page.style, { flex: 'none', height: 'max-content', overflow: 'visible' });
  const box = page.closest('.card').getBoundingClientRect(), h = (page.getBoundingClientRect().bottom - box.top) / S.view.z;
  Object.assign(page.style, { flex: '', height: '', overflow: '' });
  send({ type: 'resize', id: c.id, x: c.x, y: c.y, w: c.w || SPEC_DEF.w, h: Math.ceil(Math.max(160, h + 8)) });
}
stage.addEventListener('click', e => { const b = e.target.closest('[data-spec]'); if (b) { e.stopPropagation(); specAction(b.dataset.spec, card(b.closest('.card').dataset.id)); } }, true);

/* ---------- full page ---------- */
const docTop = document.createElement('header'); docTop.id = 'docTop'; docTop.hidden = true;
const docRead = document.createElement('main'); docRead.id = 'docRead'; docRead.hidden = true;
document.body.append(docTop, docRead);
S.docFull = '';
const mayWrite = c => canEditHere() && !c.locked && (!c.owner || c.owner === S.me);

function openDocFull(id) {
  const c = card(id); if (!c || c.kind !== 'doc') return;
  if (S.editing && S.editing !== id) stopEditing();
  S.docFull = id; S.sel = id; S.ctxPop = '';
  document.body.classList.add('docfull');
  docTop.hidden = docRead.hidden = false;
  docRead.scrollTop = 0; docTop.dataset.key = docRead.dataset.key = '';
  paintDocFull();
  if (S.editing === id) fullEditor();
  else if (mayWrite(c)) startEditing(id);
}
function closeDocFull() {
  if (!S.docFull) return;
  const id = S.docFull; S.docFull = '';
  document.body.classList.remove('docfull');
  docTop.hidden = docRead.hidden = true; docRead.innerHTML = ''; $('#docMenu')?.remove();
  if (S.editing === id) stopEditing();
  if (card(id)) zoomToSpec(card(id));
}
function paintDocFull() {
  const c = card(S.docFull);
  if (!c) { closeDocFull(); return; }
  const by = c.owner && c.owner !== S.me ? S.board.people[c.owner]?.name || '' : '';
  const key = JSON.stringify([current()?.name, c.title, by, c.comments?.length]);
  if (docTop.dataset.key !== key && !docTop.querySelector('input')) {
    docTop.dataset.key = key;
    docTop.innerHTML = `<button class="dtBack" data-dt="back" title="Canvasa dön (Esc)"><svg viewBox="0 0 24 24"><path d="M14 6l-6 6 6 6"/></svg><svg viewBox="0 0 24 24"><path d="M5 4.5h14v9l-6 6H5zM19 13.5h-6v6"/></svg><span data-user>${esc(current()?.name || 'Canvas')}</span></button><i>/</i>
      <button class="dtName" data-dt="name" data-user>${esc(c.title || 'Belge')}</button><button class="dtChev" data-dt="menu" aria-haspopup="menu" aria-label="Belge menüsü"><svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4"/></svg></button>
      ${by ? `<span class="dtBy">✎ ${esc(by)}</span>` : ''}<span class="grow"></span><button class="dtCm" data-dt="comments" data-comments title="Yorumlar" aria-label="Yorumlar">${I.bubble}${c.comments?.length ? `<b>${c.comments.length}</b>` : ''}</button>`;
  }
  docTop.style.paddingInlineEnd = $('.top-right').offsetWidth + 14 + 'px';
  // underneath the editor: what a viewer reads, and what shows while the lease is on its way
  const body = JSON.stringify(c.blocks);
  if (docRead.dataset.key !== body && S.editing !== c.id) {
    docRead.dataset.key = body;
    const first = c.blocks?.[0]?.t === 'h1' ? c.blocks[0] : null, rest = first ? c.blocks.slice(1) : c.blocks || [];
    docRead.innerHTML = `<article class="docPage"><h1 class="specTitle${first?.text ? '' : ' ph'}"${first?.text ? ' data-user' : ''}>${esc(first?.text || 'Başlıksız')}</h1><div class="docBody" data-user>${blocksHTML(rest)}</div></article>`;
  }
}
function fullEditor() {
  const ov = $('#editor'); if (ov.hidden || edState?.id !== S.docFull) return;
  ov.classList.remove('inline'); ov.classList.add('full');
  const ed = $('.editDoc', ov); ed.style.transform = '';
  requestAnimationFrame(() => $$('#editor .dIn').forEach(grow));
}
const _renderDocEditorF = renderDocEditor;
renderDocEditor = function (c) {
  _renderDocEditorF(c);
  if (S.docFull === c.id && !$('#editor').classList.contains('full')) fullEditor();
};
const _closeEditorF = closeEditor;
closeEditor = function () {
  const was = $('#editor').classList.contains('full');
  $('#editor').classList.remove('full'); _closeEditorF();
  if (was) { docRead.dataset.key = ''; if (S.docFull && S.board) paintDocFull(); }
};
const _renderDF = render;
render = function (...a) { _renderDF(...a); if (S.docFull && S.board) { paintDocFull(); const c = card(S.docFull); if (c && c.owner === S.me && S.editing === c.id) fullEditor(); } };
// Esc: menu, then name, then back to the canvas
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !S.docFull || !$('#modal').hidden || edState?.slash) return;
  if (!$('#commentPop').hidden) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if ($('#docMenu')) { $('#docMenu').remove(); return; }
  closeDocFull();
}, true);
// the empty margin of the page is still the page: it must not end the editing
document.addEventListener('click', e => { if (e.target.id === 'editor' && S.docFull) { e.stopPropagation(); if (edState) focusBlock(edState.blocks.length - 1, true); } }, true);

docTop.addEventListener('click', e => {
  const b = e.target.closest('[data-dt]'), c = card(S.docFull); if (!b || !c) return;
  const a = b.dataset.dt;
  if (a === 'back') closeDocFull();
  if (a === 'comments') { $('#commentPop').hidden ? openComments(c) : closeComments(); }
  if (a === 'name') renameDocFull(c);
  if (a === 'menu') docMenu(b, c);
});
function renameDocFull(c) {
  if (!mayWrite(c)) return;
  nameBox($('.dtName', docTop), c.title, v => {
    const t = $('#editor .eTitle'); if (t && edState?.id === c.id) t.value = v; // the open editor writes the name too
    c.title = v; send({ type: 'rename', id: c.id, name: v }); docTop.dataset.key = ''; paintDocFull();
  });
}
function docMenu(at, c) {
  if ($('#docMenu')) { $('#docMenu').remove(); return; }
  const m = document.createElement('div'); m.id = 'docMenu'; m.className = 'darkMenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<button data-dm="md" role="menuitem">Markdown olarak indir</button><button data-dm="pdf" role="menuitem">PDF olarak kaydet (yazdır)</button>${mayWrite(c) ? '<button data-dm="imp" role="menuitem">Markdown dosyası içe aktar</button>' : ''}<hr><button data-dm="link" role="menuitem">Belge bağlantısını kopyala</button>${mayWrite(c) ? '<button data-dm="name" role="menuitem">Yeniden adlandır</button>' : ''}`;
  document.body.append(m);
  const r = at.getBoundingClientRect(); m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = r.bottom + 6 + 'px';
  m.addEventListener('click', e => {
    const a = e.target.closest('[data-dm]')?.dataset.dm; if (!a) return;
    m.remove();
    const now = card(c.id); if (!now) return;
    const blocks = edState?.id === c.id ? edState.blocks : now.blocks;
    if (a === 'md') { const u = URL.createObjectURL(new Blob([docMD(blocks)], { type: 'text/markdown' })), l = document.createElement('a'); l.href = u; l.download = (now.title.replace(/[\\/:*?"<>|]/g, '').trim() || 'belge') + '.md'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }
    if (a === 'pdf') { const el = docRead.querySelector('.docPage'); if (edState?.id === c.id) { const f = blocks[0]?.t === 'h1' ? blocks[0] : null; el.innerHTML = `<h1 class="specTitle" data-user>${esc(f?.text || '')}</h1><div class="docBody" data-user>${blocksHTML(f ? blocks.slice(1) : blocks)}</div>`; docRead.dataset.key = ''; } setTimeout(() => print(), 50); }
    if (a === 'imp') pickMD();
    if (a === 'link') navigator.clipboard?.writeText(`${location.origin}${location.pathname}#c=${S.canvas}&d=${c.id}`).then(() => toast('Bağlantı kopyalandı'), () => toast('Kopyalanamadı'));
    if (a === 'name') renameDocFull(now);
  });
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#docMenu, [data-dt="menu"]')) $('#docMenu')?.remove(); }, true);

// #c=<canvas>&d=<document> opens the document itself
let docLink = (location.hash.match(/&d=([\w-]+)/) || [])[1] || '';
const _renderLink = render;
render = function (...a) { _renderLink(...a); if (docLink && S.board && S.role) { const id = docLink; docLink = ''; if (card(id)?.kind === 'doc') setTimeout(() => openDocFull(id), 0); } };

/* ---------- Markdown ---------- */
const docMD = bs => (bs || []).map(b => /^h[123]$/.test(b.t) ? '#'.repeat(+b.t[1]) + ' ' + (b.text || '') : blocksMD([b])).join('\n\n').replace(/\n\n(?=(?:- |\d+\. |- \[))/g, '\n') + '\n';
function parseMD(src) {
  const out = [], ls = src.replace(/\r/g, '').replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
  const plain = s => s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (m, t, u) => t === u ? u : `${t} (${u})`).replace(/(\*\*|__)(?=\S)(.+?)\1/g, '$2').replace(/`([^`]+)`/g, '$1').trim();
  let para = [];
  const flush = () => { if (para.length) out.push({ t: 'p', text: plain(para.join(' ')) }); para = []; };
  for (let i = 0; i < ls.length; i++) {
    const l = ls[i]; let m;
    if ((m = l.match(/^\s*(```|~~~)/))) { flush(); const code = []; while (++i < ls.length && !ls[i].trim().startsWith(m[1])) code.push(ls[i]); out.push({ t: 'code', text: code.join('\n') }); continue; }
    if (!l.trim()) { flush(); continue; }
    if ((m = l.match(/^\s{0,3}(#{1,6})\s+(.*?)\s*#*$/))) { flush(); out.push({ t: 'h' + Math.min(3, m[1].length), text: plain(m[2]) }); continue; }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.push({ t: 'hr' }); continue; }
    if ((m = l.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.*)/))) { flush(); out.push({ t: 'todo', text: plain(m[2]), done: m[1] !== ' ' }); continue; }
    if ((m = l.match(/^\s*[-*+]\s+(.*)/))) { flush(); out.push({ t: 'ul', text: plain(m[1]) }); continue; }
    if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { flush(); out.push({ t: 'ol', text: plain(m[1]) }); continue; }
    if ((m = l.match(/^\s*>\s?(.*)/))) { flush(); const q = [m[1]]; while (/^\s*>/.test(ls[i + 1] || '')) q.push(ls[++i].replace(/^\s*>\s?/, '')); out.push({ t: 'quote', text: plain(q.join('\n')) }); continue; }
    if (/^\s*\|.*\|/.test(l) && /^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(ls[i + 1] || '')) {
      flush(); const row = r => r.trim().replace(/^\||\|$/g, '').split('|').map(plain).slice(0, 20), rows = [row(l)]; i++;
      while (/^\s*\|/.test(ls[i + 1] || '')) rows.push(row(ls[++i]));
      out.push({ t: 'table', rows: rows.slice(0, 100).map(r => rows[0].map((_, k) => r[k] || '')) }); continue;
    }
    para.push(l.trim());
  }
  flush();
  return out.slice(0, 500);
}
const mdFile = document.createElement('input'); mdFile.type = 'file'; mdFile.accept = '.md,.markdown,.txt,text/markdown,text/plain'; mdFile.hidden = true; document.body.append(mdFile);
const pickMD = () => { mdFile.value = ''; mdFile.click(); };
mdFile.addEventListener('change', async () => {
  const f = mdFile.files[0]; if (!f || !edState?.doc) return;
  if (f.size > 1 << 20) { toast(tr('Dosya çok büyük (en çok 1 MB)')); return; }
  const bs = parseMD(await f.text());
  if (!bs.length || !edState?.doc) return;
  const empty = !edState.blocks.some(b => (b.text || '').trim() || b.rows || b.t === 'hr' || b.t === 'gif');
  if (empty && bs[0].t !== 'h1') bs.unshift({ t: 'h1', text: f.name.replace(/\.\w+$/, '') });
  setBlocks(() => { edState.blocks = empty ? bs : [...edState.blocks, ...bs]; });
});
// An empty document offers the import right on its first line, as FigJam does
const _buildDoc = buildDoc;
buildDoc = function () {
  _buildDoc();
  const bs = edState.blocks;
  if (bs.length !== 2 || bs[0].t !== 'h1' || bs[0].text || bs[1].t !== 'p' || bs[1].text) return;
  const ta = $('#editor .dRow[data-i="1"] .dIn'); if (!ta) return;
  ta.insertAdjacentHTML('afterend', `<button class="mdImp" data-mdimp><svg viewBox="0 0 24 24"><path d="M12 4v10M8.5 10.5L12 14l3.5-3.5M19 11v6a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 5 17V7a2.5 2.5 0 0 1 2.5-2.5H9"/></svg>${esc(tr('Markdown dosyası'))}</button>`);
  ta.addEventListener('input', () => $('#editor .mdImp')?.remove(), { once: true });
};
$('#editor').addEventListener('click', e => { if (e.target.closest('[data-mdimp]')) { e.stopPropagation(); pickMD(); } }, true);
