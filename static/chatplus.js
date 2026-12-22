/* What chat needs beyond text and files (see chat.js): voice messages, the
   camera on a phone, and the list of people beside a full-screen chat. */
'use strict';

/* ---------- voice messages ---------- */
const REC = { max: 300 }; // seconds; el, rec, stream, chunks, t0, timer, drop
const recTypes = [['audio/webm;codecs=opus', 'weba'], ['audio/mp4', 'm4a'], ['audio/ogg;codecs=opus', 'ogg']];
const clock = s => Math.floor(s / 60) + ':' + pad2(Math.floor(s % 60));
async function recStart(el) {
  if (REC.rec || REC.busy) return;
  if (!can('files') || !can('chat')) { deniedToast('file'); return; }
  const kind = recTypes.find(([t]) => window.MediaRecorder?.isTypeSupported(t)); if (!kind) { toast('Bu tarayıcı ses kaydedemiyor'); return; }
  REC.busy = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
    const want = { echoCancellation: VSET.echo, noiseSuppression: VSET.noise, autoGainControl: true };
    REC.stream = await navigator.mediaDevices.getUserMedia({ audio: VSET.input ? { ...want, deviceId: { ideal: VSET.input } } : want });
  } catch (err) { toast(micError(err)); return; } finally { REC.busy = false; }
  if (!el.isConnected) { recFree(); return; }
  const rec = new MediaRecorder(REC.stream, { mimeType: kind[0], audioBitsPerSecond: 32000 }), chunks = [];
  Object.assign(REC, { el, rec, t0: Date.now(), drop: false });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const secs = Math.max(1, Math.round((Date.now() - REC.t0) / 1000)), drop = REC.drop || !chunks.length; recFree();
    if (!drop) recSend(el, new File(chunks, `${tr('Ses kaydı')} ${hhmm(Date.now()).replace(':', '.')}.${kind[1]}`, { type: kind[0].split(';')[0] }), secs);
  };
  REC.stream.getAudioTracks()[0].onended = () => recStop(false); // unplugged, or stopped from the browser
  rec.start(1000);
  const bar = document.createElement('div'); bar.className = 'chRec';
  bar.innerHTML = `<button data-ch="recDrop" title="Kaydı sil" aria-label="Kaydı sil">${I.x}</button><i></i><span role="timer">0:00</span><em>Ses kaydediliyor</em><button class="go" data-ch="recSend" title="Gönder" aria-label="Gönder">${CH_I.send}</button>`;
  $('.chInput', el).append(bar); el.classList.add('recing'); $('.go', bar).focus();
  REC.timer = setInterval(() => { const s = (Date.now() - REC.t0) / 1000; $('span', bar).textContent = clock(s); if (!el.isConnected) recStop(true); else if (s >= REC.max) recStop(false); }, 250);
}
function recStop(drop) { if (REC.rec && REC.rec.state !== 'inactive') { REC.drop = drop; REC.rec.stop(); } }
function recFree() {
  clearInterval(REC.timer); REC.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
  if (REC.el) { $('.chRec', REC.el)?.remove(); REC.el.classList.remove('recing'); }
  REC.rec = REC.stream = REC.el = null;
}
async function recSend(el, f, secs) {
  const col = el.dataset.ch;
  try {
    const up = { ...await upFile(f), kind: 'audio', secs };
    if (S.live) { send({ type: 'chatSend', col, name: '', files: [up] }); el.dataset.end = '1'; } else { (el._att ||= []).push({ name: f.name, up }); paintAtt(el); toast('Bağlantı yok, mesaj gönderilmedi'); }
  } catch (err) { toast(err.message); }
}
addEventListener('keydown', e => { if (e.key === 'Escape' && REC.rec) { e.preventDefault(); e.stopImmediatePropagation(); recStop(true); } }, true);

// a voice message in the list: play, how far, how long
const REC_PLAY = '<path d="M8 5.5v13l10.500-6.500z" fill="currentColor"/>', REC_PAUSE = '<path d="M8.500 6v12M15.500 6v12" stroke-width="3"/>';
const voiceHTML = f => `<span class="chVoice" data-src="${esc(f.url)}" data-secs="${f.secs}"><button data-vplay title="Dinle" aria-label="Dinle"><svg viewBox="0 0 24 24">${REC_PLAY}</svg></button><i data-vseek><b></b></i><small>${clock(f.secs)}</small></span>`;
const VM = { au: new Audio(), src: '' };
function voicePaint() {
  const { au, src } = VM;
  for (const v of $$('.chVoice')) {
    const on = v.dataset.src === src, s = +v.dataset.secs, b = $('button', v), playing = on && !au.paused;
    $('b', v).style.width = on ? Math.min(100, au.currentTime / s * 100) + '%' : '0'; $('small', v).textContent = clock(on && au.currentTime ? au.currentTime : s);
    if (b.dataset.on !== String(playing)) { b.dataset.on = playing; b.innerHTML = `<svg viewBox="0 0 24 24">${playing ? REC_PAUSE : REC_PLAY}</svg>`; b.title = tr(playing ? 'Duraklat' : 'Dinle'); b.setAttribute('aria-label', b.title); }
  }
}
for (const ev of ['play', 'pause', 'timeupdate']) VM.au.addEventListener(ev, voicePaint);
VM.au.addEventListener('ended', () => { VM.src = ''; voicePaint(); });
VM.au.addEventListener('error', () => { if (VM.src) { VM.src = ''; voicePaint(); toast('Ses çalınamadı'); } });
document.addEventListener('click', e => {
  const v = e.target.closest?.('.chVoice'); if (!v) return;
  const seek = e.target.closest('[data-vseek]'), { au } = VM; if (!seek && !e.target.closest('[data-vplay]')) return;
  if (VM.src !== v.dataset.src) { VM.src = v.dataset.src; au.src = VM.src; }
  else if (!seek) { au.paused ? au.play().catch(() => {}) : au.pause(); return; }
  if (seek) { const r = seek.getBoundingClientRect(); au.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * v.dataset.secs; }
  au.play().catch(() => {});
});

