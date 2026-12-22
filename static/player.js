// The turntable. One per canvas: whoever puts a record on, everyone on the
// canvas hears it from the same second; each person can mute it on their own
// side. Records are the ready-made tracks bundled with PurJam, or audio files
// uploaded to the canvas. It lives in the music panel and, if wanted, on the canvas.

const P = { el: null, ytFrame: null, playingKey: '', skew: 0, lastAt: 0, muted: localStorage.plMute === '1', shown: '' };
const plState = () => S.board?.player || { records: [], cur: '', playing: false, pos: 0, at: 0 };
// the ready-made records (the server has the same list)
const PL_LIB = [
  { id: 'lib-highball', title: 'Highball', artist: 'Lukrembo', src: '/static/music/highball.mp3', kind: 'audio', hue: 50, cover: '/static/music/highball.webp' },
  { id: 'lib-jay', title: 'Jay', artist: 'Lukrembo', src: '/static/music/jay.mp3', kind: 'audio', hue: 14, cover: '/static/music/jay.webp' },
];
const plAll = () => [...PL_LIB, ...plState().records];
const plRec = id => plAll().find(r => r.id === id);
const plHue = id => plRec(id)?.hue ?? [...String(id)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
// seconds into the record right now, by the server's clock
const plPos = () => { const p = plState(); return p.playing ? p.pos + Math.max(0, (Date.now() + P.skew - p.at) / 1000) : p.pos; };

const ytThumb = r => { const { v } = ytParts(r.src); return v ? `https://i.ytimg.com/vi/${v}/mqdefault.jpg` : ''; };
const plCover = x => x?.cover || (x?.kind === 'yt' ? ytThumb(x) : x?.kind === 'spotify' ? spCover(x.src) : '');
// A Spotify cover comes from its oEmbed answer; asked once, then remembered
const SP_COVERS = (() => { try { return JSON.parse(localStorage.spCovers || '{}'); } catch { return {}; } })();
function spCover(src) {
  if (src in SP_COVERS) return SP_COVERS[src];
  SP_COVERS[src] = '';
  embedInfo({ k: 'spotify', url: src }).then(({ thumb }) => { if (!thumb) return; SP_COVERS[src] = thumb; localStorage.spCovers = JSON.stringify(Object.fromEntries(Object.entries(SP_COVERS).filter(x => x[1]).slice(-40))); plPaint(); });
  return '';
}
const plThumb = x => plCover({ kind: embedOf(x.src)?.k, src: x.src });
// the last five YouTube links this person played, kept in their browser
// Recent YouTube links belong to the account (or this browser's guest).
const plRecentKey = () => 'plRecentYt:' + (S.user?.id || 'guest');
const plRecent = () => { try { return JSON.parse(localStorage[plRecentKey()] || '[]').slice(0, 5); } catch { return []; } };
function plRemember(src, title) {
  const list = [{ src, title }, ...plRecent().filter(x => x.src !== src)].slice(0, 5);
  localStorage[plRecentKey()] = JSON.stringify(list);
}
// the video's title, from YouTube's own oEmbed endpoint
async function ytTitle(url) {
  try { const j = await (await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`)).json(); return String(j.title || '').slice(0, 80); } catch { return ''; }
}
async function plAddYt(url, title) {
  url = String(url || '').trim();
  const { v, list } = ytParts(url);
  if (!/^https:\/\/([\w-]+\.)?(youtube\.com|youtu\.be)\//.test(url) || (!v && !list)) { toast('Geçerli bir YouTube video ya da playlist bağlantısı yapıştır'); return false; }
  title ||= await ytTitle(url) || 'YouTube plağı';
  plSwap(true); send({ type: 'playerAdd', image: url, name: title, item: 'play' });
  plRemember(url, title);
  return true;
}

// a YouTube or Spotify address, from anywhere: the panel, a card, a drop
async function plAddUrl(url, title) {
  const e = embedOf(url);
  if (e?.k === 'yt') return plAddYt(e.url, title);
  if (e?.k !== 'spotify') { toast('Geçerli bir YouTube ya da Spotify bağlantısı yapıştır'); return false; }
  title ||= (await embedInfo(e)).title;
  plSwap(true); send({ type: 'playerAdd', image: e.url, name: title, item: 'play' }); plRemember(e.url, title);
  return true;
}

/* ---------- sound: one audio element or one hidden YouTube player ---------- */

function plAudio() {
  if (!P.audio) { P.audio = new Audio(); P.audio.preload = 'auto'; P.audio.addEventListener('ended', () => plNext(true)); }
  return P.audio;
}
function plSilence() {
  if (P.audio) P.audio.pause();
  if (P.ytFrame) { P.ytFrame.remove(); P.ytFrame = null; }
  if (P.sp) { P.sp = null; $('#spDock')?.remove(); }
  P.playingKey = '';
}
function plVolume() { return Math.max(0, Math.min(1, (M?.vol ?? 60) / 100)); }
// Make what we hear match the shared state. Called on every board update.
function plSync() {
  const p = plState(), r = plRec(p.cur);
  if (p.at && p.at !== P.lastAt) { // a change seen live: the server's clock reads "now", so learn the offset
    if (P.lastAt || P.seenBoard) P.skew = p.at - Date.now();
    P.lastAt = p.at;
  }
  P.seenBoard = true;
  const want = r && p.playing && !P.muted ? `${r.id}@${p.at}` : '';
  if (want === P.playingKey) return;
  plSilence();
  if (!want) { plPaint(); return; }
  P.playingKey = want;
  const at = Math.floor(plPos());
  if (r.kind === 'audio') {
    const a = plAudio();
    if (!a.src.endsWith(r.src)) a.src = r.src;
    const go = () => { try { a.currentTime = a.duration ? at % a.duration : at; } catch {} a.volume = plVolume(); a.play().catch(() => plNeedTap()); };
    a.readyState >= 1 ? go() : a.addEventListener('loadedmetadata', go, { once: true });
  } else if (r.kind === 'spotify') spDock(r, at);
  else {
    const { v, list } = ytParts(r.src);
    const q = new URLSearchParams({ autoplay: '1', start: String(at), enablejsapi: '1', controls: '0', playsinline: '1' });
    if (list) q.set('list', list); else q.set('loop', '1'), q.set('playlist', v);
    const f = document.createElement('iframe');
    f.className = 'plYt'; f.title = 'Plak çalar'; f.allow = 'autoplay; encrypted-media'; f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.src = `https://www.youtube-nocookie.com/embed/${v || 'videoseries'}?${q}`;
    document.body.append(f); P.ytFrame = f;
    f.addEventListener('load', () => plYtVolume());
  }
  plPaint();
}
// Spotify plays only in its own, visible player: whole songs for someone signed
// in to Spotify in this browser, previews for the rest. A song joins where the
// others are; a list starts at its beginning for everyone.
function spDock(r, at) {
  const e = embedOf(r.src); if (!e) return;
  const d = document.createElement('section'); d.id = 'spDock'; d.className = 'panel'; d.setAttribute('aria-label', 'Spotify');
  d.innerHTML = `<header><b data-user>${esc(r.title)}</b><button class="icon" data-pl="mute" title="Bende sustur (takım dinlemeye devam eder)" aria-label="Bende sustur">${I.x}</button></header><iframe title="Spotify" allow="autoplay; encrypted-media; fullscreen; clipboard-write" src="${esc(e.src)}"></iframe><small>Şarkıların tamamı için bu tarayıcıda Spotify’a giriş yapmış olman gerekir.</small>`;
  document.body.append(d); P.sp = { win: $('iframe', d).contentWindow, id: r.id, at: ['track', 'episode'].includes(e.type) ? at : 0, one: e.type === 'track' || e.type === 'episode', on: false };
}
addEventListener('message', e => {
  const sp = P.sp; if (!sp || e.source !== sp.win || e.origin !== 'https://open.spotify.com') return;
  const m = e.data || {}, tell = c => sp.win.postMessage(c, 'https://open.spotify.com');
  if (m.type === 'ready' && !sp.ready) { sp.ready = true; tell({ command: 'load_complete_ack' }); tell({ command: 'play' }); }
  if (m.type === 'playback_update' && m.payload) {
    const p = m.payload;
    if (!p.isPaused && !sp.on) { sp.on = true; if (sp.at > 4 && p.duration > sp.at * 1000 + 5000) tell({ command: 'seek', timestamp: sp.at }); }
    if (sp.on && sp.one && p.isPaused && p.duration && p.position >= p.duration - 800) { sp.on = false; plNext(true); }
  }
});
function plYtVolume() {
  P.ytFrame?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'setVolume', args: [Math.round(plVolume() * 100)] }), '*');
}
function plNeedTap() {
  P.playingKey = '';
  toast('Plak çalıyor: dinlemek için müzik panelinde çal düğmesine bas');
}
$('#volume')?.addEventListener('input', () => { if (P.audio) P.audio.volume = plVolume(); plYtVolume(); });

