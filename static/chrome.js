/* The quiet frame around the canvas, laid out like FigJam: top left the main
   menu, the canvas name and the canvas switcher; top right people, voice,
   the side panel, the timer and Share; bottom right only − / + and "?".
   Everything that used to sit in the bars lives in the main menu. */
'use strict';

const MENU = () => [
  ['Canvas', [
    ['Canvaslar', 'C', () => openSide('canvases')],
    ['Katmanlar', '', () => openSide('layers')],
    ['Bileşenler', 'K', () => openComponents()],
    ['Canvası yeniden adlandır', '', () => renameCanvas()],
    ['Canvas ayarları', '', () => canvasMenu()],
  ]],
  ['Odak', [
    [focusOn() ? 'Odak modunu kapat' : 'Odak modunu aç', '⇧F', () => setFocusMode(!focusOn())],
    ...(focusOn() ? [
      ['Şimdi ne yapayım?', 'W', () => $('#nowBtn').click()],
      ['Bugün', 'J', () => $('#todayBtn').click()],
      ['Odak rotasını başlat', 'O', () => $('#focusBtn').click()],
    ] : []),
    ['Ara ve atla', '⌘K', () => $('#searchBtn').click()],
  ]],
  ['Görünüm', [
    ['Sunumu başlat', '⌥⇧P', () => startPresent()],
    ...(can('present') ? [['Herkesi yanıma getir', '', () => gather()]] : []),
    ['Not defteri ve paneller', 'D', () => $('#drawerBtn').click()],
    [document.body.classList.contains('calm') ? 'Sakin modu kapat' : 'Sakin mod', '', () => $('#calmBtn').click()],
    ['Açık tema', (localStorage.theme || 'auto') === 'light' ? '✓' : '', () => setTheme('light')],
    ['Koyu tema', localStorage.theme === 'dark' ? '✓' : '', () => setTheme('dark')],
    ['Otomatik (sistem)', (localStorage.theme || 'auto') === 'auto' ? '✓' : '', () => setTheme('auto')],
    ...((S.full?.cards || []).some(c => c.kind === 'pin' && c.comments?.length && !openCms(c)) ? [['Çözülen yorumları göster', document.body.classList.contains('showDone') ? '✓' : '', () => document.body.classList.toggle('showDone')]] : []),
    ['Plak çalar', '', () => { $('#timerChip').click(); }],
    ['Ekrana sığdır', 'F', () => $('#zoomPct').click()],
    ['Harita', mapPop.hidden ? '' : '✓', () => toggleMap()],
  ]],
  ['', [['Dil', (typeof langMeta === 'function' ? langMeta(LANG).native : ''), () => openLangPicker($('#appMenuBtn'))]]],
  ['Dışa aktar', [
    ['PNG olarak indir', '', () => exportPNG()],
    ['PDF olarak kaydet', '', () => exportPNG(true)],
    ['Görevleri Markdown olarak kopyala', '', () => copyMarkdown()],
    ['Geçmiş: önceki haline dön', '', () => historyModal()],
  ]],
  ['', [['Yapay zekanı bağla', '', () => openAI()], ...(S.user ? [['Telefonda kullan ve hızlı not', '', () => openPhone()]] : [])]],
  ['', S.user ? [] : [['Giriş yap / hesap aç', '', () => accountModal()]]],
  // As FigJam's "Help and account": a submenu, not a dialog
  ['Yardım ve hesap', [
    ['Kısayollar', '?', () => $('#helpBtn').click()],
    ['Ses ayarları', '', () => openVoicePanel()],
    ['GitHub ve sürüm notları', '', () => window.open('https://github.com/boracomet/purjam', '_blank', 'noopener')],
    ...(S.user ? [['Geri bildirim gönder', '', () => openFeedback()], [supUnread[0] ? `Taleplerim · ${supUnread[0]} yeni yanıt` : 'Taleplerim', '', () => { location.href = '/account#support'; }]] : []),
    ['Destek: support@purjam.com', '', () => { location.href = 'mailto:support@purjam.com'; }],
    ...(S.user ? [
      '-',
      ['Davet bağlantısı oluştur', '', () => quickInvite()],
      ['Hesap ayarları', '', () => { location.href = '/account'; }],
      ...(S.user.admin ? [[supUnread[1] ? `Admin paneli · ${supUnread[1]} yeni talep` : 'Admin paneli', '', () => { location.href = supUnread[1] ? '/admin#support' : '/admin'; }]] : []),
      ['Çıkış yap', '', () => logOut()],
    ] : []),
  ]],
];

