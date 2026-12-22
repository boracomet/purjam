/* PurJam, part two: "what now?", breaking a job down, the Today panel,
   streaks, body doubling, gentle reminders, undo/redo, multi-select,
   comments, ⌘K search, export, touch, history and accounts.
   It shares app.js's globals (S, $, card, send, render, modal…). */
'use strict';

const pct = n => Math.round(n);
const dayKey = d => ymd(d);
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const myWins = () => S.board?.wins?.[S.name] || {};
const plainCard = c => c && !c.image && !c.cols && (!c.kind || c.kind === 'doc');
const nameColor = n => PEER_COLORS[[...(n || '')].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 8];
function tokens() {
  const out = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('tok:')) out[k.slice(4)] = localStorage[k]; }
  return out;
}
function pulse(id) {
  const el = cardEls.get(id); if (!el) return;
  el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
  setTimeout(() => el.classList.remove('pulse'), 2400);
}
function goCard(id, canvas) {
  if (canvas && canvas !== S.canvas) { S.pendingFly = id; switchCanvas(canvas); return; }
  if (!card(id)) return;
  S.multi.clear(); S.sel = id; flyTo(id); render(); setTimeout(() => pulse(id), 350);
}
function notify(title, body) {
  if ('Notification' in window && Notification.permission === 'granted' && (document.hidden || localStorage.remind === '1')) {
    try { new Notification(title, { body, tag: title + body }); return; } catch {}
  }
  toast(`${title}: ${body}`);
}

/* ---------- board updates: mentions, focus room, pending jumps ---------- */

let seenComments = new Set(), seenFor = '';
function afterBoard(prev, first) {
  const b = S.board;
  const all = (S.full || b).cards.flatMap( // every page, not only the open one
    c => (c.comments || []).map(cm => [c, cm]));
  if (first || seenFor !== S.canvas) {
    seenComments = new Set(all.map(([, cm]) => cm.id)); seenFor = S.canvas;
  } else {
    for (const [c, cm] of all) {
      if (seenComments.has(cm.id)) continue;
      seenComments.add(cm.id);
      if (cm.who !== S.name && namesMe(cm.text)) {
        notify(`${cm.who} senden bahsetti`, `“${cm.text.slice(0, 90)}” · ${c.title}`);
      }
    }
  }
  if (prev && !first) {
    for (const [id, p] of Object.entries(b.people)) {
      const was = prev.people?.[id];
      if (id !== S.me && p.focus && !was?.focus && !(p.key && p.key === b.people[S.me]?.key)) toast(`🎧 ${p.name} odaklanmaya başladı: ${p.focus}`);
    }
  }
  if (S.placeFrom) placeSteps();
  if (S.pendingFly && card(S.pendingFly)) { const id = S.pendingFly; S.pendingFly = null; setTimeout(() => goCard(id), 120); }
  if (first) setTimeout(weeklySummary, 1200);
}

/* ---------- body doubling: share what you focus on ---------- */

const shareOn = () => localStorage.shareFocus !== '0';
function focusTask() {
  if (S.focus) return card(S.board.route[S.focus.i])?.title;
  if (S.nowPick && card(S.nowPick) && !card(S.nowPick).finished) return card(S.nowPick).title;
  return T.label && !/^Odak zamanlayıcı$/.test(T.label) ? T.label : 'Odaklanıyor';
}
function focusShareSync() {
  if (!S.board || !S.me) return;
  const mine = S.board.people[S.me];
  if (T.end && shareOn() && !/^Mola/.test(T.label)) send({ type: 'focusShare', name: focusTask() || '', index: Math.max(1, Math.ceil(timerLeft() / 60)) });
  else if (mine?.focus) send({ type: 'focusStop' });
}
function focusers() {
  const now = Date.now();
  return persons().filter(([, p]) => p.focus && p.until > now).map(([id, p]) => ({ id, ...p, left: Math.ceil((p.until - now) / 60000) }));
}
function joinFocus(p) {
  timerSet(Math.max(5, p.left), `Birlikte odak · ${p.name}`, true);
  toast(`${p.name} ile birlikte odaklanıyorsun 🎧 ${p.left} dk`);
}

/* ---------- streaks and small rewards ---------- */

function streak() {
  const w = myWins(); let n = 0, d = new Date();
  if (!w[dayKey(d)]) d = addDays(d, -1); // today may still come
  while (w[dayKey(d)]) { n++; d = addDays(d, -1); }
  return n;
}
function weekStart(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
function weekTotal(start) { const w = myWins(); let n = 0; for (let i = 0; i < 7; i++) n += w[dayKey(addDays(start, i))] || 0; return n; }
function weeklySummary() {
  if (!S.board || !S.name) return;
  const thisWeek = dayKey(weekStart());
  if (localStorage.weekShown === thisWeek || !focusOn()) return;
  const last = weekTotal(addDays(weekStart(), -7));
  localStorage.weekShown = thisWeek;
  if (!last) return;
  modal(`<h2>Geçen hafta ${last} iş bitirdin 🎉</h2><p>Ceza yok, sadece kutlama. ${streak() > 1 ? `Şu an ${streak()} günlük serin var 🔥` : 'Bu hafta da küçük adımlarla devam.'}</p>
    <div class="mFoot"><span class="grow"></span><button class="primary" data-close>Teşekkürler</button></div>`);
  confetti(90);
}
// A short cheer when the first thing of the day is done.
let winsToday = null;
function cheerWins() {
  const n = myWins()[today()] || 0;
  if (winsToday !== null && n > winsToday && focusOn()) {
    if (n === 1) toast(streak() > 1 ? `Bugünün ilk işi ✓ · ${streak()} günlük seri 🔥` : 'Bugünün ilk işi ✓ Harika başlangıç');
    else if (n % 5 === 0) { toast(`Bugün ${n} iş bitti! 🌟`); confetti(70); }
  }
  winsToday = n;
}

/* ---------- Today panel ---------- */

function todayItems() {
  const t = today(), out = [];
  if (!S.board) return out;
  for (const c of S.board.cards) {
    if (c.hidden) continue;
    if (c.due && plainCard(c) && c.due <= t) out.push({ kind: 'due', c, late: c.due < t, done: c.finished });
    if (c.kind === 'calendar') for (const it of c.cal || []) if (it.date === t) out.push({ kind: 'cal', c, it, done: it.done });
  }
  S.board.route.forEach((id, i) => { const c = card(id); if (c && !out.some(x => x.c === c && x.kind === 'due')) out.push({ kind: 'route', c, i, done: c.finished }); });
  return out;
}
function renderToday() {
  const pop = $('#todayPop'), items = todayItems();
  const d = new Date(), wk = weekStart(), w = myWins();
  const dues = items.filter(x => x.kind === 'due'), cals = items.filter(x => x.kind === 'cal').sort((a, b) => (a.it.time || '99').localeCompare(b.it.time || '99')), route = items.filter(x => x.kind === 'route');
  const row = (x, label, sub) => `<div class="tdRow${x.done ? ' done' : ''}"><button class="tdChk" data-td="${x.kind}" data-id="${x.c.id}" ${x.it ? `data-item="${x.it.id}"` : ''} aria-label="Tamamlandı">${x.done ? I.check : ''}</button>
      <button class="tdText" data-go="${x.c.id}"><b>${esc(label)}</b>${sub ? `<small>${sub}</small>` : ''}</button></div>`;
  const fs = focusers();
  const days = [...Array(7)].map((_, i) => { const k = dayKey(addDays(wk, i)); return `<span class="wkDay${k === today() ? ' today' : ''}${w[k] ? ' won' : ''}" title="${esc(longDate(k))}: ${w[k] || 0} iş"><i>${w[k] ? '✓' : ''}</i>${addDays(wk, i).toLocaleDateString(LOCALE, { weekday: 'narrow' })}</span>`; }).join('');
  pop.innerHTML = `<div class="tpHead"><b>Bugün</b><small>${esc(longDate(today()))}</small><button class="icon" data-td="close" aria-label="Kapat">${I.x}</button></div>
    <div class="tdStreak"><div><b>${streak() ? `🔥 ${streak()} gün` : '🌱 Yeni başlangıç'}</b><small>${w[today()] ? `bugün ${w[today()]} iş bitti` : 'bugün henüz bir şey bitmedi, sorun değil'} · bu hafta ${weekTotal(wk)}</small></div><div class="wk">${days}</div></div>
    ${!items.length ? '<div class="tdEmpty">Bugün için tarihli iş ya da rota yok. <button data-td="now" class="link">Şimdi ne yapayım?</button></div>' : ''}
    ${dues.length ? `<div class="tdSec">Son tarih</div>${dues.map(x => row(x, x.c.title, x.late ? '<em class="late">gecikti · ' + esc(shortDate(x.c.due)) + '</em>' : 'bugün son gün')).join('')}` : ''}
    ${cals.length ? `<div class="tdSec">Takvimde bugün</div>${cals.map(x => row(x, (x.it.time ? x.it.time + ' ' : '') + x.it.text, esc(x.c.title))).join('')}` : ''}
    ${route.length ? `<div class="tdSec">Odak rotası</div>${route.map(x => row(x, x.c.title, `${x.i + 1}. adım${x.c.minutes ? ' · ' + x.c.minutes + ' dk' : ''}`)).join('')}` : ''}
    <div class="tdSec">Odak odası</div>
    ${fs.length ? fs.map(p => `<div class="tdRow"><span class="peer${p.id === S.me ? ' me' : ''}" style="background:${PEER_COLORS[p.color % 8]}">${esc(initials(p.name))}</span><span class="tdText"><b>${esc(p.name)}${p.id === S.me ? ' (sen)' : ''}</b><small>🎧 ${esc(p.focus)} · ${p.left} dk kaldı</small></span>${p.id === S.me ? '' : `<button class="mini" data-join="${p.id}">Ben de</button>`}</div>`).join('')
      : '<div class="tdEmpty">Şu an kimse odaklanmıyor. Zamanlayıcıyı başlatınca burada görünürsün; yalnız çalışmak zor geliyorsa birlikte odaklanın.</div>'}
    <div class="tdFoot">${'Notification' in window && Notification.permission !== 'granted' ? '<button data-td="remind">🔔 Nazik hatırlatmaları aç</button>' : `<label><input type="checkbox" id="remindIn" ${localStorage.remind !== '0' ? 'checked' : ''}> 🔔 Hatırlatmalar</label>`}
      <label><input type="checkbox" id="shareIn" ${shareOn() ? 'checked' : ''}> 🎧 Odağımı paylaş</label></div>`;
}
function toggleToday(open = $('#todayPop').hidden) {
  const pop = $('#todayPop'); pop.hidden = !open;
  $('#todayBtn').classList.toggle('on', open);
  if (open) renderToday();
}
$('#todayBtn').onclick = () => toggleToday();
$('#todayPop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.td === 'close') return toggleToday(false);
  if (b.dataset.td === 'now') { toggleToday(false); return whatNow(); }
  if (b.dataset.td === 'remind') { Notification.requestPermission().then(p => { localStorage.remind = p === 'granted' ? '1' : '0'; if (p === 'granted' && S.user) pushStart(true); toast(p === 'granted' ? 'Hatırlatmalar açık 🔔' : 'Bildirim izni verilmedi; hatırlatmalar sayfada görünür'); renderToday(); }); return; }
  if (b.dataset.join) { const p = focusers().find(x => x.id === b.dataset.join); if (p) joinFocus(p); return; }
  if (b.dataset.go) { goCard(b.dataset.go); return; }
  if (b.dataset.td && b.dataset.id) {
    const c = card(b.dataset.id); if (!c) return;
    const r = b.getBoundingClientRect();
    if (b.dataset.td === 'cal') { const it = c.cal.find(x => x.id === b.dataset.item); send({ type: 'calDone', id: c.id, item: b.dataset.item }); if (it && !it.done) burst(r.x + 9, r.y + 9); }
    else { if (c.owner && c.owner !== S.me) return toast('Bu kart şu an düzenleniyor'); send({ type: 'finish', id: c.id }); if (!c.finished) burst(r.x + 9, r.y + 9); }
  }
});
$('#todayPop').addEventListener('change', e => {
  if (e.target.id === 'remindIn') localStorage.remind = e.target.checked ? '1' : '0';
  if (e.target.id === 'shareIn') { localStorage.shareFocus = e.target.checked ? '1' : '0'; focusShareSync(); }
});
addEventListener('pointerdown', e => {
  if (!$('#todayPop').hidden && !e.target.closest('#todayPop, #todayBtn')) toggleToday(false);
  if (!$('#commentPop').hidden && !e.target.closest('#commentPop, [data-c="comment"], [data-comments]')) closeComments();
}, true);

