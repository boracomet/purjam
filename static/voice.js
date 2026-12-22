/* Voice chat for up to six people, audio only.
   The sound goes straight between browsers (WebRTC mesh); the Go server only
   relays the short setup messages over the board socket. Joining drops a voice
   bubble on the canvas with everyone in it; it pops when the last one leaves.
   Whoever is talking gets a green ring, as in Discord. Open mic (with a voice
   gate) or push-to-talk, and a settings panel for devices and levels.
   Besides the call on the canvas (room '') there are voice channels, rooms
   that live in the list of channels (chat.js) and have no bubble. */
'use strict';

const MAX_VOICE = 6;
const VSET = Object.assign({ mode: 'open', key: 'Backquote', keyName: '`', input: '', output: '', gain: 100, gate: 22, echo: true, noise: true },
  JSON.parse(localStorage.voice || '{}'));
const saveVSet = () => { localStorage.voice = JSON.stringify(VSET); };
const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

const V = {
  on: false, joining: false, canvas: null, me: null, room: '', sure: false, // sure: the server has us in the call
  ctx: null, raw: null, src: null, gain: null, gate: null, analyser: null, dest: null, track: null,
  pcs: new Map(), muted: false, pttDown: false, level: 0, gateOpen: false, lastLoud: 0,
  loop: 0, panel: false, capture: false, sig: '',
};

/* ---------- microphone ---------- */

function micError(err) {
  if (!navigator.mediaDevices) return 'Mikrofon yalnızca güvenli adreste çalışır (https ya da localhost).';
  if (err?.name === 'NotAllowedError') return 'Mikrofon izni verilmedi. Adres çubuğundaki simgeden izin verebilirsin.';
  if (err?.name === 'NotFoundError' || err?.name === 'OverconstrainedError') return 'Mikrofon bulunamadı. Ses ayarlarından başka bir cihaz seç.';
  if (err?.name === 'NotReadableError') return 'Mikrofon başka bir uygulamada kullanılıyor olabilir.';
  return 'Mikrofon açılamadı.';
}
async function openMic() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
  V.ctx ||= new AudioContext();
  if (V.ctx.state === 'suspended') await V.ctx.resume();
  const want = { echoCancellation: VSET.echo, noiseSuppression: VSET.noise, autoGainControl: true };
  let raw;
  try { raw = await navigator.mediaDevices.getUserMedia({ audio: VSET.input ? { ...want, deviceId: { exact: VSET.input } } : want }); }
  catch (err) {
    if (!VSET.input || err.name === 'NotAllowedError') throw err;
    raw = await navigator.mediaDevices.getUserMedia({ audio: want }); // the chosen device is gone: use the default
  }
  V.raw?.getTracks().forEach(t => t.stop());
  V.src?.disconnect();
  V.raw = raw;
  V.src = V.ctx.createMediaStreamSource(raw);
  if (!V.gain) {
    // mic → gain → (analyser) and → gate → the stream every peer receives.
    // Swapping the device only swaps the source; the sent track stays the same.
    V.gain = V.ctx.createGain(); V.gate = V.ctx.createGain(); V.gate.gain.value = 0;
    V.analyser = V.ctx.createAnalyser(); V.analyser.fftSize = 1024;
    V.dest = V.ctx.createMediaStreamDestination();
    V.gain.connect(V.analyser); V.gain.connect(V.gate); V.gate.connect(V.dest);
    V.track = V.dest.stream.getAudioTracks()[0];
  }
  V.src.connect(V.gain);
  V.gain.gain.value = VSET.gain / 100;
  startLoop();
}
function closeMic() {
  V.raw?.getTracks().forEach(t => t.stop()); V.raw = null;
  V.src?.disconnect(); V.src = null;
  V.level = 0;
}
function levelOf(an) {
  const buf = new Float32Array(an.fftSize);
  an.getFloatTimeDomainData(buf);
  let sum = 0; for (const x of buf) sum += x * x;
  const db = 20 * Math.log10(Math.sqrt(sum / buf.length) + 1e-8);
  return Math.max(0, Math.min(100, (db + 70) / 70 * 100));
}
const transmitting = () => V.on && !V.muted && (VSET.mode === 'ptt' ? V.pttDown : V.gateOpen);
function applyGate() {
  if (V.gate) V.gate.gain.setTargetAtTime(transmitting() ? 1 : 0, V.ctx.currentTime, 0.012);
  $('#voiceDock')?.classList.toggle('live', transmitting());
}

