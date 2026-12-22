/* Text channels, as in Discord. One window holds them all; any channel can be
   pulled out into a small window of its own, or put on the canvas as a card.
   Messages arrive one by one, apart from the board (see chat.go). */
'use strict';

const CH = { list: [], rooms: [], room: null, people: [], roles: [], me: '', view: '', typing: {}, wins: [], open: false };
// list: text channels, rooms: voice channels; room: the voice channel in view, null while a text channel is ('' is the call on the canvas)
const chById = id => CH.list.find(c => c.id === id), roomById = id => CH.rooms.find(c => c.id === id), chAny = id => chById(id) || roomById(id);
const chSplit = all => { CH.list = all.filter(c => c.kind !== 'voice').map(chNamed); CH.rooms = all.filter(c => c.kind === 'voice'); };
const chSeenKey = () => 'chatSeen:' + S.canvas;
const chSeen = () => { try { return JSON.parse(localStorage[chSeenKey()] || '{}'); } catch { return {}; } };
const chMine = m => m.by && m.by === CH.me;
const chUnread = c => { const t = chSeen()[c.id] || 0; return c.msgs.filter(m => m.time > t && !chMine(m)).length; };
// the first channel is called "genel" on the server until someone renames it
const chNamed = c => c.id === 'genel' && c.name === 'genel' ? { ...c, name: tr('genel') } : c;
const chMention = m => namesMe(m.text);
const CH_I = {
  chat: li('<path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8L7 21v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z"/><path d="M7.5 10h9M7.5 13.5h6"/>'),
  full: li('<path d="M9 4.5H4.5V9M15 4.5h4.5V9M9 19.5H4.500V15M15 19.5h4.5V15"/>'),
  small: li('<path d="M4.5 9H9V4.500M19.500 9H15V4.500M4.500 15H9v4.500M19.500 15H15v4.500"/>'),
  clip: li('<path d="M19 11.5l-7.3 7.2a4.6 4.6 0 0 1-6.5-6.500l7.7-7.700a3.1 3.1 0 0 1 4.4 4.400l-7.7 7.600a1.5 1.5 0 0 1-2.2-2.100l7-7"/>'),
  out: li('<path d="M13 5h6v6M19 5l-8 8M10 6H6.5A1.5 1.5 0 0 0 5 7.5v10A1.5 1.5 0 0 0 6.5 19h10a1.5 1.5 0 0 0 1.5-1.5V14"/>'),
  pin: li('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 8.5v7M8.5 12h7"/>'),
  cam: li('<path d="M4.500 8h3l1.500-2.500h6L16.500 8h3A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500v-8A1.500 1.500 0 0 1 4.500 8z"/><circle cx="12" cy="13.200" r="3.200"/>'),
  mic: li('<rect x="9" y="3.500" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v2.500"/>'),
  ppl: li('<circle cx="9" cy="8.500" r="3.200"/><path d="M3 19a6 6 0 0 1 12 0M15.500 5.600a3.200 3.200 0 0 1 0 5.800M17.500 13.600A6 6 0 0 1 21 19"/>'),
  send: li('<path d="M19 6v5.500a2.500 2.500 0 0 1-2.500 2.500H5.500M9.500 10l-4 4 4 4"/>'), // the Enter key
  vol: li('<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4zM15.500 9.300a4 4 0 0 1 0 5.400M18 6.800a7.500 7.500 0 0 1 0 10.400"/>'),
  plus: li('<path d="M12 5v14M5 12h14"/>'),
  dots: li('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="2.6"/>'),
};

