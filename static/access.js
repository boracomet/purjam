'use strict';
/* ---------- Who may do what on a canvas ----------
   The server sends this tab's role (owner, edit or view) with the board and
   whenever it changes; the owner also gets the access settings and members.
   A viewer looks, moves around, talks and comments; everything that would
   change the canvas is hidden here and refused by the server anyway. */

S.role = 'edit'; S.access = null; S.can = null; S.roles = [];
const can = p => !S.can || S.can.includes(p); // the server says what this tab's role may do, see roles.go
const canEditHere = () => can('cards');
const ROLE_TXT = { owner: 'sahip', edit: 'düzenleyebilir', view: 'görüntüleyebilir' };
const roleTxt = (r, name = '') => ROLE_TXT[r] ? tr(ROLE_TXT[r]) : name || S.access?.roles?.find(x => x.id === r)?.name || tr(ROLE_TXT.view);
const PERM_ALL = ['cards', 'delete', 'tick', 'files', 'comment', 'chat', 'channels', 'voice', 'player', 'pages', 'vote', 'present', 'share', 'history', 'hide'];

function applyRole() {
  const view = !canEditHere();
  document.body.classList.toggle('viewOnly', view);
  for (const p of PERM_ALL) document.body.classList.toggle('no-' + p, !can(p));
  let b = $('#viewBadge');
  if (view && !b) {
    $('#shareBtn').insertAdjacentHTML('beforebegin', `<span class="viewBadge" id="viewBadge" title="Bu canvası yalnızca görüntüleyebilirsin; yorum bırakabilirsin"><svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>Görüntüleme</span>`);
  } else if (!view && b) b.remove();
  b = $('#viewBadge'); // someone with a role of the owner's own reads its name
  if (b) { const own = !ROLE_TXT[S.role] && S.roleName; b.lastChild.textContent = own ? S.roleName : tr('Görüntüleme'); b.toggleAttribute('data-user', !!own); if (own) b.title = `${tr('Rolün:')} ${own}`; }
  if (view && !['select', 'hand', 'comment'].includes(S.tool) || S.tool === 'comment' && !can('comment')) setTool('select');
  if (typeof paintNames === 'function') paintNames();
}

const _onMessageAcc = onMessage;
onMessage = function (m) {
  if (m.noAccess) { noAccessScreen(m.known, m.home); return; }
  if (m.role) {
    const was = S.role, had = JSON.stringify(S.can), sure = S.board && had !== 'null' && !m.id; S.role = m.role; S.can = m.can || null; S.roleName = m.roleName || ''; S.roles = m.roles || [];
    if (was !== m.role || had !== JSON.stringify(S.can)) { applyRole(); if (sure) toast(m.role === 'view' ? 'Artık bu canvası yalnızca görüntüleyebilirsin' : ROLE_TXT[m.role] ? 'Artık bu canvası düzenleyebilirsin' : `${tr('Rolün:')} ${S.roleName}`); }
  }
  if ('access' in m || m.role) { S.access = m.access || null; if (!$('#peoplePop').hidden) renderPeople(); }
  if (m.denied) { deniedToast(m.denied); return; }
  if (m.board && m.role) { S.trial = m.trial || null; trialBar(); startTpl(); }
  if (m.gone && m.why === 'expired') { trialGone(); return; }
  if (m.gone) {
    if (m.why === 'removed') toast('Canvas sahibi seni bu canvastan çıkardı');
    if (m.why === 'left') toast('Canvas listenden çıkarıldı');
    if (!m.to) { noAccessScreen(false); return; } // deleted
    if (m.why) { switchCanvas(m.to); return; }
  }
  _onMessageAcc(m);
};
let deniedAt = 0;
function deniedToast(type) {
  if (Date.now() - deniedAt < 2500) return;
  deniedAt = Date.now();
  toast(type === 'canvasCreate' ? 'Canvas oluşturmak için giriş yap' : S.role === 'view' ? 'Bu canvası yalnızca görüntüleyebilirsin' : 'Rolün buna izin vermiyor');
}

