'use strict';
/* ---------- Who may do what on a canvas ----------
   The server sends this tab's role (owner, edit or view) with the board and
   whenever it changes; the owner also gets the access settings and members.
   A viewer looks, moves around, talks and comments; everything that would
   change the canvas is hidden here and refused by the server anyway. */

S.role = 'edit'; S.access = null;
const canEditHere = () => S.role === 'owner' || S.role === 'edit';
const ROLE_TXT = { owner: 'sahip', edit: 'düzenleyebilir', view: 'görüntüleyebilir' };

function applyRole() {
  const view = !canEditHere();
  document.body.classList.toggle('viewOnly', view);
  let b = $('#viewBadge');
  if (view && !b) {
    $('#shareBtn').insertAdjacentHTML('beforebegin', `<span class="viewBadge" id="viewBadge" title="Bu canvası yalnızca görüntüleyebilirsin; yorum bırakabilirsin"><svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>Görüntüleme</span>`);
  } else if (!view && b) b.remove();
  if (view && !['select', 'hand', 'comment'].includes(S.tool)) setTool('select');
}

const _onMessageAcc = onMessage;
onMessage = function (m) {
  if (m.noAccess) { noAccessScreen(m.known); return; }
  if (m.role) { const was = S.role; S.role = m.role; if (was !== m.role) { applyRole(); if (S.board && was && m.role !== was) toast(m.role === 'view' ? 'Artık bu canvası yalnızca görüntüleyebilirsin' : 'Artık bu canvası düzenleyebilirsin'); } }
  if ('access' in m || m.role) { S.access = m.access || null; if (!$('#peoplePop').hidden) renderPeople(); }
  if (m.denied) { deniedToast(m.denied); return; }
  if (m.board && m.role) { S.trial = m.trial || null; trialBar(); }
  if (m.gone && m.why === 'expired') { trialGone(); return; }
  if (m.gone) {
    if (m.why === 'removed') toast('Canvas sahibi seni bu canvastan çıkardı');
    if (m.why === 'left') toast('Canvas listenden çıkarıldı');
    if (!m.to) { noAccessScreen(true); return; }
    if (m.why) { switchCanvas(m.to); return; }
  }
  _onMessageAcc(m);
};
let deniedAt = 0;
function deniedToast(type) {
  if (Date.now() - deniedAt < 2500) return;
  deniedAt = Date.now();
  toast(type === 'canvasCreate' ? 'Canvas oluşturmak için giriş yap' : 'Bu canvası yalnızca görüntüleyebilirsin');
}

// No way in: a guest without a link that lets guests in.
function noAccessScreen(known) {
  S.locked = 'noaccess'; S.board = null; clearCards();
  S.ws?.close();
  const next = encodeURIComponent('/' + location.hash);
  modal(`<h2>${known ? 'Bu canvas için giriş yapman gerekiyor' : 'Canvas bulunamadı'}</h2>
    <p>${known ? 'Canvasın sahibi misafirlere kapattı. Hesabınla giriş yap ya da hesap aç; sahibi seni ekleyince canvas listende görünür.' : 'Bağlantı yanlış olabilir ya da canvas silinmiş.'}</p>
    <div class="mFoot"><a class="mBtn plain" href="/welcome">PurJam'i tanı</a><a class="mBtn plain" href="/try">Hesapsız dene</a><span class="grow"></span><a class="mBtn" href="/login?next=${next}">Giriş yap</a><a class="mBtn primary" href="/signup?next=${next}">Hesap aç</a></div>`, null, { required: true });
}

/* --- a trial canvas: someone without an account trying PurJam --- */
function trialBar() {
  let bar = $('#trialBar');
  if (!S.trial || S.user) { bar?.remove(); return; }
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'trialBar'; bar.className = 'trialBar'; bar.setAttribute('role', 'status');
    document.body.appendChild(bar);
  }
  const next = encodeURIComponent('/app' + location.hash);
  bar.innerHTML = `<span class="tbDot" aria-hidden="true"></span>
    <span class="tbTxt"><b>Bu canvası korumak için üye ol.</b> <span>Üye olmazsan çıktıktan 1 saat sonra silinir.</span></span>
    <a class="tbBtn" href="/login?next=${next}">Giriş yap</a><a class="tbBtn primary" href="/signup?next=${next}">Üye ol</a>`;
}
function trialGone() {
  S.locked = 'noaccess'; S.board = null; clearCards(); S.trial = null; trialBar();
  S.ws?.close();
  modal(`<h2>Deneme canvası silindi</h2>
    <p>Üye olmadan açılan canvaslar çıktıktan 1 saat sonra silinir. Yeniden deneyebilir ya da üye olup canvaslarını saklayabilirsin.</p>
    <div class="mFoot"><a class="mBtn plain" href="/welcome">PurJam'i tanı</a><span class="grow"></span><a class="mBtn" href="/try">Yeniden dene</a><a class="mBtn primary" href="/signup">Üye ol</a></div>`, null, { required: true });
}

