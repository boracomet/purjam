/* The owner's own roles, and hiding things from some roles on the same canvas.
   The server decides and leaves hidden things out of what it sends; this file
   only draws the two windows and stops what would be refused anyway. */
'use strict';

const PERMS = [
  ['İçerik', [['cards', 'Kart ekleme ve düzenleme'], ['delete', 'Kart silme'], ['tick', 'Görevleri işaretleme'], ['files', 'Resim, video ve dosya yükleme'], ['pages', 'Sayfaları ve canvas adını yönetme'], ['history', 'Önceki sürüme dönme']]],
  ['Birlikte çalışma', [['comment', 'Yorum ve damga'], ['chat', 'Sohbete yazma'], ['channels', 'Sohbet kanallarını yönetme'], ['voice', 'Sesli sohbet'], ['player', 'Plak çaları kullanma'], ['vote', 'Oylama başlatma'], ['present', 'Sunum yapma ve herkesi yanına çağırma']]],
  ['Yönetim', [['share', 'Davet etme ve yayınlama'], ['hide', 'Bir şeyi bazı rollerden gizleme']]],
];
const ROLE_START = [
  ['Öğrenci', 'Yorum yapar, sohbet eder, görev işaretler', ['tick', 'comment', 'chat', 'voice']],
  ['Müşteri', 'Bakar ve yorum bırakır', ['comment']],
  ['Ekip üyesi', 'Her şeyi düzenler ama silemez, davet edemez', ['cards', 'tick', 'files', 'comment', 'chat', 'voice', 'player', 'vote', 'present']],
];

/* ---------- what is refused never leaves this browser ---------- */
const FREE_CMD = new Set(['ping', 'join', 'leave', 'pointer', 'page', 'rtc', 'voiceLeave', 'focusShare', 'focusStop', 'vote', 'unvote', 'chatMore', 'canvasCreate', 'canvasLeave', 'disconnect', 'aiStop', 'aiUndo', 'dOpen', 'dClose', 'dSync']);
const CMD_PERM = { delete: 'delete', tick: 'tick', finish: 'tick', calDone: 'tick', image: 'files', file: 'files', video: 'files', pdf: 'files', imageEdit: 'files', comment: 'comment', pin: 'comment', stamp: 'comment',
  chatSend: 'chat', chatDel: 'chat', chatTyping: 'chat', chatAdd: 'channels', chatRename: 'channels', chatDrop: 'channels', voiceJoin: 'voice', voiceMute: 'voice', callMove: 'voice',
  playerAdd: 'player', playerCard: 'player', playerDel: 'player', playerPlay: 'player', playerStop: 'player', playerStyle: 'player', pageAdd: 'pages', pageRename: 'pages', pageDup: 'pages', pageDel: 'pages', pageMove: 'pages', canvasRename: 'pages',
  resolve: 'comment', emote: 'comment', voteStart: 'vote', voteEnd: 'vote', voteClear: 'vote', look: 'present', hideFrom: 'hide' };
const permOf = m => FREE_CMD.has(m.type) ? '' : m.type === 'batch' && m.col === 'delete' ? 'delete' : CMD_PERM[m.type] || 'cards';
const QUIET = new Set(['chatTyping', 'callMove', 'look', 'playerPlay', 'release']);
const _sendR = send;
send = function (m) {
  const need = S.role !== 'owner' && permOf(m);
  if (need && !can(need)) { if (!QUIET.has(m.type)) deniedToast(m.type); return; }
  return _sendR(m);
};

