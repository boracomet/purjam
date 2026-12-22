// The top-left panel, as in FigJam: collapsed it is the logo, the canvas name
// and a sidebar button; clicking the name (or the button) opens it into a panel
// with one list: the canvases, and under the open one its pages. A click on a
// canvas goes there (to the page last looked at), its arrow only shows its pages.

const TL_I = {
  side: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M9 5v14"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M8 10l4 4 4-4"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  find: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M15.5 15.5 20 20"/></svg>',
  page: '<svg class="tlKind" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5h14v9l-4.5 4.5H5z"/><path d="M19 14.5h-4.5V19"/></svg>',
  shared: '<svg viewBox="0 0 24 24"><circle cx="9" cy="9" r="3"/><path d="M3.5 18.5a5.5 5.5 0 0 1 11 0M15.5 6.3a3 3 0 0 1 0 5.4M17.5 14a5.5 5.5 0 0 1 3 4.5"/></svg>',
  deck: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="11.5" rx="1.5"/><path d="M12 16.5v3M8.5 19.5h7"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="18" cy="12" r="1.4" fill="currentColor" stroke="none"/></svg>',
};

const DESIGN_I = '<svg class="tlKind" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3.5v17M16 3.5v17M3.5 8h17M3.5 16h17"/></svg>';

(function buildTopLeft() {
  const tl = $('.top-left');
  tl.id = 'tl';
  tl.insertAdjacentHTML('beforeend', `<button class="icon tlToggle" id="tlToggle" title="Canvaslar ve sayfalar" aria-label="Canvaslar ve sayfalar" aria-expanded="false">${TL_I.side}</button>
    <div class="tlBody" id="tlBody">
      <div class="tlHead"><span>Canvaslar</span><button class="icon" data-tl="find" title="Ara ve atla" aria-label="Ara ve atla">${TL_I.find}</button><button class="icon" data-tl="new" title="Yeni canvas" aria-label="Yeni canvas">${TL_I.plus}</button></div>
      <div class="tlPages" id="tlPages" role="tree" aria-label="Canvaslar ve sayfalar"></div>
    </div>`);
  document.body.insertAdjacentHTML('beforeend', '<div id="tlMenu" class="tlMenu" hidden role="menu"></div>');
})();

// The list stands open for someone new, unless there is no room for it, and for whoever had the
// list of canvases open that it took the place of. After that it stays as it was left.
const tlFirst = () => !['', 'layers'].includes(localStorage.side) && innerWidth > 700;
const TL = { open: localStorage.tlOpen === '1' || tlFirst(), shut: false, peek: '', all: false, name: false }; // shut: the open canvas's pages are folded; peek: another one's show; all: also the canvases not used lately
function tlSetOpen(on) {
  TL.open = on; localStorage.tlOpen = on ? '1' : '0';
  $('#tl').classList.toggle('open', on);
  $('#tlToggle').setAttribute('aria-expanded', on);
  $('#tlToggle').title = on ? 'Paneli küçült' : 'Canvaslar ve sayfalar';
  if (on && S.side) setSide(S.side); // one left panel at a time
  paintPages();
}

