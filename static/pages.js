// The top-left panel, as in FigJam: collapsed it is the logo, the canvas name
// and a sidebar button; clicking the name (or the button) opens it into a panel
// with the name, where the canvas lives, and the canvas's pages.

const TL_I = {
  side: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M9 5v14"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>',
};

const DESIGN_I = '<svg class="tlKind" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3.5v17M16 3.5v17M3.5 8h17M3.5 16h17"/></svg>';

(function buildTopLeft() {
  const tl = $('.top-left');
  tl.id = 'tl';
  $('#canvasTitle').insertAdjacentHTML('afterend', `<button class="tlNameMenu" id="tlNameMenu" aria-label="Canvas menüsü" title="Canvas menüsü">${TL_I.chev}</button>`);
  tl.insertAdjacentHTML('beforeend', `<button class="icon tlToggle" id="tlToggle" title="Sayfalar" aria-label="Sayfaları göster" aria-expanded="false">${TL_I.side}</button>
    <div class="tlBody" id="tlBody">
      <button class="tlWhere" data-tl="canvases" title="Tüm canvaslar">Canvaslar</button>
      <div class="tlHead"><span>Sayfalar</span><button class="icon" data-tl="add" title="Sayfa ekle" aria-label="Sayfa ekle"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button></div>
      <div class="tlPages" id="tlPages" role="list"></div>
    </div>`);
  document.body.insertAdjacentHTML('beforeend', '<div id="tlMenu" class="tlMenu" hidden role="menu"></div>');
})();

const TL = { open: localStorage.tlOpen === '1' };
function tlSetOpen(on) {
  TL.open = on; localStorage.tlOpen = on ? '1' : '0';
  $('#tl').classList.toggle('open', on);
  $('#tlToggle').setAttribute('aria-expanded', on);
  $('#tlToggle').title = on ? 'Paneli küçült' : 'Sayfalar';
  if (on && S.side) setSide(S.side); // one left panel at a time
  paintPages();
}

function paintPages() {
  const box = $('#tlPages'); if (!box) return;
  $('#tl').classList.toggle('open', TL.open);
  if (box.querySelector('input')) return; // renaming one right now
  const cur = curPage();
  box.innerHTML = pagesOf().map(p => `<div class="tlPage${p.id === cur ? ' on' : ''}" role="listitem" data-pg="${esc(p.id)}" tabindex="0" title="Çift tıkla: yeniden adlandır">
    ${p.kind === 'design' ? DESIGN_I : ''}<span>${esc(p.name)}</span>${p.noSee?.length ? NOSEE_I : ''}<button class="icon tlAct" data-pgm="${esc(p.id)}" aria-label="${esc(p.name)} menüsü">${TL_I.dots}</button></div>`).join('');
  const c = current();
  $('.tlWhere').textContent = S.canvases?.length > 1 ? `Canvaslar · ${S.canvases.length}` : 'Canvaslar';
  $('.tlWhere').title = c ? `${c.name}: tüm canvaslar` : 'Tüm canvaslar';
}

function setPage(id) {
  if (id === curPage()) return;
  stopEditing?.(); closeEditor?.();
  S.page = id; localStorage['page:' + S.canvas] = id;
  send({ type: 'page', id });
  S.sel = null; S.multi?.clear?.(); S.selLink = null;
  S.board = pageView(S.full);
  clearCards(); render(); paintPages();
}

function renamePage(id) {
  const row = $(`.tlPage[data-pg="${CSS.escape(id)}"]`); if (!row) return;
  const p = pagesOf().find(x => x.id === id);
  const span = row.querySelector('span');
  span.innerHTML = `<input class="tlEdit" value="${esc(p.name)}" maxlength="48" aria-label="Sayfa adı">`;
  const inp = span.querySelector('input'); inp.focus(); inp.select();
  let done = false;
  const finish = save => {
    if (done) return; done = true;
    const v = inp.value.trim();
    span.textContent = p.name;
    if (save && v && v !== p.name) send({ type: 'pageRename', id, name: v });
    paintPages();
  };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); });
  inp.addEventListener('blur', () => finish(true));
}

function addPage(kind, name) { // name: what a design page is for
  S.wantNewPage = true;
  const n = pagesOf().filter(p => (p.kind || '') === (kind || '') && (!name || p.name.startsWith(name))).length + 1;
  send({ type: 'pageAdd', name: kind === 'design' ? (name || tr('Tasarım')) + (n > 1 ? ' ' + n : '') : `Sayfa ${n}`, item: kind || '' });
}
const addPageMenu = b => tlMenu(b, [{ label: 'Canvas sayfası', run: () => addPage() }, { label: 'Tasarım sayfası', run: () => addPage('design') }, { label: 'Sunum', run: () => addDeck() }]);