// Signing in from inside the app reconnects, so the role and the list are the account's.
const _signedInAcc = signedIn;
signedIn = function (j) { _signedInAcc(j); connect(); };

/* --- a viewer cannot change anything: stop the gestures before they start --- */
const viewerKeys = new Set(['Escape', ' ', '+', '-', '=', '0', '?', 'Shift', 'Meta', 'Control', 'Alt']);
document.addEventListener('keydown', e => {
  if (canEditHere() || e.target.closest('input, textarea, [contenteditable]')) return;
  const k = e.key.toLowerCase();
  if (viewerKeys.has(e.key) || ((e.metaKey || e.ctrlKey) && ['c', 'k', 'f', '=', '-', '0'].includes(k)) || k === 'c' || k === 'v' || k === 'h') return;
  e.stopImmediatePropagation(); e.preventDefault();
}, true);
document.addEventListener('pointerdown', e => {
  if (canEditHere() || e.button !== 0) return;
  const t = e.target;
  if (t.closest('.card') && !t.closest('.pinCard, .fileGet, a') && S.tool !== 'hand') { e.stopPropagation(); e.preventDefault(); startViewerPan(e); }
}, true);
['dblclick', 'paste', 'drop', 'dragover'].forEach(ev => document.addEventListener(ev, e => {
  if (canEditHere() || e.target.closest('input, textarea, [contenteditable], .modal, .panel, #side')) return;
  if (ev === 'dblclick' && e.target.closest('.pinCard')) return;
  e.stopPropagation(); e.preventDefault();
  if (ev === 'drop' || ev === 'paste') deniedToast('edit');
}, true));
// Dragging on a card pans the view, as on empty canvas.
function startViewerPan(e) {
  const x0 = e.clientX, y0 = e.clientY, v0 = { ...S.view };
  const move = ev => { S.view.x = v0.x + ev.clientX - x0; S.view.y = v0.y + ev.clientY - y0; applyView(); };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}

/* --- the canvas menu: owner things only for the owner --- */
const _canvasMenuAcc = canvasMenu;
canvasMenu = function () {
  _canvasMenuAcc();
  const c = current(); if (!c) return;
  const box = $('#modalBox');
  if (S.role !== 'owner') {
    box.querySelector('[data-act="lock"]')?.remove();
    const del = box.querySelector('[data-act="delete"]');
    if (del) { del.disabled = false; del.dataset.act = 'leave'; del.textContent = '↩ Listemden çıkar'; }
    if (!canEditHere()) box.querySelector('[data-act="history"]')?.remove();
  } else box.querySelector('[data-act="delete"]')?.removeAttribute('disabled');
  if (!canEditHere()) box.querySelector('[data-act="rename"]')?.remove();
  const p = box.querySelector('p');
  if (p && c.owner && S.role !== 'owner') p.textContent = `${c.owner} adlı kişinin canvası · ${ROLE_TXT[S.role]}`;
  const cb = modalCb;
  modalCb = act => {
    if (act === 'leave') { confirmBox(`“${c.name}” listenden çıkarılsın mı?`, 'Canvas silinmez; bağlantıyla yeniden açabilirsin.', 'Çıkar', () => send({ type: 'canvasLeave' })); return; }
    return cb?.(act);
  };
};
const _renameCanvasAcc = renameCanvas;
renameCanvas = function () { if (canEditHere()) _renameCanvasAcc(); };
const _newCanvasAcc = newCanvas;
newCanvas = function () { if (!S.user) { deniedToast('canvasCreate'); accountModal(); return; } _newCanvasAcc(); };

