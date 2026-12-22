'use strict';
function focusOn() { return localStorage.focusMode === '1'; }
document.documentElement.classList.toggle('focus-on', localStorage.focusMode === '1');
// PurJam (formerly ADHD Canvas): full-screen live canvases of notes, task lists and images (the
// notebook ported from my.pursae.com's team board) with ADHD tools: focus
// route, timer and calm sounds, brain dump, calm mode; plus Figma-like layers
// and components. The server owns every board; this file renders the current
// canvas and sends Commands over one WebSocket.

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const V_SPEAK = new Set(); // who is talking right now (voice.js)
const COLORS = ['Sarı', 'Mavi', 'Yeşil', 'Somon', 'Mor', 'Gri'];
const PEER_COLORS = ['#0d99ff', '#e0533d', '#14ae5c', '#d48806', '#9747ff', '#e2508e', '#6b7a1f', '#7a4b2a'];
const ENERGY = ['', 'Düşük', 'Orta', 'Yüksek'];
const CARD_W = 260, CARD_H = 240;
const KANBAN_NEW = { w: 900, h: 320 }, CAL_NEW = { w: 880, h: 680 }, TABLE_NEW = { w: 361, h: 124 }; // how large these are when new, with a little room to grow
const SEND_MS = 33; // pointer and drag updates, ~30 a second
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const I = {
  smile: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/></svg>',
  bubble: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 0 1 0 16H4v-8a8 8 0 0 1 8-8z"/></svg>',
  scissors: '<svg viewBox="0 0 24 24"><circle cx="6.5" cy="7" r="2.5"/><circle cx="6.5" cy="17" r="2.5"/><path d="M8.6 8.4L19 17M8.6 15.6L19 7"/></svg>',
  bolt: '<svg viewBox="0 0 24 24"><path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5 9-10"/></svg>',
  pen: '<svg viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
  unlock: '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  expand: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>',
  openLink: '<svg viewBox="0 0 24 24"><path d="M13 5h6v6M19 5l-9 9M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  note: '<svg viewBox="0 0 24 24"><path d="M5 4h14v10l-6 6H5z"/><path d="M13 20v-6h6"/></svg>',
  tasks: '<svg viewBox="0 0 24 24"><path d="M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M12 20h8"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-9 8.5"/></svg>',
  comp: '<svg viewBox="0 0 24 24"><path d="M12 3l3 3-3 3-3-3zM6 9l3 3-3 3-3-3zM18 9l3 3-3 3-3-3zM12 15l3 3-3 3-3-3z"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>',
  grid: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>',
  route: '<svg viewBox="0 0 24 24"><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6" stroke-dasharray="3 3"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>',
  sec: '<svg viewBox="0 0 24 24"><path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/></svg>',
  cal: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>',
  kanban: '<svg viewBox="0 0 24 24"><rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.5 4v16M14.5 4v16"/></svg>',
};

const stage = $('#stage'), world = $('#world');
const S = {
  board: null, me: null, ws: null, live: false,
  canvas: (location.hash.match(/c=([\w-]+)/) || [])[1] || '', // a link; otherwise boot picks this account's last canvas
  canvases: [], components: [], locked: null,
  view: { x: 0, y: 0, z: 1 },
  tool: 'select', sel: null, selLink: null, editing: null, released: null,
  drag: null, pan: null, link: null, resize: null,
  focus: null,
  calm: localStorage.calm === '1',
  side: (localStorage.side === 'components' ? 'canvases' : localStorage.side) ?? 'canvases', drawer: (localStorage.drawer === 'route' && localStorage.focusMode !== '1') ? 'notes' : (localStorage.drawer || ''),
  search: '', name: localStorage.name || '',
  color: localStorage.color != null ? +localStorage.color : Math.floor(Math.random() * PEER_COLORS.length),
  space: false, ctxPop: '', lastColor: 0,
  kb: { input: null, edit: null, drag: null, rendering: false },
  cal: { month: {}, week: {}, input: null, edit: null, drag: null },
  stamp: localStorage.stamp || '👍', draw: null,
  multi: new Set(), box: null, group: null, user: null, auth: null, // calendar: shown month per card, open text box, entry drag // kanban: open text box, item being edited, item drag
};
localStorage.color = S.color;
const cardEls = new Map();
const tilt = {}, tiltTimers = {}, lastPos = {};
const disp = {};   // where each card is drawn; eases toward the server position
const curs = {};   // remote cursors: drawn and target world positions
const card = id => S.board?.cards.find(c => c.id === id);
const token = id => localStorage['tok:' + id] || '';

/* ---------- theme ---------- */

const THEME_ICONS = {
  auto: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg>',
  light: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  dark: '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
};
const THEME_NAMES = { auto: 'Otomatik (sistem)', light: 'Açık', dark: 'Koyu' };
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = localStorage.theme || 'auto';
  document.documentElement.dataset.theme = t === 'auto' ? (darkMQ.matches ? 'dark' : 'light') : t;
  $('#themeBtn').innerHTML = THEME_ICONS[t]; $('#themeBtn').title = `Tema: ${THEME_NAMES[t]}`;
}
function cycleTheme() { // the button only flips light and dark; "auto" is picked from the menu
  localStorage.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(); toast(`Tema: ${THEME_NAMES[localStorage.theme]}`);
}
function setTheme(t) { localStorage.theme = t; applyTheme(); toast(`Tema: ${THEME_NAMES[t]}`); }
darkMQ.addEventListener('change', applyTheme);
$('#themeBtn').onclick = cycleTheme;
applyTheme();

/* ---------- connection & canvases ---------- */

let lastMsg = 0, pingAt = 0; // when the server was last heard, and last asked
function connect() {
  pingAt = 0;
  const old = S.ws; S.ws = null;
  if (old) { old.onclose = null; old.close(); }
  const q = `canvas=${encodeURIComponent(S.canvas)}&token=${encodeURIComponent(token(S.canvas))}&patch=1`;
  const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?' + q);
  S.ws = ws;
  ws.onopen = () => { S.live = true; status(); };
  ws.onmessage = e => { lastMsg = Date.now(); onMessage(JSON.parse(e.data)); };
  ws.onclose = () => {
    if (S.ws !== ws) return;
    S.live = false; S.editing = null; status();
    if (!S.locked) setTimeout(() => { if (S.ws === ws) connect(); }, 1500);
  };
}
// A page kept in memory after someone moves on must not hold its place here:
// it leaves, and joins again if they come back to it.
addEventListener('pagehide', () => { const ws = S.ws; if (ws) { ws.onclose = null; ws.close(); S.live = false; } });
addEventListener('pageshow', e => { if (e.persisted) connect(); });
function onMessage(m) {
  if (m.canvases) { S.canvases = m.canvases; renderSide(); renderTitle(); if (typeof tlPaint === 'function') tlPaint(); }
  if (m.components) { S.components = m.components; if (S.side === 'components') renderSide(); }
  if (typeof m.locked === 'string' && !m.board) { // this canvas needs a password
    S.locked = m.locked; S.canvas = m.locked; S.board = null; clearCards();
    $('#lockScreen').hidden = false; $('#lockName').textContent = m.name || 'Canvas';
    renderTitle(); askPassword(m.locked, m.name);
    return;
  }
  if (m.token && m.canvas) { if (m.locked) localStorage['tok:' + m.canvas] = m.token; else delete localStorage['tok:' + m.canvas]; }
  if (m.id) {
    if (S.locked === 'noaccess') closeModal(); // another canvas was opened behind that window
    S.me = m.id; S.canvas = m.canvas; S.locked = null; $('#lockScreen').hidden = true;
    if (S.user) localStorage['canvas:' + S.user.id] = S.canvas;
    if (location.hash !== '#c=' + S.canvas) history.replaceState(null, '', '#c=' + S.canvas);
    send({ type: 'join', name: S.user?.name || S.name || 'Misafir', color: S.color });
    S.page = localStorage['page:' + S.canvas] || '';
    if (S.page) send({ type: 'page', id: S.page });
    if (m.id !== 'offline') flushLocal(m.board);
    keepEditing(m.board); flushOutbox();
    setTimeout(focusShareSync, 300);
  }
  if (m.nothing) toast(m.nothing === 'undo' ? 'Geri alınacak bir şey yok' : 'Yinelenecek bir şey yok');
  if (m.board) {
    const first = !S.board || m.id, prev = S.board, prevFull = S.full;
    S.full = m.board; S.v = m.v || 0;
    if (m.votes && m.board.vote) m.board.vote.marks = m.votes.map(card => ({ card, who: m.board.people[S.me]?.name || S.name })); // while it is open, only your own
    pageArrived(prevFull);
    S.board = pageView(m.board);
    // Empty lists are left out of the JSON: give them back so drawing never trips.
    for (const c of S.board.cards) { settle(c); if (c.kind === 'calendar') c.cal ||= []; if (c.kind === 'doc') c.blocks ||= []; }
    afterBoard(prev, first);
    if (S.pageSwitched) { S.pageSwitched = false; S.sel = null; clearCards(); render(); }
    else if (first) { render(); restoreView(); } else scheduleRender();
    if (typeof paintPages === 'function') { paintPages(); if (TL.name && !S.wantNewPage) { TL.name = false; renamePage(S.page); } canvasMade(); } // a page just added: its name first
  }
  if (m.patch) applyPatch(m);
  if (m.pointer && S.board) {
    S.board.people[m.pointer] = m.peer;
    if (m.peer.key && lastPtr.get(m.peer.key) !== m.pointer) { lastPtr.set(m.peer.key, m.pointer); syncCursors(); }
    if (peerPage(m.peer) === curPage()) aimCursor(m.pointer, m.peer);
    else if (curs[m.pointer]) { curs[m.pointer].el.remove(); delete curs[m.pointer]; } // on another page
  }
  if (m.created) { const mk = S.making; S.making = mk && Date.now() - mk.at < 15000 ? { ...mk, id: m.created } : null; switchCanvas(m.created); }
  if (m.gone) { toast('Bu canvas silindi'); switchCanvas(m.to); }
}
// Only some cards changed (a drag, typing). When they just moved there is
// nothing to draw again: they glide to their new place.
function applyPatch(m) {
  if (!S.board || m.v <= S.v) return; // the board here is newer already
  S.v = m.v;
  let moved = true;
  const put = (list, c) => { const i = list.findIndex(x => x.id === c.id); if (i >= 0) list[i] = c; return i >= 0; };
  for (const c of m.patch) {
    if (c.kind === 'calendar') c.cal ||= []; if (c.kind === 'doc') c.blocks ||= [];
    const was = card(c.id);
    settle(c);
    put(S.full.cards, c);
    const here = put(S.board.cards, c);
    if (!here) continue;
    if (moved && JSON.stringify({ ...was, x: 0, y: 0 }) !== JSON.stringify({ ...c, x: 0, y: 0 })) moved = false;
  }
  if (!moved) { scheduleRender(); return; }
  const now = performance.now(), alone = m.patch.length === 1; // a section and what it carries move as one piece: nothing sways
  for (const c of m.patch) {
    const d = disp[c.id]; if (!d || held(c.id)) continue;
    const lp = lastPos[c.id];
    if (alone && lp && lp.x !== c.x) swing(c.id, (c.x - lp.x) / Math.max(16, now - lp.t) * 0.6);
    lastPos[c.id] = { x: c.x, y: c.y, t: now };
    d.tx = c.x; d.ty = c.y;
  }
  kick();
}
/* ---------- pages (FigJam): the canvas shows one page's cards at a time ---------- */
const pagesOf = (b = S.full) => b?.pages?.length ? b.pages : [{ id: '', name: 'Sayfa 1' }];
const curPage = () => { const ps = pagesOf(); return ps.some(p => p.id === S.page) ? S.page : ps[0].id; };
const peerPage = p => { const ps = pagesOf(); return ps.some(x => x.id === p?.page) ? p.page : ps[0].id; };
function pageView(b) {
  if (!b?.pages?.length) return b;
  const pg = curPage(), first = b.pages[0].id;
  const cards = b.cards.filter(c => (c.page || first) === pg), ids = new Set(cards.map(c => c.id));
  return { ...b, cards, links: (b.links || []).filter(l => ids.has(l.from) && ids.has(l.to)), route: (b.route || []).filter(id => ids.has(id)) };
}
// a page I just made or copied: go to it
function pageArrived(prev) {
  if (!S.wantNewPage || !prev) return;
  const had = new Set(pagesOf(prev).map(p => p.id)), fresh = [...pagesOf()].reverse().find(p => p.id && !had.has(p.id)); // the last new one: the first page may be new too
  if (fresh) { S.wantNewPage = false; S.page = fresh.id; localStorage['page:' + S.canvas] = fresh.id; S.pageSwitched = true; }
}
// Whole changes made while the connection is down wait here and go out when it
// is back. (An open editor is taken care of by keepEditing.)
const KEEP = new Set(['comment', 'uncomment', 'resolve', 'pin', 'dump', 'paste', 'breakdown', 'shape', 'section', 'draw', 'image', 'imageEdit', 'embed', 'video', 'pdf', 'file', 'link', 'unlink', 'route', 'rename', 'move', 'resize', 'batch', 'tick', 'finish',
  'kbTitle', 'kbAdd', 'kbText', 'kbDel', 'kbMove', 'kbCol', 'kbColDel', 'kbColMove', 'calAdd', 'calText', 'calDel', 'calMove', 'calDone']);
let outbox = [];
function send(m) {
  if (S.ws && S.ws.readyState === 1) { S.ws.send(JSON.stringify(m)); return; }
  if (!(m.keep || KEEP.has(m.type)) || !S.canvas || S.locked) return;
  const last = outbox.at(-1);
  if (last && (m.type === 'move' || m.type === 'resize') && last.m.type === m.type && last.m.id === m.id) outbox.pop(); // a drag: only where it ended
  if (outbox.length < 300) outbox.push({ canvas: S.canvas, m });
}
function flushOutbox() {
  const all = outbox; outbox = [];
  for (const o of all) if (o.canvas === S.canvas) send(o.m);
}
// After a reconnect this tab is someone new to the server and holds no lease.
// Take it again for the card being edited and send what was typed meanwhile.
function keepEditing(b) {
  S.restore = null;
  const c = edState && b?.cards.find(x => x.id === edState.id);
  if (!c || c.locked || c.owner) return;
  send({ type: 'edit', id: c.id }); send({ type: 'write', id: c.id, data: editorData() });
  S.restore = { id: c.id, until: Date.now() + 8000 };
}
setInterval(() => {
  // a connection that died quietly (a Wi-Fi switch, a laptop asleep) still looks open: no answer means reconnect
  if (S.live && pingAt && lastMsg < pingAt) { connect(); return; }
  if (S.ws?.readyState === 1) { pingAt = Date.now(); send({ type: 'ping' }); }
}, 20000);
function status() {
  const el = $('#status');
  const n = S.board ? persons().filter(([, p]) => !p.ai).length : 0;
  el.className = 'status' + (S.live ? ' live' : '');
  el.title = S.live ? (n > 1 ? `Canlı · ${n} kişi` : 'Canlı') : 'Bağlanıyor…';
}
function clearCards() {
  for (const el of cardEls.values()) el.remove();
  cardEls.clear();
  for (const k in disp) delete disp[k];
  for (const k in curs) { curs[k].el.remove(); delete curs[k]; }
  $('#linkLayer').innerHTML = ''; $('#routeLayer').innerHTML = '';
}
function switchCanvas(id) {
  if (!id || (id === S.canvas && S.board)) return;
  exitFocus(true); stopEditing(); closeEditor();
  if (S.board) { clearTimeout(applyView.t); localStorage['view:' + S.canvas] = JSON.stringify(S.view); } // now: later it would land on the next canvas
  S.canvas = id; S.board = null; S.sel = null; S.selLink = null; clearCards(); renderCtx();
  history.replaceState(null, '', '#c=' + id);
  connect();
}
addEventListener('hashchange', () => { const id = (location.hash.match(/c=([\w-]+)/) || [])[1]; if (id && id !== S.canvas) switchCanvas(id); });
const current = () => S.canvases.find(c => c.id === S.canvas);
function renderTitle() {
  const c = current();
  if (!$('#canvasTitle input')) $('#canvasTitle').textContent = (c?.locked ? '🔒 ' : '') + (c ? c.name : 'PurJam');
  document.title = (T.end ? `${fmt(timerLeft())} · ` : '') + (c ? c.name + ' · ' : '') + 'PurJam';
}

/* ---------- view ---------- */

let viewRaf = 0;
function applyView() {
  const { x, y, z } = S.view;
  if (!viewRaf) viewRaf = requestAnimationFrame(() => { viewRaf = 0; placeCursors(); renderCtx(); });
  world.style.transform = `translate(${x}px, ${y}px) scale(${z})`;
  // However it is moved (wheel, trackpad, a jump): as one picture, drawn sharp again once it rests
  if (!applyView.on) { applyView.on = true; stage.classList.add('moving'); }
  clearTimeout(applyView.rest); applyView.rest = setTimeout(() => { applyView.on = false; stage.classList.remove('moving'); }, 160);
  // FigJam-style grid: dots keep one screen size and colour; the spacing
  // doubles or halves as you zoom so the density stays calm.
  let s = 24 * z;
  while (s < 11) s *= 2;
  while (s > 22) s /= 2;
  stage.style.backgroundSize = `${s}px ${s}px`;
  stage.style.backgroundPosition = `${Math.round(x - s / 2)}px ${Math.round(y - s / 2)}px`;
  $('#zoomPct').textContent = Math.round(z * 100) + '%';
  clearTimeout(applyView.t);
  applyView.t = setTimeout(() => { if (S.canvas) localStorage['view:' + S.canvas] = JSON.stringify(S.view); }, 300);
}
const toWorld = (sx, sy) => ({ x: (sx - S.view.x) / S.view.z, y: (sy - S.view.y) / S.view.z });
function zoomAt(sx, sy, z) {
  z = Math.min(4, Math.max(0.1, z));
  // Smooth while the wheel turns, then drop the layer so the browser redraws text sharp.
  stage.classList.add('zooming'); clearTimeout(zoomAt.t); zoomAt.t = setTimeout(() => stage.classList.remove('zooming'), 160);
  const w = toWorld(sx, sy);
  S.view = { x: sx - w.x * z, y: sy - w.y * z, z };
  applyView();
}
function restoreView() {
  try {
    const v = JSON.parse(localStorage['view:' + S.canvas] || 'null');
    if (v && isFinite(v.x) && isFinite(v.z)) { S.view = v; applyView(); return; }
  } catch {}
  fit(false);
}
function animateView(to, ms = 450) {
  const from = { ...S.view }, t0 = performance.now();
  cancelAnimationFrame(animateView.raf);
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { S.view = to; applyView(); return; }
  const step = now => {
    const t = Math.min(1, (now - t0) / ms), k = 1 - Math.pow(1 - t, 3);
    S.view = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k };
    applyView();
    if (t < 1) animateView.raf = requestAnimationFrame(step);
  };
  animateView.raf = requestAnimationFrame(step);
}
const SPEC_DEF = { w: 340, h: 457 };
const docSwatch = i => i ? `var(--c${i - 1})` : '#e4e4e4'; // spec colors: 0 plain, 1–6 the note colors // a FigJam spec's default size
const BOXED = new Set(['section', 'shape', 'mermaid', 'code', 'chat', 'embed', 'video', 'pdf']); // kinds drawn exactly w × h
function sizeOf(c) {
  if (c.kind === 'file') return { w: 260, h: 72 };
  if (c.kind === 'player') return { w: 300, h: 290 };
  if (c.kind === 'pin') return { w: 32, h: 32 };
  if (c.kind === 'draw') return { w: c.w, h: c.h };
  if (c.kind === 'doc') return { w: c.w || SPEC_DEF.w, h: c.h || SPEC_DEF.h };
  if (c.kind === 'link') return { w: 300, h: 76 };
  if (c.image || BOXED.has(c.kind)) return { w: c.w || 300, h: c.h || 200 };
  if (c.cols || c.kind) { const el = cardEls.get(c.id); return el && el.offsetWidth ? { w: el.offsetWidth, h: el.offsetHeight } : (c.cols ? { w: c.cols.length * 242 + 184, h: 320 } : c.kind === 'doc' ? { w: 380, h: 300 } : { w: 880, h: 640 }); }
  // notes grow with what is in them (a GIF, a long body): measure the drawn height
  const el = cardEls.get(c.id);
  return { w: CARD_W, h: Math.max(CARD_H, el?.offsetHeight || 0) };
}
// Where a card is: during my drag or resize, my local value; otherwise where it is drawn.
function rectOf(c) {
  const s = sizeOf(c);
  if (S.drag?.id === c.id && S.drag.moved) return { x: S.drag.x, y: S.drag.y, ...s };
  if (S.resize?.id === c.id) return { x: S.resize.x, y: S.resize.y, w: S.resize.w, h: S.resize.h };
  const d = disp[c.id];
  return d ? { x: d.x, y: d.y, ...s } : { x: c.x, y: c.y, ...s };
}
const visible = () => (S.board?.cards || []).filter(c => !c.hidden);
function fit(animate = true) {
  const cards = visible();
  if (!cards.length) { const to = { x: innerWidth / 2, y: innerHeight / 2, z: 1 }; animate ? animateView(to) : (S.view = to, applyView()); return; }
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const c of cards) { const s = sizeOf(c); x1 = Math.min(x1, c.x); y1 = Math.min(y1, c.y); x2 = Math.max(x2, c.x + s.w); y2 = Math.max(y2, c.y + s.h); }
  const left = S.side ? 296 : 0, right = S.drawer ? 344 : 0;
  const W = innerWidth - left - right, H = innerHeight - 140, pad = 60;
  const z = Math.min(1.2, Math.max(0.1, Math.min((W - pad * 2) / (x2 - x1), (H - pad * 2) / (y2 - y1))));
  const to = { z, x: left + W / 2 - ((x1 + x2) / 2) * z, y: 70 + H / 2 - ((y1 + y2) / 2) * z };
  animate ? animateView(to) : (S.view = to, applyView());
}
function flyTo(id, z = Math.max(S.view.z, 1.1)) {
  const c = card(id); if (!c) return;
  const s = sizeOf(c);
  animateView({ z, x: innerWidth / 2 - (c.x + s.w / 2) * z, y: innerHeight / 2 - (c.y + s.h / 2) * z + 10 });
}
const viewCenter = () => toWorld(innerWidth / 2, innerHeight / 2);
// Where something of w × h goes when nobody pointed at a place: the middle of
// the view if that is empty, else the nearest room beside what is there. Gives
// the middle of that room and brings it into view. A section is a backdrop:
// things may lie in it, but not across its edge (solid: not in it either).
function roomFor(w, h, near = viewCenter(), solid = false) {
  if (!S.board) return near;
  const gap = 40, now = Date.now(), x0 = Math.round(near.x - w / 2), y0 = Math.round(near.y - h / 2);
  roomFor.given = (roomFor.given || []).filter(r => r.until > now && r.on === S.canvas); // asked for a moment ago, still on its way
  const taken = visible().filter(c => c.kind !== 'pin').map(c => { const r = rectOf(c); return { ...r, h: Math.max(r.h, cardEls.get(c.id)?.offsetHeight || 0), back: !solid && c.kind === 'section' }; }).concat(roomFor.given);
  const call = $('#callBubble:not(.popping)');
  if (call) taken.push({ x: call.offsetLeft, y: call.offsetTop, w: call.offsetWidth, h: call.offsetHeight });
  const hits = (x, y) => taken.some(o => x < o.x + o.w + gap && x + w + gap > o.x && y < o.y + o.h + gap && y + h + gap > o.y
    && !(o.back && x >= o.x + 16 && y >= o.y + 48 && x + w <= o.x + o.w - 16 && y + h <= o.y + o.h - 16));
  // the nearest free place touches the middle lines or the edge of something: only those are tried, the nearest first
  const line = (o, all) => [...new Set([o, ...all])].sort((a, b) => Math.abs(a - o) - Math.abs(b - o));
  const xs = line(x0, taken.flatMap(o => [Math.floor(o.x - w - gap), Math.ceil(o.x + o.w + gap)])), ys = line(y0, taken.flatMap(o => [Math.floor(o.y - h - gap), Math.ceil(o.y + o.h + gap)]));
  let at = { x: x0, y: y0 }, best = Infinity;
  for (const x of xs) {
    if (Math.abs(x - x0) >= best) break;
    for (const y of ys) {
      const d = Math.hypot(x - x0, (y - y0) * 2); // beside rather than above or below
      if (d >= best) break;
      if (!hits(x, y)) { best = d; at = { x, y }; break; }
    }
  }
  roomFor.given.push({ ...at, w, h, until: now + 3000, on: S.canvas });
  if (at.x !== x0 || at.y !== y0) seeSpot({ ...at, w, h });
  return { x: at.x + w / 2, y: at.y + h / 2 };
}
// moves the view just enough, and zooms out only when it would not fit
function seeSpot(r) {
  const v = S.view, L = (S.side ? 296 : 0) + 24, R = innerWidth - (S.drawer ? 344 : 0) - 24, T = 84, B = innerHeight - 84;
  const z = Math.max(0.1, Math.min(v.z, (R - L) / r.w, (B - T) / r.h));
  if (z < v.z) { animateView({ z, x: (L + R) / 2 - (r.x + r.w / 2) * z, y: (T + B) / 2 - (r.y + r.h / 2) * z }); return; }
  const x = r.x * z + v.x, y = r.y * z + v.y, w = r.w * z, h = r.h * z;
  const dx = x < L ? L - x : x + w > R ? R - x - w : 0, dy = y < T ? T - y : y + h > B ? B - y - h : 0;
  if (dx || dy) animateView({ z, x: v.x + dx, y: v.y + dy });
}