// Every 60 ms: my level, the voice gate, and who is talking.
function startLoop() {
  if (V.loop) return;
  V.loop = setInterval(() => {
    const now = performance.now();
    if (V.raw && V.analyser) {
      V.level = levelOf(V.analyser);
      if (V.level > VSET.gate) V.lastLoud = now;
      const open = now - V.lastLoud < 380;
      if (open !== V.gateOpen) { V.gateOpen = open; applyGate(); }
    }
    const speak = new Set();
    if (transmitting() && V.level > VSET.gate) speak.add(S.me);
    for (const [id, e] of V.pcs) {
      if (e.analyser && levelOf(e.analyser) > 30) e.lastLoud = now;
      if (now - (e.lastLoud || 0) < 300 && !S.board?.people[id]?.muted) speak.add(id);
    }
    const key = [...speak].sort().join();
    if (key !== V.sig) { V.sig = key; V_SPEAK.clear(); speak.forEach(id => V_SPEAK.add(id)); paintSpeaking(); }
    if (V.panel) paintMeter();
    if (!V.on && !V.panel) { clearInterval(V.loop); V.loop = 0; }
  }, 60);
}
function paintSpeaking() {
  $$('[data-pid]').forEach(el => el.classList.toggle('speaking', V_SPEAK.has(el.dataset.pid)));
}
function tone(up) {
  if (!V.ctx) return;
  const o = V.ctx.createOscillator(), g = V.ctx.createGain(), t = V.ctx.currentTime;
  o.type = 'sine';
  o.frequency.setValueAtTime(up ? 520 : 700, t); o.frequency.exponentialRampToValueAtTime(up ? 780 : 440, t + 0.14);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.08, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  o.connect(g).connect(V.ctx.destination); o.start(t); o.stop(t + 0.25);
}

/* ---------- peer connections (perfect negotiation) ---------- */

const sig = (to, signal) => send({ type: 'rtc', to, signal });
function pcFor(id) {
  let e = V.pcs.get(id); if (e) return e;
  const pc = new RTCPeerConnection(ICE);
  e = { pc, polite: S.me > id, makingOffer: false, ignoreOffer: false, audio: new Audio(), analyser: null, lastLoud: 0 };
  e.audio.autoplay = true;
  if (VSET.output && e.audio.setSinkId) e.audio.setSinkId(VSET.output).catch(() => {});
  V.pcs.set(id, e);
  pc.addTrack(V.track, V.dest.stream);
  pc.onnegotiationneeded = async () => {
    try { e.makingOffer = true; await pc.setLocalDescription(); sig(id, { description: pc.localDescription }); }
    catch (err) { console.warn('rtc offer', err); }
    finally { e.makingOffer = false; }
  };
  pc.onicecandidate = ({ candidate }) => { if (candidate) sig(id, { candidate }); };
  pc.ontrack = ev => {
    const st = ev.streams[0] || new MediaStream([ev.track]);
    e.audio.srcObject = st; e.audio.play().catch(() => {});
    try { const s = V.ctx.createMediaStreamSource(st); e.analyser = V.ctx.createAnalyser(); e.analyser.fftSize = 512; s.connect(e.analyser); } catch { /* no level, still audible */ }
  };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') pc.restartIce?.(); renderCall(true); };
  return e;
}
async function onSignal(from, { description, candidate } = {}) {
  if (!V.on) return;
  const e = pcFor(from), pc = e.pc;
  try {
    if (description) {
      const collision = description.type === 'offer' && (e.makingOffer || pc.signalingState !== 'stable');
      e.ignoreOffer = !e.polite && collision;
      if (e.ignoreOffer) return;
      await pc.setRemoteDescription(description);
      if (description.type === 'offer') { await pc.setLocalDescription(); sig(from, { description: pc.localDescription }); }
    } else if (candidate) {
      try { await pc.addIceCandidate(candidate); } catch (err) { if (!e.ignoreOffer) console.warn('rtc ice', err); }
    }
  } catch (err) { console.warn('rtc', err); }
}
function closePc(id) {
  const e = V.pcs.get(id); if (!e) return;
  e.pc.close(); e.audio.srcObject = null; V.pcs.delete(id);
}

/* ---------- joining and leaving ---------- */

