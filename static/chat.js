/* Text channels, as in Discord. One window holds them all; any channel can be
   pulled out into a small window of its own, or put on the canvas as a card.
   Messages arrive one by one, apart from the board (see chat.go). */
'use strict';

const CH = { list: [], me: '', view: '', typing: {}, wins: [], open: false };
const chById = id => CH.list.find(c => c.id === id);
const chSeenKey = () => 'chatSeen:' + S.canvas;
const chSeen = () => { try { return JSON.parse(localStorage[chSeenKey()] || '{}'); } catch { return {}; } };
const chMine = m => m.by && m.by === CH.me;
const chUnread = c => { const t = chSeen()[c.id] || 0; return c.msgs.filter(m => m.time > t && !chMine(m)).length; };
// the first channel is called "genel" on the server until someone renames it
const chNamed = c => c.id === 'genel' && c.name === 'genel' ? { ...c, name: tr('genel') } : c;
const chMention = m => S.name && m.text.toLocaleLowerCase('tr').includes('@' + S.name.toLocaleLowerCase('tr'));
const CH_I = {
  chat: li('<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8L7 21v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7.5 10h9M7.5 13.5h6"/>'),
  out: li('<path d="M13 5h6v6M19 5l-8 8M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V14"/>'),
  pin: li('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 8.5v7M8.5 12h7"/>'),
  send: li('<path d="M4 12l16-7-6 15-3-6.5z"/>'),
  dots: li('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>'),
};

/* ---------- the button and the window ---------- */
const chatBtn = document.createElement('button'); chatBtn.id = 'chatBtn'; chatBtn.title = 'Sohbet (⇧D)'; chatBtn.setAttribute('aria-label', 'Sohbet'); chatBtn.innerHTML = CH_I.chat + '<b hidden></b>';
const chatPanel = document.createElement('section'); chatPanel.id = 'chatPanel'; chatPanel.className = 'panel'; chatPanel.hidden = true; chatPanel.setAttribute('role', 'dialog'); chatPanel.setAttribute('aria-label', 'Sohbet');
chatPanel.innerHTML = `<nav class="chSide"><header><b>Kanallar</b><button class="icon" data-ch="add" title="Kanal ekle" aria-label="Kanal ekle">${li('<path d="M12 5v14M5 12h14"/>')}</button></header><div class="chNames"></div></nav><div class="chMain"></div>`;
document.body.append(chatBtn, chatPanel);
chatBtn.onclick = () => openChat();
function openChat(id) {
  if (!id && CH.open) { closeChat(); return; }
  CH.open = true; chatPanel.hidden = false; chatBtn.classList.add('on');
  showChannel(id || (chById(CH.view) ? CH.view : CH.list.find(chUnread)?.id || CH.list[0]?.id));
}
function closeChat() { CH.open = false; chatPanel.hidden = true; chatBtn.classList.remove('on'); }
function showChannel(id) {
  if (!chById(id)) return;
  CH.view = id; const main = $('.chMain', chatPanel); main.innerHTML = '';
  const box = chatBox(id, 'panel'); main.append(box); paintNames(); chatShown(box);
  if (matchMedia('(pointer: fine)').matches) $('textarea', box).focus();
}
function paintNames() {
  const seenAny = CH.list.reduce((n, c) => n + chUnread(c), 0), b = $('b', chatBtn);
  b.hidden = !seenAny; b.textContent = seenAny > 9 ? '9+' : seenAny;
  chatPanel.classList.toggle('viewer', !canEditHere());
  $('.chNames', chatPanel).innerHTML = CH.list.map(c => { const n = chUnread(c), hot = n && c.msgs.some(m => m.time > (chSeen()[c.id] || 0) && !chMine(m) && chMention(m));
    return `<div class="chName${c.id === CH.view ? ' on' : ''}${n ? ' new' : ''}"><button data-chan="${c.id}"><i>#</i><span data-user>${esc(c.name)}</span>${n ? `<em class="${hot ? 'hot' : ''}">${n > 9 ? '9+' : n}</em>` : ''}</button><button class="chMore" data-chmenu="${c.id}" title="Kanal menüsü" aria-label="Kanal menüsü">${CH_I.dots}</button></div>`; }).join('');
}