/* ---------- smooth motion: remote cards and cursors ease to their targets ---------- */

let motionRaf = 0;
// Cards under my own pointer follow it, not the echo of where they were a moment ago.
const held = id => S.drag?.id === id || S.resize?.id === id || !!S.drag?.kids?.some(k => k.id === id) || !!(S.group?.moved && S.group.items.some(i => i.id === id));
// Just dropped: echoes of the way there are still arriving. Stay at the drop
// until the last one comes back.
const dropped = {};
const drop = (id, x, y) => { dropped[id] = { x, y, until: Date.now() + 1500 }; };
function settle(c) {
  const p = dropped[c.id]; if (!p) return;
  if ((c.x === p.x && c.y === p.y) || Date.now() > p.until) { delete dropped[c.id]; return; }
  c.x = p.x; c.y = p.y;
}
function kick() { if (!motionRaf) motionRaf = requestAnimationFrame(motion); }
function motion() {
  motionRaf = 0;
  let busy = false, moved = false;
  for (const [id, d] of Object.entries(disp)) {
    if (held(id)) continue;
    const dx = d.tx - d.x, dy = d.ty - d.y;
    if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) { if (dx || dy) { d.x = d.tx; d.y = d.ty; place(id); moved = true; } continue; }
    d.x += dx * 0.28; d.y += dy * 0.28; place(id); moved = busy = true;
  }
  for (const c of Object.values(curs)) {
    const dx = c.tx - c.x, dy = c.ty - c.y;
    if (Math.abs(dx) < 0.2 && Math.abs(dy) < 0.2) { c.x = c.tx; c.y = c.ty; continue; }
    c.x += dx * 0.32; c.y += dy * 0.32; busy = true;
  }
  placeCursors();
  if (moved) { renderLinks(); renderCtx(); }
  if (busy) kick();
}
function place(id) { const el = cardEls.get(id), d = disp[id]; if (el && d) { el.style.left = d.x + 'px'; el.style.top = d.y + 'px'; } }

function aimCursor(id, p) {
  if (id === S.me || p.x == null || spareCursor(id, p)) return;
  let c = curs[id];
  if (!c) {
    const el = document.createElement('div'); el.className = 'cursor' + (p.ai ? ' ai' : '');
    el.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 2l7 19 2.5-8L21 10z"/></svg><span><i></i><b></b></span>';
    $('#cursors').append(el);
    c = curs[id] = { el, x: p.x, y: p.y, tx: p.x, ty: p.y, name: '' };
  }
  c.tx = p.x; c.ty = p.y;
  const col = PEER_COLORS[(p.color || 0) % 8];
  if (c.name !== p.name || c.col !== col) { c.name = p.name; c.col = col; c.el.style.color = col; c.el.style.setProperty('--pc', col); $('i', c.el).textContent = p.name; }
  if (c.say !== (p.say || '')) { c.say = p.say || ''; $('b', c.el).textContent = c.say; c.el.classList.toggle('says', !!c.say); }
  kick();
}
function placeCursors() {
  for (const c of Object.values(curs)) c.el.style.transform = `translate(${c.x * S.view.z + S.view.x}px, ${c.y * S.view.z + S.view.y}px)`;
}
function syncCursors() {
  const people = S.board?.people || {};
  for (const id of Object.keys(curs)) if (!people[id] || people[id].x == null || spareCursor(id, people[id])) { curs[id].el.remove(); delete curs[id]; }
  for (const [id, p] of Object.entries(people)) aimCursor(id, p);
}

/* ---------- cards ---------- */

function hhmm(t) {
  t = Math.abs(t); if (!t) return '';
  const day = new Date().setHours(0, 0, 0, 0), next = day + 86400000; // every card asks at every drawing: remembered
  if (hhmm.day !== day) { hhmm.day = day; hhmm.was = new Map(); hhmm.time = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' }); hhmm.date = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short' }); }
  let s = hhmm.was.get(t);
  if (!s) { if (hhmm.was.size > 20000) hhmm.was.clear(); hhmm.was.set(t, s = (t >= day && t < next ? hhmm.time : hhmm.date).format(t)); }
  return s;
}
function ago(t) {
  t = Math.abs(t); if (!t) return '';
  const s = (Date.now() - t) / 1000;
  if (s < 45) return 'az önce';
  if (s < 3600) return Math.round(s / 60) + ' dk önce';
  if (s < 86400) return Math.round(s / 3600) + ' sa önce';
  return Math.round(s / 86400) + ' gün önce';
}
const lines = c => c.tasks ? c.body.split('\n').filter(l => l.trim() !== '') : c.body.split('\n');
const peerColor = id => PEER_COLORS[(S.board.people[id]?.color ?? 0) % PEER_COLORS.length];
const initials = n => (n || '').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toLocaleUpperCase('tr') || '?';

let renderRaf = 0;
function scheduleRender() { if (!renderRaf) renderRaf = requestAnimationFrame(() => { renderRaf = 0; render(); }); }
// The side panels rebuild whole lists: refresh them at most four times a second.
let panelsT = 0;
function schedulePanels() {
  if (panelsT) return;
  panelsT = setTimeout(() => { panelsT = 0; renderDrawer(); if (S.side === 'layers' || S.side === 'canvases') renderSide(); }, 250);
}
function render() {
  cancelAnimationFrame(renderRaf); renderRaf = 0;
  const b = S.board; if (!b) return;
  document.body.classList.toggle('calm', S.calm);
  if (S.restore) { // reconnected while editing: the lease is asked for, the boards on the way do not show it yet
    const c = card(S.restore.id);
    if (c && !c.owner && Date.now() < S.restore.until) c.owner = S.me; else S.restore = null;
  }
  // The server grants the edit lease; follow it.
  if (S.editing && card(S.editing)?.owner !== S.me) S.editing = null;
  const mine = b.cards.find(c => c.owner === S.me && !c.cols && (!c.kind || c.kind === 'doc') && !c.image);
  if (!mine) S.released = null;
  if (mine && S.editing !== mine.id && S.released !== mine.id) S.editing = mine.id;
  if (S.sel && (!card(S.sel) || card(S.sel).hidden)) S.sel = null;

  const now = performance.now(), seen = new Set();
  let went = 0; for (const c of b.cards) { const lp = lastPos[c.id]; if (lp && (lp.x !== c.x || lp.y !== c.y)) went++; }
  b.cards.forEach((c, i) => {
    seen.add(c.id);
    // Swing from remote moves too, as the pursae board does.
    const lp = lastPos[c.id];
    if (went === 1 && lp && lp.x !== c.x && !held(c.id)) swing(c.id, (c.x - lp.x) / Math.max(16, now - lp.t) * 0.6);
    lastPos[c.id] = { x: c.x, y: c.y, t: now };
    let el = cardEls.get(c.id);
    if (!el) { el = document.createElement('div'); el.dataset.id = c.id; cardEls.set(c.id, el); }
    if (world.children[i + 1] !== el) world.insertBefore(el, world.children[i + 1] || null); // keep layer order (svg first)
    const d = disp[c.id];
    if (!d) disp[c.id] = { x: c.x, y: c.y, tx: c.x, ty: c.y };
    else if (!held(c.id)) { d.tx = c.x; d.ty = c.y; }
    updateCard(el, c, i);
  });
  for (const [id, el] of cardEls) if (!seen.has(id)) { el.remove(); cardEls.delete(id); delete disp[id]; }
  kick();
  renderLinks(); syncCursors(); renderPeers(); renderFocus(); renderEditor(); renderCtx(); renderVote(); renderMore(); status();
  schedulePanels();
  $('.hint')?.remove();
  if (!visible().length) stage.insertAdjacentHTML('beforeend', matchMedia('(pointer: coarse)').matches ? '<div class="hint">Boş alana iki kez dokun ya da alttan bir araç seç.</div>' : '<div class="hint">Boş alana çift tıkla ya da <kbd>' + esc(keyFor('N')) + '</kbd> ile not ekle.<br>Resmi sürükleyip bırak, <kbd>' + esc(keyFor('B')) + '</kbd> ile kafanı boşalt.</div>');
}

function swing(id, v) {
  if (card(id)?.kind === 'section') return;
  const target = Math.max(-14, Math.min(14, v * 10));
  tilt[id] = (tilt[id] || 0) * 0.45 + target * 0.55;
  applyTilt(id);
  clearTimeout(tiltTimers[id]);
  tiltTimers[id] = setTimeout(() => { tilt[id] = 0; applyTilt(id); }, 110);
}
function applyTilt(id) {
  const el = cardEls.get(id); if (!el) return;
  const a = tilt[id] || 0, lifted = (S.drag?.id === id && S.drag.moved) || Math.abs(a) > 0.5;
  el.classList.toggle('lifted', lifted);
  el.style.transform = `rotate(${a.toFixed(2)}deg)${lifted ? ' scale(1.03)' : ''}`;
}

const put = (el, k, v) => { if (el.style[k] !== v) el.style[k] = v; };
function updateCard(el, c, i) {
  // Only what is given: measuring a card here, between writing one and the
  // next, would have the browser lay out the whole canvas for each of them.
  const boxed = c.image || BOXED.has(c.kind) || c.kind === 'doc', d = disp[c.id], r = boxed ? rectOf(c) : S.drag?.id === c.id && S.drag.moved ? S.drag : d || c;
  put(el, 'left', r.x + 'px'); put(el, 'top', r.y + 'px');
  if (c.kind === 'draw') { el.style.width = c.w + 'px'; el.style.height = c.h + 'px'; } else if (c.image || BOXED.has(c.kind)) { el.style.width = r.w + 'px'; el.style.height = r.h + 'px'; } else if (c.kind === 'doc') { const rz = S.resize?.id === c.id; el.style.setProperty('--w', rz ? r.w : c.w || SPEC_DEF.w); el.style.setProperty('--h', rz ? r.h : c.h || SPEC_DEF.h); el.style.width = el.style.height = el.style.minHeight = ''; } else { el.style.width = ''; el.style.height = ''; }
  el.style.zIndex = i + 1;
  el.hidden = !!c.hidden;
  const editing = S.editing === c.id;
  const routeIdx = S.board.route.indexOf(c.id);
  const lockedBy = c.owner && c.owner !== S.me ? c.owner : '';
  const cls = ['card', c.image ? 'imageCard' : c.cols ? 'kanban' : c.kind === 'calendar' ? 'calendar' : c.kind === 'section' ? 'section s' + c.color : c.kind === 'shape' ? 'shape' : c.kind === 'doc' ? 'doc dc' + (c.color || 0) : c.kind === 'file' ? 'fileCard' : c.kind === 'player' ? 'playerCard' : c.kind === 'draw' ? 'drawCard' : c.kind === 'mermaid' ? 'dgCard' : c.kind === 'code' ? 'codeCard' : c.kind === 'link' ? 'linkCard' : c.kind === 'chat' ? 'chatCard' : ['embed', 'video', 'pdf'].includes(c.kind) ? 'mediaCard ' + c.kind : c.kind === 'pin' ? 'pinCard' : 'stickyNote c' + c.color, editing && 'editing', (S.sel === c.id || S.multi.has(c.id)) && 'sel', lockedBy && 'locked',
    c.locked && 'pinned', c.kind === 'pin' && c.comments?.length && !openCms(c) && 'pinDone', c.finished && 'finished', routeIdx >= 0 && 'inRoute',
    S.focus && S.board.route[S.focus.i] === c.id && 'current', el.classList.contains('lifted') && 'lifted'].filter(Boolean).join(' ');
  if (el.className !== cls) el.className = cls;
  if (lockedBy) el.style.setProperty('--lock', peerColor(lockedBy)); else el.style.removeProperty('--lock');

  const handles = S.sel === c.id && (c.image || c.kind === 'doc' || BOXED.has(c.kind)) && !c.locked && S.editing !== c.id ? 'sel' : '';
  if ((c.cols && S.kb.drag?.card === c.id) || (c.kind && S.cal.drag?.card === c.id)) return; // keep the DOM still while an item is dragged
  const kbState = c.cols ? [c.live, S.kb.input?.card === c.id && S.kb.input.col, S.kb.edit?.card === c.id && S.kb.edit.item, c.cols] : 0;
  const calState = c.kind === 'calendar' ? [S.cal.month[c.id], S.cal.week[c.id], c.view, c.hours, S.cal.input?.card === c.id && [S.cal.input.date, S.cal.input.time], S.cal.edit?.card === c.id && S.cal.edit.item, c.cal, today(),
    S.board.cards.filter(x => x.due).map(x => [x.id, x.title, x.due, x.color, x.finished]), S.board.wins?.[S.name]] : 0;
  const vote = S.board.vote, social = [c.stamps, vote && [vote.open, vote.marks.filter(v => v.card === c.id).map(v => v.who), vote.marks.filter(v => v.who === S.name).length]], cms = c.comments?.map(k => k.done ? 1 : 0).join('');
  const key = JSON.stringify([kbState, calState, social, cms, c.gif, c.blocks, c.kind, c.due, c.title, c.body, c.tasks, c.done, c.color, c.energy, c.minutes, c.finished, c.author, hhmm(c.time), routeIdx, lockedBy && S.board.people[lockedBy]?.name, c.image, c.comp, c.locked, c.file, c.noSee, handles]);
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  paintCard(el, c, lockedBy, handles, routeIdx);
  const soc = socialHTML(c) + noSeeBadge(c); if (soc) el.insertAdjacentHTML('beforeend', soc);
}
function paintCard(el, c, lockedBy, handles, routeIdx) {
  if (c.kind === 'file') { el.innerHTML = fileCardHTML(c); return; }
  if (c.kind === 'draw') { el.innerHTML = drawCardHTML(c); return; }
  if (c.kind === 'pin') { el.innerHTML = pinCardHTML(c); return; }
  if (c.kind === 'section') { el.innerHTML = `<div class="secTitle" title="Çift tıkla: adını değiştir">${esc(c.title)}</div>${handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''}`; return; }
  if (c.kind === 'shape') { el.innerHTML = shapeHTML(c, handles); return; }
  if (c.kind === 'doc') { el.innerHTML = docHTML(c, lockedBy) + (handles ? ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''); return; }
  if (c.cols) { renderKanban(el, c, lockedBy); return; }
  if (c.kind === 'calendar') { renderCalendar(el, c, lockedBy); return; }
  if (c.image) {
    el.innerHTML = `<img src="${esc(c.image)}" alt="${esc(c.title)}" draggable="false">${c.credit ? `<small class="imgCredit" title="${esc(c.title)}">${esc(c.credit)}</small>` : ''}${handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''}`;
    return;
  }
  const chips = [];
  if (c.finished) chips.push('<span class="chip done">✓ Bitti</span>');
  if (c.energy) chips.push(`<span class="chip en" title="${ENERGY[c.energy]} enerji">${'⚡'.repeat(c.energy)}</span>`);
  if (c.minutes) chips.push(`<span class="chip">${c.minutes} dk</span>`);
  if (c.due) chips.push(`<span class="chip due${c.due < today() && !c.finished ? ' late' : ''}" title="Son tarih: ${esc(longDate(c.due))}">📅 ${esc(shortDate(c.due))}</span>`);
  if (lockedBy) chips.push(`<span class="chip lockc">✎ ${esc(S.board.people[lockedBy]?.name || '')}</span>`);
  let body = '', progress = '';
  if (c.tasks) {
    const ls = lines(c), done = ls.filter((_, j) => c.done[j]).length;
    body = ls.map((t, j) => `<label><input type="checkbox" data-i="${j}" ${c.done[j] ? 'checked' : ''} ${lockedBy ? 'disabled' : ''}>${c.done[j] ? `<s>${esc(t)}</s>` : `<span>${esc(t)}</span>`}</label>`).join('');
    if (ls.length) progress = `<div class="progress" title="${done}/${ls.length}"><i style="width:${(done / ls.length) * 100}%"></i></div>`;
  } else body = esc(c.body);
  const who = lockedBy ? S.board.people[lockedBy]?.name + ' düzenliyor…' : (c.author || 'Biri') + (c.time ? ' · ' + hhmm(c.time) : '');
  el.innerHTML = `<div class="postHandle">${c.comp ? '<span class="compMark" title="Bileşen kopyası">◆</span>' : ''}<span>${c.tasks ? 'GÖREVLER' : 'NOT'}</span>${chips.join('')}<span class="grow"></span>
      ${routeIdx >= 0 ? `<span class="rBadge" title="Odak rotasında ${routeIdx + 1}. adım">${routeIdx + 1}</span>` : ''}
      <button class="pEdit" title="${c.locked ? 'Katman kilitli' : 'Düzenle'}" ${lockedBy || c.locked ? 'disabled' : ''}>${lockedBy || c.locked ? I.lock : I.pen}</button></div>
    <div class="noteContent">${c.gif ? `<img class="noteGif" src="${esc(c.gif)}" alt="GIF" draggable="false" loading="lazy">` : ''}<h3>${esc(c.title)}</h3>${body}</div>${progress}
    <div class="postFoot"><span class="pic">${esc(initials(lockedBy ? S.board.people[lockedBy]?.name : c.author))}</span><span>${esc(who)}</span></div>`;
}

/* ---------- editor (pursae edit card) ---------- */

