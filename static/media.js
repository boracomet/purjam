/* Media on the canvas: players of other sites (YouTube, Spotify, Vimeo, Loom,
   Google Docs, Figma) and uploaded videos and PDFs, each a card with a bar on top that
   moves it. A player takes the mouse only after a click on it, so the canvas
   still pans and zooms over it. */
'use strict';

// Public players go on the canvas at once; a document may be private, so it
// arrives as a link and can be opened up from its toolbar.
const embedNow = e => e && !['gdoc', 'figma'].includes(e.k);

const oembed = {
  yt: u => 'https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent(u),
  spotify: u => 'https://open.spotify.com/oembed?url=' + encodeURIComponent(u),
  vimeo: u => 'https://vimeo.com/api/oembed.json?url=' + encodeURIComponent(u),
};
async function embedInfo(e) {
  if (!oembed[e.k]) return { title: EMBED_NAMES[e.k], thumb: '' };
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 4000);
  try {
    const j = await (await fetch(oembed[e.k](e.url), { signal: stop.signal })).json(), thumb = String(j.thumbnail_url || '');
    return { title: String(j.title || EMBED_NAMES[e.k]).slice(0, 80), thumb: /^https:\/\//.test(thumb) ? thumb : '' };
  } catch { return { title: EMBED_NAMES[e.k], thumb: '' }; } finally { clearTimeout(t); }
}

/* ---------- putting one on the canvas ---------- */
async function sendEmbed(e, at) {
  const { title } = await embedInfo(e), w = Math.min(e.w, innerWidth < 700 ? 340 : e.w), h = w < e.w && e.k !== 'spotify' ? Math.round((e.h - 34) * w / e.w) + 34 : e.h;
  at ||= roomFor(w, h);
  const picked = whenAdded('embed', c => { S.multi.clear(); S.sel = c.id; render(); });
  send({ type: 'embed', name: title, x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w, h, data: { body: e.url } }); picked();
  return true;
}
const _sendLinkM = sendLink;
sendLink = async function (url, at) { const e = embedOf(url); return embedNow(e) ? sendEmbed(e, at) : _sendLinkM(url, at); };

const EMBED_ASK = {
  yt: ['YouTube videosu ekle', 'Video ya da oynatma listesi bağlantısını yapıştır.', 'https://www.youtube.com/watch?v=…'],
  spotify: ['Spotify ekle', 'Şarkı, albüm, çalma listesi ya da podcast bağlantısını yapıştır.', 'https://open.spotify.com/playlist/…'],
};
function askEmbed(k) {
  const [h, p, ph] = EMBED_ASK[k];
  modal(`<h2>${h}</h2><p class="mSub">${p}</p><input type="text" inputmode="url" id="emIn" maxlength="900" placeholder="${ph}" aria-label="Web adresi" autocomplete="off"><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep>Ekle</button></div>`, async act => {
    if (act !== 'ok') return false;
    const e = embedOf($('#emIn').value);
    if (e?.k !== k) { toast(k === 'yt' ? 'Geçerli bir YouTube video ya da playlist bağlantısı yapıştır' : 'Geçerli bir Spotify bağlantısı yapıştır'); return false; }
    closeModal(); sendEmbed(e); return false;
  });
  $('#emIn').focus();
  $('#emIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="ok"]').click(); });
}

