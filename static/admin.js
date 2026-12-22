'use strict';
// Admin panel: the overview (adminstats.js), members, canvases, support
// tickets (support.js) and settings.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TABS = ['overview', 'users', 'canvases', 'links', 'support', 'settings'];
let data = null, tab = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const find = { users: '', canvases: '' }, sort = { users: ['seen', -1], canvases: ['time', -1] };

const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const fmtDate = t => t ? new Date(t).toLocaleDateString(typeof LOCALE === 'string' ? LOCALE : 'tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
function ago(t) {
  if (!t) return 'hiç';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'şimdi';
  if (m < 60) return m + ' dk önce';
  if (m < 1440) return Math.round(m / 60) + ' sa önce';
  return Math.round(m / 1440) + ' gün önce';
}
const initials = n => (n || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toLocaleUpperCase('tr');
const hue = s => [...(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }
async function get(url) {
  const r = await fetch(url), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Olmadı');
  return j;
}
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Olmadı');
  return j;
}

async function load() {
  const r = await fetch('/api/admin/overview');
  if (r.status === 401 || r.status === 403) {
    const me = await fetch('/api/me').then(x => x.json()).catch(() => ({}));
    if (!me.user) { location.replace('/login?next=/admin'); return; }
    $('#err').textContent = 'Bu sayfa yalnızca adminler için. Bir adminden seni admin yapmasını iste.';
    $('#err').hidden = false;
    document.querySelector('.aTabs').hidden = true;
    return;
  }
  data = await r.json();
  data.config = await fetch('/api/admin/config').then(x => x.json()).catch(() => ({}));
  const me = data.users.find(u => u.id === data.me);
  $('#who').textContent = me ? me.name : '';
  supBadge(data.tickets);
  render();
}

let sup = null;
const supBadge = n => { $('#supN').textContent = n; $('#supN').hidden = !n; };
function render() {
  document.querySelectorAll('.aTabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-selected', b.dataset.tab === tab); });
  if (tab === 'support') { if (sup) sup.mount($('#body')); else sup = supPanel($('#body'), { team: true, news: supBadge }); return; }
  $('#body').onclick = $('#body').oninput = null; $('#body').className = '';
  if (tab === 'overview') { showOverview(); return; }
  if (tab === 'links') { showLinks(); return; }
  if (tab === 'settings') { $('#body').innerHTML = settingsHTML(); return; }
  drawTable();
  loadStats().then(() => { if (tab === 'users' || tab === 'canvases') drawTable(); }).catch(() => {});
}
function drawTable() {
  const i = $('#q'), had = document.activeElement === i && i, at = had && i.selectionStart;
  $('#body').innerHTML = tab === 'users' ? usersHTML() : canvasesHTML();
  if (had) { $('#q').focus(); $('#q').setSelectionRange(at, at); }
}

// a column head that sorts; the first press puts the most first
const th = (key, label, cls = '') => { const [k, dir] = sort[tab], on = k === key; return `<th class="${cls}" aria-sort="${on ? (dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${key}">${label}</button></th>`; };
function sorted(rows, val) {
  const [k, dir] = sort[tab];
  return rows.map(r => [val[k](r), r]).sort(([a], [b]) => (typeof a === 'string' ? a.localeCompare(b, LOCALE) : a - b) * dir).map(([, r]) => r);
}
const low = s => s.toLocaleLowerCase(LOCALE);