// News of support tickets (support.go): a dot on the menu, and a word when one comes in
let supUnread = [0, 0]; // answers to read, tickets waiting for an admin
const _onMessageS = onMessage;
onMessage = function (m) {
  _onMessageS(m);
  if (m.id && m.board) supUnread = m.supportNews || [0, 0];
  if (m.support) {
    const s = m.support;
    if (s.what === 'answer') supUnread[0]++; else if (s.what === 'team') supUnread[1]++;
    supToast({ supGot: 'Talebin alındı', supAnswer: 'Talebin yanıtlandı', supNew: 'Yeni destek talebi', supMore: 'Talebe yeni mesaj' }[s.key] || 'Talebin yanıtlandı', s.subject, s.what === 'team' ? '/admin#support' : '/account#support');
  }
  $('#appMenuBtn').classList.toggle('news', supUnread[0] + supUnread[1] > 0);
};
function supToast(line, subject, url) {
  if (document.hidden && !localStorage.push && 'Notification' in window && Notification.permission === 'granted') { try { new Notification(tr('PurJam destek'), { body: `${tr(line)}: ${subject}` }).onclick = () => { focus(); location.href = url; }; } catch {} }
  document.querySelector('.supToast')?.remove();
  const a = document.createElement('a');
  a.className = 'supToast'; a.href = url; a.setAttribute('role', 'status');
  a.innerHTML = `<img src="/static/purjam-logo.svg?v=2" alt=""><span><b>PurJam destek</b><span>${esc(line)}</span><small data-user>${esc(subject)}</small></span><button type="button" aria-label="Kapat">×</button>`;
  a.querySelector('button').onclick = e => { e.preventDefault(); a.remove(); };
  document.body.append(a); setTimeout(() => a.remove(), 12000);
}

