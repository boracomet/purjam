// A published section: read-only, shown as it is now on the canvas.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = location.pathname.split('/').pop();
const SHAPES = { 1: '#e9e9e9', 2: '#ffcdc8', 3: '#ffdcb8', 4: '#fff1a6', 5: '#cdeecb', 6: '#c3eee7', 7: '#c9e2ff', 8: '#e4d8ff', 9: '#ffd3eb' };
const STROKE = ['#a8a8a8', '#8c8c8c', '#e5534b', '#ee8a2c', '#d9a900', '#3ea34a', '#1ea38e', '#3d8bf2', '#8b67d6', '#df559e'];
const size = n => n > 1 << 20 ? (n / (1 << 20)).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

async function load(password = '') {
  const r = await fetch('/api/p/' + slug, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) return askPassword(j.error);
  if (!r.ok) { $('#main').innerHTML = `<p class="pgMsg">${esc(j.error || 'Sayfa açılamadı')}</p>`; return; }
  sessionStorage['pw:' + slug] = password;
  show(j);
}

function askPassword(err) {
  $('#main').innerHTML = `<form class="pgLock"><h2>🔒 Bu sayfa şifreli</h2><p>Görmek için paylaşan kişinin verdiği şifreyi yaz.</p>
    <input type="password" autocomplete="off" placeholder="Şifre" aria-label="Şifre" autofocus><button>Aç</button><div class="err">${esc(err || '')}</div></form>`;
  $('.pgLock').onsubmit = e => { e.preventDefault(); load($('.pgLock input').value); };
}

function blocks(bs) {
  let out = '', ol = 0;
  for (const b of bs || []) {
    ol = b.t === 'ol' ? ol + 1 : 0;
    const t = esc(b.text);
    if (/^h[123]$/.test(b.t)) out += `<${b.t}>${t}</${b.t}>`;
    else if (b.t === 'ul') out += `<p>• ${t}</p>`;
    else if (b.t === 'ol') out += `<p>${ol}. ${t}</p>`;
    else if (b.t === 'todo') out += `<p class="todo${b.done ? ' done' : ''}">${b.done ? '☑' : '☐'} <span>${t}</span></p>`;
    else if (b.t === 'quote') out += `<blockquote>${t}</blockquote>`;
    else if (b.t === 'code') out += `<pre>${t}</pre>`;
    else if (b.t === 'hr') out += '<hr>';
    else if (b.t === 'table') out += `<table>${(b.rows || []).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>`;
    else if (b.t === 'gif') out += /^https:\/\//.test(b.text) ? `<img class="gif" src="${esc(b.text)}" alt="">` : '';
    else out += `<p>${t}</p>`;
  }
  return out;
}