/* ---------- "What should I do now?" ---------- */

const ENERGY_PICK = [['1', '🪫', 'Düşük'], ['2', '🙂', 'Orta'], ['3', '⚡', 'Yüksek']];
const TIME_PICK = [['15', '15 dk'], ['30', '30 dk'], ['60', '1 saat'], ['120', '2+ saat']];
function whatNow() {
  if (!S.board) return;
  $('#modalBox').classList.remove('low');
  const pick = { e: localStorage.nowE || '2', t: localStorage.nowT || '30' };
  modal(`<h2>Şimdi ne yapayım? ✨</h2><p>İki soru, tek iş. Karar vermek yorucuysa bırak ben seçeyim.</p>
    <div class="nowQ"><span>Enerjin nasıl?</span><div class="seg" data-q="e">${ENERGY_PICK.map(([v, i, l]) => `<button data-v="${v}" class="${pick.e === v ? 'on' : ''}">${i} ${l}</button>`).join('')}</div></div>
    <div class="nowQ"><span>Ne kadar vaktin var?</span><div class="seg" data-q="t">${TIME_PICK.map(([v, l]) => `<button data-v="${v}" class="${pick.t === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
    <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="pick">Bir iş seç</button></div>`, act => {
    if (act !== 'pick') return;
    const e = $('#modalBox .seg[data-q="e"] .on')?.dataset.v || pick.e, t = $('#modalBox .seg[data-q="t"] .on')?.dataset.v || pick.t;
    localStorage.nowE = e; localStorage.nowT = t;
    setTimeout(() => suggest(+e, +t, []), 0);
  });
  $('#modalBox').addEventListener('click', ev => { const b = ev.target.closest('.seg button'); if (!b) return; $$('button', b.parentNode).forEach(x => x.classList.toggle('on', x === b)); });
}
function estimate(c) {
  if (c.minutes) return c.minutes;
  if (c.tasks) { const left = lines(c).filter((_, i) => !c.done[i]).length; return Math.max(10, left * 10); }
  if (c.kind === 'doc') return (c.blocks || []).filter(b => b.t === 'todo' && !b.done).length * 10 || 25;
  return 20;
}
function suggest(energy, time, skip) {
  const t = today(), tomorrow = dayKey(addDays(new Date(), 1));
  const scored = S.board.cards.filter(c => plainCard(c) && !c.finished && !c.hidden && !skip.includes(c.id) && !(c.tasks && lines(c).length && lines(c).every((_, i) => c.done[i]))).map(c => {
    const e = c.energy || 2, m = estimate(c), why = [];
    let s = Math.random() * 0.6;
    if (e <= energy) { s += 2 + (e === energy ? 0.5 : 0); why.push(`${'⚡'.repeat(e)} ${ENERGY[e].toLocaleLowerCase('tr')} enerji`); } else s -= 4;
    if (m <= time) { s += 2 + (m >= time * 0.4 ? 1 : 0); why.push(`≈ ${m} dk`); } else { s -= 2; why.push(`≈ ${m} dk (ilk ${time} dakikasını yap)`); }
    if (c.due && c.due < t) { s += 4; why.push('📅 gecikmiş'); } else if (c.due === t) { s += 3; why.push('📅 bugün son gün'); } else if (c.due === tomorrow) { s += 1; why.push('📅 yarın'); }
    const ri = S.board.route.indexOf(c.id);
    if (ri >= 0) { s += 2.5 - ri * 0.2; why.push(`rotada ${ri + 1}. adım`); }
    const votes = S.board.vote ? S.board.vote.marks.filter(v => v.card === c.id).length : 0;
    s += ((c.stamps || []).length + votes) * 0.4;
    return { c, s, why, m };
  }).sort((a, b) => b.s - a.s);
  if (!scored.length) {
    modal(`<h2>Panoda bekleyen iş yok 🌿</h2><p>${skip.length ? 'Hepsini geçtin. Belki şimdi mola zamanıdır.' : 'Önce kafandakileri boşaltalım mı? Sonra ben seçerim.'}</p>
      <div class="mFoot"><span class="grow"></span><button data-close>Kapat</button><button class="primary" data-act="dump">Beyin boşaltma</button></div>`, a => { if (a === 'dump') brainDump(); });
    return;
  }
  const { c, why, m } = scored[0];
  goCard(c.id);
  modal(`<div class="nowPick"><small>Şu an için tek iş</small><h2>${esc(c.title)}</h2><div class="chips">${why.map(w => `<span class="chip">${esc(w)}</span>`).join('')}</div>
      <p>${m > time ? `Bitirmek zorunda değilsin: sadece ${time} dakika ilgilen.` : 'Başka hiçbir şeye bakma. Sadece bu.'}</p></div>
    <div class="mFoot"><button data-act="split">✂ Parçala</button><button data-act="other">Başka bir tane</button><span class="grow"></span><button class="primary" data-act="go">▶ ${Math.min(m, time)} dk başla</button></div>`, a => {
    if (a === 'other') setTimeout(() => suggest(energy, time, [...skip, c.id]), 0);
    if (a === 'split') setTimeout(() => breakDown(c), 0);
    if (a === 'go') { S.nowPick = c.id; timerSet(Math.min(m, time), c.title, true); pulse(c.id); toast('Başladın 💪 Bitince karttaki ✓ ile işaretle'); }
  });
  $('#modalBox').classList.add('low');
}
$('#nowBtn').onclick = whatNow;

/* ---------- break a big job into small steps ---------- */

const TEMPLATES = {
  'Genel': ['Gerekenleri topla', 'İlk 5 dakikalık adımı yap', 'Ana kısmı yap', 'Kontrol et', 'Bitir ve işaretle'],
  'Yazı / rapor': ['Dosyayı aç, başlığı yaz', 'Ana fikirleri madde madde yaz', 'Kusurlu bir ilk taslak yaz', 'Bir kez oku ve düzelt', 'Gönder ya da kaydet'],
  'Temizlik / düzen': ['Bir torba ya da kutu al', 'Çöpleri topla', 'Yerine ait olanları yerleştir', 'Yüzeyleri sil', '5 dakika mola ver'],
  'E-posta / yazışma': ['Gelen kutusunu aç', 'En eski 5 iletiyi oku', 'Kısa yanıtları hemen gönder', 'Uzun olanlar için not al', 'Kalanları arşivle'],
  'Proje': ['Hedefi tek cümleyle yaz', 'Bitmiş halini tarif et', 'İlk 3 adımı listele', 'İlk adıma 15 dk ayır', 'Kime ne soracağını yaz'],
  'Alışveriş / iş takibi': ['Listeyi yaz', 'Nereden alınacağını seç', 'Bütçeyi kontrol et', 'Siparişi ver ya da çık', 'Fişi / takip no’yu kaydet'],
};
function breakDown(c) {
  if (!c) return;
  const start = c.tasks ? lines(c).filter((_, i) => !c.done[i]) : [];
  const rows = n => [...Array(n)].map((_, i) => `<div class="bdRow"><span>${i + 1}</span><input class="bdIn" maxlength="200" value="${esc(start[i] || '')}" placeholder="${i ? 'Sonraki küçük adım' : 'İlk adım: çok küçük olsun (örn. dosyayı aç)'}" aria-label="Adım ${i + 1}"></div>`).join('');
  modal(`<h2>✂ Küçük adımlara böl</h2><p>“${esc(c.title)}” · Her adım 5–15 dakikalık olsun. Yanına bağlı bir görev listesi açılır.</p>
    <div class="bdTpl">${Object.keys(TEMPLATES).map(k => `<button data-tpl="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    <div class="bdRows">${rows(Math.max(5, Math.min(12, start.length)))}</div>
    <button class="addTask" id="bdMore">${I.plus}Adım ekle</button>
    <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep>Adımları oluştur</button></div>`, a => {
    if (a !== 'ok') return;
    const ls = $$('#modalBox .bdIn').map(i => i.value.trim()).filter(Boolean);
    if (ls.length < 2) { toast('En az 2 adım yaz ya da bir kalıp seç'); return false; }
    send({ type: 'breakdown', id: c.id, lines: ls }); S.placeFrom = { id: c.id, at: Date.now(), known: new Set(S.board.cards.map(x => x.id)) };
    toast(`${ls.length} küçük adım hazır, kartın yanında ✨`);
  });
  const box = $('#modalBox');
  box.onclick = e => { // the box outlives this window: one handler, replaced each time
    const t = e.target.closest('[data-tpl]');
    if (t) { const ins = $$('.bdIn', box); TEMPLATES[t.dataset.tpl].forEach((v, i) => { if (ins[i]) ins[i].value = tr(v); }); $$('[data-tpl]', box).forEach(b => b.classList.toggle('on', b === t)); }
    if (e.target.closest('#bdMore')) { const n = $$('.bdIn', box).length; if (n < 12) { $('.bdRows', box).insertAdjacentHTML('beforeend', rows(n + 1).split('<div class="bdRow">').slice(-1).map(x => '<div class="bdRow">' + x).join('')); $$('.bdIn', box).at(-1).focus(); } }
  };
  box.onkeydown = e => { if (e.key === 'Enter' && e.target.classList.contains('bdIn')) { e.preventDefault(); const ins = $$('.bdIn', box), i = ins.indexOf(e.target); (ins[i + 1] || $('[data-act="ok"]', box)).focus(); } };
  $('.bdIn', box).focus();
}

// Put the new steps list in an empty spot beside its card.
function placeSteps() {
  const P = S.placeFrom; if (Date.now() - P.at > 5000) { S.placeFrom = null; return; }
  const n = S.board.cards.find(c => !P.known.has(c.id) && S.board.links.some(l => l.from === P.id && l.to === c.id));
  if (!n) return;
  S.placeFrom = null;
  const src = rectOf(card(P.id)), me = { w: 260, h: 240 };
  const hits = (x, y) => S.board.cards.some(c => c !== n && !c.hidden && c.kind !== 'section' && (() => { const r = rectOf(c); return x < r.x + r.w + 24 && x + me.w + 24 > r.x && y < r.y + r.h + 24 && y + me.h + 24 > r.y; })());
  let best = null;
  for (let ring = 0; ring < 30 && !best; ring++) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1], [0, -1], [-1, 0]]) {
    const x = Math.round(src.x + dx * (src.w + 60 + ring * 60) * (dx ? 1 : 0)), y = Math.round(src.y + dy * (src.h + 60 + ring * 60) * (dy ? 1 : 0));
    if (!hits(x, y)) { best = { x, y }; break; }
  }
  if (best) { send({ type: 'move', id: n.id, x: best.x, y: best.y }); setTimeout(() => goCard(n.id), 150); }
}

