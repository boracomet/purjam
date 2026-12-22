'use strict';
// The overview of the admin panel: who is here, how much and what is used,
// from where, and who takes how much room (stats.go). And the window that
// opens on a member's name.

const nf = new Intl.NumberFormat(LOCALE), pf = new Intl.NumberFormat(LOCALE, { style: 'percent', maximumFractionDigits: 0 });
const unit = (n, u) => new Intl.NumberFormat(LOCALE, { style: 'unit', unit: u, unitDisplay: 'short', maximumFractionDigits: 0 }).format(n);
const fmtMin = m => m < 60 ? unit(m, 'minute') : [unit(Math.floor(m / 60), 'hour'), m < 6000 && m % 60 ? unit(m % 60, 'minute') : ''].filter(Boolean).join(' ');
const dayName = (d, o = { day: 'numeric', month: 'short' }) => new Date(d + 'T00:00:00Z').toLocaleDateString(LOCALE, { ...o, timeZone: 'UTC' });
const regions = (() => { try { return new Intl.DisplayNames([LOCALE], { type: 'region' }); } catch { return null; } })();
const placeName = c => { if (!c) return tr('Bilinmiyor'); try { return regions?.of(c) || c; } catch { return c; } };
const flag = c => c ? String.fromCodePoint(...[...c].map(x => 0x1f1a5 + x.charCodeAt(0))) : '🌐';

// what the counters are called on the page
const FEATURES = { note: 'Not', task: 'Görev', done: 'Biten iş', table: 'Tablo ve pano', shape: 'Şekil', draw: 'Çizim', section: 'Bölüm', doc: 'Belge', code: 'Kod ve diyagram', calendar: 'Takvim', media: 'Resim, video, dosya', comment: 'Yorum', chat: 'Sohbet mesajı', ai: 'Yapay zeka işlemi', file: 'Yüklenen dosya' };
const KINDS = { image: 'Resimler', play: 'Video ve ses', doc: 'Belge ve diğer', support: 'Destek ekleri' };
const ST = { days: [7, 30, 90, 365].includes(+localStorage.adminDays) ? +localStorage.adminDays : 30, metric: 'active', who: 'members', d: null, at: 0 };

async function loadStats(fresh) {
  if (!fresh && ST.d && ST.d.of === ST.days && Date.now() - ST.at < 60000) return ST.d;
  const days = ST.days, d = await get('/api/admin/stats?days=' + days);
  if (days !== ST.days) return ST.d; // another range was chosen meanwhile
  d.of = days; ST.d = d; ST.at = Date.now();
  return d;
}

/* ---------- pieces ---------- */