/* ---------- the button and the window ---------- */
const chatBtn = document.createElement('button'); chatBtn.id = 'chatBtn'; chatBtn.title = 'Sohbet (⇧D)'; chatBtn.setAttribute('aria-label', 'Sohbet'); chatBtn.innerHTML = CH_I.chat + '<b hidden></b>';
const chatPanel = document.createElement('section'); chatPanel.id = 'chatPanel'; chatPanel.className = 'panel'; chatPanel.hidden = true; chatPanel.setAttribute('role', 'dialog'); chatPanel.setAttribute('aria-label', 'Sohbet');
chatPanel.innerHTML = `<nav class="chSide" aria-label="Kanallar"><header><b data-user></b></header><div class="chNames"></div></nav><div class="chMain"></div><div class="chMe"></div>`;
document.body.append(chatBtn, chatPanel);
chatBtn.onclick = () => openChat();
const chFull = on => { document.body.classList.toggle('chatFull', on); paintFull(); };
function paintFull() { // the window's own button: in, or back out
  const on = document.body.classList.contains('chatFull');
  $$('.chFullB').forEach(b => { b.innerHTML = on ? CH_I.small : CH_I.full; b.title = tr(on ? 'Tam ekrandan çık' : 'Tam ekran'); b.setAttribute('aria-label', b.title); });
  if (typeof paintPeople === 'function') paintPeople();
}
function openChat(id) {
  if (!id && CH.open) { closeChat(); return; }
  CH.open = true; chatPanel.hidden = false; chatBtn.classList.add('on');
  if (!id && CH.room != null && (!CH.room || roomById(CH.room))) { showRoom(CH.room); return; }
  showChannel(id || (chById(CH.view) ? CH.view : CH.list.find(chUnread)?.id || CH.list[0]?.id));
}
function closeChat() { chFull(false); CH.open = false; chatPanel.hidden = true; chatBtn.classList.remove('on'); }
function showChannel(id) {
  if (!chById(id)) return;
  CH.view = id; CH.room = null; const main = $('.chMain', chatPanel); main.innerHTML = '';
  const box = chatBox(id, 'panel'); main.append(box); paintNames(); paintFull(); chatShown(box);
  if (matchMedia('(pointer: fine)').matches) $('textarea', box).focus();
}
function paintNames() {
  const seenAny = CH.list.reduce((n, c) => n + chUnread(c), 0), b = $('b', chatBtn);
  b.hidden = !seenAny; b.textContent = seenAny > 9 ? '9+' : seenAny;
  chatPanel.classList.toggle('viewer', !canEditHere());
  paintSide(true);
}

