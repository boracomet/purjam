'use strict';
// Feedback and support (support.go): the form that opens a ticket, from the
// Help menu or the account page, and the list with its conversation, which the
// account page shows to a person and the admin panel to the team.

const SUP_KINDS = [['bug', 'Sorun'], ['idea', 'Öneri'], ['question', 'Soru']];
const SUP_STATES = { open: 'Yanıt bekliyor', answered: 'Yanıtlandı', closed: 'Kapandı' };
const SUP_MAX = 5, SUP_FILE = 25 << 20, SUP_VIDEO = 50 << 20, SUP_ALL = 90 << 20;
const SUP_CLIP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 11.5l-7.6 7.6a4.6 4.6 0 0 1-6.5-6.5L12.8 4.7a3 3 0 0 1 4.3 4.3l-7.7 7.7a1.5 1.5 0 0 1-2.1-2.1l7-7"/></svg>';
const supL = typeof LOCALE === 'string' ? LOCALE : 'tr-TR';
const supSize = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : +(n / 1048576).toFixed(1) + ' MB';
const supWhen = t => new Date(t).toLocaleString(supL, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const supHue = s => [...(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

async function supPost(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Olmadı');
  return j;
}

/* ---------- the box to write in ---------- */

// supWriter fills el with a text box, a button for files and a send button.
// Files also come by paste and by drop. send(text, files, progress) returns a promise.
function supWriter(el, { ph, label, need, draft, send }) {
  const files = draft?.files || [];
  el.innerHTML = `<textarea class="supText" maxlength="5000" rows="${need ? 5 : 3}" placeholder="${esc(ph)}" aria-label="${esc(ph)}"></textarea>
    <div class="supFiles" hidden></div>
    <div class="supBar" hidden><i></i></div>
    <div class="supErr" role="alert" hidden></div>
    <div class="supActs"><button type="button" class="supAdd" title="Resim, video ya da dosya ekle">${SUP_CLIP}<span>Dosya ekle</span></button><small>En çok 5 dosya</small><span class="grow"></span><button type="button" class="supSend">${esc(label)}</button></div>
    <input type="file" multiple hidden>`;
  const q = s => el.querySelector(s), text = q('.supText'), pick = q('input[type=file]'), go = q('.supSend');
  const fail = m => { const e = q('.supErr'); e.textContent = m || ''; e.hidden = !m; };
  if (draft) text.value = draft.text || '';
  const keep = () => { if (draft) { draft.text = text.value; draft.files = files; } };
  const paint = () => {
    const box = q('.supFiles'); box.hidden = !files.length;
    box.querySelectorAll('img, video').forEach(x => URL.revokeObjectURL(x.src));
    box.innerHTML = files.map((f, i) => `<span class="supChip" data-user>${/^image\//.test(f.type) ? `<img src="${URL.createObjectURL(f)}" alt="">` : /^video\//.test(f.type) ? `<video src="${URL.createObjectURL(f)}" muted preload="metadata"></video>` : '<b>📄</b>'}<span>${esc(f.name)}<small>${supSize(f.size)}</small></span><button type="button" data-i="${i}" aria-label="Kaldır">×</button></span>`).join('');
  };
  const add = list => {
    fail('');
    for (const f of list) {
      if (files.length >= SUP_MAX) { fail('En çok 5 dosya eklenebilir'); break; }
      if (f.size > (/^video\//.test(f.type) ? SUP_VIDEO : SUP_FILE)) { fail('Dosya çok büyük (en çok 25 MB, video 50 MB)'); continue; }
      if (files.reduce((a, x) => a + x.size, f.size) > SUP_ALL) { fail('Dosyalar toplamda en çok 90 MB olabilir'); continue; }
      files.push(f);
    }
    keep(); paint();
  };
  q('.supAdd').onclick = () => pick.click();
  pick.onchange = () => { add(pick.files); pick.value = ''; };
  q('.supFiles').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { files.splice(+b.dataset.i, 1); keep(); paint(); } };
  text.oninput = () => { fail(''); keep(); };
  text.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); go.click(); } };
  el.onpaste = e => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); add(f); } e.stopPropagation(); };
  el.ondragover = e => { e.preventDefault(); el.classList.add('over'); };
  el.ondragleave = () => el.classList.remove('over');
  el.ondrop = e => { e.preventDefault(); e.stopPropagation(); el.classList.remove('over'); add(e.dataTransfer.files); };
  go.onclick = async () => {
    const t = text.value.trim();
    if (!t && (need || !files.length)) { fail(need ? 'Önce ne olduğunu birkaç kelimeyle yaz' : 'Bir şey yaz ya da dosya ekle'); text.focus(); return; }
    go.disabled = true; fail('');
    const bar = q('.supBar'); bar.hidden = !files.length;
    try {
      await send(t, files, p => { bar.firstElementChild.style.width = p * 100 + '%'; });
      if (draft) { draft.text = ''; draft.files = []; }
    } catch (x) { fail(x.message); go.disabled = false; bar.hidden = true; }
  };
  paint();
  return text;
}