function usersHTML() {
  const d = ST.d, act = id => d?.people[id] || { min: 0, acts: 0 }, room = id => d?.room.owners[id]?.size || 0, own = {};
  for (const c of data.canvases) own[c.uid] = (own[c.uid] || 0) + 1;
  const rows = sorted(data.users.filter(u => !find.users || low(`${u.name} ${u.email} ${u.country ? placeName(u.country) : ''}`).includes(low(find.users))),
    { name: u => low(u.name), country: u => u.country ? placeName(u.country) : '\uffff', min: u => act(u.id).min, room: u => room(u.id), own: u => own[u.id] || 0, seen: u => u.seen || 0, time: u => u.time || 0 });
  const quota = d?.room.quota || 0;
  return `<div class="tblHead"><input id="q" class="search" type="search" placeholder="Ad, e-posta ya da ülke ara" aria-label="Ad, e-posta ya da ülke ara" value="${esc(find.users)}"><span class="grow"></span><small>${rows.length} üye</small></div>
  <div class="tblWrap"><table class="tbl">
    <thead><tr>${th('name', 'Üye')}${th('country', 'Ülke')}${th('min', 'Etkin süre', 'num')}${th('room', 'Depolama', 'num')}${th('own', 'Canvas', 'num')}${th('seen', 'Son görülme')}${th('time', 'Katıldı')}<th>Rol</th><th>Durum</th></tr></thead>
    <tbody>${rows.map(u => `<tr class="${u.disabled ? 'off' : ''}">
      <td><button type="button" class="person open" data-person="${esc(u.id)}" title="Ayrıntıları aç">${face(u)}<span><b>${esc(u.name)}${u.id === data.me ? ' <em>sen</em>' : ''}</b><small>${esc(u.email || 'e-posta yok')}</small></span></button></td>
      <td class="land" data-user>${u.country ? `${flag(u.country)} ${esc(placeName(u.country))}` : '<span class="dim">—</span>'}</td>
      <td class="num" data-user>${act(u.id).min ? fmtMin(act(u.id).min) : '<span class="dim">—</span>'}</td>
      <td class="num" data-user>${room(u.id) ? `${fmtSize(room(u.id))}${quota ? `<span class="hbar" title="${pf.format(room(u.id) / quota)}"><i style="width:${Math.max(2, Math.min(100, room(u.id) / quota * 100))}%"></i></span>` : ''}` : '<span class="dim">—</span>'}</td>
      <td class="num" data-user>${own[u.id] || '<span class="dim">—</span>'}</td><td>${ago(u.seen)}</td><td data-user>${fmtDate(u.time)}</td>
      <td><select class="role" data-role="${u.id}" ${u.id === data.me ? 'disabled title="Kendi rolünü değiştiremezsin"' : ''} aria-label="Rol"><option value="member">Üye</option><option value="admin" ${u.admin ? 'selected' : ''}>Admin</option></select></td>
      <td><label class="sw"><input type="checkbox" data-active="${u.id}" ${u.disabled ? '' : 'checked'} ${u.id === data.me ? 'disabled' : ''} aria-label="Durum"><i></i></label><small class="swLbl">${u.disabled ? 'Kapalı' : 'Açık'}</small></td>
    </tr>`).join('') || '<tr><td colspan="9" class="empty">Eşleşen üye yok.</td></tr>'}</tbody>
  </table></div>
  <p class="note">Etkin süre: son ${ST.days} gün. Ayrıntılar için üyenin adına bas.</p>`;
}

function canvasesHTML() {
  const size = id => ST.d?.room.canvases[id] || 0;
  const rows = sorted(data.canvases.filter(c => !find.canvases || low(`${c.name} ${c.owner}`).includes(low(find.canvases))),
    { name: c => low(c.name), owner: c => low(c.owner || ''), cards: c => c.cards, size: c => size(c.id), people: c => c.people, time: c => c.time || 0 });
  return `<div class="tblHead"><input id="q" class="search" type="search" placeholder="Canvas ya da sahip ara" aria-label="Canvas ya da sahip ara" value="${esc(find.canvases)}"><span class="grow"></span><small>${rows.length} canvas</small></div>
  <div class="tblWrap"><table class="tbl">
    <thead><tr>${th('name', 'Canvas')}${th('owner', 'Sahibi')}${th('cards', 'Kart', 'num')}${th('size', 'Depolama', 'num')}${th('people', 'Şu an içeride')}<th>Şifre</th>${th('time', 'Oluşturuldu')}<th></th></tr></thead>
    <tbody>${rows.map(c => `<tr><td data-user><b>${esc(c.name)}</b></td><td data-user>${userOf(c.uid) ? `<button type="button" class="link" data-person="${esc(c.uid)}">${esc(c.owner)}</button>` : esc(c.owner || '—')}${c.members ? ` <small class="dim">+${c.members}</small>` : ''}</td><td class="num" data-user>${nf.format(c.cards)}</td><td class="num" data-user>${size(c.id) ? fmtSize(size(c.id)) : '<span class="dim">—</span>'}</td><td>${c.people ? `<span class="live">${c.people} kişi</span>` : '—'}</td><td>${c.locked ? 'Var' : '—'}</td><td data-user>${fmtDate(c.time)}</td><td class="acts2"><a class="link" href="/#c=${esc(c.id)}">Aç</a> <button class="link danger" data-cvdel="${esc(c.id)}" data-name="${esc(c.name)}">Sil</button></td></tr>`).join('') || '<tr><td colspan="8" class="empty">Eşleşen canvas yok.</td></tr>'}</tbody>
  </table></div>`;
}