// a player, a video or a PDF, as on the canvas
function pubMedia(c, pos) {
  const e = c.kind === 'embed' && embedOf(c.body), open = e ? e.url : c.file, bar = `<div class="emBar"><b>${esc(c.title)}</b><a href="${esc(open)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(c.title)}">↗</a></div>`;
  if (c.kind === 'embed' && !e) return '';
  const body = c.kind === 'video' ? `<video src="${esc(c.file)}" controls preload="metadata" playsinline></video>`
    : `<iframe src="${esc(e ? e.src.replace(/autoplay=1&?/, '') : c.file + '#view=FitH')}" title="${esc(c.title)}" loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  return `<div class="k media" style="${pos}">${bar}<div class="emBody">${body}</div></div>`;
}
function cardHTML(c) {
  const pos = `left:${c.x}px;top:${c.y}px;${c.w ? `width:${c.w}px;` : ''}${c.h ? `height:${c.h}px;` : ''}`;
  if (c.image) return `<div class="k img" style="${pos}"><img src="${esc(c.image)}" alt="${esc(c.title)}" loading="lazy">${c.credit ? `<small>${esc(c.credit)}</small>` : ''}</div>`;
  if (['embed', 'video', 'pdf'].includes(c.kind)) return pubMedia(c, pos);
  if (c.kind === 'file') {
    const ext = (c.title.split('.').pop() || '').slice(0, 4).toUpperCase();
    return `<a class="k file" style="left:${c.x}px;top:${c.y}px" href="${esc(c.file)}" download><span class="fi">${esc(ext || 'DOSYA')}</span><span><b>${esc(c.title)}</b><small>${size(c.size || 0)} · indir</small></span></a>`;
  }
  if (c.kind === 'mermaid') return `<div class="k img mmd" style="${pos}" data-mmd="${esc(c.body)}" role="img" aria-label="${esc(c.title)}"></div>`;
  if (c.kind === 'doc') return `<div class="k doc" style="left:${c.x}px;top:${c.y}px"><div class="dh">📄 ${esc(c.title)}</div><div class="dp">${blocks(c.blocks)}</div></div>`;
  if (c.kind === 'code') return `<pre class="k codeCard" style="${pos}">${codeHTML(c.body || '')}</pre>`;
  if (c.kind === 'link') { const u = webURL(c.body); return u ? `<a class="k file" style="left:${c.x}px;top:${c.y}px;width:300px" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer"><span class="fi">↗</span><span><b>${esc(c.title)}</b><small>${esc(u.host)}</small></span></a>` : ''; }
  if (c.kind === 'shape' && (isTag(c.shape) || isSticker(c.shape))) return `<div class="k sticker ${c.shape}" style="${pos}color:${isTag(c.shape) ? tagText(c.color) : '#1e1e1e'};font-size:${Math.max(8, Math.min(c.h * 0.42, 40))}px">${stickerSVG(c.shape, c.w, c.h, c.color)}<span>${esc(isTag(c.shape) ? c.title : '')}</span></div>`;
  if (c.kind === 'shape') {
    const round = c.shape === 'circle' ? '50%' : c.shape === 'pill' ? '999px' : c.shape === 'diamond' ? '4px' : '8px';
    return `<div class="k shape" style="${pos}background:${SHAPES[c.color] || '#fff'};border-color:${STROKE[c.color] || '#aaa'};border-radius:${round}">${esc(c.title)}</div>`;
  }
  if (c.cols) return `<div class="k kanban" style="${pos}width:${Math.max(560, c.cols.length * 190)}px"><h3>${esc(c.title)}</h3><div class="kb">${c.cols.map(col => `<div><b>${esc(col.name)}</b>${(col.items || []).map(i => `<div>${esc(i.text)}</div>`).join('')}</div>`).join('')}</div></div>`;
  if (c.kind === 'calendar') {
    const items = [...(c.cal || [])].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
    return `<div class="k calendar" style="left:${c.x}px;top:${c.y}px;width:320px"><h3>📅 ${esc(c.title)}</h3>${items.map(i => `<p class="todo${i.done ? ' done' : ''}">${esc(i.date)}${i.time ? ' ' + esc(i.time) + (i.end ? '–' + esc(i.end) : '') : ''} · <span>${esc(i.text)}</span></p>`).join('') || '<p>Boş</p>'}</div>`;
  }
  const lines = (c.body || '').split('\n');
  const body = c.tasks ? lines.filter(Boolean).map((t, i) => `<p class="todo${c.done?.[i] ? ' done' : ''}">${c.done?.[i] ? '☑' : '☐'} <span>${esc(t)}</span></p>`).join('') : `<p>${esc(c.body)}</p>`;
  return `<div class="k c${c.color || 0}" style="${pos}">${c.gif ? `<img class="gif" src="${esc(c.gif)}" alt="">` : ''}<h3>${esc(c.title)}</h3>${body}</div>`;
}

function show(d) {
  document.title = d.title + ' · PurJam';
  const days = Math.max(0, Math.ceil((d.exp - Date.now()) / 864e5));
  $('#meta').textContent = tr(`${days} gün kaldı`);
  const cards = [...d.cards].sort((a, b) => a.y - b.y || a.x - b.x);
  $('#main').innerHTML = `<div class="pgHead"><h1>${esc(d.title)}</h1><p><span data-user>${esc(d.canvas)}</span>${d.by ? ` · ${esc(tr('Paylaşan:'))} <span data-user>${esc(d.by)}</span>` : ''} <span>· yalnızca görüntüleme</span></p></div>
    <div class="pgBoard"><div class="pgInner" style="width:${d.w}px;height:${d.h}px"><svg class="pgLinks" width="${d.w}" height="${d.h}"></svg>${cards.map(cardHTML).join('')}</div></div>
    <p class="pgFoot"><a href="/welcome">PurJam ile yapıldı</a></p>`;
  for (const m of document.querySelectorAll('[data-mmd]')) drawMermaid(m.dataset.mmd, false).then(x => { m.innerHTML = `<img src="${x.url}" alt="">`; }, () => { m.textContent = m.dataset.mmd; });
  // connectors, from the middle of one card to the middle of the other
  const el = {}; cards.forEach((c, i) => el[c.id] = $('.pgInner').children[i + 1]);
  $('.pgLinks').innerHTML = d.links.map(l => {
    const a = el[l.from], b = el[l.to]; if (!a || !b) return '';
    const ax = a.offsetLeft + a.offsetWidth / 2, ay = a.offsetTop + a.offsetHeight / 2, bx = b.offsetLeft + b.offsetWidth / 2, by = b.offsetTop + b.offsetHeight / 2;
    return `<path d="M${ax} ${ay}C${(ax + bx) / 2} ${ay} ${(ax + bx) / 2} ${by} ${bx} ${by}"/>`;
  }).join('');
  const fit = () => {
    const box = $('.pgBoard'), s = Math.min(1, box.clientWidth / d.w);
    $('.pgInner').style.transform = `scale(${s})`;
    box.style.height = d.h * s + 'px';
  };
  addEventListener('resize', fit); fit();
}

load(sessionStorage['pw:' + slug] || '');
