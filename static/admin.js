'use strict';
// Admin panel: members, canvases, storage and sign-in settings.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let data = null, tab = ['users', 'canvases', 'settings'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'users', filter = '';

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
    <thead><tr><th>Canvas</th><th>Sahibi</th><th>Kart</th><th>Şu an içeride</th><th>Şifre</th><th>Oluşturuldu</th><th></th></tr></thead>
    <tbody>${data.canvases.map(c => `<tr><td data-user><b>${esc(c.name)}</b></td><td data-user>${esc(c.owner || '—')}${c.members ? ` <small class="dim">+${c.members}</small>` : ''}</td><td>${c.cards}</td><td>${c.people ? `<span class="live">${c.people} kişi</span>` : '—'}</td><td>${c.locked ? 'Var' : '—'}</td><td>${fmtDate(c.time)}</td><td class="acts2"><a class="link" href="/#c=${esc(c.id)}">Aç</a> <button class="link danger" data-cvdel="${esc(c.id)}" data-name="${esc(c.name)}">Sil</button></td></tr>`).join('')}</tbody>
  </table></div>`;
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

document.querySelector('.aTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; history.replaceState(null, '', tab === 'users' ? location.pathname : '#' + tab); render(); } });
$('#body').addEventListener('input', e => { if (e.target.id === 'q') { filter = e.target.value; render(); } });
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
$('#body').addEventListener('click', async e => {
  const del = e.target.closest('[data-del]');
  if (del && confirm(`${del.dataset.name} hesabı silinsin mi? Bu geri alınamaz; canvaslardaki kartları kalır.`)) {
    try { await post('/api/admin/user', { id: del.dataset.del, delete: true }); toast('Hesap silindi'); load(); } catch (x) { toast(x.message); }
  }
  const cvdel = e.target.closest('[data-cvdel]');
  if (cvdel && confirm(`"${cvdel.dataset.name}" canvası silinsin mi? İçindeki tüm kartlar gider; silmeden önce bir yedek alınır.`)) {
    try { await post('/api/admin/canvas', { id: cvdel.dataset.cvdel, delete: true }); toast('Canvas silindi'); load(); } catch (x) { toast(x.message); }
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