// No way in: a guest without a link that lets guests in.
function noAccessScreen(known, home) {
  leaveVoice(false); // never keep the microphone of someone who is out
  S.locked = 'noaccess'; S.board = null; clearCards();
  S.ws?.close();
  if (S.user && home) { // signed in, but this canvas is not open to them
    modal(`<h2>${known ? 'Bu canvasa erişimin yok' : 'Canvas bulunamadı'}</h2>
      <p>${known ? 'Canvasın sahibi onu yalnızca davet ettiği kişilere açtı. Girmek için sahibinden seni davet etmesini iste.' : 'Bağlantı yanlış olabilir ya da canvas silinmiş.'}</p>
      <div class="mFoot"><span class="grow"></span><a class="mBtn primary" href="/app#c=${esc(home)}" data-home>Canvaslarıma dön</a></div>`, null, { required: true });
    document.querySelector('[data-home]')?.addEventListener('click', e => { e.preventDefault(); location.hash = 'c=' + home; location.reload(); });
    return;
  }
  const next = encodeURIComponent('/' + location.hash);
  modal(`<h2>${known ? 'Bu canvas için giriş yapman gerekiyor' : 'Canvas bulunamadı'}</h2>
    <p>${known ? 'Canvasın sahibi misafirlere kapattı. Hesabınla giriş yap ya da hesap aç; sahibi seni ekleyince canvas listende görünür.' : 'Bağlantı yanlış olabilir ya da canvas silinmiş.'}</p>
    <div class="mFoot mGate"><span><a class="mBtn plain" href="/welcome">PurJam'i tanı</a><a class="mBtn plain" href="/try">Hesapsız dene</a></span><span><a class="mBtn" href="/login?next=${next}">Giriş yap</a><a class="mBtn primary" href="/signup?next=${next}">Hesap aç</a></span></div>`, null, { required: true });
}

/* --- a template picked on the landing page goes on the canvas it opened --- */
function startTpl() {
  const name = sessionStorage.startTpl, t = name && PLUS_TEMPLATES.find(x => x.name === name);
  if (!name || !can('cards')) return;
  sessionStorage.removeItem('startTpl');
  const put = () => $('#modal').hidden ? useTemplate(t) : setTimeout(put, 300); // after the name is given, so the notes carry it
  if (t) setTimeout(put, 600); // once the canvas is drawn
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
    <div class="mFoot mGate"><span><a class="mBtn plain" href="/welcome">PurJam'i tanı</a></span><span><a class="mBtn" href="/try">Yeniden dene</a><a class="mBtn primary" href="/signup">Üye ol</a></span></div>`, null, { required: true });
}

// Signing in from inside the app reconnects, so the role and the list are the account's.
const _signedInAcc = signedIn;
signedIn = function (j) { _signedInAcc(j); connect(); };