/* ---------- uploads, with how far they are ---------- */
const VIDEO_RX = /\.(mp4|m4v|webm|mov|ogv)$/i;
const isVideoFile = f => /^video\//.test(f.type) && VIDEO_RX.test(f.name) || VIDEO_RX.test(f.name) && !/^audio\//.test(f.type);
const isPdf = f => /\.pdf$/i.test(f.name);
const isPicFile = f => /^image\/(png|jpe?g|gif|webp)$/.test(f.type);
const mediaSize = (url, video) => new Promise(res => {
  const el = document.createElement(video ? 'video' : 'img'), t = setTimeout(() => res([0, 0]), 6000), end = (...s) => { clearTimeout(t); res(s); };
  el.onerror = () => end(0, 0);
  if (video) { el.preload = 'metadata'; el.muted = true; el.onloadedmetadata = () => end(el.videoWidth, el.videoHeight); } else el.onload = () => end(el.naturalWidth, el.naturalHeight);
  el.src = url;
});
// → {url, name, size, kind, w, h}, or an Error with a message to show
function upFile(f, onStep = () => {}) {
  const pic = isPicFile(f), video = !pic && isVideoFile(f), max = pic ? 15 : video ? 50 : 25;
  if (f.size > max << 20) return Promise.reject(new Error(`${f.name}: ${tr('en çok')} ${max} MB`));
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(), fd = new FormData(); fd.append('file', f);
    x.open('POST', `/api/canvas/${encodeURIComponent(S.canvas)}/${pic ? 'upload' : 'file'}?token=${encodeURIComponent(token(S.canvas))}`);
    x.upload.onprogress = e => e.lengthComputable && onStep(e.loaded / e.total);
    x.onerror = () => no(new Error(tr('Yüklenemedi')));
    x.onload = async () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch { /* not ours */ }
      if (x.status !== 200 || !j.url) { no(new Error(tr(j.error || 'Yüklenemedi'))); return; }
      const local = pic || video ? URL.createObjectURL(f) : '', [w, h] = local ? await mediaSize(local, video) : [0, 0];
      if (local) URL.revokeObjectURL(local);
      ok({ url: j.url, name: f.name.slice(0, 120), size: f.size, kind: pic ? 'image' : video ? 'video' : isPdf(f) ? 'pdf' : /^audio\//.test(f.type) ? 'audio' : 'file', w, h });
    };
    x.send(fd);
  });
}
const upBar = document.createElement('div'); upBar.id = 'upBar'; upBar.hidden = true; upBar.setAttribute('role', 'status'); document.body.append(upBar);
const upShow = (name, p) => { upBar.hidden = false; upBar.innerHTML = `<span><b data-user>${esc(name)}</b><em>%${Math.round(p * 100)}</em></span><i style="width:${p * 100}%"></i>`; };

// An uploaded thing as the card that suits it
function putFile(f, at) {
  if (!can('files')) { deniedToast('file'); return; }
  const name = f.name.replace(/\.[^.]+$/, '') || f.name;
  if (f.kind === 'image' || f.kind === 'video') {
    const nw = f.w || 480, nh = f.h || (f.kind === 'video' ? 270 : 360), k = Math.min(1, 480 / nw, 480 / nh), w = Math.max(f.kind === 'video' ? 240 : 40, Math.round(nw * k)), h = Math.max(40, Math.round(w * nh / nw)) + (f.kind === 'video' ? 34 : 0);
    at ||= roomFor(w, h);
    send({ type: f.kind, image: f.url, name, size: f.size, x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w, h });
  } else if (f.kind === 'pdf') { const w = Math.min(480, innerWidth - 40), h = Math.round(w * 1.3) + 34; at ||= roomFor(w, h); send({ type: 'pdf', image: f.url, name, size: f.size, x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w, h }); }
  else { at ||= roomFor(260, 72); send({ type: 'file', image: f.url, name: f.name, size: f.size, x: Math.round(at.x - 130), y: Math.round(at.y - 36) }); }
}
const _addFilesM = addFiles;
addFiles = async function (files, at) {
  const all = [...files], vids = all.filter(f => isVideoFile(f) || isPdf(f)), rest = all.filter(f => !vids.includes(f));
  if (rest.length) _addFilesM(rest, at);
  if (!vids.length || S.locked || !S.board) return;
  let { x, y } = at || {};
  for (const f of vids) {
    upShow(f.name, 0);
    try { putFile(await upFile(f, p => upShow(f.name, p)), at && { x, y }); x += isPdf(f) ? 520 : 40; y += isPdf(f) ? 0 : 40; } catch (e) { toast(e.message); }
  }
  upBar.hidden = true;
};
const vidIn = document.createElement('input'); vidIn.type = 'file'; vidIn.accept = 'video/mp4,video/webm,video/quicktime,.mp4,.m4v,.webm,.mov,.ogv'; vidIn.multiple = true; vidIn.hidden = true; document.body.append(vidIn);
vidIn.onchange = () => { addFiles(vidIn.files); vidIn.value = ''; };