/* ---------- small dark menus, like FigJam's ---------- */
function tlMenu(anchor, items) {
  const m = $('#tlMenu');
  items = items.filter((it, i, a) => it !== '-' || (i > 0 && i < a.length - 1 && a[i - 1] !== '-'));
  m.dataset.for = anchor?.dataset?.s === 'menu' ? 'canvas' : '';
  m.innerHTML = items.map((it, i) => it === '-' ? '<i class="tlSep2"></i>'
    : `<button data-i="${i}" role="menuitem"${it.off ? ' disabled' : ''}${it.danger ? ' class="danger"' : ''}>${esc(it.label)}${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`).join('');
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.round(r.left) + 'px'; m.style.top = Math.round(r.bottom + 6) + 'px';
  m.hidden = false;
  const mr = m.getBoundingClientRect(); // keep it on screen
  if (mr.right > innerWidth - 8) m.style.left = Math.max(8, innerWidth - 8 - mr.width) + 'px';
  if (mr.bottom > innerHeight - 8) m.style.top = Math.max(8, r.top - 6 - mr.height) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i].run(); };
}
addEventListener('pointerdown', e => { if (!$('#tlMenu').hidden && !e.target.closest('#tlMenu, [data-pgm], #tlNameMenu, #side [data-s="menu"]')) $('#tlMenu').hidden = true; }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#tlMenu').hidden) { e.stopImmediatePropagation(); $('#tlMenu').hidden = true; } }, true);

function pageMenu(id, anchor) {
  const ps = pagesOf(), p = ps.find(x => x.id === id); if (!p) return;
  const i = ps.indexOf(p);
  tlMenu(anchor, [
    { label: 'Yeniden adlandır', run: () => renamePage(id) },
    { label: 'Kopyasını oluştur', run: () => { S.wantNewPage = true; send({ type: 'pageDup', id }); } },
    { label: 'Bağlantıyı kopyala', run: () => { navigator.clipboard?.writeText(location.href.split('#')[0] + '#c=' + S.canvas); toast('Bağlantı kopyalandı'); } },
    ...(can('hide') ? [{ label: 'Kimler görsün?', run: () => hideDialog({ page: id }) }] : []),
    '-',
    { label: 'Yukarı taşı', off: i === 0, run: () => send({ type: 'pageMove', id: p.id || ps[0].id, index: i - 1 }) },
    { label: 'Aşağı taşı', off: i === ps.length - 1, run: () => send({ type: 'pageMove', id: p.id || ps[0].id, index: i + 1 }) },
    '-',
    { label: 'Sil', danger: true, off: ps.length < 2 || (p.kind !== 'design' && ps.filter(x => x.kind !== 'design').length < 2), run: () => confirmBox(`“${p.name}” silinsin mi?`, 'Bu sayfadaki her şey de silinir. Bu geri alınamaz.', 'Sil', () => {
      if (id === curPage()) { const other = ps[i === 0 ? 1 : i - 1]; setPage(other.id); }
      send({ type: 'pageDel', id });
    }) },
  ]);
}

/* ---------- wiring ---------- */
$('#tlToggle').onclick = e => { e.stopPropagation(); tlSetOpen(!TL.open); };
// the name: collapsed, it opens the panel (FigJam); open, it renames the canvas in place
$('#canvasTitle').onclick = () => { if (S.locked) return; if (!TL.open) tlSetOpen(true); else renameCanvas(); };
$('#tlNameMenu').onclick = e => {
  e.stopPropagation();
  tlMenu(e.currentTarget, [
    { label: 'Yeniden adlandır', run: () => { if (!TL.open) tlSetOpen(true); renameCanvas(); } },
    { label: 'Bağlantıyı kopyala', run: () => { navigator.clipboard?.writeText(location.href); toast('Bağlantı kopyalandı'); } },
    { label: 'Tüm canvaslar', run: () => { tlSetOpen(false); openSide('canvases'); } },
    '-',
    { label: 'Canvas ayarları…', run: () => setTimeout(() => canvasMenu($('#tlNameMenu'))) },
  ]);
};
$('#tlBody').addEventListener('click', e => {
  const t = e.target.closest('[data-tl]')?.dataset.tl;
  if (t === 'add') { e.stopPropagation(); return addPageMenu(e.target.closest('[data-tl]')); }
  if (t === 'canvases') { tlSetOpen(false); openSide('canvases'); return; }
  const m = e.target.closest('[data-pgm]'); if (m) { e.stopPropagation(); return pageMenu(m.dataset.pgm, m); }
  const row = e.target.closest('[data-pg]'); if (row && !e.target.closest('input')) setPage(row.dataset.pg);
});
$('#tlBody').addEventListener('dblclick', e => { const row = e.target.closest('[data-pg]'); if (row && !e.target.closest('input')) renamePage(row.dataset.pg); });
$('#tlBody').addEventListener('keydown', e => { const row = e.target.closest('[data-pg]'); if (row && e.key === 'Enter' && !e.target.closest('input')) setPage(row.dataset.pg); });
// opening the canvas list closes the pages panel
const _openSidePg = openSide;
openSide = function (tab) { if (TL.open) tlSetOpen(false); _openSidePg(tab); };

// a page switch keeps its place in history-free navigation: Page Up / Page Down move between pages
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, [contenteditable]') || !(e.key === 'PageUp' || e.key === 'PageDown')) return;
  const ps = pagesOf(), i = ps.findIndex(p => p.id === curPage()), j = i + (e.key === 'PageDown' ? 1 : -1);
  if (ps[j]) { e.preventDefault(); setPage(ps[j].id); }
});

tlSetOpen(TL.open);
