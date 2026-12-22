'use strict';
// Without internet: the last state of a canvas opens from this device, notes
// can be written, changed, ticked, moved and deleted, and all of it is sent
// when the connection is back. sw.js keeps the app itself.
//
// What changed here is kept per card together with how the card was before
// (off.cards). On the way back a card nobody else touched simply takes the
// change; one that someone else rewrote meanwhile is left alone, and mine is
// put beside it as a copy, so nothing is overwritten and nothing is lost.

let off = { cards: {}, links: [], out: [] }; // card id → { canvas, page, base?, now?, made?, gone? }
let hello = null, offSince = 0, offSaveT = 0;
const OFF_DATA = 'purjam-data', offKey = () => 'off:' + S.user.id;
const offline = () => !(S.ws && S.ws.readyState === 1);
const offCount = canvas => Object.values(off.cards).filter(e => !canvas || e.canvas === canvas).length + off.out.filter(o => !canvas || o.canvas === canvas).length;

function offSave() {
  if (!S.user) return;
  off.out = outbox;
  try { if (offCount()) localStorage[offKey()] = JSON.stringify(off); else localStorage.removeItem(offKey()); } catch { toast('Bu cihazda yer kalmadı; değişikliklerin bu sekme açık kaldıkça duruyor'); }
}
function offLoad() {
  try { off = { cards: {}, links: [], out: [], ...JSON.parse(localStorage[offKey()] || '{}') }; } catch {}
  outbox = off.out;
}

/* ---------- a change made here ---------- */

const offCopy = c => { const o = JSON.parse(JSON.stringify(c)); delete o.owner; return o; };
function offTouch(c, change) {
  const e = off.cards[c.id] ||= { canvas: S.canvas, page: c.page || '', base: offCopy(c) };
  change(c); e.now = offCopy(c);
}
function offAdd(c) {
  const n = { id: 'off-' + crypto.randomUUID(), title: '', body: '', done: [], tasks: false, x: 0, y: 0, color: 0, energy: 0, minutes: 0, author: S.name, time: Date.now(), ...c };
  const page = curPage(); if (page) n.page = page;
  for (const b of new Set([S.full, S.board])) b.cards.push(n);
  off.cards[n.id] = { canvas: S.canvas, page, made: true, now: offCopy(n) };
  return n;
}
function offDelete(c) {
  if (!c || c.locked) return;
  const e = off.cards[c.id];
  if (e?.made) delete off.cards[c.id]; else off.cards[c.id] = { canvas: S.canvas, base: e?.base || offCopy(c), gone: true };
  for (const b of new Set([S.full, S.board])) { b.cards = b.cards.filter(x => x.id !== c.id); b.links = (b.links || []).filter(l => l.from !== c.id && l.to !== c.id); b.route = (b.route || []).filter(id => id !== c.id); }
}
const offMove = m => { const c = card(m.id); if (c) offTouch(c, c => { c.x = m.x; c.y = m.y; }); };
const LOCAL = {
  create: m => { for (const c of S.board.cards) if (c.owner === S.me) c.owner = ''; offAdd({ title: m.tasks ? 'Yeni görev listesi' : 'Yeni not', tasks: !!m.tasks, x: m.x, y: m.y, color: m.color || 0 }).owner = S.me; },
  edit: m => { for (const c of S.board.cards) if (c.owner === S.me) c.owner = ''; const c = card(m.id); if (c) c.owner = S.me; },
  release: m => { const c = card(m.id); if (c?.owner === S.me) c.owner = ''; },
  write: m => { const c = card(m.id); if (c?.owner === S.me) offTouch(c, c => Object.assign(c, JSON.parse(JSON.stringify(m.data)))); },
  delete: m => offDelete(card(m.id)),
  move: m => { offMove(m); for (const id of m.ids || []) { /* a section's cards were already moved on screen */ const k = card(id); if (k && disp[id]) offMove({ id, x: disp[id].tx, y: disp[id].ty }); } },
  tick: m => { const c = card(m.id); if (c && !c.owner) offTouch(c, c => { c.done ||= []; while (c.done.length <= m.index) c.done.push(false); c.done[m.index] = !c.done[m.index]; }); },
  finish: m => { const c = card(m.id); if (c) offTouch(c, c => { c.finished = !c.finished; }); },
  dump: m => m.lines.slice(0, 60).forEach((l, i) => offAdd({ title: l.slice(0, 500), x: m.x + (i % 4) * 300, y: m.y + Math.floor(i / 4) * 250, color: m.color || 0 })),
  paste: m => {
    const ids = {}; for (const c of m.cards || []) ids[c.id] = offAdd({ ...c, id: 'off-' + crypto.randomUUID() }).id;
    for (const l of m.links || []) if (ids[l.from] && ids[l.to]) { const n = { ...l, id: 'off-' + crypto.randomUUID(), from: ids[l.from], to: ids[l.to] }; off.links.push(n); (S.board.links ||= []).push(n); }
  },
};
const NEEDS_NET = /^(kanban|calendar|doc|stamp|vote|unvote|voteStart|page(Add|Dup|Del|Move|Rename)|chatSend|canvas\w+|undo|redo|linkCard|code|mermaid|player\w+|lock|front|back|hideFrom|voiceJoin|comp\w*|resolve)$/;
const _sendO = send;
send = function (m) {
  if (!offline()) { _sendO(m); return; }
  if (!S.board || !S.canvas || S.locked || !S.user) { _sendO(m); return; }
  const batch = m.type === 'batch' && { move: () => m.moves.forEach(offMove), delete: () => m.ids.forEach(id => offDelete(card(id))) }[m.col];
  if (LOCAL[m.type] || batch) {
    if (!canEditHere()) return;
    batch ? batch() : LOCAL[m.type](m);
    offSave(); offBar(); scheduleRender(); return;
  }
  // cards made here have no place on the server yet
  if ([m.id, m.to, ...(m.ids || [])].some(id => String(id).startsWith('off-'))) { if (m.type !== 'page') toast('Bu kart henüz gönderilmedi; bağlanınca yapabilirsin'); return; }
  const had = outbox.length; _sendO(m);
  if (outbox.length !== had) { offSave(); offBar(); if (!['resize', 'batch'].includes(m.type)) toast('Bağlantı gelince canvasa eklenecek'); }
  else if (NEEDS_NET.test(m.type)) toast('Bunun için internet gerekiyor');
};