function supSend(url, fields, files, progress) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const f of files) form.append('file', f, f.name);
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.upload.onprogress = e => { if (e.lengthComputable) progress(e.loaded / e.total); };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} x.status < 300 ? ok(j) : no(new Error(j.error || (x.status === 413 ? 'Dosyalar toplamda en çok 90 MB olabilir' : 'Olmadı'))); };
    x.onerror = () => no(new Error('Bağlantı koptu; yeniden dene'));
    x.send(form);
  });
}

/* ---------- a new ticket ---------- */

function openFeedback(done) {
  document.querySelector('dialog.supBox')?.remove();
  const d = document.createElement('dialog');
  d.className = 'supBox sup';
  d.innerHTML = `<header><h2>Geri bildirim gönder</h2><button type="button" class="supX" aria-label="Kapat">×</button></header>
    <div class="supKinds" role="radiogroup" aria-label="Konu">${SUP_KINDS.map(([k, t], i) => `<button type="button" role="radio" data-kind="${k}" aria-checked="${!i}">${t}</button>`).join('')}</div>
    <input class="supSubject" maxlength="120" placeholder="Başlık (isteğe bağlı)" aria-label="Başlık (isteğe bağlı)">
    <div class="supWrite"></div>
    <p class="supNote">Yanıtı hesabındaki Destek sekmesinden takip edebilirsin.</p>`;
  for (const ev of ['keydown', 'paste', 'pointerdown', 'wheel', 'drop']) d.addEventListener(ev, e => e.stopPropagation()); // the canvas behind stays out of it
  document.body.append(d);
  let kind = 'bug';
  const text = supWriter(d.querySelector('.supWrite'), {
    ph: 'Ne oldu ya da ne eklensin? Ekran görüntüsü de yapıştırabilirsin.', label: 'Gönder', need: true,
    send: async (t, files, p) => {
      const j = await supSend('/api/support', { kind, subject: d.querySelector('.supSubject').value, text: t, lang: typeof LANG === 'string' ? LANG : 'tr', about: `${location.pathname} · ${innerWidth}×${innerHeight}` }, files, p);
      d.close();
      if (typeof supToast !== 'function') toast('Talebin alındı. Yanıtlayınca haber vereceğiz.'); // the canvas hears it from the server
      done?.(j.ticket);
    },
  });
  d.querySelector('.supKinds').onclick = e => {
    const b = e.target.closest('[data-kind]'); if (!b) return;
    kind = b.dataset.kind;
    d.querySelectorAll('[data-kind]').forEach(x => x.setAttribute('aria-checked', x === b));
  };
  d.querySelector('.supX').onclick = () => d.close();
  d.addEventListener('pointerdown', e => { if (e.target === d && !text.value.trim()) d.close(); }); // beside it, when nothing would be lost
  d.addEventListener('close', () => d.remove());
  d.showModal(); text.focus();
}

/* ---------- the tickets ---------- */

