'use strict';
// Watching someone's screen, as in Figma: press a face at the top right and this
// screen goes where theirs goes, in a frame of their colour. Moving the canvas
// yourself, Esc or the button on the frame lets go. The server knows who
// watches whom (follow.go), so what I see is only sent while someone watches.

const FL = { key: '', name: '', ack: false, to: null, raf: 0, gone: 0, mine: false, fans: new Set(), told: new Map(), sent: 0, t: 0 };
const flFrame = document.createElement('div'); flFrame.id = 'flFrame'; flFrame.hidden = true;
flFrame.innerHTML = '<div id="flBar"><span role="status" data-user></span><button type="button"></button></div>';
document.body.append(flFrame);

function followPerson(id) {
  const p = S.board?.people[id]; if (!p || id === S.me) return;
  if (watching(id, p)) { followOff(); return; }
  if (p.ai) { const r = aiRuns.get(id); if (r && !r.follow) $(`[data-ai="${CSS.escape(id)}"] [data-aib="follow"]`, aiBars)?.click(); return; } // it has a bar of its own
  if (!S.live || PR.on) return;
  if (S.editing) stopEditing();
  unfollow(); // a presentation I was taken along to
  cancelAnimationFrame(animateView.raf);
  followSay(id, p); flPage(p); renderPeers(); paintFollow();
}
function followSay(id, p) {
  Object.assign(FL, { key: p.key, name: p.name, ack: false, to: null });
  S.follow = id; send({ type: 'follow', to: id });
}
function followOff() {
  if (!S.follow) return;
  S.follow = ''; FL.to = null; clearTimeout(FL.gone); FL.gone = 0; cancelAnimationFrame(FL.raf); FL.raf = 0;
  send({ type: 'follow' });
  if (S.board) renderPeers();
  paintFollow();
}
function paintFollow() {
  const p = S.follow && S.board?.people[S.follow]; flFrame.hidden = !S.follow;
  if (!p) return; // away for a moment: the frame stays as it was
  flFrame.style.setProperty('--pc', PEER_COLORS[(p.color || 0) % 8]);
  const say = tr(`Şu an izliyorsun: ${p.name}`), s = $('span', flFrame);
  if (s.textContent !== say) { s.textContent = say; $('button', flFrame).textContent = tr('İzlemeyi bırak'); }
}
const flPage = p => { if (peerPage(p) !== curPage()) { FL.mine = true; setPage(peerPage(p)); FL.mine = false; } };

// Glide to what they see; all of it fits here, whatever the size of either screen
function flStep() {
  FL.raf = 0; if (!S.follow || !FL.to) return;
  const to = viewOf(FL.to, 0, 0), v = S.view, dx = to.x - v.x, dy = to.y - v.y, dz = to.z - v.z;
  if (aiStill.matches || document.hidden || Math.abs(dx) < .5 && Math.abs(dy) < .5 && Math.abs(dz) < .001) { S.view = to; applyView(); return; }
  S.view = { x: v.x + dx * .3, y: v.y + dy * .3, z: v.z + dz * .3 }; applyView();
  FL.raf = requestAnimationFrame(flStep);
}
const flGo = () => { if (!FL.raf) flStep(); };

const _onMessageF = onMessage;
onMessage = function (m) {
  _onMessageF(m);
  if (m.view) {
    if (m.view !== S.follow) return;
    if (S.editing || PR.on) { followOff(); return; } // busy with something of my own
    FL.to = m; flGo();
  } else if (m.board && S.board) { flFans(!!m.id); flBoard(!!m.id); }
};
function flBoard(fresh) {
  if (!S.follow) return;
  let p = S.board.people[S.follow];
  if (!p) { // gone, or back as someone new to the server after a lost connection
    const e = FL.key && Object.entries(S.board.people).find(([id, q]) => q.key === FL.key && id !== S.me);
    if (!e) { FL.gone ||= setTimeout(() => { const n = FL.name; followOff(); toast(tr(`${n} canvastan ayrıldı`)); }, 5000); return; }
    followSay(...e); p = e[1]; renderPeers();
  } else if (fresh) followSay(S.follow, p); // I am the one who is new to the server
  clearTimeout(FL.gone); FL.gone = 0;
  if (S.board.people[S.me]?.follow === S.follow) FL.ack = true;
  else if (FL.ack) { followOff(); return; } // they began to watch me
  flPage(p); paintFollow();
}

/* ---------- being watched ---------- */
function flFans(fresh) {
  const now = Object.entries(S.board.people).filter(([, p]) => p.follow === S.me), had = FL.fans;
  FL.fans = new Set(now.map(([id]) => id));
  const come = now.filter(([id]) => !had.has(id));
  for (const [id, p] of come) {
    const k = p.key || id; if (Date.now() - (FL.told.get(k) || 0) > 60000) toast(tr(`${p.name} seni izliyor`)); // not again after a lost connection
    FL.told.set(k, Date.now());
  }
  if (come.length || fresh) flTell();
}
function flTell() {
  if (!FL.fans.size || FL.t) return;
  FL.t = setTimeout(() => { // the last view always goes out
    FL.t = 0; FL.sent = performance.now();
    const a = toWorld(0, 0), z = S.view.z, r = n => Math.round(n * 100) / 100;
    send({ type: 'view', x: r(a.x), y: r(a.y), w: r(innerWidth / z), h: r(innerHeight / z) });
  }, Math.max(0, 50 - (performance.now() - FL.sent)));
}
const _applyViewF = applyView;
applyView = function (...a) { _applyViewF(...a); flTell(); };
addEventListener('resize', () => { flTell(); if (S.follow) flGo(); });

/* ---------- letting go: any move of my own ---------- */
stage.addEventListener('wheel', followOff, { capture: true, passive: true });
stage.addEventListener('pointerdown', followOff, true);
const _animateViewF = animateView, _zoomAtF = zoomAt, _setPageF = setPage, _switchCanvasF = switchCanvas, _aiFollowF = aiFollow;
animateView = function (...a) { followOff(); _animateViewF(...a); };
zoomAt = function (...a) { followOff(); _zoomAtF(...a); };
setPage = function (id) { if (!FL.mine && id !== curPage()) followOff(); _setPageF(id); };
switchCanvas = function (id) { if (id && id !== S.canvas) followOff(); _switchCanvasF(id); };
aiFollow = function (m) { if (!S.follow) _aiFollowF(m); };
aiBars.addEventListener('click', e => { if (e.target.closest('[data-aib="follow"]')) followOff(); }, true);
$('button', flFrame).onclick = followOff;
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !S.follow || !$('#modal').hidden || !$('#peoplePop').hidden || e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  e.stopImmediatePropagation(); followOff();
}, true);
$('#peoplePop').addEventListener('click', e => { // in the share window's list of who is here
  const id = e.target.closest('[data-watch]')?.dataset.watch; if (!id) return;
  e.stopImmediatePropagation(); togglePeople(false); followPerson(id);
}, true);