/* ---------- one channel: used in the window, a loose window and a card ---------- */
function chatBox(id, where) {
  const c = chById(id), el = document.createElement('div'); el.className = 'chatBox'; el.dataset.ch = id; el.dataset.where = where;
  el.innerHTML = `<header class="chHead"><i>#</i><b data-user>${esc(c?.name || '')}</b><span class="grow"></span>
      ${where !== 'win' ? `<button class="icon" data-ch="out" title="Ayrı pencerede aç" aria-label="Ayrı pencerede aç">${CH_I.out}</button>` : `<button class="icon" data-ch="all" title="Tüm kanalları aç" aria-label="Tüm kanalları aç">${CH_I.chat}</button>`}
      ${where !== 'card' ? `<button class="icon chPin" data-ch="pin" title="Canvasa koy" aria-label="Canvasa koy">${CH_I.pin}</button><button class="icon" data-ch="close" title="Kapat" aria-label="Kapat">${I.x}</button>` : ''}</header>
    <div class="chList" data-user tabindex="0"></div><div class="chTyping"></div>
    <div class="chInput"><textarea rows="1" maxlength="2000"></textarea><button data-ch="send" title="Gönder (Enter)" aria-label="Gönder">${CH_I.send}</button></div>`;
  const ta = $('textarea', el); ta.placeholder = c ? `#${c.name} ${tr('kanalına yaz…')}` : ''; ta.setAttribute('aria-label', tr('Mesaj'));
  let typedAt = 0;
  ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; if (ta.value && Date.now() - typedAt > 2500) { typedAt = Date.now(); send({ type: 'chatTyping', col: el.dataset.ch }); } });
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); chatSend(el); }
    if (e.key === 'Escape') { ta.blur(); if (where === 'panel') closeChat(); }
  });
  ta.addEventListener('focus', () => chatShown(el));
  $('.chList', el).addEventListener('scroll', e => { const l = e.currentTarget, ch = chById(el.dataset.ch); if (l.scrollTop < 40 && ch?.more && !ch.asked) { ch.asked = true; send({ type: 'chatMore', col: ch.id }); } if (atEnd(l)) chatShown(el); }, { passive: true });
  paintMsgs(el, true); requestAnimationFrame(() => paintTyping(id));
  return el;
}
const atEnd = l => l.scrollHeight - l.scrollTop - l.clientHeight < 60;
function chatSend(el) {
  const ta = $('textarea', el), text = ta.value.trim(); if (!text) return;
  if (!S.live) { toast('Bağlantı yok, mesaj gönderilmedi'); return; }
  send({ type: 'chatSend', col: el.dataset.ch, name: text }); ta.value = ''; ta.style.height = 'auto'; el.dataset.end = '1';
}
const chText = t => t.split(/(https?:\/\/[^\s<>"']+)/).map((p, i) => { const u = i % 2 && webURL(p); return u ? `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(p)}</a>` : mentionHTML(p); }).join('');
function paintMsgs(el, end = false) {
  const c = chById(el.dataset.ch), l = $('.chList', el); if (!c) return;
  const stay = !end && !el.dataset.end && !atEnd(l), was = l.scrollHeight - l.scrollTop; delete el.dataset.end;
  let last = null, html = c.more ? '' : `<p class="chStart">${esc(tr('Burası kanalın başlangıcı:'))} <b>#${esc(c.name)}</b></p>`;
  for (const m of c.msgs) {
    const day = new Date(m.time).toDateString();
    if (!last || new Date(last.time).toDateString() !== day) { html += `<div class="chDay">${esc(new Date(m.time).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }))}</div>`; last = null; }
    const same = last && last.by === m.by && last.who === m.who && m.time - last.time < 3e5, may = chMine(m) || S.role === 'owner';
    html += `<div class="chMsg${same ? ' same' : ''}${chMention(m) && !chMine(m) ? ' hot' : ''}">${same ? '' : `<span class="peer" style="background:${PEER_COLORS[(m.color || 0) % 8]}">${peerFace({ name: m.who, avatar: m.avatar })}</span><p class="chWho"><b>${esc(m.who)}</b>${m.verified ? '<span class="vf">✓</span>' : ''}<time>${esc(new Date(m.time).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }))}</time></p>`}<div class="chTxt">${chText(m.text)}</div>${may ? `<button class="chDel" data-chdel="${m.id}" title="${esc(tr('Mesajı sil'))}" aria-label="${esc(tr('Mesajı sil'))}">${I.trash}</button>` : ''}</div>`;
    last = m;
  }
  l.innerHTML = html;
  if (stay) l.scrollTop = l.scrollHeight - was; else { l.scrollTop = l.scrollHeight; requestAnimationFrame(() => { l.scrollTop = l.scrollHeight; }); }
}
const boxesOf = id => $$('.chatBox').filter(el => !id || el.dataset.ch === id);
// Read = shown, at the end, in a window someone is looking at
function chatShown(el) {
  const c = chById(el.dataset.ch); if (!c || document.hidden || !el.isConnected || !el.offsetParent && el.dataset.where !== 'win') return;
  if (el.dataset.where === 'card' && !el.contains(document.activeElement)) return;
  const t = c.msgs.at(-1)?.time || 0, seen = chSeen(); if ((seen[c.id] || 0) >= t) return;
  seen[c.id] = t; localStorage[chSeenKey()] = JSON.stringify(seen); paintNames();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) boxesOf().forEach(chatShown); });