// supPanel shows the tickets in el. team: all of them, as the admins see them.
// news(n) hears how many have something new.
function supPanel(el, { team, news }) {
  let list = null, open = null, show = team ? 'open' : 'all', word = '', painted = '';
  const drafts = {};
  const face = (u, cls = '') => u.avatar ? `<img class="${cls}" src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<i class="${cls}" style="background:hsl(${supHue(u.name)} 65% 52%)">${esc(([...(u.name || '?').trim()][0] || '?').toLocaleUpperCase(supL))}</i>`;
  const logo = '<img class="supLogo" src="/static/purjam-logo.svg?v=2" alt="">';
  const kindOf = t => (SUP_KINDS.find(([k]) => k === t.kind) || SUP_KINDS[2])[1];
  const last = t => t.msgs[t.msgs.length - 1];
  const rows = () => list.filter(t => (show === 'all' || t.state === show) && (!word || (t.subject + ' ' + (t.user?.name || '') + ' ' + (t.user?.email || '')).toLocaleLowerCase(supL).includes(word.toLocaleLowerCase(supL))));
  const cur = () => list?.find(t => t.id === open);
  const put = t => { const i = list.findIndex(x => x.id === t.id); i < 0 ? list.unshift(t) : list[i] = t; tell(); };
  const tell = () => news?.(list.filter(t => t.news).length);

  const listHTML = () => rows().map(t => `<button type="button" class="supRow${t.id === open ? ' on' : ''}${t.news ? ' new' : ''}" data-t="${t.id}">
      <span class="supTop"><b data-user>${esc(t.subject)}</b><time>${supWhen(last(t).time)}</time></span>
      <span class="supSub">${team ? `<span data-user>${esc(t.user.name)}</span> · ` : ''}<span>${kindOf(t)}</span><span class="grow"></span><em class="supState ${t.state}">${SUP_STATES[t.state]}</em></span>
    </button>`).join('') || `<p class="supEmpty">${list.length ? 'Burada talep yok.' : team ? 'Henüz destek talebi yok.' : 'Henüz bir talebin yok. Bir sorun ya da fikrin varsa yaz.'}</p>`;

  const fileHTML = f => {
    const u = '/api/support/file/' + encodeURIComponent(f.file);
    if (f.kind === 'image') return `<a class="supPic" href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${esc(f.name)}" loading="lazy"></a>`;
    if (f.kind === 'video') return `<video class="supPic" src="${u}" controls preload="metadata" playsinline></video>`;
    return `<a class="supDoc" href="${u}?dl=1" data-user>📄 ${esc(f.name)} <small>${supSize(f.size)}</small></a>`;
  };
  const msgHTML = (t, m) => {
    const mine = !!m.team === !!team;
    return `<div class="supMsg${mine ? ' mine' : ''}">${m.team ? logo : team ? face(t.user) : face({ name: m.who })}<div><small>${m.team ? `<b>PurJam destek</b>${team && m.who ? ` <span data-user>(${esc(m.who)})</span>` : ''}` : `<b data-user>${esc(m.who)}</b>`} <time>${supWhen(m.time)}</time></small>
      ${m.text ? `<p data-user>${esc(m.text)}</p>` : ''}${m.files?.length ? `<div class="supShots">${m.files.map(fileHTML).join('')}</div>` : ''}</div></div>`;
  };

  function paintThread() {
    const t = cur(), box = el.querySelector('.supThread');
    el.querySelector('.supTwo').classList.toggle('reading', !!t);
    if (!t) { painted = ''; box.innerHTML = `<p class="supEmpty">${list.length ? 'Okumak için soldan bir talep seç.' : ''}</p>`; return; }
    const key = t.id + t.state + t.msgs.length;
    if (key === painted) return; // nothing new: what is being written stays
    painted = key;
    box.innerHTML = `<header><button type="button" class="supBack" aria-label="Taleplere dön">←</button><div><h3 data-user>${esc(t.subject)}</h3>
        <small>${team ? `<span data-user>${esc(t.user.name)}${t.user.email ? ' · ' + esc(t.user.email) : ''}</span> · ` : ''}<span>${kindOf(t)}</span> · <em class="supState ${t.state}">${SUP_STATES[t.state]}</em></small></div>
        <span class="grow"></span><button type="button" class="supClose">${t.state === 'closed' ? 'Yeniden aç' : 'Talebi kapat'}</button></header>
      <div class="supMsgs">${t.msgs.map(m => msgHTML(t, m)).join('')}${team && t.about ? `<details class="supAbout"><summary>Tarayıcı ve ekran</summary><p data-user>${esc(t.about)}</p></details>` : ''}</div>
      <div class="supWrite"></div>`;
    supWriter(box.querySelector('.supWrite'), {
      ph: team ? 'Yanıtını yaz…' : 'Mesaj yaz…', label: team ? 'Yanıtla' : 'Gönder', draft: drafts[t.id] ||= { text: '', files: [] },
      send: async (text, files, p) => { const j = await supSend('/api/support/' + t.id, { text, ...(team ? { team: '1' } : {}) }, files, p); put(j.ticket); drafts[t.id] = null; painted = ''; paint(); toast(team ? 'Yanıt gönderildi' : 'Mesajın gönderildi'); },
    });
    const msgs = box.querySelector('.supMsgs'); msgs.scrollTop = msgs.scrollHeight;
  }
  function paint() {
    if (!list || !el.querySelector('.supList')) return;
    el.querySelector('.supList').innerHTML = listHTML();
    el.querySelectorAll('[data-show]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.show === show); if (b.dataset.show !== 'all') b.querySelector('i').textContent = list.filter(t => t.state === b.dataset.show).length || ''; });
    paintThread();
  }
  async function read(t) { if (t?.news) { try { put((await supPost(`/api/support/${t.id}/state`, { team: !!team, state: 'read' })).ticket); paint(); } catch {} } }
  async function load() {
    const r = await fetch(team ? '/api/admin/tickets' : '/api/support'); if (!r.ok) return;
    const first = !list; list = (await r.json()).tickets; tell();
    if (first && team && !rows().length) show = 'all';
    if (first && !open && innerWidth > 760) open = (list.find(t => t.news) || rows()[0])?.id || null;
    paint(); if (!document.hidden && el.isConnected && el.querySelector('.supList')) read(cur());
  }
  // mount draws it again, after the page around it was
  function mount(to) {
    el = to; painted = ''; el.classList.add('sup');
    el.innerHTML = `<div class="supHead">${team ? `<input class="search" type="search" placeholder="Başlık ya da kişi ara" aria-label="Başlık ya da kişi ara" value="${esc(word)}">` : ''}
        <div class="seg">${[...(team ? [['open', SUP_STATES.open], ['answered', SUP_STATES.answered], ['closed', SUP_STATES.closed]] : [])].concat(team ? [['all', 'Tümü']] : []).map(([k, t]) => `<button type="button" data-show="${k}"><span>${t}</span> <i></i></button>`).join('')}</div>
        <span class="grow"></span>${team ? '' : '<button type="button" class="primary supNewBtn">Geri bildirim gönder</button>'}</div>
      <div class="supTwo"><div class="supList"><p class="supEmpty">Yükleniyor…</p></div><section class="supThread" aria-live="polite"></section></div>`;
    el.onclick = async e => {
      const row = e.target.closest('[data-t]'), sh = e.target.closest('[data-show]');
      if (row) { open = row.dataset.t; paint(); read(cur()); if (innerWidth <= 760) el.scrollIntoView({ block: 'start' }); }
      if (sh) { show = sh.dataset.show; paint(); }
      if (e.target.closest('.supNewBtn')) openFeedback(t => { put(t); open = t.id; paint(); });
      if (e.target.closest('.supBack')) { open = null; paint(); }
      if (e.target.closest('.supClose')) {
        const t = cur();
        try { put((await supPost(`/api/support/${t.id}/state`, { team: !!team, state: t.state === 'closed' ? (last(t).team ? 'answered' : 'open') : 'closed' })).ticket); toast(cur().state === 'closed' ? 'Talep kapatıldı' : 'Talep yeniden açıldı'); paint(); } catch (x) { toast(x.message); }
      }
    };
    el.oninput = e => { if (e.target.classList.contains('search')) { word = e.target.value; paint(); } };
    paint(); load();
  }
  mount(el);
  setInterval(() => { if (!document.hidden && el.isConnected) load(); }, 30000);
  addEventListener('focus', () => { if (el.isConnected && el.querySelector('.supList')) load(); });
  return { mount, load };
}