/* ---------- comments with @mentions ---------- */

let cmCard = null;
function openComments(c) {
  if (!c) return;
  cmCard = c.id; S.ctxPop = '';
  $('#commentPop').hidden = false;
  renderComments(true);
}
function closeComments() { cmCard = null; $('#commentPop').hidden = true; }
// Names are compared without case and accents, so "@ozy" finds "Özyaman"
const foldName = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');
// Who a text names with @: the whole name, or a first name only one person has.
// Gives [where the @ is, how long what follows it is, the person's name].
function mentionsIn(t) {
  if (!t.includes('@')) return [];
  const names = [...new Set([S.name, ...peopleNames()])].filter(Boolean).sort((a, b) => b.length - a.length), out = [];
  for (let i = t.indexOf('@'); i >= 0; i = t.indexOf('@', i + 1)) {
    if (i && /[\p{L}\d_.]/u.test(t[i - 1])) continue; // an e-mail address
    const rest = t.slice(i + 1), whole = names.find(n => foldName(rest.slice(0, n.length)) === foldName(n) && !/^[\p{L}\d_]/u.test(rest.slice(n.length)));
    if (whole) { out.push([i, whole.length, whole]); continue; }
    const w = (rest.match(/^[\p{L}\d_]+/u) || [])[0], hit = w ? names.filter(n => foldName(n.split(' ')[0]) === foldName(w)) : [];
    if (hit.length === 1) out.push([i, w.length, hit[0]]);
  }
  return out;
}
const namesMe = t => !!S.name && mentionsIn(t).some(m => m[2] === S.name);
function mentionHTML(t) {
  let out = '', at = 0;
  for (const [i, n, who] of mentionsIn(t)) { out += esc(t.slice(at, i)) + `<b class="mention${who === S.name ? ' me' : ''}">@${esc(t.slice(i + 1, i + 1 + n))}</b>`; at = i + 1 + n; }
  return out + esc(t.slice(at));
}
function peopleNames() {
  const s = new Set(Object.values(S.board?.people || {}).map(p => p.name));
  for (const c of S.board?.cards || []) { if (c.author) s.add(c.author); for (const cm of c.comments || []) s.add(cm.who); }
  for (const p of CH.people) s.add(p.name);
  s.delete(''); return [...s];
}
// Who can be named here: everyone with access, online or not, and guests who are here now
function mentionable(ch) {
  const by = new Map(CH.people.filter(p => !ch || !p.skip?.includes(ch)).map(p => [p.name, p])), kept = new Set(CH.people.map(p => p.name));
  for (const p of Object.values(S.board?.people || {})) if (!kept.has(p.name)) by.set(p.name, p);
  return [...by.values()];
}
function renderComments(focus) {
  const pop = $('#commentPop'), c = card(cmCard);
  if (!c) { closeComments(); return; }
  const list = c.comments || [];
  const key = JSON.stringify([c.id, list.map(x => [x.id, x.done])]), left = openCms(c), old = left ? list.filter(k => k.done) : [], may = list.length && can('comment');
  if (pop.dataset.key !== key) {
    const draft = $('#cmIn', pop)?.value || '';
    pop.dataset.key = key;
    pop.innerHTML = `<div class="tpHead"><b>Yorumlar</b><small>${esc(c.title)}</small>${may ? `<button class="cmDone" data-cm="${left ? 'done' : 'undone'}">${left ? '✓ Çözüldü' : 'Yeniden aç'}</button>` : ''}<button class="icon" data-cm="close" aria-label="Kapat">${I.x}</button></div>
      <div class="cmList">${old.length ? `<button class="cmOld" data-cm="old">${old.length} çözülen yorum</button>` : ''}${list.length && !left ? '<div class="cmOld">Bu konuşma çözüldü</div>' : ''}${list.length ? list.map(cm => `<div class="cmItem${cm.done && left ? ' old' : ''}"><span class="peer" style="background:${nameColor(cm.who)}">${esc(initials(cm.who))}</span>
        <div><div class="cmMeta"><b>${esc(cm.who)}</b><small>${esc(ago(cm.time))}</small>${cm.who === S.name ? `<button class="kx" data-cmdel="${cm.id}" title="Sil" aria-label="Yorumu sil">${I.x}</button>` : ''}</div><p>${mentionHTML(cm.text)}</p></div></div>`).join('') : '<div class="tdEmpty">Henüz yorum yok. Bir soru sor ya da @ ile birini an.</div>'}</div>
      <div class="cmSuggest" hidden></div>
      <div class="cmInput"><textarea id="cmIn" rows="2" maxlength="1000" placeholder="Yorum yaz… @ ile birini an" aria-label="Yorum"></textarea><button class="primary" data-cm="send">Gönder</button></div>`;
    $('#cmIn', pop).value = draft;
    const l = $('.cmList', pop); l.scrollTop = l.scrollHeight;
  }
  placeComments();
  if (focus) $('#cmIn', pop).focus();
}
function placeComments() {
  const pop = $('#commentPop'), c = card(cmCard); if (!c || pop.hidden) return;
  const r = rectOf(c);
  let x = S.view.x + (r.x + r.w) * S.view.z + 14, y = S.view.y + r.y * S.view.z;
  if (x + pop.offsetWidth > innerWidth - 8) x = Math.max(8, S.view.x + r.x * S.view.z - pop.offsetWidth - 14);
  pop.style.left = Math.min(Math.max(8, x), innerWidth - pop.offsetWidth - 8) + 'px';
  pop.style.top = Math.min(Math.max(64, y), innerHeight - pop.offsetHeight - 8) + 'px';
}
function sendComment() {
  const inp = $('#cmIn'), v = inp.value.trim(); if (!v || !cmCard) return;
  send({ type: 'comment', id: cmCard, name: v }); inp.value = ''; $('#commentPop .cmSuggest').hidden = true;
}
/* the list that opens while a name is typed after @, in comments and in chat */
function mentionQuery(inp) { const m = inp.value.slice(0, inp.selectionStart).match(/(?:^|[\s(])@([^@\n]{0,40})$/); return m ? m[1] : null; }
function mentionMatch(q, people) {
  const f = foldName(q), rank = n => { const x = foldName(n); return x.startsWith(f) ? 0 : f && x.includes(' ' + f) ? 1 : 2; };
  return people.filter(p => p.name && p.name !== S.name && rank(p.name) < 2).sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, LOCALE)).slice(0, 6);
}
function mentionList(inp, sug, people) {
  const q = mentionQuery(inp), list = q == null ? [] : mentionMatch(q, people);
  sug.hidden = !list.length;
  sug.innerHTML = list.map((p, i) => `<button type="button" role="option" data-mention="${esc(p.name)}" class="${i ? '' : 'on'}" aria-selected="${!i}"><span class="peer" style="background:${nameColor(p.name)}">${peerFace(p)}</span><span data-user>${esc(p.name)}</span></button>`).join('');
}
function mentionPut(inp, sug, n) {
  const at = inp.selectionStart, before = inp.value.slice(0, at).replace(/@[^@\n]*$/, () => '@' + n + ' ');
  inp.value = before + inp.value.slice(at).replace(/^ /, ''); inp.setSelectionRange(before.length, before.length); inp.focus(); sug.hidden = true;
}
// Enter and Tab take the marked name, the arrows move the mark, Esc closes the list
function mentionKey(e, inp, sug) {
  if (sug.hidden || e.isComposing) return false;
  const bs = $$('button', sug), i = Math.max(0, bs.findIndex(b => b.classList.contains('on')));
  if (e.key === 'Enter' || e.key === 'Tab') mentionPut(inp, sug, bs[i].dataset.mention);
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const to = (i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length; bs.forEach((b, k) => { b.classList.toggle('on', k === to); b.setAttribute('aria-selected', k === to); }); }
  else if (e.key === 'Escape') sug.hidden = true;
  else return false;
  e.preventDefault(); e.stopPropagation(); return true;
}
$('#commentPop').addEventListener('input', e => {
  if (e.target.id !== 'cmIn') return;
  mentionList(e.target, $('#commentPop .cmSuggest'), mentionable());
});
$('#commentPop').addEventListener('keydown', e => {
  if (e.target.id !== 'cmIn') return;
  if (mentionKey(e, e.target, $('#commentPop .cmSuggest'))) return;
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendComment(); }
  if (e.key === 'Escape') { e.stopPropagation(); closeComments(); }
});
$('#commentPop').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.cm === 'close') closeComments();
  if (b.dataset.cm === 'send') sendComment();
  if (b.dataset.cm === 'old') { b.closest('.cmList').classList.add('all'); b.remove(); }
  if (b.dataset.cm === 'undone') send({ type: 'resolve', id: cmCard, index: 0 });
  if (b.dataset.cm === 'done') { send({ type: 'resolve', id: cmCard, index: 1 }); closeComments(); toast('Yorum çözüldü'); }
  if (b.dataset.mention) mentionPut($('#cmIn'), $('#commentPop .cmSuggest'), b.dataset.mention);
  if (b.dataset.cmdel) send({ type: 'uncomment', id: cmCard, item: b.dataset.cmdel });
});
$('#commentPop').addEventListener('pointerdown', e => e.stopPropagation());

