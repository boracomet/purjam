/* GIF library: search (GIPHY or KLIPY through the server), my library,
   drag a GIF onto the canvas or onto a note, put one in a note or a document.
   Tenor's public API was shut down in June 2026, so it is not used. */
'use strict';

const GF = { mode: { mode: 'canvas' }, tab: 'search', q: '', items: [], next: 0, provider: null, loading: false, done: false, seq: 0 };

function openGifs(mode = { mode: 'canvas' }) {
  GF.mode = mode;
  const pop = $('#gifPop');
  pop.hidden = false;
  pop.className = 'panel gifPop ' + (mode.mode === 'canvas' ? 'atBar' : 'atSide');
  $('#gifBtn').classList.add('on');
  if (!pop.dataset.built) buildGifPop();
  GF.title = mode.mode === 'note' ? 'Nota GIF ekle' : mode.mode === 'doc' ? 'Belgeye GIF ekle' : 'GIF kütüphanesi';
  gifTexts();
  if (mode.mode === 'canvas') {
    let b = $('#gifBtn').getBoundingClientRect(); if (!b.width) b = { left: innerWidth / 2, width: 0 };
    pop.style.left = Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, b.left + b.width / 2 - pop.offsetWidth / 2)) + 'px';
  } else pop.style.left = '';
  if (!GF.items.length) loadGifs(true);
  setTimeout(() => $('#gifQ').focus(), 0);
}
function closeGifs() { $('#gifPop').hidden = true; $('#gifBtn').classList.remove('on'); }
function buildGifPop() {
  const pop = $('#gifPop');
  pop.dataset.built = '1';
  pop.innerHTML = `<div class="tpHead"><b id="gifTitle">GIF</b><button class="icon" data-g="close" aria-label="Kapat">${I.x}</button></div>
    <div class="gifSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input id="gifQ" placeholder="GIF ara: kutlama, kahve, yaptım…" autocomplete="off" aria-label="GIF ara"></div>
    <div class="tabs small gifTabs"><button data-gtab="search" class="on">GIF</button><button data-gtab="photos">Fotoğraf</button><button data-gtab="library">Kütüphanem</button></div>
    <div class="gifGrid" id="gifGrid"></div>
    <div class="gifFoot"><button data-g="upload">${I.plus}GIF yükle</button><span class="grow"></span><span id="gifBy"></span></div>
    <input type="file" id="gifFile" accept="image/gif,image/webp" hidden>`;
  let t = 0;
  $('#gifQ').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { GF.q = e.target.value.trim(); if (GF.tab === 'library' && GF.q) setGifTab('search'); else loadGifs(true); }, 260); });
  $('#gifQ').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeGifs(); } if (e.key === 'Enter') { const first = GF.items[0]; if (first) pickGif(first); } });
  $('#gifGrid').addEventListener('scroll', e => { const g = e.target; if (g.scrollTop + g.clientHeight > g.scrollHeight - 200) loadGifs(false); });
  $('#gifGrid').addEventListener('click', e => { const it = e.target.closest('[data-gi]'); if (it) pickGif(GF.items[+it.dataset.gi]); });
  $('#gifGrid').addEventListener('dragstart', e => {
    const it = e.target.closest('[data-gi]'); if (!it) return;
    const g = GF.items[+it.dataset.gi];
    e.dataTransfer.setData('text/x-gif', JSON.stringify(g));
    e.dataTransfer.effectAllowed = 'copy';
    const img = it.querySelector('img'); if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
    setTimeout(() => $('#gifPop').classList.add('dragging'), 0);
  });
  $('#gifGrid').addEventListener('dragend', () => $('#gifPop').classList.remove('dragging'));
  pop.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.g === 'close') closeGifs();
    if (b.dataset.g === 'upload') $('#gifFile').click();
    if (b.dataset.gtab) setGifTab(b.dataset.gtab);
  });
  $('#gifFile').addEventListener('change', e => { uploadGif(e.target.files[0]); e.target.value = ''; });
  pop.addEventListener('pointerdown', e => e.stopPropagation());
}
function setGifTab(tab) {
  GF.tab = tab;
  $$('#gifPop [data-gtab]').forEach(b => b.classList.toggle('on', b.dataset.gtab === tab));
  gifTexts(); loadGifs(true);
}
// a photo search is the same window with other words
function gifTexts() {
  const ph = GF.tab === 'photos';
  $('#gifTitle').textContent = tr(ph ? 'Fotoğraf ekle' : GF.title); $('#gifQ').placeholder = tr(ph ? 'Fotoğraf ara: deniz, ofis, kedi…' : 'GIF ara: kutlama, kahve, yaptım…'); $('#gifQ').setAttribute('aria-label', tr(ph ? 'Fotoğraf ara' : 'GIF ara'));
  $('#gifPop [data-g="upload"]').hidden = ph;
}
function openPhotos(mode) { openGifs(mode); if (GF.tab !== 'photos') setGifTab('photos'); }
const photoUsed = g => { if (g.used) fetch('/api/photos/use', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ used: g.used }) }).catch(() => {}); };
async function loadGifs(reset) {
  if (reset) { GF.items = []; GF.next = 0; GF.done = false; $('#gifGrid').scrollTop = 0; }
  if (GF.loading && !reset) return;
  if (GF.done) return;
  const my = ++GF.seq;
  GF.loading = true;
  if (reset) $('#gifGrid').innerHTML = '<div class="gifMsg">Yükleniyor…</div>';
  const path = GF.tab === 'photos' ? `/api/photos?q=${encodeURIComponent(GF.q)}&page=${GF.next + 1}` : GF.tab === 'library' ? '/api/gifs/library' : `/api/gifs?q=${encodeURIComponent(GF.q)}&pos=${GF.next}`;
  const r = await fetch(path).then(r => r.json().then(j => (r.ok ? j : { error: j.error || 'Olmadı' }))).catch(() => ({ error: 'Bağlantı yok' }));
  if (my !== GF.seq) return;
  GF.loading = false;
  GF.provider = r.provider ?? GF.provider;
  $('#gifBy').innerHTML = GF.provider === 'unsplash' ? '<a href="https://unsplash.com/?utm_source=purjam&utm_medium=referral" target="_blank" rel="noopener">Unsplash</a>' : GF.provider === 'giphy' ? 'Powered by GIPHY' : GF.provider === 'klipy' ? 'Powered by KLIPY' : GF.provider === 'openverse' ? 'Openverse · CC lisanslı' : '';
  if (r.error) { $('#gifGrid').innerHTML = `<div class="gifMsg">${esc(r.error)}</div>`; return; }
  let items = r.items || [];
  if (GF.tab === 'library' && GF.q) items = items.filter(g => (g.title || '').toLocaleLowerCase('tr').includes(GF.q.toLocaleLowerCase('tr')));
  if (GF.tab === 'library' || !items.length) GF.done = true;
  if (GF.tab === 'photos') { GF.next++; if (!r.more) GF.done = true; } else GF.next = r.next || GF.next + items.length;
  GF.items.push(...items);
  renderGifGrid();
}
function renderGifGrid() {
  const grid = $('#gifGrid');
  if (!GF.items.length) {
    grid.innerHTML = GF.tab === 'search' && GF.provider === ''
      ? `<div class="gifMsg"><b>GIF araması için bir anahtar gerekiyor</b>Tenor'un herkese açık API'si Haziran 2026'da kapandı. Arama GIPHY ile çalışır: <a href="https://developers.giphy.com/dashboard/" target="_blank" rel="noopener">developers.giphy.com</a>'dan ücretsiz bir API anahtarı al, <code>data/giphy.key</code> dosyasına yapıştır ve sunucuyu yeniden başlat (ya da <code>GIPHY_API_KEY=…</code> ile başlat).<br><br>Şimdilik <button class="link" data-gtab="library">Kütüphanem</button> sekmesini kullanabilir, bilgisayarından GIF yükleyebilirsin.</div>`
      : `<div class="gifMsg">${GF.tab === 'library' ? 'Kütüphanen boş. Kullandığın ve yüklediğin GIF\'ler burada birikir.' : 'Sonuç yok. Başka bir kelime dene.'}</div>`;
    return;
  }
  const cols = [[], []], hgt = [0, 0];
  GF.items.forEach((g, i) => { const k = hgt[0] <= hgt[1] ? 0 : 1; cols[k].push([g, i]); hgt[k] += (g.h && g.w ? g.h / g.w : 1); });
  grid.innerHTML = cols.map(col => `<div class="gifCol">${col.map(([g, i]) => `<span class="gifWrap"><button class="gifItem" data-gi="${i}" draggable="true" title="${esc(g.title || 'GIF')}${g.credit ? ' — ' + esc(g.credit) : ''} · tıkla: ekle, sürükle: bırak" style="aspect-ratio:${g.w && g.h ? g.w + '/' + g.h : '1'}"><img src="${esc(g.thumb || g.url)}" alt="${esc(g.title || 'GIF')}" loading="lazy" draggable="false"></button>${g.by && g.thumb ? `<a class="phBy" href="${esc(g.by)}" target="_blank" rel="noopener" data-user>${esc(g.credit.split(' · ')[0])}</a>` : ''}</span>`).join('')}</div>`).join('');
}
function remember(g) { if (g.thumb) { photoUsed(g); return; } fetch('/api/gifs/use', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(g) }).catch(() => {}); }