let edState = null;
const CLOCK_ICO = '<svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M10 3h4"/></svg>';
function renderEditor() {
  const ov = $('#editor');
  const c = S.editing && card(S.editing);
  if (!c || c.image || c.cols || (c.kind && c.kind !== 'doc')) { if (!ov.hidden) closeEditor(); return; }
  if (c.kind === 'doc') { renderDocEditor(c); return; }
  if (edState?.id === c.id) { syncEditor(c); return; }
  edState = { id: c.id, tasks: c.tasks, rows: c.tasks ? lines(c).map((t, i) => ({ t, d: !!c.done[i] })) : null, confirm: false };
  if (edState.rows && !edState.rows.length) edState.rows.push({ t: '', d: false });
  ov.hidden = false;
  ov.innerHTML = `<div class="editNote" role="dialog" aria-label="Kartı düzenle">
    <div class="eHead">${I.lock}<span>Düzenleme kilidi sende</span><button data-a="close" title="Bitir (Esc)" aria-label="Bitir">${I.x}</button></div>
    <input class="eTitle" aria-label="Kart başlığı" maxlength="80" value="${esc(c.title)}">
    <div class="eGif"></div>
    <div class="eBodyWrap"></div>
    <div class="eMeta"><button class="gifPick" data-a="gif" title="GIF ekle">GIF</button><span class="enLbl">Enerji</span>${[1, 2, 3].map(e => `<button class="en" data-energy="${e}" title="${ENERGY[e]} enerji">${'⚡'.repeat(e)}</button>`).join('')}
      <span class="grow"></span><label class="mChip" title="Son tarih: takvim planlayıcıda da görünür">${I.cal}<input type="date" class="eDue" value="${c.due || ''}" aria-label="Son tarih"></label><label class="mChip" title="Tahmini süre (dakika)">${I.clock || CLOCK_ICO}<input type="number" class="eMin" min="0" max="600" step="5" placeholder="dk" value="${c.minutes || ''}" aria-label="Tahmini süre (dakika)"></label></div>
    <div class="eFoot"></div></div>`;
  buildBody(c); buildFoot(); syncEditor(c); editorGif(c);
  const t = $('.eTitle', ov);
  requestAnimationFrame(() => { if (/^Yeni /.test(c.title)) { t.focus(); t.select(); } else ($('textarea', ov) || $('.tText', ov) || t).focus(); });
  t.addEventListener('input', write);
  t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ($('textarea', ov) || $('.tText', ov))?.focus(); } });
  $('.eDue', ov).addEventListener('change', e => send({ type: 'write', id: c.id, data: { due: e.target.value || '' } }));
  $('.eMin', ov).addEventListener('change', e => send({ type: 'write', id: c.id, data: { minutes: Math.max(0, Math.round(+e.target.value || 0)) } }));
}
function buildBody(c) {
  const box = $('#editor .eBodyWrap');
  if (!edState.tasks) {
    box.innerHTML = `<textarea rows="7" placeholder="Notunu yaz…" aria-label="Not">${esc(c.body)}</textarea>`;
    $('textarea', box).addEventListener('input', write);
    return;
  }
  box.innerHTML = `<div class="taskEdit">${edState.rows.map((r, i) => `<div class="tRow"><input type="checkbox" data-i="${i}" ${r.d ? 'checked' : ''} aria-label="Tamamlandı"><input class="tText" data-i="${i}" value="${esc(r.t)}" placeholder="Görev yaz…" aria-label="Görev ${i + 1}"><button data-rm="${i}" title="Görevi kaldır" aria-label="Görevi kaldır">${I.x}</button></div>`).join('')}</div>
    <button class="addTask" data-a="add">${I.plus}Görev ekle</button>`;
}
function buildFoot() {
  const f = $('#editor .eFoot'), c = card(edState.id);
  f.innerHTML = edState.confirm
    ? `<span>Kart silinsin mi?</span><span class="grow"></span><button data-a="cancel">İptal</button><button data-a="delete" class="finishNote" style="background:#c0392b!important">Kartı sil</button>`
    : `<button data-a="ask" title="Sil" aria-label="Kartı sil">${I.trash}</button><div class="paints">${COLORS.map((n, i) => `<button class="paint" data-color="${i}" style="background:var(--c${i})" aria-label="${n}" title="${n}">${c?.color === i ? I.check : ''}</button>`).join('')}</div><span class="grow"></span><button class="finishNote" data-a="close">Bitti</button>`;
}
function editorGif(c) {
  const box = $('#editor .eGif'); if (!box) return;
  box.innerHTML = c.gif ? `<img src="${esc(c.gif)}" alt="GIF"><button data-a="gifoff" title="GIF'i kaldır" aria-label="GIF'i kaldır">${I.x}</button>` : '';
  box.dataset.src = c.gif || '';
}
function syncEditor(c) {
  const ov = $('#editor');
  if ($('.eGif', ov) && $('.eGif', ov).dataset.src !== (c.gif || '')) editorGif(c);
  $('.editNote', ov).style.background = `var(--c${c.color})`;
  $$('.en', ov).forEach(b => b.classList.toggle('on', +b.dataset.energy === c.energy));
  $$('.paint', ov).forEach(b => b.innerHTML = +b.dataset.color === c.color ? I.check : '');
}
let writeT;
function editorData() {
  const ov = $('#editor'), d = { title: $('.eTitle', ov).value };
  if (edState.doc) { d.blocks = edState.blocks; return d; }
  if (edState.tasks) { d.body = edState.rows.map(r => r.t).join('\n'); d.done = edState.rows.map(r => r.d); }
  else d.body = $('textarea', ov).value;
  return d;
}
// Send while typing about 30 times a second; the trailing send makes sure the last letter arrives.
let writeAt = 0;
function write() {
  const go = () => { writeAt = performance.now(); writeT = 0; if (edState) send({ type: 'write', id: edState.id, data: editorData() }); };
  const wait = SEND_MS - (performance.now() - writeAt);
  if (wait <= 0) { clearTimeout(writeT); go(); } else if (!writeT) writeT = setTimeout(go, wait);
}
function closeEditor() { $('#editor').hidden = true; $('#editor').innerHTML = ''; edState = null; }
$('#editor').addEventListener('input', e => {
  const i = e.target.dataset.i; if (i == null || !edState?.rows) return;
  if (e.target.type === 'checkbox') edState.rows[+i].d = e.target.checked; else edState.rows[+i].t = e.target.value;
  write();
});
$('#editor').addEventListener('keydown', e => {
  if (!e.target.classList.contains('tText')) return;
  const i = +e.target.dataset.i;
  if (e.key === 'Enter') {
    e.preventDefault();
    edState.rows.splice(i + 1, 0, { t: '', d: false }); buildBody(card(edState.id)); write();
    $$('#editor .tText')[i + 1]?.focus();
  } else if (e.key === 'Backspace' && !e.target.value && edState.rows.length > 1) {
    e.preventDefault();
    edState.rows.splice(i, 1); buildBody(card(edState.id)); write();
    $$('#editor .tText')[Math.max(0, i - 1)]?.focus();
  }
});
$('#editor').addEventListener('click', e => {
  if (e.target.id === 'editor') { stopEditing(); return; }
  const b = e.target.closest('button'); if (!b || !edState) return;
  const id = edState.id;
  if (b.dataset.color) { send({ type: 'write', id, data: { color: +b.dataset.color } }); S.lastColor = +b.dataset.color; }
  if (b.dataset.energy) { const v = +b.dataset.energy; send({ type: 'write', id, data: { energy: card(id)?.energy === v ? 0 : v } }); }
  if (b.dataset.rm) { edState.rows.splice(+b.dataset.rm, 1); if (!edState.rows.length) edState.rows.push({ t: '', d: false }); buildBody(card(id)); write(); }
  const a = b.dataset.a;
  if (a === 'add') { edState.rows.push({ t: '', d: false }); buildBody(card(id)); write(); $$('#editor .tText').at(-1)?.focus(); }
  if (a === 'close') stopEditing();
  if (a === 'ask') { edState.confirm = true; buildFoot(); }
  if (a === 'cancel') { edState.confirm = false; buildFoot(); }
  if (a === 'delete') { send({ type: 'delete', id }); S.editing = null; S.sel = null; closeEditor(); }
});
function startEditing(id) {
  const c = card(id); if (!c || c.image || c.cols || (c.kind && c.kind !== 'doc')) return;
  if (c.kind === 'doc' && c.owner === S.me) { S.released = null; S.editing = id; renderEditor(); return; }
  if (c.locked) { toast('Katman kilitli: önce kilidi aç'); return; }
  if (c.owner && c.owner !== S.me) { toast(`${S.board.people[c.owner]?.name || 'Biri'} bu kartı düzenliyor`); return; }
  S.sel = id; S.released = null; send({ type: 'edit', id });
}
function stopEditing() {
  if (!S.editing) return;
  if (edState?.id === S.editing) { clearTimeout(writeT); writeT = 0; send({ type: 'write', id: S.editing, data: editorData() }); }
  send({ type: 'release', id: S.editing });
  S.released = S.editing; S.editing = null;
  closeEditor(); stage.focus();
}

/* ---------- context bar (FigJam's floating toolbar) ---------- */

function renderCtx() {
  const bar = $('#ctx');
  const c = S.sel && card(S.sel);
  const writing = !!c && c.kind === 'doc' && S.editing === c.id; // a document is written in place: its toolbar stays
  if (!c || (S.editing && !writing) || S.focus || S.drag?.moved || S.resize || !S.board) { bar.hidden = true; return; }
  if (!cardEls.get(c.id)) { bar.hidden = true; return; }
  const r = rectOf(c), left = S.view.x + r.x * S.view.z, top = S.view.y + r.y * S.view.z;
  if (left > innerWidth || top > innerHeight || left + r.w * S.view.z < 0 || top + Math.max(r.h, cardEls.get(c.id).offsetHeight) * S.view.z < 0) { bar.hidden = true; return; } // out of sight
  const sx = S.view.x + (r.x + r.w / 2) * S.view.z, sy = S.view.y + r.y * S.view.z - (growsShape(c) ? 40 : 16); // over the "+" above a shape
  const key = JSON.stringify([c.layout, openCms(c), c.id, c.color, c.energy, c.locked, c.hidden, c.comp, c.finished, S.board.route.includes(c.id), S.ctxPop, c.owner, c.tasks, writing]);
  if (bar.dataset.key !== key) {
    bar.dataset.key = key;
    const inRoute = S.board.route.includes(c.id);
    const busy = c.owner && c.owner !== S.me;
    const common = `<button data-c="route" class="${inRoute ? 'on' : ''}" title="${inRoute ? 'Rotadan çıkar' : 'Odak rotasına ekle'}">${I.route}</button>
      <button data-c="lock" class="${c.locked ? 'on' : ''}" title="${c.locked ? 'Kilidi aç' : 'Kilitle (taşınmaz, düzenlenmez)'}">${c.locked ? I.lock : I.unlock}</button>
      <button data-c="hide" title="Gizle (Katmanlar'dan geri açılır)">${I.eyeOff}</button>
      <span class="sep"></span>`;
    bar.innerHTML = c.image || c.cols || (c.kind && c.kind !== 'doc')
      ? `${c.kind === 'section' ? `<button class="dotBtn" data-c="colors" title="Renk"><i style="background:var(--c${c.color})"></i></button><button data-c="rename" title="Adını değiştir">${I.pen}</button><button data-c="flow" class="${c.layout ? 'on' : ''}" title="Otomatik düzen (⇧A)">${FLOW_I[c.layout || 'grid']}</button><button class="pubBtn" data-c="publish" title="Web sayfası olarak yayınla">Yayınla</button><span class="sep"></span>` : ''}${c.kind === 'shape' ? shapeCtxHTML(c) : ''}${c.kind === 'link' ? `<button data-c="openLink" title="Bağlantıyı aç">${I.openLink}</button><button data-c="rename" title="Adını değiştir">${I.pen}</button><span class="sep"></span>` : ''}${c.kind === 'mermaid' || c.kind === 'code' ? `<button data-c="edit" title="Düzenle (Enter)" ${c.locked || busy ? 'disabled' : ''}>${I.pen}</button><span class="sep"></span>` : ''}<button data-c="stamp" title="Damga bas">${I.smile}</button><button data-c="comment" title="Yorumlar">${I.bubble}${openCms(c) ? `<b class="cmN">${openCms(c)}</b>` : ''}</button>${common}${c.image ? `<button data-c="alt" title="Resim adı / alternatif metin">Alt metin</button><button data-c="open" title="Resmi yeni sekmede aç">${I.image}</button><span class="sep"></span>` : ''}<button data-c="del" title="Sil" ${c.locked || busy ? 'disabled' : ''}>${I.trash}</button>`
      : `${c.kind === 'doc' ? `<button data-c="docFull" title="Tam ekran aç">${I.expand}</button><span class="sep"></span>` : ''}<button class="dotBtn" data-c="colors" title="Renk"><i style="background:${c.kind === 'doc' ? docSwatch(c.color) : `var(--c${c.color})`}"></i></button>
        <button data-c="energy" title="Enerji: ${ENERGY[c.energy] || 'yok'} (tıkla: değiştir)"><span class="enIco">${I.bolt}${c.energy ? `<b>${c.energy}</b>` : ''}</span></button>
        <button data-c="finish" class="${c.finished ? 'on' : ''}" title="${c.finished ? 'Yeniden aç' : 'Bitti olarak işaretle'}">${I.check}</button>
        <span class="sep"></span>${common}
        <button data-c="stamp" title="Damga bas">${I.smile}</button>
        <button data-c="comment" title="Yorumlar (@ ile kişi an)">${I.bubble}${openCms(c) ? `<b class="cmN">${openCms(c)}</b>` : ''}</button>
        <button data-c="split" title="Küçük adımlara böl (X)">${I.scissors}</button>
        <button data-c="comp" class="${c.comp ? 'on' : ''}" title="${c.comp ? 'Bileşen kopyası' : 'Bileşen yap'}">${I.comp}${c.comp ? ' ▾' : ''}</button>
        <button data-c="edit" class="${writing ? 'on' : ''}" title="${writing ? 'Bitir (Esc)' : 'Düzenle (Enter)'}" ${c.locked || busy ? 'disabled' : ''}>${I.pen}</button>
        <button data-c="del" title="Sil (Delete)" ${c.locked || busy ? 'disabled' : ''}>${I.trash}</button>
        ${S.ctxPop === 'colorsX' ? `<div class="ctxPop">${COLORS.map((n, i) => `<button data-color="${i}" class="${c.color === i ? 'on' : ''}" style="background:var(--c${i})" title="${n}" aria-label="${n}"></button>`).join('')}</div>` : ''}
        ${S.ctxPop === 'comp' && c.comp ? `<div class="ctxPop" style="flex-direction:column;border-radius:10px;left:auto;right:60px"><button data-c="compApply" style="width:auto;height:auto;border-radius:6px;padding:6px 10px;color:#eee">Bileşene uygula (tüm kopyalar)</button><button data-c="detach" style="width:auto;height:auto;border-radius:6px;padding:6px 10px;color:#eee">Bileşenden ayır</button></div>` : ''}`;
  }
  // popovers shared by every kind of card
  bar.querySelector('.ctxPop.shared')?.remove();
  if (S.ctxPop === 'colors' && c.kind === 'shape') bar.insertAdjacentHTML('beforeend', shapeColorPop(c));
  else if (S.ctxPop === 'shapeKind' && c.kind === 'shape') bar.insertAdjacentHTML('beforeend', shapeKindPop(c));
  else if (S.ctxPop === 'colors' && c.kind === 'doc') bar.insertAdjacentHTML('beforeend', `<div class="ctxPop shared">${['Renksiz', ...COLORS].map((n, i) => `<button data-color="${i}" class="${(c.color || 0) === i ? 'on' : ''}" style="background:${docSwatch(i)}" title="${n}" aria-label="${n}"></button>`).join('')}</div>`);
  else if (S.ctxPop === 'colors') bar.insertAdjacentHTML('beforeend', `<div class="ctxPop shared">${COLORS.map((n, i) => `<button data-color="${i}" class="${c.color === i ? 'on' : ''}" style="background:var(--c${i})" title="${n}" aria-label="${n}"></button>`).join('')}</div>`);
  if (S.ctxPop === 'flow') bar.insertAdjacentHTML('beforeend', flowPop(c));
  if (S.ctxPop === 'stamp') bar.insertAdjacentHTML('beforeend', `<div class="ctxPop shared stamps">${STAMPS.map(e => `<button data-stampc="${e}" title="${e} bas / kaldır">${e}</button>`).join('')}</div>`);
  bar.hidden = false;
  const w = bar.offsetWidth;
  bar.style.left = Math.min(innerWidth - w / 2 - 8, Math.max(w / 2 + 8, sx)) + 'px';
  bar.style.top = Math.max(bar.offsetHeight + 64, sy) + 'px';
}
$('#ctx').addEventListener('pointerdown', e => e.stopPropagation());
$('#ctx').addEventListener('mousedown', e => { if (S.editing) e.preventDefault(); }); // the caret stays in the document
const ENDS_WRITING = new Set(['edit', 'lock', 'hide', 'split', 'comp', 'del']); // these need the text saved and the lease given back
$('#ctx').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const c = card(S.sel); if (!c) return;
  if (b.dataset.color) { if (!c.kind) S.lastColor = +b.dataset.color; quickWrite(c, { color: +b.dataset.color }); S.ctxPop = ''; bar0().dataset.key = ''; renderCtx(); return; }
  if (b.dataset.stampc) { send({ type: 'stamp', id: c.id, name: b.dataset.stampc }); S.ctxPop = ''; bar0().dataset.key = ''; renderCtx(); return; }
  const a = b.dataset.c;
  if (S.editing === c.id && ENDS_WRITING.has(a)) { stopEditing(); if (a === 'edit') { renderCtx(); return; } }
  if (a === 'publish') { publishModal(c); return; }
  if (a === 'docFull') { openDocFull(c.id); return; }
  if (a === 'openLink') { openLink(c); return; }
  if (a === 'rename') { c.kind === 'shape' ? editShapeText(c) : c.kind === 'link' ? askText('Bağlantı adı', c.title, v => send({ type: 'rename', id: c.id, name: v })) : renameSection(c); return; }
  if (b.dataset.skind) { send({ type: 'shapeKind', id: c.id, item: b.dataset.skind }); S.ctxPop = ''; bar0().dataset.key = ''; renderCtx(); return; }
  if (a === 'shapeKind') { S.ctxPop = S.ctxPop === a ? '' : a; renderCtx(); return; }
  if (a === 'comment') { openComments(c); return; }
  if (a === 'split') { breakDown(c); return; }
  if (b.dataset.flow) { S.ctxPop = ''; setFlow(c, b.dataset.flow); bar0().dataset.key = ''; renderCtx(); return; }
  if (a === 'colors' || a === 'stamp' || a === 'flow' || (a === 'comp' && c.comp)) { S.ctxPop = S.ctxPop === a ? '' : a; renderCtx(); return; }
  S.ctxPop = '';
  if (a === 'energy') quickWrite(c, { energy: ((c.energy || 0) + 1) % 4 });
  if (a === 'finish') { send({ type: 'finish', id: c.id }); if (!c.finished) { const r = b.getBoundingClientRect(); burst(r.x + r.width / 2, r.y); } }
  if (a === 'route') { const r = [...S.board.route], i = r.indexOf(c.id); i >= 0 ? r.splice(i, 1) : r.push(c.id); send({ type: 'route', route: r }); }
  if (a === 'lock') send({ type: 'lock', id: c.id });
  if (a === 'hide') { send({ type: 'hide', id: c.id }); S.sel = null; toast('Gizlendi. Katmanlar panelinden geri açabilirsin.'); }
  if (a === 'comp' && !c.comp) makeComponent(c);
  if (a === 'compApply') { send({ type: 'compApply', id: c.id }); toast('Bileşen ve tüm kopyaları güncellendi'); }
  if (a === 'detach') send({ type: 'detach', id: c.id });
  if (a === 'edit') startEditing(c.id);
  if (a === 'del') deleteCard(c);
  if (a === 'open') window.open(c.image, '_blank', 'noopener');
  if (a === 'alt') altText(c);
  renderCtx();
});
const bar0 = () => $('#ctx');
// A change outside the editor still needs the lease: take it, write, give it back.
function quickWrite(c, data) {
  if (c.locked) { toast('Katman kilitli'); return; }
  if (c.owner && c.owner !== S.me) { toast('Bu kart şu an düzenleniyor'); return; }
  const had = c.owner === S.me;
  if (!had) { send({ type: 'edit', id: c.id }); S.released = c.id; }
  send({ type: 'write', id: c.id, data });
  if (!had) send({ type: 'release', id: c.id });
}
function deleteCard(c) {
  if (!c) return;
  if (c.locked) { toast('Katman kilitli'); return; }
  if (c.owner && c.owner !== S.me) { toast('Bu kart şu an düzenleniyor'); return; }
  send({ type: 'edit', id: c.id }); send({ type: 'delete', id: c.id });
  S.sel = null; renderCtx();
}
function altText(c) {
  modal(`<h2>Resim adı</h2><p>Katmanlarda ve ekran okuyucularda bu ad görünür.</p><input type="text" id="altIn" maxlength="80" value="${esc(c.title)}"><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok">Kaydet</button></div>`, () => {
    const v = $('#altIn').value.trim(); if (v) quickWrite(c, { title: v });
  });
  $('#altIn').focus(); $('#altIn').select();
  $('#altIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="ok"]').click(); });
}

/* ---------- links & route ---------- */