/* ---------- multi-select: box, shift-click, move, color, finish, delete ---------- */

function toggleMulti(id) {
  if (S.sel && !S.multi.size) S.multi.add(S.sel);
  S.multi.has(id) ? S.multi.delete(id) : S.multi.add(id);
  if (S.multi.size === 1) { S.sel = [...S.multi][0]; S.multi.clear(); } else S.sel = null;
  render();
}
function startBox(e) {
  S.box = { sx: e.clientX, sy: e.clientY, pid: e.pointerId, base: e.shiftKey ? new Set(S.multi) : new Set(), moved: false };
  if (!e.shiftKey) { S.multi.clear(); }
  stage.setPointerCapture(e.pointerId);
}
function boxMove(e) {
  const B = S.box;
  if (!B.moved && Math.hypot(e.clientX - B.sx, e.clientY - B.sy) < 4) return;
  B.moved = true;
  const x = Math.min(B.sx, e.clientX), y = Math.min(B.sy, e.clientY), w = Math.abs(e.clientX - B.sx), h = Math.abs(e.clientY - B.sy);
  Object.assign($('#boxSel').style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); $('#boxSel').hidden = false;
  const a = toWorld(x, y), b = toWorld(x + w, y + h), hit = new Set(B.base);
  for (const c of visible()) {
    const r = rectOf(c);
    const inside = r.x >= a.x && r.y >= a.y && r.x + r.w <= b.x && r.y + r.h <= b.y;
    const touch = r.x < b.x && r.x + r.w > a.x && r.y < b.y && r.y + r.h > a.y;
    if (c.kind === 'section' ? inside : touch) hit.add(c.id);
  }
  S.multi = hit; S.sel = null;
  for (const [id, el] of cardEls) el.classList.toggle('sel', hit.has(id));
  renderMulti();
}
function boxEnd() {
  const B = S.box; S.box = null; $('#boxSel').hidden = true;
  if (!B.moved) { S.multi.clear(); S.sel = null; S.selLink = null; render(); return; }
  if (S.multi.size === 1) { S.sel = [...S.multi][0]; S.multi.clear(); }
  render();
}
function startGroupDrag(e) {
  const ids = new Set(S.multi);
  for (const id of S.multi) { const c = card(id); if (c?.kind === 'section') sectionKids(c).forEach(k => ids.add(k.id)); }
  const items = [...ids].map(card).filter(c => c && !c.locked && !(c.owner && c.owner !== S.me)).map(c => { const r = rectOf(c); return { id: c.id, ox: r.x, oy: r.y, x: r.x, y: r.y }; });
  S.group = { sx: e.clientX, sy: e.clientY, pid: e.pointerId, items, moved: false, t: 0, box: boundsOf(items.map(i => ({ ...i, ...sizeOf(card(i.id)) }))) };
  snapStart(items.map(i => i.id));
}
function sendGroup() { const G = S.group; if (!G) return; G.t = performance.now(); send({ type: 'batch', col: 'move', id: 'group', moves: G.items.map(i => ({ id: i.id, x: i.x, y: i.y })) }); }
function groupMove(e) {
  const G = S.group; let dx = (e.clientX - G.sx) / S.view.z, dy = (e.clientY - G.sy) / S.view.z;
  if (!G.moved && Math.hypot(dx, dy) * S.view.z < 4) return;
  if (!G.moved) { try { stage.setPointerCapture(G.pid); } catch {} $('#multiBar').hidden = true; }
  G.moved = true;
  const s = snapTo({ ...G.box, x: G.box.x + dx, y: G.box.y + dy }, e); dx += s.x; dy += s.y;
  for (const it of G.items) {
    it.x = Math.round(it.ox + dx); it.y = Math.round(it.oy + dy);
    const el = cardEls.get(it.id); if (el) { el.style.left = it.x + 'px'; el.style.top = it.y + 'px'; }
    if (disp[it.id]) Object.assign(disp[it.id], { x: it.x, y: it.y, tx: it.x, ty: it.y });
  }
  renderLinks();
  const wait = SEND_MS - (performance.now() - G.t);
  if (wait <= 0) sendGroup(); else { clearTimeout(sendGroup.t); sendGroup.t = setTimeout(sendGroup, wait); }
}
function groupEnd() {
  const G = S.group; S.group = null; clearTimeout(sendGroup.t); snapEnd();
  if (!G.moved) { // a click on one of the selection: select just that one
    const id = G.items.length ? document.elementFromPoint(G.sx, G.sy)?.closest('.card')?.dataset.id : null;
    if (id) { S.multi.clear(); S.sel = id; }
    render(); return;
  }
  sendGroup.t = 0; G.t = 0;
  send({ type: 'batch', col: 'move', id: 'group', moves: G.items.map(i => ({ id: i.id, x: i.x, y: i.y })) });
  for (const it of G.items) { const c = card(it.id); if (c) { c.x = it.x; c.y = it.y; drop(c.id, c.x, c.y); lastPos[c.id] = { x: c.x, y: c.y, t: performance.now() }; } }
  render();
  flowAll(G.items.map(i => i.id));
}
function deleteMany() {
  const ids = [...S.multi].filter(id => { const c = card(id); return c && !c.locked && !(c.owner && c.owner !== S.me); });
  if (!ids.length) return toast('Seçilenler kilitli ya da düzenleniyor');
  const go = () => { send({ type: 'batch', col: 'delete', ids }); S.multi.clear(); render(); toast(`${ids.length} öğe silindi · ⌘Z ile geri al`); };
  ids.length > 3 ? confirmBox(`${ids.length} öğe silinsin mi?`, '⌘Z ile geri alabilirsin.', 'Sil', go) : go();
}
function renderMulti() {
  const bar = $('#multiBar');
  if (S.multi.size < 2 || S.group?.moved || S.box || S.editing) { bar.hidden = true; return; }
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity;
  for (const id of S.multi) { const c = card(id); if (!c) continue; const r = rectOf(c); x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y); x2 = Math.max(x2, r.x + r.w); }
  const key = [S.multi.size, S.multiPop].join();
  if (bar.dataset.key !== key) {
    bar.dataset.key = key;
    bar.innerHTML = `<span class="mbCount">${S.multi.size} öğe</span><span class="sep"></span>
      <button class="dotBtn" data-mb="colors" title="Renk"><i style="background:conic-gradient(var(--c0) 0 17%,var(--c1) 0 33%,var(--c2) 0 50%,var(--c3) 0 67%,var(--c4) 0 83%,var(--c5) 0)"></i></button>
      <button data-mb="align" title="Hizala ve dağıt">${ALIGN_I.left}</button>
      <button data-mb="wrap" title="Otomatik düzenli bölüme al (⇧A)">${FLOW_I.grid}</button><span class="sep"></span>
      <button data-mb="finish" title="Hepsini bitti olarak işaretle">${I.check}</button>
      <button data-mb="md" title="Markdown olarak kopyala">MD</button>
      <button data-mb="del" title="Sil (Delete)">${I.trash}</button><span class="sep"></span>
      <button data-mb="clear" title="Seçimi bırak (Esc)">${I.x}</button>
      ${S.multiPop === 'align' ? alignPop() : S.multiPop ? `<div class="ctxPop">${COLORS.map((n, i) => `<button data-mcolor="${i}" style="background:var(--c${i})" title="${n}" aria-label="${n}"></button>`).join('')}</div>` : ''}`;
  }
  bar.hidden = false;
  const sx = S.view.x + (x1 + x2) / 2 * S.view.z, sy = S.view.y + y1 * S.view.z - 16;
  bar.style.left = Math.min(innerWidth - bar.offsetWidth / 2 - 8, Math.max(bar.offsetWidth / 2 + 8, sx)) + 'px';
  bar.style.top = Math.max(bar.offsetHeight + 64, sy) + 'px';
}
$('#multiBar').addEventListener('pointerdown', e => e.stopPropagation());
$('#multiBar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const ids = [...S.multi];
  if (b.dataset.mcolor) { send({ type: 'batch', col: 'color', ids, color: +b.dataset.mcolor }); S.multiPop = false; renderMulti(); return; }
  const a = b.dataset.mb;
  if (b.dataset.align) { alignCards(ids, b.dataset.align); return; }
  if (a === 'colors' || a === 'align') { S.multiPop = S.multiPop === a ? false : a; renderMulti(); return; }
  if (a === 'wrap') { S.multiPop = false; wrapFlow(); return; }
  S.multiPop = false;
  if (a === 'finish') { send({ type: 'batch', col: 'finish', ids }); const r = b.getBoundingClientRect(); burst(r.x + 12, r.y); }
  if (a === 'del') deleteMany();
  if (a === 'md') copyMarkdown(ids.map(card).filter(Boolean));
  if (a === 'clear') { S.multi.clear(); render(); }
  renderMulti();
});