// what is open to the outside (links.go)
async function showLinks() {
  let d; try { d = await get('/api/admin/links'); } catch (x) { toast(x.message); return; }
  if (tab !== 'links') return;
  const who = c => userOf(c.uid) ? `<button type="button" class="link" data-person="${esc(c.uid)}">${esc(c.owner)}</button>` : esc(c.owner);
  const may = { off: '<span class="dim">Giremez</span>', view: 'Görüntüleyebilir', edit: 'Düzenleyebilir' };
  const table = (heads, rows, none) => rows.length ? `<div class="tblWrap"><table class="tbl"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="none">${none}</p>`;
  $('#body').innerHTML = `<p class="note first">Google ve diğer arama motorları bu bağlantıları listelemesin diye her biri “noindex” işareti taşır.</p>
    <h3 class="sub">Yayınlanan bölümler <small class="dim" data-user>${d.published.length}</small></h3>
    ${table(['Bölüm', 'Canvas', 'Sahibi', 'Şifre', 'Açıldı', 'Bitiş', ''], d.published.map(p => `<tr><td data-user><b>${esc(p.section || '—')}</b></td><td data-user>${esc(p.name)}</td><td data-user>${who(p)}</td><td>${p.password ? 'Var' : '—'}</td><td data-user>${fmtDate(p.time)}</td><td data-user>${fmtDate(p.exp)}</td><td class="acts2"><a class="link" href="/p/${esc(p.slug)}" target="_blank" rel="noopener">Aç</a> <button class="link danger" data-unpub="${esc(p.slug)}">Yayından kaldır</button></td></tr>`), 'Yayında bölüm yok.')}
    <h3 class="sub">Bağlantıyla açılan canvaslar <small class="dim" data-user>${d.open.length}</small></h3>
    ${table(['Canvas', 'Sahibi', 'Bağlantıyla gelen hesaplar', 'Misafirler', 'Şifre', ''], d.open.map(c => `<tr><td data-user><b>${esc(c.name)}</b></td><td data-user>${who(c)}</td><td>${c.role ? `<span data-user>${esc(c.role)}</span>` : may[c.link] || may.off}</td><td>${may[c.guests] || may.off}</td><td>${c.locked ? 'Var' : '—'}</td><td class="acts2"><a class="link" href="/app#c=${esc(c.id)}">Aç</a> <button class="link danger" data-unlink="${esc(c.id)}" data-name="${esc(c.name)}">Bağlantıyı kapat</button></td></tr>`), 'Bağlantıyla açılan canvas yok.')}
    <h3 class="sub">Bekleyen davetler <small class="dim" data-user>${d.invites.length}</small></h3>
    ${table(['Canvas', 'Davet eden', 'Bitiş'], d.invites.map(i => `<tr><td data-user>${esc(i.canvas || '—')}</td><td data-user>${esc(i.by || '—')}</td><td data-user>${fmtDate(i.exp)}</td></tr>`), 'Bekleyen davet yok.')}`;
}