function anchor(r, tx, ty) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, dx = tx - cx, dy = ty - cy;
  if (!dx && !dy) return { x: cx, y: cy };
  const s = Math.min(Math.abs((r.w / 2 + 6) / (dx || 1e-9)), Math.abs((r.h / 2 + 6) / (dy || 1e-9)));
  return { x: cx + dx * s, y: cy + dy * s };
}
function curve(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, k = 0.25;
  return `M${a.x} ${a.y} C${a.x + dx * k - dy * 0.08} ${a.y + dy * k + dx * 0.08} ${b.x - dx * k - dy * 0.08} ${b.y - dy * k + dx * 0.08} ${b.x} ${b.y}`;
}
function renderLinks() {
  const b = S.board; if (!b) return;
  let html = '';
  for (const l of b.links) {
    const A = card(l.from), B = card(l.to); if (!A || !B || A.hidden || B.hidden) continue;
    const ra = rectOf(A), rb = rectOf(B);
    const d = linkPath(l.style, ra, rb);
    html += `<path class="linkHit" data-link="${l.id}" d="${d}"/><path class="link${l.style === 'line' ? ' noHead' : ''}${S.selLink === l.id ? ' sel' : ''}" d="${d}"/>`;
  }
  if (renderLinks.last !== html || !$('#linkLayer').firstChild) $('#linkLayer').innerHTML = renderLinks.last = html;
  const pts = b.route.map(card).filter(c => c && !c.hidden).map(c => { const r = rectOf(c); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; });
  const route = pts.length > 1 ? `<path class="routeLine" d="M${pts.map(p => `${p.x} ${p.y}`).join(' L')}"/>` : '';
  if (renderLinks.route !== route || !$('#routeLayer').firstChild) $('#routeLayer').innerHTML = renderLinks.route = route;
}
// Everyone here once: tabs and devices of one person share a key from the
// server. The row stands for the tab in the voice chat, else the one moved last.
const lastPtr = new Map(); // key → the tab whose cursor moved last
function persons() {
  const by = new Map(), all = S.board?.people || {}, score = ([id, p]) => id === S.me ? 9 : p.voice ? 4 : lastPtr.get(p.key) === id ? 2 : p.x != null ? 1 : 0;
  for (const e of Object.entries(all)) { const k = e[1].key || e[0]; by.has(k) ? by.get(k).push(e) : by.set(k, [e]); }
  return [...by.values()].map(tabs => {
    const [id, p] = tabs.reduce((a, b) => score(b) > score(a) ? b : a), v = tabs.find(([, q]) => q.voice)?.[1], f = p.focus ? p : tabs.find(([, q]) => q.focus)?.[1];
    return [id, tabs.length < 2 ? p : { ...p, voice: !!v, room: v?.room, muted: !!v?.muted, focus: f?.focus, until: f?.until }];
  }).sort(([a], [b]) => (b === S.me) - (a === S.me));
}
// your own other tab has no cursor here, and nobody has two
const spareCursor = (id, p) => !!p.key && id !== S.me && (p.key === S.board.people[S.me]?.key || (lastPtr.get(p.key) ?? id) !== id && !!S.board.people[lastPtr.get(p.key)]);
// FigJam-style: up to three overlapping avatars, "+N" for the rest, and a
// chevron that opens the full list with names.
const MAX_FACES = 3;
// an account's photo when it has one (Google photos need no-referrer), else initials
const AI_BOT = '<svg viewBox="0 0 20 20" class="aiBot" aria-hidden="true"><path fill-rule="evenodd" d="M10 1.3a1.3 1.3 0 0 1 .7 2.4V5H14a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3h3.3V3.7A1.3 1.3 0 0 1 10 1.3ZM7.4 9a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8Zm5.2 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8ZM7.3 13.3v1.3h5.4v-1.3ZM.8 9.3h1.4v4.2H.8Zm17 0h1.4v4.2h-1.4Z"/></svg>'; // someone's AI, see ai.js; the robot Pursae uses for "Connect AI"
const peerFace = p => p.ai ? AI_BOT : p.avatar ? `<img src="${esc(p.avatar)}" alt="" referrerpolicy="no-referrer" data-ini="${esc(initials(p.name))}">` : esc(initials(p.name));
document.addEventListener('error', e => { const f = e.target; if (f.tagName === 'IMG' && f.dataset.ini) f.replaceWith(f.dataset.ini); }, true);
// watching their screen, in whichever tab of theirs (follow.js)
const watching = (id, p) => !!S.follow && (id === S.follow || !!p.key && p.key === S.board.people[S.follow]?.key);
function renderPeers() {
  const ppl = persons();
  const extra = ppl.length - MAX_FACES;
  const face = ([id, p]) => `<span data-pid="${id}" class="peer${id === S.me ? ' me' : ''}${p.focus ? ' focusing' : ''}${p.voice ? ' inVoice' : ''}${p.muted ? ' muted' : ''}${V_SPEAK.has(id) ? ' speaking' : ''}${watching(id, p) ? ' watched' : ''}" style="background:${PEER_COLORS[p.color % 8]}" title="${id === S.me ? `${esc(p.name)} (sen)` : watching(id, p) ? 'İzlemeyi bırak' : `${esc(p.name)} adlı kişiyi izle`}">${peerFace(p)}</span>`;
  const html = `<button class="faces" id="peopleBtn" aria-haspopup="true" aria-expanded="${!$('#peoplePop').hidden}" title="Bu canvastaki kişiler (${ppl.length})">
      ${ppl.slice(0, extra > 0 ? MAX_FACES - 1 : MAX_FACES).map(face).join('')}${extra > 0 ? `<span class="peer more">+${extra + 1}</span>` : ''}
      <span class="chev"><svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5"/></svg></span></button>`;
  if ($('#peers').dataset.html !== html) { $('#peers').innerHTML = html; $('#peers').dataset.html = html; }
  if (!$('#peoplePop').hidden) renderPeople();
}
function renderPeople() {
  const pop = $('#peoplePop'), c = current();
  const ppl = persons();
  const editing = id => S.board.cards.find(x => x.owner === id);
  pop.innerHTML = `<div class="ppHead">${ppl.filter(([, p]) => !p.ai).length === 1 ? 'Burada yalnızca sen varsın' : `Bu canvasta ${ppl.filter(([, p]) => !p.ai).length} kişi`}</div>
    <div class="ppList">${ppl.map(([id, p]) => {
      const e = editing(id);
      return `<button class="ppRow" data-pid="${id}" ${id === S.me ? '' : `title="${esc(p.name)} imlecine git"`}>
        <span class="peer${V_SPEAK.has(id) ? ' speaking' : ''}" data-pid="${id}" style="background:${PEER_COLORS[p.color % 8]}">${peerFace(p)}</span>
        <span class="ppName"><b>${esc(p.name)}${p.verified ? ' <span class="vf" title="Hesapla giriş yaptı">✓</span>' : ''}${id === S.me ? ' <i>(sen)</i>' : ''}</b><small>${p.focus && p.until > Date.now() ? `🎧 ${esc(p.focus)} · ${Math.ceil((p.until - Date.now()) / 60000)} dk` : e ? `✎ ${esc(e.title)} düzenliyor` : id === S.me ? (S.user ? 'Rengini değiştir' : 'Adını ve rengini değiştir') : 'Canvasta'}</small></span></button>`;
    }).join('')}</div>
    <div class="ppFoot">
      <button data-pp="lock">${I.lock}<span>${c?.locked ? 'Şifreyi değiştir ya da kaldır' : 'Bu canvasa şifre koy'}</span>${c?.locked ? '<em>Şifreli</em>' : ''}</button>
      <button data-pp="link">${I.dots}<span>Bağlantıyı kopyala</span></button>
      <button data-pp="account">👤<span>${S.user ? `Hesap: ${esc(S.user.name)} · davet et` : 'Giriş yap / hesap aç'}</span>${S.user ? '<em>✓</em>' : ''}</button></div>`;
}
function togglePeople(open = $('#peoplePop').hidden) {
  const pop = $('#peoplePop');
  pop.hidden = !open;
  $('#peopleBtn')?.setAttribute('aria-expanded', open);
  if (!open) return;
  renderPeople();
  const r = $('#peopleBtn').getBoundingClientRect();
  pop.style.top = r.bottom + 10 + 'px';
  pop.style.right = Math.max(8, innerWidth - r.right - 8) + 'px';
}
$('#peoplePop').addEventListener('click', e => {
  const row = e.target.closest('[data-pid]');
  if (row) {
    const id = row.dataset.pid, p = S.board.people[id];
    togglePeople(false);
    if (id === S.me) askName(false);
    else if (p?.x != null) animateView({ z: Math.max(S.view.z, 1), x: innerWidth / 2 - p.x * Math.max(S.view.z, 1), y: innerHeight / 2 - p.y * Math.max(S.view.z, 1) });
    else toast(`${p?.name || 'Bu kişi'} henüz imlecini canvasta gezdirmedi`);
    return;
  }
  const a = e.target.closest('[data-pp]')?.dataset.pp;
  if (a === 'lock') { togglePeople(false); lockCanvas(); }
  if (a === 'link') { navigator.clipboard?.writeText(location.href); toast('Bağlantı kopyalandı'); togglePeople(false); }
  if (a === 'account') { togglePeople(false); accountModal(); }
});
addEventListener('pointerdown', e => { if (!$('#peoplePop').hidden && !e.target.closest('#peoplePop, #peopleBtn')) togglePeople(false); }, true);

/* ---------- left panel: canvases, layers, components ---------- */

function renderSide() {
  const d = $('#side');
  d.hidden = !S.side;
  $('#sideBtn').classList.toggle('on', !!S.side);
  if (!S.side) return;
  $$('[data-stab]', d).forEach(b => b.classList.toggle('on', b.dataset.stab === S.side));
  const box = $('#sideBody');
  if (S.side === 'canvases') {
    box.innerHTML = `<div class="secHead"><span>Canvaslar</span><button class="icon" data-s="new" title="Yeni canvas" aria-label="Yeni canvas">${I.plus}</button></div>`
      + S.canvases.map(c => `<div class="row${c.id === S.canvas ? ' on' : ''}" data-go="${c.id}" role="button" tabindex="0">
        <span class="ico">${c.locked ? I.lock : I.grid}</span><span class="name">${esc(c.name)}</span>
        <span class="meta">${c.people ? `● ${c.people}` : c.cards || ''}</span>
        ${c.id === S.canvas ? `<button class="act keep" data-s="menu" title="Canvas ayarları" aria-label="Canvas ayarları">${I.dots}</button>` : ''}</div>`).join('');
  } else if (S.side === 'layers') {
    const cards = S.board ? [...S.board.cards].reverse() : []; // top layer first, as in Figma
    box.innerHTML = `<div class="secHead"><span>Katmanlar · ${cards.length}</span></div>` + (cards.length ? cards.map(c => `<div class="row${S.sel === c.id ? ' on' : ''}${c.hidden ? ' hiddenL' : ''}" data-layer="${c.id}" draggable="true">
        <span class="ico">${c.image ? I.image : c.cols ? I.kanban : c.kind === 'section' ? I.sec : c.kind === 'doc' ? I.doc : c.kind === 'shape' ? SHAPE_ICONS[c.shape] || SHAPE_ICONS.rect : c.kind ? I.cal : c.comp ? I.comp : c.tasks ? I.tasks : I.note}</span>
        ${c.image || c.cols || c.kind ? '' : `<i class="sw" style="background:var(--c${c.color})"></i>`}
        <span class="name">${esc(c.title)}</span>
        <button class="act${c.locked ? ' keep' : ''}" data-l="lock" title="${c.locked ? 'Kilidi aç' : 'Kilitle'}">${c.locked ? I.lock : I.unlock}</button>
        <button class="act${c.hidden ? ' keep' : ''}" data-l="hide" title="${c.hidden ? 'Göster' : 'Gizle'}">${c.hidden ? I.eyeOff : I.eye}</button></div>`).join('')
      + '<div class="empty">Sürükleyerek sırala: üstteki öğe öne çıkar.</div>'
      : '<div class="empty">Bu canvasta henüz öğe yok.</div>');
  } else {
    const sel = S.sel && card(S.sel);
    box.innerHTML = `<div class="secHead"><span>Bileşenler</span>${sel && !sel.image && !sel.cols && !sel.kind && !sel.comp ? '<button data-s="mk" style="font-size:12px;color:var(--accent)">Seçiliden yap</button>' : ''}</div>
      <div class="compGrid">${S.components.map(k => `<div class="compItem" draggable="true" data-comp="${k.id}" title="Tıkla ya da canvasa sürükle">
        <div class="thumb" style="background:var(--c${k.color})"><b>${esc(k.title)}</b>${esc(k.body.split('\n').slice(0, 5).map(l => (k.tasks ? '☐ ' : '') + l).join('\n'))}</div>
        <div class="cName"><span>${esc(k.name)}</span><button data-cr="${k.id}" title="Yeniden adlandır" aria-label="Yeniden adlandır">✎</button><button data-cd="${k.id}" title="Sil" aria-label="Bileşeni sil">✕</button></div></div>`).join('')}</div>
      <div class="empty">Bir kartı seçip ◆ ile bileşen yap. Kopyalardan birini değiştirip “Bileşene uygula” dersen tüm canvaslardaki kopyalar güncellenir.</div>`;
  }
}
function setSide(tab) { S.side = S.side === tab ? '' : tab; localStorage.side = S.side; renderSide(); }
$('#sideBtn').onclick = () => setSide(S.side || 'canvases');
$('#side').addEventListener('click', e => {
  const t = e.target.closest('[data-stab]'); if (t) { S.side = t.dataset.stab; localStorage.side = S.side; renderSide(); return; }
  const s = e.target.closest('[data-s]')?.dataset.s;
  if (s === 'new') { newCanvas(e.target.closest('[data-s]')); return; }
  if (s === 'menu') { const b = e.target.closest('[data-s]'); if ($('#tlMenu').hidden || $('#tlMenu').dataset.for !== 'canvas') canvasMenu(b); else $('#tlMenu').hidden = true; return; }
  if (s === 'mk') { makeComponent(card(S.sel)); return; }
  const go = e.target.closest('[data-go]'); if (go) { switchCanvas(go.dataset.go); return; }
  const l = e.target.closest('[data-l]'), row = e.target.closest('[data-layer]');
  if (l && row) { send({ type: l.dataset.l, id: row.dataset.layer }); return; }
  if (row) { const c = card(row.dataset.layer); if (c && !c.hidden) { S.sel = c.id; flyTo(c.id, S.view.z); render(); } return; }
  const cr = e.target.closest('[data-cr]'); if (cr) { const k = S.components.find(x => x.id === cr.dataset.cr); askText('Bileşen adı', k.name, v => send({ type: 'compRename', comp: k.id, name: v })); return; }
  const cd = e.target.closest('[data-cd]'); if (cd) { const k = S.components.find(x => x.id === cd.dataset.cd); confirmBox(`“${k.name}” bileşeni silinsin mi?`, 'Kopyalar canvasta kalır, yalnızca bileşen bağı kopar.', 'Sil', () => send({ type: 'compDelete', comp: k.id })); return; }
  const comp = e.target.closest('[data-comp]'); if (comp) { const c = roomFor(CARD_W, CARD_H); send({ type: 'instance', comp: comp.dataset.comp, x: Math.round(c.x - CARD_W / 2), y: Math.round(c.y - CARD_H / 2) }); }
});
$('#side').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.go) switchCanvas(e.target.dataset.go); });
// drag: layer reordering and components onto the canvas
let dragLayer = null;
$('#side').addEventListener('dragstart', e => {
  const comp = e.target.closest('[data-comp]');
  if (comp) { e.dataTransfer.setData('text/x-comp', comp.dataset.comp); e.dataTransfer.effectAllowed = 'copy'; return; }
  const row = e.target.closest('[data-layer]'); if (row) { dragLayer = row.dataset.layer; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-layer', dragLayer); }
});
$('#side').addEventListener('dragover', e => {
  const row = e.target.closest('[data-layer]'); if (!row || !dragLayer) return;
  e.preventDefault(); $$('#side .dragOver').forEach(x => x.classList.remove('dragOver')); row.classList.add('dragOver');
});
$('#side').addEventListener('drop', e => {
  const row = e.target.closest('[data-layer]'); if (!row || !dragLayer) return;
  e.preventDefault(); e.stopPropagation();
  const top = [...S.board.cards].reverse().map(c => c.id).filter(id => id !== dragLayer);
  top.splice(top.indexOf(row.dataset.layer), 0, dragLayer); // drop above the row
  send({ type: 'order', order: top.reverse() });
  dragLayer = null;
});
$('#side').addEventListener('dragend', () => { dragLayer = null; $$('#side .dragOver').forEach(x => x.classList.remove('dragOver')); });

// A new canvas opens at once, with a name of its own (two clicks on it change
// it): the small menu only asks what it opens with, and no window gets in the way.
function newCanvas(anchor) {
  const make = (kind, name) => { S.making = { kind, at: Date.now() }; send({ type: 'canvasCreate', name: freshName(tr(name), true, S.canvases.map(c => c.name)) }); };
  tlMenu(anchor, [{ ask: 'Yeni canvas ne ile açılsın?' },
    { label: 'Notlar ve kartlar', icon: TL_I.page, run: () => make('', 'Yeni canvas') },
    { label: 'Tasarım', icon: DESIGN_I, run: () => make('design', 'Yeni tasarım') },
    { label: 'Sunum', icon: TL_I.deck, run: () => make('deck', 'Yeni sunum') }]);
}
// its first look is there: the design or the slides chosen for it follow
function canvasMade() {
  const m = S.making; if (m?.id !== S.canvas) return;
  S.making = null;
  if (m.kind === 'design') addPage('design'); else if (m.kind === 'deck') addDeck();
}
// As FigJam: a dark menu next to the "…" button, not a dialog. What it offers
// follows the role: only the owner can lock or delete; others can leave.
function canvasMenu(anchor) {
  const c = current(); if (!c) return;
  anchor = anchor || $('#side [data-s="menu"]') || $('#tl.open [data-cvm]') || $('#canvasTitle');
  const owner = S.role === 'owner' || !S.role, edit = typeof canEditHere !== 'function' || canEditHere();
  tlMenu(anchor, [
    { label: 'Bağlantıyı kopyala', run: () => { navigator.clipboard?.writeText(location.href); toast('Bağlantı kopyalandı'); } },
    '-',
    edit && { label: 'Yeniden adlandır', run: () => renameCanvas() },
    owner && { label: c.locked ? 'Şifreyi değiştir ya da kaldır' : 'Şifre koy', run: () => lockCanvas() },
    edit && { label: 'Geçmiş: önceki haline dön', run: () => historyModal() },
    '-',
    { label: 'PNG olarak indir', run: () => exportPNG() },
    { label: 'PDF olarak kaydet', run: () => exportPNG(true) },
    { label: 'Görevleri Markdown olarak kopyala', run: () => copyMarkdown() },
    '-',
    owner
      ? { label: 'Canvası sil', danger: true, run: () => confirmBox(`“${c.name}” silinsin mi?`, `${c.cards} öğe kalıcı olarak silinir. Bu geri alınamaz.`, 'Kalıcı olarak sil', () => send({ type: 'canvasDelete', id: S.canvas })) }
      : { label: 'Listemden çıkar', danger: true, run: () => confirmBox(`“${c.name}” listenden çıkarılsın mı?`, 'Canvas silinmez; bağlantıyla yeniden açabilirsin.', 'Çıkar', () => send({ type: 'canvasLeave' })) },
  ].filter(Boolean));
}
// As FigJam: the name turns into a field right where it is; Enter or a click away saves, Esc cancels.
function renameCanvas() {
  const t = $('#tl.open .tlCv.here span') || $('#canvasTitle'), c = current(); // in the open panel, the row of the canvas
  if (!t || !c || t.querySelector('input')) return;
  const old = c.name || '', tip = t.getAttribute('title');
  t.removeAttribute('title');
  t.innerHTML = `<input class="titleEdit" maxlength="80" aria-label="Canvas adı" value="${esc(old)}">`;
  const i = t.querySelector('input'); i.focus(); i.select();
  let done = false;
  const end = save => { if (done) return; done = true; const v = i.value.trim(); t.textContent = save && v ? v : old; if (tip) t.setAttribute('title', tip); if (save && v && v !== old) send({ type: 'canvasRename', name: v }); tlPaint(); };
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); });
  i.addEventListener('blur', () => end(true));
  i.addEventListener('click', e => e.stopPropagation());
}
$('#canvasTitle').onclick = () => { if (!S.locked) renameCanvas(); };
function lockCanvas() {
  const c = current();
  modal(`<h2>${c.locked ? 'Şifreyi değiştir' : 'Şifre koy'}</h2>
    <p>Şifreli canvası yalnızca şifreyi bilenler açabilir. Şifre sunucuda hash'lenerek saklanır.${c.locked ? ' Şifre değişince diğerleri yeni şifreyi girmek zorunda kalır.' : ''}</p>
    <input type="password" id="pw1" placeholder="Yeni şifre" autocomplete="new-password"><input type="password" id="pw2" placeholder="Yeni şifre (tekrar)" autocomplete="new-password">
    <div class="err" id="pwErr"></div>
    <div class="mFoot">${c.locked ? '<button data-act="remove" style="color:#d93f3f">Şifreyi kaldır</button>' : ''}<span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="save" data-keep>Kaydet</button></div>`, act => {
    if (act === 'remove') { send({ type: 'canvasLock', password: '' }); toast('Şifre kaldırıldı'); return; }
    const a = $('#pw1').value, b = $('#pw2').value;
    if (a.length < 4) { $('#pwErr').textContent = 'En az 4 karakter.'; return false; }
    if (a !== b) { $('#pwErr').textContent = 'Şifreler aynı değil.'; return false; }
    send({ type: 'canvasLock', password: a }); toast('Canvas şifrelendi 🔒');
  });
  $('#pw1').focus();
}
function askPassword(id, name) {
  modal(`<h2>🔒 ${esc(name || 'Canvas')}</h2><p>Bu canvas şifreli. Açmak için şifreyi gir.</p>
    <input type="password" id="pwIn" placeholder="Şifre" autocomplete="current-password"><div class="err" id="pwErr"></div>
    <div class="mFoot"><button data-act="other">Başka canvas</button><span class="grow"></span><button class="primary" data-act="open" data-keep>Aç</button></div>`, async act => {
    if (act === 'other') { S.side = 'canvases'; localStorage.side = 'canvases'; renderSide(); return; }
    const r = await fetch(`/api/canvas/${encodeURIComponent(id)}/unlock`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: $('#pwIn').value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { $('#pwErr').textContent = j.error || 'Açılamadı'; $('#pwIn').select(); return false; }
    localStorage['tok:' + id] = j.token; closeModal(); S.locked = null; S.canvas = id; connect();
    return false;
  });
  $('#pwIn').focus();
  $('#pwIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="open"]').click(); });
}
$('#lockOpen').onclick = () => askPassword(S.locked, $('#lockName').textContent);

function makeComponent(c) {
  if (!c || c.image || c.cols || c.kind) return;
  askText('Bileşen adı', c.title, v => { send({ type: 'compCreate', id: c.id, name: v }); toast('Bileşen kaydedildi: + panelinde, Bileşenler sekmesinde'); });
}

/* ---------- right panel: notebook, route, activity ---------- */