/* ---------- a tiny needle-drop crackle, made on the spot ---------- */
function plCrackle() {
  if (P.muted) return;
  try {
    const ac = P.ac ||= new AudioContext(), n = ac.sampleRate * 0.7, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() < 0.004 ? (Math.random() * 2 - 1) : (Math.random() * 2 - 1) * 0.03) * (1 - i / n);
    const s = ac.createBufferSource(), g = ac.createGain(); g.gain.value = 0.5 * plVolume();
    s.buffer = buf; s.connect(g).connect(ac.destination); s.start();
  } catch {}
}

/* ---------- commands ---------- */

function plPlay(id, from = 0) { if (!id) return; const r = plRec(id); if (r?.kind === 'yt' || r?.kind === 'spotify') plRemember(r.src, r.title); const changing = id !== plState().cur; plSwap(changing); send({ type: 'playerPlay', id, w: from }); }
function plToggle() {
  const p = plState();
  if (!plRec(p.cur)) return plPlay(PL_LIB[0].id);
  if (p.playing) send({ type: 'playerStop', w: Math.round(plPos()) });
  else { if (P.muted) plMute(false); plPlay(p.cur, Math.round(p.pos)); }
}
// auto: the record ended here. Everyone listening sees it end, so the server
// takes only the first "after this one" and ignores the rest.
function plNext(auto) {
  const cur = plState().cur, all = plAll(), i = all.findIndex(r => r.id === cur), next = all[(i + 1) % all.length];
  if (!auto) return plPlay(next.id, 0);
  plSwap(true); send({ type: 'playerPlay', id: next.id, w: 0, name: cur });
}
function plPrev() { const all = plAll(), i = all.findIndex(r => r.id === plState().cur); plPlay(all[(i - 1 + all.length) % all.length].id, 0); }
function plMute(on) { P.muted = on; localStorage.plMute = on ? '1' : '0'; P.playingKey = 'x'; plSync(); toast(on ? 'Plak sende sessiz; takım dinlemeye devam ediyor' : 'Plağı yeniden duyuyorsun'); }
// the record-change effect: the old disc slides off, a new one drops on, the needle crackles
function plSwap(changing) {
  if (!changing || Date.now() - (P.swapAt || 0) < 1500) return;
  P.swapAt = Date.now();
  $$('.tt').forEach(t => { t.classList.remove('swap'); void t.offsetWidth; t.classList.add('swap'); setTimeout(() => t.classList.remove('swap'), 900); });
  setTimeout(plCrackle, 450);
}
async function plUpload(file) {
  if (!/^audio\//.test(file.type) && !/\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i.test(file.name)) return toast('Bir ses dosyası seç (mp3, m4a, ogg, wav…)');
  if (file.size > 25 * 1024 * 1024) return toast('En çok 25 MB');
  const fd = new FormData(); fd.append('file', file);
  toast('Plak yükleniyor…');
  try {
    const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/file?token=${encodeURIComponent(token(S.canvas))}`, { method: 'POST', body: fd });
    const j = await r.json();
    if (!r.ok) return toast(j.error || 'Yüklenemedi');
    send({ type: 'playerAdd', image: j.url, name: file.name.replace(/\.[^.]+$/, '') });
  } catch { toast('Yüklenemedi'); }
}
/* ---------- drawing ---------- */

// The deck: wooden plinth, platter, the record with its label, the tonearm.
function ttHTML(small) {
  const p = plState(), r = plRec(p.cur), spin = p.playing && r ? ' spin' : '', hue = r ? plHue(r.id) : 210, th = plCover(r);
  return `<div class="tt${spin}${small ? ' small' : ''}${r ? '' : ' empty'}" data-v="${esc(p.vinyl || 'black')}" data-d="${esc(p.deck || 'wood')}">
    <div class="ttPlatter"><div class="ttDisc" style="--lh:${hue}"><i class="ttLabel"${th ? ` style="background-image:url('${esc(th)}')"` : ''}><b>${esc((r?.title || '♪').slice(0, 1))}</b></i></div></div>
    <div class="ttArm"><i></i></div>
    <div class="ttLed"></div>
  </div>`;
}
const PL_I = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M6 5v14M18 6l-9 6 9 6z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M18 5v14M6 6l9 6-9 6z"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9l4 6M21 9l-4 6"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12"/></svg>',
};
function plNowLine() {
  const p = plState(), r = plRec(p.cur);
  if (!r) return 'Bir plak seç, herkes birlikte dinlesin';
  return p.playing ? `${P.muted ? 'Sende sessiz · ' : ''}${esc(p.by || 'Biri')} çalıyor` : 'Durdu';
}
function plControls() {
  const p = plState();
  return `<div class="plCtl">
    <button class="icon" data-pl="prev" aria-label="Önceki plak" title="Önceki">${PL_I.prev}</button>
    <button class="roundPlay" data-pl="toggle" aria-label="${p.playing ? 'Durdur' : 'Çal'}">${p.playing ? PL_I.pause : PL_I.play}</button>
    <button class="icon" data-pl="next" aria-label="Sonraki plak" title="Sonraki">${PL_I.next}</button>
    <span class="grow"></span>
    <button class="icon${P.muted ? ' on' : ''}" data-pl="mute" aria-pressed="${P.muted}" title="${P.muted ? 'Sesi aç (sadece sende)' : 'Bende sustur (takım dinlemeye devam eder)'}" aria-label="Bende sustur">${P.muted ? PL_I.mute : PL_I.vol}</button>
  </div>`;
}
function plRowHTML(x, mine) {
  const p = plState(), cur = x.id === p.cur, live = cur && p.playing;
  return `<div class="plRec${cur ? ' cur' : ''}${live ? ' live' : ''}">
    <button class="plPick" data-pl="pick" data-id="${esc(x.id)}" title="${live ? 'Çalıyor' : 'Bu plağı koy'}">${plCover(x) ? `<i class="plMini plCover${x.kind === 'yt' ? ' yt' : ''}" style="background-image:url('${esc(plCover(x))}')"></i>` : `<i class="plMini" style="--lh:${plHue(x.id)}"></i>`}
      <span class="plT"><b>${esc(x.title)}</b><small>${esc(x.artist || (x.kind === 'yt' ? 'YouTube' : x.kind === 'spotify' ? 'Spotify' : 'Yüklenen dosya'))}</small></span>
      ${live ? '<i class="plEq"><b></b><b></b><b></b></i>' : ''}</button>
    ${mine ? `<button class="icon" data-pl="del" data-id="${esc(x.id)}" aria-label="${esc(x.title)} plağını kaldır" title="Kaldır">${I.x}</button>` : ''}</div>`;
}
// dressing up the deck: the record's colour and the turntable's body, shared by everyone
const PL_VINYL = [['black', 'Klasik siyah'], ['red', 'Kiraz'], ['blue', 'Okyanus'], ['mint', 'Nane'], ['gold', 'Altın'], ['clear', 'Şeffaf'], ['marble', 'Mermer'], ['splatter', 'Sıçrama'], ['rainbow', 'Gökkuşağı']];
const PL_DECK = [['wood', 'Meşe'], ['walnut', 'Ceviz'], ['cream', 'Krem'], ['black', 'Gece'], ['mint', 'Nane'], ['pink', 'Pembe']];
function plStyle(what, look) {
  send({ type: 'playerStyle', name: `${what}:${look}` });
  P.popAt = Date.now();
}
function plDressHTML() {
  const p = plState(), v = p.vinyl || 'black', d = p.deck || 'wood';
  return `<div class="plDress">
    <div class="plDressRow"><span>Plak</span><div class="plSw">${PL_VINYL.map(([k, t]) => `<button class="sw v-${k}${k === v ? ' on' : ''}" data-pl="vinyl" data-k="${k}" title="${t}" aria-label="Plak rengi: ${t}"></button>`).join('')}</div></div>
    <div class="plDressRow"><span>Gövde</span><div class="plSw">${PL_DECK.map(([k, t]) => `<button class="sw d-${k}${k === d ? ' on' : ''}" data-pl="deck" data-k="${k}" title="${t}" aria-label="Gövde rengi: ${t}"></button>`).join('')}</div>
      <button class="plGhost plDice" data-pl="dice" title="Rastgele süsle">🎲</button></div>
  </div>`;
}
function plPanelHTML() {
  const p = plState(), r = plRec(p.cur), onCanvas = S.board?.cards.some(c => c.kind === 'player');
  return `<div class="plTop"><div class="ttWrap">${ttHTML()}<button class="plBrush${P.dress ? ' on' : ''}" data-pl="dress" title="Plağı süsle" aria-label="Plağı süsle" aria-expanded="${!!P.dress}"><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.8 1.6-1.6 0-.9-.7-1.3-.7-2.1 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3z"/><circle cx="7.5" cy="11" r="1.2" fill="currentColor"/><circle cx="10.5" cy="7.2" r="1.2" fill="currentColor"/><circle cx="15" cy="7.5" r="1.2" fill="currentColor"/></svg></button></div><div class="plNow"><b>${esc(r?.title || 'Plak çalar')}</b><small>${plNowLine()}</small>${plControls()}</div></div>
    ${P.dress ? plDressHTML() : ''}
    <div class="plHead">Hazır müzikler</div>
    <div class="plCrate">${PL_LIB.map(x => plRowHTML(x)).join('')}</div>
    ${p.records.length ? `<div class="plHead">Bu canvasın plakları</div><div class="plCrate">${p.records.map(x => plRowHTML(x, true)).join('')}</div>` : ''}
    <div class="plHead">YouTube ya da Spotify'dan çal</div>
    <form class="plYtAdd" data-plform="yt"><svg class="plYtIco" viewBox="0 0 24 24"><rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" stroke="none"/></svg><input id="plYtUrl" type="url" placeholder="Şarkı, video ya da liste bağlantısı yapıştır" aria-label="YouTube bağlantısı" autocomplete="off"><button class="primary" type="submit">Çal</button></form>
    ${plRecent().length ? `<div class="plRecent"><small>Son çalınanlar</small>${plRecent().map(x => `<button class="plChip" data-pl="recent" data-src="${esc(x.src)}" data-title="${esc(x.title)}" title="${esc(x.title)}"><i style="background-image:url('${esc(plThumb(x))}')"></i><span>${esc(x.title)}</span></button>`).join('')}</div>` : ''}
    <div class="plRow"><button class="plGhost" data-pl="upload">${I.plus || '+'}<span>Dosya yükle</span></button><span class="grow"></span><button class="plGhost" data-pl="card"${onCanvas ? ' disabled' : ''}>${onCanvas ? 'Canvasta' : 'Canvasa koy'}</button></div>
    <input type="file" id="plFile" accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav,.flac" hidden>
    <div class="plCredit">Müzik: Lukrembo · freetouse.com</div>`;
}
// the record shelf under the deck: one small row per record, its disc peeking
// out of the sleeve; click one to put it on
function plShelfHTML() {
  const p = plState();
  return `<div class="plShelf"><div class="plsList" role="list" aria-label="Plaklar">${plAll().map(x => {
    const cur = x.id === p.cur, live = cur && p.playing, art = plCover(x) ? ` style="background-image:url('${esc(plCover(x))}')"` : '';
    return `<div class="plSleeve${cur ? ' cur' : ''}${live ? ' live' : ''}" role="listitem" style="--lh:${plHue(x.id)}">
      <button class="plsPick" data-pl="${cur ? 'toggle' : 'pick'}" data-id="${esc(x.id)}">
        <i class="plsArt"><i class="plsDisc" data-v="${esc(p.vinyl || 'black')}"><i class="plsLabel"${art}></i></i><i class="plsCover${x.kind === 'yt' ? ' yt' : ''}"${art}>${art ? '' : `<b>${esc(x.title.slice(0, 1))}</b>`}</i></i>
        <span><b data-user>${esc(x.title)}</b><small>${esc(x.artist || (x.kind === 'yt' ? 'YouTube' : x.kind === 'spotify' ? 'Spotify' : 'Yüklenen dosya'))}</small></span>
        ${live ? '<i class="plEq"><b></b><b></b><b></b></i>' : ''}</button>
      ${p.records.includes(x) ? `<button class="icon plsDel" data-pl="del" data-id="${esc(x.id)}" aria-label="Kaldır" title="Kaldır">${I.x}</button>` : ''}</div>`;
  }).join('')}</div><button class="plsAdd" data-pl="more"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg><span>Plak ekle</span></button></div>`;
}
// the list stays where it was scrolled to; the record on the deck is always in sight
function plsShow(el, top) {
  const l = el.querySelector('.plsList'), c = l?.querySelector('.cur'); if (!l) return;
  if (top != null) l.scrollTop = top;
  if (!c || (top != null && P.shelfCur === plState().cur)) return;
  P.shelfCur = plState().cur;
  const y = c.offsetTop - l.offsetTop;
  if (y < l.scrollTop) l.scrollTop = y - 6; else if (y + c.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = y + c.offsetHeight - l.clientHeight + 6;
}
function plCardHTML(c) {
  const p = plState(), r = plRec(p.cur);
  return `${ttHTML(true)}${plShelfHTML()}<div class="plcFoot"><div class="plcTxt"><b>${esc(r?.title || 'Plak çalar')}</b><small>${plNowLine()}</small></div>${plControls()}</div>`;
}
// Boards arrive many times a second while anyone drags: the deck is only
// redrawn when something on it changed, or the record would jump back to its
// first groove (and buttons vanish under the pointer) each time.
function plDraw(el, html) {
  if (el._pl === html && el.querySelector('.tt')) return false;
  const list = el.querySelector('.plsList'), top = list?.offsetParent ? list.scrollTop : null;
  el._pl = html; el.innerHTML = html;
  if (top != null) { el.querySelector('.plShelf')?.classList.add('still'); plsShow(el, top); }
  else if (el.querySelector('.plsList')) requestAnimationFrame(() => plsShow(el));
  const t = el.querySelector('.tt'), disc = t?.querySelector('.ttDisc'), swapping = Date.now() - (P.swapAt || 0);
  if (disc && swapping > 900) disc.style.animationDelay = `-${(performance.now() / 1000 % 1.8).toFixed(3)}s`; // go on turning from where it was
  if (t && swapping < 900) { t.classList.add('swap'); setTimeout(() => t.classList.remove('swap'), 900 - swapping); }
  if (t && Date.now() - (P.popAt || 0) < 600) { t.classList.add('pop'); setTimeout(() => t.classList.remove('pop'), 600); }
  return true;
}
function plPaint() {
  const box = $('#mPlayer');
  if (box && !$('#timerPop').hidden) {
    const f = document.activeElement?.id === 'plYtUrl', val = $('#plYtUrl')?.value || '';
    if (plDraw(box, plPanelHTML())) {
      if (val) $('#plYtUrl').value = val;
      if (f) $('#plYtUrl').focus();
    }
  }
  for (const c of S.board?.cards || []) if (c.kind === 'player') { const el = cardEls.get(c.id); if (el && plDraw(el, plCardHTML(c))) el.insertAdjacentHTML('beforeend', socialHTML(c)); }
  $('#timerChip')?.classList.toggle('vinyl', !!(plState().playing && !P.muted));
}

/* ---------- wiring ---------- */

// the music panel shows the turntable whenever it opens
const _renderLoops = renderLoops;
renderLoops = function () { _renderLoops(); plPaint(); };

document.addEventListener('click', e => {
  const b = e.target.closest('[data-pl]'); if (!b) return;
  e.stopPropagation();
  const a = b.dataset.pl;
  if (a === 'toggle') plToggle();
  else if (a === 'next') plNext();
  else if (a === 'prev') plPrev();
  else if (a === 'mute') plMute(!P.muted);
  else if (a === 'pick') plPlay(b.dataset.id, 0);
  else if (a === 'del') send({ type: 'playerDel', id: b.dataset.id });
  else if (a === 'upload') $('#plFile').click();
  else if (a === 'more') { if ($('#timerPop').hidden) $('#timerChip').click(); setTimeout(() => $('#plYtUrl')?.focus(), 60); }
  else if (a === 'recent') plAddUrl(b.dataset.src, b.dataset.title);
  else if (a === 'dress') { P.dress = !P.dress; plPaint(); }
  else if (a === 'vinyl' || a === 'deck') plStyle(a, b.dataset.k);
  else if (a === 'dice') {
    const pick = l => l[Math.floor(Math.random() * l.length)][0], p = plState();
    let v, d; do { v = pick(PL_VINYL); d = pick(PL_DECK); } while (v === (p.vinyl || 'black') && d === (p.deck || 'wood'));
    send({ type: 'playerStyle', name: `deck:${d}` }); plStyle('vinyl', v);
  }
  else if (a === 'card') { if (!S.board.cards.some(c => c.kind === 'player')) { const v = roomFor(300, 290); send({ type: 'playerCard', x: Math.round(v.x - 150), y: Math.round(v.y - 145) }); } toast('Plak çalar canvasta'); }
});
document.addEventListener('pointerdown', e => { if (e.target.closest('.playerCard :is([data-pl], .plShelf)')) e.stopPropagation(); }, true);
// over a shelf that is longer than its window the wheel moves the records, not the canvas
stage.addEventListener('wheel', e => { const l = e.target.closest('.plShelf')?.querySelector('.plsList'); if (l && !e.ctrlKey && !e.metaKey && l.scrollHeight > l.clientHeight) e.stopPropagation(); }, true);
document.addEventListener('submit', async e => {
  if (e.target.dataset?.plform !== 'yt') return;
  e.preventDefault();
  const inp = $('#plYtUrl');
  if (await plAddUrl(inp.value)) { inp.value = ''; inp.blur(); }
});
document.addEventListener('change', e => { if (e.target.id === 'plFile' && e.target.files[0]) { plUpload(e.target.files[0]); e.target.value = ''; } });

// the deck on the canvas draws itself; every board update re-syncs the sound
const _paintCardPl = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind !== 'player') return _paintCardPl(el, c, lockedBy, handles, routeIdx);
  el._pl = null; plDraw(el, plCardHTML(c));
};
const _afterBoardPl = afterBoard;
afterBoard = function (prev, first) {
  const was = prev?.player?.cur, now = S.board?.player;
  _afterBoardPl(prev, first);
  if (!first && now && was && now.cur !== was) plSwap(true); // someone else changed the record
  if (!first && now && prev?.player && (now.vinyl !== prev.player.vinyl || now.deck !== prev.player.deck)) P.popAt = Date.now(); // or dressed it up
  plSync(); plPaint();
};