/* --- the sidebar marks canvases shared with you --- */
const _renderSideAcc = renderSide;
renderSide = function () {
  _renderSideAcc();
  if (S.side !== 'canvases') return;
  $$('#sideBody [data-go]').forEach(row => {
    const c = S.canvases.find(x => x.id === row.dataset.go);
    if (c && !c.mine && S.user) { row.title = `${c.owner || 'Biri'} paylaştı · ${ROLE_TXT[c.role] || ''}`; row.querySelector('.name')?.insertAdjacentHTML('afterend', '<span class="sharedTag">paylaşılan</span>'); }
  });
};

/* --- Share, like FigJam: who has access and what they may do --- */
const SH_I = {
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3z"/></svg>',
  guest: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/><path d="M17.5 4.5l2 2M19.5 4.5l-2 2"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg>',
};
const roleSelect = (attr, val, opts) => `<select class="shRole" ${attr}>${opts.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
const avatarHTML = (name, avatar, i) => avatar ? `<span class="peer"><img src="${esc(avatar)}" alt=""></span>` : `<span class="peer" style="background:${PEER_COLORS[i % 8]}">${esc(initials(name))}</span>`;
renderPeople = function () {
  const pop = $('#peoplePop'), c = current(), owner = S.role === 'owner', a = S.access;
  pop.classList.add('sharePop');
  const inviteRole = owner ? roleSelect('id="shInvRole"', 'view', [['view', 'görüntüleyebilir'], ['edit', 'düzenleyebilir']]) : '<span class="shRoleTxt">görüntüleyebilir</span>';
  const here = Object.entries(S.board?.people || {}).filter(([id]) => id !== S.me);
  let rows = '';
  if (owner && a) {
    rows += `<div class="shRow"><span class="shIco">${SH_I.globe}</span><span class="shName">Bağlantıya sahip hesaplar<small>Giriş yapıp bağlantıyı açan herkes</small></span>${roleSelect('data-acc="link"', a.linkRole, [['view', 'görüntüleyebilir'], ['edit', 'düzenleyebilir']])}</div>`;
    rows += `<div class="shRow"><span class="shIco">${SH_I.guest}</span><span class="shName">Misafirler<small>Hesabı olmadan bağlantıyı açanlar</small></span>${roleSelect('data-acc="guests"', a.guests || 'view', [['off', 'giremez'], ['view', 'görüntüleyebilir'], ['edit', 'düzenleyebilir']])}</div>`;
    rows += `<div class="shRow"><span class="peer" style="background:${PEER_COLORS[S.color % 8]}">${esc(initials(S.user?.name || S.name || '?'))}</span><span class="shName"><span><span class="who">${esc(S.user?.name || S.name)}</span> <i>(sen)</i></span></span><span class="shRoleTxt">sahip</span></div>`;
    a.members.forEach((m, i) => {
      rows += `<div class="shRow">${avatarHTML(m.name, m.avatar, i + 1)}<span class="shName"><span class="who">${esc(m.name)}</span>${m.email ? `<small class="who">${esc(m.email)}</small>` : ''}</span>${roleSelect(`data-mem="${esc(m.id)}"`, m.role, [['view', 'görüntüleyebilir'], ['edit', 'düzenleyebilir'], ['remove', 'Erişimi kaldır']])}</div>`;
    });
  } else {
    rows += `<div class="shRow"><span class="shIco">${SH_I.globe}</span><span class="shName">${c?.owner ? `${esc(c.owner)} adlı kişinin canvası` : 'Bu canvas'}<small>Erişimi canvas sahibi yönetir</small></span><span class="shRoleTxt">sen: ${ROLE_TXT[S.role] || 'misafir'}</span></div>`;
  }
  if (here.length) rows += `<div class="shSub">Şu an burada</div>` + here.map(([id, p]) => `<div class="shRow ppRow" data-pid="${id}"><span class="peer${typeof V_SPEAK !== 'undefined' && V_SPEAK.has(id) ? ' speaking' : ''}" style="background:${PEER_COLORS[p.color % 8]}">${esc(initials(p.name))}</span><span class="shName"><span><span class="who">${esc(p.name)}</span>${p.verified ? '' : ' <i>(misafir)</i>'}</span></span></div>`).join('');
  pop.innerHTML = `<div class="shCard">
    <div class="shHead"><b>Bu canvası paylaş</b><button class="shLink" data-pp="link">${SH_I.link}Bağlantıyı kopyala</button><button class="icon" data-pp="close" aria-label="Kapat">${I.x}</button></div>
    ${S.user ? `<form class="shInvite" id="shInvForm"><input class="shField" id="shInvMail" type="email" placeholder="E-posta ile davet et (isteğe bağlı)" autocomplete="off">${inviteRole}<button class="shInviteBtn" type="submit">Davet et</button></form>`
      : `<div class="shInvite"><div class="shField">Davet etmek için giriş yap</div><button class="shInviteBtn" data-pp="account">Giriş yap</button></div>`}
    <div id="shInv"></div>
    <div class="shSub">Erişimi olanlar</div>
    ${rows}
  </div>
  <div class="shCard shMore">
    ${owner ? `<button class="shOpt" data-pp="lock"><span class="shOptIco">${I.lock}</span><span class="shName">${c?.locked ? 'Canvas şifresini değiştir' : 'Canvasa şifre koy'}<small>Bağlantıyı bilen biri şifreyi de bilmeli</small></span>${SH_I.chev}</button>` : ''}
    ${canEditHere() ? `<button class="shOpt" data-pp="pubhelp"><span class="shOptIco">${SH_I.globe}</span><span class="shName">Bir bölümü web sayfası olarak yayınla<small>Bölümü seç, üstteki çubuktan “Yayınla”ya bas. Geçici bağlantı, istersen şifreli.</small></span>${SH_I.chev}</button>` : ''}
    <button class="shOpt" data-pp="account"><span class="shOptIco">${I.user}</span><span class="shName">${S.user ? `Hesap: ${esc(S.user.name)}` : 'Giriş yap ya da hesap aç'}<small>${S.user ? 'Hesap ve çıkış' : 'Kendi canvasların ve davetler için hesap gerekir'}</small></span>${SH_I.chev}</button>
  </div>`;
};
$('#peoplePop').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.acc === 'link') { send({ type: 'canvasAccess', name: t.value }); toast(t.value === 'edit' ? 'Bağlantıyla gelen hesaplar düzenleyebilir' : 'Bağlantıyla gelen hesaplar görüntüleyebilir'); }
  if (t.dataset.acc === 'guests') { send({ type: 'canvasAccess', item: t.value }); toast({ off: 'Misafirler artık giremez', view: 'Misafirler görüntüleyebilir', edit: 'Misafirler düzenleyebilir' }[t.value]); }
  if (t.dataset.mem) {
    const m = S.access?.members.find(x => x.id === t.dataset.mem);
    if (t.value === 'remove') { confirmBox(`${m?.name || 'Bu kişi'} canvastan çıkarılsın mı?`, 'Canvas onun listesinden çıkar; bağlantıyı yeniden açarsa bağlantı ayarındaki rolle girer.', 'Erişimi kaldır', () => send({ type: 'memberRole', id: t.dataset.mem, item: 'remove' })); renderPeople(); return; }
    send({ type: 'memberRole', id: t.dataset.mem, item: t.value }); toast(`${m?.name || 'Kişi'} artık ${ROLE_TXT[t.value]}`);
  }
});
$('#peoplePop').addEventListener('submit', async e => {
  if (e.target.id !== 'shInvForm') return;
  e.preventDefault();
  const email = $('#shInvMail').value.trim(), role = $('#shInvRole')?.value || 'view';
  try {
    const j = await api('/api/invite', { canvas: S.canvas, token: token(S.canvas), role, email });
    const link = `${location.origin}/#invite=${j.code}`;
    $('#shInv').innerHTML = `<div class="invBox"><input readonly value="${esc(link)}"><button type="button" data-copyinv>Kopyala</button></div><small class="shNote">${j.mailed ? `${esc(j.mailed)} adresine gönderildi · ` : j.mailError ? `${esc(j.mailError)} · ` : ''}7 gün geçerli · ${ROLE_TXT[j.role]}</small>`;
    if (!j.mailed) navigator.clipboard?.writeText(link).then(() => toast('Davet bağlantısı kopyalandı'));
    else toast('Davet gönderildi ✉️');
    $('#shInvMail').value = '';
  } catch (err) { toast(err.message); }
});