function renderDrawer() {
  const d = $('#drawer');
  d.hidden = !S.drawer;
  $('#drawerBtn').classList.toggle('on', !!S.drawer);
  if (!S.drawer || !S.board) return;
  $$('[data-tab]', d).forEach(b => b.classList.toggle('on', b.dataset.tab === S.drawer));
  const box = $('#drawerBody'), b = S.board;
  const keepSearch = document.activeElement?.classList.contains('search');
  if (S.drawer === 'notes') {
    const q = S.search.toLocaleLowerCase('tr');
    const list = b.cards.filter(c => !c.image && !c.cols && (!c.kind || c.kind === 'doc')).sort((x, y) => Math.abs(y.time) - Math.abs(x.time))
      .filter(c => !q || (c.title + ' ' + c.body).toLocaleLowerCase('tr').includes(q));
    box.innerHTML = `<input class="search" placeholder="Notlarda ara…" value="${esc(S.search)}" aria-label="Notlarda ara">`
      + (list.length ? list.map(c => {
        const busy = c.owner && c.owner !== S.me;
        const sub = c.kind === 'doc' ? `${(c.blocks || []).filter(b => b.text).length} paragraf` : c.tasks ? `${c.done.filter(Boolean).length}/${lines(c).length} görev` : (c.body.split('\n')[0] || '');
        return `<button class="nItem${c.finished ? ' fin' : ''}" data-go="${c.id}"><span class="nk" style="background:${c.kind === 'doc' ? 'var(--hover)' : `var(--c${c.color})`}">${c.kind === 'doc' ? I.doc : c.tasks ? I.tasks : I.note}</span>
          <span class="nt"><b>${esc(c.title)}</b><small>${esc(sub ? sub + ' · ' : '')}${esc(c.author || 'Biri')} · ${hhmm(c.time)}</small></span><span class="nr" data-edit="${c.id}" title="${busy ? 'Düzenleniyor' : 'Düzenle'}">${busy || c.locked ? I.lock : I.pen}</span></button>`;
      }).join('') : `<div class="empty">${q ? 'Eşleşen not yok.' : 'İlk notunu ekle.'}</div>`);
    if (keepSearch) { const s = $('.search', box); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
  } else if (S.drawer === 'route') {
    const steps = b.route.map(card).filter(Boolean);
    const total = steps.filter(c => !c.finished).reduce((n, c) => n + (c.minutes || 0), 0);
    const done = steps.filter(c => c.finished).length;
    box.innerHTML = (steps.length ? steps.map((c, i) => `<div class="rItem${c.finished ? ' fin' : ''}">
        <span class="rBadge">${c.finished ? '✓' : i + 1}</span>
        <span class="rName" data-go="${c.id}">${esc(c.title)}<small>${[c.minutes && c.minutes + ' dk', c.energy && '⚡'.repeat(c.energy)].filter(Boolean).join(' · ') || ' '}</small></span>
        <button data-up="${i}" aria-label="Yukarı taşı" ${i ? '' : 'disabled'}>↑</button>
        <button data-down="${i}" aria-label="Aşağı taşı" ${i < steps.length - 1 ? '' : 'disabled'}>↓</button>
        <button data-rm="${i}" aria-label="Rotadan çıkar">✕</button></div>`).join('')
      : '<div class="empty">Rota boş. Alttaki rota aracını seç (<kbd>R</kbd>) ve yapacağın işlerin kartlarına sırayla tıkla. Odaklanınca her seferinde yalnızca bir kart görünür.</div>')
      + `<div class="rSum">${steps.length ? `<span>${done}/${steps.length} adım bitti${total ? ` · kalan tahmini ${total} dk` : ''}</span>` : ''}
        <span style="display:flex;gap:8px;flex-wrap:wrap"><button class="primary" id="routeStart" ${steps.length && done < steps.length ? '' : 'disabled'}>▶ Rotayı başlat</button>
        ${steps.length ? '<button id="routeClear">Temizle</button>' : ''}
        ${steps.some(c => c.energy) ? '<button id="routeEnergy" title="Yüksek enerjili işleri başa al">⚡ Enerjiye göre</button>' : ''}</span></div>`;
  } else {
    box.innerHTML = b.events.length ? b.events.map(e => `<div class="logItem"><b>${esc(e.who || 'Biri')}</b> ${esc(tr(e.verb))}: <b>${esc(LOG_COUNT.test(e.title) ? tr(e.title) : e.title)}</b><small>${ago(e.time)}</small></div>`).join('') : '<div class="empty">Henüz hareket yok.</div>';
  }
}
function setDrawer(tab) { S.drawer = S.drawer === tab ? '' : tab; localStorage.drawer = S.drawer; renderDrawer(); }
$('#drawerBtn').onclick = () => setDrawer(S.drawer || 'notes');
$('#drawer').addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (t) { S.drawer = t.dataset.tab === 'route' && !focusOn() ? 'notes' : t.dataset.tab; localStorage.drawer = S.drawer; renderDrawer(); return; }
  const ed = e.target.closest('[data-edit]'); if (ed) { flyTo(ed.dataset.edit); startEditing(ed.dataset.edit); return; }
  const go = e.target.closest('[data-go]'); if (go) { S.sel = go.dataset.go; flyTo(go.dataset.go); render(); return; }
  const r = [...S.board.route];
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.up) { const i = +b.dataset.up; [r[i - 1], r[i]] = [r[i], r[i - 1]]; send({ type: 'route', route: r }); }
  if (b.dataset.down) { const i = +b.dataset.down; [r[i + 1], r[i]] = [r[i], r[i + 1]]; send({ type: 'route', route: r }); }
  if (b.dataset.rm) { r.splice(+b.dataset.rm, 1); send({ type: 'route', route: r }); }
  if (b.id === 'routeStart') startFocus();
  if (b.id === 'routeClear') send({ type: 'route', route: [] });
  if (b.id === 'routeEnergy') send({ type: 'route', route: r.map(card).filter(Boolean).sort((x, y) => (x.finished - y.finished) || ((y.energy || 0) - (x.energy || 0))).map(c => c.id) });
});
$('#drawer').addEventListener('input', e => { if (e.target.classList.contains('search')) { S.search = e.target.value; renderDrawer(); } });

/* ---------- tools & pointer input ---------- */

function setTool(t) {
  S.tool = t;
  document.body.className = document.body.className.replace(/\btool-\S+/g, '').trim() + ' tool-' + t;
  $$('#toolbar [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
  $('#ghost').setAttribute('d', '');
  if (t === 'route') toast('Kartlara sırayla tıkla: rotaya eklenir, tekrar tıkla: çıkar');
  if (t === 'link') toast('Bir karttan diğerine sürükle');
  if (t === 'section') toast('Bölümü sürükleyerek çiz; içine koyduğun kartlar onunla birlikte taşınır');
  $('#stampPop').hidden = t !== 'stamp';
  if (t === 'stamp') openStampPop();
}
$('#toolbar').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool === S.tool ? 'select' : b.dataset.tool); }); // pressed again: put away

function createAt(wx, wy, tasks) {
  send({ type: 'create', x: Math.round(wx - CARD_W / 2), y: Math.round(wy - CARD_H / 2), tasks, color: tasks ? 2 : S.lastColor });
  setTool('select');
}

let pointerT = 0, pointerPending = null;
function sendPointer() {
  if (!pointerPending) return;
  pointerT = performance.now(); send(pointerPending); pointerPending = null;
}
stage.addEventListener('pointermove', e => {
  if (!S.live) return;
  const w = toWorld(e.clientX, e.clientY);
  pointerPending = { type: 'pointer', x: Math.round(w.x), y: Math.round(w.y), ...(S.say ? { name: S.say } : {}) };
  const wait = SEND_MS - (performance.now() - pointerT);
  if (wait <= 0) sendPointer(); else { clearTimeout(sendPointer.t); sendPointer.t = setTimeout(sendPointer, wait); } // trailing send: the last spot always arrives
});

stage.addEventListener('pointerdown', e => {
  if (e.button === 2) return;
  S.ctxPop = '';
  if (e.target.closest('.social')) return; // stamp and vote badges: their own clicks
  if (S.tool === 'doc' && e.button === 0 && !S.space) { const w = toWorld(e.clientX, e.clientY); placeDoc(w.x, w.y); return; }
  let el = e.target.closest('.card');
  // A section is a backdrop: creation tools work on top of it.
  if (el && card(el.dataset.id)?.kind === 'section' && !['select', 'link', 'route', 'stamp'].includes(S.tool) && !e.target.closest('.handle')) el = null;
  if ((S.tool === 'section' || S.tool === 'shape') && !(e.button === 1 || S.space)) {
    const w = toWorld(e.clientX, e.clientY);
    S.draw = { sx: e.clientX, sy: e.clientY, wx: w.x, wy: w.y, pid: e.pointerId };
    stage.setPointerCapture(e.pointerId);
    return;
  }
  if (el && S.tool === 'stamp') { send({ type: 'stamp', id: el.dataset.id, name: S.stamp }); const r = el.getBoundingClientRect(); stampPuff(e.clientX, e.clientY); return; }
  const panKey = e.button === 1 || S.space || S.tool === 'hand';
  if (!panKey && el) {
    const id = el.dataset.id, c = card(id);
    if (!c) return;
    if (e.target.closest('input[type=checkbox]')) return; // handled by change
    if (e.target.closest('.pEdit')) { e.preventDefault(); startEditing(id); return; }
    if (c.kind === 'calendar' && S.tool === 'select') {
      if (e.target.closest('.calIn, button')) return;
      const it = e.target.closest('.calItem');
      if (it) {
        if (c.locked || (c.owner && c.owner !== S.me)) return;
        const r = it.getBoundingClientRect();
        S.cal.drag = { card: id, item: it.dataset.ci, el: it, end: !!e.target.closest('.calRz'), pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, target: null };
        return;
      }
    }
    if (c.cols && S.tool === 'select') {
      if (e.target.closest('.kbIn, button, .cn')) return; // their own click and key handlers
      const it = e.target.closest('.kbItem');
      if (it) {
        if (c.locked || (c.owner && c.owner !== S.me)) return;
        const r = it.getBoundingClientRect();
        S.kb.drag = { card: id, item: it.dataset.item, el: it, pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, moved: false, target: null };
        return;
      }
    }
    const h = e.target.closest('.handle');
    if (h) {
      const r = rectOf(c);
      S.resize = { id, corner: h.dataset.h, sx: e.clientX, sy: e.clientY, ox: r.x, oy: r.y, ow: r.w, oh: r.h, x: r.x, y: r.y, w: r.w, h: r.h };
      stage.setPointerCapture(e.pointerId); renderCtx(); return;
    }
    if (S.tool === 'route') { const r = [...S.board.route], i = r.indexOf(id); i >= 0 ? r.splice(i, 1) : r.push(id); send({ type: 'route', route: r }); return; }
    if (S.tool === 'link') { S.link = { from: id }; stage.setPointerCapture(e.pointerId); return; }
    if (e.shiftKey && S.tool === 'select') { toggleMulti(id); return; }
    if (S.multi.size > 1 && S.multi.has(id)) { startGroupDrag(e); return; }
    if (S.multi.size) S.multi.clear();
    if (S.editing && S.editing !== id) stopEditing();
    S.sel = id; S.selLink = null;
    if (c.locked || (c.owner && c.owner !== S.me)) { render(); return; }
    const r = rectOf(c);
    S.drag = { id, pid: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.x, oy: r.y, x: r.x, y: r.y, moved: false, t: 0, lt: performance.now(), lx: r.x };
    if (c.kind === 'section') S.drag.kids = sectionKids(c).map(k => ({ id: k.id, ox: k.x, oy: k.y }));
    snapStart([id, ...(S.drag.kids || []).map(k => k.id)]);
    render();
    return;
  }
  const hit = e.target.closest('[data-link]');
  if (hit && !panKey) { S.selLink = hit.dataset.link; S.sel = null; render(); return; }
  if (!panKey && (S.tool === 'note' || S.tool === 'tasks')) { const w = toWorld(e.clientX, e.clientY); createAt(w.x, w.y, S.tool === 'tasks'); return; }
  if (!panKey && S.tool === 'select' && e.button === 0 && e.pointerType === 'mouse') { startBox(e); return; }
  if (S.multi.size) { S.multi.clear(); render(); }
  if (S.sel || S.selLink) { S.sel = null; S.selLink = null; render(); }
  S.pan = { sx: e.clientX, sy: e.clientY, vx: S.view.x, vy: S.view.y, pid: e.pointerId, cap: false };
  stage.classList.add('panning');
});

function sendMove() {
  const d = S.drag; if (!d) return;
  d.t = performance.now(); send({ type: 'move', id: d.id, x: d.x, y: d.y, ids: d.kids ? d.kids.map(k => k.id) : undefined });
}
stage.addEventListener('pointermove', e => {
  if (S.kb.drag) { kbDragMove(e); return; }
  if (S.draw) { drawMove(e); return; }
  if (S.box) { boxMove(e); return; }
  if (S.group) { groupMove(e); return; }
  if (S.cal.drag) { calDragMove(e); return; }
  if (S.pan) {
    // Capture only once the pointer moves, so a double click still targets what is under it.
    if (!S.pan.cap) { S.pan.cap = true; try { stage.setPointerCapture(S.pan.pid); } catch {} }
    S.view.x = S.pan.vx + e.clientX - S.pan.sx; S.view.y = S.pan.vy + e.clientY - S.pan.sy; applyView();
  } else if (S.drag) {
    const d = S.drag, dx = (e.clientX - d.sx) / S.view.z, dy = (e.clientY - d.sy) / S.view.z;
    if (!d.moved && Math.hypot(dx, dy) * S.view.z < 4) return;
    if (!d.moved) { try { stage.setPointerCapture(d.pid); } catch {} }
    d.moved = true; d.x = Math.round(d.ox + dx); d.y = Math.round(d.oy + dy);
    { const z = sizeOf(card(d.id) || {}), s = snapTo({ x: d.x, y: d.y, w: z.w, h: z.h }, e); d.x += s.x; d.y += s.y; }
    const el = cardEls.get(d.id);
    el.style.left = d.x + 'px'; el.style.top = d.y + 'px';
    if (disp[d.id]) Object.assign(disp[d.id], { x: d.x, y: d.y, tx: d.x, ty: d.y });
    for (const k of d.kids || []) { // a section carries what lies on it
      const kx = k.ox + d.x - d.ox, ky = k.oy + d.y - d.oy, ke = cardEls.get(k.id);
      if (disp[k.id]) Object.assign(disp[k.id], { x: kx, y: ky, tx: kx, ty: ky });
      if (ke) { ke.style.left = kx + 'px'; ke.style.top = ky + 'px'; }
    }
    const now = performance.now();
    if (!d.kids) swing(d.id, (d.x - d.lx) / Math.max(16, now - d.lt));
    d.lx = d.x; d.lt = now;
    renderLinks(); renderCtx();
    const wait = SEND_MS - (now - d.t);
    if (wait <= 0) sendMove(); else { clearTimeout(sendMove.t); sendMove.t = setTimeout(sendMove, wait); }
  } else if (S.resize) {
    const R = S.resize, dx = (e.clientX - R.sx) / S.view.z;
    const ratio = R.ow / R.oh, west = R.corner.includes('w'), north = R.corner.includes('n');
    if (card(R.id)?.kind === 'doc') { // specs: sides change the width, the bottom the (minimum) height
      const dy = (e.clientY - R.sy) / S.view.z;
      if (/[we]/.test(R.corner)) R.w = Math.round(Math.max(200, R.ow + (west ? -dx : dx)));
      if (/[ns]/.test(R.corner)) R.h = Math.round(Math.max(160, R.oh + (north ? -dy : dy)));
      R.x = Math.round(west ? R.ox + R.ow - R.w : R.ox); R.y = Math.round(north ? R.oy + R.oh - R.h : R.oy);
      const el = cardEls.get(R.id); el.style.top = R.y + 'px'; el.style.left = R.x + 'px'; el.style.setProperty('--w', R.w); el.style.setProperty('--h', R.h);
      renderLinks(); return;
    }
    const least = { section: [160, 120], chat: [220, 200], embed: [200, 100], pdf: [220, 200] }[card(R.id)?.kind];
    if (least) { // these resize freely
      const dy = (e.clientY - R.sy) / S.view.z;
      R.w = Math.round(Math.max(least[0], R.ow + (west ? -dx : dx))); R.h = Math.round(Math.max(least[1], R.oh + (north ? -dy : dy)));
    } else if (card(R.id)?.kind === 'video') { // the picture keeps its shape, the bar above it its height
      R.w = Math.round(Math.max(200, R.ow + (west ? -dx : dx))); R.h = Math.round(R.w * (R.oh - 34) / R.ow) + 34;
    } else { R.w = Math.round(Math.max(40, R.ow + (west ? -dx : dx))); R.h = Math.round(R.w / ratio); } // images keep their aspect ratio
    R.x = Math.round(west ? R.ox + R.ow - R.w : R.ox); R.y = Math.round(north ? R.oy + R.oh - R.h : R.oy);
    Object.assign(cardEls.get(R.id).style, { left: R.x + 'px', top: R.y + 'px', width: R.w + 'px', height: R.h + 'px' });
    renderLinks();
  } else if (S.link) {
    const A = card(S.link.from); if (!A) return;
    const w = toWorld(e.clientX, e.clientY);
    $('#ghost').setAttribute('d', curve(anchor(rectOf(A), w.x, w.y), w));
  }
});

function endPointer(e) {
  if (S.draw) drawEnd(e);
  if (S.box) boxEnd(e);
  if (S.group) groupEnd(e);
  if (S.kb.drag) kbDragEnd(e);
  if (S.cal.drag) calDragEnd(e);
  if (S.pan) { S.pan = null; stage.classList.remove('panning'); }
  if (S.drag) {
    const d = S.drag; S.drag = null; clearTimeout(sendMove.t); snapEnd();
    if (d.moved) {
      send({ type: 'move', id: d.id, x: d.x, y: d.y, ids: d.kids ? d.kids.map(k => k.id) : undefined });
      const c = card(d.id); if (c) { c.x = d.x; c.y = d.y; drop(c.id, c.x, c.y); lastPos[c.id] = { x: d.x, y: d.y, t: performance.now() }; }
      for (const k of d.kids || []) { const kc = card(k.id); if (kc) { kc.x = k.ox + d.x - d.ox; kc.y = k.oy + d.y - d.oy; drop(k.id, kc.x, kc.y); lastPos[k.id] = { x: kc.x, y: kc.y, t: performance.now() }; } }
    }
    render(); applyTilt(d.id);
    if (d.moved) flowAll([d.id]);
  }
  if (S.resize) {
    const R = S.resize; S.resize = null;
    send({ type: 'resize', id: R.id, x: R.x, y: R.y, w: R.w, h: R.h });
    const c = card(R.id); if (c) Object.assign(c, { x: R.x, y: R.y, w: R.w, h: R.h });
    if (disp[R.id]) Object.assign(disp[R.id], { x: R.x, y: R.y, tx: R.x, ty: R.y });
    render();
    if (c?.layout) flow(c, { sized: true }); else flowAll();
  }
  if (S.link) {
    const from = S.link.from; S.link = null; $('#ghost').setAttribute('d', '');
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card');
    if (under && under.dataset.id !== from) send({ type: 'link', id: from, to: under.dataset.id, item: S.linkStyle || '' });
  }
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);

world.addEventListener('change', e => {
  const cb = e.target.closest('input[type=checkbox]'); if (!cb) return;
  const el = cb.closest('.card'), c = card(el.dataset.id), i = +cb.dataset.i;
  if (!can('tick')) { cb.checked = !cb.checked; deniedToast('tick'); return; }
  if (c.owner) { cb.checked = !cb.checked; toast('Bu kart şu an düzenleniyor'); return; }
  const wasDone = c.done[i];
  send({ type: 'tick', id: c.id, index: i });
  if (!wasDone) {
    const ls = lines(c);
    if (ls.every((_, j) => j === i || c.done[j])) confetti(); else { const r = cb.getBoundingClientRect(); burst(r.x + 8, r.y + 8); }
  }
});

stage.addEventListener('dblclick', e => {
  if (S.tool !== 'select' && S.tool !== 'hand') return;
  const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.card');
  if (el) {
    const c = card(el.dataset.id), cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.calCell, .calCol');
    if (c?.kind === 'section') {
      if (e.target.closest('.secTitle')) renameSection(c);
      else { const w = toWorld(e.clientX, e.clientY); createAt(w.x, w.y, false); }
      return;
    }
    if (c?.kind && cell && !c.locked && !e.target.closest('.calItem, button, textarea')) { const w = isWeek(c) && calSpot(e.clientX, e.clientY, c.id); S.cal.input = { card: c.id, date: cell.dataset.date, time: w && w.time ? toTime(Math.max(0, Math.floor(w.raw / 30) * 30)) : '' }; S.cal.edit = null; render(); return; }
    if (!e.target.closest('input')) startEditing(el.dataset.id);
    return;
  }
  if (e.target.closest('[data-link]')) return;
  const w = toWorld(e.clientX, e.clientY); createAt(w.x, w.y, false);
});

stage.addEventListener('wheel', e => {
  const nc = e.target.closest('.noteContent');
  if (nc && !e.ctrlKey && !e.metaKey && nc.scrollHeight > nc.clientHeight) return; // scroll a long note
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(e.clientX, e.clientY, S.view.z * Math.exp(-e.deltaY * 0.01));
  else { S.view.x -= e.deltaX; S.view.y -= e.deltaY; applyView(); }
}, { passive: false });

// touch pinch and double tap: see more.js

/* ---------- kanban ---------- */