const voicers = room => Object.entries(S.board?.people || {}).filter(([, p]) => p.voice && (p.room || '') === room);
const roomName = room => room ? roomById(room)?.name || '' : tr('Canvas');
// The bubble opens beside what is there; a call that is already on, or a room of a channel, needs no place.
function sendJoin() { const at = V.room || S.board.call ? viewCenter() : roomFor(270, 160); send({ type: 'voiceJoin', col: V.room, x: Math.round(at.x - 135), y: Math.round(at.y - 80) }); }
async function joinVoice(room = '') {
  if (V.joining || !S.board || S.locked || V.on && V.room === room) return;
  if (!can('voice')) { deniedToast('voiceJoin'); return; }
  if (voicers(room).length >= MAX_VOICE) return toast(`Sesli sohbet dolu (en çok ${MAX_VOICE} kişi)`);
  if (V.on) { // from one room to the other, the microphone stays open
    [...V.pcs.keys()].forEach(closePc); V.room = room; sendJoin(); if (V.muted) send({ type: 'voiceMute', index: 1 });
    tone(true); renderCall(true); return;
  }
  V.joining = true;
  try { await openMic(); }
  catch (err) { V.joining = false; toast(micError(err)); return; }
  V.joining = false; V.on = true; V.canvas = S.canvas; V.me = S.me; V.muted = false; V.pttDown = false; V.room = room; V.sure = false;
  sendJoin();
  applyGate(); tone(true);
  toast(VSET.mode === 'ptt' ? `Sesli sohbettesin · konuşmak için ${VSET.keyName} tuşunu basılı tut` : 'Sesli sohbettesin · mikrofon açık (⌘⇧M: sessize al)');
  renderCall(true);
}
function leaveVoice(tell = true) {
  if (!V.on) return;
  if (tell) send({ type: 'voiceLeave' });
  V.on = false;
  [...V.pcs.keys()].forEach(closePc);
  if (!V.panel) closeMic();
  applyGate(); tone(false);
  V_SPEAK.clear(); V.sig = ''; paintSpeaking();
  renderCall(true);
}
function setMuted(m) {
  if (!V.on) return;
  V.muted = m; send({ type: 'voiceMute', index: m ? 1 : 0 }); applyGate(); renderCall(true);
}
function voiceSync() {
  if (V.on && (!S.board || S.canvas !== V.canvas)) leaveVoice(false); // moved to another canvas
  if (V.on && S.me !== V.me) { // the socket reconnected with a new id: join again
    [...V.pcs.keys()].forEach(closePc); V.me = S.me; V.sure = false;
    sendJoin();
    if (V.muted) send({ type: 'voiceMute', index: 1 });
  }
  if (V.on && S.board) { // the channel was deleted or hidden, or the role may not talk any more
    if (S.board.people[S.me]?.voice) V.sure = true; else if (V.sure) { leaveVoice(false); toast('Bu sesli sohbetten çıkarıldın'); }
  }
  if (V.on && S.board) {
    const want = new Set(voicers(V.room).map(([id]) => id).filter(id => id !== S.me));
    want.forEach(pcFor);
    [...V.pcs.keys()].forEach(id => { if (!want.has(id)) closePc(id); });
  }
  renderCall();
}

/* ---------- the bubble on the canvas ---------- */

const I_MIC = '<svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
const I_MICOFF = '<svg viewBox="0 0 24 24"><path d="M15 10V6a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 4.6 2.5M5.5 11a6.5 6.5 0 0 0 10.3 5.3M18.5 11c0 .8-.1 1.5-.4 2.2M12 17.5V21M4 4l16 16"/></svg>';
const I_GEAR = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2.5 12h3M18.5 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/></svg>';
const I_HANG = '<svg viewBox="0 0 24 24"><path d="M3.5 14.5c4.7-4.2 12.3-4.2 17 0l-2 2.6-3.4-1.4v-2.4a12 12 0 0 0-6.2 0v2.4l-3.4 1.4z"/></svg>';
const I_HEAD = '<svg viewBox="0 0 24 24"><path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.5"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.5"/></svg>';