/* ---------- back online: send it (called by onMessage before anything else is sent) ---------- */

const OFF_TEXT = ['title', 'body', 'done', 'blocks', 'due', 'color', 'energy', 'minutes', 'gif'];
const offSame = (a, b, keys) => keys.every(k => JSON.stringify(a[k] || 0) === JSON.stringify(b[k] || 0));
function flushLocal(b) {
  if (!S.user || offline() || !b) return;
  const mine = Object.entries(off.cards).filter(([, e]) => e.canvas === S.canvas);
  if (edState && off.cards[edState.id]?.made) Object.assign(off.cards[edState.id].now, editorData()); // the last letters
  const sent = offCount(S.canvas), made = new Map(); let copies = 0;
  for (const [id, e] of mine) {
    const now = b.cards.find(c => c.id === id);
    if (e.made) { const k = b.pages?.some(p => p.id === e.page) ? e.page : ''; made.set(k, [...(made.get(k) || []), { ...e.now, id }]); }
    else if (e.gone) { if (now && !now.owner && offSame(now, e.base, OFF_TEXT)) { _sendO({ type: 'edit', id }); _sendO({ type: 'delete', id }); } }
    else {
      const wrote = !offSame(e.now, e.base, OFF_TEXT);
      if (!now) { if (wrote) made.set('', [...(made.get('') || []), { ...e.now, id }]); } // deleted meanwhile, but written here: it comes back
      else {
        if (now.x !== e.now.x || now.y !== e.now.y) if (!offSame(e.now, e.base, ['x', 'y'])) _sendO({ type: 'move', id, x: e.now.x, y: e.now.y });
        if (wrote && edState?.id !== id) {
          if (offSame(now, e.base, OFF_TEXT) && !now.owner && !now.locked) {
            const data = {}; for (const k of OFF_TEXT) if (!offSame(e.now, e.base, [k])) data[k] = e.now[k] ?? (k === 'done' || k === 'blocks' ? [] : typeof e.base[k] === 'number' ? 0 : '');
            _sendO({ type: 'edit', id }); _sendO({ type: 'write', id, data }); _sendO({ type: 'release', id });
          } else if (!offSame(now, e.now, OFF_TEXT)) { copies++; made.set(now.page || '', [...(made.get(now.page || '') || []), { ...e.now, id, x: now.x + 290, y: now.y }]); }
        }
        if (!!e.now.finished !== !!e.base.finished && !!now.finished === !!e.base.finished) _sendO({ type: 'finish', id });
      }
    }
    delete off.cards[id];
  }
  const back = curPage();
  for (const [page, cards] of made) {
    if (page && page !== back) _sendO({ type: 'page', id: page });
    for (let i = 0; i < cards.length; i += 80) { const part = cards.slice(i, i + 80), ids = new Set(part.map(c => c.id)); _sendO({ type: 'paste', cards: part, links: off.links.filter(l => ids.has(l.from) && ids.has(l.to)) }); }
    if (page && page !== back) _sendO({ type: 'page', id: back });
  }
  if (made.size) off.links = [];
  setTimeout(offSave, 0); // after the outbox went out too
  if (sent && offBar.shown) toast(copies ? 'Bir kart bu arada değişmişti; senin yazdığın yanına kopya olarak eklendi' : `Bağlandı · ${sent} değişiklik gönderildi`);
}