/* ---------- ⌘K: search everywhere and jump ---------- */

const ACTIONS = [
  ['Sohbet kanalları', '⇧D', () => openChat()], ['İmleçle sohbet', '/', () => startSay()],
  ['Şimdi ne yapayım?', 'W', () => whatNow()], ['Bugün paneli', 'J', () => toggleToday(true)], ['Yeni not', 'N', () => { const c = roomFor(CARD_W, CARD_H); createAt(c.x, c.y, false); }],
  ['Yeni görev listesi', 'T', () => { const c = roomFor(CARD_W, CARD_H); createAt(c.x, c.y, true); }], ['Belge', 'Y', () => newDoc()], ['Kanban', 'G', () => newKanban()], ['Takvim planlayıcı', 'P', () => newCalendar()],
  ['Bölüm çiz', 'U', () => setTool('section')], ['Beyin boşaltma', 'B', () => brainDump()], ['Odak rotasını başlat', 'O', () => startFocus()],
  ['Sunumu başlat', '⌥⇧P', () => startPresent()], ['Yeni sunum', '', () => addDeck()], ['Herkesi yanıma getir', '', () => gather()], ['YouTube videosu ekle', '', () => askEmbed('yt')], ['Spotify ekle', '', () => askEmbed('spotify')],
  ['PNG olarak indir', '', () => exportPNG()], ['PDF olarak kaydet (yazdır)', '', () => exportPNG(true)], ['Görevleri Markdown olarak kopyala', '', () => copyMarkdown()],
  ['Geçmiş: önceki haline dön', '', () => historyModal()], ['Hesap ve davetler', '', () => accountModal()], ['Kısayollar', '?', () => showHelp()],
];
// Canvases and pages by name, the best match first: a name that starts with
// what was typed, then one with a word that does, then one that holds it.
const plainName = s => s.toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
function findPlaces(q) {
  const p = plainName(q); if (!p) return [];
  const score = n => { n = plainName(n); return n.startsWith(p) ? 0 : n.includes(' ' + p) ? 1 : n.includes(p) ? 2 : -1; };
  const out = [];
  for (const c of S.canvases || []) {
    const here = c.id === S.canvas, at = score(c.name);
    if (at >= 0 && !here) out.push({ at, icon: I.grid, title: c.name, sub: esc(tr('Canvas')), fn: () => switchCanvas(c.id), id: 'go:' + c.id });
    if (here ? S.board : c.pages?.length) for (const g of pagesIn(c)) {
      const at = here && g.id === curPage() ? -1 : score(g.name);
      if (at >= 0) out.push({ at: at + .5, icon: pageIcon(g), title: g.name, sub: here ? 'Bu canvas' : esc(c.name), fn: () => goPage(c.id, g.id), id: 'go:' + c.id + '/' + g.id });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, 6);
}
function openSearch() {
  modal(`<div class="cmdk"><input id="ckIn" placeholder="Canvas, sayfa ya da kart ara, ya da komut yaz…" autocomplete="off" aria-label="Ara"><div class="ckList" id="ckList"></div><div class="ckHint">↑↓ seç · Enter git · Esc kapat</div></div>`);
  $('#modalBox').classList.add('wide');
  const inp = $('#ckIn'); let sel = 0, rows = [], seq = 0;
  const draw = () => {
    $('#ckList').innerHTML = rows.length ? rows.map((r, i) => `<button class="ckRow${i === sel ? ' on' : ''}" data-i="${i}"><span class="ckIco">${r.icon}</span><span class="ckText"><b>${esc(r.title)}</b>${r.sub ? `<small>${r.sub}</small>` : ''}</span>${r.key ? `<kbd>${r.key}</kbd>` : ''}</button>`).join('') : '<div class="tdEmpty">Sonuç yok</div>';
    $('#ckList .on')?.scrollIntoView({ block: 'nearest' });
  };
  const local = q => {
    const ql = q.toLocaleLowerCase('tr');
    const acts = ACTIONS.filter(([t]) => !q || (t + ' ' + tr(t)).toLocaleLowerCase('tr').includes(ql)).map(([t, k, fn]) => ({ icon: '⌘', title: t, key: esc(keyFor(k, t)), fn }));
    const cards = !q ? [] : (S.board?.cards || []).filter(c => [c.title, c.body].join(' ').toLocaleLowerCase('tr').includes(ql)).slice(0, 8).map(c => ({ icon: c.kind === 'doc' ? '📄' : c.cols ? '▥' : c.kind === 'calendar' ? '📅' : c.kind === 'section' ? '⬚' : c.image ? '🖼' : c.tasks ? '☑' : '▪', title: c.title, sub: 'Bu canvas', fn: () => goCard(c.id), id: c.id }));
    return [...findPlaces(q), ...cards, ...acts.slice(0, q ? 5 : ACTIONS.length)];
  };
  const run = async () => {
    const q = inp.value.trim(), my = ++seq;
    rows = local(q); sel = 0; draw();
    if (q.length < 2) return;
    const r = await fetch('/api/search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ q, tokens: { ...tokens(), [S.canvas]: token(S.canvas) } }) }).then(r => r.json()).catch(() => ({ hits: [] }));
    if (my !== seq) return;
    const have = new Set(rows.map(r => r.id));
    const remote = (r.hits || []).filter(h => !have.has(h.id)).map(h => ({ icon: h.canvas === S.canvas ? '▪' : '↗', title: h.title, sub: `${esc(h.name)} · ${esc(h.text)}`, fn: () => goCard(h.id, h.canvas), id: h.id }));
    const acts = rows.filter(r => !r.id), found = rows.filter(r => r.id);
    rows = [...found, ...remote, ...acts]; draw();
  };
  let t = 0;
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { t = 0; run(); }, 140); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % Math.max(1, rows.length); draw(); }
    if (e.key === 'Enter' && t) { clearTimeout(t); t = 0; rows = local(inp.value.trim()); sel = 0; seq++; } // typed and sent at once: what stands there now
    if (e.key === 'Enter' && rows[sel]) { e.preventDefault(); const r = rows[sel]; closeModal(); $('#modalBox').classList.remove('wide'); setTimeout(r.fn, 0); }
  });
  $('#ckList').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const r = rows[+b.dataset.i]; closeModal(); $('#modalBox').classList.remove('wide'); setTimeout(r.fn, 0); });
  run(); inp.focus();
}
$('#searchBtn').onclick = openSearch;
new MutationObserver(() => { if ($('#modal').hidden) $('#modalBox').classList.remove('wide', 'low'); }).observe($('#modal'), { attributes: true, attributeFilter: ['hidden'] });