/* ---------- putting a GIF somewhere ---------- */

function gifToCanvas(g, w) {
  const width = g.thumb ? (g.h > g.w ? 360 : 480) : Math.min(320, Math.max(120, g.w || 240)), height = Math.round(width * (g.w && g.h ? g.h / g.w : 0.75));
  const at = w || roomFor(width, height);
  send({ type: 'image', image: g.url, w: width, h: height, name: (g.title || 'GIF').slice(0, 48), credit: g.credit || '', x: Math.round(at.x - width / 2), y: Math.round(at.y - height / 2) });
  remember(g);
}
function gifToNote(c, g) {
  if (!c) return;
  if (c.owner === S.me) send({ type: 'write', id: c.id, data: { gif: g.url } }); else quickWrite(c, { gif: g.url });
  remember(g);
}
function pickGif(g) {
  if (!g) return;
  const m = GF.mode;
  if (m.mode === 'note') { gifToNote(card(m.id), g); closeGifs(); toast(g.thumb ? 'Fotoğraf nota eklendi' : 'GIF nota eklendi'); return; }
  if (m.mode === 'doc' && edState?.doc) {
    const i = Math.min(m.index, edState.blocks.length - 1);
    setBlocks(bs => { bs[i] = { t: 'gif', text: g.url }; if (i === bs.length - 1) bs.push({ t: 'p', text: '' }); }, i + 1);
    remember(g); closeGifs(); return;
  }
  gifToCanvas(g); toast(g.thumb ? 'Fotoğraf eklendi' : 'GIF eklendi · istersen sürükleyerek de bırakabilirsin');
}
// Dropped from the library: onto a note it goes in the note, elsewhere it becomes a card.
function dropGif(g, e, w) {
  $('#gifPop').classList.remove('dragging');
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card'), c = el && card(el.dataset.id);
  if (c && !c.kind && !c.cols && !c.image) {
    if (c.locked || (c.owner && c.owner !== S.me)) return toast('Bu not kilitli ya da düzenleniyor');
    gifToNote(c, g); toast(g.thumb ? 'Fotoğraf nota eklendi' : 'GIF nota eklendi'); return;
  }
  gifToCanvas(g, w);
}
async function uploadGif(file) {
  if (!file) return;
  if (!/^image\/(gif|webp)$/.test(file.type)) return toast('Yalnızca GIF ya da WebP');
  const fd = new FormData(); fd.append('file', file);
  const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/upload?token=${encodeURIComponent(token(S.canvas))}`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return toast(j.error || 'Yüklenemedi');
  const img = new Image(); img.src = j.url;
  await img.decode().catch(() => {});
  remember({ url: j.url, w: img.naturalWidth || 240, h: img.naturalHeight || 180, title: file.name.replace(/\.\w+$/, '').slice(0, 60) });
  toast('GIF kütüphanene eklendi');
  setTimeout(() => setGifTab('library'), 200);
}

/* ---------- wiring ---------- */

$('#gifBtn').onclick = () => ($('#gifPop').hidden || GF.mode.mode !== 'canvas' ? openGifs({ mode: 'canvas' }) : closeGifs());
$('#editor').addEventListener('click', e => {
  const b = e.target.closest('[data-a="gif"], [data-a="gifoff"]'); if (!b || !edState) return;
  if (b.dataset.a === 'gif') openGifs({ mode: 'note', id: edState.id });
  else send({ type: 'write', id: edState.id, data: { gif: '' } });
});
addEventListener('pointerdown', e => {
  if (!$('#gifPop').hidden && !e.target.closest('#gifPop, #gifBtn, [data-a="gif"], #slashMenu')) closeGifs();
}, true);
addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#gifPop').hidden) { e.stopImmediatePropagation(); closeGifs(); return; }
  if (e.key.toLowerCase() !== 'q' || e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, [contenteditable]') || !$('#modal').hidden || S.editing || S.locked) return;
  e.preventDefault(); $('#gifBtn').click();
}, true);
ACTIONS.splice(3, 0, ['GIF kütüphanesi', 'Q', () => openGifs({ mode: 'canvas' })], ['Fotoğraf ara', '', () => openPhotos()]);