/* --- a viewer cannot change anything: stop the gestures before they start --- */
const viewerKeys = new Set(['Escape', ' ', '+', '-', '=', '0', '?', 'Shift', 'Meta', 'Control', 'Alt']);
document.addEventListener('keydown', e => {
  if (canEditHere() || e.target.closest('input, textarea, [contenteditable]')) return;
  const k = e.key.toLowerCase();
  if (viewerKeys.has(e.key) || ((e.metaKey || e.ctrlKey) && ['c', 'k', 'f', '=', '-', '0'].includes(k)) || k === 'c' || k === 'v' || k === 'h' || k === '/' || (e.shiftKey && (k === 'd' || k === 'e')) || ((e.metaKey || e.ctrlKey) && k === '\\')) return;
  e.stopImmediatePropagation(); e.preventDefault();
}, true);
document.addEventListener('pointerdown', e => {
  if (canEditHere() || e.button !== 0) return;
  const t = e.target;
  if (t.closest('input[type=checkbox]')) { e.stopPropagation(); return; }
  if (t.closest('.card') && !t.closest('.pinCard, .fileGet, .chatBox, .specBtns, a') && S.tool !== 'hand') { e.stopPropagation(); e.preventDefault(); if (!touchDown(e)) startViewerPan(e); }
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
  const move = ev => { if (ev.pointerId !== e.pointerId) return; if (touches.size > 1) { up(ev); return; } S.view.x = v0.x + ev.clientX - x0; S.view.y = v0.y + ev.clientY - y0; applyView(); };
  const up = ev => { if (ev.pointerId === e.pointerId) for (const [t, f] of on) removeEventListener(t, f, true); };
  const on = [['pointermove', move], ['pointerup', up], ['pointercancel', up]]; // captured: a pinch stops these on the canvas
  for (const [t, f] of on) addEventListener(t, f, true);
}

const _renameCanvasAcc = renameCanvas;
renameCanvas = function () { if (can('pages') && S.user) _renameCanvasAcc(); }; // a guest may not rename
const _newCanvasAcc = newCanvas;
newCanvas = function (anchor) { if (!S.user) { deniedToast('canvasCreate'); accountModal(); return; } _newCanvasAcc(anchor); };

/* --- the sidebar marks canvases shared with you --- */
const _renderSideAcc = renderSide;
renderSide = function () {
  _renderSideAcc();
  if (S.side !== 'canvases') return;
  $$('#sideBody [data-go]').forEach(row => {
    const c = S.canvases.find(x => x.id === row.dataset.go);
    if (c && !c.mine && S.user) { row.title = `${c.owner || 'Biri'} paylaştı · ${roleTxt(c.role, c.roleName)}`; row.querySelector('.name')?.insertAdjacentHTML('afterend', '<span class="sharedTag">paylaşılan</span>'); }
  });
};

/* --- Share, like FigJam: who has access and what they may do --- */
const SH_I = {
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.8 3.9 5.8 3.9 9s-1.3 6.2-3.9 9c-2.6-2.8-3.9-5.8-3.9-9S9.4 5.8 12 3z"/></svg>',
  guest: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/><path d="M17.5 4.5l2 2M19.5 4.5l-2 2"/></svg>',
  link: '<svg viewBox="0 0 24 24"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  role: '<svg viewBox="0 0 24 24"><path d="M12 3.5l7 2.500v5.500c0 4.500-3 7.500-7 9-4-1.500-7-4.500-7-9V6z"/><path d="M9 12l2.200 2.200L15.200 10"/></svg>'.replace(/(\.\d)00/g, '$1'),
  call: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.5"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/></svg>',
  chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M10 7l5 5-5 5"/></svg>',
};
const roleSelect = (attr, val, opts) => `<select class="shRole" ${attr}>${opts.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
const avatarHTML = (name, avatar, i) => avatar ? `<span class="peer"><img src="${esc(avatar)}" alt="" referrerpolicy="no-referrer"></span>` : `<span class="peer" style="background:${PEER_COLORS[i % 8]}">${esc(initials(name))}</span>`;
renderPeople = function () {
  const pop = $('#peoplePop'), c = current(), owner = S.role === 'owner', a = S.access;
  pop.classList.add('sharePop', 'sx');
  const BASE = [['view', 'görüntüleyebilir'], ['edit', 'düzenleyebilir']], ROLES = [...BASE, ...(a?.roles || []).map(r => [r.id, r.name])];
  const sel = (attr, val, opts) => `<span class="sxSel"><select ${attr}>${opts.map(([v, t]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}${v.startsWith('r-') ? ' data-user' : ''}>${esc(t)}</option>`).join('')}</select>${SH_I.chev}</span>`;
  const row = (ico, name, right, tip = '') => `<div class="sxRow"${tip ? ` title="${esc(tip)}"` : ''}><span class="sxIco">${ico}</span><span class="sxName">${name}</span>${right}</div>`;
  const av = (name, avatar, color) => avatar ? `<span class="sxAv"><img src="${esc(avatar)}" alt="" referrerpolicy="no-referrer"></span>` : `<span class="sxAv" style="background:${color}">${esc(initials(name || '?'))}</span>`;
  const meName = S.user?.name || S.name || 'Sen';
  const me = (role) => row(av(meName, S.user?.avatar, PEER_COLORS[S.color % 8]), `<span class="who">${esc(meName)}</span> <i>(sen)</i>`, `<span class="sxRoleTxt">${role}</span>`);
  let rows = '';
  if (owner && a) {
    rows += row(SH_I.globe, 'Bağlantıya sahip hesaplar', sel('data-acc="link"', a.linkRole, [['off', 'giremez'], ...ROLES]), 'Giriş yapıp bağlantıyı açan herkes');
    rows += row(SH_I.guest, 'Misafirler', sel('data-acc="guests"', a.guests || 'view', [['off', 'giremez'], ...BASE]), 'Hesabı olmadan bağlantıyı açanlar');
    rows += me('sahip');
    a.members.forEach((m, i) => {
      rows += row(av(m.name, m.avatar, PEER_COLORS[(i + 1) % 8]), `<span class="who">${esc(m.name)}</span>${m.email ? ` <i class="who">${esc(m.email)}</i>` : ''}`, sel(`data-mem="${esc(m.id)}"`, m.role, [...ROLES, ['remove', 'Erişimi kaldır']]));
    });
  } else {
    const op = Object.values(S.board?.people || {}).find(p => p.verified && p.name === c?.owner);
    if (c?.owner) rows += row(av(c.owner, '', PEER_COLORS[(op?.color ?? 3) % 8]), `<span class="who">${esc(c.owner)}</span>`, '<span class="sxRoleTxt">sahip</span>');
    rows += me(esc(roleTxt(S.role, S.roleName)));
    rows += `<p class="sxNote">Erişimi canvas sahibi yönetir</p>`;
  }
  // people here now, once each (two tabs of one person are one row)
  const here = persons().filter(([id]) => id !== S.me);
  const hereRows = here.map(([id, p]) => `<div class="sxRow sxPeer" data-pid="${id}"><span class="sxIco"><span class="sxAv${typeof V_SPEAK !== 'undefined' && V_SPEAK.has(id) ? ' speaking' : ''}" style="background:${PEER_COLORS[p.color % 8]}">${esc(initials(p.name))}</span></span><span class="sxName"><span class="who">${esc(p.name)}</span>${p.verified ? '' : ' <i>(misafir)</i>'}</span>${p.ai ? '' : `<button class="sxWatch" data-watch="${id}">${watching(id, p) ? 'İzlemeyi bırak' : 'İzle'}</button>`}</div>`).join('');
  const opt = (pp, ico, title, sub = '') => `<button class="sxOpt" data-pp="${pp}"><span class="sxIco">${ico}</span><span class="sxName">${title}${sub ? `<small>${sub}</small>` : ''}</span>${SH_I.chev}</button>`;
  pop.innerHTML = `<div class="sxCard">
    <div class="sxHead"><b>Bu canvası paylaş</b><button class="sxLink" data-pp="link">${SH_I.link}Bağlantıyı kopyala</button><button class="sxX" data-pp="close" aria-label="Kapat">${I.x}</button></div>
    ${!can('share') ? '' : S.user ? `<form class="sxInv" id="shInvForm"><span class="sxField"><input id="shInvMail" type="email" placeholder="Davet için e-posta yaz" autocomplete="off">${owner ? sel('id="shInvRole"', 'view', ROLES) : ''}</span><button class="sxBtn" type="submit">Davet et</button></form>`
      : `<div class="sxInv"><span class="sxField sxOff">Davet etmek için giriş yap</span><button class="sxBtn on" type="button" data-pp="account">Giriş yap</button></div>`}
    <div id="shInv"></div>
    <div class="sxLabel">Erişimi olanlar</div>
    ${rows}
    ${hereRows ? `<div class="sxLabel">Şu an burada</div>${hereRows}` : ''}
  </div>
  <div class="sxCard sxMore">
    ${can('present') && here.length ? opt('gather', SH_I.call, 'Herkesi yanıma getir') : ''}
    ${owner ? opt('roles', SH_I.role, 'Rolleri yönet', 'Kendi rollerini oluştur, neye izin olduğunu seç.') : ''}
    ${owner ? opt('lock', I.lock, c?.locked ? 'Canvas şifresini değiştir' : 'Canvasa şifre koy') : ''}
    ${can('share') ? opt('pubhelp', SH_I.globe, 'Bir bölümü web sayfası olarak yayınla', 'Bölümü seç, üstteki çubuktan “Yayınla”ya bas.') : ''}
    ${opt('account', I.user, S.user ? `Hesap: ${esc(S.user.name)}` : 'Giriş yap ya da hesap aç')}
  </div>`;
};
$('#peoplePop').addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.acc === 'link') { send({ type: 'canvasAccess', name: t.value }); toast({ off: 'Yalnızca davet ettiklerin girebilir', view: 'Bağlantıyla gelen hesaplar görüntüleyebilir', edit: 'Bağlantıyla gelen hesaplar düzenleyebilir' }[t.value] || `${tr('Bağlantıyla gelen hesapların rolü:')} ${roleTxt(t.value)}`); }
  if (t.dataset.acc === 'guests') { send({ type: 'canvasAccess', item: t.value }); toast({ off: 'Misafirler artık giremez', view: 'Misafirler görüntüleyebilir', edit: 'Misafirler düzenleyebilir' }[t.value]); }
  if (t.dataset.mem) {
    const m = S.access?.members.find(x => x.id === t.dataset.mem);
    if (t.value === 'remove') { confirmBox(`${m?.name || 'Bu kişi'} canvastan çıkarılsın mı?`, 'Canvas onun listesinden çıkar; bağlantıyı yeniden açarsa bağlantı ayarındaki rolle girer.', 'Erişimi kaldır', () => send({ type: 'memberRole', id: t.dataset.mem, item: 'remove' })); renderPeople(); return; }
    send({ type: 'memberRole', id: t.dataset.mem, item: t.value }); toast(`${m?.name || tr('Kişi')} · ${roleTxt(t.value)}`);
  }
});
$('#peoplePop').addEventListener('submit', async e => {
  if (e.target.id !== 'shInvForm') return;
  e.preventDefault();
  const email = $('#shInvMail').value.trim(), role = $('#shInvRole')?.value || 'view';
  try {
    const j = await api('/api/invite', { canvas: S.canvas, token: token(S.canvas), role, email });
    const link = `${location.origin}/#invite=${j.code}`;
    $('#shInv').innerHTML = `<div class="invBox"><input readonly value="${esc(link)}"><button type="button" data-copyinv>Kopyala</button></div><small class="shNote">${j.mailed ? `${esc(j.mailed)} adresine gönderildi · ` : j.mailError ? `${esc(j.mailError)} · ` : ''}${tr('7 gün geçerli')} · ${esc(roleTxt(j.role, j.roleName))}</small>`;
    if (!j.mailed) navigator.clipboard?.writeText(link).then(() => toast('Davet bağlantısı kopyalandı'));
    else toast('Davet gönderildi ✉️');
    $('#shInvMail').value = '';
  } catch (err) { toast(err.message); }
});