/* ---------- the card ---------- */
const EM_I = {
  yt: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor"/>',
  spotify: '<circle cx="12" cy="12" r="9"/><path d="M7.5 9.6c3-.9 6.3-.6 9 .9M8 12.6c2.5-.7 5-.4 7.3.8M8.5 15.400c1.9-.5 3.8-.3 5.5.6"/>',
  video: '<rect x="3" y="5.5" width="13" height="13" rx="2.5"/><path d="M16 10.500l5-3v9l-5-3z"/>',
  play: '<path d="M8 5.500v13l10.5-6.500z" fill="currentColor"/>',
  pdf: '<path d="M6.5 3.500H14l4.5 4.500v11a1.5 1.5 0 0 1-1.5 1.500h-10.500A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.500z"/><path d="M14 3.500V8h4.500M8.5 13h7M8.5 16.500h5"/>',
};
Object.assign(W_ICON, { yt: EM_I.yt, spotify: EM_I.spotify, video: EM_I.video });
Object.assign(W_ART, {
  yt: () => '<span class="mini mVid"><svg viewBox="0 0 92 64"><rect width="92" height="64" rx="8" fill="#f03"/><path d="M38 20v24l20-12z" fill="#fff"/></svg></span>',
  spotify: () => '<span class="mini mVid"><svg viewBox="0 0 92 64"><rect width="92" height="64" rx="8" fill="#1f1f1f"/><rect x="9" y="12" width="40" height="40" rx="4" fill="#1ed760"/><path d="M17 27c8-2.5 17-2 24 2M19 34c7-2 14-1.5 20 1.500M21 41c5-1.5 10-1 15 1" stroke="#1f1f1f" stroke-width="3" stroke-linecap="round" fill="none"/><path d="M57 22h26M57 31h18" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".8"/></svg></span>',
  video: () => '<span class="mini mVid"><svg viewBox="0 0 92 64"><rect width="92" height="64" rx="8" fill="#2c3e50"/><path d="M0 64L26 34l18 18 14-12 34 24z" fill="#4f7fa8"/><circle cx="46" cy="30" r="13" fill="#fff"/><path d="M42 24v12l10-6z" fill="#2c3e50"/></svg></span>',
});
const emSVG = d => `<svg viewBox="0 0 24 24">${d}</svg>`;
const isMedia = c => ['embed', 'video', 'pdf'].includes(c?.kind);
// The browser's own reader; phones that have none get a button that opens the file
const pdfHTML = (url, name) => navigator.pdfViewerEnabled === false ? `<p class="emBad">${esc(tr('Bu tarayıcı PDF’i burada gösteremiyor.'))} <a href="${esc(url)}" target="_blank" rel="noopener">${esc(tr('Yeni sekmede aç'))}</a></p>` : `<iframe src="${esc(url)}#view=FitH" title="${esc(name)}" loading="lazy"></iframe>`;
function mediaBody(c) {
  const box = document.createElement('div'); box.className = 'emBody'; box.dataset.user = '';
  if (c.kind === 'embed' && embedOf(c.body)?.k === 'spotify') box.style.background = 'var(--panel)';
  if (c.kind === 'pdf') { box.innerHTML = pdfHTML(c.file, c.title); return box; }
  if (c.kind === 'video') {
    box.innerHTML = `<video src="${esc(c.file)}" preload="metadata" controls playsinline></video>`;
    $('video', box).addEventListener('error', () => { box.innerHTML = `<p class="emBad">${esc(tr('Bu video bu tarayıcıda oynatılamıyor.'))} <a href="${esc(c.file)}?dl=1" download>${esc(tr('İndir'))}</a></p>`; });
    return box;
  }
  const e = embedOf(c.body); if (!e) return box;
  if (e.k === 'yt' && e.v) box.innerHTML = `<img src="https://i.ytimg.com/vi/${e.v}/hqdefault.jpg" alt="" draggable="false"><button class="emPlay" aria-label="${esc(tr('Çal'))}">${emSVG(EM_I.play)}</button>`;
  else mediaFrame(box, e, c.title);
  return box;
}
function mediaFrame(box, e, title) {
  const f = document.createElement('iframe'); f.title = title || EMBED_NAMES[e.k]; f.loading = 'lazy'; f.allowFullscreen = true;
  f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.src = e.src;
  box.innerHTML = ''; box.append(f);
}
const _paintCardM = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (!isMedia(c)) { el._media = null; return _paintCardM(el, c, lockedBy, handles, routeIdx); }
  const key = c.file || c.body; // the player stays as it is while the rest is redrawn, or it would start over
  if (el._media !== key || !el.querySelector('.emBody')) { el._media = key; el.innerHTML = '<div class="emBar"></div>'; el.append(mediaBody(c)); el.insertAdjacentHTML('beforeend', '<div class="emShield"></div>'); }
  const e = c.kind === 'embed' && embedOf(c.body);
  $('.emBar', el).innerHTML = `<i>${emSVG(EM_I[e ? e.k : c.kind] || LI.link)}</i><b data-user>${esc(c.title)}</b>${e ? `<a class="lkGo" href="${esc(e.url)}" target="_blank" rel="noopener noreferrer" title="Bağlantıyı aç" aria-label="Bağlantıyı aç">${I.openLink}</a>` : `<a class="lkGo" href="${esc(c.file)}?dl=1" download title="İndir" aria-label="İndir">${emSVG('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}</a>`}`;
  el.querySelectorAll('.handle, .social, .noSeeB').forEach(h => h.remove());
  if (handles) el.insertAdjacentHTML('beforeend', ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join(''));
};
// A click (not a drag) hands the mouse to the player; a press anywhere else takes it back.
let emAt = null;
const emLive = el => { $$('.card[data-live]').forEach(x => { if (x !== el) delete x.dataset.live; }); if (el) el.dataset.live = '1'; };
document.addEventListener('pointerdown', e => {
  emAt = { x: e.clientX, y: e.clientY };
  if (!e.target.closest?.('.card[data-live]')) emLive(null);
}, true);
stage.addEventListener('pointerdown', e => { if (e.target.closest('.emBody')) e.stopPropagation(); }, true); // only reached once live
stage.addEventListener('click', e => {
  const el = e.target.closest('.card'); if (!el || !e.target.closest('.emShield') || !['select', 'hand'].includes(S.tool)) return;
  if (emAt && Math.hypot(e.clientX - emAt.x, e.clientY - emAt.y) > 6) return;
  playCard(el);
});
function playCard(el) {
  const c = card(el.dataset.id); if (!isMedia(c)) return;
  emLive(el);
  const v = $('video', el); if (v) { v.paused ? v.play().catch(() => {}) : v.pause(); return; }
  const e = embedOf(c.body); if (e && $('.emPlay', el)) mediaFrame($('.emBody', el), e, c.title);
}
const _startEditingM = startEditing;
startEditing = function (id) { if (isMedia(card(id))) { const el = cardEls.get(id); if (el) playCard(el); return; } return _startEditingM(id); };

/* ---------- its toolbar ---------- */
const _renderCtxM = renderCtx;
renderCtx = function () {
  const bar = $('#ctx'), was = bar.dataset.key; _renderCtxM();
  const c = S.sel && card(S.sel); if (bar.hidden || !c || was === bar.dataset.key && bar.querySelector('.mdX')) return;
  bar.querySelectorAll('.mdX').forEach(x => x.remove());
  const b = (a, title, svg) => `<button class="mdX" data-md="${a}" title="${title}" aria-label="${title}">${emSVG(svg)}</button>`, e = (c.kind === 'embed' || c.kind === 'link') && embedOf(c.body);
  let html = '';
  if (isMedia(c)) html += b('rename', 'Adını değiştir', '<path d="M5 19l1-4L16.5 4.500l3 3L9 18z"/>');
  if (c.kind === 'embed' && (e?.k === 'spotify' || e?.k === 'yt') && can('player')) html += b('deck', 'Plak çalarda herkese çal', '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.5"/>');
  if (c.kind === 'link' && e) html += b('open', 'Canvasta göster', '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 9h17"/>');
  if (c.kind === 'embed') html += b('link', 'Bağlantıya çevir', LI.link);
  if (c.kind === 'table') html += b('csv', 'CSV olarak indir', '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>');
  if (canOpenFile(c)) html += b('file', 'Canvasta aç', '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M3.5 9h17"/>');
  if (canEditPic(c)) html += b('pic', 'Resmi düzenle: kırp, döndür, renk', '<path d="M7 3v14h14M3 7h14v14"/>');
  if (html) bar.insertAdjacentHTML('afterbegin', html + '<span class="sep mdX"></span>');
};
$('#ctx').addEventListener('click', e => {
  const a = e.target.closest('[data-md]')?.dataset.md, c = a && card(S.sel); if (!c) return;
  e.stopImmediatePropagation();
  if (a === 'rename') askText('Adını değiştir', c.title, v => send({ type: 'rename', id: c.id, name: v }));
  if (a === 'deck') plAddUrl(c.body, c.title);
  if (a === 'csv') tableCSV(c);
  if (a === 'pic') editPicture(c);
  if (a === 'file') openFileCard(c);
  if (a === 'open') { const x = embedOf(c.body), r = rectOf(c); send({ type: 'embed', name: c.title, x: r.x, y: r.y, w: x.w, h: x.h, data: { body: x.url } }); send({ type: 'delete', id: c.id }); }
  if (a === 'link') { const r = rectOf(c); send({ type: 'linkCard', name: c.title, x: r.x, y: r.y, data: { body: c.body } }); send({ type: 'delete', id: c.id }); }
}, true);

/* ---------- dropped on the canvas: a link, a file from a channel, a channel ---------- */
addEventListener('drop', e => {
  if (!e.target.closest?.('#stage') || e.target.closest('.chatBox') || !S.board || !canEditHere() || e.dataTransfer.files.length) return;
  const get = t => e.dataTransfer.getData(t), w = toWorld(e.clientX, e.clientY), file = get('text/x-chfile'), ch = get('text/x-chchan');
  if (file) { try { putFile(JSON.parse(file), w); } catch { /* not ours */ } } else if (ch) chatCard(ch, w);
  else if (get('text/x-comp') || get('text/x-gif')) return;
  else {
    const url = (get('text/uri-list') || get('text/plain')).split('\n').map(s => s.trim()).find(s => s && s[0] !== '#') || '';
    if (!/^(https?:\/\/|spotify:)\S+$/.test(url)) return;
    if (e.target.closest('.playerCard') && ['yt', 'spotify'].includes(embedOf(url)?.k)) plAddUrl(url); else sendLink(url, w);
  }
  e.preventDefault(); e.stopImmediatePropagation(); dragDepth = 0; $('#dropHint').hidden = true;
}, true);
// the music panel takes them too
addEventListener('drop', e => {
  if (!e.target.closest?.('#timerPop')) return;
  const url = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain')).trim().split('\n')[0];
  if (['yt', 'spotify'].includes(embedOf(url)?.k)) { e.preventDefault(); e.stopImmediatePropagation(); plAddUrl(url); }
}, true);

/* ---------- a picture or video over the whole screen ---------- */
const lightBox = document.createElement('div'); lightBox.id = 'lightBox'; lightBox.hidden = true; lightBox.setAttribute('role', 'dialog'); lightBox.setAttribute('aria-modal', 'true'); document.body.append(lightBox);
let lightFile = null, lightBack = null;
function openLight(f) {
  lightFile = f; lightBack = document.activeElement;
  lightBox.innerHTML = `<header><b data-user>${esc(f.name)}</b><span class="grow"></span>${can('files') ? `<button data-lb="put">${esc(tr('Canvasa koy'))}</button>` : ''}<a href="${esc(f.url)}${f.kind === 'image' ? '' : '?dl=1'}" download="${esc(f.name)}">${esc(tr('İndir'))}</a><button data-lb="x" aria-label="${esc(tr('Kapat'))}">${I.x}</button></header>
    <div class="lbBody" data-user>${f.kind === 'video' ? `<video src="${esc(f.url)}" controls autoplay playsinline></video>` : f.kind === 'pdf' ? pdfHTML(f.url, f.name) : `<img src="${esc(f.url)}" alt="${esc(f.name)}">`}</div>`;
  lightBox.hidden = false; $('[data-lb="x"]', lightBox).focus();
}
function closeLight() { lightBox.hidden = true; lightBox.innerHTML = ''; lightBack?.focus?.({ preventScroll: true }); }
lightBox.addEventListener('click', e => {
  const a = e.target.closest('[data-lb]')?.dataset.lb;
  if (a === 'put') { putFile(lightFile); closeLight(); toast('Canvasa eklendi'); }
  if (a === 'x' || e.target === lightBox || e.target.matches('.lbBody')) closeLight();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && !lightBox.hidden) { e.preventDefault(); e.stopImmediatePropagation(); closeLight(); } }, true);