/* ---------- the last state of each canvas ---------- */

function offKeepBoard() {
  if (offSaveT || !S.user || !window.caches || offline()) return;
  offSaveT = setTimeout(() => (window.requestIdleCallback || setTimeout)(async () => {
    offSaveT = 0;
    if (!hello || !S.full || hello.canvas !== S.canvas || S.locked || localStorage['tok:' + S.canvas] || offline()) return; // one with a password stays behind it
    const m = { ...hello, canvases: S.canvases, board: { ...S.full, people: {} } };
    try {
      const c = await caches.open(OFF_DATA), pre = '/offline/board/';
      await c.put(pre + S.canvas, new Response(JSON.stringify({ user: S.user.id, at: Date.now(), m })));
      const ks = (await c.keys()).filter(k => new URL(k.url).pathname.startsWith(pre)); // the last eight
      for (const k of ks.slice(0, Math.max(0, ks.length - 8))) if (!k.url.endsWith(S.canvas)) await c.delete(k);
    } catch {}
  }), 4000);
}
async function offOpen() { // no connection and nothing on the screen yet
  if (S.board || !S.user || offOpen.busy) return;
  offOpen.busy = true;
  try {
    const id = S.canvas || localStorage['canvas:' + S.user.id], r = id && window.caches && await caches.match('/offline/board/' + id), d = r && await r.json();
    if (S.board || !offline()) return;
    if (!d || d.user !== S.user.id) { offBar(); return; }
    const m = d.m; m.id = 'offline'; m.board.people = { offline: { name: S.name, color: S.color } };
    for (const c of m.board.cards) delete c.owner;
    S.canvas = m.canvas; onMessage(m);
    for (const [cid, e] of Object.entries(off.cards)) { // what was changed here earlier
      if (e.canvas !== S.canvas) continue;
      for (const b of new Set([S.full, S.board])) {
        const i = b.cards.findIndex(c => c.id === cid);
        if (e.gone) { if (i >= 0) b.cards.splice(i, 1); } else if (i >= 0) b.cards[i] = { ...b.cards[i], ...e.now }; else if (e.made) b.cards.push({ ...e.now });
      }
    }
    for (const l of off.links) if (card(l.from) && card(l.to)) S.board.links.push(l);
    scheduleRender(); offBar();
  } catch {} finally { offOpen.busy = false; }
}

