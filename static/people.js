/* Who is on this canvas, beside a full-screen chat: grouped by role or by who
   is here, as each person likes. A click on someone, there or in the chat,
   opens their card: role, what it may do, and what you can do about it. */
'use strict';

const PL = { who: null, at: null, out: new Set() };
const plBy = () => localStorage.chPplBy === 'here' ? 'here' : 'role', plAway = () => localStorage.chPplAway !== '0';
const ROLE_TONE = ['#14ae5c', '#e0533d', '#00a3a3', '#e2508e', '#d48806', '#6b7a1f'];
const PPL_I = {
  sort: li('<path d="M4.5 7.500h15M7.500 12h9M10 16.500h4"/>'), at: li('<circle cx="12" cy="12" r="3.500"/><path d="M15.500 8.500v4.700a2.300 2.300 0 0 0 4.500-.7V12a8 8 0 1 0-3.200 6.400"/>'),
  go: li('<path d="M5.500 4.500l13 6-5.700 1.900-2 5.700z"/>'), out: li('<path d="M14 5.500H6.500v13H14M11 12h9M17 9l3 3-3 3"/>'),
};
const PL_OK = '<svg viewBox="0 0 24 24"><path d="M6 12.500l4 4 8-9"/></svg>', PL_NO = '<svg viewBox="0 0 24 24"><path d="M8 12h8"/></svg>';

// what someone is here, with the name of the group they stand in
function roleOf(p) {
  if (p.ai) return { id: 'ai', name: tr('Yapay zekâ'), many: tr('Yapay zekâ'), tone: 'var(--txt)', rank: 90 };
  if (p.guest) return { id: 'guest', name: tr('Misafir'), many: tr('Misafirler'), tone: '#8a8f98', rank: 80 };
  if (p.role === 'owner') return { id: 'owner', name: tr('Sahip'), many: tr('Sahip'), tone: '#e0a100', rank: 0 };
  if (p.role === 'edit') return { id: 'edit', name: tr('Düzenleyen'), many: tr('Düzenleyenler'), tone: '#0d99ff', rank: 60 };
  if (p.role === 'view') return { id: 'view', name: tr('Görüntüleyen'), many: tr('Görüntüleyenler'), tone: '#8a8f98', rank: 70 };
  const own = CH.roles.filter(r => r.name), i = own.findIndex(r => r.id === p.role), name = own[i]?.name || (p.me && S.roleName) || '';
  return name ? { id: p.role, name, many: name, tone: ROLE_TONE[Math.max(i, 0) % ROLE_TONE.length], rank: 1 + Math.max(i, 0), own: true } : { id: 'member', name: tr('Canvas üyesi'), many: tr('Üyeler'), tone: '#8a8f98', rank: 65 };
}
const permsHeld = p => p.role === 'owner' ? PERM_ALL : p.me && S.can ? S.can : CH.roles.find(r => r.id === p.role)?.can || null;
// everyone with access, and guests who are here now, once each
function everyone() {
  const kept = new Map(CH.people.map(p => [p.name, p]));
  const on = persons().map(([pid, p]) => ({ ...(p.verified && !p.ai ? kept.get(p.name) : null), ...p, role: p.role || kept.get(p.name)?.role, pid, on: true, me: pid === S.me, guest: !p.verified && !p.ai })), names = new Set(on.filter(p => !p.guest).map(p => p.name));
  return [...on, ...CH.people.filter(p => !names.has(p.name)).map(p => ({ ...p, on: false }))];
}
const toneOf = p => p.on ? PEER_COLORS[(p.color || 0) % 8] : nameColor(p.name);