/* ---------- export: PNG, PDF, Markdown ---------- */

async function toDataURL(url) {
  try { const b = await fetch(url).then(r => r.blob()); return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(b); }); } catch { return url; }
}
async function exportPNG(print) {
  const cs = visible(); if (!cs.length) return toast('Canvas boş');
  toast(print ? 'PDF hazırlanıyor…' : 'Resim hazırlanıyor…');
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const c of cs) { const r = rectOf(c); x1 = Math.min(x1, r.x); y1 = Math.min(y1, r.y - (c.kind === 'section' ? 36 : 0)); x2 = Math.max(x2, r.x + r.w); y2 = Math.max(y2, r.y + r.h + 20); }
  const pad = 48, W = Math.ceil(x2 - x1 + pad * 2), H = Math.ceil(y2 - y1 + pad * 2);
  const css = await fetch('/static/app.css').then(r => r.text());
  const root = getComputedStyle(document.documentElement), wrap = document.createElement('div');
  for (const v of new Set(css.match(/--[\w-]+(?=\s*:)/g))) wrap.style.setProperty(v, root.getPropertyValue(v));
  Object.assign(wrap.style, { width: W + 'px', height: H + 'px', position: 'relative', overflow: 'hidden', background: root.getPropertyValue('--bg') || '#fff', color: root.getPropertyValue('--txt'), font: getComputedStyle(document.body).font });
  const w = $('#world').cloneNode(true);
  w.style.transform = `translate(${pad - x1}px, ${pad - y1}px)`;
  w.querySelectorAll('.card').forEach(el => { el.classList.remove('sel', 'lifted', 'pulse'); el.querySelectorAll('.handle').forEach(h => h.remove()); });
  w.querySelectorAll('.emBody').forEach(b => { if (!b.querySelector('img')) b.innerHTML = `<p class="emStill">${esc(b.closest('.card').querySelector('.emBar b')?.textContent || '')}</p>`; }); // a player can not be drawn
  for (const img of w.querySelectorAll('img')) img.setAttribute('src', await toDataURL(img.src));
  wrap.append(w);
  const html = new XMLSerializer().serializeToString(wrap);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" data-theme="${document.documentElement.dataset.theme}"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')} *{animation:none!important;transition:none!important}</style>${html}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  try { await img.decode(); } catch { return toast('Resim oluşturulamadı'); }
  const scale = Math.min(2, 8000 / Math.max(W, H)), cv = document.createElement('canvas');
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
  const g = cv.getContext('2d'); g.scale(scale, scale); g.drawImage(img, 0, 0);
  const name = (current()?.name || 'canvas').replace(/[^\p{L}\d -]/gu, '').trim() || 'canvas';
  let url;
  try { url = cv.toDataURL('image/png'); } catch { // a browser that taints SVG drawings: give the SVG itself
    const a = document.createElement('a'); a.href = img.src; a.download = name + '.svg'; a.click(); return toast('SVG olarak indirildi');
  }
  if (print) {
    const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; document.body.append(f);
    f.contentDocument.write(`<!doctype html><title>${esc(name)}</title><style>@page{size:${W > H ? 'landscape' : 'portrait'};margin:10mm}html,body{margin:0}img{width:100%;height:auto;display:block}</style><img src="${url}">`);
    f.contentDocument.close();
    setTimeout(() => { f.contentWindow.focus(); f.contentWindow.print(); setTimeout(() => f.remove(), 2000); }, 300);
    return;
  }
  const a = document.createElement('a'); a.href = url; a.download = name + '.png'; a.click();
  toast('PNG indirildi 🖼');
}
function blocksMD(blocks) {
  let n = 0;
  return (blocks || []).map(b => {
    n = b.t === 'ol' ? n + 1 : 0;
    const t = b.text || '';
    return { h1: '## ' + t, h2: '### ' + t, h3: '#### ' + t, ul: '- ' + t, ol: `${n}. ${t}`, todo: `- [${b.done ? 'x' : ' '}] ${t}`, quote: '> ' + t, code: '```\n' + t + '\n```', hr: '---',
      table: (b.rows || []).map((r, i) => '| ' + r.join(' | ') + ' |' + (i ? '' : '\n|' + r.map(() => ' --- |').join(''))).join('\n') }[b.t] ?? t;
  }).join('\n');
}
function copyMarkdown(list) {
  const cs = (list || visible()).filter(c => c.kind !== 'section' && !c.image);
  const out = [`# ${current()?.name || 'Canvas'}`, ''];
  for (const c of cs) {
    if (c.cols) { out.push(`## ${c.title}`); for (const col of c.cols) { out.push(`### ${col.name}`); col.items.forEach(it => out.push(`- ${it.text}`)); } }
    else if (c.kind === 'code') out.push('```', c.body, '```', '');
    else if (c.kind === 'link' || c.kind === 'embed') out.push(`- [${c.title}](${c.body})`, '');
    else if (c.file) out.push(`- [${c.title}](${location.origin}${c.file}?dl=1)`, '');
    else if (c.kind === 'mermaid') out.push(`## ${c.title}`, '```mermaid', c.body, '```', '');
    else if (c.kind === 'calendar') { out.push(`## ${c.title}`); [...c.cal].sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || ''))).forEach(it => out.push(`- [${it.done ? 'x' : ' '}] ${it.date}${it.time ? ' ' + it.time : ''} ${it.text}`)); }
    else if (c.kind === 'doc') { out.push(`## ${c.title}`, blocksMD(c.blocks)); }
    else if (c.tasks) { out.push(`## ${c.finished ? '~~' + c.title + '~~' : c.title}${c.due ? ` (📅 ${c.due})` : ''}`); lines(c).forEach((l, i) => out.push(`- [${c.done[i] ? 'x' : ' '}] ${l}`)); }
    else out.push(`- [${c.finished ? 'x' : ' '}] **${c.title}**${c.body ? ' — ' + c.body.replace(/\n+/g, ' ') : ''}${c.due ? ` (📅 ${c.due})` : ''}`);
    out.push('');
  }
  navigator.clipboard?.writeText(out.join('\n').trim() + '\n').then(() => toast(`Markdown kopyalandı (${cs.length} öğe) 📋`), () => toast('Kopyalanamadı'));
}