/* ---------- the list: text channels, voice channels and who is in them ---------- */
const putHTML = (el, html) => { if (el._html !== html) { el._html = html; el.innerHTML = html; } };
const meWho = () => S.board?.people?.[S.me];
const chFace = ([id, p], cls = '') => `<span class="peer${cls}${V_SPEAK.has(id) ? ' speaking' : ''}" data-pid="${id}" style="background:${PEER_COLORS[(p.color || 0) % 8]}">${peerFace(p)}</span>`;
// Also called on every board update (voice.js), so nothing is redrawn that did not change
function paintSide() {
  if (!CH.open || !S.board) return;
  $('.chSide > header b', chatPanel).textContent = current()?.name || 'PurJam';
  const seen = chSeen(), more = c => `<button class="chMore" data-chmenu="${c.id}" title="Kanal menüsü" aria-label="Kanal menüsü">${CH_I.dots}</button>`;
  const group = (kind, title, add, rows) => `<div class="chGrp ${kind || 'text'}"><header><span>${title}</span><button class="icon" data-ch="add" data-kind="${kind}" title="${add}" aria-label="${add}">${CH_I.plus}</button></header>${rows}</div>`;
  const text = CH.list.map(c => { const n = chUnread(c), hot = n && c.msgs.some(m => m.time > (seen[c.id] || 0) && !chMine(m) && chMention(m));
    return `<div draggable="true" class="chName${CH.room == null && c.id === CH.view ? ' on' : ''}${n ? ' new' : ''}"><button data-chan="${c.id}"><i>#</i><span data-user>${esc(c.name)}</span>${c.noSee?.length ? NOSEE_I : ''}${n ? `<em class="${hot ? 'hot' : ''}">${n > 9 ? '9+' : n}</em>` : ''}</button>${more(c)}</div>`; }).join('');
  const talk = [{ id: '', name: tr('Canvas') }, ...CH.rooms].map(c => { const ppl = voicers(c.id);
    return `<div class="chName chRoom${CH.room === c.id ? ' on' : ''}${V.on && V.room === c.id ? ' in' : ''}"><button data-room="${c.id}">${CH_I.vol}<span data-user>${esc(c.name)}</span>${c.noSee?.length ? NOSEE_I : ''}${ppl.length ? `<small>${ppl.length}/${MAX_VOICE}</small>` : ''}</button>${c.id && (can('channels') || can('hide')) ? more(c) : ''}</div>${
      ppl.length ? `<div class="chIn">${ppl.map(e => `<div data-user data-who="${esc(e[1].name)}" data-whoid="${e[0]}">${chFace(e)}<span>${esc(e[1].name)}</span>${e[1].muted ? I_MICOFF : ''}</div>`).join('')}</div>` : ''}`; }).join('');
  putHTML($('.chNames', chatPanel), group('', 'Metin kanalları', 'Metin kanalı ekle', text) + group('voice', 'Ses kanalları', 'Ses kanalı ekle', talk));
  const me = meWho();
  putHTML($('.chMe', chatPanel), `${V.on ? `<div class="meCall"><button data-room="${V.room}" title="Sesli kanalı göster"><b>Ses bağlı</b><small data-user>${esc(roomName(V.room))}</small></button><button class="icon" data-v="leave" title="Ayrıl" aria-label="Sohbetten ayrıl">${I_HANG}</button></div>` : ''}${me ? `<div class="meRow">${chFace([S.me, me])}<span class="nm"><b data-user>${esc(me.name)}</b><small>${V.on ? V.muted ? 'Mikrofon kapalı' : 'Sesli sohbette' : 'Çevrimiçi'}</small></span>${
    V.on ? `<button class="icon${V.muted ? ' off' : ''}" data-v="mute" title="${V.muted ? 'Mikrofonu aç' : 'Sessize al'}" aria-label="Mikrofon">${V.muted ? I_MICOFF : I_MIC}</button>` : ''}<button class="icon" data-v="settings" title="Ses ayarları" aria-label="Ses ayarları">${I_GEAR}</button></div>` : ''}`);
  paintRoom();
}
// a new channel: what kind, and its name
function chAdd(kind = '') {
  if (CH.list.length + CH.rooms.length >= 20) { toast('En çok 20 kanal olabilir'); return; }
  const opt = (k, icon, name, sub) => `<label><input type="radio" name="chKind" value="${k}"${k === kind ? ' checked' : ''}><i>${icon}</i><span><b>${name}</b><small>${sub}</small></span></label>`;
  modal(`<div class="chNew"><h2>Kanal oluştur</h2><div role="radiogroup" aria-label="Kanal türü">${opt('', '#', 'Metin', 'Mesaj, resim ve dosya gönder')}${opt('voice', CH_I.vol, 'Ses', 'Birlikte konuş, en çok 6 kişi')}</div>
    <label class="chNewName"><span>Kanal adı</span><input type="text" id="askIn" maxlength="32" placeholder="yeni-kanal" autocomplete="off"></label>
    <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep>Kanal oluştur</button></div></div>`, () => {
    const name = $('#askIn').value.trim(); if (!name) { $('#askIn').focus(); return false; }
    send({ type: 'chatAdd', name, item: $('[name="chKind"]:checked').value });
  });
  $('#askIn').focus();
  $('#askIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) $('[data-act="ok"]').click(); });
}

/* ---------- a voice channel in view ---------- */
function showRoom(id) {
  CH.room = id; const main = $('.chMain', chatPanel), c = roomById(id);
  main.innerHTML = `<div class="vRoom"><header class="chHead"><i>${CH_I.vol}</i><b data-user>${esc(c?.name || tr('Canvas'))}</b><span class="grow"></span>
    <button class="icon chPplB" data-ch="people" title="Kişiler" aria-label="Kişiler">${CH_I.ppl}</button><button class="icon chFullB" data-ch="full" title="Tam ekran" aria-label="Tam ekran">${CH_I.full}</button><button class="icon" data-ch="close" title="Kapat" aria-label="Kapat">${I.x}</button></header>
    <div class="vStage"></div><div class="vBar"></div></div>`;
  paintNames(); paintFull();
}
function paintRoom() {
  const el = $('.vRoom', chatPanel); if (!el || CH.room == null) return;
  const id = CH.room, ppl = voicers(id), here = V.on && V.room === id;
  $('.chHead b', el).textContent = roomName(id);
  putHTML($('.vStage', el), ppl.length ? ppl.map(e => { const [pid, p] = e, st = here && pid !== S.me ? V.pcs.get(pid)?.pc.connectionState : 'connected';
    return `<div class="vTile${V_SPEAK.has(pid) ? ' speaking' : ''}" data-pid="${pid}" style="--c:${PEER_COLORS[(p.color || 0) % 8]}">${chFace(e)}<span><b data-user>${esc(p.name)}</b>${p.muted ? I_MICOFF : ''}</span>${st && st !== 'connected' ? `<small>${st === 'failed' ? 'Bağlanamadı' : 'Bağlanıyor…'}</small>` : ''}</div>`; }).join('')
    : `<div class="vNone"><i>${CH_I.vol}</i><b>Burada henüz kimse yok</b><small>Katıl, gelenler seni burada görsün.</small></div>`);
  putHTML($('.vBar', el), here ? `<button data-v="mute" class="${V.muted ? 'off' : ''}" title="${V.muted ? 'Mikrofonu aç' : 'Sessize al'} (⌘⇧M)" aria-label="Mikrofon">${V.muted ? I_MICOFF : I_MIC}</button><button data-v="mode" class="vMode" title="Modu değiştir">${VSET.mode === 'ptt' ? `Bas-konuş · ${esc(VSET.keyName)}` : 'Açık mikrofon'}</button><button data-v="settings" title="Ses ayarları" aria-label="Ses ayarları">${I_GEAR}</button><button data-v="leave" class="hang" title="Ayrıl" aria-label="Sohbetten ayrıl">${I_HANG}</button>`
    : can('voice') ? `<button data-v="join" data-room="${id}" class="join"${ppl.length >= MAX_VOICE ? ' disabled' : ''}>${I_HEAD}<span>${ppl.length >= MAX_VOICE ? 'Dolu' : 'Katıl'}</span></button>` : '');
}
// the voice channel in view was deleted or hidden
function roomGone() { if (CH.room && !roomById(CH.room)) { CH.room = null; if (CH.open) showChannel(chById(CH.view) ? CH.view : CH.list[0].id); } }

/* ---------- one channel: used in the window, a loose window and a card ---------- */
function chatBox(id, where) {
  const c = chById(id), el = document.createElement('div'); el.className = 'chatBox'; el.dataset.ch = id; el.dataset.where = where;
  el.innerHTML = `<header class="chHead"><i>#</i><b data-user>${esc(c?.name || '')}</b><span class="grow"></span>
      <button class="icon chPplB" data-ch="people" title="Kişiler" aria-label="Kişiler">${CH_I.ppl}</button><button class="icon chFullB" data-ch="full" title="Tam ekran" aria-label="Tam ekran">${CH_I.full}</button>
      ${where !== 'win' ? `<button class="icon" data-ch="out" title="Ayrı pencerede aç" aria-label="Ayrı pencerede aç">${CH_I.out}</button>` : `<button class="icon" data-ch="all" title="Tüm kanalları aç" aria-label="Tüm kanalları aç">${CH_I.chat}</button>`}
      ${where !== 'card' ? `<button class="icon chPin" data-ch="pin" title="Canvasa koy" aria-label="Canvasa koy">${CH_I.pin}</button><button class="icon" data-ch="close" title="Kapat" aria-label="Kapat">${I.x}</button>` : ''}</header>
    <div class="chList" data-user tabindex="0"></div><div class="chTyping"></div>
    <div class="chAtt" data-user hidden></div><div class="chInput"><div class="cmSuggest chSug" data-title="${esc(tr('Kişiler'))}" role="listbox" hidden></div><button data-ch="clip" class="chClip" title="Resim, video ya da belge ekle" aria-label="Resim, video ya da belge ekle">${CH_I.clip}</button><button data-ch="cam" class="chCam" title="Fotoğraf ya da video" aria-label="Fotoğraf ya da video">${CH_I.cam}</button><textarea rows="1" maxlength="2000"></textarea><button data-ch="rec" class="chMic" title="Ses kaydet" aria-label="Ses kaydet">${CH_I.mic}</button><button data-ch="send" class="chSend" title="Gönder (Enter)" aria-label="Gönder">${CH_I.send}</button></div>`;
  const ta = $('textarea', el); ta.placeholder = c ? `#${c.name} ${tr('kanalına yaz…')}` : ''; ta.setAttribute('aria-label', tr('Mesaj'));
  const sug = $('.chSug', el), suggest = () => mentionList(ta, sug, mentionable(el.dataset.ch)); let typedAt = 0;
  sug.addEventListener('mousedown', e => e.preventDefault()); // the cursor stays in the message
  sug.addEventListener('click', e => { const b = e.target.closest('[data-mention]'); if (b) mentionPut(ta, sug, b.dataset.mention); });
  ta.addEventListener('click', suggest); ta.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== ta) sug.hidden = true; }, 150));
  ta.addEventListener('input', () => { suggest(); ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; if (ta.value && Date.now() - typedAt > 2500) { typedAt = Date.now(); send({ type: 'chatTyping', col: el.dataset.ch }); } });
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (mentionKey(e, ta, sug)) return;
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); chatSend(el); }
    if (e.key === 'Escape') { ta.blur(); if (where === 'panel') document.body.classList.contains('chatFull') ? chFull(false) : closeChat(); }
  });
  ta.addEventListener('focus', () => chatShown(el));
  $('.chList', el).addEventListener('scroll', e => { const l = e.currentTarget, ch = chById(el.dataset.ch); if (l.scrollTop < 40 && ch?.more && !ch.asked) { ch.asked = true; send({ type: 'chatMore', col: ch.id }); } if (atEnd(l)) chatShown(el); }, { passive: true });
  paintMsgs(el, true); requestAnimationFrame(() => paintTyping(id));
  return el;
}
const atEnd = l => l.scrollHeight - l.scrollTop - l.clientHeight < 60;
function chatSend(el) {
  const ta = $('textarea', el), text = ta.value.trim(), att = el._att || []; if (!text && !att.length) return;
  if (att.some(a => !a.up)) { toast('Dosyalar hâlâ yükleniyor'); return; }
  if (!S.live) { toast('Bağlantı yok, mesaj gönderilmedi'); return; }
  send({ type: 'chatSend', col: el.dataset.ch, name: text, files: att.map(a => a.up) }); el._att = []; paintAtt(el); ta.value = ''; ta.style.height = 'auto'; $('.chSug', el).hidden = true; el.dataset.end = '1';
}
const chText = t => t.split(/(https?:\/\/[^\s<>"']+)/).map((p, i) => { const u = i % 2 && webURL(p); return u ? `<a href="${esc(u.href)}" target="_blank" rel="noopener noreferrer">${esc(p)}</a>` : mentionHTML(p); }).join('');
function paintMsgs(el, end = false) {
  const c = chById(el.dataset.ch), l = $('.chList', el); if (!c) return;
  const stay = !end && !el.dataset.end && !atEnd(l), was = l.scrollHeight - l.scrollTop; delete el.dataset.end;
  let last = null, html = c.more ? '' : `<p class="chStart"><b>#${esc(c.name)}</b><span>${esc(tr('Burası kanalın başlangıcı:').replace(/[\s:：]+$/, ''))}</span></p>`;
  for (const m of c.msgs) {
    const day = new Date(m.time).toDateString();
    if (!last || new Date(last.time).toDateString() !== day) { html += `<div class="chDay">${esc(new Date(m.time).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' }))}</div>`; last = null; }
    const same = last && last.by === m.by && last.who === m.who && m.time - last.time < 3e5, may = chMine(m) || S.role === 'owner';
    html += `<div class="chMsg${same ? ' same' : ''}${chMention(m) && !chMine(m) ? ' hot' : ''}">${same ? '' : `<span class="peer" data-who="${esc(m.who)}" style="background:${PEER_COLORS[(m.color || 0) % 8]}">${peerFace({ name: m.who, avatar: m.avatar })}</span><p class="chWho"><b data-who="${esc(m.who)}">${esc(m.who)}</b>${m.verified ? '<span class="vf">✓</span>' : ''}<time>${esc(new Date(m.time).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' }))}</time></p>`}${m.text ? `<div class="chTxt">${chText(m.text)}</div>` : ''}${m.files ? `<div class="chFiles">${m.files.map((f, i) => chFileHTML(f, m.id, i)).join('')}</div>` : ''}${may ? `<button class="chDel" data-chdel="${m.id}" title="${esc(tr('Mesajı sil'))}" aria-label="${esc(tr('Mesajı sil'))}">${I.trash}</button>` : ''}</div>`;
    last = m;
  }
  l.innerHTML = html; if (html.includes('chVoice')) voicePaint();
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
  if (a === 'add') { chAdd(e.target.closest('[data-ch]').dataset.kind); return; }
  const room = e.target.closest(':is(.chNames, .meCall) [data-room]'); if (room) { showRoom(room.dataset.room); if (can('voice')) joinVoice(room.dataset.room); return; }
  const chan = e.target.closest('[data-chan]'); if (chan) { showChannel(chan.dataset.chan); return; }
  const more = e.target.closest('[data-chmenu]'); if (more) { chMenu(more, more.dataset.chmenu); return; }
  if (!box) { // a voice channel in view
    if (a === 'full') chFull(!document.body.classList.contains('chatFull')); else if (a === 'close') closeChat();
    return;
  }
  const id = box.dataset.ch, del = e.target.closest('[data-chdel]');
  if (del) { send({ type: 'chatDel', col: id, id: del.dataset.chdel }); return; }
  const fi = e.target.closest('[data-chf]');
  if (fi) {
    const [mid, i, act] = fi.dataset.chf.split('|'), f = chById(id)?.msgs.find(m => m.id === mid)?.files?.[+i]; if (!f) return;
    if (act === 'put') { putFile(f); toast('Canvasa eklendi'); } else openLight(f);
    return;
  }
  const off = e.target.closest('[data-attx]'); if (off) { box._att.splice(+off.dataset.attx, 1); paintAtt(box); return; }
  if (a === 'clip') { chPick = box; chatIn.click(); }
  if (a === 'full') { if (document.body.classList.contains('chatFull')) chFull(false); else { if (box.dataset.where === 'win') closeWin(id); if (CH.view !== id || !CH.open) openChat(id); chFull(true); } }
  if (a === 'send') chatSend(box);
  if (a === 'out') popOut(id);
  if (a === 'pin') chatCard(id);
  if (a === 'all') { closeWin(id); openChat(id); }
  if (a === 'close') box.dataset.where === 'win' ? closeWin(id) : closeChat();
});
function chMenu(at, id) {
  $('#chMenu')?.remove();
  const c = chAny(id), voice = c.kind === 'voice', edit = canEditHere(), boss = can('channels'), m = document.createElement('div'); m.id = 'chMenu'; m.className = 'darkMenu'; m.setAttribute('role', 'menu');
  m.innerHTML = `${voice ? '' : '<button data-cm2="out">Ayrı pencerede aç</button>'}${edit && !voice ? `<button data-cm2="pin">Canvasa koy</button>` : ''}${can('hide') ? '<button data-cm2="hide">Kimler görsün?</button>' : ''}${boss ? `${voice && !can('hide') ? '' : '<hr>'}<button data-cm2="name">Yeniden adlandır</button><button data-cm2="drop"${!voice && CH.list.length < 2 ? ' disabled' : ''}>Kanalı sil</button>` : ''}`;
  document.body.append(m);
  const r = at.getBoundingClientRect(); m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px'; m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
  m.onclick = e => {
    const a = e.target.closest('[data-cm2]')?.dataset.cm2; if (!a) return; m.remove();
    if (a === 'out') popOut(id);
    if (a === 'pin') chatCard(id);
    if (a === 'hide') hideDialog({ channel: id });
    if (a === 'name') askText('Kanal adı', c.name, v => send({ type: 'chatRename', col: id, name: v }));
    if (a === 'drop') confirmBox('Kanal silinsin mi?', voice ? 'İçindekiler sesli sohbetten çıkar.' : 'İçindeki tüm mesajlar herkes için silinir. Bu geri alınamaz.', 'Sil', () => send({ type: 'chatDrop', col: id }));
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
function chatCard(id = CH.view || CH.list[0]?.id, at) {
  const c = chById(id); if (!c || !canEditHere()) return;
  const v = at || roomFor(340, 420), wait = whenAdded('chat', k => { S.multi.clear(); S.sel = k.id; render(); });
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
  if (m.chatFresh) { // someone's view of the channels changed: keep what is on screen, take the rest over
    if (m.canvas !== S.canvas) return;
    CH.me = m.chatFresh.me; CH.people = m.chatFresh.people || []; CH.roles = m.chatFresh.roles || []; chSplit(m.chatFresh.channels.map(n => { const had = chById(n.id); return had && had.msgs.length > n.msgs.length ? { ...had, name: n.name, noSee: n.noSee } : n; })); roomGone();
    CH.wins.filter(w => !chById(w.ch)).forEach(w => closeWin(w.ch));
    if (CH.open && CH.room == null && !chById(CH.view)) CH.list[0] ? showChannel(CH.list[0].id) : closeChat();
    boxesOf().forEach(el => { if (chById(el.dataset.ch)) paintMsgs(el); else if (el.dataset.where === 'card') { const k = el.closest('.card'); el.remove(); if (k) k.dataset.key = ''; } });
    for (const c of S.board?.cards || []) if (c.kind === 'chat' && chById(c.body)) { const k = cardEls.get(c.id); if (k && !k.querySelector('.chatBox')) k.dataset.key = ''; }
    paintNames(); scheduleRender(); return;
  }
  if (m.chat) {
    const moved = CH.canvas !== m.canvas;
    CH.canvas = m.canvas; CH.me = m.chat.me; CH.people = m.chat.people || []; CH.roles = m.chat.roles || []; chSplit(m.chat.channels); CH.typing = {};
    if (moved) { CH.wins.forEach(w => w.el.remove()); CH.wins = []; CH.room = null; if (!chById(CH.view)) CH.view = CH.list[0]?.id || ''; }
  }
  _onMessageCh(m);
  if (m.chat) {
    if (!(chSeenKey() in localStorage)) localStorage[chSeenKey()] = JSON.stringify(Object.fromEntries(CH.list.map(c => [c.id, c.msgs.at(-1)?.time || 0]))); // the first visit is not a pile of unread
    roomGone();
    if (CH.open && CH.room == null) { if (chById(CH.view) && $('.chMain .chatBox', chatPanel)?.dataset.ch === CH.view) paintMsgs($('.chMain .chatBox', chatPanel)); else showChannel(chById(CH.view) ? CH.view : CH.list[0].id); }
    if (!CH.wins.length) { try { for (const w of JSON.parse(localStorage[winKey()] || '[]')) popOut(w.ch, w); } catch { /* nothing kept */ } }
    boxesOf().forEach(el => paintMsgs(el)); paintNames();
    if (CH.told !== m.canvas) { // named while away: say so once, the unread mark leads there
      CH.told = m.canvas; const seen = chSeen();
      setTimeout(() => { for (const c of CH.list) { const x = c.msgs.findLast(x => x.time > (seen[c.id] || 0) && !chMine(x) && chMention(x)); if (x) { notify(`${x.who} · #${c.name}`, x.text.slice(0, 120)); break; } } }, 900);
    }
    return;
  }
  if (m.canvas && m.canvas !== S.canvas) return;
  const c = chById(m.ch);
  if (m.chatMsg && c) {
    c.msgs.push(m.chatMsg); if (c.msgs.length > 500) c.msgs.shift();
    for (const [k, t] of Object.entries(CH.typing)) if (t.name === m.chatMsg.who) delete CH.typing[k];
    paintTyping(c.id);
    for (const el of boxesOf(c.id)) { const end = atEnd($('.chList', el)); paintMsgs(el); if (end || chMine(m.chatMsg)) chatShown(el); }
    if (chMention(m.chatMsg) && !chMine(m.chatMsg)) notify(`${m.chatMsg.who} · #${c.name}`, m.chatMsg.text.slice(0, 120) || m.chatMsg.files?.[0]?.name || '');
    paintNames();
  }
  if (m.chatGone && c) { c.msgs = c.msgs.filter(x => x.id !== m.chatGone); boxesOf(c.id).forEach(el => paintMsgs(el)); paintNames(); }
  if (m.chatAll && c) { c.msgs = m.chatAll; c.more = false; boxesOf(c.id).forEach(el => paintMsgs(el)); }
  if (m.chatSlow) { toast('Çok hızlı yazıyorsun, biraz bekle'); const ta = boxesOf(m.chatSlow).map(el => $('textarea', el)).find(t => !t.value); if (ta) { ta.value = m.text; const el = ta.closest('.chatBox'); if (m.files?.length) { el._att = m.files.map(f => ({ name: f.name, up: f })); paintAtt(el); } } }
  if (m.chatTyping && c && m.from !== S.me) { CH.typing[m.from] = { ch: c.id, name: m.chatTyping, until: Date.now() + 4000 }; paintTyping(c.id); setTimeout(() => paintTyping(c.id), 4100); }
  if (m.chatList) {
    chSplit(m.chatList.map(n => ({ ...(chById(n.id) || { msgs: [], more: false }), ...n }))); roomGone();
    CH.wins.filter(w => !chById(w.ch)).forEach(w => closeWin(w.ch));
    for (const el of boxesOf()) { const k = chById(el.dataset.ch); if (k) { $('.chHead b', el).textContent = k.name; $('textarea', el).placeholder = `#${k.name} ${tr('kanalına yaz…')}`; } }
    if (CH.open && CH.room == null && !chById(CH.view)) showChannel(CH.list[0].id);
    paintNames(); scheduleRender();
  }
  if (m.chatMade && CH.open) roomById(m.chatMade) ? showRoom(m.chatMade) : showChannel(m.chatMade);
};

/* ---------- pictures, videos and documents ---------- */
const NOSEE_I = '<svg class="noSeeI" viewBox="0 0 24 24"><circle cx="9.5" cy="8" r="3.5"/><path d="M3 19.5a6.5 6.5 0 0 1 8.6-6.1"/><rect x="13" y="15" width="8" height="6" rx="1.5"/><path d="M15 15v-1.6a2 2 0 0 1 4 0V15"/></svg>'; // someone, and a lock
let chPick = null;
const chatIn = document.createElement('input'); chatIn.type = 'file'; chatIn.multiple = true; chatIn.hidden = true; document.body.append(chatIn);
chatIn.onchange = () => { if (chPick?.isConnected) attach(chPick, chatIn.files); chatIn.value = ''; };
function attach(el, files) {
  if (!can('files') || !can('chat')) { deniedToast('file'); return; }
  el._att ||= [];
  for (const f of files) {
    if (el._att.length >= 10) { toast('Bir mesaja en çok 10 dosya'); break; }
    const a = { name: f.name || 'dosya', p: 0, pic: isPicFile(f) ? URL.createObjectURL(f) : '' }; el._att.push(a);
    upFile(f, p => { a.p = p; const i = $(`[data-att="${el._att.indexOf(a)}"] i`, el); if (i) i.style.width = p * 100 + '%'; }).then(up => { a.up = up; paintAtt(el); }, err => { el._att = el._att.filter(x => x !== a); paintAtt(el); toast(err.message); });
  }
  paintAtt(el); $('textarea', el).focus();
}
function paintAtt(el) {
  const box = $('.chAtt', el), list = el._att || []; box.hidden = !list.length;
  box.innerHTML = list.map((a, i) => `<span class="chA${a.up ? '' : ' up'}" data-att="${i}">${a.pic ? `<img src="${esc(a.pic)}" alt="">` : emSVG(EM_I[a.up?.kind] || EM_I.pdf)}<em>${esc(a.name)}</em><button data-attx="${i}" title="${esc(tr('Kaldır'))}" aria-label="${esc(tr('Kaldır'))}">${I.x}</button><i style="width:${(a.p || 0) * 100}%"></i></span>`).join('');
}
const chSize = n => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function chFileHTML(f, mid, i) {
  const key = a => `data-chf="${esc(mid)}|${i}|${a}"`, k = Math.min(1, 300 / (f.w || 300), 260 / (f.h || 200)), size = f.w ? `width="${Math.round(f.w * k)}" height="${Math.round(f.h * k)}"` : '';
  const put = can('files') ? `<button class="chPut" ${key('put')} title="${esc(tr('Canvasa koy'))}" aria-label="${esc(tr('Canvasa koy'))}">${CH_I.pin}</button>` : '';
  const drag = `draggable="true" data-chfile="${esc(JSON.stringify(f))}"`;
  if (f.kind === 'image') return `<span class="chPic" ${drag}><button ${key('open')} aria-label="${esc(f.name)}"><img src="${esc(f.url)}" alt="${esc(f.name)}" loading="lazy" draggable="false" ${size}></button>${put}</span>`;
  if (f.kind === 'video') return `<span class="chPic"><video src="${esc(f.url)}" controls preload="metadata" playsinline ${size}></video>${put}</span>`;
  if (f.kind === 'audio' && f.secs) return voiceHTML(f);
  if (f.kind === 'audio') return `<span class="chDoc aud" ${drag}><em>${esc(f.name)}</em><audio src="${esc(f.url)}" controls preload="none"></audio>${put}</span>`;
  const ext = (f.name.match(/\.([a-z0-9]{1,5})$/i) || [])[1] || '';
  return `<span class="chDoc" ${drag}><b>${esc(ext.toUpperCase() || '?')}</b><span>${f.kind === 'pdf' ? `<button ${key('open')}>${esc(f.name)}</button>` : `<a href="${esc(f.url)}?dl=1" download="${esc(f.name)}">${esc(f.name)}</a>`}<small>${chSize(f.size || 0)}</small></span><a class="chGet" href="${esc(f.url)}?dl=1" download="${esc(f.name)}" title="${esc(tr('İndir'))}" aria-label="${esc(tr('İndir'))}">${emSVG('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>')}</a>${put}</span>`;
}
// from a channel to the canvas by hand: a file, or the channel itself
document.addEventListener('dragstart', e => {
  const f = e.target.closest?.('[data-chfile]'), c = e.target.closest?.('.chName');
  if (f) { e.dataTransfer.setData('text/x-chfile', f.dataset.chfile); e.dataTransfer.effectAllowed = 'copy'; }
  else if (c) { e.dataTransfer.setData('text/x-chchan', c.querySelector('[data-chan]').dataset.chan); e.dataTransfer.effectAllowed = 'copy'; }
});
// files dropped or pasted into a channel go into the message, not on the canvas
for (const ev of ['dragenter', 'dragover', 'dragleave', 'drop']) document.addEventListener(ev, e => {
  const box = e.target.closest?.('.chatBox') || (e.target.closest?.('#chatPanel') && $('.chMain .chatBox', chatPanel));
  if (!box || ![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault(); e.stopImmediatePropagation(); dragDepth = 0; $('#dropHint').hidden = true;
  box.classList.toggle('dropIn', ev === 'dragenter' || ev === 'dragover');
  if (ev === 'drop') attach(box, e.dataTransfer.files);
}, true);
document.addEventListener('paste', e => {
  const box = e.target.closest?.('.chatBox'); if (!box) return;
  const files = [...(e.clipboardData?.files || [])]; if (files.length && !e.clipboardData.getData('text/plain')) { e.preventDefault(); attach(box, files); }
  e.stopPropagation(); // the canvas takes nothing pasted here
}, true);
addEventListener('keydown', e => { if (e.key === 'Escape' && document.body.classList.contains('chatFull') && lightBox.hidden && $('#modal').hidden && pCard.hidden && !$('#chMenu')) { e.preventDefault(); e.stopImmediatePropagation(); chFull(false); } }, true);