/* ---------- the list ---------- */
const pplBox = document.createElement('aside'); pplBox.className = 'chPpl'; pplBox.setAttribute('aria-label', 'Kişiler'); chatPanel.append(pplBox);
document.body.classList.toggle('chNoPpl', localStorage.chPpl ? localStorage.chPpl === '0' : innerWidth < 900);
function paintPeople() {
  // an account that shows up can be named from now on, also after it leaves;
  // one that was just taken off the canvas is still here for a moment and is not
  const now = Object.values(S.board?.people || {}).filter(p => p.verified && !p.ai);
  for (const n of PL.out) if (!now.some(p => p.name === n)) PL.out.delete(n);
  for (const p of now) { if (PL.out.has(p.name)) continue; const had = CH.people.find(x => x.name === p.name); had ? had.role = p.role || had.role : CH.people.push({ name: p.name, avatar: p.avatar, role: p.role }); }
  $$('[data-ch="people"]').forEach(b => b.setAttribute('aria-pressed', !document.body.classList.contains('chNoPpl')));
  if (PL.who) paintWho();
  if (!document.body.classList.contains('chatFull') || document.body.classList.contains('chNoPpl') || !S.board) return;
  const byRole = plBy() === 'role', all = everyone().filter(p => p.on || (plAway() && !p.skip?.includes(CH.view)));
  all.sort((a, b) => b.on - a.on || (b.me || 0) - (a.me || 0) || a.name.localeCompare(b.name, LOCALE));
  const groups = new Map();
  for (const p of all) { const r = roleOf(p), g = byRole ? r : p.on ? { id: 'on', many: tr('Çevrimiçi'), rank: 0 } : { id: 'off', many: tr('Çevrimdışı'), rank: 1 }; p.r = r; groups.has(g.id) ? groups.get(g.id).list.push(p) : groups.set(g.id, { ...g, list: [p] }); }
  const row = p => { const sub = p.voice ? `🎙 ${p.room ? esc(roomName(p.room)) : esc(tr('Sesli sohbette'))}` : p.focus ? `🎧 ${esc(p.focus)}` : byRole ? '' : esc(p.r.name);
    return `<button class="${p.on ? 'on' : ''}" data-who="${esc(p.name)}"${p.pid ? ` data-whoid="${p.pid}"` : ''}><span class="peer" style="background:${toneOf(p)}">${peerFace(p)}</span><span class="nm"><b data-user>${esc(p.name)}</b>${p.me ? ` <em>${esc(tr('(sen)'))}</em>` : ''}${sub ? `<small data-user>${sub}</small>` : ''}</span></button>`; };
  const html = `<header><b>Kişiler</b><button class="icon" data-pl="menu" title="Listeyi düzenle" aria-label="Listeyi düzenle" aria-haspopup="menu">${PPL_I.sort}</button></header><div>${[...groups.values()].sort((a, b) => a.rank - b.rank).map(g => `<h4>${byRole ? `<i style="background:${g.tone}"></i>` : ''}<span data-user>${esc(g.many)}</span><small>${g.list.length}</small></h4>${g.list.map(row).join('')}`).join('')}</div>`;
  if (pplBox._html !== html) { const top = pplBox.lastElementChild?.scrollTop; pplBox._html = html; pplBox.innerHTML = html; if (top) pplBox.lastElementChild.scrollTop = top; }
}
function plMenu(at) {
  $('#chMenu')?.remove();
  const m = document.createElement('div'); m.id = 'chMenu'; m.className = 'darkMenu plMenu'; m.setAttribute('role', 'menu');
  const item = (k, on, t, kind = 'radio') => `<button role="menuitem${kind}" aria-checked="${on}" data-plm="${k}"><i>${on ? PL_OK : ''}</i><span>${t}</span></button>`;
  m.innerHTML = `${item('role', plBy() === 'role', 'Role göre')}${item('here', plBy() === 'here', 'Çevrimiçi olana göre')}<hr>${item('away', plAway(), 'Çevrimdışı olanları göster', 'checkbox')}`;
  document.body.append(m); const r = at.getBoundingClientRect(); m.style.left = Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = r.bottom + 4 + 'px'; $('button', m).focus({ preventScroll: true });
  m.onclick = e => { const k = e.target.closest('[data-plm]')?.dataset.plm; if (!k) return; if (k === 'away') localStorage.chPplAway = plAway() ? '0' : '1'; else localStorage.chPplBy = k; m.remove(); paintPeople(); $('[data-pl="menu"]')?.focus({ preventScroll: true }); };
}