function newKanban() {
  const c = roomFor(KANBAN_NEW.w, KANBAN_NEW.h);
  send({ type: 'kanban', x: Math.round(c.x - KANBAN_NEW.w / 2), y: Math.round(c.y - KANBAN_NEW.h / 2) });
  toast('Kanban eklendi: “Kart ekle” ile işleri yaz, sütunlar arasında sürükle');
}
function renderKanban(el, c, lockedBy) {
  const busy = !!lockedBy || c.locked, n = c.cols.length;
  const total = c.cols.reduce((t, k) => t + k.items.length, 0), done = n > 1 ? c.cols[n - 1].items.length : 0;
  const live = el.querySelector('.kbIn');
  const keep = live && document.activeElement === live ? { v: live.value, a: live.selectionStart, b: live.selectionEnd, add: live.dataset.add } : null;
  el.innerHTML = `<div class="kbHead"><span class="kbIco">${I.kanban}</span><button class="kbTitle" data-kb="title" title="Adını değiştir" ${busy ? 'disabled' : ''}>${esc(c.title)}</button>
      <span class="kbSum">${c.live ? `<span class="kbLive" data-t="${c.live}" title="Bir yapay zeka güncel tutuyor"><i></i>${ago(c.live)}</span>` : total ? `${done}/${total} bitti` : ''}</span></div>${c.live && c.body ? `<p class="kbNote" data-user>${esc(c.body)}</p>` : ''}
    <div class="kbCols">${c.cols.map((k, i) => {
      const last = n > 1 && i === n - 1 && !c.live, wip = !c.live && n > 2 && i === 1 && k.items.length > 3;
      return `<div class="kbCol${last ? ' done' : ''}" data-col="${k.id}">
        <div class="kbColHead"><i class="dot" style="background:var(--c${i % 6})"></i><span class="cn" data-kb="rename" title="Adını değiştir">${esc(k.name)}</span>
          <span class="cnt${wip ? ' wip' : ''}" ${wip ? 'title="Aynı anda çok iş var: en fazla 3 öneriliyor"' : ''}>${k.items.length}</span>
          ${busy ? '' : `<button data-kb="colmenu" title="Sütun ayarları" aria-label="Sütun ayarları">${I.dots}</button>`}</div>
        <div class="kbItems">${k.items.map(it => S.kb.edit?.card === c.id && S.kb.edit.item === it.id
          ? `<textarea class="kbIn" data-edit="${it.id}" rows="2" aria-label="Kartı düzenle">${esc(it.text)}</textarea>`
          : `<div class="kbItem" data-item="${it.id}" style="--kc:var(--c${i % 6})"><span>${it.tone ? `<i class="tone ${esc(it.tone)}"></i>` : ''}${esc(it.text)}</span>${it.note ? `<small>${esc(it.note)}</small>` : ''}${it.url ? `<button class="kUrl" data-kburl="${esc(it.url)}" title="Bağlantıyı aç" aria-label="Bağlantıyı aç"><svg viewBox="0 0 24 24"><path d="M8 16L17 7M9 7h8v8"/></svg></button>` : ''}${busy ? '' : `<button class="kx" data-kb="del" title="Sil" aria-label="Sil">${I.x}</button>`}</div>`).join('')}</div>
        ${busy ? '' : S.kb.input?.card === c.id && S.kb.input.col === k.id
          ? `<textarea class="kbIn" data-add="${k.id}" rows="2" placeholder="Ne yapılacak? Enter: ekle, Esc: kapat" aria-label="Yeni kart"></textarea>`
          : `<button class="kbAddBtn" data-kb="add">${I.plus}Kart ekle</button>`}</div>`;
    }).join('')}${busy || c.live || n >= 12 ? '' : '<button class="kbNewCol" data-kb="newcol">+ Sütun</button>'}</div>`;
  const inp = el.querySelector('.kbIn');
  if (inp) {
    if (keep && (keep.add || '') === (inp.dataset.add || '')) { inp.value = keep.v; inp.setSelectionRange(keep.a, keep.b); }
    else if (inp.dataset.edit) inp.setSelectionRange(inp.value.length, inp.value.length);
    S.kb.rendering = true; inp.focus({ preventScroll: true }); S.kb.rendering = false;
  }
}
const kbCard = el => card(el.closest('.card')?.dataset.id);
function kbCommit(inp) {
  const c = kbCard(inp); if (!c) return;
  const v = inp.value.trim();
  if (inp.dataset.add) { if (v) send({ type: 'kbAdd', id: c.id, col: inp.dataset.add, name: v }); }
  else if (inp.dataset.edit) { const old = c.cols.flatMap(k => k.items).find(i => i.id === inp.dataset.edit); if (old && v !== old.text) send({ type: 'kbText', id: c.id, item: inp.dataset.edit, name: v }); }
}
world.addEventListener('keydown', e => {
  const inp = e.target.closest('.kbIn'); if (!inp) return;
  e.stopPropagation();
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault(); kbCommit(inp);
    if (inp.dataset.add) inp.value = ''; // stay open for the next one
    else { S.kb.edit = null; render(); }
  } else if (e.key === 'Escape') { if (inp.dataset.edit) kbCommit(inp); S.kb.input = null; S.kb.edit = null; render(); }
});
world.addEventListener('focusout', e => {
  const inp = e.target.closest?.('.kbIn'); if (!inp || S.kb.rendering || !inp.isConnected) return;
  setTimeout(() => {
    if (!inp.isConnected || document.activeElement === inp) return; // re-rendered, or focus came back
    kbCommit(inp); S.kb.input = null; S.kb.edit = null; render();
  });
});
world.addEventListener('click', e => {
  const b = e.target.closest('[data-kb]'); if (!b) return;
  const c = kbCard(b); if (!c) return;
  const col = b.closest('[data-col]')?.dataset.col, k = c.cols.find(x => x.id === col);
  const a = b.dataset.kb;
  if (c.locked || (c.owner && c.owner !== S.me)) { toast(c.locked ? 'Katman kilitli' : 'Bu kanban şu an düzenleniyor'); return; }
  if (a === 'title') askText('Kanban adı', c.title, v => send({ type: 'kbTitle', id: c.id, name: v }));
  if (a === 'rename') askText('Sütun adı', k.name, v => send({ type: 'kbCol', id: c.id, col, name: v }));
  if (a === 'add') { S.kb.input = { card: c.id, col }; S.kb.edit = null; render(); }
  if (a === 'del') send({ type: 'kbDel', id: c.id, item: b.closest('[data-item]').dataset.item });
  if (a === 'newcol') send({ type: 'kbCol', id: c.id, col: '', name: 'Yeni sütun' });
  if (a === 'colmenu') {
    const i = c.cols.indexOf(k);
    modal(`<h2>${esc(k.name)}</h2><p>Sütun ayarları</p><div style="display:grid;gap:4px">
      <button data-act="rename" style="text-align:left">✎ Yeniden adlandır</button>
      <button data-act="left" style="text-align:left" ${i ? '' : 'disabled'}>← Sola taşı</button>
      <button data-act="right" style="text-align:left" ${i < c.cols.length - 1 ? '' : 'disabled'}>→ Sağa taşı</button>
      <button data-act="del" style="text-align:left;color:#d93f3f" ${c.cols.length > 1 ? '' : 'disabled'}>🗑 Sütunu sil</button></div>`, act => {
      if (act === 'rename') askText('Sütun adı', k.name, v => send({ type: 'kbCol', id: c.id, col, name: v }));
      if (act === 'left') send({ type: 'kbColMove', id: c.id, col, index: i - 1 });
      if (act === 'right') send({ type: 'kbColMove', id: c.id, col, index: i + 1 });
      if (act === 'del') {
        if (!k.items.length) send({ type: 'kbColDel', id: c.id, col });
        else confirmBox(`“${k.name}” silinsin mi?`, `İçindeki ${k.items.length} kart da silinir.`, 'Sütunu sil', () => send({ type: 'kbColDel', id: c.id, col }));
      }
    });
  }
});
function kbDragMove(e) {
  const d = S.kb.drag;
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true;
    try { stage.setPointerCapture(d.pid); } catch {}
    d.float = d.el.cloneNode(true); d.float.classList.add('kbFloat');
    Object.assign(d.float.style, { width: d.el.offsetWidth + 'px', transformOrigin: '0 0', transform: `scale(${S.view.z}) rotate(3deg)` });
    document.body.append(d.float);
    d.el.classList.add('ghostSrc');
  }
  d.float.style.left = e.clientX - d.ox + 'px'; d.float.style.top = e.clientY - d.oy + 'px';
  $$('.kbDrop').forEach(x => x.remove()); $$('.kbCol.over').forEach(x => x.classList.remove('over'));
  const col = document.elementFromPoint(e.clientX, e.clientY)?.closest('.kbCol');
  d.target = null;
  if (!col || col.closest('.card')?.dataset.id !== d.card) return;
  col.classList.add('over');
  const items = [...col.querySelectorAll('.kbItem')].filter(x => x !== d.el);
  let index = items.findIndex(x => { const r = x.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; });
  if (index < 0) index = items.length;
  const mark = document.createElement('div'); mark.className = 'kbDrop';
  const list = col.querySelector('.kbItems');
  items[index] ? list.insertBefore(mark, items[index]) : list.append(mark);
  d.target = { col: col.dataset.col, index };
}
function kbDragEnd(e) {
  const d = S.kb.drag; S.kb.drag = null;
  d.float?.remove(); $$('.kbDrop').forEach(x => x.remove()); $$('.kbCol.over').forEach(x => x.classList.remove('over'));
  d.el.classList.remove('ghostSrc');
  const c = card(d.card); if (!c) return;
  if (!d.moved) { S.kb.edit = { card: d.card, item: d.item }; S.kb.input = null; S.sel = d.card; render(); return; }
  if (!d.target) return;
  const from = c.cols.findIndex(k => k.items.some(i => i.id === d.item)), to = c.cols.findIndex(k => k.id === d.target.col);
  send({ type: 'kbMove', id: c.id, item: d.item, col: d.target.col, index: d.target.index });
  if (c.cols.length > 1 && to === c.cols.length - 1 && from !== to) { burst(e.clientX, e.clientY); toast(praise()); }
}
$('#kanbanBtn').onclick = newKanban;

/* ---------- calendar planner ---------- */

const pad2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const today = () => ymd(new Date());
const parseDay = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
function shortDate(s) {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((parseDay(s) - t) / 86400000);
  if (diff === 0) return 'Bugün';
  if (diff === 1) return 'Yarın';
  if (diff === -1) return 'Dün';
  const d = parseDay(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}${d.getFullYear() !== t.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
const longDate = s => parseDay(s).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function newCalendar() {
  const c = roomFor(CAL_NEW.w, CAL_NEW.h);
  send({ type: 'calendar', x: Math.round(c.x - CAL_NEW.w / 2), y: Math.round(c.y - CAL_NEW.h / 2) });
  toast('Takvim eklendi: bir güne çift tıkla ya da + ile plan yaz. “14:30 Dişçi” gibi saat de yazabilirsin');
}
function renderCalendar(el, c, lockedBy) {
  const busy = !!lockedBy || c.locked, now = today();
  const [y, m] = (S.cal.month[c.id] || now.slice(0, 7)).split('-').map(Number);
  const startDow = (new Date(y, m - 1, 1).getDay() + 6) % 7; // weeks start on Monday
  const rows = Math.ceil((startDow + new Date(y, m, 0).getDate()) / 7);
  const byDay = {};
  for (const it of [...c.cal].sort((a, b) => (a.time || '99') < (b.time || '99') ? -1 : (a.time || '99') > (b.time || '99') ? 1 : 0)) (byDay[it.date] ||= []).push(it);
  const dues = {};
  for (const x of S.board.cards) if (x.due && !x.cols && !x.kind) (dues[x.due] ||= []).push(x);
  const todayLeft = (byDay[now] || []).filter(i => !i.done).length + (dues[now] || []).filter(x => !x.finished).length;
  const live = el.querySelector('.calIn');
  const keep = live && document.activeElement === live ? { v: live.value, a: live.selectionStart, b: live.selectionEnd, add: live.dataset.add } : null;
  const noteHTML = (x, key) => `<button class="calNote${x.finished ? ' done' : ''}${key < now && !x.finished ? ' late' : ''}" data-go="${x.id}" style="--nc:var(--c${x.color})" title="Not: ${esc(x.title)} (karta git)">${x.tasks ? '☑' : '▪'} ${esc(x.title)}</button>`;
  const week = isWeek(c), itemHTML = it => S.cal.edit?.card === c.id && S.cal.edit.item === it.id
    ? `<textarea class="calIn" data-edit="${it.id}" rows="2" aria-label="Planı düzenle">${esc((it.time ? calSpan(it) + ' ' : '') + it.text)}</textarea>`
    : `<div class="calItem${it.done ? ' done' : ''}" data-ci="${it.id}"><button class="calChk" data-cal="done" title="${it.done ? 'Yeniden aç' : 'Tamamlandı'}" aria-label="Tamamlandı" ${busy ? 'disabled' : ''}>${it.done ? I.check : ''}</button><span>${it.time ? `<b>${calSpan(it).replace('-', '–')}</b> ` : ''}${esc(it.text)}</span>${busy ? '' : `<button class="kx" data-cal="del" title="Sil" aria-label="Sil">${I.x}</button>${week && it.time ? '<i class="calRz"></i>' : ''}`}</div>`;
  let cells = '';
  if (!week) for (let i = 0; i < rows * 7; i++) {
    const d = new Date(y, m - 1, 1 - startDow + i), key = ymd(d);
    const items = byDay[key] || [], notes = dues[key] || [];
    cells += `<div class="calCell${d.getMonth() !== m - 1 ? ' out' : ''}${key === now ? ' today' : ''}${key < now ? ' past' : ''}${i % 7 > 4 ? ' wkend' : ''}" data-date="${key}">
      <div class="calDay"><span>${d.getDate()}</span>${S.board.wins?.[S.name]?.[key] ? `<i class="winDot" title="Bu gün ${S.board.wins[S.name][key]} iş bitirdin">✓${S.board.wins[S.name][key] > 1 ? S.board.wins[S.name][key] : ''}</i>` : ''}${busy ? '' : `<button data-cal="add" title="${esc(longDate(key))}: plan ekle" aria-label="Plan ekle">${I.plus}</button>`}</div>
      ${notes.map(x => noteHTML(x, key)).join('')}
      ${items.map(itemHTML).join('')}
      ${S.cal.input?.card === c.id && S.cal.input.date === key && !busy ? `<textarea class="calIn" data-add="${key}" rows="2" placeholder="Örn. 14:30 Dişçi" aria-label="Yeni plan"></textarea>` : ''}
    </div>`;
  }
  el.innerHTML = `<div class="kbHead"><span class="kbIco">${I.cal}</span><button class="kbTitle" data-cal="title" title="Adını değiştir" ${busy ? 'disabled' : ''}>${esc(c.title)}</button>
      <span class="calToday">${todayLeft ? `Bugün ${todayLeft} plan` : 'Bugün boş'}</span><span class="grow"></span>${calSwitch(c, busy)}
      <button class="calNav" data-cal="prev" title="${week ? 'Önceki hafta' : 'Önceki ay'}" aria-label="${week ? 'Önceki hafta' : 'Önceki ay'}">‹</button>${week ? `<b class="calMonth" data-user>${esc(weekName(weekOf(c)))}</b>` : `<b class="calMonth">${MONTHS[m - 1]} ${y}</b>`}<button class="calNav" data-cal="next" title="${week ? 'Sonraki hafta' : 'Sonraki ay'}" aria-label="${week ? 'Sonraki hafta' : 'Sonraki ay'}">›</button>
      <button class="calNow" data-cal="now">Bugün</button></div>
    ${week ? weekHTML(c, busy, itemHTML, noteHTML, dues) : `<div class="calGrid"><div class="calWd">Pzt</div><div class="calWd">Sal</div><div class="calWd">Çar</div><div class="calWd">Per</div><div class="calWd">Cum</div><div class="calWd">Cmt</div><div class="calWd">Paz</div>${cells}</div>`}`;
  if (week) nowLines();
  const inp = el.querySelector('.calIn');
  if (inp) {
    if (keep && (keep.add || '') === (inp.dataset.add || '')) { inp.value = keep.v; inp.setSelectionRange(keep.a, keep.b); }
    else if (inp.dataset.edit) inp.setSelectionRange(inp.value.length, inp.value.length);
    S.kb.rendering = true; inp.focus({ preventScroll: true }); S.kb.rendering = false;
  }
}
// "14:30 Dişçi", "9.15 koşu" or "14:30-16:00 toplantı" → time and text
function splitTime(v) {
  const m = v.match(/^([01]?\d|2[0-3])[:.]([0-5]\d)(?:\s*[-–]\s*([01]?\d|2[0-3])[:.]([0-5]\d))?\s+(.+)$/s); if (!m) return { time: '', text: v };
  const a = pad2(+m[1]) + ':' + m[2], b = m[3] ? pad2(+m[3]) + ':' + m[4] : '';
  return { time: b > a ? a + '-' + b : a, text: m[5].trim() };
}
function calCommit(inp) {
  const c = kbCard(inp); if (!c) return;
  let { time, text } = splitTime(inp.value.trim()); if (!time) time = inp.dataset.time || '';
  if (time && !c.view) S.cal.week[c.id] = inp.dataset.add || c.cal.find(i => i.id === inp.dataset.edit)?.date; // the server turns it into a week
  if (inp.dataset.add) { if (text) send({ type: 'calAdd', id: c.id, col: inp.dataset.add, to: time, name: text }); }
  else if (inp.dataset.edit) {
    const old = c.cal.find(i => i.id === inp.dataset.edit);
    if (old && (text !== old.text || time !== calSpan(old))) send({ type: 'calText', id: c.id, item: old.id, to: time, name: text });
  }
}
world.addEventListener('keydown', e => {
  const inp = e.target.closest('.calIn'); if (!inp) return;
  e.stopPropagation();
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault(); calCommit(inp);
    if (inp.dataset.add && !inp.dataset.time) inp.value = '';
    else { S.cal.edit = S.cal.input = null; render(); }
  } else if (e.key === 'Escape') { if (inp.dataset.edit) calCommit(inp); S.cal.input = null; S.cal.edit = null; render(); }
});
world.addEventListener('focusout', e => {
  const inp = e.target.closest?.('.calIn'); if (!inp || S.kb.rendering || !inp.isConnected) return;
  setTimeout(() => {
    if (!inp.isConnected || document.activeElement === inp) return;
    calCommit(inp); if (inp.isConnected) S.cal.input = S.cal.edit = null; render();
  });
});
world.addEventListener('click', e => {
  const go = e.target.closest('.calNote[data-go]');
  if (go) { S.sel = go.dataset.go; flyTo(go.dataset.go); render(); return; }
  const b = e.target.closest('[data-cal]'); if (!b) return;
  const c = kbCard(b); if (!c) return;
  const a = b.dataset.cal, date = b.closest('[data-date]')?.dataset.date;
  const shift = n => { if (isWeek(c)) { S.cal.week[c.id] = dayPlus(weekOf(c), n * 7); render(); return; } const [y, m] = (S.cal.month[c.id] || today().slice(0, 7)).split('-').map(Number); const d = new Date(y, m - 1 + n, 1); S.cal.month[c.id] = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; render(); };
  if (a === 'prev') return shift(-1);
  if (a === 'next') return shift(1);
  if (a === 'now') { delete S.cal.month[c.id]; delete S.cal.week[c.id]; render(); return; }
  if (c.locked || (c.owner && c.owner !== S.me)) { toast(c.locked ? 'Katman kilitli' : 'Bu takvim şu an düzenleniyor'); return; }
  const item = b.closest('[data-ci]')?.dataset.ci;
  if (a === 'week' || a === 'month') { calGoto(c, a); return; }
  if (a === 'hours') { calHoursModal(c); return; }
  if (a === 'title') askText('Takvim adı', c.title, v => send({ type: 'calTitle', id: c.id, name: v }));
  if (a === 'add') { S.cal.input = { card: c.id, date }; S.cal.edit = null; render(); }
  if (a === 'del') send({ type: 'calDel', id: c.id, item });
  if (a === 'done') {
    const it = c.cal.find(i => i.id === item);
    send({ type: 'calDone', id: c.id, item });
    if (it && !it.done) { const r = b.getBoundingClientRect(); burst(r.x + 8, r.y + 8); }
  }
});
function calDragMove(e) {
  const d = S.cal.drag;
  if (!d.moved) {
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true;
    try { stage.setPointerCapture(d.pid); } catch {}
    if (d.end) return;
    d.float = d.el.cloneNode(true); d.float.classList.add('kbFloat');
    Object.assign(d.float.style, { width: d.el.offsetWidth + 'px', transformOrigin: '0 0', transform: `scale(${S.view.z}) rotate(3deg)` });
    document.body.append(d.float);
    d.el.classList.add('ghostSrc');
  }
  if (d.end) { // the lower edge: when the plan ends
    const slot = d.el.closest('.calSlot'), w = d.el.closest('.calWeek'), r = d.el.closest('.calCol').getBoundingClientRect(), it = card(d.card)?.cal.find(i => i.id === d.item); if (!it) return;
    const a = w.dataset.from * 60, b = w.dataset.to * 60, s = toMin(it.time), m = Math.round((a + (e.clientY - r.top) / r.height * (b - a)) / CAL_STEP) * CAL_STEP;
    d.to = Math.min(1435, Math.max(s + CAL_STEP, m)); slot.style.height = Math.max(20, (d.to - s) / 60 * HOUR_PX - 2) + 'px'; $('b', d.el).textContent = it.time + '–' + toTime(d.to); return;
  }
  d.float.style.left = e.clientX - d.ox + 'px'; d.float.style.top = e.clientY - d.oy + 'px';
  if (isWeek(card(d.card) || {})) {
    $$('.calCell.over, .calCol.over').forEach(x => x.classList.remove('over'));
    d.spot = calSpot(e.clientX, e.clientY, d.card, d.el.closest('.calCol') ? d.oy : 0); d.spot?.el.classList.add('over');
    const b = $('b', d.float); if (b) b.textContent = d.spot?.time || ''; return;
  }
  $$('.calCell.over').forEach(x => x.classList.remove('over'));
  const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest('.calCell');
  d.target = cell && cell.closest('.card')?.dataset.id === d.card ? cell.dataset.date : null;
  cell?.classList.toggle('over', !!d.target);
}
function calDragEnd() {
  const d = S.cal.drag; S.cal.drag = null;
  d.float?.remove(); $$('.calCell.over, .calCol.over').forEach(x => x.classList.remove('over')); d.el.classList.remove('ghostSrc');
  const c = card(d.card); if (!c) return;
  if (!d.moved) { S.cal.edit = { card: d.card, item: d.item }; S.cal.input = null; S.sel = d.card; render(); return; }
  const it = c.cal.find(i => i.id === d.item);
  if (d.end) { if (it && d.to && toTime(d.to) !== it.end) send({ type: 'calText', id: c.id, item: it.id, to: it.time + '-' + toTime(d.to), name: it.text }); }
  else if (d.spot && it) { if (d.spot.date !== it.date || d.spot.time !== (it.time || '')) send({ type: 'calMove', id: c.id, item: it.id, col: d.spot.date, to: d.spot.time || '-' }); }
  else if (d.target && it && it.date !== d.target) send({ type: 'calMove', id: c.id, item: d.item, col: d.target });
  render();
}
$('#calBtn').onclick = newCalendar;

/* ---------- sections ---------- */

// What a section carries: only what lies wholly inside it. Something that just
// touches it or sticks out stays where it is. (A section with a layout holds
// what has its middle in it: a note there may have grown over the edge.)
const SLACK = 3;
function inSection(s, c) {
  if (c === s || c.id === s.id) return false;
  const z = sizeOf(c);
  if (s.layout) { const cx = c.x + z.w / 2, cy = c.y + z.h / 2; return cx >= s.x && cx < s.x + s.w && cy >= s.y && cy < s.y + s.h && !(c.kind === 'section' && z.w * z.h >= s.w * s.h); }
  return c.x >= s.x - SLACK && c.y >= s.y - SLACK && c.x + z.w <= s.x + s.w + SLACK && c.y + z.h <= s.y + s.h + SLACK;
}
const sectionKids = s => S.board.cards.filter(c => !c.locked && !(c.owner && c.owner !== S.me) && inSection(s, c));
function renameSection(c) { askText('Bölüm adı', c.title, v => send({ type: 'rename', id: c.id, name: v })); }
function drawMove(e) {
  const d = S.draw, r = $('#drawRect');
  const x = Math.min(d.sx, e.clientX), y = Math.min(d.sy, e.clientY), w = Math.abs(e.clientX - d.sx), h = Math.abs(e.clientY - d.sy);
  Object.assign(r.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  r.hidden = w < 6 && h < 6;
}
function drawEnd(e) {
  const d = S.draw; S.draw = null; $('#drawRect').hidden = true;
  const w = toWorld(e.clientX, e.clientY);
  let x = Math.min(d.wx, w.x), y = Math.min(d.wy, w.y), W = Math.abs(w.x - d.wx), H = Math.abs(w.y - d.wy);
  if (S.tool === 'shape') { shapeDrawEnd(d, x, y, W, H, e.shiftKey); return; }
  if (W < 80 || H < 60) { W = 680; H = 440; x = d.wx - W / 2; y = d.wy - 40; } // a click: a ready-made size
  const n = S.board.cards.filter(c => c.kind === 'section').length + 1;
  send({ type: 'section', x: Math.round(x), y: Math.round(y), w: Math.round(W), h: Math.round(H), name: `${tr('Bölüm')} ${n}`, color: (n - 1) % 6 });
  setTool('select');
}

/* ---------- documents with a "/" menu ---------- */

const BLOCKS = [
  ['h1', 'Başlık 1', 'Büyük bölüm başlığı', 'H1'], ['h2', 'Başlık 2', 'Orta başlık', 'H2'], ['h3', 'Başlık 3', 'Küçük başlık', 'H3'],
  ['p', 'Metin', 'Düz paragraf', '¶'], ['ul', 'Madde listesi', 'Noktalı liste', '•'], ['ol', 'Numaralı liste', '1, 2, 3…', '1.'],
  ['todo', 'Yapılacak', 'İşaretlenebilir görev', '☐'], ['table', 'Tablo', 'Satır ve sütunlar', '▦'], ['quote', 'Alıntı', 'Vurgulu not', '❝'],
  ['code', 'Kod', 'Eş aralıklı yazı', '</>'], ['hr', 'Ayırıcı', 'Yatay çizgi', '—'], ['gif', 'GIF', 'Kütüphaneden animasyon', 'GIF'],
];
const TEXTY = new Set(['h1', 'h2', 'h3', 'p', 'ul', 'ol', 'todo', 'quote', 'code']);
function newDoc() { const c = viewCenter(); send({ type: 'doc', name: tr('Belge'), x: Math.round(c.x - 190), y: Math.round(c.y - 150) }); }
function blocksHTML(blocks, max = Infinity) {
  let out = '', n = 0, ol = 0;
  for (const b of (blocks || []).slice(0, max)) {
    ol = b.t === 'ol' ? ol + 1 : 0;
    const t = esc(b.text || '');
    if (b.t === 'h1' || b.t === 'h2' || b.t === 'h3') out += `<${b.t}>${t || '&nbsp;'}</${b.t}>`;
    else if (b.t === 'ul') out += `<div class="li">• ${t}</div>`;
    else if (b.t === 'ol') out += `<div class="li"><span>${ol}.</span> ${t}</div>`;
    else if (b.t === 'todo') out += `<label class="li todo"><input type="checkbox" data-dt="${n}" ${b.done ? 'checked' : ''}>${b.done ? `<s>${t}</s>` : `<span>${t}</span>`}</label>`;
    else if (b.t === 'quote') out += `<blockquote>${t}</blockquote>`;
    else if (b.t === 'code') out += `<pre>${t}</pre>`;
    else if (b.t === 'hr') out += '<hr>';
    else if (b.t === 'gif') out += `<img class="docGif" src="${esc(b.text)}" alt="GIF" draggable="false" loading="lazy">`;
    else if (b.t === 'table') out += `<table>${(b.rows || []).map((r, i) => `<tr>${r.map(cell => i ? `<td>${esc(cell)}</td>` : `<th>${esc(cell)}</th>`).join('')}</tr>`).join('')}</table>`;
    else out += t ? `<p>${t}</p>` : '';
    n++;
  }
  return out;
}
function docHTML(c, lockedBy) {
  const who = lockedBy ? S.board.people[lockedBy]?.name + ' düzenliyor…' : (c.author || 'Biri') + (c.time ? ' · ' + hhmm(c.time) : '');
  return `<div class="postHandle"><span>BELGE</span>${lockedBy ? `<span class="chip lockc">✎ ${esc(S.board.people[lockedBy]?.name || '')}</span>` : ''}<span class="grow"></span>
      <button class="pEdit" title="${c.locked ? 'Katman kilitli' : 'Düzenle'}" ${lockedBy || c.locked ? 'disabled' : ''}>${lockedBy || c.locked ? I.lock : I.pen}</button></div>
    <div class="docBody">${blocksHTML(c.blocks, 60) || '<p class="dim">Boş belge</p>'}</div>
    <div class="postFoot"><span class="pic">${esc(initials(lockedBy ? S.board.people[lockedBy]?.name : c.author))}</span><span>${esc(who)}</span></div>`;
}
// Ticking a to-do on the canvas: take the lease, write, give it back.
world.addEventListener('change', e => {
  const cb = e.target.closest('[data-dt]'); if (!cb) return;
  e.stopImmediatePropagation();
  const c = card(cb.closest('.card').dataset.id), i = +cb.dataset.dt;
  if (!canEditHere()) { cb.checked = !cb.checked; deniedToast('write'); return; }
  if (!c || c.locked || (c.owner && c.owner !== S.me)) { cb.checked = !cb.checked; toast('Bu belge şu an düzenleniyor'); return; }
  const blocks = c.blocks.map(b => ({ ...b })); blocks[i].done = cb.checked;
  quickWrite(c, { blocks });
  if (cb.checked) { const r = cb.getBoundingClientRect(); burst(r.x + 8, r.y + 8); }
}, true);

function renderDocEditor(c) {
  const ov = $('#editor');
  if (edState?.id === c.id) return;
  edState = { id: c.id, doc: true, blocks: (c.blocks?.length ? c.blocks : [{ t: 'p', text: '' }]).map(b => ({ ...b, rows: b.rows?.map(r => [...r]) })), confirm: false, slash: null };
  ov.hidden = false;
  ov.innerHTML = `<div class="editNote editDoc" role="dialog" aria-label="Belgeyi düzenle">
    <div class="eHead">${I.lock}<span>Düzenleme kilidi sende · “/” yaz: başlık, liste, tablo…</span><button data-a="close" title="Bitir (Esc)" aria-label="Bitir">${I.x}</button></div>
    <input class="eTitle" aria-label="Belge adı" maxlength="80" value="${esc(c.title)}" placeholder="Belge adı">
    <div class="dBlocks"></div>
    <div class="eFoot"></div></div>`;
  buildDoc(); buildFoot();
  const t = $('.eTitle', ov);
  t.addEventListener('input', write);
  t.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); focusBlock(0); } });
  requestAnimationFrame(() => { if (/^Yeni /.test(c.title)) { t.focus(); t.select(); } else focusBlock(edState.blocks.length - 1, true); });
}
function buildDoc() {
  const box = $('#editor .dBlocks'); let ol = 0;
  box.innerHTML = edState.blocks.map((b, i) => {
    ol = b.t === 'ol' ? ol + 1 : 0;
    const mark = b.t === 'ul' ? '<span class="dMark">•</span>' : b.t === 'ol' ? `<span class="dMark">${ol}.</span>` : b.t === 'todo' ? `<input type="checkbox" class="dChk" data-i="${i}" ${b.done ? 'checked' : ''} aria-label="Tamamlandı">` : '';
    let ctl;
    if (b.t === 'hr') ctl = '<hr class="dHr">';
    else if (b.t === 'gif') ctl = `<img class="dGif" src="${esc(b.text)}" alt="GIF">`;
    else if (b.t === 'table') ctl = `<div class="dTable"><table>${b.rows.map((r, ri) => `<tr>${r.map((cell, ci) => `<td><input class="dCell${ri ? '' : ' th'}" data-i="${i}" data-r="${ri}" data-c="${ci}" value="${esc(cell)}" aria-label="Hücre"></td>`).join('')}</tr>`).join('')}</table>
        <div class="dTblBtns"><button data-tb="row" data-i="${i}">+ Satır</button><button data-tb="col" data-i="${i}">+ Sütun</button></div></div>`;
    else ctl = `<textarea class="dIn t-${b.t}${b.done ? ' done' : ''}" data-i="${i}" rows="1" placeholder="${i === edState.blocks.length - 1 && !b.text ? (b.t === 'p' ? '“/” ile blok seç ya da yaz…' : BLOCKS.find(x => x[0] === b.t)[1]) : ''}" aria-label="${BLOCKS.find(x => x[0] === b.t)[1]}">${esc(b.text || '')}</textarea>`;
    return `<div class="dRow r-${b.t}" data-i="${i}">${mark}${ctl}<button class="dDel" data-del="${i}" title="Bloğu sil" aria-label="Bloğu sil">${I.x}</button></div>`;
  }).join('') + '<button class="addTask dAdd" data-a="addblock">' + I.plus + esc(tr('Blok ekle')) + '</button>';
  $$('#editor .dIn').forEach(grow);
}
const grow = ta => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
function focusBlock(i, end) {
  const el = $(`#editor .dRow[data-i="${i}"] .dIn, #editor .dRow[data-i="${i}"] .dCell`);
  if (!el) return;
  el.focus();
  if (el.tagName === 'TEXTAREA') { const p = end === false ? 0 : el.value.length; el.setSelectionRange(p, p); }
}
function setBlocks(fn, focus, end) { fn(edState.blocks); if (!edState.blocks.length) edState.blocks.push({ t: 'p', text: '' }); buildDoc(); write(); if (focus != null) focusBlock(focus, end); }
function convert(i, t) {
  setBlocks(bs => {
    const b = bs[i];
    if (t === 'table') { bs[i] = { t, rows: [['', '', ''], ['', '', ''], ['', '', '']] }; }
    else if (t === 'hr') { bs[i] = { t: 'hr' }; bs.splice(i + 1, 0, { t: 'p', text: '' }); }
    else if (t === 'gif') { b.text = b.text?.startsWith('/') ? '' : b.text; setTimeout(() => openGifs({ mode: 'doc', index: i }), 0); }
    else bs[i] = { t, text: b.text?.startsWith('/') ? '' : (b.text || ''), done: false };
  }, t === 'hr' ? i + 1 : i);
}
// "/" menu
function slashOpen(ta) {
  const i = +ta.dataset.i, q = ta.value.slice(1).toLocaleLowerCase('tr');
  const items = BLOCKS.filter(b => !q || b[1].toLocaleLowerCase('tr').includes(q) || tr(b[1]).toLocaleLowerCase('tr').includes(q) || b[0].startsWith(q));
  closeSlash();
  if (!items.length) return;
  edState.slash = { i, items, sel: 0 };
  const r = ta.getBoundingClientRect();
  const m = document.createElement('div'); m.className = 'slashMenu'; m.id = 'slashMenu';
  m.innerHTML = `<div class="smHead">Blok türü</div>` + items.map((b, k) => `<button data-sm="${b[0]}" class="${k ? '' : 'on'}"><span class="smIco">${esc(b[3])}</span><span><b>${b[1]}</b><small>${b[2]}</small></span></button>`).join('');
  document.body.append(m);
  const top = r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6;
  Object.assign(m.style, { left: Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px', top: Math.max(8, top) + 'px' });
}
function closeSlash() { $('#slashMenu')?.remove(); if (edState) edState.slash = null; }
function slashMove(d) {
  const s = edState.slash; s.sel = (s.sel + d + s.items.length) % s.items.length;
  $$('#slashMenu [data-sm]').forEach((b, k) => { b.classList.toggle('on', k === s.sel); if (k === s.sel) b.scrollIntoView({ block: 'nearest' }); });
}
document.addEventListener('pointerdown', e => {
  const b = e.target.closest('#slashMenu [data-sm]');
  if (b) { e.preventDefault(); const i = edState.slash.i; closeSlash(); convert(i, b.dataset.sm); }
  else if (!e.target.closest('#slashMenu')) closeSlash();
}, true);
const SHORTCUTS = [[/^#\s$/, 'h1'], [/^##\s$/, 'h2'], [/^###\s$/, 'h3'], [/^[-*]\s$/, 'ul'], [/^1[.)]\s$/, 'ol'], [/^\[\s?\]\s$/, 'todo'], [/^>\s$/, 'quote'], [/^```$/, 'code'], [/^---$/, 'hr']];
$('#editor').addEventListener('input', e => {
  if (!edState?.doc) return;
  const ta = e.target;
  if (ta.classList.contains('dCell')) { edState.blocks[+ta.dataset.i].rows[+ta.dataset.r][+ta.dataset.c] = ta.value; write(); return; }
  if (ta.classList.contains('dChk')) { edState.blocks[+ta.dataset.i].done = ta.checked; buildDoc(); write(); return; }
  if (!ta.classList.contains('dIn')) return;
  const i = +ta.dataset.i, b = edState.blocks[i];
  b.text = ta.value; grow(ta);
  const sc = b.t === 'p' && SHORTCUTS.find(([re]) => re.test(ta.value)); // markdown shortcuts
  if (sc) { b.text = ''; convert(i, sc[1]); return; }
  if (ta.value.startsWith('/') && !ta.value.includes('\n') && ta.value.length < 20) slashOpen(ta); else closeSlash();
  write();
}, true);
$('#editor').addEventListener('keydown', e => {
  if (!edState?.doc) return;
  const ta = e.target;
  if (edState.slash && ta.classList.contains('dIn')) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); slashMove(e.key === 'ArrowDown' ? 1 : -1); return; }
    if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); const s = edState.slash; closeSlash(); convert(s.i, s.items[s.sel][0]); return; }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSlash(); return; }
  }
  if (ta.classList.contains('dCell') && e.key === 'Enter') { e.preventDefault(); const i = +ta.dataset.i; setBlocks(bs => bs.splice(i + 1, 0, { t: 'p', text: '' }), i + 1); return; }
  if (!ta.classList.contains('dIn')) return;
  const i = +ta.dataset.i, b = edState.blocks[i];
  if (e.key === 'Enter' && !e.shiftKey && b.t !== 'code') {
    e.preventDefault();
    if (['ul', 'ol', 'todo', 'quote'].includes(b.t) && !ta.value) { convert(i, 'p'); return; } // empty list item ends the list
    const rest = ta.value.slice(ta.selectionEnd); b.text = ta.value.slice(0, ta.selectionStart);
    const t = ['ul', 'ol', 'todo'].includes(b.t) ? b.t : 'p';
    setBlocks(bs => bs.splice(i + 1, 0, { t, text: rest, done: false }), i + 1, false);
  } else if (e.key === 'Backspace' && ta.selectionStart === 0 && ta.selectionEnd === 0) {
    if (b.t !== 'p') { e.preventDefault(); convert(i, 'p'); return; }
    if (i === 0) return;
    e.preventDefault();
    const prev = edState.blocks[i - 1];
    if (TEXTY.has(prev.t)) { const at = (prev.text || '').length; prev.text = (prev.text || '') + ta.value; setBlocks(bs => bs.splice(i, 1)); const p = $(`#editor .dRow[data-i="${i - 1}"] .dIn`); p.focus(); p.setSelectionRange(at, at); }
    else setBlocks(bs => bs.splice(i - 1, 1), i - 1);
  } else if (e.key === 'ArrowUp' && ta.selectionStart === 0 && i > 0) { e.preventDefault(); focusBlock(i - 1); }
  else if (e.key === 'ArrowDown' && ta.selectionEnd === ta.value.length && i < edState.blocks.length - 1) { e.preventDefault(); focusBlock(i + 1, false); }
}, true);
$('#editor').addEventListener('click', e => {
  if (!edState?.doc) return;
  const del = e.target.closest('[data-del]');
  if (del) { const i = +del.dataset.del; setBlocks(bs => bs.splice(i, 1), Math.max(0, i - 1)); return; }
  const tb = e.target.closest('[data-tb]');
  if (tb) { const b = edState.blocks[+tb.dataset.i]; setBlocks(() => { if (tb.dataset.tb === 'row') b.rows.push(b.rows[0].map(() => '')); else if (b.rows[0].length < 12) b.rows.forEach(r => r.push('')); }); return; }
  if (e.target.closest('[data-a="addblock"]')) { e.stopPropagation(); setBlocks(bs => bs.push({ t: 'p', text: '' }), edState.blocks.length); }
}, true);

