'use strict';
// /note: write one thing down and be done. Without internet it waits on this
// device and goes out when the connection is back (here or in the app).
(async () => {
  const $ = s => document.querySelector(s), text = $('#text'), pick = $('#canvas'), say = (t, bad) => { $('#state').textContent = t; $('#state').className = bad ? 'bad' : ''; };
  const say2 = (t, n) => say(tr(t).replace('{n}', n));
  text.value = localStorage.noteDraft || '';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  // shared from another app (sw.js keeps it for a moment)
  try { const c = await caches.open('purjam-data'), r = await c.match('/offline/shared'); if (r) { text.value = [text.value, await r.text()].filter(Boolean).join('\n'); await c.delete('/offline/shared'); } } catch {}
  const paint = () => { $('#save').disabled = !text.value.trim() || !pick.value; };
  text.addEventListener('input', () => { localStorage.noteDraft = text.value; say(''); paint(); });
  text.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); $('#form').requestSubmit(); } });

  const r = await fetch('/api/note').catch(() => null);
  if (r?.status === 401) { location.replace('/login?next=/note'); return; }
  const d = r?.ok ? await r.json() : null;
  if (!d) { say('Bağlantı yok. Bir kez internetle açtıktan sonra çevrimdışı da çalışır.', true); return; }
  const key = 'notes:' + d.user, waiting = () => { try { return JSON.parse(localStorage[key] || '[]'); } catch { return []; } };
  for (const c of d.canvases) { const o = document.createElement('option'); o.value = c.id; o.textContent = c.name; pick.append(o); }
  const last = [localStorage.noteCanvas, localStorage['canvas:' + d.user]].find(id => d.canvases.some(c => c.id === id)); if (last) pick.value = last;
  $('#tasks').checked = localStorage.noteTasks === '1';
  const link = () => { $('#open').href = '/app#c=' + pick.value; };
  pick.addEventListener('change', () => { localStorage.noteCanvas = pick.value; link(); paint(); });
  $('#tasks').addEventListener('change', e => { localStorage.noteTasks = e.target.checked ? '1' : ''; });
  link(); paint();

  let busy = false;
  async function flush() {
    if (busy) return; busy = true;
    let sent = 0, last = '';
    try {
      for (const n of waiting()) {
        const r = await fetch('/api/note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(n) }).catch(() => null);
        if (!r || r.status >= 500 || r.status === 429) break;
        if (r.status === 401) { location.replace('/login?next=/note'); return; }
        if (!r.ok) { const j = await r.json().catch(() => ({})); say(j.error || 'Not eklenemedi', true); return; }
        localStorage[key] = JSON.stringify(waiting().filter(x => x.id !== n.id)); sent++; last = n;
      }
    } finally { busy = false; }
    const left = waiting().length;
    if (left) say2('İnternet yok · {n} not bekliyor', left);
    else if (sent) { say(sent > 1 ? tr('{n} not canvasına eklendi ✓').replace('{n}', sent) : 'Canvasına eklendi ✓'); $('#open').href = `/app#c=${last.canvas}&card=${last.id}`; }
  }
  $('#form').addEventListener('submit', e => {
    e.preventDefault(); const v = text.value.trim(); if (!v || !pick.value) return;
    const id = crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
    localStorage[key] = JSON.stringify([...waiting(), { id, canvas: pick.value, text: v, tasks: $('#tasks').checked }]);
    text.value = ''; delete localStorage.noteDraft; paint(); text.focus(); flush();
  });
  addEventListener('online', flush);
  setInterval(() => { if (waiting().length) flush(); }, 15000);
  flush(); text.focus();
})();