function paintTyping(id) {
  const now = Date.now(), who = Object.values(CH.typing).filter(t => t.ch === id && t.until > now).map(t => t.name);
  for (const el of boxesOf(id)) $('.chTyping', el).textContent = who.length ? `${who.slice(0, 2).join(', ')} ${tr('yazıyor…')}` : '';
}

/* ---------- clicks, the same in all three places ---------- */
document.addEventListener('click', e => {
  const box = e.target.closest('.chatBox'), a = e.target.closest('[data-ch]:not(.chatBox)')?.dataset.ch;
  if (a === 'add') { askText('Kanal adı', '', v => send({ type: 'chatAdd', name: v }), 'yeni-kanal'); return; }
  const chan = e.target.closest('[data-chan]'); if (chan) { showChannel(chan.dataset.chan); return; }
  const more = e.target.closest('[data-chmenu]'); if (more) { chMenu(more, more.dataset.chmenu); return; }
  if (!box) return;
  const id = box.dataset.ch, del = e.target.closest('[data-chdel]');
  if (del) { send({ type: 'chatDel', col: id, id: del.dataset.chdel }); return; }
  if (a === 'send') chatSend(box);
  if (a === 'out') popOut(id);
  if (a === 'pin') chatCard(id);
  if (a === 'all') { closeWin(id); openChat(id); }
  if (a === 'close') box.dataset.where === 'win' ? closeWin(id) : closeChat();
});
function chMenu(at, id) {
  $('#chMenu')?.remove();
  const c = chById(id), edit = canEditHere(), m = document.createElement('div'); m.id = 'chMenu'; m.className = 'darkMenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `<button data-cm2="out">Ayrı pencerede aç</button>${edit ? `<button data-cm2="pin">Canvasa koy</button><hr><button data-cm2="name">Yeniden adlandır</button><button data-cm2="drop"${CH.list.length < 2 ? ' disabled' : ''}>Kanalı sil</button>` : ''}`;
  document.body.append(m);
  const r = at.getBoundingClientRect(); m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  m.onclick = e => {
    const a = e.target.closest('[data-cm2]')?.dataset.cm2; if (!a) return; m.remove();
    if (a === 'out') popOut(id);
    if (a === 'pin') chatCard(id);
    if (a === 'name') askText('Kanal adı', c.name, v => send({ type: 'chatRename', col: id, name: v }));
    if (a === 'drop') confirmBox('Kanal silinsin mi?', 'İçindeki tüm mesajlar herkes için silinir. Bu geri alınamaz.', 'Sil', () => send({ type: 'chatDrop', col: id }));
  };
}
document.addEventListener('pointerdown', e => { if (!e.target.closest('#chMenu')) $('#chMenu')?.remove(); }, true);