function openSide(tab) { S.side = tab; localStorage.side = tab; renderSide(); }
function toggleAppMenu(open = $('#appMenu').hidden) {
  const m = $('#appMenu');
  m.hidden = !open;
  $('#appMenuBtn').setAttribute('aria-expanded', open);
  $('#appMenuBtn').classList.toggle('on', open);
  if (!open) return;
  // FigJam's main menu: dark, groups open a submenu on hover, items light up blue
  let n = 0;
  const item = it => { const i = n++; if (it === '-') return '<div class="amSep"></div>'; const label = it[0], key = keyFor(it[1], label); return `<button role="menuitem" data-am="${i}"><span>${esc(label)}</span>${key ? `<kbd>${esc(key)}</kbd>` : ''}</button>`; };
  m.innerHTML = MENU().map(([group, items]) => group
    ? `<div class="amSub"><button role="menuitem" aria-haspopup="true" class="amHead"><span>${esc(group)}</span><svg viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg></button><div class="amPanel" role="menu">${items.map(item).join('')}</div></div>`
    : items.length ? `<div class="amSep"></div>${items.map(item).join('')}` : '').join('');
}
$('#appMenuBtn').onclick = e => { e.stopPropagation(); toggleAppMenu(); };
$('#appMenu').addEventListener('pointerdown', e => e.stopPropagation());
$('#appMenu').addEventListener('click', e => {
  const b = e.target.closest('[data-am]'); if (!b) return;
  const all = MENU().flatMap(([, items]) => items);
  toggleAppMenu(false);
  all[+b.dataset.am]?.[2]();
});
addEventListener('pointerdown', e => { if (!$('#appMenu').hidden && !e.target.closest('#appMenu, #appMenuBtn')) toggleAppMenu(false); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#appMenu').hidden) { e.stopImmediatePropagation(); toggleAppMenu(false); } }, true);

// "Canvaslar" with the number of canvases, like FigJam's page button.
$('#pageBtn').onclick = () => (S.side ? setSide(S.side) : openSide('canvases'));
$('#shareBtn').onclick = e => { e.stopPropagation(); togglePeople(); };
function paintChrome() {
  $('#pageCount').textContent = S.canvases?.length || 1;
  $('#pageBtn').classList.toggle('on', !!S.side);
}

/* ---------- documents look like FigJam's specs ---------- */

docHTML = function (c, lockedBy) {
  const blocks = c.blocks || [];
  const first = blocks[0]?.t === 'h1' ? blocks[0] : null, rest = first ? blocks.slice(1) : blocks;
  const empty = !rest.some(b => (b.text || '').trim() || b.t === 'hr' || b.t === 'table' || b.t === 'gif');
  const who = lockedBy ? `${esc(S.board.people[lockedBy]?.name || '')} düzenliyor…` : '';
  return `<div class="specHead">${I.doc}<span class="specName" title="Çift tıkla: adını değiştir">${esc(c.title || 'Belge')}</span>${who ? `<span class="specWho">${who}</span>` : ''}<span class="specBtns"><button data-spec="fit" title="İçeriğe sığdır" aria-label="İçeriğe sığdır"><svg viewBox="0 0 24 24"><path d="M5 4h14M5 20h14M12 8v8M9.5 10.5L12 8l2.5 2.5M9.5 13.5L12 16l2.5-2.5"/></svg></button><button data-spec="full" title="Tam ekran aç" aria-label="Tam ekran aç">${I.expand}</button></span></div>
    <div class="specPage">
      <h1 class="specTitle${first?.text ? '' : ' ph'}">${esc(first?.text || tr('Başlıksız'))}</h1>
      ${empty ? '<p class="specPh">Yazmaya başla ya da <kbd>/</kbd> ile öğe ekle</p>' : `<div class="docBody">${blocksHTML(rest, 60)}</div>`}
    </div>`;
};
// Double-click the spec's name: rename it, without opening the editor.
addEventListener('dblclick', e => {
  const h = e.target.closest?.('#stage .card.doc .specName'); if (!h || S.tool !== 'select') return;
  e.stopImmediatePropagation(); e.preventDefault();
  const c = card(h.closest('.card').dataset.id);
  if (!canEditHere() || c.locked || (c.owner && c.owner !== S.me)) return;
  nameBox(h, c.title, v => send({ type: 'rename', id: c.id, name: v }));
}, true);

const baseRenderMore2 = renderMore;
renderMore = function () { baseRenderMore2(); paintChrome(); };
paintChrome();

/* ---------- Docs are edited in place, like a FigJam spec ---------- */
// The editor sits exactly on the card, at the canvas zoom, and follows pans.
const _renderDocEditor = renderDocEditor;
renderDocEditor = function (c) {
  const fresh = edState?.id !== c.id;
  _renderDocEditor(c);
  if (!fresh) { placeInlineDoc(); return; } // a new color, or moved by someone
  const ov = $('#editor');
  ov.classList.add('inline');
  const t = $('.eTitle', ov);
  t.insertAdjacentHTML('beforebegin', `<span class="specIco">${I.doc}</span>`);
  const first = $('.dIn.t-h1', ov);
  if (first && !first.value) first.placeholder = tr('Başlıksız');
  placeInlineDoc();
  fitName(t); t.addEventListener('input', () => fitName(t)); t.addEventListener('focus', () => t.select());
  $$('#editor .dIn').forEach(grow); // measure the lines at the spec's own width
  requestAnimationFrame(() => { $$('#editor .dIn').forEach(grow); if (first && !first.value) first.focus(); });
};
function placeInlineDoc() {
  const ov = $('#editor');
  if (ov.hidden || !ov.classList.contains('inline')) return;
  const el = cardEls.get(edState?.id), ed = $('.editDoc', ov);
  if (!el || !ed) return;
  const r = el.getBoundingClientRect(), c = card(edState.id);
  ed.style.transform = `translate(${r.left}px, ${r.top}px) scale(${S.view.z})`;
  ed.style.setProperty('--w', c?.w || SPEC_DEF.w); ed.style.setProperty('--h', c?.h || SPEC_DEF.h);
  ed.className = ed.className.replace(/\bdc\d\b/g, '').trim() + ' dc' + (c?.color || 0);
}
const _closeEditor = closeEditor;
closeEditor = function () { $('#editor').classList.remove('inline'); _closeEditor(); };
const _applyView = applyView;
applyView = function () { _applyView();
  if (S.view.z !== applyView.z) document.documentElement.style.setProperty('--z', applyView.z = S.view.z); // restyles the whole page: only on a zoom
  placeInlineDoc(); };
// A click anywhere off the spec finishes editing, as in FigJam.
document.addEventListener('pointerdown', e => {
  const ov = $('#editor');
  if (ov.hidden || !ov.classList.contains('inline')) return;
  if (e.target.closest('#editor .editDoc, .panel, .gifPop, .slashMenu, .ctxBar, .toast, .zoom, .bottom-map')) return;
  stopEditing();
}, true);

/* ---------- Share, like FigJam's share dialog ---------- */
const GLOBE = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3z"/></svg>';
renderPeople = function () {
  const pop = $('#peoplePop'), c = current();
  pop.classList.add('sharePop');
  const ppl = persons();
  const LINK = '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>';
  const CHEV = '<svg class="chev" viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg>';
  pop.innerHTML = `<div class="shCard">
    <div class="shHead"><b>Bu canvası paylaş</b><button class="shLink" data-pp="link">${LINK}Bağlantıyı kopyala</button><button class="icon" data-pp="close" aria-label="Kapat">${I.x}</button></div>
    <div class="shInvite"><div class="shField">${S.user ? 'Davet bağlantısı oluştur ve gönder' : 'Davet etmek için giriş yap'}</div><button class="shInviteBtn" data-pp="invite">Davet et</button></div>
    <div id="shInv"></div>
    <div class="shSub">Erişimi olanlar</div>
    <button class="shRow" data-pp="lock"><span class="shIco">${c?.locked ? I.lock : GLOBE}</span><span class="shName">${c?.locked ? 'Şifreyi bilenler' : 'Bağlantıya sahip herkes'}</span><span class="shRoleTxt">düzenleyebilir</span>${CHEV}</button>
    ${ppl.map(([id, p]) => `<button class="shRow ppRow" data-pid="${id}"><span class="peer${V_SPEAK.has(id) ? ' speaking' : ''}" data-pid="${id}" style="background:${PEER_COLORS[p.color % 8]}">${esc(initials(p.name))}</span><span class="shName">${esc(p.name)}${id === S.me ? ' <i>(sen)</i>' : ''}</span><span class="shRoleTxt">${id === S.me ? 'sahip' : 'düzenleyebilir'}</span></button>`).join('')}
  </div>
  <div class="shCard shMore">
    <button class="shOpt" data-pp="lock"><span class="shOptIco">${I.lock}</span><span class="shName">${c?.locked ? 'Canvas şifresini değiştir' : 'Canvasa şifre koy'}<small>Bağlantıyı bilen biri şifreyi de bilmeli</small></span>${CHEV}</button>
    <button class="shOpt" data-pp="pubhelp"><span class="shOptIco">${GLOBE}</span><span class="shName">Bir bölümü web sayfası olarak yayınla<small>Bölümü seç, üstteki çubuktan “Yayınla”ya bas. Geçici bağlantı, istersen şifreli.</small></span>${CHEV}</button>
    <button class="shOpt" data-pp="account"><span class="shOptIco">${I.user}</span><span class="shName">${S.user ? `Hesap: ${esc(S.user.name)}` : 'Giriş yap ya da hesap aç'}<small>Davet göndermek için hesap gerekir</small></span>${CHEV}</button>
  </div>`;
};
const _togglePeople = togglePeople;
togglePeople = function (open) {
  _togglePeople(open);
  const pop = $('#peoplePop'), b = $('#shareBtn');
  if (pop.hidden || !b) return;
  pop.style.top = ''; pop.style.right = '';
};
$('#peoplePop').addEventListener('click', async e => {
  const a = e.target.closest('[data-pp]')?.dataset.pp;
  if (a === 'close') togglePeople(false);
  if (a === 'pubhelp') {
    togglePeople(false);
    const sec = S.board.cards.find(k => k.kind === 'section');
    if (!sec) { toast('Önce araç çubuğundan bir bölüm çiz, içine paylaşmak istediklerini koy'); return; }
    S.sel = sec.id; render(); publishModal(sec);
  }
  if (a !== 'invite') return;
  if (!S.user) { togglePeople(false); accountModal(); return; }
  try {
    const j = await api('/api/invite', { canvas: S.canvas, token: token(S.canvas) });
    const link = `${location.origin}/#invite=${j.code}`;
    $('#shInv').innerHTML = `<div class="invBox"><input readonly value="${esc(link)}"><button data-copyinv>Kopyala</button></div><small class="shNote">7 gün geçerli · canvasa doğrudan girer</small>`;
    navigator.clipboard?.writeText(link).then(() => toast('Davet bağlantısı kopyalandı'));
  } catch (err) { toast(err.message); }
});
$('#peoplePop').addEventListener('click', e => {
  if (!e.target.closest('[data-copyinv]')) return;
  navigator.clipboard?.writeText($('#shInv input').value); toast('Kopyalandı');
});

/* ---------- Spec tool: pick it, click where the spec goes ---------- */
// Like FigJam: the spec lands where you click, the view glides in, and you type.
const SPEC_W = 340, SPEC_H = 440;
newDoc = function () { setTool(S.tool === 'doc' ? 'select' : 'doc'); };
$('#docBtn').onclick = newDoc;
const _setToolDoc = setTool;
setTool = function (t) {
  _setToolDoc(t);
  $('#docBtn').classList.toggle('on', t === 'doc');
  if (t === 'doc') toast('Belgeyi koymak istediğin yere tıkla');
};
function placeDoc(wx, wy) {
  S.docZoom = true;
  send({ type: 'doc', name: tr('Belge'), x: Math.round(wx - SPEC_W / 2), y: Math.round(wy - 24) });
  setTool('select');
}
// Opening a spec (new or double-clicked) brings it to the middle at 100 %.
// Like FigJam: zoom in so the spec reads comfortably (about 100–125 %), but
// never so far that it no longer fits the window; its top sits under the bar.
// Like FigJam: zoom until the document inside reads at full size (or the
// spec fills the window's width), with its header under the top bar and its toolbar.
function zoomToSpec(c) {
  const w = c.w || SPEC_DEF.w, k = (w - 12) / 760;
  const z = Math.min(4, 1 / k, (innerWidth - 80) / w);
  renderCtx();
  const top = 72 + ($('#ctx').offsetHeight || 46) + 10; // its toolbar goes between the top bar and the document
  animateView({ z, x: innerWidth / 2 - (c.x + w / 2) * z, y: top - c.y * z });
}
const _renderDocEditor2 = renderDocEditor;
renderDocEditor = function (c) {
  const fresh = edState?.id !== c.id;
  if (fresh) { S.sel = c.id; S.selLink = null; S.multi.clear(); } // a new document opens picked, with its toolbar
  _renderDocEditor2(c);
  if (fresh) { S.docZoom = false; if (S.docFull !== c.id) zoomToSpec(c); }
};

/* ---------- File cards: share any file on the canvas ---------- */
const fmtSize = n => n > 1 << 20 ? (n / (1 << 20)).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function fileCardHTML(c) {
  const ext = (c.title.includes('.') ? c.title.split('.').pop() : '').slice(0, 4).toUpperCase() || 'DOSYA';
  return `<span class="fileIco">${esc(ext)}</span><span class="fileTxt"><b>${esc(c.title)}</b><small>${fmtSize(c.size || 0)} · ${esc(c.author || '')}</small></span>
    <a class="fileGet" href="${esc(c.file)}" download title="İndir" aria-label="İndir"><svg viewBox="0 0 24 24"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></a>`;
}
// Images become image cards; anything else becomes a file card.
async function addFiles(files, at) {
  if (!can('files')) { deniedToast('file'); return; }
  const all = [...files], imgs = all.filter(f => /^image\/(png|jpe?g|gif|webp)$/.test(f.type)), rest = all.filter(f => !imgs.includes(f));
  if (imgs.length) uploadImages(imgs, at);
  if (!rest.length || S.locked || !S.board) return;
  let { x, y } = at || {};
  for (const f of rest) {
    if (f.size > 25 * 1024 * 1024) { toast(`${f.name}: en çok 25 MB`); continue; }
    const fd = new FormData(); fd.append('file', f);
    toast('Dosya yükleniyor…');
    try {
      const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/file?token=${encodeURIComponent(token(S.canvas))}`, { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) { toast(j.error || 'Yüklenemedi'); continue; }
      const p = at ? { x, y } : roomFor(260, 72);
      send({ type: 'file', image: j.url, name: j.name, size: j.size, x: Math.round(p.x - 130), y: Math.round(p.y - 36) });
      x += 30; y += 90;
    } catch { toast('Yüklenemedi'); }
  }
}
document.addEventListener('pointerdown', e => { if (e.target.closest('.fileGet')) e.stopPropagation(); }, true);

/* ---------- Publish a section as a web page ---------- */
function randomPassword() {
  const a = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.getRandomValues(new Uint8Array(10));
  return [...b].map(n => a[n % a.length]).join('').replace(/(.{5})/, '$1-');
}
async function publishModal(sec) {
  const call = body => api('/api/publish', { canvas: S.canvas, token: token(S.canvas), section: sec.id, ...body });
  let st;
  try { st = await call({ status: true }); } catch (e) { toast(e.message); return; }
  const linkOf = s => `${location.origin}/p/${s.slug}`;
  const draw = () => modal(`<h2>“${esc(sec.title)}” bölümünü yayınla</h2>
    <p class="mSub">Bölümdeki notlar, belgeler, resimler ve dosyalar salt okunur bir web sayfası olur. Sayfa hep canvastaki son hali gösterir.</p>
    ${st.published ? `<div class="pubLive"><span class="pubDot"></span><b>Yayında</b><small>${Math.ceil((st.exp - Date.now()) / 864e5)} gün kaldı${st.password ? ' · şifreli' : ''}</small></div>
      <div class="invBox"><input readonly value="${esc(linkOf(st))}" aria-label="Sayfa bağlantısı"><button data-act="copy" data-keep>Kopyala</button></div>
      <p class="mSub">Ayarları değiştirmek için yeniden yayınla; eski bağlantı kapanır.</p>` : ''}
    <label class="pubRow">Bağlantı ne kadar açık kalsın?<select id="pubDays"><option value="1">1 gün</option><option value="7" selected>7 gün</option><option value="30">30 gün</option></select></label>
    <label class="pubRow">Şifre <small>(boş bırakırsan şifresiz)</small></label>
    <div class="invBox"><input id="pubPw" autocomplete="off" placeholder="Şifre yok" aria-label="Şifre"><button data-act="rand" data-keep>Rastgele</button></div>
    <div class="mFoot">${st.published ? '<button data-act="stop">Yayından kaldır</button>' : ''}<span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="pub" data-keep>${st.published ? 'Yeniden yayınla' : 'Yayınla'}</button></div>`, async act => {
    if (act === 'rand') { $('#pubPw').value = randomPassword(); return false; }
    if (act === 'copy') { navigator.clipboard?.writeText(linkOf(st)); toast('Bağlantı kopyalandı'); return false; }
    if (act === 'stop') { try { st = await call({ stop: true }); toast('Yayından kaldırıldı'); } catch (e) { toast(e.message); } return; }
    if (act === 'pub') {
      const pw = $('#pubPw').value.trim();
      try {
        st = await call({ days: +$('#pubDays').value, password: pw });
        navigator.clipboard?.writeText(linkOf(st));
        toast(pw ? 'Yayında · bağlantı kopyalandı (şifreyi ayrıca ilet)' : 'Yayında · bağlantı kopyalandı');
        draw(); if (pw) $('#pubPw').value = pw;
      } catch (e) { toast(e.message); }
      return false;
    }
  });
  draw();
}

/* ---------- focus mode ----------
   The ADHD tools (What now, Today, focus route, energy, break down, streaks)
   stay out of the way until someone turns focus mode on. */
function setFocusMode(on) {
  localStorage.focusMode = on ? '1' : '0';
  document.documentElement.classList.toggle('focus-on', on);
  if (!on && S.drawer === 'route') { S.drawer = localStorage.drawer = 'notes'; }
  render?.(); renderDrawer?.();
  toast(on ? 'Odak modu açık: Şimdi ne?, Bugün, odak rotası, enerji ve parçalama hazır' : 'Odak modu kapalı');
}
addEventListener('keydown', e => {
  if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f' && !e.target.closest('input, textarea, [contenteditable]') && $('#modal').hidden) {
    e.preventDefault(); e.stopImmediatePropagation(); setFocusMode(!focusOn());
  }
}, true);

/* Sign-in and sign-up have their own pages now (/login, /signup). */
authModal = function (mode) {
  const q = new URLSearchParams({ next: location.pathname + location.hash });
  if (S.invite) q.set('invite', S.invite);
  location.href = (mode === 'login' ? '/login?' : '/signup?') + q;
};