/* ---------- someone's card ---------- */
const pCard = document.createElement('section'); pCard.id = 'pCard'; pCard.className = 'panel'; pCard.hidden = true; pCard.setAttribute('role', 'dialog'); document.body.append(pCard);
function openWho(name, pid, at) {
  if (!pCard.hidden && PL.who?.name === name && PL.at === at) { closeWho(); return; }
  const r = at.getBoundingClientRect(); PL.who = { name, pid }; PL.at = at; pCard._html = ''; pCard._more = false; pCard.hidden = false; paintWho();
  const w = pCard.offsetWidth, h = pCard.offsetHeight, left = at.closest('.chPpl') ? r.left - w - 14 : r.right + 12 + w > innerWidth ? r.left - w - 12 : r.right + 12;
  pCard.style.left = Math.max(8, Math.min(left, innerWidth - w - 8)) + 'px'; pCard.style.top = Math.max(8, Math.min(r.top - 8, innerHeight - h - 8)) + 'px';
  pCard.focus({ preventScroll: true });
}
function closeWho(back) { if (pCard.hidden) return; pCard.hidden = true; PL.who = null; if (back && PL.at?.isConnected) PL.at.focus?.({ preventScroll: true }); }
pCard.tabIndex = -1;
function paintWho() {
  if (pCard.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') return; // a list is open in it
  const all = everyone(), { name, pid } = PL.who, p = all.find(x => pid && x.pid === pid) || all.find(x => x.name === name && !x.guest) || all.find(x => x.name === name), who = p || { name, gone: true };
  const r = p && roleOf(p), held = p && permsHeld(p), boss = S.role === 'owner' && p && !p.me && !p.ai && !p.guest && p.role !== 'owner', id = boss && (p.id || S.access?.members.find(m => m.name === p.name)?.id);
  const now = !p ? 'Bu canvasta değil' : p.voice ? `${esc(tr('Sesli sohbette'))}${p.room ? ` · <span data-user>${esc(roomName(p.room))}</span>` : ''}` : p.focus ? `🎧 <span data-user>${esc(p.focus)}</span>` : p.on ? 'Çevrimiçi' : 'Çevrimdışı';
  const pick = id ? `<span class="pcPick"><i style="background:${r.tone}"></i><select data-pc="role" aria-label="Rol">${[['edit', tr('Düzenleyen')], ['view', tr('Görüntüleyen')], ...(S.access?.roles || []).map(x => [x.id, x.name])].map(([v, t]) => `<option value="${esc(v)}"${v === p.role ? ' selected' : ''} data-user>${esc(t)}</option>`).join('')}</select>${SH_I.chev}</span>` : r ? `<span class="pcRole"><i style="background:${r.tone}"></i><span data-user>${esc(r.name)}</span></span>` : '';
  const talk = p && !p.me && !p.ai && can('chat') && $('.chMain textarea', chatPanel) && CH.open, see = p?.on && !p.me && p.x != null;
  const may = PERMS.flatMap(([, l]) => l), line = (on, t) => `<li class="${on ? 'yes' : 'no'}">${on ? PL_OK : PL_NO}<span>${t}</span></li>`;
  const html = `<div class="pcTop" style="--c:${toneOf(who)}"></div><span class="peer pcFace${p?.on ? ' on' : ''}" style="background:${toneOf(who)}">${peerFace(who)}</span><button class="icon pcX" data-pc="close" title="Kapat" aria-label="Kapat">${I.x}</button>
    <div class="pcBody"><h3><span data-user>${esc(name)}</span>${p?.verified || (p && !p.guest && !p.ai) ? '<span class="vf" title="Hesapla giriş yaptı">✓</span>' : ''}${p?.me ? ` <em>${esc(tr('(sen)'))}</em>` : ''}</h3><p class="pcNow">${now}</p>
    ${pick ? `<h4><span>Rol</span>${S.role === 'owner' ? '<button data-pc="roles">Rolleri yönet</button>' : ''}</h4>${pick}` : ''}
    ${held ? `<h4><span>Yetkiler</span><small>${held.length} / ${PERM_ALL.length}</small></h4>${held.length === PERM_ALL.length ? line(true, 'Her şeyi yapabilir') : `<ul>${may.filter(([k]) => held.includes(k)).map(([, t]) => line(true, t)).join('')}</ul><details${pCard._more ? ' open' : ''}><summary>Yapamadıkları</summary><ul>${may.filter(([k]) => !held.includes(k)).map(([, t]) => line(false, t)).join('')}</ul></details>`}` : ''}</div>
    ${talk || see || id ? `<footer>${talk ? `<button data-pc="at">${PPL_I.at}<span>Bahset</span></button>` : ''}${see ? `<button data-pc="go">${PPL_I.go}<span>İmlecine git</span></button>` : ''}${id ? `<button class="danger" data-pc="out" data-id="${esc(id)}" title="Erişimi kaldır" aria-label="Erişimi kaldır">${PPL_I.out}</button>` : ''}</footer>` : ''}`;
  pCard.setAttribute('aria-label', name); pCard._p = p; pCard._id = id;
  if (pCard._html !== html) { const top = $('ul', pCard)?.scrollTop; pCard._html = html; pCard.innerHTML = html; if (top) $('ul', pCard).scrollTop = top; }
}
function nameInChat(n) {
  const ta = $('.chMain textarea', chatPanel); if (!ta) return;
  const at = ta.selectionStart, gap = at && !/\s$/.test(ta.value.slice(0, at)) ? ' ' : ''; ta.setRangeText(`${gap}@${n} `, at, ta.selectionEnd, 'end'); ta.focus(); ta.dispatchEvent(new Event('input', { bubbles: true }));
}
pCard.addEventListener('click', e => {
  const a = e.target.closest('button[data-pc]')?.dataset.pc, p = pCard._p, id = pCard._id; if (!a) return;
  closeWho(a === 'close');
  if (a === 'at') { nameInChat(p.name); if (innerWidth < 900) document.body.classList.add('chNoPpl'); }
  if (a === 'go') { const z = Math.max(S.view.z, 1); if (document.body.classList.contains('chatFull')) chFull(false); if (p.page) setPage(p.page); animateView({ z, x: innerWidth / 2 - p.x * z, y: innerHeight / 2 - p.y * z }); }
  if (a === 'roles') rolesModal('');
  if (a === 'out') confirmBox(`${p.name} canvastan çıkarılsın mı?`, 'Canvas onun listesinden çıkar; bağlantıyı yeniden açarsa bağlantı ayarındaki rolle girer.', 'Erişimi kaldır', () => { send({ type: 'memberRole', id, item: 'remove' }); });
});
pCard.addEventListener('toggle', e => { if (e.target.tagName === 'DETAILS') { pCard._more = e.target.open; const r = pCard.getBoundingClientRect(); if (r.bottom > innerHeight - 8) pCard.style.top = Math.max(8, innerHeight - r.height - 8) + 'px'; } }, true);
pCard.addEventListener('change', e => { if (e.target.dataset.pc !== 'role') return; const n = pCard._p.name, v = e.target.value; send({ type: 'memberRole', id: pCard._id, item: v }); e.target.blur(); toast(`${n} · ${e.target.selectedOptions[0].textContent}`); });
chatPanel.addEventListener('click', e => {
  const m = e.target.closest('[data-pl="menu"]'); if (m) { plMenu(m); return; }
  whoClick(e);
});
function whoClick(e) {
  const w = e.target.closest('[data-who], .chTxt .mention'); if (!w) return;
  const n = w.dataset.who || w.textContent.slice(1); e.stopPropagation(); openWho(n, w.dataset.whoid, w);
}
document.addEventListener('click', e => { if (!chatPanel.contains(e.target) && e.target.closest('.chatBox')) whoClick(e); });
document.addEventListener('pointerdown', e => { if (!pCard.hidden && !e.target.closest('#pCard, [data-who], .chTxt .mention')) closeWho(); }, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && !pCard.hidden) { e.preventDefault(); e.stopImmediatePropagation(); closeWho(true); } else if (e.key === 'Escape' && $('#chMenu')) { e.stopImmediatePropagation(); $('#chMenu').remove(); } }, true);
addEventListener('resize', () => closeWho());

const _onMessagePpl = onMessage;
onMessage = function (m) {
  if (m.chatFresh && m.canvas === S.canvas) { const kept = new Set((m.chatFresh.people || []).map(p => p.name)); PL.out = new Set([...PL.out, ...CH.people.map(p => p.name)].filter(n => !kept.has(n))); }
  _onMessagePpl(m); if (S.board && (m.board || m.chat || m.chatFresh || m.people || m.chatList || m.access)) paintPeople();
};
new MutationObserver(paintPeople).observe(document.body, { attributes: true, attributeFilter: ['class'] });
paintPeople();