/* ---------- a photo or a video, straight from the camera on a phone ---------- */
const camIn = document.createElement('input'); camIn.type = 'file'; camIn.accept = 'image/*,video/*'; camIn.multiple = true; camIn.hidden = true; document.body.append(camIn);
camIn.onchange = () => { if (chPick?.isConnected) attach(chPick, camIn.files); camIn.value = ''; };

document.addEventListener('click', e => {
  const b = e.target.closest?.('[data-ch]:not(.chatBox)'), box = e.target.closest?.('.chatBox'), a = b?.dataset.ch; if (!a) return;
  if (a === 'cam' && box) { chPick = box; camIn.click(); }
  if (a === 'rec' && box) recStart(box);
  if (a === 'recDrop') recStop(true);
  if (a === 'recSend') recStop(false);
  if (a === 'people') { document.body.classList.toggle('chNoPpl'); localStorage.chPpl = document.body.classList.contains('chNoPpl') ? '0' : '1'; paintPeople(); }
});

/* ---------- who is here, beside a full-screen chat ---------- */
const pplBox = document.createElement('aside'); pplBox.className = 'chPpl'; pplBox.setAttribute('aria-label', 'Kişiler'); chatPanel.append(pplBox);
document.body.classList.toggle('chNoPpl', localStorage.chPpl ? localStorage.chPpl === '0' : innerWidth < 900);
function paintPeople() {
  // an account that shows up can be named from now on, also after it leaves
  for (const p of Object.values(S.board?.people || {})) if (p.verified && !CH.people.some(x => x.name === p.name)) CH.people.push({ name: p.name, avatar: p.avatar });
  $$('[data-ch="people"]').forEach(b => b.setAttribute('aria-pressed', !document.body.classList.contains('chNoPpl')));
  if (!document.body.classList.contains('chatFull') || document.body.classList.contains('chNoPpl')) return;
  const here = persons().map(([id, p]) => ({ ...p, me: id === S.me })), names = new Set(here.map(p => p.name));
  const by = (a, b) => (b.me || 0) - (a.me || 0) || a.name.localeCompare(b.name, LOCALE), on = here.sort(by), off = CH.people.filter(p => !names.has(p.name) && !p.skip?.includes(CH.view)).sort(by);
  const row = (p, live) => `<button class="${live ? 'on' : ''}" ${p.me ? 'disabled' : `data-pname="${esc(p.name)}"`} title="${esc(p.me ? '' : '@' + p.name)}"><span class="peer" style="background:${live ? PEER_COLORS[(p.color || 0) % 8] : nameColor(p.name)}">${peerFace(p)}</span><span class="nm"><b data-user>${esc(p.name)}</b>${p.me ? ` <em>${esc(tr('(sen)'))}</em>` : ''}${p.voice ? '<small>🎙 <span>Sesli sohbette</span></small>' : p.focus ? `<small data-user>🎧 ${esc(p.focus)}</small>` : ''}</span></button>`;
  const html = `<h4><span>Çevrimiçi</span> · ${on.length}</h4>${on.map(p => row(p, true)).join('')}${off.length ? `<h4><span>Çevrimdışı</span> · ${off.length}</h4>${off.map(p => row(p, false)).join('')}` : ''}`;
  if (pplBox._html !== html) { pplBox._html = html; pplBox.innerHTML = html; }
}
pplBox.addEventListener('click', e => { // name them in the message
  const n = e.target.closest('[data-pname]')?.dataset.pname, ta = n && $('.chMain textarea', chatPanel); if (!ta) return;
  const at = ta.selectionStart, gap = at && !/\s$/.test(ta.value.slice(0, at)) ? ' ' : ''; ta.setRangeText(`${gap}@${n} `, at, ta.selectionEnd, 'end'); ta.focus(); ta.dispatchEvent(new Event('input', { bubbles: true }));
  if (innerWidth < 900) { document.body.classList.add('chNoPpl'); paintPeople(); }
});
const _onMessagePpl = onMessage;
onMessage = function (m) { _onMessagePpl(m); if (S.board && (m.board || m.chat || m.chatFresh || m.people || m.chatList)) paintPeople(); };
new MutationObserver(paintPeople).observe(document.body, { attributes: true, attributeFilter: ['class'] });
