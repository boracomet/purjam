'use strict';
// The service worker: PurJam opens without internet, a text shared from another
// app becomes a quick note, and reminders come while the app is closed.
// The network always comes first, so a new version is never held back; what is
// kept here is only for when the network does not answer.

const SHELL = 'purjam-shell', DATA = 'purjam-data';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function keep(cache, key, res) {
  if (!res || !res.ok || res.redirected || res.type !== 'basic') return;
  try {
    const c = await caches.open(cache);
    if (key.includes('?')) for (const k of await c.keys(key, { ignoreSearch: true })) if (new URL(k.url).search !== key.slice(key.indexOf('?'))) await c.delete(k); // the build before this one
    await c.put(key, res);
  } catch {} // full, or not allowed here: the app works without it
}
async function trim(cache, prefix, most) {
  const c = await caches.open(cache), ks = (await c.keys()).filter(k => new URL(k.url).pathname.startsWith(prefix));
  for (const k of ks.slice(0, Math.max(0, ks.length - most))) await c.delete(k);
}
const soon = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('slow')), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });
async function netFirst(req, key, cache, ms = 0, other = key) {
  const net = fetch(req).then(r => { const k = typeof key === 'function' ? key(r) : key; if (k) keep(cache, k, r.clone()); return r; });
  try { return await (ms ? soon(net, ms) : net); } catch (e) {
    const had = await caches.match(other, { ignoreSearch: true, ignoreVary: true });
    if (had) return had;
    return net; // nothing kept: whatever the network says, however late
  }
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url), p = u.pathname;
  if (u.origin !== location.origin) return;
  if (req.method === 'POST' && p === '/note') { e.respondWith(shared(req)); return; }
  if (req.method !== 'GET' || req.headers.has('range')) return;
  if (req.mode === 'navigate') {
    if (p === '/' || p === '/app') e.respondWith(netFirst(req, r => r.headers.get('X-Page') === 'app' && '/app', SHELL, 6000, '/app'));
    else if (p === '/note') e.respondWith(netFirst(req, '/note', SHELL, 4000));
    return;
  }
  if (p.startsWith('/static/') && !p.startsWith('/static/music/')) {
    const key = p + u.search;
    e.respondWith(u.searchParams.has('v') ? caches.match(key, { ignoreVary: true }).then(had => had || netFirst(req, key, SHELL, 0, p)) : netFirst(req, key, SHELL, 0, p));
  } else if (p === '/api/me' || p === '/api/note') e.respondWith(netFirst(req, p, DATA, 6000));
  else if (p.startsWith('/uploads/')) { // never changes under one name
    e.respondWith(caches.match(p, { ignoreVary: true }).then(had => had || fetch(req).then(r => { e.waitUntil(keep(DATA, p, r.clone()).then(() => trim(DATA, '/uploads/', 150))); return r; })));
  }
});

// Shared from another app: kept for a moment, and the note page opens with it
async function shared(req) {
  try {
    const f = await req.formData(), t = k => String(f.get(k) || '').trim(), text = [t('title'), t('text'), t('url')].filter((x, i, a) => x && a.findIndex(y => y.includes(x)) === i).join('\n');
    await (await caches.open(DATA)).put('/offline/shared', new Response(text.slice(0, 20000)));
  } catch {}
  return Response.redirect('/note', 303);
}

// The app, once running, names what it needs to open again
self.addEventListener('message', e => {
  if (!e.data?.shell) return;
  e.waitUntil((async () => {
    const c = await caches.open(SHELL), want = [...e.data.shell], had = new Set();
    for (let key; (key = want.shift());) {
      if (had.has(key)) continue; had.add(key);
      if (key.includes('?') && await c.match(key, { ignoreVary: true })) continue;
      const r = await fetch(key).catch(() => null); if (!r) continue;
      if (/html/.test(r.headers.get('Content-Type'))) want.push(...[...(await r.clone().text()).matchAll(/(?:src|href)="(\/(?:static\/|manifest)[^"]+)"/g)].map(m => m[1])); // and what that page needs
      await keep(key.startsWith('/api/') ? DATA : SHELL, key, r);
    }
  })());
});

/* ---------- reminders (push.go) ---------- */

self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    if ((d.kind === 'soon' && open.some(c => c.visibilityState === 'visible' && new URL(c.url).pathname !== '/note')) ||
      (d.kind === 'support' && open.some(c => c.visibilityState === 'visible' && new URL(c.url).pathname === '/app'))) return; // the open app says it itself
    await self.registration.showNotification(d.title || 'PurJam', { body: d.body || '', tag: d.tag || undefined, icon: '/static/favicon-180.png?v=2', badge: '/static/badge-96.png', data: { url: d.url || '/app' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/app', location.origin).href;
  e.waitUntil((async () => {
    for (const c of await self.clients.matchAll({ type: 'window' })) if (['/', '/app'].includes(new URL(c.url).pathname)) { await c.focus(); c.postMessage({ go: url }); return; }
    await self.clients.openWindow(url);
  })());
});