const field = (id, label, val, opts = {}) => `<label class="fld"><span>${label}</span><input id="${id}" ${opts.type ? `type="${opts.type}"` : ''} value="${esc(val ?? '')}" placeholder="${esc(opts.ph || '')}" autocomplete="off" spellcheck="false"></label>`;
function googleHTML() {
  const c = data.config || {};
  return `<div class="card"><h3>Google ile giriş <span class="pillTag ${c.googleOn ? 'ok' : ''}">${c.googleOn ? 'Açık' : 'Kapalı'}</span></h3>
    <p class="help">Google Cloud Console → API’ler ve Hizmetler → Kimlik bilgileri → <b>OAuth istemci kimliği</b> (Web uygulaması) oluştur. “Yetkilendirilmiş yönlendirme URI’si” olarak şunu ekle:</p>
    <div class="copyRow"><code id="cbUrl">${esc(c.callback || '')}</code><button class="ghost" data-copy="cbUrl">Kopyala</button></div>
    <div class="fields">
      ${field('gId', 'İstemci kimliği (Client ID)', c.googleId, { ph: '…apps.googleusercontent.com' })}
      ${field('gSecret', 'İstemci gizli anahtarı (Client secret)', '', { type: 'password', ph: c.googleSecretSet ? 'Kayıtlı · değiştirmek için yeni değeri yaz' : 'GOCSPX-…' })}
      ${field('pubUrl', 'Site adresi (isteğe bağlı)', c.publicUrl, { ph: 'https://purjam.ornek.com · boşsa tarayıcıdaki adres' })}
    </div>
    <div class="acts">${c.googleOn ? '<button class="ghost danger" id="gOff">Kapat</button>' : ''}<span class="grow"></span><button class="primary" id="gSave">Kaydet</button></div>
  </div>`;
}
function smtpHTML() {
  const c = data.config || {};
  return `<div class="card"><h3>E-posta (SMTP) <span class="pillTag ${c.mailOn ? 'ok' : ''}">${c.mailOn ? 'Açık' : 'Kapalı'}</span></h3>
    <p class="help">Davetler ve şifre sıfırlama bağlantıları e-postayla gider. Gmail için smtp.gmail.com, port 587 ve bir uygulama şifresi; Resend, Mailgun, SES gibi servislerin SMTP bilgileri de olur.</p>
    <div class="fields two">
      ${field('mHost', 'Sunucu', c.smtpHost, { ph: 'smtp.ornek.com' })}
      ${field('mPort', 'Port', c.smtpPort || 587, { type: 'number', ph: '587' })}
      ${field('mUser', 'Kullanıcı adı', c.smtpUser, { ph: 'kullanici@ornek.com' })}
      ${field('mPass', 'Şifre', '', { type: 'password', ph: c.smtpPassSet ? 'Kayıtlı · değiştirmek için yeni değeri yaz' : 'Şifre ya da uygulama şifresi' })}
      ${field('mFrom', 'Gönderen adres', c.smtpFrom, { ph: 'PurJam <davet@ornek.com> için: davet@ornek.com' })}
    </div>
    <div class="acts"><button class="ghost" id="mTest" ${c.mailOn ? '' : 'disabled'}>Bana deneme e-postası gönder</button><span class="grow"></span><button class="primary" id="mSave">Kaydet</button></div>
  </div>`;
}

function photoHTML() {
  const on = (data.config || {}).unsplashOn;
  return `<div class="card"><h3>Fotoğraf arama (Unsplash) <span class="pillTag ${on ? 'ok' : ''}">${on ? 'Açık' : 'Kapalı'}</span></h3>
    <p class="help">Anahtarsız da çalışır: o zaman fotoğraflar Openverse'ten gelir. Unsplash için unsplash.com/developers adresinde bir uygulama oluştur ve Access Key'i buraya yaz.</p>
    <div class="fields">${field('uKey', 'Access Key', '', { type: 'password', ph: on ? 'Kayıtlı · değiştirmek için yeni değeri yaz' : '' })}</div>
    <div class="acts"><span class="grow"></span><button class="primary" id="uSave">Kaydet</button></div>
  </div>`;
}