// The canvases opened last on this device. The list shows these first few and
// keeps the rest behind one row; it never reorders, so nothing jumps under a click.
const TL_FEW = 5;
const tlRecentKey = () => 'recent:' + (S.user?.id || '');
const tlRecent = () => { try { const l = JSON.parse(localStorage[tlRecentKey()] || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
function tlUsed(id) {
  const was = tlRecent();
  if (id && was[0] !== id) localStorage[tlRecentKey()] = JSON.stringify([id, ...was.filter(x => x !== id)].slice(0, 30));
}
function tlShown() {
  const all = S.canvases || [], ids = all.map(c => c.id);
  if (TL.all || all.length <= TL_FEW + 1) return all; // one row more is no longer than a row to open it
  const keep = [...new Set([S.canvas, ...tlRecent(), ...ids])].filter(id => ids.includes(id)).slice(0, TL_FEW);
  return all.filter(c => keep.includes(c.id));
}
// The pages of any canvas on the list: this one's from its board, another's as the server named them.
const pagesIn = c => c.id === S.canvas && S.board ? pagesOf() : c.pages?.length ? c.pages : [{ id: '', name: 'Sayfa 1' }];
const pageIcon = p => p.kind === 'design' ? DESIGN_I : TL_I.page;

function paintPages() { tlPaint(); } // design.js opens and closes the design along with it
function tlPaint() { // the list alone
  const box = $('#tlPages'); if (!box) return;
  $('#tl').classList.toggle('open', TL.open);
  if (S.board && !S.locked) tlUsed(S.canvas);
  if (!TL.open || box.querySelector('input')) return; // closed, or renaming one right now
  const focus = document.activeElement?.closest?.('#tlPages [data-row]')?.dataset.row, top = box.scrollTop;
  const row = c => {
    const here = c.id === S.canvas, open = here ? !TL.shut : TL.peek === c.id, others = c.people - (here ? 1 : 0);
    const cur = here && (S.board ? curPage() : localStorage['page:' + c.id] || '');
    return `<div class="tlPage tlCv${here ? ' here' : ''}" role="treeitem" aria-level="1" aria-expanded="${open}" data-cv="${esc(c.id)}" data-row="${esc(c.id)}" tabindex="0"${here ? ' title="Çift tıkla: yeniden adlandır"' : ''}>
      <button class="tlFold" data-fold="${esc(c.id)}" tabindex="-1" aria-hidden="true">${TL_I.chev}</button><span>${esc(c.name)}</span>${c.locked ? `<i class="tlMark" title="Şifreli">${I.lock}</i>` : ''}${!c.mine && S.user ? `<i class="tlMark" title="${esc(`${c.owner || 'Biri'} paylaştı · ${roleTxt(c.role, c.roleName)}`)}">${TL_I.shared}</i>` : ''}${others > 0 ? `<i class="tlLive">● ${others}</i>` : ''}${here ? `<button class="icon tlAct tlMore" data-cvm aria-label="Canvas menüsü" title="Canvas menüsü">${TL_I.dots}</button>` : ''}</div>`
      + (!open ? '' : c.locked && !here && !c.pages?.length ? '<div class="tlNote">Sayfaları görmek için canvası aç</div>'
        : pagesIn(c).map(p => `<div class="tlPage tlPg${here && p.id === cur ? ' on' : ''}" role="treeitem" aria-level="2"${here && p.id === cur ? ' aria-selected="true"' : ''} data-pg="${esc(p.id)}" data-in="${esc(c.id)}" data-row="${esc(c.id + '/' + p.id)}" tabindex="0"${here ? ' title="Çift tıkla: yeniden adlandır"' : ''}>
      ${pageIcon(p)}<span>${esc(p.name)}</span>${p.noSee?.length ? NOSEE_I : ''}${here ? `<button class="icon tlAct" data-pgm="${esc(p.id)}" aria-label="${esc(p.name)} menüsü">${TL_I.dots}</button>` : ''}</div>`).join('')
        + (here && S.board ? `<button class="tlPage tlPg tlAdd" data-tl="add" data-row="add">${TL_I.plus}<b>Sayfa ekle</b></button>` : ''));
  };
  const shown = tlShown(), rest = (S.canvases?.length || 0) - shown.length;
  box.innerHTML = shown.map(row).join('') + (rest > 0 || (TL.all && S.canvases.length > TL_FEW + 1)
    ? `<button class="tlPage tlAll" data-tl="all" data-row="all"><b>${rest > 0 ? `Tümü · ${S.canvases.length}` : 'Yalnız son kullanılanlar'}</b></button>` : '');
  box.scrollTop = top;
  if (focus) box.querySelector(`[data-row="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

// goPage opens a page wherever it is.
function goPage(canvas, page) {
  TL.shut = false; TL.peek = '';
  if (canvas === S.canvas && S.board) { tlPaint(); return setPage(page); }
  if (page) localStorage['page:' + canvas] = page;
  switchCanvas(canvas);
}
const _switchCanvasPg = switchCanvas;
switchCanvas = function (id) { if (id && id !== S.canvas) { TL.shut = false; TL.peek = ''; TL.name = false; } _switchCanvasPg(id); tlPaint(); $('#tlPages .tlCv.here')?.scrollIntoView({ block: 'nearest' }); };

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
  const row = $(`.tlPg[data-in="${CSS.escape(S.canvas)}"][data-pg="${CSS.escape(id)}"]`); if (!row) return;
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

// The first name not taken yet: Tasarım, Tasarım 2… whatever the other pages are called.
function freshName(base, first, names = pagesOf().map(p => p.name)) {
  const has = new Set(names.map(n => n.trim()));
  if (first && !has.has(base)) return base;
  let n = first ? 2 : 1; while (has.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}
function addPage(kind, name) { // name: what a design page is for
  S.wantNewPage = true;
  send({ type: 'pageAdd', name: kind === 'design' ? freshName(name || tr('Tasarım'), true) : freshName('Sayfa'), item: kind || '' });
}
const addPageMenu = b => tlMenu(b, [{ label: 'Canvas sayfası', icon: TL_I.page, run: () => { TL.name = true; addPage(); } }, { label: 'Tasarım sayfası', icon: DESIGN_I, run: () => { TL.name = true; addPage('design'); } }, { label: 'Sunum', icon: TL_I.deck, run: () => addDeck() }]);

/* ---------- small dark menus, like FigJam's ---------- */
function tlMenu(anchor, items) {
  const m = $('#tlMenu');
  items = items.filter((it, i, a) => it !== '-' || (i > 0 && i < a.length - 1 && a[i - 1] !== '-'));
  m.dataset.for = anchor?.dataset?.s === 'menu' ? 'canvas' : '';
  m.innerHTML = items.map((it, i) => it === '-' ? '<i class="tlSep2"></i>' : it.ask ? `<b class="tlAsk">${esc(it.ask)}</b>`
    : `<button data-i="${i}" role="menuitem"${it.off ? ' disabled' : ''}${it.danger ? ' class="danger"' : ''}>${it.icon || ''}${esc(it.label)}${it.key ? `<kbd>${esc(it.key)}</kbd>` : ''}</button>`).join('');
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.round(r.left) + 'px'; m.style.top = Math.round(r.bottom + 6) + 'px';
  m.hidden = false;
  const mr = m.getBoundingClientRect(); // keep it on screen
  if (mr.right > innerWidth - 8) m.style.left = Math.max(8, innerWidth - 8 - mr.width) + 'px';
  if (mr.bottom > innerHeight - 8) m.style.top = Math.max(8, r.top - 6 - mr.height) + 'px';
  m.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; m.hidden = true; items[+b.dataset.i].run(); };
}
addEventListener('pointerdown', e => { if (!$('#tlMenu').hidden && !e.target.closest('#tlMenu, [data-pgm], [data-cvm], #side [data-s="menu"]')) $('#tlMenu').hidden = true; }, true);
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
// the name shows while the panel is closed, and opens it (FigJam); a second click
// there, where the panel stands by then, names the canvas in its row
const nameCanvas = () => { TL.shut = false; tlPaint(); if (typeof canEditHere !== 'function' || canEditHere()) renameCanvas(); };
$('#canvasTitle').onclick = e => { if (S.locked || $('#canvasTitle input')) return; TL.top = e.timeStamp; tlSetOpen(true); };
$('#tl').addEventListener('click', e => {
  const again = TL.top && e.timeStamp - TL.top < 400; TL.top = 0;
  if (again) { e.stopPropagation(); nameCanvas(); }
}, true);
const tlToggleFold = id => { if (id === S.canvas) TL.shut = !TL.shut; else TL.peek = TL.peek === id ? '' : id; tlPaint(); };
$('#tlBody').addEventListener('click', e => {
  if (e.target.closest('input')) return;
  const b = e.target.closest('[data-tl]'), t = b?.dataset.tl;
  if (t === 'add') { e.stopPropagation(); return addPageMenu(b); }
  if (t === 'find') return openSearch();
  if (t === 'new') { e.stopPropagation(); return newCanvas(b); }
  if (t === 'all') { TL.all = !TL.all; return tlPaint(); }
  const f = e.target.closest('[data-fold]'); if (f) return tlToggleFold(f.dataset.fold);
  const cm = e.target.closest('[data-cvm]'); if (cm) { e.stopPropagation(); if ($('#tlMenu').hidden || $('#tlMenu').dataset.for !== 'canvas') canvasMenu(cm); else $('#tlMenu').hidden = true; return; }
  const m = e.target.closest('[data-pgm]'); if (m) { e.stopPropagation(); return pageMenu(m.dataset.pgm, m); }
  const row = e.target.closest('[data-row]'); if (!row) return;
  // A second click on the same row names it. The list is drawn anew in between, so the browser's own dblclick never comes.
  const k = row.dataset.row, was = TL.click, again = was?.k === k && e.timeStamp - was.at < 400;
  if (again && (was.cv !== S.canvas || !S.board)) return; // the first one went to another canvas: that was all
  TL.click = again ? null : { k, cv: S.canvas, at: e.timeStamp };
  if (!again) return tlOpenRow(row);
  if (row.dataset.cv === S.canvas) nameCanvas();
  else if (row.dataset.in === S.canvas && can('pages')) renamePage(row.dataset.pg);
});
function tlOpenRow(row) {
  if (row.dataset.pg !== undefined) {
    if (innerWidth <= 700 && !(row.dataset.in === S.canvas && row.dataset.pg === curPage())) tlSetOpen(false); // a phone: there is no room for both
    return goPage(row.dataset.in, row.dataset.pg);
  }
  if (row.dataset.cv === S.canvas) { TL.shut = false; return tlPaint(); } // the arrow folds; the name stays put for a second click
  if (row.dataset.cv) switchCanvas(row.dataset.cv);
}
// as in any tree: up and down move, right and left unfold and fold, Enter opens
$('#tlBody').addEventListener('keydown', e => {
  const row = e.target.closest('[data-row]'); if (!row || e.target.closest('input') || e.metaKey || e.ctrlKey || e.altKey) return;
  const rows = $$('#tlPages [data-row]'), i = rows.indexOf(row), cv = row.dataset.cv, open = row.getAttribute('aria-expanded') === 'true';
  if (e.key === 'ArrowDown') rows[i + 1]?.focus();
  else if (e.key === 'ArrowUp') rows[i - 1]?.focus();
  else if (e.key === 'ArrowRight' && cv) { if (!open) tlToggleFold(cv); else rows[i + 1]?.focus(); }
  else if (e.key === 'ArrowLeft' && cv) { if (open) tlToggleFold(cv); }
  else if (e.key === 'ArrowLeft' && row.dataset.in) rows.find(r => r.dataset.cv === row.dataset.in)?.focus();
  else if (e.key === 'Enter' && e.target === row && row.tagName !== 'BUTTON') tlOpenRow(row);
  else return;
  e.preventDefault(); e.stopPropagation();
});
// One left panel at a time: this list, or the layers.
const _openSidePg = openSide, _setSidePg = setSide;
openSide = function (tab) { if (tab === 'canvases') return tlSetOpen(true); if (TL.open) tlSetOpen(false); _openSidePg(tab); };
setSide = function (tab) { if (tab === 'canvases') return tlSetOpen(!TL.open); _setSidePg(tab); };

// a page switch keeps its place in history-free navigation: Page Up / Page Down move between pages
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, [contenteditable]') || !(e.key === 'PageUp' || e.key === 'PageDown')) return;
  const ps = pagesOf(), i = ps.findIndex(p => p.id === curPage()), j = i + (e.key === 'PageDown' ? 1 : -1);
  if (ps[j]) { e.preventDefault(); setPage(ps[j].id); }
});

tlSetOpen(TL.open); localStorage.side = S.side;