/* ---------- the window with the owner's roles ---------- */
const RO = { open: false, id: '' };
const holders = id => (S.access?.members || []).filter(m => m.role === id).length;
function rolesModal(id = RO.id) {
  const roles = S.access?.roles || [], r = roles.find(x => x.id === id) || roles[0]; RO.open = true; RO.id = r?.id || '';
  const start = (full) => `<div class="roStart">${ROLE_START.map(([n, d], i) => `<button data-ro="start" data-i="${i}"><b>${n}</b><small>${d}</small></button>`).join('')}${full ? '' : `<button data-ro="start" data-i="-1"><b>Boş rol</b><small>İzinleri kendin seç</small></button>`}</div>`;
  modal(`<div class="roBox"><h2>Roller</h2><p class="mSub">Kişiye ne yapabileceğini seçerek rol ver. Değişiklikler hemen kaydolur.</p>
    ${roles.length ? `<div class="roCols"><nav>${roles.map(x => `<button data-ro="pick" data-id="${esc(x.id)}" class="${x.id === RO.id ? 'on' : ''}"><span data-user>${esc(x.name)}</span><small>${holders(x.id) || ''}</small></button>`).join('')}<button class="roNew" data-ro="new">+ <span>Yeni rol</span></button></nav>
    <form id="roForm" data-id="${esc(r.id)}"><label class="roName"><span>Rolün adı</span><input id="roName" maxlength="48" value="${esc(r.name)}" autocomplete="off"></label>
      ${PERMS.map(([g, list]) => `<fieldset><legend>${g}</legend>${list.map(([k, t]) => `<label><input type="checkbox" data-perm="${k}"${(r.can || []).includes(k) ? ' checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`).join('')}
      <div class="roFoot"><small>${holders(r.id) ? `<b>${holders(r.id)}</b> <span>kişi bu rolde</span>` : '<span>Bu rol henüz kimsede değil. Paylaş penceresinde kişinin yanındaki listeden seç.</span>'}</small><button type="button" class="danger" data-ro="del">Rolü sil</button></div></form></div>`
    : `<p class="roHint">Hazır bir rolle başla, sonra istediğin gibi değiştir:</p>${start()}`}
    <div class="mFoot"><span class="grow"></span><button class="primary" data-close>Tamam</button></div></div>`);
  RO.start = start;
}
const saveRole = () => {
  const f = $('#roForm'); if (!f) return;
  const at = $('.roCols nav .on [data-user]'); if (at && $('#roName').value.trim()) at.textContent = $('#roName').value.trim();
  send({ type: 'roleSave', id: f.dataset.id, name: $('#roName').value.trim(), lines: $$('[data-perm]:checked', f).map(x => x.dataset.perm) });
};
const _closeModalR = closeModal;
closeModal = function () { RO.open = false; return _closeModalR(); };
$('#modalBox').addEventListener('submit', e => { if (e.target.id === 'roForm') { e.preventDefault(); saveRole(); } });
$('#modalBox').addEventListener('change', e => { if (e.target.closest('#roForm')) saveRole(); });
$('#modalBox').addEventListener('click', e => {
  const b = e.target.closest('[data-ro]'), a = b?.dataset.ro; if (!a) return;
  if (a === 'pick') rolesModal(b.dataset.id);
  if (a === 'new') { const nav = b.closest('.roCols'); nav.outerHTML = `<p class="roHint">Hazır bir rolle başla, sonra istediğin gibi değiştir:</p>${RO.start()}`; }
  if (a === 'start') { const s = ROLE_START[+b.dataset.i]; send({ type: 'roleSave', name: s ? tr(s[0]) : tr('Yeni rol'), lines: s ? s[2] : ['comment'] }); }
  if (a === 'del') {
    const id = RO.id, n = S.access?.roles?.find(x => x.id === id)?.name || '';
    if (holders(id) || S.access?.linkRole === id) { toast('Bu rol kullanılıyor: önce o kişilere başka rol ver'); return; }
    confirmBox(`“${n}” ${tr('rolü silinsin mi?')}`, 'Bu rolden gizlediğin şeylerin ayarı da kalkar.', 'Rolü sil', () => { send({ type: 'roleDel', id }); setTimeout(() => rolesModal(''), 200); });
  }
});
const _onMessageR = onMessage;
onMessage = function (m) {
  if (m.roleMade) { RO.made = m.roleMade; return; }
  if (m.roleUsed) { toast('Bu rol kullanılıyor: önce o kişilere başka rol ver'); return; }
  _onMessageR(m);
  if (m.access && RO.open && $('.roBox')) {
    if (RO.made && m.access.roles?.some(r => r.id === RO.made)) { const id = RO.made; RO.made = ''; rolesModal(id); $('#roName')?.select(); $('#roName')?.focus(); }
    else if (document.activeElement?.id !== 'roName') { const at = document.activeElement?.dataset?.perm, top = $('#roForm')?.scrollTop; rolesModal(); if (top) $('#roForm').scrollTop = top; if (at) $(`[data-perm="${at}"]`)?.focus(); }
  }
};
$('#peoplePop').addEventListener('click', e => {
  const a = e.target.closest('[data-pp]')?.dataset.pp;
  if (a === 'roles') { $('#peoplePop').hidden = true; rolesModal(''); }
  if (a === 'gather') { $('#peoplePop').hidden = true; gather(); }
});

/* ---------- who sees this ---------- */
// what: {ids} for cards, {page} or {channel}
function hideDialog(what) {
  const one = what.page !== undefined ? pagesOf().find(p => p.id === what.page) : what.channel ? chAny(what.channel) : what.ids.length === 1 ? card(what.ids[0]) : null;
  const now = new Set(one ? one.noSee || [] : what.ids.flatMap(id => card(id)?.noSee || []));
  const list = [['view', tr('Görüntüleyenler')], ['edit', tr('Düzenleyenler')], ...S.roles.map(r => [r.id, r.name, true])].filter(x => x[0] !== S.role);
  const sub = what.page !== undefined ? 'Gizlenen sayfa, o rollerin sayfa listesinde de görünmez.' : what.channel ? 'Gizlenen kanalı ve mesajlarını o roller göremez.' : 'Bir bölümü gizlersen içindekiler de gizlenir. Gizlenen kart o kişilere hiç gönderilmez.';
  modal(`<div class="hdBox"><h2>Kimler görsün?</h2><p class="mSub">${sub}</p>
    <label class="hdRow"><input type="checkbox" checked disabled><span>Canvas sahibi</span><small>her zaman görür</small></label>
    ${list.map(([k, n, own]) => `<label class="hdRow"><input type="checkbox" data-hd="${esc(k)}"${now.has(k) ? '' : ' checked'}><span${own ? ' data-user' : ''}>${esc(n)}</span></label>`).join('')}
    ${S.role === 'owner' ? '<button class="hdMore" data-hdroles>Rolleri yönet</button>' : ''}
    <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok">Kaydet</button></div></div>`, act => {
    if (act !== 'ok') return;
    const lines = $$('[data-hd]', $('#modalBox')).filter(x => !x.checked).map(x => x.dataset.hd);
    if (what.page !== undefined) send({ type: 'hideFrom', item: 'page', id: what.page, lines }); else if (what.channel) send({ type: 'hideFrom', item: 'channel', id: what.channel, lines }); else send({ type: 'hideFrom', ids: what.ids, lines });
    toast(lines.length ? 'Seçtiğin rollerden gizlendi' : 'Artık herkes görüyor');
  });
  $('[data-hdroles]')?.addEventListener('click', () => rolesModal(''));
}
const roleNames = list => list.map(r => r === 'view' ? tr('Görüntüleyenler') : r === 'edit' ? tr('Düzenleyenler') : S.roles.find(x => x.id === r)?.name).filter(Boolean).join(', ');
function noSeeBadge(c) { return c.noSee?.length ? `<span class="noSeeB" data-user title="${esc(tr('Gizli:') + ' ' + roleNames(c.noSee))}">${NOSEE_I}</span>` : ''; }

const _renderCtxR = renderCtx;
renderCtx = function () {
  _renderCtxR();
  const bar = $('#ctx'), c = S.sel && card(S.sel); if (bar.hidden || !c || !can('hide') || bar.querySelector('.hdX')) return;
  const by = $('[data-c="hide"]', bar), html = `<button class="hdX${c.noSee?.length ? ' on' : ''}" title="Kimler görsün?" aria-label="Kimler görsün?">${NOSEE_I}</button>`;
  by ? by.insertAdjacentHTML('afterend', html) : bar.insertAdjacentHTML('beforeend', html);
};
$('#ctx').addEventListener('click', e => { if (e.target.closest('.hdX')) { e.stopImmediatePropagation(); hideDialog({ ids: [S.sel] }); } }, true);
const _renderMultiR = renderMulti;
renderMulti = function (...a) {
  _renderMultiR(...a);
  const bar = $('#multiBar'); if (!bar || bar.hidden || !can('hide') || bar.querySelector('.hdX')) return;
  bar.insertAdjacentHTML('beforeend', `<button class="hdX" title="Kimler görsün?" aria-label="Kimler görsün?">${NOSEE_I}</button>`);
};
$('#multiBar').addEventListener('click', e => { if (e.target.closest('.hdX')) { e.stopImmediatePropagation(); hideDialog({ ids: [...S.multi] }); } }, true);
applyRole();