const _onMessageO = onMessage;
onMessage = function (m) {
  if (m.id && m.board && m.id !== 'offline') { hello = { ...m }; delete hello.token; }
  _onMessageO(m);
  if (m.id && m.id !== 'offline') { offSince = 0; offBar(); notesFlush(); }
  if (m.board || m.patch) offKeepBoard();
  if (m.id && offWant) { const w = offWant; offWant = ''; if (card(w)) setTimeout(() => goCard(w), 250); else S.pendingFly = w; }
};
const _statusO = status;
status = function () {
  _statusO();
  if (!S.live && !offSince && S.auth) {
    offSince = Date.now();
    for (const c of S.full?.cards || []) if (c.owner && c.owner !== S.me) c.owner = '';
    setTimeout(offBar, 3500);
  }
  if (!S.live && S.ws?.readyState === 3) offOpen(); // tried, and nobody answered
};
addEventListener('online', () => { if (offline() && S.auth && !S.locked && S.canvas) connect(); });

/* ---------- saying so ---------- */

const offEl = document.createElement('div'); offEl.id = 'offBar'; offEl.hidden = true; offEl.setAttribute('role', 'status'); document.body.append(offEl);
function offBar() {
  const n = S.user ? offCount(S.canvas) : 0, on = offline() && !S.locked && S.auth && !(S.auth.requireLogin && !S.user) && Date.now() - offSince > 3000 && !!offSince;
  offBar.shown = on || (offBar.shown && n > 0);
  const other = !offline() && S.user && Object.values(off.cards).concat(off.out).find(e => e.canvas !== S.canvas), name = other && S.canvases.find(c => c.id === other.canvas)?.name;
  const text = on ? (!S.board ? 'İnternet yok. Bu canvas bu cihazda henüz kayıtlı değil.' : !S.user ? 'İnternet yok, yeniden bağlanılıyor…' : n ? `İnternet yok · ${n} değişiklik bağlanınca gönderilecek` : 'İnternet yok · yazmaya devam et, bağlanınca gönderilir')
    : name ? `“${name}” canvasında gönderilmeyi bekleyen değişikliklerin var` : '';
  offEl.hidden = !text;
  offEl.innerHTML = text ? `<span data-user>${esc(tr(text))}</span>${name && !on ? `<button data-off="${esc(other.canvas)}">${esc(tr('Aç'))}</button>` : ''}` : '';
}
offEl.addEventListener('click', e => { const b = e.target.closest('[data-off]'); if (b) switchCanvas(b.dataset.off); });

/* ---------- quick notes that could not be sent (note.js) ---------- */

async function notesFlush() {
  if (!S.user) return;
  const k = 'notes:' + S.user.id; let list = []; try { list = JSON.parse(localStorage[k] || '[]'); } catch {}
  for (const n of list) {
    const r = await fetch('/api/note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(n) }).catch(() => null);
    if (!r || (!r.ok && r.status !== 400)) break;
    localStorage[k] = JSON.stringify(JSON.parse(localStorage[k] || '[]').filter(x => x.id !== n.id));
  }
}

/* ---------- start, sign out, links to a card ---------- */

let offWant = (location.hash.match(/card=([\w-]+)/) || [])[1] || '';
addEventListener('hashchange', () => { const id = (location.hash.match(/card=([\w-]+)/) || [])[1]; if (id && (location.hash.match(/c=([\w-]+)/) || [])[1] === S.canvas && card(id)) goCard(id); else if (id) offWant = id; });
const _loadKeysO = loadKeys;
loadKeys = function (...a) { const r = _loadKeysO(...a); if (S.user) offReady(); return r; }; // boot has just learnt who this is
function offReady() {
  offLoad();
  if (!('serviceWorker' in navigator)) return;
  if (localStorage.remind === '1') setTimeout(pushStart, 9000); // the browser may have given it a new address
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.go) location.href = e.data.go; });
  setTimeout(async () => { // all that is needed to open it again
    const r = await navigator.serviceWorker.ready;
    r.active?.postMessage({ shell: ['/app', '/note', '/api/me', '/api/note', ...new Set(performance.getEntriesByType('resource').map(x => new URL(x.name)).filter(u => u.origin === location.origin && u.pathname.startsWith('/static/') && !u.pathname.startsWith('/static/music/')).map(u => u.pathname + u.search))] });
  }, 6000);
}
// Signing out leaves nothing of the account on this device
const _apiO = api;
api = async function (url, ...a) { if (url === '/api/logout') await pushStop(); const r = await _apiO(url, ...a); if (url === '/api/logout') { hello = null; try { await caches.delete(OFF_DATA); await caches.delete('purjam-shell'); } catch {} } return r; };