const since = t => { const s = Math.max(0, Math.floor((Date.now() - t) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
function renderCall(force) {
  const call = S.board?.call, world = $('#world'), here = V.on && !V.room;
  if (typeof paintSide === 'function') paintSide();
  let el = $('#callBubble');
  if (!call) {
    if (el && !el.classList.contains('popping')) popBubble(el);
    paintDock(); paintVoiceBtn();
    return;
  }
  if (!el || el.classList.contains('popping')) {
    el?.remove();
    el = document.createElement('div'); el.id = 'callBubble'; el.className = 'callBubble';
    world.append(el);
  }
  if (!el.dataset.dragging) { el.style.left = call.x + 'px'; el.style.top = call.y + 'px'; }
  const ppl = voicers('');
  const key = JSON.stringify([ppl.map(([id, p]) => [id, p.name, p.color, p.muted]), here, V.muted, VSET.mode, S.me, [...V.pcs.values()].map(e => e.pc.connectionState)]);
  if (force || el.dataset.key !== key) {
    el.dataset.key = key;
    const state = id => { const e = V.pcs.get(id); return !V.on || id === S.me || !e ? '' : e.pc.connectionState === 'connected' ? '' : e.pc.connectionState === 'failed' ? ' · bağlanamadı' : ' · bağlanıyor…'; };
    el.innerHTML = `<svg class="cbTail" viewBox="0 0 26 18" aria-hidden="true"><path class="fill" d="M3 -1.5V0C4.6 6.5 4 11.6 1.2 16.2 8.4 15.6 15.4 10.4 22 0V-1.5Z"/><path class="line" d="M3 0C4.6 6.5 4 11.6 1.2 16.2 8.4 15.6 15.4 10.4 22 0"/></svg><div class="cbHead" title="Sürükleyerek taşı">${I_HEAD}<b>Sesli sohbet</b><span class="cbTime">${since(call.since)}</span><span class="cbCount">${ppl.length}/${MAX_VOICE}</span></div>
      <div class="cbPeople">${ppl.map(([id, p]) => `<div class="cbPerson" title="${esc(p.name)}${state(id)}">
        <span class="peer cbFace${V_SPEAK.has(id) ? ' speaking' : ''}${state(id) ? ' waiting' : ''}" data-pid="${id}" style="background:${PEER_COLORS[p.color % 8]}">${esc(initials(p.name))}${p.muted ? `<i class="cbMuted">${I_MICOFF}</i>` : ''}</span>
        <small>${id === S.me ? 'Sen' : esc(p.name)}</small></div>`).join('')}</div>
      <div class="cbActions">${here
        ? `<button data-v="mute" class="${V.muted ? 'off' : ''}" title="${V.muted ? 'Mikrofonu aç' : 'Sessize al'} (⌘⇧M)" aria-label="Mikrofon">${V.muted ? I_MICOFF : I_MIC}</button>
           <button data-v="mode" class="cbMode" title="Modu değiştir">${VSET.mode === 'ptt' ? `Bas-konuş · ${esc(VSET.keyName)}` : 'Açık mikrofon'}</button>
           <button data-v="settings" title="Ses ayarları" aria-label="Ses ayarları">${I_GEAR}</button>
           <button data-v="leave" class="hang" title="Ayrıl" aria-label="Sohbetten ayrıl">${I_HANG}</button>`
        : `<button data-v="join" class="join">${I_HEAD}Katıl</button>`}</div>`;
  }
  paintDock(); paintVoiceBtn();
}
// The last one left: the bubble swells, bursts into droplets and is gone.
function popBubble(el) {
  el.classList.add('popping');
  const r = { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 };
  for (let i = 0; i < 12; i++) {
    const d = document.createElement('i'); d.className = 'cbDrop';
    const a = i / 12 * Math.PI * 2, dist = 90 + Math.random() * 60;
    d.style.left = r.x + 'px'; d.style.top = r.y + 'px';
    d.style.setProperty('--dx', Math.cos(a) * dist + 'px'); d.style.setProperty('--dy', Math.sin(a) * dist + 'px');
    $('#world').append(d); setTimeout(() => d.remove(), 650);
  }
  setTimeout(() => el.remove(), 420);
}
setInterval(() => { const t = $('#callBubble .cbTime'); if (t && S.board?.call) t.textContent = since(S.board.call.since); }, 1000);

function voiceAction(a, room) {
  if (a === 'join') joinVoice(room);
  if (a === 'leave') leaveVoice();
  if (a === 'mute') setMuted(!V.muted);
  if (a === 'settings') openVoicePanel();
  if (a === 'mode') { VSET.mode = VSET.mode === 'ptt' ? 'open' : 'ptt'; saveVSet(); V.pttDown = false; applyGate(); renderCall(true); paintPanel();
    toast(VSET.mode === 'ptt' ? `Bas-konuş: ${VSET.keyName} tuşunu basılı tutunca konuşursun` : 'Açık mikrofon: konuşunca ses gider'); }
}
document.addEventListener('pointerdown', e => {
  const el = e.target.closest('#callBubble'); if (!el) return;
  e.stopPropagation();
  const head = e.target.closest('.cbHead'); if (!head || !V.on || V.room) return;
  const z = S.view.z, sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
  el.dataset.dragging = '1'; head.setPointerCapture(e.pointerId);
  const move = ev => { el.style.left = ox + (ev.clientX - sx) / z + 'px'; el.style.top = oy + (ev.clientY - sy) / z + 'px'; };
  const up = () => {
    head.removeEventListener('pointermove', move); head.removeEventListener('pointerup', up);
    delete el.dataset.dragging;
    send({ type: 'callMove', x: Math.round(el.offsetLeft), y: Math.round(el.offsetTop) });
  };
  head.addEventListener('pointermove', move); head.addEventListener('pointerup', up);
}, true);
document.addEventListener('click', e => {
  const b = e.target.closest(':is(#callBubble, #voiceDock, .vRoom, .chMe) [data-v]'); if (!b) return;
  e.stopPropagation(); voiceAction(b.dataset.v, b.dataset.room);
});
document.addEventListener('dblclick', e => { if (e.target.closest('#callBubble')) e.stopPropagation(); }, true);

/* ---------- dock (bottom left) and the top-right button ---------- */

function paintDock() {
  const d = $('#voiceDock');
  d.hidden = !V.on;
  if (!V.on) return;
  const key = [V.muted, VSET.mode, VSET.keyName, V.room, roomName(V.room)].join();
  if (d.dataset.key !== key) {
    d.dataset.key = key;
    d.innerHTML = `<span class="vdDot" title="Ses gidiyor"></span><b${V.room ? ` data-user>${esc(roomName(V.room))}` : '>Sesli sohbet'}</b>
      <button data-v="mute" class="${V.muted ? 'off' : ''}" title="${VSET.mode === 'ptt' ? 'Basılı tut: konuş · tıkla: sessize al' : V.muted ? 'Mikrofonu aç' : 'Sessize al'}" aria-label="Mikrofon">${V.muted ? I_MICOFF : I_MIC}</button>
      <button data-v="mode" class="vdMode">${VSET.mode === 'ptt' ? `Bas-konuş · ${esc(VSET.keyName)}` : 'Açık mikrofon'}</button>
      <button data-v="settings" title="Ses ayarları" aria-label="Ses ayarları">${I_GEAR}</button>
      <button data-v="leave" class="hang" title="Ayrıl" aria-label="Sohbetten ayrıl">${I_HANG}</button>`;
  }
  d.classList.toggle('live', transmitting());
}
function paintVoiceBtn() {
  const b = $('#voiceBtn'), n = voicers('').length;
  b.classList.toggle('on', V.on);
  b.classList.toggle('active', !!S.board?.call && !V.on);
  b.title = V.on ? 'Ses ayarları' : n ? `Sesli sohbete katıl (${n} kişi konuşuyor)` : 'Sesli sohbet başlat';
  $('#voiceCount').hidden = !n || V.on;
  $('#voiceCount').textContent = n;
}
$('#voiceBtn').onclick = () => (V.on ? openVoicePanel() : joinVoice());
// Push-to-talk with the mouse: hold the dock's mic button.
$('#voiceDock').addEventListener('pointerdown', e => {
  e.stopPropagation();
  const b = e.target.closest('[data-v="mute"]');
  if (!b || VSET.mode !== 'ptt' || V.muted) return;
  e.preventDefault(); V.pttDown = true; applyGate();
  const up = () => { V.pttDown = false; applyGate(); removeEventListener('pointerup', up); };
  addEventListener('pointerup', up);
  b.dataset.held = '1';
});
$('#voiceDock').addEventListener('click', e => { const b = e.target.closest('[data-v="mute"]'); if (b?.dataset.held) { delete b.dataset.held; e.stopImmediatePropagation(); } }, true);

/* ---------- keys ---------- */

const keyLabel = e => (e.code === 'Backquote' ? '`' : e.code === 'Space' ? 'Boşluk' : e.code.startsWith('Key') ? e.code.slice(3) : e.code.startsWith('Digit') ? e.code.slice(5)
  : { ControlLeft: 'Sol Ctrl', ControlRight: 'Sağ Ctrl', AltLeft: 'Sol Alt', AltRight: 'Sağ Alt', ShiftLeft: 'Sol Shift', ShiftRight: 'Sağ Shift', MetaLeft: 'Sol ⌘', MetaRight: 'Sağ ⌘', CapsLock: 'Caps Lock' }[e.code] || e.code);
const typing = e => e.target.closest?.('input, textarea, select, [contenteditable="true"]');
addEventListener('keydown', e => {
  if (V.capture) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key !== 'Escape') { VSET.key = e.code; VSET.keyName = keyLabel(e); saveVSet(); }
    V.capture = false; paintPanel(); renderCall(true); return;
  }
  if (V.on && (e.metaKey || e.ctrlKey) && e.shiftKey && e.code === 'KeyM') { e.preventDefault(); e.stopImmediatePropagation(); setMuted(!V.muted); return; }
  if (!V.on || VSET.mode !== 'ptt' || e.code !== VSET.key) return;
  const modifierKey = /^(Control|Alt|Shift|Meta|F\d|CapsLock)/.test(e.code);
  if (typing(e) && !modifierKey) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat && !V.pttDown) { V.pttDown = true; applyGate(); }
}, true);
addEventListener('keyup', e => {
  if (V.on && VSET.mode === 'ptt' && e.code === VSET.key && V.pttDown) { e.preventDefault(); e.stopImmediatePropagation(); V.pttDown = false; applyGate(); }
}, true);
addEventListener('blur', () => { if (V.pttDown) { V.pttDown = false; applyGate(); } });