/* ---------- stamps and voting ---------- */

const STAMPS = ['👍', '❤️', '⭐', '🔥', '😂', '🎉', '❓', '✅'];
const openCms = c => (c.comments || []).filter(k => !k.done).length; // resolved ones are out of the way
function socialHTML(c) {
  const groups = {};
  for (const st of c.stamps || []) (groups[st.e] ||= []).push(st.who);
  const v = S.board.vote, marks = v ? v.marks.filter(m => m.card === c.id) : [];
  const mine = marks.filter(m => m.who === S.name).length;
  let html = Object.entries(groups).map(([e, who]) => `<button class="stampB${who.includes(S.name) ? ' on' : ''}" data-stamp="${e}" title="${esc(who.join(', '))}">${e}<b>${who.length > 1 ? who.length : ''}</b></button>`).join('');
  if (v?.open) html += `<button class="voteB${mine ? ' on' : ''}" data-vote title="${mine ? `Bu karta ${mine} oy verdin · sağ tık: geri al` : 'Oy ver'}">🗳️ ${mine || '+'}</button>${mine ? '<button class="voteB minus" data-unvote title="Oyunu geri al">−</button>' : ''}`;
  if (openCms(c)) html = `<button class="stampB cm" data-comments title="${openCms(c)} yorum">${I.bubble}<b>${openCms(c)}</b></button>` + html;
  if (v && !v.open && marks.length) html += `<span class="voteB res" title="${esc(marks.map(m => m.who).join(', '))}">🗳️ ${marks.length}</span>`;
  return html ? `<div class="social">${html}</div>` : '';
}
world.addEventListener('click', e => {
  const cmb = e.target.closest('[data-comments]');
  if (cmb) { openComments(card(cmb.closest('.card').dataset.id)); return; }
  const st = e.target.closest('[data-stamp]'), vb = e.target.closest('[data-vote]'), un = e.target.closest('[data-unvote]');
  if (!st && !vb && !un) return;
  const c = card(e.target.closest('.card').dataset.id); if (!c) return;
  if (st) send({ type: 'stamp', id: c.id, name: st.dataset.stamp });
  if (un) send({ type: 'unvote', id: c.id });
  if (vb) {
    const v = S.board.vote, used = v.marks.filter(m => m.who === S.name).length;
    if (used >= v.max) { toast(`Oyların bitti (${v.max}/${v.max}). Geri almak için − düğmesini kullan.`); return; }
    send({ type: 'vote', id: c.id }); const r = vb.getBoundingClientRect(); burst(r.x + r.width / 2, r.y);
  }
});
world.addEventListener('contextmenu', e => { if (e.target.closest('[data-vote]')) { e.preventDefault(); send({ type: 'unvote', id: e.target.closest('.card').dataset.id }); } });
function openStampPop() {
  const pop = $('#stampPop'), b = $('#stampBtn').getBoundingClientRect();
  pop.innerHTML = STAMPS.map(e => `<button data-pick="${e}" class="${e === S.stamp ? 'on' : ''}" title="${e} damgası">${e}</button>`).join('') + '<span class="spHint">Karta tıkla: damga bas · tekrar tıkla: kaldır</span>';
  pop.hidden = false;
  pop.style.left = Math.max(8, b.left + b.width / 2 - pop.offsetWidth / 2) + 'px';
  pop.style.top = b.top - pop.offsetHeight - 10 + 'px';
}
$('#stampPop').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (!b) return; S.stamp = b.dataset.pick; localStorage.stamp = S.stamp; openStampPop(); });
function stampPuff(x, y) {
  const s = document.createElement('div'); s.className = 'stampPuff'; s.textContent = S.stamp;
  Object.assign(s.style, { left: x + 'px', top: y + 'px' }); document.body.append(s); setTimeout(() => s.remove(), 700);
}
const LOG_COUNT = /^(\d+ öğe|Oylama|Şekil)$/; // titles the server wrote, not a person
function renderVote() {
  const v = S.board?.vote, sec = $('#voteSec'), bar = $('#voteBar');
  const used = v ? v.marks.filter(m => m.who === S.name).length : 0;
  if (!v) sec.innerHTML = `<div class="tpRow"><b>Oylama</b><span class="grow"></span><select id="voteMax" aria-label="Kişi başı oy">${[1, 2, 3, 5, 10].map(n => `<option value="${n}" ${n === 3 ? 'selected' : ''}>${n} oy</option>`).join('')}</select><button class="primary" id="voteNew">Yeni oylama</button></div><div class="mHint">Herkes kartlara oy verir; en çok oy alanlar öne çıkar. “Önce hangisini yapalım?” için birebir.</div>`;
  else if (v.open) sec.innerHTML = `<div class="tpRow"><b>Oylama sürüyor</b><span class="grow"></span><button class="primary" id="voteEnd">Bitir</button></div><div class="mHint">${esc(v.by)} başlattı · senin ${v.max - used}/${v.max} oyun kaldı. Kartlardaki 🗳️ düğmesine bas. Oylar bitene kadar gizli.</div>`;
  else {
    const counts = {};
    for (const m of v.marks) counts[m.card] = (counts[m.card] || 0) + 1;
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
    sec.innerHTML = `<div class="tpRow"><b>Oylama sonucu</b><span class="grow"></span><button id="voteRoute" ${top.length ? '' : 'disabled'}>Rotaya ekle</button><button id="voteClear">Temizle</button></div>
      ${top.length ? top.map(([id, n], i) => `<button class="vRes" data-go="${id}"><span>${i + 1}</span><b>${esc(card(id)?.title || '…')}</b><em>${n} oy</em></button>`).join('') : '<div class="mHint">Kimse oy vermedi.</div>'}`;
  }
  bar.hidden = !v?.open;
  if (v?.open) bar.innerHTML = `🗳️ <b>Oylama açık</b> · ${v.max - used}/${v.max} oyun kaldı · ${v.voters ? `${v.voters} kişi oy verdi` : 'oylar bitene kadar gizli'}${can('vote') ? ' <button id="voteEnd2">Bitir</button>' : ''}`;
}
$('#voteSec').addEventListener('click', e => {
  if (e.target.id === 'voteNew') send({ type: 'voteStart', index: +$('#voteMax').value });
  if (e.target.id === 'voteEnd') send({ type: 'voteEnd' });
  if (e.target.id === 'voteClear') send({ type: 'voteClear' });
  if (e.target.id === 'voteRoute') {
    const counts = {}; for (const m of S.board.vote.marks) counts[m.card] = (counts[m.card] || 0) + 1;
    const ids = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([id]) => id).filter(id => !card(id)?.kind);
    send({ type: 'route', route: [...ids, ...S.board.route.filter(id => !ids.includes(id))] }); toast('En çok oy alanlar odak rotasının başına eklendi');
  }
  const g = e.target.closest('[data-go]'); if (g) { S.sel = g.dataset.go; flyTo(g.dataset.go); render(); }
});
$('#voteBar').addEventListener('click', e => { if (e.target.id === 'voteEnd2') send({ type: 'voteEnd' }); });
$('#docBtn').onclick = newDoc;

/* ---------- images: pick, drop, paste ---------- */