/* ---------- history: put the canvas back as it was ---------- */

async function historyModal() {
  if (!can('history')) return toast(S.role === 'view' ? 'Bu canvası yalnızca görüntüleyebilirsin' : 'Rolün buna izin vermiyor');
  const r = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/history?token=${encodeURIComponent(token(S.canvas))}`).then(r => r.json()).catch(() => ({}));
  const items = r.items || [];
  const label = it => { const d = new Date(it.time), k = ymd(d), t = today(), y = dayKey(addDays(new Date(), -1)); return `${k === t ? 'Bugün' : k === y ? 'Dün' : shortDate(k)} ${hhmm(it.time)}`; };
  modal(`<h2>🕘 Geçmiş</h2><p>Her saat otomatik yedek alınır (48 saat tam, sonra günde bir, 30 gün). Bir yedeğe dönmeden önce şimdiki hali de yedeklenir; yani dönüş de geri alınabilir.</p>
    <div class="hList">${items.length ? items.map(it => `<div class="hRow"><span><b>${label(it)}</b><small>${it.cards} öğe${it.pre ? ' · geri yüklemeden önceki hal' : ''}</small></span><button data-at="${esc(it.at)}">Bu hale dön</button></div>`).join('') : '<div class="tdEmpty">Henüz yedek yok. İlk yedek sunucu açılınca alınır.</div>'}</div>
    <div class="mFoot"><span class="grow"></span><button class="primary" data-close>Kapat</button></div>`);
  $('#modalBox .hList')?.addEventListener('click', e => {
    const b = e.target.closest('[data-at]'); if (!b) return;
    const it = items.find(x => x.at === b.dataset.at);
    confirmBox(`${label(it)} haline dönülsün mü?`, 'Canvastaki her şey o saatteki gibi olur. Şimdiki hali yedeklenir, istersen tekrar dönebilirsin.', 'Bu hale dön', async () => {
      const res = await fetch(`/api/canvas/${encodeURIComponent(S.canvas)}/restore`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ at: it.at, token: token(S.canvas) }) });
      const j = await res.json().catch(() => ({}));
      toast(res.ok ? `Canvas ${label(it)} haline döndü` : j.error || 'Geri yüklenemedi');
    });
  });
}

/* ---------- accounts and invites ---------- */

async function api(path, body) {
  const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Olmadı');
  return j;
}
function authModal(mode, required) {
  const needInvite = S.auth?.requireLogin && S.auth?.hasUsers;
  modal(`<h2>${mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</h2>
    <p>${required ? 'Bu çalışma alanı yalnızca hesabı olanlara açık. ' : ''}${mode === 'login' ? 'Hesabınla girince adın her yerde aynı ve doğrulanmış görünür.' : 'Adın ve şifrenle bir hesap aç. Şifre sunucuda bcrypt ile saklanır.'}</p>
    <div class="tabs small" style="margin-bottom:10px"><button data-act="tab-login" data-keep class="${mode === 'login' ? 'on' : ''}">Giriş</button><button data-act="tab-register" data-keep class="${mode !== 'login' ? 'on' : ''}">Kayıt ol</button></div>
    <input id="auName" maxlength="32" placeholder="Adın" autocomplete="username" value="${esc(S.name)}">
    <input id="auPass" type="password" placeholder="Şifre${mode === 'login' ? '' : ' (en az 6 karakter)'}" autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}">
    ${mode !== 'login' && needInvite ? `<input id="auInvite" placeholder="Davet kodu" value="${esc(S.invite || '')}">` : ''}
    <div class="err" id="auErr"></div>
    <div class="mFoot"><span class="grow"></span>${required ? '' : '<button data-close>Vazgeç</button>'}<button class="primary" data-act="go" data-keep>${mode === 'login' ? 'Giriş yap' : 'Hesap oluştur'}</button></div>`, async act => {
    if (act === 'tab-login' || act === 'tab-register') { setTimeout(() => authModal(act.slice(4), required), 0); return false; }
    try {
      const j = await api(mode === 'login' ? '/api/login' : '/api/register', { name: $('#auName').value, password: $('#auPass').value, invite: $('#auInvite')?.value || S.invite || '' });
      signedIn(j);
      closeModal();
    } catch (e) { $('#auErr').textContent = e.message; }
    return false;
  }, { required });
  $('#auName').focus();
  $('#modalBox').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) $('[data-act="go"]').click(); });
}
function signedIn(j) {
  S.user = j.user; S.auth = { ...(S.auth || {}), user: j.user, hasUsers: true };
  S.name = j.user.name; localStorage.name = S.name;
  if (j.canvas) { if (j.token) localStorage['tok:' + j.canvas] = j.token; S.canvas = j.canvas; }
  toast(`Hoş geldin ${S.name} ✓`);
  if (S.ws && S.ws.readyState === 1) send({ type: 'join', name: S.name, color: S.color }); else connect();
}
// the account menu's actions, without a dialog
async function logOut() { await api('/api/logout'); localStorage.removeItem('name'); localStorage.removeItem('nameMine'); location.reload(); }
async function quickInvite() {
  try {
    const j = await api('/api/invite', { canvas: S.canvas, token: token(S.canvas) });
    const link = `${location.origin}/#invite=${j.code}`;
    await navigator.clipboard?.writeText(link);
    toast('Davet bağlantısı kopyalandı · 7 gün geçerli');
  } catch (e) { toast(e.message); }
}
function accountModal() {
  const u = S.user;
  if (!u) return authModal(S.auth?.hasUsers ? 'login' : 'register', false);
  modal(`<h2>Hesap</h2><p><b>${esc(u.name)}</b> olarak giriş yaptın ✓</p>
    <div style="display:grid;gap:6px">
      <button data-act="invite" data-keep style="text-align:left">✉️ Bu canvasa davet bağlantısı oluştur <small style="color:var(--dim)">(7 gün geçerli, şifresiz açar)</small></button>
      <a class="btnLink" href="/account">Hesabım: profil, canvaslar, depolama</a>
      ${u.admin ? `<a class="btnLink" href="/admin">Admin paneli: üyeler, canvaslar, depolama</a>` : ''}
      <label class="toggleRow" ${u.admin ? '' : 'hidden'}><input type="checkbox" id="reqLogin" ${S.auth?.requireLogin ? 'checked' : ''}> 🔐 Uygulamaya giriş zorunlu olsun <small>Hesabı olmayan kimse canvasları göremez; yeni hesaplar davetle açılır.</small></label>
      <div id="invOut"></div>
    </div>
    <div class="mFoot"><button data-act="logout">Çıkış yap</button><span class="grow"></span><button class="primary" data-close>Tamam</button></div>`, async act => {
    if (act === 'logout') { await api('/api/logout'); localStorage.removeItem('name'); localStorage.removeItem('nameMine'); location.reload(); }
    if (act === 'invite') {
      try {
        const j = await api('/api/invite', { canvas: S.canvas, token: token(S.canvas) });
        const link = `${location.origin}/#invite=${j.code}`;
        $('#invOut').innerHTML = `<div class="invBox"><input readonly value="${esc(link)}"><button data-copy>Kopyala</button></div>`;
        navigator.clipboard?.writeText(link).then(() => toast('Davet bağlantısı kopyalandı'));
      } catch (e) { toast(e.message); }
      return false;
    }
  });
  $('#reqLogin').addEventListener('change', async e => {
    try { const j = await api('/api/settings', { requireLogin: e.target.checked }); S.auth.requireLogin = j.requireLogin; toast(j.requireLogin ? 'Artık giriş zorunlu 🔐' : 'Giriş zorunluluğu kalktı'); }
    catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
  });
  $('#modalBox').addEventListener('click', e => { if (e.target.closest('[data-copy]')) { const i = $('#invOut input'); i.select(); navigator.clipboard?.writeText(i.value); toast('Kopyalandı'); } });
}
async function acceptInvite() {
  try { const j = await api('/api/invite/accept', { code: S.invite }); if (j.canvas) { if (j.token) localStorage['tok:' + j.canvas] = j.token; S.canvas = j.canvas; toast('Davet kabul edildi ✉️'); } }
  catch (e) { toast(e.message); }
  history.replaceState(null, '', S.canvas ? '#c=' + S.canvas : location.pathname);
}

