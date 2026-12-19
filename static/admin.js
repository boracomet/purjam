'use strict';
// Admin panel: members, canvases, storage and sign-in settings.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let data = null, tab = 'users', filter = '';

const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
const fmtDate = t => t ? new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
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
  const me = data.users.find(u => u.id === data.me);
  $('#who').textContent = me ? me.name : '';
  render();
}

function render() {
  const s = data.stats;
  $('#stats').innerHTML = [
    ['Üye', s.users], ['Canvas', s.canvases], ['Kart', s.cards],
    ['Depolama', fmtSize(s.used), `${s.files} dosya · ${({ disk: 'disk', r2: 'Cloudflare R2', s3: 'S3' })[s.storage]}`],
    ['Veritabanı', s.db === 'postgres' ? 'Postgres' : 'SQLite'],
  ].map(([k, v, sub]) => `<div class="stat"><small>${k}</small><b>${esc(v)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`).join('');
  document.querySelectorAll('.aTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#body').innerHTML = tab === 'users' ? usersHTML() : tab === 'canvases' ? canvasesHTML() : settingsHTML();
  if (tab === 'users') { const i = $('#q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
}

function usersHTML() {
  const f = filter.toLocaleLowerCase('tr');
  const rows = data.users.filter(u => !f || (u.name + ' ' + u.email).toLocaleLowerCase('tr').includes(f));
  return `<div class="tblHead"><input id="q" class="search" placeholder="Ad ya da e-postayla ara" value="${esc(filter)}"><span class="grow"></span><small>${rows.length} üye</small></div>
  <div class="tblWrap"><table class="tbl">
    <thead><tr><th>Üye</th><th>Giriş</th><th>Katıldı</th><th>Son görülme</th><th>Rol</th><th>Durum</th><th></th></tr></thead>
    <tbody>${rows.map(u => `<tr class="${u.disabled ? 'off' : ''}">
      <td><div class="person">${u.avatar ? `<img src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<i style="background:hsl(${hue(u.name)} 65% 52%)">${esc(initials(u.name))}</i>`}<span><b>${esc(u.name)}${u.id === data.me ? ' <em>sen</em>' : ''}</b><small>${esc(u.email || 'e-posta yok')}</small></span></div></td>
      <td>${esc(u.provider)}</td><td>${fmtDate(u.time)}</td><td>${ago(u.seen)}</td>
      <td><select class="role" data-role="${u.id}" ${u.id === data.me ? 'disabled title="Kendi rolünü değiştiremezsin"' : ''} aria-label="Rol"><option value="member">Üye</option><option value="admin" ${u.admin ? 'selected' : ''}>Admin</option></select></td>
      <td><label class="sw"><input type="checkbox" data-active="${u.id}" ${u.disabled ? '' : 'checked'} ${u.id === data.me ? 'disabled' : ''}><i></i></label><small class="swLbl">${u.disabled ? 'Kapalı' : 'Açık'}</small></td>
      <td>${u.id === data.me ? '' : `<button class="link danger" data-del="${u.id}" data-name="${esc(u.name)}">Sil</button>`}</td>
    </tr>`).join('') || '<tr><td colspan="7" class="empty">Henüz üye yok.</td></tr>'}</tbody>
  </table></div>`;
}

function canvasesHTML() {
  return `<div class="tblWrap"><table class="tbl">
    <thead><tr><th>Canvas</th><th>Kart</th><th>Şu an içeride</th><th>Şifre</th><th>Oluşturuldu</th><th></th></tr></thead>
    <tbody>${data.canvases.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${c.cards}</td><td>${c.people ? `<span class="live">${c.people} kişi</span>` : '—'}</td><td>${c.locked ? 'Var' : '—'}</td><td>${fmtDate(c.time)}</td><td><a class="link" href="/#c=${esc(c.id)}">Aç</a></td></tr>`).join('')}</tbody>
  </table></div>`;
}

function settingsHTML() {
  const s = data.stats;
  return `<div class="cards">
    <div class="card"><h3>Giriş</h3>
      <label class="row"><span><b>Giriş zorunlu</b><small>Hesabı olmayan kimse canvasları göremez; yeni hesaplar davet bağlantısıyla açılır.</small></span><label class="sw"><input type="checkbox" id="reqLogin" ${s.requireLogin ? 'checked' : ''}><i></i></label></label>
      <div class="row"><span><b>Google ile giriş</b><small>${s.google ? 'Açık. Giriş ve kayıt sayfalarında “Google ile devam et” görünüyor.' : 'Kapalı. Açmak için Google Cloud’da bir OAuth istemcisi oluştur, sonra sunucuyu GOOGLE_CLIENT_ID ve GOOGLE_CLIENT_SECRET ile başlat. Yönlendirme adresi: <code>' + esc(location.origin) + '/auth/google/callback</code>'}</small></span><span class="pillTag ${s.google ? 'ok' : ''}">${s.google ? 'Açık' : 'Kapalı'}</span></div>
    </div>
    <div class="card"><h3>Veri</h3>
      <div class="row"><span><b>Veritabanı: ${s.db === 'postgres' ? 'Postgres' : 'SQLite'}</b><small>${s.db === 'postgres' ? 'DATABASE_URL ile bağlı.' : 'data/purjam.db dosyasında. Postgres için sunucuyu DATABASE_URL=postgres://… ile başlat.'}</small></span></div>
      <div class="row"><span><b>Dosyalar: ${({ disk: 'disk', r2: 'Cloudflare R2', s3: 'S3' })[s.storage]}</b><small>${s.storage === 'disk' ? 'data/uploads ve data/files klasörlerinde. R2 ya da S3 için S3_BUCKET, S3_ENDPOINT, S3_ACCESS_KEY_ID ve S3_SECRET_ACCESS_KEY ayarla.' : 'Dosyalar bucket’ta; PurJam üzerinden, erişim kontrolüyle sunuluyor.'} ${fmtSize(s.used)} kullanılıyor.</small></span></div>
      <div class="row"><span><b>Yayındaki sayfalar ve davetler</b><small>${s.publishes} yayın bağlantısı, ${s.invites} geçerli davet.</small></span></div>
    </div>
    <div class="card"><h3>Örnek canvaslar</h3>
      <div class="row"><span><b>Öğrenci, yazılım ekibi, kreatif ajans</b><small>Gerçek kullanım senaryolarıyla hazırlanmış üç canvas. Silinenleri geri ekler, var olanlara dokunmaz.</small></span><button class="ghost" id="demos">Örnekleri ekle</button></div>
    </div>
  </div>`;
}

document.querySelector('.aTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; render(); } });
$('#body').addEventListener('input', e => { if (e.target.id === 'q') { filter = e.target.value; render(); } });
$('#body').addEventListener('change', async e => {
  const t = e.target;
  try {
    if (t.dataset.role) { const a = t.value === 'admin'; await post('/api/admin/user', { id: t.dataset.role, admin: a }); toast(a ? 'Admin yapıldı' : 'Artık üye'); }
    if (t.dataset.active) { await post('/api/admin/user', { id: t.dataset.active, disabled: !t.checked }); toast(t.checked ? 'Hesap açıldı' : 'Hesap kapatıldı: artık giriş yapamaz'); }
    if (t.id === 'reqLogin') { await post('/api/admin/settings', { requireLogin: t.checked }); toast(t.checked ? 'Giriş artık zorunlu' : 'Giriş zorunluluğu kalktı'); }
  } catch (x) { t.checked = !t.checked; toast(x.message); }
  load();
});
$('#body').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]');
  if (del && confirm(`${del.dataset.name} hesabı silinsin mi? Bu geri alınamaz; canvaslardaki kartları kalır.`)) {
    try { await post('/api/admin/user', { id: del.dataset.del, delete: true }); toast('Hesap silindi'); load(); } catch (x) { toast(x.message); }
  }
  if (e.target.id === 'demos') {
    try { const j = await post('/api/admin/settings', { demos: true }); toast(j.added ? `${j.added} örnek canvas eklendi` : 'Örnek canvasların hepsi zaten var'); load(); } catch (x) { toast(x.message); }
  }
});
load();
