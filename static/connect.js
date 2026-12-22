'use strict';
// /connect: an AI asked to be let in (OAuth, aikeys.go). The person sees who
// asks and says what it may do.
(async () => {
  const $ = s => document.querySelector(s);
  const err = m => { $('#err').textContent = m; $('#err').hidden = !m; };
  const r = await fetch('/api/ai/ask' + location.search).catch(() => null);
  if (r?.status === 401) { location.replace('/login?next=' + encodeURIComponent('/connect' + location.search)); return; }
  const d = await r?.json().catch(() => null);
  if (!r?.ok || !d) { err(d?.error || 'Bağlantı kurulamadı, tekrar dene'); return; }
  $('#app').textContent = d.name;
  $('#who').textContent = d.user.email || d.user.name;
  $('#to').textContent = d.to;
  for (const c of d.canvases) {
    const l = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span');
    i.type = 'checkbox'; i.value = c.id; s.textContent = c.name; s.dataset.user = ''; l.append(i, s); $('#pick').append(l);
  }
  $('#ask').hidden = false;
  const all = () => !!$('[name=c]:checked').value, picked = () => [...document.querySelectorAll('#pick input:checked')].map(i => i.value);
  const paint = () => { $('#pick').hidden = all(); $('#yes').disabled = !all() && !picked().length; };
  $('#ask').addEventListener('change', paint);
  const answer = async allow => {
    err('');
    const q = Object.fromEntries(new URLSearchParams(location.search));
    const res = await fetch('/api/ai/allow', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...q, allow, write: !!$('[name=w]:checked').value, canvases: all() ? [] : picked() }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (!res?.ok || !j?.to) { err(j?.error || 'Bağlantı kurulamadı, tekrar dene'); return; }
    location.assign(j.to);
  };
  $('#ask').addEventListener('submit', e => { e.preventDefault(); answer(true); });
  $('#no').onclick = () => answer(false);
})();
