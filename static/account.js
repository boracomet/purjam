'use strict';
// Account page: profile, photo, e-mail and password; plan and storage; the
// canvases you own with their sharing; canvases shared with you; your data.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = typeof LOCALE === 'string' ? LOCALE : 'tr-TR';
let data = null, tab = (location.hash.slice(1) || 'profile'), filter = '';

const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? +(n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? +(n / 1048576).toFixed(1) + ' MB' : +(n / 1073741824).toFixed(2) + ' GB';
const fmtDate = t => t ? new Date(t).toLocaleDateString(L, { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const initials = n => ([...(n || '?').trim()][0] || '?').toLocaleUpperCase(L);
const hue = s => [...(s || '')].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2600); }
async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Olmadı'); e.data = j; throw e; }
  return j;
}
// Signing out leaves nothing of the account on this device: no reminders, no
// canvases kept for offline
async function forgetDevice() {
  try {
    const sub = await (await navigator.serviceWorker?.getRegistration('/'))?.pushManager?.getSubscription();
    if (sub) { await post('/api/push/off', { endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
    delete localStorage.push; await caches.delete('purjam-data'); await caches.delete('purjam-shell');
  } catch {}
}
const avatar = (u, cls = '') => u.avatar ? `<img class="${cls}" src="${esc(u.avatar)}" alt="" referrerpolicy="no-referrer">` : `<i class="${cls}" style="background:hsl(${hue(u.name)} 65% 52%)">${esc(initials(u.name))}</i>`;

async function load() {
  const r = await fetch('/api/account');
  if (r.status === 401) { location.replace('/login?next=/account'); return; }
  if (!r.ok) { setTimeout(load, 2000); return; }
  data = await r.json();
  $('#who').textContent = data.user.name;
  $('#adminLink').hidden = !data.user.admin;
  supBadge(data.support);
  render();
}

let sup = null;
const supBadge = n => { $('#supN').textContent = n; $('#supN').hidden = !n; };
function showSupport() { if (sup) sup.mount($('#body')); else sup = supPanel($('#body'), { news: supBadge }); }

function render() {
  const p = data.plan, pct = Math.min(100, p.used / p.quota * 100);
  $('#stats').innerHTML = `
    <div class="stat"><small>Plan</small><b>Ücretsiz</b><span>${fmtSize(p.quota)} depolama</span></div>
    <div class="stat"><small>Depolama</small><b>${fmtSize(p.used)}</b><span class="meter" title="%${pct.toFixed(1)}"><i style="width:${Math.max(pct, p.used ? 1.5 : 0)}%"></i></span><span>${fmtSize(p.quota)} içinden · ${p.files} dosya</span></div>
    <div class="stat"><small>Canvaslarım</small><b>${data.canvases.length}</b><span>${data.canvases.reduce((a, c) => a + c.cards, 0)} kart</span></div>
    <div class="stat"><small>Benimle paylaşılanlar</small><b>${data.shared.length}</b></div>`;
  document.querySelectorAll('.aTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  if (tab === 'support') { showSupport(); return; }
  $('#body').onclick = $('#body').oninput = null;
  $('#body').className = '';
  $('#body').innerHTML = tab === 'canvases' ? canvasesHTML() : tab === 'shared' ? sharedHTML() : tab === 'data' ? dataHTML() : profileHTML();
  if ($('#wNew')) passwordHint($('#wNew'), $('#wHint'), () => [data.user.name, data.user.email]);
  if (tab === 'canvases') { const i = $('#q'); if (i && filter) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
}

const field = (id, label, val, opts = {}) => `<label class="fld"><span>${esc(label)}</span><input id="${id}" type="${opts.type || 'text'}" value="${esc(val ?? '')}" placeholder="${esc(opts.ph || '')}" autocomplete="${opts.ac || 'off'}" spellcheck="false" ${opts.max ? `maxlength="${opts.max}"` : ''}></label>`;

function profileHTML() {
  const u = data.user;
  return `<div class="cards">
    <div class="card"><h3>Profil fotoğrafı</h3>
      <div class="row"><span class="person big">${avatar(u)}<span><b>${esc(u.name)}</b><small>PNG, JPEG, GIF ya da WebP · en çok 5 MB</small></span></span>
        <input type="file" id="avFile" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
        ${u.avatar ? '<button class="ghost danger" id="avDel">Kaldır</button>' : ''}<button class="ghost" id="avPick">${u.avatar ? 'Değiştir' : 'Fotoğraf yükle'}</button></div>
    </div>
    <div class="card"><h3>Hesap bilgileri</h3>
      <div class="fields two">
        ${field('pName', 'Ad', u.name, { max: 32, ac: 'name' })}
        ${field('pEmail', 'E-posta', u.email, { type: 'email', ac: 'email' })}
        <div id="pPassWrap" class="span2" hidden>${field('pPass', 'Mevcut şifren (e-postayı değiştirmek için)', '', { type: 'password', ac: 'current-password' })}</div>
      </div>
      <div class="acts"><small class="dim">Giriş: ${[u.password && 'şifre', u.google && 'Google'].filter(Boolean).join(' + ') || '—'} · Katıldın: ${fmtDate(u.time)}</small><span class="grow"></span><button class="primary" id="pSave">Kaydet</button></div>
    </div>
    <div class="card"><h3>${u.password ? 'Şifreyi değiştir' : 'Şifre belirle'}</h3>
      ${u.password ? '' : '<p class="help">Hesabın Google ile açıldı. Şifre belirlersen e-postan ve şifrenle de girebilirsin.</p>'}
      <div class="fields two pair">
        ${u.password ? field('wOld', 'Mevcut şifre', '', { type: 'password', ac: 'current-password' }) : ''}
        ${field('wNew', 'Yeni şifre', '', { type: 'password', ac: 'new-password', ph: 'Güçlü bir şifre seç' })}<small id="wHint" class="pwHint"></small>
      </div>
      <div class="acts"><span class="grow"></span><button class="primary" id="wSave">${u.password ? 'Şifreyi değiştir' : 'Şifre belirle'}</button></div>
    </div>
    <div class="card"><h3>Oturum</h3>
      <div class="row"><span><b>Çıkış yap</b><small>Bu tarayıcıdaki oturumu kapatır.</small></span><button class="ghost" id="logout">Çıkış yap</button></div>
    </div>
  </div>`;
}

const ACCESS = [['off', 'Kapalı · yalnızca davetliler'], ['view', 'Görüntüleyebilir'], ['edit', 'Düzenleyebilir']];
const opts = (list, val) => list.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('');

function canvasesHTML() {
  const f = filter.toLocaleLowerCase(L);
  const rows = data.canvases.filter(c => !f || c.name.toLocaleLowerCase(L).includes(f));
  return `<div class="tblHead"><input id="q" class="search" placeholder="Canvas ara" value="${esc(filter)}"><span class="grow"></span><small>${rows.length} canvas</small></div>
  <div class="tblWrap"><table class="tbl">
    <thead><tr><th>Canvas</th><th title="Giriş yapıp bağlantıyı açanlar">Bağlantıyla gelen hesaplar</th><th title="Hesabı olmadan bağlantıyı açanlar">Misafirler</th><th>Kişiler</th><th>Depolama</th><th>Oluşturuldu</th><th></th></tr></thead>
    <tbody>${rows.map(c => `<tr data-id="${esc(c.id)}">
      <td><span class="cvName"><input class="cvRename" value="${esc(c.name)}" maxlength="48" aria-label="Canvas adı" title="Adını değiştirmek için yaz, Enter’a bas">${c.locked ? '<button class="pillTag lockTag" data-unlock title="Şifreyi kaldır">🔒 şifreli</button>' : ''}</span><small class="dim">${c.cards} kart${c.people ? ` · <span class="live">${c.people} kişi içeride</span>` : ''}</small></td>
      <td><select class="role" data-link aria-label="Bağlantıyla gelen hesaplar">${opts([...ACCESS, ...(c.roles || []).map(r => [r.id, esc(r.name)])], c.linkRole)}</select></td>
      <td><select class="role" data-guests aria-label="Misafirler">${opts(ACCESS, c.guests).replace('Kapalı · yalnızca davetliler', 'Giremez')}</select></td>
      <td>${c.members ? `${c.members} kişi` : '<span class="dim">yalnızca sen</span>'}</td>
      <td>${c.size ? `${fmtSize(c.size)} <small class="dim">· ${c.files} dosya</small>` : '<span class="dim">—</span>'}</td>
      <td>${fmtDate(c.time)}</td>
      <td class="rowActs"><a class="link" href="/app#c=${esc(c.id)}">Aç</a><button class="link danger" data-delcv>Sil</button></td>
    </tr>`).join('') || `<tr><td colspan="7" class="empty">${filter ? 'Eşleşen canvas yok.' : 'Henüz canvasın yok.'}</td></tr>`}</tbody>
  </table></div>
  <p class="help foot">Kişileri tek tek eklemek, çıkarmak ya da rollerini değiştirmek için canvası aç ve sağ üstteki <b>Paylaş</b>’a bas.</p>`;
}

function sharedHTML() {
  return `<div class="tblWrap"><table class="tbl">
    <thead><tr><th>Canvas</th><th>Sahibi</th><th>Yetkin</th><th>Kart</th><th></th></tr></thead>
    <tbody>${data.shared.map(c => `<tr data-id="${esc(c.id)}"><td data-user><b>${esc(c.name)}</b></td><td data-user>${esc(c.owner)}</td><td>${c.roleName ? `<span data-user>${esc(c.roleName)}</span>` : c.role === 'edit' ? 'Düzenleyebilir' : 'Görüntüleyebilir'}</td><td>${c.cards}</td>
      <td class="rowActs"><a class="link" href="/app#c=${esc(c.id)}">Aç</a><button class="link danger" data-leave>Listemden çıkar</button></td></tr>`).join('') || '<tr><td colspan="5" class="empty">Seninle paylaşılan bir canvas yok.</td></tr>'}</tbody>
  </table></div>`;
}

function dataHTML() {
  const p = data.plan, u = data.user, pct = Math.min(100, p.used / p.quota * 100);
  const top = [...data.canvases].filter(c => c.size).sort((a, b) => b.size - a.size).slice(0, 5);
  return `<div class="cards">
    <div class="card"><h3>Planın <span class="pillTag ok">Ücretsiz</span></h3>
      <div class="row"><span><b>${fmtSize(p.used)} / ${fmtSize(p.quota)} kullanılıyor</b><span class="meter wide"><i style="width:${Math.max(pct, p.used ? 1 : 0)}%"></i></span><small>Senin canvaslarındaki resimler ve dosyalar sayılır. Kart, yazı ve çizimler yer kaplamaz.</small></span></div>
      ${top.length ? `<div class="row"><span><b>En çok yer kaplayanlar</b>${top.map(c => `<small>${esc(c.name)} · ${fmtSize(c.size)}</small>`).join('')}</span></div>` : ''}
      <div class="row"><span><b>Daha fazla alan</b><small>Ücretli planlar yakında. Şimdilik tüm özellikler ücretsiz.</small></span><button class="ghost" disabled>Yakında</button></div>
    </div>
    <div class="card"><h3>Verilerin</h3>
      <div class="row"><span><b>Verilerimi indir</b><small>Hesap bilgilerin, sahibi olduğun bütün canvaslar ve bileşenlerin tek bir JSON dosyasında.</small></span><a class="ghost" href="/api/account/export" download>İndir</a></div>
    </div>
    <div class="card dangerZone"><h3>Hesabı ve verilerimi sil</h3>
      <p class="help">Hesabın, sahibi olduğun <b>${data.canvases.length} canvas</b> ve bileşenlerin silinir; paylaşılan canvaslardan çıkarılırsın. Bu geri alınamaz.</p>
      <div class="fields two">${u.password ? field('dPass', 'Onay için şifren', '', { type: 'password', ac: 'current-password' }) : field('dName', `Onay için hesap adını yaz: ${u.name}`, '', {})}</div>
      <div class="acts"><span class="grow"></span><button class="ghost danger solid" id="dGo">Hesabımı kalıcı olarak sil</button></div>
    </div>
  </div>`;
}

document.querySelector('.aTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); render(); } });
$('#body').addEventListener('input', e => {
  if (e.target.id === 'q') { filter = e.target.value; render(); }
  if (e.target.id === 'pEmail') $('#pPassWrap').hidden = !data.user.password || e.target.value.trim().toLowerCase() === (data.user.email || '');
});
$('#body').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('cvRename')) e.target.blur(); });
$('#body').addEventListener('focusout', async e => {
  const t = e.target;
  if (!t.classList.contains('cvRename')) return;
  const id = t.closest('tr').dataset.id, c = data.canvases.find(x => x.id === id), name = t.value.trim();
  if (!c || !name || name === c.name) { t.value = c?.name || ''; return; }
  try { await post('/api/account/canvas', { id, name }); c.name = name; toast('Canvasın adı değişti'); } catch (x) { toast(x.message); t.value = c.name; }
});
$('#body').addEventListener('change', async e => {
  const t = e.target, tr = t.closest('tr');
  try {
    if (t.id === 'avFile' && t.files[0]) {
      const fd = new FormData(); fd.append('file', t.files[0]);
      const r = await fetch('/api/account/avatar', { method: 'POST', body: fd }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Yüklenemedi');
      data.user.avatar = j.avatar; render(); toast('Profil fotoğrafın güncellendi');
    }
    if (t.dataset.link !== undefined) { await post('/api/account/canvas', { id: tr.dataset.id, linkRole: t.value }); toast({ off: 'Yalnızca davet ettiklerin girebilir', view: 'Bağlantıyla gelen hesaplar görüntüleyebilir', edit: 'Bağlantıyla gelen hesaplar düzenleyebilir' }[t.value] || 'Kaydedildi'); load(); }
    if (t.dataset.guests !== undefined) { await post('/api/account/canvas', { id: tr.dataset.id, guests: t.value }); toast({ off: 'Misafirler artık giremez', view: 'Misafirler görüntüleyebilir', edit: 'Misafirler düzenleyebilir' }[t.value]); load(); }
  } catch (x) { toast(x.message); load(); }
});
$('#body').addEventListener('click', async e => {
  const t = e.target, id = t.id, v = s => $('#' + s)?.value.trim() ?? '';
  const tr = t.closest('tr'), c = tr && (data.canvases.find(x => x.id === tr.dataset.id) || data.shared.find(x => x.id === tr.dataset.id));
  try {
    if (id === 'avPick') $('#avFile').click();
    if (id === 'avDel') { await fetch('/api/account/avatar?remove=1', { method: 'POST' }); data.user.avatar = ''; render(); toast('Profil fotoğrafı kaldırıldı'); }
    if (id === 'pSave') {
      const j = await post('/api/account/profile', { name: v('pName'), email: v('pEmail'), password: $('#pPass')?.value || '' });
      Object.assign(data.user, j.user); $('#who').textContent = j.user.name; render(); toast('Kaydedildi');
    }
    if (id === 'wSave') {
      await post('/api/account/password', { current: $('#wOld')?.value || '', new: $('#wNew').value });
      data.user.password = true; render(); toast('Şifren değişti');
    }
    if (id === 'logout') {
      await forgetDevice();
      await post('/api/logout', {}); localStorage.removeItem('nameMine'); location.href = '/';
    }
    if (t.dataset.unlock !== undefined && confirm(`“${c.name}” canvasının şifresi kaldırılsın mı?`)) { await post('/api/account/canvas', { id: c.id, unlock: true }); toast('Şifre kaldırıldı'); load(); }
    if (t.dataset.delcv !== undefined && confirm(`“${c.name}” silinsin mi? İçindeki ${c.cards} kart da silinir.`)) { await post('/api/account/canvas', { id: c.id, delete: true }); toast('Canvas silindi'); load(); }
    if (t.dataset.leave !== undefined && confirm(`“${c.name}” listenden çıkarılsın mı? Tekrar girmek için yeni bir davet gerekebilir.`)) { await post('/api/account/canvas', { id: c.id, leave: true }); toast('Listenden çıkarıldı'); load(); }
    if (id === 'dGo' && confirm('Hesabın ve bütün canvasların kalıcı olarak silinsin mi? Bu geri alınamaz.')) {
      await forgetDevice(); await post('/api/account/delete', { password: $('#dPass')?.value || '', confirm: v('dName') });
      localStorage.removeItem('nameMine'); localStorage.removeItem('name'); location.href = '/';
    }
  } catch (x) {
    toast(x.message);
    if (x.data?.needPassword) { $('#pPassWrap').hidden = false; $('#pPass')?.focus(); }
  }
});
addEventListener('hashchange', () => { const t = location.hash.slice(1); if (data && t && t !== tab) { tab = t; render(); } });
load();