/* ---------- loose windows ---------- */
const winKey = () => 'chatWins:' + S.canvas;
const saveWins = () => { localStorage[winKey()] = JSON.stringify(CH.wins.map(w => ({ ch: w.ch, x: w.x, y: w.y }))); };
function popOut(id, at) {
  if (!chById(id)) return;
  const old = CH.wins.find(w => w.ch === id); if (old) { document.body.append(old.el); $('textarea', old.el).focus(); return; }
  const el = document.createElement('section'); el.className = 'panel chatWin'; el.append(chatBox(id, 'win'));
  const n = CH.wins.length, w = { ch: id, el, x: at?.x ?? innerWidth - 352 - n * 28, y: at?.y ?? innerHeight - 500 - n * 28 };
  CH.wins.push(w); document.body.append(el); putWin(w); saveWins(); paintMsgs(el.firstChild, true);
  if (!at) { if (CH.view === id) closeChat(); $('textarea', el).focus(); }
  $('.chHead', el).addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    const dx = e.clientX - w.x, dy = e.clientY - w.y, head = e.currentTarget; head.setPointerCapture(e.pointerId); document.body.append(el);
    const move = ev => { w.x = ev.clientX - dx; w.y = ev.clientY - dy; putWin(w); };
    head.addEventListener('pointermove', move);
    const up = () => { head.removeEventListener('pointermove', move); saveWins(); };
    head.addEventListener('pointerup', up, { once: true }); head.addEventListener('pointercancel', up, { once: true });
  });
}
function putWin(w) { w.x = Math.max(8, Math.min(w.x, innerWidth - w.el.offsetWidth - 8)); w.y = Math.max(8, Math.min(w.y, innerHeight - w.el.offsetHeight - 8)); w.el.style.left = w.x + 'px'; w.el.style.top = w.y + 'px'; }
function closeWin(id) { const w = CH.wins.find(w => w.ch === id); if (!w) return; w.el.remove(); CH.wins = CH.wins.filter(x => x !== w); saveWins(); }
addEventListener('resize', () => CH.wins.forEach(putWin));

/* ---------- a channel on the canvas ---------- */
function chatCard(id = CH.view || CH.list[0]?.id) {
  const c = chById(id); if (!c || !canEditHere()) return;
  const v = viewCenter(), wait = whenAdded('chat', k => { S.multi.clear(); S.sel = k.id; render(); });
  send({ type: 'chatCard', item: id, name: c.name, x: Math.round(v.x - 170), y: Math.round(v.y - 210), w: 340, h: 420 }); wait(); closeChat();
}
const _paintCardCh = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind !== 'chat') { _paintCardCh(el, c, lockedBy, handles, routeIdx); return; }
  let box = el.querySelector('.chatBox');
  if (!box || box.dataset.ch !== c.body) {
    el.innerHTML = '';
    if (chById(c.body)) { box = chatBox(c.body, 'card'); el.append(box); requestAnimationFrame(() => paintMsgs(box, true)); } else el.innerHTML = `<p class="chGone">${esc(tr('Bu kanal burada yok'))}</p>`;
  }
  el.querySelectorAll('.handle, .social').forEach(h => h.remove());
  if (handles) el.insertAdjacentHTML('beforeend', ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join(''));
};
const _startEditingCh = startEditing;
startEditing = function (id) { const c = card(id); if (c?.kind === 'chat') { cardEls.get(id)?.querySelector('textarea')?.focus(); return; } return _startEditingCh(id); };
// Inside the card you read, scroll and write; its header moves it
stage.addEventListener('pointerdown', e => { if (e.target.closest('.chatBox') && !e.target.closest('.chHead') || e.target.closest('.chHead button')) e.stopPropagation(); }, true);
stage.addEventListener('dblclick', e => { if (e.target.closest('.chatBox')) e.stopPropagation(); }, true);
stage.addEventListener('wheel', e => { const l = e.target.closest('.chList'); if (l && !e.ctrlKey && !e.metaKey && l.scrollHeight > l.clientHeight) e.stopPropagation(); }, true);

