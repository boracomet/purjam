// The turntable. One per canvas: whoever puts a record on, everyone on the
// canvas hears it from the same second; each person can mute it on their own
// side. Records are YouTube links or audio files uploaded to the canvas.
// It lives in the music panel ("Plak" tab) and, if wanted, on the canvas.

const P = { el: null, ytFrame: null, playingKey: '', skew: 0, lastAt: 0, muted: localStorage.plMute === '1', shown: '' };
const plState = () => S.board?.player || { records: [], cur: '', playing: false, pos: 0, at: 0 };
const plRec = id => plState().records.find(r => r.id === id);
const plHue = id => [...String(id)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
// seconds into the record right now, by the server's clock
const plPos = () => { const p = plState(); return p.playing ? p.pos + Math.max(0, (Date.now() + P.skew - p.at) / 1000) : p.pos; };

function ytParts(src) {
  try {
    const u = new URL(src);
    let v = u.searchParams.get('v') || (u.hostname === 'youtu.be' ? u.pathname.slice(1) : '');
    const m = u.pathname.match(/\/(embed|shorts|live)\/([\w-]{6,})/); if (m) v = m[2];
    return { v: /^[\w-]{6,64}$/.test(v) ? v : '', list: /^[\w-]{6,64}$/.test(u.searchParams.get('list') || '') ? u.searchParams.get('list') : '' };
  } catch { return { v: '', list: '' }; }
}
const ytThumb = r => { const { v } = ytParts(r.src); return v ? `https://i.ytimg.com/vi/${v}/mqdefault.jpg` : ''; };

/* ---------- sound: one audio element or one hidden YouTube player ---------- */

function plAudio() {
  if (!P.audio) { P.audio = new Audio(); P.audio.preload = 'auto'; P.audio.addEventListener('ended', () => plNext(true)); }
  return P.audio;
}
function plSilence() {
  if (P.audio) P.audio.pause();
  if (P.ytFrame) { P.ytFrame.remove(); P.ytFrame = null; }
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
  } else {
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

function plPlay(id, from = 0) { if (!id) return; const changing = id !== plState().cur; plSwap(changing); send({ type: 'playerPlay', id, w: from }); }
function plToggle() {
  const p = plState();
  if (!p.cur && p.records[0]) return plPlay(p.records[0].id);
  if (p.playing) send({ type: 'playerStop', w: Math.round(plPos()) });
  else { if (P.muted) plMute(false); plPlay(p.cur, Math.round(p.pos)); }
}
function plNext(auto) {
  const p = plState(), i = p.records.findIndex(r => r.id === p.cur);
  if (!p.records.length) return;
  if (auto && p.records.length === 1) return plPlay(p.cur, 0);
  plPlay(p.records[(i + 1) % p.records.length].id, 0);
}
function plPrev() { const p = plState(), i = p.records.findIndex(r => r.id === p.cur); if (p.records.length) plPlay(p.records[(i - 1 + p.records.length) % p.records.length].id, 0); }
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
function plAddLink(url, name) {
  url = url.trim();
  if (!ytEmbed(url)) return toast('Geçerli bir YouTube video ya da playlist bağlantısı yapıştır');
  send({ type: 'playerAdd', image: url, name: name || 'YouTube plağı' });
  return true;
}

/* ---------- drawing ---------- */

// The deck: wooden plinth, platter, the record with its label, the tonearm.
function ttHTML(small) {
  const p = plState(), r = plRec(p.cur), spin = p.playing && r ? ' spin' : '', hue = r ? plHue(r.id) : 210, th = r?.kind === 'yt' ? ytThumb(r) : '';
  const swap = Date.now() - (P.swapAt || 0) < 900 ? ' swap' : '';
  return `<div class="tt${spin}${swap}${small ? ' small' : ''}${r ? '' : ' empty'}">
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
  if (!r) return 'Plak yok: aşağıdan bir tane ekle';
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
function plPanelHTML() {
  const p = plState(), r = plRec(p.cur), onCanvas = S.board?.cards.some(c => c.kind === 'player');
  return `<div class="plTop">${ttHTML()}<div class="plNow"><b>${esc(r?.title || 'Plak çalar')}</b><small>${plNowLine()}</small>${plControls()}</div></div>
    <div class="plCrate">${p.records.map(x => `<div class="plRec${x.id === p.cur ? ' cur' : ''}">
      <button class="plPick" data-pl="pick" data-id="${esc(x.id)}" title="Bu plağı koy"><i class="plMini" style="--lh:${plHue(x.id)}"></i><span>${esc(x.title)}</span><small>${x.kind === 'yt' ? 'YouTube' : 'Dosya'}</small></button>
      <button class="icon" data-pl="del" data-id="${esc(x.id)}" aria-label="${esc(x.title)} plağını kaldır" title="Kaldır">${I.x}</button></div>`).join('') || '<div class="mHint">Henüz plak yok. Bir YouTube bağlantısı yapıştır ya da kendi ses dosyanı yükle; canvastaki herkes aynı anda dinler.</div>'}</div>
    <div class="plAdd"><input id="plUrl" type="url" placeholder="YouTube bağlantısı" aria-label="YouTube bağlantısı"><button data-pl="add" class="primary">Ekle</button></div>
    <div class="plRow"><button data-pl="upload">Ses dosyası yükle</button><span class="grow"></span><button data-pl="card"${onCanvas ? ' disabled title="Canvasta zaten var"' : ''}>${onCanvas ? 'Canvasta' : 'Canvasa koy'}</button></div>
    <input type="file" id="plFile" accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav,.flac" hidden>
    <div class="mHint plNote">Yalnızca dinleme hakkın olan müziği ekle. YouTube plakları YouTube'un kendi oynatıcısıyla çalar.</div>`;
}
function plCardHTML(c) {
  const p = plState(), r = plRec(p.cur);
  return `${ttHTML(true)}<div class="plcFoot"><div class="plcTxt"><b>${esc(r?.title || 'Plak çalar')}</b><small>${plNowLine()}</small></div>${plControls()}</div>`;
}
function plPaint() {
  const box = $('#mPlayer');
  if (box && !box.hidden) {
    const typing = document.activeElement?.id === 'plUrl' ? $('#plUrl').value : null;
    box.innerHTML = plPanelHTML();
    if (typing != null) { $('#plUrl').value = typing; $('#plUrl').focus(); }
  }
  for (const c of S.board?.cards || []) if (c.kind === 'player') { const el = cardEls.get(c.id); if (el) el.innerHTML = plCardHTML(c); }
  $('#timerChip')?.classList.toggle('vinyl', !!(plState().playing && !P.muted));
}

/* ---------- wiring ---------- */

// the "Plak" tab in the music panel
(function () {
  const tabs = $('#timerPop .tabs.small');
  if (!tabs || $('#mPlayer')) return;
  tabs.insertAdjacentHTML('afterbegin', '<button data-mtab="player">Plak</button>');
  $('#mLoops').insertAdjacentHTML('beforebegin', '<div id="mPlayer" class="mPlayer" hidden></div>');
  if (!localStorage.mtab) M.tab = 'player';
})();
const _renderLoops = renderLoops;
renderLoops = function () {
  _renderLoops();
  $$('[data-mtab]').forEach(b => b.classList.toggle('on', b.dataset.mtab === M.tab));
  $('#mPlayer').hidden = M.tab !== 'player';
  if (M.tab === 'player') { $('#mLoops').hidden = true; $('#mYt').hidden = true; plPaint(); }
};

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
  else if (a === 'add') { if (plAddLink($('#plUrl').value)) $('#plUrl').value = ''; }
  else if (a === 'upload') $('#plFile').click();
  else if (a === 'card') { const v = viewCenter(); send({ type: 'playerCard', x: Math.round(v.x - 150), y: Math.round(v.y - 120) }); toast('Plak çalar canvasta'); }
});
document.addEventListener('pointerdown', e => { if (e.target.closest('.playerCard [data-pl]')) e.stopPropagation(); }, true);
document.addEventListener('keydown', e => { if (e.target.id === 'plUrl' && e.key === 'Enter') { e.preventDefault(); $('[data-pl="add"]')?.click(); } });
document.addEventListener('change', e => { if (e.target.id === 'plFile' && e.target.files[0]) { plUpload(e.target.files[0]); e.target.value = ''; } });

// the deck on the canvas draws itself; every board update re-syncs the sound
const _paintCardPl = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind !== 'player') return _paintCardPl(el, c, lockedBy, handles, routeIdx);
  el.innerHTML = plCardHTML(c);
};
const _afterBoardPl = afterBoard;
afterBoard = function (prev, first) {
  const was = prev?.player?.cur, now = S.board?.player;
  _afterBoardPl(prev, first);
  if (!first && now && was && now.cur !== was) plSwap(true); // someone else changed the record
  plSync(); plPaint();
};