/* ---------- settings panel ---------- */

async function openVoicePanel() {
  const p = $('#voicePanel');
  if (!p.hidden) { closeVoicePanel(); return; }
  V.panel = true; p.hidden = false;
  p.innerHTML = `<div class="tpHead"><b>Ses ayarları</b><button class="icon" data-vp="close" aria-label="Kapat">${I.x}</button></div>
    <div class="vpBody">
      <label class="vpField"><span>Mikrofon</span><select id="vpIn"><option value="">Varsayılan</option></select></label>
      <label class="vpField"><span>Hoparlör / kulaklık</span><select id="vpOut"><option value="">Varsayılan</option></select></label>
      <label class="vpField"><span>Mikrofon seviyesi <em id="vpGainV"></em></span><input type="range" id="vpGain" min="0" max="200" step="5"></label>
      <div class="vpField"><span>Test: konuş, çubuk dolsun</span>
        <div class="vpMeter" id="vpMeter"><i id="vpLevel"></i><b id="vpGateMark" title="Bu çizginin üstündeki ses iletilir"></b></div></div>
      <label class="vpField" id="vpGateRow"><span>Ses algılama hassasiyeti</span><input type="range" id="vpGate" min="0" max="80" step="1">
        <small>Çubuk çizginin sağına geçince sesin gider. Arka plan sesi gidiyorsa çizgiyi sağa çek.</small></label>
      <div class="vpField"><span>Konuşma modu</span>
        <div class="seg vpSeg"><button data-vmode="open">Açık mikrofon</button><button data-vmode="ptt">Bas-konuş</button></div></div>
      <div class="vpField" id="vpKeyRow"><span>Bas-konuş tuşu</span><button id="vpKey" class="vpKey"></button>
        <small>Tuşu basılı tuttuğun sürece sesin gider. Alttaki mikrofon düğmesini basılı tutmak da olur.</small></div>
      <label class="vpCheck"><input type="checkbox" id="vpEcho"> Yankı engelleme</label>
      <label class="vpCheck"><input type="checkbox" id="vpNoise"> Gürültü azaltma</label>
      <p class="vpNote">Ses sunucudan geçmez, doğrudan kişiler arasında gider. En çok ${MAX_VOICE} kişi.</p>
    </div>`;
  paintPanel();
  if (!V.raw) { try { await openMic(); } catch (err) { $('#vpMeter').insertAdjacentHTML('afterend', `<small class="vpErr">${esc(micError(err))}</small>`); } }
  listDevices();
}
function closeVoicePanel() {
  V.panel = false; V.capture = false; $('#voicePanel').hidden = true;
  if (!V.on) closeMic();
}
async function listDevices() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  const devs = await navigator.mediaDevices.enumerateDevices();
  const fill = (sel, kind, cur) => {
    if (!sel) return;
    sel.innerHTML = '<option value="">Varsayılan</option>' + devs.filter(d => d.kind === kind && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d, i) => `<option value="${esc(d.deviceId)}"${d.deviceId === cur ? ' selected' : ''}>${esc(d.label || (kind === 'audioinput' ? 'Mikrofon ' : 'Hoparlör ') + (i + 1))}</option>`).join('');
  };
  fill($('#vpIn'), 'audioinput', VSET.input);
  fill($('#vpOut'), 'audiooutput', VSET.output);
  if (!('setSinkId' in HTMLMediaElement.prototype)) { $('#vpOut').disabled = true; $('#vpOut').title = 'Bu tarayıcı çıkış cihazı seçmeye izin vermiyor'; }
}
navigator.mediaDevices?.addEventListener?.('devicechange', () => { if (V.panel) listDevices(); });
function paintPanel() {
  if (!V.panel) return;
  $('#vpGain').value = VSET.gain; $('#vpGainV').textContent = VSET.gain + '%';
  $('#vpGate').value = VSET.gate; $('#vpGateMark').style.left = VSET.gate + '%';
  $$('#voicePanel [data-vmode]').forEach(b => b.classList.toggle('on', b.dataset.vmode === VSET.mode));
  $('#vpKeyRow').hidden = VSET.mode !== 'ptt';
  $('#vpGateRow').hidden = VSET.mode === 'ptt';
  $('#vpKey').textContent = V.capture ? 'Bir tuşa bas… (Esc: vazgeç)' : VSET.keyName;
  $('#vpKey').classList.toggle('capturing', V.capture);
  $('#vpEcho').checked = VSET.echo; $('#vpNoise').checked = VSET.noise;
}
function paintMeter() {
  const l = $('#vpLevel'); if (!l) return;
  l.style.width = V.level + '%';
  l.classList.toggle('over', V.level > VSET.gate);
}
$('#voicePanel').addEventListener('pointerdown', e => e.stopPropagation());
$('#voicePanel').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.vp === 'close') closeVoicePanel();
  if (b.dataset.vmode) { VSET.mode = b.dataset.vmode; saveVSet(); V.pttDown = false; applyGate(); paintPanel(); renderCall(true); }
  if (b.id === 'vpKey') { V.capture = !V.capture; paintPanel(); }
});
$('#voicePanel').addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'vpGain') { VSET.gain = +t.value; if (V.gain) V.gain.gain.value = VSET.gain / 100; }
  if (t.id === 'vpGate') VSET.gate = +t.value;
  saveVSet(); paintPanel();
});
$('#voicePanel').addEventListener('change', async e => {
  const t = e.target;
  if (t.id === 'vpOut') { VSET.output = t.value; for (const x of V.pcs.values()) x.audio.setSinkId?.(t.value).catch(() => {}); }
  if (t.id === 'vpIn' || t.id === 'vpEcho' || t.id === 'vpNoise') {
    if (t.id === 'vpIn') VSET.input = t.value;
    if (t.id === 'vpEcho') VSET.echo = t.checked;
    if (t.id === 'vpNoise') VSET.noise = t.checked;
    saveVSet();
    try { await openMic(); toast('Mikrofon değişti'); } catch (err) { toast(micError(err)); }
  }
  saveVSet();
});
addEventListener('keydown', e => { if (e.key === 'Escape' && V.panel && !V.capture) { e.stopImmediatePropagation(); closeVoicePanel(); } }, true);

/* ---------- hooks into the board ---------- */

const baseOnMessage = onMessage;
onMessage = function (m) {
  if (m.rtc) { onSignal(m.rtc, m.signal || {}); return; }
  baseOnMessage(m);
};
const baseRenderMore = renderMore;
renderMore = function () { baseRenderMore(); voiceSync(); };
ACTIONS.splice(3, 0, ['Sesli sohbet', '', () => (V.on ? openVoicePanel() : joinVoice())], ['Ses ayarları', '', () => openVoicePanel()]);
paintVoiceBtn();