/* ---------- from the server ---------- */
const _onMessageCh = onMessage;
onMessage = function (m) {
  if (m.chat) {
    const moved = CH.canvas !== m.canvas;
    CH.canvas = m.canvas; CH.me = m.chat.me; CH.list = m.chat.channels.map(chNamed); CH.typing = {};
    if (moved) { CH.wins.forEach(w => w.el.remove()); CH.wins = []; if (!chById(CH.view)) CH.view = CH.list[0]?.id || ''; }
  }
  _onMessageCh(m);
  if (m.chat) {
    if (!(chSeenKey() in localStorage)) localStorage[chSeenKey()] = JSON.stringify(Object.fromEntries(CH.list.map(c => [c.id, c.msgs.at(-1)?.time || 0]))); // the first visit is not a pile of unread
    if (CH.open) { if (chById(CH.view) && $('.chMain .chatBox', chatPanel)?.dataset.ch === CH.view) paintMsgs($('.chMain .chatBox', chatPanel)); else showChannel(chById(CH.view) ? CH.view : CH.list[0].id); }
    if (!CH.wins.length) { try { for (const w of JSON.parse(localStorage[winKey()] || '[]')) popOut(w.ch, w); } catch { /* nothing kept */ } }
    boxesOf().forEach(el => paintMsgs(el)); paintNames(); return;
  }
  if (m.canvas && m.canvas !== S.canvas) return;
  const c = chById(m.ch);
  if (m.chatMsg && c) {
    c.msgs.push(m.chatMsg); if (c.msgs.length > 500) c.msgs.shift();
    for (const [k, t] of Object.entries(CH.typing)) if (t.name === m.chatMsg.who) delete CH.typing[k];
    paintTyping(c.id);
    for (const el of boxesOf(c.id)) { const end = atEnd($('.chList', el)); paintMsgs(el); if (end || chMine(m.chatMsg)) chatShown(el); }
    if (chMention(m.chatMsg) && !chMine(m.chatMsg)) notify(`${m.chatMsg.who} · #${c.name}`, m.chatMsg.text.slice(0, 120));
    paintNames();
  }
  if (m.chatGone && c) { c.msgs = c.msgs.filter(x => x.id !== m.chatGone); boxesOf(c.id).forEach(el => paintMsgs(el)); paintNames(); }
  if (m.chatAll && c) { c.msgs = m.chatAll; c.more = false; boxesOf(c.id).forEach(el => paintMsgs(el)); }
  if (m.chatSlow) { toast('Çok hızlı yazıyorsun, biraz bekle'); const ta = boxesOf(m.chatSlow).map(el => $('textarea', el)).find(t => !t.value); if (ta) ta.value = m.text; }
  if (m.chatTyping && c && m.from !== S.me) { CH.typing[m.from] = { ch: c.id, name: m.chatTyping, until: Date.now() + 4000 }; paintTyping(c.id); setTimeout(() => paintTyping(c.id), 4100); }
  if (m.chatList) {
    CH.list = m.chatList.map(n => chNamed({ ...(chById(n.id) || { msgs: [], more: false }), ...n }));
    CH.wins.filter(w => !chById(w.ch)).forEach(w => closeWin(w.ch));
    for (const el of boxesOf()) { const k = chById(el.dataset.ch); if (k) { $('.chHead b', el).textContent = k.name; $('textarea', el).placeholder = `#${k.name} ${tr('kanalına yaz…')}`; } }
    if (CH.open && !chById(CH.view)) showChannel(CH.list[0].id);
    paintNames(); scheduleRender();
  }
  if (m.chatMade && CH.open) showChannel(m.chatMade);
};