/* ---------- reminders while the app is closed (push.go) ---------- */

const canPush = () => S.user && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const hole = t => tr(t.replace('{n}', '777')).replace('777', '{n}'); // the server puts the number in
async function pushStart(test) {
  if (!canPush() || Notification.permission !== 'granted') return;
  try {
    const r = await navigator.serviceWorker.ready, { key } = await fetch('/api/push').then(x => x.json());
    const raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    let sub = await r.pushManager.getSubscription();
    if (sub && String(new Uint8Array(sub.options.applicationServerKey || [])) !== String(raw)) { await sub.unsubscribe(); sub = null; } // the server's key changed
    sub ||= await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    const j = sub.toJSON();
    await _apiO('/api/push', { endpoint: j.endpoint, key: j.keys.p256dh, auth: j.keys.auth, zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC', test: !!test,
      words: { soon: hole('{n} dk sonra'), now: tr('Şimdi'), today: hole('Bugün {n} işin var'), test: tr('Hatırlatmalar açık 🔔'), testBody: tr('Kendi canvaslarındaki işleri uygulama kapalıyken de haber vereceğim.'),
        supTitle: tr('PurJam destek'), supGot: tr('Talebin alındı'), supAnswer: tr('Talebin yanıtlandı'), supNew: tr('Yeni destek talebi'), supMore: tr('Talebe yeni mesaj') } });
    localStorage.push = '1';
  } catch { delete localStorage.push; }
}
async function pushStop() {
  delete localStorage.push;
  try { const sub = await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager?.getSubscription(); if (sub) { await _apiO('/api/push/off', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); } } catch {}
}
$('#todayPop').addEventListener('change', e => { if (e.target.id === 'remindIn') e.target.checked ? pushStart() : pushStop(); });

/* ---------- on the phone ---------- */

let installAsk = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installAsk = e; });
function openPhone() {
  const link = location.origin + '/note', ios = /iPhone|iPad/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  modal(`<h2>Telefonunda PurJam</h2><p>Ana ekrana ekle: uygulama gibi açılır, internet yokken de çalışır.</p>
    <ol class="aiSteps"><li>Telefonunda bu adresi aç: ${aiCopy(location.origin + '/app')}</li><li>${ios ? 'Paylaş düğmesine bas, “Ana Ekrana Ekle”yi seç.' : 'Tarayıcı menüsünden “Ana ekrana ekle” ya da “Uygulamayı yükle”yi seç.'}</li><li>Aklına geleni tek dokunuşla yazmak için bunu da ekle: ${aiCopy(link)}</li></ol>
    <p class="aiNote">Android’de başka bir uygulamadan “Paylaş” deyip PurJam’i seçersen metin nota dönüşür.</p>
    <div class="mFoot"><span class="grow"></span>${installAsk ? '<button data-act="add" data-keep>Bu cihaza kur</button>' : ''}<button class="primary" data-act="note">Hızlı notu aç</button></div>`, act => {
    if (act === 'add') { installAsk?.prompt(); installAsk = null; closeModal(); return false; }
    if (act === 'note') location.href = '/note';
  });
}
$('#modal').addEventListener('click', async e => { const b = e.target.closest('[data-aiw=copy]'); if (!b || b.closest('.aiWin')) return; await navigator.clipboard?.writeText(b.parentElement.querySelector('code').textContent); b.textContent = tr('Kopyalandı ✓'); });
ACTIONS.push(['Telefonda kullan ve hızlı not', '', () => openPhone()]);