async function uploadImages(files, at) {
  const imgs = [...files].filter(f => /^image\/(png|jpe?g|gif|webp)$/.test(f.type));
  if (!imgs.length) { toast('Yalnızca PNG, JPEG, GIF ya da WebP resim eklenebilir'); return; }
  if (S.locked || !S.board) return;
  let { x, y } = at || {};
  for (const f of imgs) {
    if (f.size > 15 * 1024 * 1024) { toast(`${f.name}: en çok 15 MB`); continue; }
    const fd = new FormData(); fd.append('file', f);
    toast('Resim yükleniyor…');
    try {
      const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/upload?token=${encodeURIComponent(token(S.canvas))}`, { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) { toast(j.error || 'Yüklenemedi'); continue; }
      const [nw, nh] = await new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.onerror = () => res([400, 300]); im.src = j.url; });
      const k = Math.min(1, 480 / nw, 480 / nh), w = Math.round(nw * k), h = Math.round(nh * k);
      const p = at ? { x, y } : roomFor(w, h);
      send({ type: 'image', image: j.url, name: f.name.replace(/\.[^.]+$/, '') || 'Resim', x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), w, h });
      x += 40; y += 40;
    } catch { toast('Yüklenemedi'); }
  }
}
$('#imageBtn').onclick = () => $('#fileIn').click();
$('#fileIn').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
let dragDepth = 0;
addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; $('#dropHint').hidden = false; } });
addEventListener('dragleave', e => { if ([...e.dataTransfer.types].includes('Files') && --dragDepth <= 0) { dragDepth = 0; $('#dropHint').hidden = true; } });
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; $('#dropHint').hidden = true;
  if (!e.target.closest('#stage')) return;
  const w = toWorld(e.clientX, e.clientY);
  const comp = e.dataTransfer.getData('text/x-comp');
  if (comp) { send({ type: 'instance', comp, x: Math.round(w.x - CARD_W / 2), y: Math.round(w.y - CARD_H / 2) }); return; }
  const gif = e.dataTransfer.getData('text/x-gif');
  if (gif) { dropGif(JSON.parse(gif), e, w); return; }
  if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files, w);
});
addEventListener('paste', e => {
  if (e.target.closest('input, textarea')) return;
  const files = [...(e.clipboardData?.files || [])];
  if (files.length) { e.preventDefault(); uploadImages(files); }
});

/* ---------- zoom & top controls ---------- */

$('#zoomIn').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, S.view.z * 1.2);
$('#zoomOut').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, S.view.z / 1.2);
$('#zoomPct').onclick = () => fit();
// Tablet / phone: the zoom pill folds into a magnifier; tapping it opens − % +.
$('#zoomMag').onclick = e => { e.stopPropagation(); const z = $('.zoom'), open = !z.classList.contains('open'); z.classList.toggle('open', open); $('#zoomMag').setAttribute('aria-expanded', open); };
document.addEventListener('pointerdown', e => { if (!e.target.closest('.zoom')) { $('.zoom').classList.remove('open'); $('#zoomMag').setAttribute('aria-expanded', 'false'); } });
$('#calmBtn').onclick = () => toggleCalm();
$('#helpBtn').onclick = () => showHelp();
$('#peers').addEventListener('click', e => {
  const id = e.target.closest('.peer[data-pid]')?.dataset.pid;
  if (id && id !== S.me) followPerson(id); else if (e.target.closest('#peopleBtn')) togglePeople();
});
function toggleCalm() { S.calm = !S.calm; localStorage.calm = S.calm ? '1' : '0'; render(); toast(S.calm ? 'Sakin mod açık: ızgara, imleçler ve ayrıntılar gizlendi' : 'Sakin mod kapalı'); }

/* ---------- focus route ---------- */

function startFocus(from) {
  const r = S.board?.route.filter(id => card(id) && !card(id).hidden) || [];
  if (!r.length) { toast('Önce bir odak rotası çiz: rota aracı (R) ile kartlara sırayla tıkla'); setTool('route'); return; }
  stopEditing(); setTool('select'); S.sel = null;
  let i = from ?? S.board.route.findIndex(id => card(id) && !card(id).finished);
  if (i < 0) i = 0;
  S.focus = { i };
  document.body.classList.add('focusing');
  goStep(i);
}
function goStep(i) {
  const r = S.board.route;
  if (i >= r.length) { finishRoute(); return; }
  S.focus.i = Math.max(0, i);
  const c = card(r[S.focus.i]);
  if (!c) { goStep(i + 1); return; }
  render();
  flyTo(c.id, Math.min(1.6, Math.max(1.1, (innerHeight * 0.45) / sizeOf(c).h)));
  timerSet(c.minutes || 25, c.title, true);
}
function finishRoute() {
  exitFocus();
  confetti(260);
  modal(`<h2>Rota tamamlandı 🎉</h2><p>Tüm adımları bitirdin. Kendine küçük bir ödül ver: su, kısa yürüyüş ya da sevdiğin bir şarkı.</p><div class="mFoot"><span class="grow"></span><button class="primary" data-close>Harika</button></div>`);
}
function exitFocus(quiet) { if (!S.focus) return; S.focus = null; document.body.classList.remove('focusing'); if (!quiet) render(); }
function renderFocus() {
  const bar = $('#focusBar');
  bar.hidden = !S.focus;
  $('#focusBtn').classList.toggle('on', !!S.focus);
  $('#focusBtn').textContent = S.focus ? 'Odaktan çık' : 'Odaklan';
  if (!S.focus) return;
  if (!S.board.route.filter(card).length) { exitFocus(); return; }
  if (S.focus.i >= S.board.route.length) S.focus.i = S.board.route.length - 1;
  const c = card(S.board.route[S.focus.i]); if (!c) return;
  $('#fStep').textContent = `Odak rotası · Adım ${S.focus.i + 1}/${S.board.route.length}`;
  $('#fTitle').textContent = c.title;
  $('#fDots').innerHTML = S.board.route.map((id, i) => `<i class="${i === S.focus.i ? 'cur' : card(id)?.finished ? 'ok' : ''}"></i>`).join('');
  $('#fPrev').disabled = S.focus.i === 0;
  $('#fDone').textContent = c.finished ? '✓ Bitti · sonraki' : '✓ Bitti';
}
$('#focusBtn').onclick = () => S.focus ? exitFocus() : startFocus();
$('#fExit').onclick = () => exitFocus();
$('#fPrev').onclick = () => goStep(S.focus.i - 1);
$('#fSkip').onclick = () => goStep(S.focus.i + 1);
$('#fDone').onclick = () => {
  const id = S.board.route[S.focus.i], c = card(id);
  if (c && !c.finished) { send({ type: 'finish', id }); c.finished = true; }
  timerPause();
  const r = S.board.route, next = r.findIndex((x, j) => j > S.focus.i && !card(x)?.finished);
  if (next < 0 && r.every(x => !card(x) || card(x).finished)) { finishRoute(); return; }
  burst(innerWidth / 2, 70); toast(praise());
  goStep(next < 0 ? S.focus.i + 1 : next);
};
const praise = () => ['Bir adım daha! 💪', 'Süper, devam 🚀', 'Bitti, işte bu! ✨', 'Harika gidiyorsun 🌱', 'Tık! Bir iş eksildi ✅'][Math.floor(Math.random() * 5)];

/* ---------- timer ---------- */

const T = JSON.parse(localStorage.timer || 'null') || { total: 25 * 60, left: 25 * 60, end: 0, label: 'Odak zamanlayıcı' };
const fmt = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function timerSave() { localStorage.timer = JSON.stringify(T); }
function timerLeft() { return T.end ? Math.max(0, Math.round((T.end - Date.now()) / 1000)) : T.left; }
function timerSet(min, label, start) { T.total = T.left = Math.round(min * 60); T.end = 0; T.label = label || 'Odak zamanlayıcı'; if (start) timerStart(); timerSave(); timerTick(); }
function timerStart() { if (!T.end) { if (T.left <= 0) T.left = T.total; T.end = Date.now() + T.left * 1000; } timerSave(); timerTick(); focusShareSync(); }
function timerPause() { if (T.end) { T.left = timerLeft(); T.end = 0; timerSave(); timerTick(); focusShareSync(); } }
function timerTick() {
  const left = timerLeft();
  if (T.end && left <= 0) { T.end = 0; T.left = 0; timerSave(); timeUp(); focusShareSync(); }
  $('#timerTime').textContent = $('#bigTime').textContent = fmt(left);
  $('#timerLabel').textContent = T.label;
  $('#timerProg').style.strokeDashoffset = 94.25 * (1 - (T.total ? left / T.total : 0));
  $('#timerChip').classList.toggle('running', !!T.end);
  $('#timerPlay').innerHTML = T.end ? I.pause : I.play;
  $('#timerPlay').setAttribute('aria-label', T.end ? 'Duraklat' : 'Başlat');
  $$('.presets button').forEach(b => b.classList.toggle('on', +b.dataset.min * 60 === T.total));
  renderTitle();
}
function timeUp() {
  chime();
  if (!$('#modal').hidden) { toast('Süre doldu ⏰'); return; } // never over something being typed
  const inFocus = !!S.focus;
  modal(`<h2>Süre doldu ⏰</h2><p>${inFocus ? 'Bu adımı bitirdin mi? Bitmediyse sorun değil: 5 dakika daha ekleyebilir ya da mola verebilirsin.' : 'Kısa bir mola zamanı. Kalk, su iç, gözlerini dinlendir.'}</p>
    <div class="mFoot"><span class="grow"></span><button data-act="more">+5 dk</button><button data-act="break">5 dk mola</button>${inFocus ? '<button class="primary" data-act="done">✓ Bitti</button>' : '<button class="primary" data-close>Tamam</button>'}</div>`, act => {
    if (act === 'more') timerSet(5, T.label, true);
    if (act === 'break') timerSet(5, 'Mola ☕', true);
    if (act === 'done') $('#fDone').click();
  });
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification('Süre doldu', { body: T.label });
}
function chime() {
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)();
    [660, 880, 1100].forEach((f, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = f; o.connect(g); g.connect(a.destination); const t = a.currentTime + i * 0.18; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.start(t); o.stop(t + 0.55); });
  } catch {}
}
$('#timerChip').onclick = () => { $('#timerPop').hidden = !$('#timerPop').hidden; if (!$('#timerPop').hidden) loadSounds(); };
$('#tpClose').onclick = () => { $('#timerPop').hidden = true; };
$('#timerPlay').onclick = () => { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); T.end ? timerPause() : timerStart(); };
$('#timerReset').onclick = () => timerSet(T.total / 60, T.label);
$('#timerPlus').onclick = () => { if (T.end) T.end += 60000; else T.left += 60; T.total += 60; timerSave(); timerTick(); };
$('.presets').addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) timerSet(+b.dataset.min, S.focus ? T.label : 'Odak zamanlayıcı'); });
setInterval(timerTick, 1000);

/* ---------- calm sounds: loops from /sounds and YouTube ---------- */

const M = { list: null, playing: JSON.parse(localStorage.loops || '{}'), vol: +(localStorage.vol ?? 60), tab: localStorage.mtab || 'loops', audio: {}, yt: localStorage.yt || '' };
$('#volume').value = M.vol;
async function loadSounds() {
  if (!M.list) { try { M.list = await (await fetch('/api/sounds')).json(); } catch { M.list = []; } }
  renderLoops();
}
function renderLoops() { musicChip(); }
const loopVol = url => (M.vol / 100) * ((M.playing[url] ?? 70) / 100);
function toggleLoop(url) {
  let a = M.audio[url];
  if (!a) { a = M.audio[url] = new Audio(url); a.loop = true; }
  if (a.paused) { a.volume = loopVol(url); a.play().catch(() => toast('Çalınamadı')); if (M.playing[url] == null) M.playing[url] = 70; }
  else a.pause();
  localStorage.loops = JSON.stringify(M.playing);
  renderLoops();
}
function musicChip() { $('#timerChip').classList.toggle('music', Object.values(M.audio).some(a => !a.paused) || false); }
$('#volume').addEventListener('input', e => { M.vol = +e.target.value; localStorage.vol = M.vol; for (const [u, a] of Object.entries(M.audio)) a.volume = loopVol(u); });
function ytEmbed(url) {
  try {
    const u = new URL(url.trim());
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(u.hostname)) return null;
    const list = u.searchParams.get('list');
    let v = u.searchParams.get('v') || (u.hostname.endsWith('youtu.be') ? u.pathname.slice(1) : '');
    const m = u.pathname.match(/\/(embed|shorts|live)\/([\w-]{6,})/); if (m) v = m[2];
    if (list && /^[\w-]+$/.test(list)) return `https://www.youtube-nocookie.com/embed/${v && /^[\w-]+$/.test(v) ? v : 'videoseries'}?list=${list}&autoplay=1&loop=1`;
    if (v && /^[\w-]{6,}$/.test(v)) return `https://www.youtube-nocookie.com/embed/${v}?autoplay=1&loop=1&playlist=${v}`;
  } catch {}
  return null;
}

/* ---------- brain dump, name, help ---------- */

function brainDump() {
  modal(`<h2>Beyin boşaltma 🧠</h2><p>Aklındaki her şeyi yaz, düşünmeden. Her satır panoda ayrı bir not olur; sonra sıralarsın.</p>
    <textarea id="dumpText" placeholder="Faturayı öde&#10;Annemi ara&#10;Sunum için görsel bul&#10;…"></textarea>
    <div class="mFoot"><span class="grow" id="dumpCount">0 not</span><button data-close>Vazgeç</button><button class="primary" data-act="dump">Panoya dök <small>⌘↵</small></button></div>`, act => {
    if (act !== 'dump') return;
    const ls = $('#dumpText').value.split('\n').map(s => s.trim()).filter(Boolean);
    if (!ls.length) return;
    // Put the new notes in free space below everything on the board, then show them.
    const cards = visible();
    let x = viewCenter().x - (Math.min(4, ls.length) * 300) / 2, y = viewCenter().y - CARD_H / 2;
    if (cards.length) { x = Math.min(...cards.map(c => c.x)); y = Math.max(...cards.map(c => c.y + sizeOf(c).h)) + 80; }
    send({ type: 'dump', lines: ls, x: Math.round(x), y: Math.round(y), color: S.lastColor });
    setTimeout(() => fit(), 250);
    toast(`${ls.length} not panoya eklendi. Şimdi en önemli 3 tanesini rotaya ekle.`);
  });
  const ta = $('#dumpText');
  ta.focus();
  ta.addEventListener('input', () => { $('#dumpCount').textContent = ta.value.split('\n').filter(s => s.trim()).length + ' not'; });
  ta.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('[data-act="dump"]').click(); } });
}
$('#dumpBtn').onclick = brainDump;
$('#compBtn').onclick = () => openComponents();

// The first visit must give a name: nobody stays an anonymous "Misafir".
function askName(first) {
  if (S.locked === 'noaccess') return; // the no-access screen stays up; there is nothing to name yourself for
  modal(`<h2>${first ? 'Hoş geldin 👋' : 'Adın'}</h2><p>${first ? 'Başlamadan önce adını yaz.' : 'Canvasta görünecek ad'}</p>
    <input type="text" id="nameIn" maxlength="32" value="${esc(S.name)}" placeholder="Adın" autocomplete="name" ${S.user ? 'disabled title="Adın hesabından gelir"' : ''}>
    <div class="colors">${PEER_COLORS.map((c, i) => `<button class="peer${i === S.color ? ' me' : ''}" data-pc="${i}" style="background:${c}" aria-label="Renk ${i + 1}"></button>`).join('')}</div>
    <div class="mFoot"><span class="grow"></span>${first ? '' : '<button data-close>Vazgeç</button>'}<button class="primary" data-act="save" data-keep ${S.name ? '' : 'disabled'}>${first ? 'Başla' : 'Kaydet'}</button></div>`, act => {
    const v = $('#nameIn').value.trim();
    if (act !== 'save' || !v) return false;
    S.name = v; localStorage.name = v; if (!S.user) localStorage.nameMine = '1';
    send({ type: 'join', name: S.name, color: S.color });
    closeModal();
    return false;
  }, { required: first });
  const inp = $('#nameIn');
  inp.focus(); inp.select();
  inp.addEventListener('input', () => { $('[data-act="save"]').disabled = !inp.value.trim(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="save"]').click(); });
  $('.colors').addEventListener('click', e => { const b = e.target.closest('[data-pc]'); if (!b) return; S.color = +b.dataset.pc; localStorage.color = S.color; $$('.colors .peer').forEach(x => x.classList.toggle('me', x === b)); });
}

/* ---------- modal, toast, confetti ---------- */

let modalCb = null, modalOpts = {};
function modal(html, cb, opts = {}) { modalCb = cb || null; modalOpts = opts; $('#modalBox').innerHTML = html; $('#modal').hidden = false; $('#modalBox button.primary')?.focus(); }
function closeModal() { $('#modal').hidden = true; modalCb = null; modalOpts = {}; stage.focus(); }
$('#modal').addEventListener('click', async e => {
  if (e.target.closest('[data-close]') || (e.target.id === 'modal' && !modalOpts.required)) { closeModal(); return; }
  const a = e.target.closest('[data-act]'); if (!a || a.disabled) return;
  const cb = modalCb, keep = a.hasAttribute('data-keep');
  if (!keep) closeModal();
  const res = await cb?.(a.dataset.act);
  if (keep && res !== false && !$('#modal').hidden) closeModal();
});
function askText(title, value, cb, placeholder = '') {
  modal(`<h2>${esc(title)}</h2><input type="text" id="askIn" maxlength="48" value="${esc(value)}" placeholder="${esc(placeholder)}"><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok">Tamam</button></div>`, () => { const v = $('#askIn').value.trim(); if (v) cb(v); });
  $('#askIn').focus(); $('#askIn').select();
  $('#askIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="ok"]').click(); });
}
function confirmBox(title, text, okLabel, cb) {
  modal(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" style="background:#d93f3f;color:#fff">${esc(okLabel)}</button></div>`, () => cb());
}
function toast(text) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
  $('#toasts').append(t); setTimeout(() => t.remove(), 2600);
  while ($('#toasts').children.length > 3) $('#toasts').firstChild.remove();
}
const cv = $('#confetti'), cx = cv.getContext('2d'); let parts = [], confRaf = 0;
function spawn(x, y, n, spread) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cols = ['#0d99ff', '#f2753a', '#14ae5c', '#ffcd29', '#e0533d', '#9747ff'];
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * spread; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - spread * 0.6, r: 3 + Math.random() * 4, c: cols[i % cols.length], life: 60 + Math.random() * 40, rot: Math.random() * 6 }); }
  if (!confRaf) confRaf = requestAnimationFrame(confStep);
}
function confStep() {
  cv.width = innerWidth * devicePixelRatio; cv.height = innerHeight * devicePixelRatio; cx.scale(devicePixelRatio, devicePixelRatio);
  parts = parts.filter(p => p.life-- > 0);
  for (const p of parts) { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.vx *= 0.99; p.rot += 0.2; cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot); cx.globalAlpha = Math.min(1, p.life / 30); cx.fillStyle = p.c; cx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); cx.restore(); }
  confRaf = parts.length ? requestAnimationFrame(confStep) : 0;
  if (!confRaf) cx.clearRect(0, 0, innerWidth, innerHeight);
}
const burst = (x, y) => spawn(x, y, 26, 5);
const confetti = (n = 140) => { spawn(innerWidth * 0.3, innerHeight * 0.4, n / 2, 9); spawn(innerWidth * 0.7, innerHeight * 0.4, n / 2, 9); };

/* ---------- keyboard ---------- */

addEventListener('keydown', e => {
  const typing = e.target.closest('input, textarea');
  if (moreKeys(e, typing)) return;
  if (e.key === 'Escape') {
    if (!$('#modal').hidden) { if (!modalOpts.required) closeModal(); return; }
    if (S.editing) { stopEditing(); return; }
    if (!$('#timerPop').hidden) { $('#timerPop').hidden = true; return; }
    if (!$('#peoplePop').hidden) { togglePeople(false); return; }
    if (S.draw) { S.draw = null; $('#drawRect').hidden = true; setTool('select'); return; }
    if (S.ctxPop) { S.ctxPop = ''; renderCtx(); return; }
    if (S.focus) { exitFocus(); return; }
    if (S.tool !== 'select') { setTool('select'); return; }
    S.sel = null; S.selLink = null; render(); return;
  }
  if (typing || !$('#modal').hidden || S.editing || e.metaKey || e.ctrlKey || e.altKey || S.locked) return;
  if (e.key === ' ') { e.preventDefault(); if (!S.space) { S.space = true; document.body.classList.add('space'); } return; }
  const k = e.key.toLowerCase();
  const tools = { v: 'select', h: 'hand', n: 'note', t: 'tasks', l: 'link', r: 'route' };
  if (S.focus && k !== 'o') { if (k === 'arrowright') $('#fSkip').click(); if (k === 'arrowleft' && S.focus.i) $('#fPrev').click(); if (k === 'enter') $('#fDone').click(); return; }
  if (tools[k]) setTool(tools[k]);
  else if (k === 'b') { e.preventDefault(); brainDump(); }
  else if (k === 'i') $('#fileIn').click();
  else if (k === 'g') newKanban();
  else if (k === 'p') newCalendar();
  else if (k === 'u') setTool('section');
  else if (k === 'y') newDoc();
  else if (k === 'e') setTool(S.tool === 'stamp' ? 'select' : 'stamp');
  else if (k === 'k') $('#compBtn').click();
  else if (k === 'c') setSide(S.side || 'canvases');
  else if (k === 'o') S.focus ? exitFocus() : startFocus();
  else if (k === 's') toggleCalm();
  else if (k === 'm') cycleTheme();
  else if (k === 'd') setDrawer(S.drawer || 'notes');
  else if (k === 'f') fit();
  else if (k === '0') zoomAt(innerWidth / 2, innerHeight / 2, 1);
  else if (k === '+' || k === '=') zoomAt(innerWidth / 2, innerHeight / 2, S.view.z * 1.2);
  else if (k === '-') zoomAt(innerWidth / 2, innerHeight / 2, S.view.z / 1.2);
  else if (k === '?') showHelp();
  else if (k === 'enter' && S.sel) { e.preventDefault(); startEditing(S.sel); }
  else if ((k === 'delete' || k === 'backspace') && S.selLink) { send({ type: 'unlink', id: S.selLink }); S.selLink = null; }
  else if ((k === 'delete' || k === 'backspace') && S.sel) deleteCard(card(S.sel));
});
addEventListener('keyup', e => { if (e.key === ' ') { S.space = false; document.body.classList.remove('space'); } });
addEventListener('blur', () => { S.space = false; document.body.classList.remove('space'); });
addEventListener('resize', () => { placeCursors(); renderCtx(); });
setInterval(() => S.board && !S.drag && !S.resize && render(), 30000);

/* ---------- start ---------- */

setTool('select');
applyView();
timerTick();
renderSide();
// more.js starts the connection once it knows whether an account is needed.