function settingsHTML() {
  const s = data.stats;
  return `<div class="cards">
    <div class="card"><h3>Giriş</h3>
      <label class="row"><span><b>Giriş zorunlu</b><small>Hesabı olmayan kimse canvasları göremez; yeni hesaplar davet bağlantısıyla açılır.</small></span><label class="sw"><input type="checkbox" id="reqLogin" ${s.requireLogin ? 'checked' : ''}><i></i></label></label>
    </div>
    ${googleHTML()}
    ${smtpHTML()}${photoHTML()}
    <div class="card"><h3>Veri</h3>
      <div class="row"><span><b>Veritabanı: ${s.db === 'postgres' ? 'Postgres' : 'SQLite'}</b><small>${s.db === 'postgres' ? 'DATABASE_URL ile bağlı.' : 'data/purjam.db dosyasında. Postgres için sunucuyu DATABASE_URL=postgres://… ile başlat.'}</small></span></div>
      <div class="row"><span><b>Dosyalar: ${({ disk: 'disk', r2: 'Cloudflare R2', s3: 'S3' })[s.storage]}</b><small>${s.storage === 'disk' ? 'data/uploads ve data/files klasörlerinde. R2 ya da S3 için S3_BUCKET, S3_ENDPOINT, S3_ACCESS_KEY_ID ve S3_SECRET_ACCESS_KEY ayarla.' : 'Dosyalar bucket’ta; PurJam üzerinden, erişim kontrolüyle sunuluyor.'} ${fmtSize(s.used)} kullanılıyor.</small></span></div>
      <div class="row"><span><b>Kullanılmayan dosyalar</b><small>Hiçbir canvasta, yedekte, yayında ya da profilde geçmeyen, 7 günden eski dosyalar. Sen silmeden hiçbiri silinmez.</small></span><button class="ghost" id="unused">Bul</button></div>
      <div class="row"><span><b>Yayındaki sayfalar ve davetler</b><small>${s.publishes} yayın bağlantısı, ${s.invites} geçerli davet.</small></span></div>
    </div>
    <div class="card"><h3>Örnek canvaslar</h3>
      <div class="row"><span><b>Öğrenci, yazılım ekibi, kreatif ajans</b><small>Gerçek kullanım senaryolarıyla hazırlanmış üç canvas. Silinenleri geri ekler, var olanlara dokunmaz.</small></span><button class="ghost" id="demos">Örnekleri ekle</button></div>
    </div>
  </div>`;
}