const seg = (name, list, on) => `<div class="seg" role="group">${list.map(([v, t]) => `<button type="button" data-${name}="${v}" aria-pressed="${v === on}">${t}</button>`).join('')}</div>`;
const meter = (n, max) => `<span class="hbar"><i style="width:${max ? Math.max(n / max * 100, n ? 1.5 : 0) : 0}%"></i></span>`;
// rows of a name, a bar and a number; name is ready HTML
const barRows = (rows, empty) => { const max = Math.max(...rows.map(r => r.n), 0); return rows.length ? `<ul class="bars2">${rows.map(r => `<li${r.id ? ` data-person="${esc(r.id)}" tabindex="0" role="button"` : ''}><span class="bn">${r.name}</span>${meter(r.n, max)}<span class="bv" data-user>${esc(r.v)}</span></li>`).join('')}</ul>` : `<p class="none">${empty}</p>`; };
const face = u => `${u.avatar ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<i style="background:hsl(${hue(u.name)} 65% 52%)">${esc(initials(u.name))}</i>`}`;
const nameOf = u => `<span class="mini">${face(u)}<b data-user>${esc(u.name)}</b></span>`;
const userOf = id => data.users.find(u => u.id === id);

const nice = m => { if (m <= 4) return Math.max(m, 1); const p = 10 ** Math.floor(Math.log10(m)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= m && (x % 1 === 0)) || m; };

// columns draws a bar for each day, or each week of a year. series: [[key, name, class]]
function columns(rows, series, fmt, label, narrow = innerWidth < 640) {
  if (rows.length > 100) {
    const w = [];
    rows.forEach((r, i) => { const k = Math.floor((i + (7 - rows.length % 7) % 7) / 7); w[k] ||= { d: r.d }; for (const [s] of series) w[k][s] = (w[k][s] || 0) + r[s]; w[k].to = r.d; });
    rows = w;
  }
  const sum = r => series.reduce((a, [k]) => a + r[k], 0), raw = Math.max(...rows.map(sum));
  const hours = label === 'min' && raw > 60, top = hours ? nice(Math.ceil(raw / 60)) * 60 : nice(raw), ticks = top === 1 ? [1] : [top, top / 2];
  const each = Math.ceil(rows.length / (narrow ? 4 : 7));
  const text = r => `${dayName(r.d)}${r.to && r.to !== r.d ? ' – ' + dayName(r.to) : ''}`;
  return `<div class="cols" tabindex="0" role="img" aria-label="${esc(`${text(rows[0])} – ${text(rows.at(-1))}`)}">
    <div class="colGrid" data-user>${ticks.map(t => `<span style="bottom:${t / top * 100}%"><em>${fmt(t)}</em></span>`).join('')}</div>
    <div class="colBars">${rows.map(r => `<div class="col" data-tip-head="${esc(text(r))}" data-tip-rows="${esc(JSON.stringify([...series].reverse().map(([k, n, c]) => [fmt(r[k]), n, c])))}">${[...series].reverse().map(([k, , c]) => r[k] ? `<i class="${c}" style="height:${r[k] / top * 100}%"></i>` : '').join('')}</div>`).join('')}</div>
    <div class="colDays" data-user>${rows.map((r, i) => `<span>${(rows.length - 1 - i) % each ? '' : dayName(r.d)}</span>`).join('')}</div>
  </div>`;
}

/* ---------- the tooltip: by pointer, and by arrow keys on a chart ---------- */

const tipBox = document.createElement('div'); tipBox.className = 'chartTip'; tipBox.hidden = true; document.body.append(tipBox);
function showTip(el, x, y) {
  (el.closest('dialog') || document.body).append(tipBox); // an open dialog lies over everything else
  tipBox.replaceChildren();
  const h = document.createElement('small'); h.textContent = el.dataset.tipHead; h.dataset.user = ''; tipBox.append(h);
  for (const [v, n, c] of JSON.parse(el.dataset.tipRows)) {
    const r = document.createElement('div'), k = document.createElement('i'), b = document.createElement('b'), s = document.createElement('span');
    k.className = c || ''; b.textContent = v; s.textContent = tr(n); r.append(k, b, s); tipBox.append(r);
  }
  tipBox.hidden = false;
  const w = tipBox.offsetWidth, t = tipBox.offsetHeight;
  tipBox.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
  tipBox.style.top = (y - t - 12 < 8 ? y + 18 : y - t - 12) + 'px';
}
const hideTip = () => { tipBox.hidden = true; document.querySelectorAll('.col.at').forEach(c => c.classList.remove('at')); };
addEventListener('pointermove', e => {
  const el = e.target.closest?.('[data-tip-head]');
  if (!el) { if (!tipBox.hidden && !document.activeElement?.matches('.cols')) hideTip(); return; }
  document.querySelectorAll('.col.at').forEach(c => c.classList.toggle('at', c === el)); if (el.classList.contains('col')) el.classList.add('at');
  showTip(el, e.clientX, el.classList.contains('col') ? el.getBoundingClientRect().top + 24 : e.clientY);
});
addEventListener('scroll', hideTip, true);
function colFocus(box, by) {
  const cols = [...box.querySelectorAll('.col')], at = cols.findIndex(c => c.classList.contains('at')), i = at < 0 ? cols.length - 1 : Math.max(0, Math.min(cols.length - 1, at + by)), r = cols[i].getBoundingClientRect();
  cols.forEach((c, j) => c.classList.toggle('at', j === i));
  showTip(cols[i], r.left + r.width / 2, r.top + 24);
}
addEventListener('focusin', e => { if (e.target.matches?.('.cols:focus-visible')) colFocus(e.target, 0); });
addEventListener('focusout', e => { if (e.target.matches?.('.cols')) hideTip(); });
addEventListener('keydown', e => {
  if (e.target.matches?.('.cols') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); colFocus(e.target, (e.key === 'ArrowRight') === (document.documentElement.dir !== 'rtl') ? 1 : -1); }
  if (e.key === 'Escape') hideTip();
});

/* ---------- the overview ---------- */

function mapHTML(d) {
  const guests = ST.who === 'guests', key = guests ? 'guests' : 'members';
  const by = Object.fromEntries(d.from.map(p => [p.c, p])), all = d.from.reduce((a, p) => a + p[key], 0);
  const rows = d.from.filter(p => p[key]).sort((a, b) => !a.c - !b.c || b[key] - a[key] || (a.c < b.c ? -1 : 1)), max = Math.max(...rows.filter(p => p.c).map(p => p[key]), 0);
  const step = n => !n ? 0 : max < 5 ? n + (5 - max) : Math.ceil(Math.sqrt(n / max) * 5); // most countries are small beside the first
  const tip = c => { const p = by[c]; return ` data-tip-head="${esc(flag(c) + ' ' + placeName(c))}" data-tip-rows="${esc(JSON.stringify([[nf.format(p?.members || 0), 'üye'], [nf.format(p?.active || 0), 'etkin üye'], [nf.format(p?.guests || 0), 'misafir ziyareti']]))}"`; };
  let land = '', dots = '';
  for (const [c, [x, y, size, path]] of Object.entries(WORLD)) {
    const n = by[c]?.[key] || 0;
    land += `<path class="m${step(n)}" d="${path}"${tip(c)}/>`;
    if (n && size < 130) dots += `<circle class="m${step(n)}" cx="${x}" cy="${y}" r="55"${tip(c)}/>`; // too small to see otherwise
  }
  return `<div class="card pane"><div class="pHead"><h3>Dünya haritası</h3><span class="grow"></span>${seg('who', [['members', 'Üyeler'], ['guests', 'Misafirler']], ST.who)}</div>
    <div class="mapRow"><svg class="world" viewBox="0 520 10100 5950" role="img" aria-label="Dünya haritası">${land}${dots}</svg>
      <div class="places">${rows.length ? `<ol>${rows.slice(0, 8).map(p => `<li><span data-user>${flag(p.c)} ${esc(placeName(p.c))}</span><b data-user>${nf.format(p[key])}</b><small data-user>${pf.format(p[key] / all)}</small></li>`).join('')}</ol>${rows.length > 8 ? `<details><summary>${rows.length - 8} ülke daha</summary><ol>${rows.slice(8).map(p => `<li><span data-user>${flag(p.c)} ${esc(placeName(p.c))}</span><b data-user>${nf.format(p[key])}</b><small data-user>${pf.format(p[key] / all)}</small></li>`).join('')}</ol></details>` : ''}` : '<p class="none">Henüz ülke bilgisi yok.</p>'}
        <p class="note">${guests ? 'Seçilen günlerdeki ziyaretler. Bir misafir günde bir kez sayılır.' : 'Üyelerin son bağlandığı ülke. IP adresi saklanmaz.'}</p></div></div></div>`;
}

const METRICS = { active: ['Kişiler', [['members', 'Üye', 's1'], ['guests', 'Misafir', 's2']]], min: ['Süre', [['min', 'Etkin süre', 's1']]], joined: ['Yeni üyeler', [['joined', 'Yeni üye', 's1']]] };
function overviewHTML() {
  const d = ST.d, s = data.stats;
  if (!d) return '<p class="none">Yükleniyor…</p>';
  const add = k => d.days.reduce((a, r) => a + r[k], 0), people = Object.entries(d.people).filter(([id]) => userOf(id));
  const tiles = [
    ['Şu an içeride', nf.format(d.online.members + d.online.guests), `${d.online.members} üye, ${d.online.guests} misafir`],
    ['Etkin üye', nf.format(people.length), `${s.users} üyeden`],
    ['Yeni üye', nf.format(add('joined')), ''],
    ['Misafir ziyareti', nf.format(add('guests')), ''],
    ['Etkin süre', fmtMin(add('min')), ''],
    ['Depolama', fmtSize(s.used), `${s.files} dosya · ${({ disk: 'disk', r2: 'Cloudflare R2', s3: 'S3' })[s.storage]}`],
    ['Canvas', nf.format(s.canvases), `${s.cards} kart`],
  ];
  const [, series] = METRICS[ST.metric], blank = !d.days.some(r => series.some(([k]) => r[k]));
  const used = Object.keys(FEATURES).filter(k => d.used[k]).sort((a, b) => d.used[b] - d.used[a]).map(k => ({ name: `<span>${FEATURES[k]}</span>`, n: d.used[k], v: nf.format(d.used[k]) }));
  const busy = people.sort(([, a], [, b]) => b.min - a.min || b.acts - a.acts).slice(0, 8).map(([id, p]) => ({ id, name: nameOf(userOf(id)), n: p.min, v: fmtMin(p.min) }));
  const room = Object.entries(d.room.owners).filter(([id, o]) => o.size && userOf(id)).sort(([, a], [, b]) => b.size - a.size).slice(0, 8).map(([id, o]) => ({ id, name: nameOf(userOf(id)), n: o.size, v: fmtSize(o.size) }));
  const kinds = Object.keys(KINDS).filter(k => d.room.kinds[k]).sort((a, b) => d.room.kinds[b] - d.room.kinds[a]).map(k => ({ name: `<span>${KINDS[k]}</span>`, n: d.room.kinds[k], v: fmtSize(d.room.kinds[k]) }));
  const early = d.since && d.since > d.days[0].d;
  return `<div class="pHead top">${seg('days', [[7, '7 gün'], [30, '30 gün'], [90, '90 gün'], [365, '1 yıl']], ST.days)}<span class="grow"></span>${early ? `<small class="dim">${esc(dayName(d.since, { day: 'numeric', month: 'long', year: 'numeric' }))} gününden beri sayılıyor</small>` : ''}</div>
    <div class="stats">${tiles.map(([k, v, sub]) => `<div class="stat"><small>${k}</small><b data-user>${esc(v)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`).join('')}</div>
    <div class="card pane"><div class="pHead"><h3>${ST.days > 100 ? 'Hafta hafta' : 'Gün gün'}</h3><span class="grow"></span>${series.length > 1 ? `<span class="legend">${series.map(([, n, c]) => `<span><i class="${c}"></i><span>${n}</span></span>`).join('')}</span>` : ''}${seg('metric', Object.entries(METRICS).map(([k, [t]]) => [k, t]), ST.metric)}</div>
      ${blank ? '<p class="none tall">Bu günlerde kayıt yok.</p>' : columns(d.days, series, ST.metric === 'min' ? fmtMin : nf.format, ST.metric)}</div>
    ${mapHTML(d)}
    <div class="two">
      <div class="card pane"><h3>En çok kullanılanlar</h3>${barRows(used, 'Bu günlerde kayıt yok.')}${d.used.voice ? `<p class="note">Sesli kanallarda geçen süre: <b data-user>${fmtMin(d.used.voice)}</b></p>` : ''}</div>
      <div class="card pane"><h3>En etkin üyeler</h3>${barRows(busy, 'Bu günlerde kayıt yok.')}</div>
      <div class="card pane"><h3>Depolama neye gidiyor</h3>${barRows(kinds, 'Henüz dosya yok.')}</div>
      <div class="card pane"><h3>En çok yer kullananlar</h3>${barRows(room, 'Henüz dosya yok.')}</div>
    </div>`;
}
async function showOverview(fresh) {
  if (!ST.d) $('#body').innerHTML = overviewHTML();
  try { await loadStats(fresh); } catch (x) { toast(x.message); return; }
  if (tab === 'overview') { hideTip(); $('#body').innerHTML = overviewHTML(); }
}

/* ---------- one member ---------- */

async function openPerson(id) {
  const u = userOf(id); if (!u) return;
  document.querySelector('dialog.who2')?.remove();
  const d = document.createElement('dialog'); d.className = 'who2'; d.setAttribute('aria-label', u.name);
  document.body.append(d);
  d.addEventListener('close', () => { hideTip(); d.remove(); });
  d.addEventListener('pointerdown', e => { if (e.target === d) d.close(); });
  const own = data.canvases.filter(c => c.uid === id);
  const paint = p => {
    const room = ST.d?.room, o = room?.owners[id] || { size: 0, files: 0 }, quota = room?.quota || 0;
    const min = p ? p.days.reduce((a, r) => a + r.min, 0) : 0, acts = p ? p.days.reduce((a, r) => a + r.acts, 0) : 0, on = p ? p.days.filter(r => r.min || r.acts).length : 0;
    const used = p ? Object.keys(FEATURES).filter(k => p.used[k]).sort((a, b) => p.used[b] - p.used[a]).map(k => ({ name: `<span>${FEATURES[k]}</span>`, n: p.used[k], v: nf.format(p.used[k]) })) : [];
    d.innerHTML = `<header><div class="person">${face(u)}<span><b>${esc(u.name)}${u.admin ? ' <em>Admin</em>' : ''}</b><small data-user>${esc(u.email || '')}</small></span></div><button type="button" class="x" aria-label="Kapat">×</button></header>
      <dl><div><dt>Ülke</dt><dd data-user>${flag(u.country)} ${esc(placeName(u.country))}</dd></div><div><dt>Katıldı</dt><dd data-user>${fmtDate(u.time)}</dd></div><div><dt>Son görülme</dt><dd>${ago(u.seen)}</dd></div><div><dt>Giriş</dt><dd>${esc(u.provider)}</dd></div>${p?.shared ? `<div><dt>Paylaşılan canvas</dt><dd data-user>${p.shared}</dd></div>` : ''}${p?.ai ? `<div><dt>Bağlı yapay zeka</dt><dd data-user>${p.ai}</dd></div>` : ''}</dl>
      <section><h4>Depolama</h4><div class="room"><b data-user>${fmtSize(o.size)}${quota ? ` / ${fmtSize(quota)}` : ''}</b><small>${o.files} dosya</small></div>${quota ? `<span class="hbar"><i style="width:${Math.min(100, o.size / quota * 100)}%"></i></span>` : ''}</section>
      <section><div class="pHead"><h4>Kullanım</h4><span class="grow"></span>${seg('pdays', [[7, '7 gün'], [30, '30 gün'], [90, '90 gün'], [365, '1 yıl']], ST.days)}</div>
        ${p ? `<div class="stats three"><div class="stat"><small>Etkin süre</small><b data-user>${fmtMin(min)}</b></div><div class="stat"><small>Etkin gün</small><b data-user>${nf.format(on)}</b></div><div class="stat"><small>İşlem</small><b data-user>${nf.format(acts)}</b></div></div>
        ${min ? columns(p.days, [['min', 'Etkin süre', 's1']], fmtMin, 'min', true) : ''}${barRows(used, 'Bu günlerde kayıt yok.')}` : '<p class="none">Yükleniyor…</p>'}</section>
      <section><h4>Canvasları <small class="dim" data-user>${own.length}</small></h4>${own.length ? `<ul class="own">${own.map(c => `<li><a class="link" href="/app#c=${esc(c.id)}" data-user>${esc(c.name)}</a><small>${c.cards} kart</small><small data-user>${fmtSize(room?.canvases[c.id] || 0)}</small></li>`).join('')}</ul>` : '<p class="none">Henüz canvası yok.</p>'}</section>
      ${id === data.me ? '' : `<footer><button type="button" class="ghost danger" data-del="${esc(id)}" data-name="${esc(u.name)}">Hesabı sil</button></footer>`}`;
  };
  const fill = async () => { try { const [p] = await Promise.all([get(`/api/admin/person?id=${encodeURIComponent(id)}&days=${ST.days}`), loadStats()]); if (d.isConnected) paint(p); } catch (x) { toast(x.message); } };
  d.addEventListener('click', e => {
    if (e.target.closest('.x')) d.close();
    const r = e.target.closest('[data-pdays]'); if (r) { ST.days = +r.dataset.pdays; localStorage.adminDays = ST.days; fill(); }
    const del = e.target.closest('[data-del]'); if (del) { deleteUser(del).then(ok => { if (ok) d.close(); }); }
  });
  paint(null); d.showModal(); fill();
}