/* ---------- gentle reminders and break nudges ---------- */

let lastInput = Date.now(), activeSince = Date.now(), nudged = false;
['pointermove', 'keydown', 'wheel', 'pointerdown'].forEach(t => addEventListener(t, () => {
  const now = Date.now();
  if (now - lastInput > 5 * 60000) activeSince = now; // a real pause resets the long-work clock
  lastInput = now;
}, { passive: true, capture: true }));
function remindTick() {
  if (!S.board) return;
  const t = today(), now = new Date(), on = localStorage.remind !== '0' && !(document.hidden && localStorage.push === '1'); // hidden: the push tells it, not both
  if (on) {
    for (const c of S.board.cards) {
      if (c.due && plainCard(c) && !c.finished && c.due <= t) {
        const k = `rem:${c.id}:${t}`;
        if (!localStorage[k]) { localStorage[k] = 1; notify(c.due < t ? 'Gecikmiş iş' : 'Bugün son gün', c.title); }
      }
      if (c.kind === 'calendar') for (const it of c.cal || []) {
        if (it.date !== t || !it.time || it.done) continue;
        const [h, m] = it.time.split(':').map(Number), mins = h * 60 + m - (now.getHours() * 60 + now.getMinutes());
        const k = `rem:${it.id}:${t}`;
        if (mins >= 0 && mins <= 10 && !localStorage[k]) { localStorage[k] = 1; notify(mins ? `${mins} dk sonra` : 'Şimdi', `${it.time} ${it.text}`); }
      }
    }
  }
  if (nudged || document.hidden || !$('#modal').hidden || T.end) return;
  const idle = Date.now() - lastInput, worked = Date.now() - activeSince;
  if (idle > 25 * 60000 || worked > 90 * 60000) {
    nudged = true;
    modal(`<h2>${idle > 25 * 60000 ? 'Bir süredir hareket yok 🌿' : '1,5 saattir çalışıyorsun 💛'}</h2><p>Mola ister misin? Kalk, su iç, birkaç adım at. Dönünce kaldığın yer burada olacak.</p>
      <div class="mFoot"><span class="grow"></span><button data-act="no">Devam ediyorum</button><button class="primary" data-act="break">5 dk mola</button></div>`, a => {
      if (a === 'break') timerSet(5, 'Mola ☕', true);
      activeSince = lastInput = Date.now(); setTimeout(() => { nudged = false; }, 20 * 60000);
    });
  }
}
setInterval(remindTick, 60000);

/* ---------- touch: pinch to zoom, double tap ---------- */

const touches = new Map();
let pinch = null, lastTap = null, synthAt = 0;
// touchDown counts a finger; the second one starts a pinch and drops whatever
// the first one had begun. Reports whether it did.
function touchDown(e) {
  if (e.pointerType !== 'touch') return false;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) {
    S.pan = null; S.drag = null; S.box = null; S.group = null; S.resize = null; stage.classList.remove('panning');
    if (S.draw) { S.draw = null; $('#drawRect').hidden = true; }
    if (S.link) { S.link = null; $('#ghost').setAttribute('d', ''); }
    for (const k of [S.kb, S.cal]) if (k.drag) { k.drag.float?.remove(); k.drag.el.classList.remove('ghostSrc'); k.drag = null; }
    $$('.kbDrop').forEach(x => x.remove()); $$('.kbCol.over, .calCell.over, .calCol.over').forEach(x => x.classList.remove('over'));
    const [a, b] = [...touches.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: S.view.z, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, vx: S.view.x, vy: S.view.y };
    return true;
  }
  return false;
}
stage.addEventListener('pointerdown', e => { if (touchDown(e)) e.stopImmediatePropagation(); }, true);
stage.addEventListener('pointermove', e => {
  if (e.pointerType !== 'touch' || !touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!pinch || touches.size < 2) return;
  e.stopImmediatePropagation();
  const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  const z = Math.min(4, Math.max(0.15, pinch.z * d / pinch.d));
  const wx = (pinch.mx - pinch.vx) / pinch.z, wy = (pinch.my - pinch.vy) / pinch.z;
  S.view = { z, x: mx - wx * z, y: my - wy * z }; applyView();
}, true);
const touchEnd = e => {
  if (e.pointerType !== 'touch') return;
  touches.delete(e.pointerId);
  if (pinch) { if (!touches.size) pinch = null; e.stopImmediatePropagation(); return; }
  if (e.type !== 'pointerup') return;
  const now = performance.now();
  if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
    lastTap = null; synthAt = now;
    const target = document.elementFromPoint(e.clientX, e.clientY) || stage;
    setTimeout(() => target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: e.clientX, clientY: e.clientY })), 0);
  } else lastTap = { t: now, x: e.clientX, y: e.clientY };
};
stage.addEventListener('pointerup', touchEnd, true);
stage.addEventListener('pointercancel', touchEnd, true);
stage.addEventListener('dblclick', e => { if (e.isTrusted && performance.now() - synthAt < 500) e.stopImmediatePropagation(); }, true);

/* ---------- keys ---------- */

function moreKeys(e, typing) {
  const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase();
  if (mod && k === 'k') { e.preventDefault(); if ($('#modal').hidden) openSearch(); return true; }
  if (typing || !$('#modal').hidden || S.locked) return false;
  if (mod && k === 'z') { e.preventDefault(); if (S.editing) stopEditing(); send({ type: e.shiftKey ? 'redo' : 'undo' }); return true; }
  if (mod && k === 'y') { e.preventDefault(); send({ type: 'redo' }); return true; }
  if (mod && k === 'a' && S.board && !S.editing) { e.preventDefault(); S.multi = new Set(visible().filter(c => !c.locked).map(c => c.id)); S.sel = null; if (S.multi.size === 1) { S.sel = [...S.multi][0]; S.multi.clear(); } render(); return true; }
  if (mod || e.altKey || S.editing) return false;
  if (e.key === 'Escape') {
    if (!$('#commentPop').hidden) { closeComments(); return true; }
    if (!$('#todayPop').hidden) { toggleToday(false); return true; }
    if (S.multi.size) { S.multi.clear(); render(); return true; }
    return false;
  }
  if ((k === 'delete' || k === 'backspace') && S.multi.size > 1) { deleteMany(); return true; }
  if (S.focus) return false;
  if ((k === 'w' || k === 'j') && !focusOn()) { toast('Bu araç odak modunda: menüden Odak modunu aç'); return true; }
  if (k === 'w') { whatNow(); return true; }
  if (k === 'j') { toggleToday(); return true; }
  if (k === 'x' && S.sel && plainCard(card(S.sel))) { breakDown(card(S.sel)); return true; }
  return false;
}

/* ---------- each render ---------- */

function renderMore() {
  for (const id of S.multi) if (!card(id) || card(id).hidden) S.multi.delete(id);
  const n = todayItems().filter(x => !x.done).length, badge = $('#todayBadge');
  badge.hidden = !n; badge.textContent = n > 9 ? '9+' : n;
  renderMulti();
  if (!$('#todayPop').hidden) renderToday();
  if (cmCard) renderComments(false);
  cheerWins();
}
addEventListener('resize', () => { renderMulti(); placeComments(); });
// Keep the floating bars on their cards while panning and zooming.
new MutationObserver(() => { renderMulti(); placeComments(); }).observe($('#world'), { attributes: true, attributeFilter: ['style'] });
setInterval(() => { if (!$('#todayPop').hidden) renderToday(); }, 30000);

/* ---------- start ---------- */

async function boot() {
  // the later scripts add to what a message does: hear nothing before they are in
  if (document.readyState === 'loading') await new Promise(res => document.addEventListener('DOMContentLoaded', res, { once: true }));
  // an error here is not "signed out": ask again until the server answers
  for (let i = 0; !S.auth; i++) {
    try { const r = await fetch('/api/me'); if (r.ok) S.auth = await r.json(); } catch {}
    if (!S.auth) await new Promise(res => setTimeout(res, Math.min(10000, 1000 * 2 ** i)));
  }
  S.user = S.auth.user || null;
  loadKeys();
  if (S.user) { S.name = S.user.name; localStorage.name = S.name; }
  else if (!localStorage.nameMine) { S.name = ''; localStorage.removeItem('name'); } // signed out: keep only a name the guest typed, not an old account's
  S.invite = (location.hash.match(/invite=(\w+)/) || [])[1] || '';
  if (!S.canvas && S.user) S.canvas = localStorage['canvas:' + S.user.id] || ''; // each account comes back to its own last canvas
  if (S.auth.requireLogin && !S.user) {
    authModal(S.auth.hasUsers ? 'login' : 'register', true);
    return;
  }
  if (S.invite) await acceptInvite();
  connect();
  if (!S.name) setTimeout(() => askName(true), 200);
}
boot();