document.querySelector('.aTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; history.replaceState(null, '', tab === 'overview' ? location.pathname : '#' + tab); render(); } });
addEventListener('hashchange', () => { const t = location.hash.slice(1) || 'overview'; if (TABS.includes(t) && t !== tab && data) { tab = t; render(); } });
$('#body').addEventListener('input', e => { if (e.target.id === 'q') { find[tab] = e.target.value; drawTable(); } });
$('#body').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-person]')) { e.preventDefault(); openPerson(e.target.dataset.person); } });
$('#body').addEventListener('change', async e => {
  const t = e.target;
  // only the switches and role menus save on change; text fields wait for Kaydet,
  // so leaving one must not reload the page and wipe what was typed
  if (!t.dataset.role && !t.dataset.active && t.id !== 'reqLogin') return;
  try {
    if (t.dataset.role) { const a = t.value === 'admin'; await post('/api/admin/user', { id: t.dataset.role, admin: a }); toast(a ? 'Admin yapıldı' : 'Artık üye'); }
    if (t.dataset.active) { await post('/api/admin/user', { id: t.dataset.active, disabled: !t.checked }); toast(t.checked ? 'Hesap açıldı' : 'Hesap kapatıldı: artık giriş yapamaz'); }
    if (t.id === 'reqLogin') { await post('/api/admin/settings', { requireLogin: t.checked }); toast(t.checked ? 'Giriş artık zorunlu' : 'Giriş zorunluluğu kalktı'); }
  } catch (x) { t.checked = !t.checked; toast(x.message); }
  load();
});
async function deleteUser(b) {
  if (!confirm(`${b.dataset.name} hesabı silinsin mi? Bu geri alınamaz; canvaslardaki kartları kalır.`)) return false;
  try { await post('/api/admin/user', { id: b.dataset.del, delete: true }); toast('Hesap silindi'); ST.d = null; load(); return true; } catch (x) { toast(x.message); return false; }
}
$('#body').addEventListener('click', async e => {
  const who = e.target.closest('[data-person]'); if (who) { openPerson(who.dataset.person); return; }
  const unpub = e.target.closest('[data-unpub]'), unlink = e.target.closest('[data-unlink]');
  if (unpub && confirm('Bu bölüm yayından kaldırılsın mı? Bağlantısı bir daha açılmaz.') || unlink && confirm(`"${unlink.dataset.name}" canvasının bağlantısı kapatılsın mı? Yalnızca adıyla davet edilenler girebilir.`)) {
    try { await post('/api/admin/unlink', unpub ? { slug: unpub.dataset.unpub } : { canvas: unlink.dataset.unlink }); toast('Bağlantı kapatıldı'); } catch (x) { toast(x.message); }
    showLinks(); return;
  }
  const by = e.target.closest('[data-sort]');
  if (by) { const [k, dir] = sort[tab], n = by.dataset.sort; sort[tab] = [n, k === n ? -dir : ['name', 'owner', 'country'].includes(n) ? 1 : -1]; drawTable(); $(`[data-sort="${n}"]`).focus(); return; }
  for (const [name, set] of Object.entries({ days: v => { ST.days = localStorage.adminDays = +v; }, metric: v => { ST.metric = v; }, who: v => { ST.who = v; } })) {
    const b = e.target.closest(`[data-${name}]`); if (!b) continue;
    set(b.dataset[name]); await showOverview(); $(`[data-${name}="${b.dataset[name]}"]`)?.focus(); return;
  }
  const cvdel = e.target.closest('[data-cvdel]');
  if (cvdel && confirm(`"${cvdel.dataset.name}" canvası silinsin mi? İçindeki tüm kartlar gider; silmeden önce bir yedek alınır.`)) {
    try { await post('/api/admin/canvas', { id: cvdel.dataset.cvdel, delete: true }); toast('Canvas silindi'); ST.d = null; load(); } catch (x) { toast(x.message); }
  }
  const id = e.target.id, v = s => $('#' + s).value.trim();
  try {
    if (id === 'gSave') {
      const body = { googleId: v('gId'), publicUrl: v('pubUrl') };
      if (v('gSecret')) body.googleSecret = v('gSecret');
      data.config = await post('/api/admin/config', body); render();
      toast(data.config.googleOn ? 'Google ile giriş açık' : 'Kaydedildi; açmak için kimlik ve gizli anahtar gerekli');
    }
    if (id === 'gOff' && confirm('Google ile giriş kapatılsın mı? Google hesabıyla girenler şifre belirleyene kadar giremez.')) {
      data.config = await post('/api/admin/config', { googleId: '', googleSecret: '' }); render(); toast('Google ile giriş kapatıldı');
    }
    if (id === 'mSave') {
      const body = { smtpHost: v('mHost'), smtpPort: +v('mPort') || 587, smtpUser: v('mUser'), smtpFrom: v('mFrom') };
      if (v('mPass')) body.smtpPass = v('mPass');
      data.config = await post('/api/admin/config', body); render(); toast('E-posta ayarları kaydedildi');
    }
    if (id === 'uSave' && v('uKey')) { data.config = await post('/api/admin/config', { unsplashKey: v('uKey') }); render(); toast('Kaydedildi'); }
    if (id === 'mTest') { e.target.disabled = true; const j = await post('/api/admin/mailtest', {}); toast(`${j.sent} adresine gönderildi`); e.target.disabled = false; }
  } catch (x) { toast(x.message); if (id === 'mTest') e.target.disabled = false; }
  const cp = e.target.closest('[data-copy]');
  if (cp) { navigator.clipboard?.writeText($('#' + cp.dataset.copy).textContent); toast('Kopyalandı'); }
  if (e.target.id === 'unused') {
    const b = e.target, before = +b.dataset.before; b.disabled = true;
    try {
      if (!before) { // look first; the same button then offers to delete them
        const j = await get('/api/admin/unused');
        if (j.files) { b.dataset.before = j.before; b.dataset.n = j.files; b.textContent = `${j.files} dosyayı sil · ${fmtSize(j.bytes)}`; } else toast('Kullanılmayan dosya yok');
      } else if (confirm(`${b.dataset.n} dosya kalıcı olarak silinsin mi? Bu geri alınamaz.`)) {
        const j = await post('/api/admin/unused', { before }); toast(`${j.files} dosya silindi`); load();
      }
    } catch (x) { toast(x.message); }
    b.disabled = false;
  }
  if (e.target.id === 'demos') {
    try { const j = await post('/api/admin/settings', { demos: true }); toast(j.added ? `${j.added} örnek canvas eklendi` : 'Örnek canvasların hepsi zaten var'); load(); } catch (x) { toast(x.message); }
  }
});
load();
setInterval(() => { if (tab === 'overview' && data && !document.hidden && !document.querySelector('dialog[open]')) showOverview(true); }, 60000); // who is here now
