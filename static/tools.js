/* PurJam tools in the FigJam style: the pen, the text tool, comment pins
   dropped anywhere, and the "+" panel (search, stickers, templates,
   components and widgets). Loaded after chrome.js. */

/* ---------- pen ---------- */
const PEN_COLORS = [['Siyah', '#1e1e1e'], ['Gri', '#8c8c8c'], ['Kırmızı', '#f24822'], ['Turuncu', '#ff9e42'], ['Sarı', '#ffcd29'], ['Yeşil', '#14ae5c'], ['Mavi', '#0d99ff'], ['Pembe', '#ff24bd']];
const PEN_SIZES = { 1: 3, 2: 6, 3: 18 }; // 3 is the highlighter
S.pen = { color: +(localStorage.penColor || 0), size: +(localStorage.penSize || 1) };

function drawCardHTML(c) {
  const col = (PEN_COLORS[c.color] || PEN_COLORS[0])[1], sz = c.minutes || 1;
  return `<svg class="drawSvg" viewBox="0 0 ${c.w} ${c.h}" width="100%" height="100%"><path d="${esc(c.body)}" stroke="${col}" stroke-width="${PEN_SIZES[sz]}"${sz === 3 ? ' stroke-opacity=".45"' : ''}/></svg>`;
}

let stroke = null;
function penDown(e) {
  if (S.tool !== 'pen' || e.button !== 0 || S.space || S.locked) return;
  if (e.target.closest('.panel, .pill, #penPop, #ctx')) return;
  e.stopPropagation(); e.preventDefault();
  stage.setPointerCapture?.(e.pointerId);
  const svg = $('#penLive');
  svg.innerHTML = `<path stroke="${PEN_COLORS[S.pen.color][1]}" stroke-width="${PEN_SIZES[S.pen.size] * S.view.z}"${S.pen.size === 3 ? ' stroke-opacity=".45"' : ''}/>`;
  svg.removeAttribute('hidden'); // an <svg> has no .hidden property
  stroke = { id: e.pointerId, pts: [[e.clientX, e.clientY]] };
}
function smooth(pts) { // quadratic curves through the midpoints: soft lines, few points
  if (pts.length < 3) return `M${pts.map(p => p.join(' ')).join(' L')}`;
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i], [nx, ny] = pts[i + 1];
    d += ` Q${x} ${y} ${+((x + nx) / 2).toFixed(1)} ${+((y + ny) / 2).toFixed(1)}`;
  }
  const l = pts[pts.length - 1];
  return d + ` L${l[0]} ${l[1]}`;
}
addEventListener('pointermove', e => {
  if (!stroke || e.pointerId !== stroke.id) return;
  const l = stroke.pts[stroke.pts.length - 1];
  if (Math.hypot(e.clientX - l[0], e.clientY - l[1]) < 2) return;
  stroke.pts.push([e.clientX, e.clientY]);
  $('#penLive path').setAttribute('d', smooth(stroke.pts));
});
addEventListener('pointerup', e => {
  if (!stroke || e.pointerId !== stroke.id) return;
  const pts = stroke.pts.map(([x, y]) => [(x - S.view.x) / S.view.z, (y - S.view.y) / S.view.z]);
  stroke = null;
  if (pts.length === 1) pts.push([pts[0][0] + 0.5, pts[0][1] + 0.5]); // a dot
  const pad = PEN_SIZES[S.pen.size];
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) - x0 + pad, h = Math.max(...ys) - y0 + pad;
  const rel = pts.map(([x, y]) => [+(x - x0).toFixed(1), +(y - y0).toFixed(1)]);
  const before = S.board.cards.filter(c => c.kind === 'draw').length, t0 = performance.now();
  send({ type: 'draw', name: smooth(rel), x: Math.round(x0 * 10) / 10, y: Math.round(y0 * 10) / 10, w: Math.ceil(w), h: Math.ceil(h), color: S.pen.color, index: S.pen.size });
  // keep the live stroke until the saved drawing is on the canvas (no flicker on slow links)
  const done = () => {
    if (stroke) return; // a new stroke has started and owns the layer
    if (S.board.cards.filter(c => c.kind === 'draw').length > before || performance.now() - t0 > 3000) { $('#penLive').setAttribute('hidden', ''); $('#penLive').innerHTML = ''; }
    else requestAnimationFrame(done);
  };
  requestAnimationFrame(done);
});
stage.addEventListener('pointerdown', penDown, true);

function renderPenPop() {
  const pop = $('#penPop');
  pop.hidden = S.tool !== 'pen';
  if (pop.hidden) return;
  pop.innerHTML = PEN_COLORS.map(([n, c], i) => `<button class="pc${i === S.pen.color ? ' on' : ''}" data-pc="${i}" title="${n}" aria-label="${n}"><i style="background:${c}"></i></button>`).join('') +
    '<span class="sep"></span>' + [1, 2, 3].map(s => `<button class="ps${s === S.pen.size ? ' on' : ''}" data-ps="${s}" title="${['İnce', 'Orta', 'Fosforlu'][s - 1]}"><i style="width:${[4, 7, 14][s - 1]}px;height:${[4, 7, 14][s - 1]}px;background:${PEN_COLORS[S.pen.color][1]};opacity:${s === 3 ? .45 : 1}"></i></button>`).join('');
  const b = $('#penTool').getBoundingClientRect();
  pop.style.left = Math.max(8, b.left + b.width / 2 - pop.offsetWidth / 2) + 'px';
  pop.style.top = b.top - pop.offsetHeight - 12 + 'px';
}
$('#penPop').addEventListener('pointerdown', e => e.stopPropagation());
$('#penPop').addEventListener('click', e => {
  const c = e.target.closest('[data-pc]'), s = e.target.closest('[data-ps]');
  if (c) { S.pen.color = localStorage.penColor = +c.dataset.pc; $('#penTool').style.setProperty('--pen', PEN_COLORS[S.pen.color][1]); }
  if (s) S.pen.size = localStorage.penSize = +s.dataset.ps;
  renderPenPop();
});

/* ---------- text ---------- */
const _shapeHTML = shapeHTML;
shapeHTML = function (c, handles) {
  if (c.shape !== 'text') return _shapeHTML(c, handles);
  return `<div class="shapeText isText" style="${textCSS(c)}">${esc(c.title || '') || '<span class="ph">Metin ekle</span>'}</div>${handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''}`;
};

/* A text's look, as FigJam's text bar sets it: font, size, bold,
   strikethrough, list, alignment. Stored as "sans s b s l left". */
const TEXT_FONTS = [['sans', 'Sade', 'Inter, system-ui, sans-serif'], ['serif', 'Klasik', 'Georgia, "Times New Roman", serif'], ['mono', 'Kod', 'ui-monospace, "SF Mono", Menlo, monospace'], ['hand', 'El yazısı', '"Bradley Hand", "Segoe Print", "Comic Sans MS", cursive']];
const TEXT_SIZES = [['s', 'Küçük', 20], ['m', 'Orta', 28], ['l', 'Büyük', 44], ['xl', 'Çok büyük', 64], ['xxl', 'Dev', 96]];
const TEXT_ALIGNS = [['left', 'Sola yasla', '<path d="M4 6h16M4 12h10M4 18h13"/>'], ['center', 'Ortala', '<path d="M4 6h16M7 12h10M5.5 18h13"/>'], ['right', 'Sağa yasla', '<path d="M4 6h16M10 12h10M7 18h13"/>']];
function textLook(c) {
  const p = (c.style || '').split(' ').filter(Boolean);
  return { font: TEXT_FONTS.some(f => f[0] === p[0]) ? p[0] : 'sans', size: TEXT_SIZES.some(z => z[0] === p[1]) ? p[1] : 's',
    b: p.slice(2).includes('b'), s: p.slice(2, -1).includes('s'), l: p.slice(2).includes('l'), align: ['left', 'center', 'right'].includes(p.at(-1)) ? p.at(-1) : 'left' };
}
const lookStr = L => [L.font, L.size, L.b && 'b', L.s && 's', L.l && 'l', L.align].filter(Boolean).join(' ');
const textColor = c => c.color > 1 ? (SHAPE_COLORS[c.color] || SHAPE_COLORS[0])[2] : 'var(--txt)';
function textCSS(c, L = textLook(c)) {
  return `color:${textColor(c)};font-family:${TEXT_FONTS.find(f => f[0] === L.font)[2]};font-size:${TEXT_SIZES.find(z => z[0] === L.size)[2]}px;font-weight:${L.b ? 700 : 400};text-decoration:${L.s ? 'line-through' : 'none'};text-align:${L.align};justify-content:${{ left: 'flex-start', center: 'center', right: 'flex-end' }[L.align]}`;
}

function placeText(wx, wy) {
  send({ type: 'shape', item: 'text', x: Math.round(wx), y: Math.round(wy - 14), w: 120, h: 28, color: 0 });
  setTool('select');
  const before = new Set(S.board.cards.map(c => c.id));
  const wait = setInterval(() => {
    const c = S.board?.cards.find(c => c.kind === 'shape' && c.shape === 'text' && !before.has(c.id));
    if (c) { clearInterval(wait); S.sel = c.id; render(); editShapeText(c); }
  }, 40);
  setTimeout(() => clearInterval(wait), 1500);
}

/* ---------- comment pins ---------- */
function pinCardHTML(c) {
  const initial = n => ([...(n || '?').trim()][0] || '?').toLocaleUpperCase(LOCALE); // FigJam shows one letter
  const n = c.comments?.length || 0, who = c.comments?.[0]?.who || c.author || '';
  const first = c.comments?.[0];
  // hovering the pin opens it into a preview, like FigJam: avatar, name, time, the first words
  const peek = first ? `<span class="pinPeek" aria-hidden="true"><span class="pkAv" style="background:${nameColor(who)}">${esc(initial(who))}</span>
    <span class="pkBody"><span class="pkHead"><b>${esc(who)}</b><time>${esc(ago(first.time))}</time></span><span class="pkText">${esc(first.text)}</span>${n > 1 ? `<span class="pkMore">${n - 1} yanıt</span>` : ''}</span></span>` : '';
  return `<span class="pinBubble"><i style="background:${nameColor(who)}">${esc(initial(who))}</i></span>${n > 1 ? `<span class="pinCount">${n}</span>` : ''}${peek}`;
}
let pinAt = null;
function openPinCompose(e) {
  const w = toWorld(e.clientX, e.clientY);
  pinAt = { x: Math.round(w.x), y: Math.round(w.y - 32), sx: e.clientX, sy: e.clientY };
  const box = $('#pinCompose');
  box.innerHTML = `<span class="pinBubble"><i style="background:${nameColor(S.name)}">${esc(initials(S.name || '?'))}</i></span>
    <div class="pcBox"><textarea rows="2" maxlength="1000" placeholder="Yorum ekle… @ ile birini an" aria-label="Yorum"></textarea>
    <div class="pcFoot"><button data-pi="emoji" title="Emoji" aria-label="Emoji">${'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/></svg>'}</button>
      <button data-pi="at" title="Birini an" aria-label="Birini an"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.3 6.7"/></svg></button>
      <span class="grow"></span><button class="pcSend" data-pi="send" title="Gönder (Enter)" aria-label="Gönder" disabled><svg viewBox="0 0 24 24"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button></div></div>`;
  box.hidden = false;
  box.style.left = Math.min(e.clientX - 18, innerWidth - 380) + 'px';
  box.style.top = Math.min(e.clientY - 36, innerHeight - 150) + 'px';
  setTool('select');
  requestAnimationFrame(() => $('#pinCompose textarea').focus());
}
function closePinCompose() { $('#pinCompose').hidden = true; pinAt = null; }
function sendPin() {
  const v = $('#pinCompose textarea').value.trim();
  if (!v || !pinAt) return;
  send({ type: 'pin', name: v, x: pinAt.x, y: pinAt.y });
  closePinCompose();
}
$('#pinCompose').addEventListener('pointerdown', e => e.stopPropagation());
$('#pinCompose').addEventListener('input', e => { $('#pinCompose .pcSend').disabled = !e.target.value.trim(); });
$('#pinCompose').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendPin(); }
  if (e.key === 'Escape') { e.stopPropagation(); closePinCompose(); }
});
$('#pinCompose').addEventListener('click', e => {
  const a = e.target.closest('[data-pi]')?.dataset.pi, t = $('#pinCompose textarea');
  if (a === 'send') sendPin();
  if (a === 'emoji' || a === 'at') { t.setRangeText(a === 'at' ? '@' : '🙂', t.selectionStart, t.selectionEnd, 'end'); t.focus(); t.dispatchEvent(new Event('input', { bubbles: true })); }
});
document.addEventListener('pointerdown', e => { if (!$('#pinCompose').hidden && !e.target.closest('#pinCompose')) closePinCompose(); });
// A click (not a drag) on a pin opens its thread.
let pinPress = null;
stage.addEventListener('pointerdown', e => { const p = e.target.closest('.card.pinCard'); pinPress = p ? { id: p.dataset.id, x: e.clientX, y: e.clientY } : null; }, true);
addEventListener('pointerup', e => {
  if (!pinPress) return;
  const p = pinPress; pinPress = null;
  if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 4) setTimeout(() => openComments(card(p.id)), 0);
});

/* Text and comment tools act on the canvas before cards do, like the spec tool. */
stage.addEventListener('pointerdown', e => {
  if (e.button !== 0 || S.space || e.target.closest('.panel, .pill, #ctx')) return;
  if (S.tool === 'text') { e.stopPropagation(); const w = toWorld(e.clientX, e.clientY); placeText(w.x, w.y); }
  else if (S.tool === 'comment') { e.stopPropagation(); e.preventDefault(); openPinCompose(e); }
}, true);

/* ---------- "+" panel ---------- */
const PLUS_TABS = [['all', 'Tümü'], ['stickers', 'Çıkartmalar'], ['templates', 'Şablonlar'], ['components', 'Bileşenler'], ['widgets', 'Araçlar']];
const PLUS_TEMPLATES = [
  { name: 'Günlük plan', desc: 'Bugünün 3 işi, mola ve not', color: 2, notes: [
    { title: 'Bugünün 3 işi', body: '1. iş\n2. iş\n3. iş', tasks: true, color: 2 }, { title: 'Mola', body: 'Su iç, esne, 5 dakika ekransız.', color: 3 }, { title: 'Aklımdakiler', body: '', color: 0 }] },
  { name: 'Retrospektif', desc: 'İyi gitti, zorladı, deneyeceğiz', color: 1, notes: [
    { title: 'İyi gitti 🙂', body: '', color: 2 }, { title: 'Zorladı 😮‍💨', body: '', color: 3 }, { title: 'Deneyeceğiz 🧪', body: '', color: 1 }] },
  { name: 'Haftalık plan', desc: 'Beş gün, her biri bir not', color: 4, notes: ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'].map((d, i) => ({ title: d, body: '', tasks: true, color: i % 5 })) },
  { name: 'Beyin fırtınası', desc: 'Soru ve dört boş fikir', color: 0, notes: [
    { title: 'Soru', body: 'Neyi çözmek istiyoruz?', color: 1 }, ...[1, 2, 3, 4].map(i => ({ title: `Fikir ${i}`, body: '', color: 0 }))] },
  { name: 'Toplantı notu', desc: 'Kim, konu, kararlar, sonraki adım', color: 1, notes: [
    { title: 'Toplantı', body: 'Kim:\nKonu:\nKararlar:\nSonraki adım:', color: 1 }] },
];
const W_ICON = {
  kanban: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.5 4v16M14.5 4v16"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  tasks: '<path d="M4 6l2 2 3-3M4 13l2 2 3-3M12 7h8M12 14h8M12 20h8"/>',
  route: '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h6a4 4 0 0 0 0-8h-2a4 4 0 0 1 0-8h6" stroke-dasharray="2.5 2.5"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 1V5a2 2 0 0 0-3-1zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 1"/>',
  timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M9.5 2.5h5"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  headset: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3.5" y="14" width="4" height="6" rx="1.5"/><rect x="16.5" y="14" width="4" height="6" rx="1.5"/>',
  gif: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M9.5 10H8a1.5 1.5 0 0 0-1.5 1.5v1A1.5 1.5 0 0 0 8 14h1.5v-2M12 10v4M15 14v-4h2.5M15 12h2"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4 3.5"/>',
  file: '<path d="M14.5 4.5l-8 8a3.5 3.5 0 0 0 5 5l8-8a2.3 2.3 0 0 0-3.3-3.3l-7.8 7.8a1 1 0 0 0 1.5 1.5l7-7"/>',
};
const wIcon = k => `<svg class="wIco" viewBox="0 0 24 24">${W_ICON[k]}</svg>`;
// what each tool looks like once it is on the canvas, in miniature
const W_ART = {
  kanban: () => `<span class="mini mKanban">${['#ffd966', '#80caff', '#85e0a3'].map((c, i) => `<i><b style="background:${c}"></b>${'<u></u>'.repeat(3 - i)}</i>`).join('')}</span>`,
  cal: () => `<span class="mini mCal"><b>${new Date().toLocaleDateString(LOCALE, { month: 'long' })}</b><span>${Array.from({ length: 21 }, (_, i) => `<i${i === 9 ? ' class="t"' : i === 4 || i === 15 ? ' class="e"' : ''}></i>`).join('')}</span></span>`,
  tasks: () => `<span class="mini mNote c2"><b>Görevler</b><i class="ck on"></i><i class="ck"></i><i class="ck"></i></span>`,
  route: () => `<span class="mini mRoute"><svg viewBox="0 0 92 64"><path d="M14 50 C30 50 30 16 46 16 S62 48 78 46" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="4 3"/></svg>${[[14, 50], [46, 16], [78, 46]].map(([x, y], i) => `<b style="left:${x - 7}px;top:${y - 7}px">${i + 1}</b>`).join('')}</span>`,
  brain: () => `<span class="mini mDump"><i class="c0"></i><i class="c3"></i><i class="c1"></i></span>`,
  timer: () => `<span class="mini mTimer"><svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="14"/><circle cx="18" cy="18" r="14" class="p"/></svg><b>25:00</b></span>`,
  spark: () => `<span class="mini mSpark"><b>✨ Şimdi ne?</b><i></i><i></i></span>`,
  sun: () => `<span class="mini mToday"><b>Bugün</b><i class="ck on"></i><i class="ck"></i></span>`,
  headset: () => `<span class="mini mVoice">${['#7b61ff', '#f24822', '#14ae5c'].map((c, i) => `<i style="background:${c}"${i === 0 ? ' class="talk"' : ''}>${'ABC'[i]}</i>`).join('')}</span>`,
  gif: () => `<span class="mini mGif"><b>GIF</b></span>`,
  image: () => `<span class="mini mImg"><svg viewBox="0 0 92 64"><circle cx="66" cy="18" r="7" fill="#ffd966"/><path d="M0 64 L28 30 L50 52 L64 40 L92 64z" fill="#85c88a"/><path d="M0 64 L28 30 L44 48 L20 64z" fill="#5ea765"/></svg></span>`,
  file: () => `<span class="mini mFile"><i>PDF</i><span><b>Sunum.pdf</b><small>2,4 MB</small></span></span>`,
  vinyl: () => `<span class="mini mDeck"><i></i><b></b></span>`,
};
const wArt = k => W_ART[k] ? W_ART[k]() : `<span class="wArt">${wIcon(k)}</span>`;
const WIDGETS = () => [
  ['Kanban', 'kanban', () => $('#kanbanBtn').click()], ['Takvim', 'cal', () => $('#calBtn').click()],
  ['Görev listesi', 'tasks', () => setTool('tasks')], ['Odak rotası', 'route', () => setTool('route')],
  ['Beyin boşaltma', 'brain', () => $('#dumpBtn').click()], ['Zamanlayıcı', 'timer', () => $('#timerChip').click()],
  ['Şimdi ne?', 'spark', () => $('#nowBtn').click()], ['Bugün', 'sun', () => $('#todayBtn').click()],
  ['Sesli sohbet', 'headset', () => $('#voiceBtn').click()], ['GIF', 'gif', () => $('#gifBtn').click()],
  ['Resim', 'image', () => $('#imageBtn').click()], ['Dosya', 'file', () => $('#fileIn').click()],
  ['Plak çalar', 'vinyl', () => { if (S.board?.cards.some(c => c.kind === 'player')) { toast('Plak çalar zaten canvasta'); return; } const v = viewCenter(); send({ type: 'playerCard', x: Math.round(v.x - 150), y: Math.round(v.y - 125) }); }],
];
let plusTab = 'all', plusQ = '';
// Components live in the "+" panel (the side panel has no Components tab).
function openComponents() { plusTab = 'components'; togglePlus(true); }
function togglePlus(open = $('#plusPop').hidden) {
  $('#plusPop').hidden = !open;
  $('#plusBtn').classList.toggle('on', open);
  if (open) { plusQ = ''; renderPlus(); requestAnimationFrame(() => $('#plusPop input').focus()); }
}
function tile(kind, key, art, name, sub = '') {
  return `<button class="ptTile" data-pt="${kind}" data-key="${esc(key)}"><span class="ptArt">${art}</span><span class="ptName">${esc(name)}</span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
}
function renderPlus() {
  const pop = $('#plusPop'), q = plusQ.toLocaleLowerCase('tr'), hit = s => !q || s.toLocaleLowerCase('tr').includes(q);
  const groups = [];
  const want = t => plusTab === 'all' || plusTab === t;
  if (want('templates')) {
    const t = PLUS_TEMPLATES.filter(x => hit(x.name + x.desc));
    if (t.length) groups.push(['Şablonlar', 'Hazır düzenlerle hemen başla', t.map((x, i) => tile('tpl', i, `<span class="tplArt">${x.notes.slice(0, 4).map(n => `<i style="background:var(--c${n.color})"></i>`).join('')}</span>`, x.name, x.desc)).join('')]);
  }
  if (want('components') && S.components?.length) {
    const c = S.components.filter(k => hit(k.name + k.title));
    if (c.length) groups.push(['Bileşenler', 'Kaydettiğin kartlar, her canvasta', c.map(k => tile('comp', k.id, `<span class="compArt" style="background:var(--c${k.color})"><b>${esc(k.title)}</b>${esc(k.body.split('\n').slice(0, 3).map(l => (k.tasks ? '☐ ' : '') + l).join('\n'))}</span><span class="ptActs"><span role="button" tabindex="0" data-pcr="${k.id}" title="Yeniden adlandır" aria-label="Yeniden adlandır">${I.pen}</span><span role="button" tabindex="0" data-pcd="${k.id}" title="Bileşeni sil" aria-label="Bileşeni sil">${I.trash}</span></span>`, k.name)).join('')]);
  }
  if (want('widgets')) {
    const w = WIDGETS().filter(x => hit(x[0]) && (focusOn() || !['route', 'spark', 'sun'].includes(x[1])));
    if (w.length) groups.push(['Araçlar', 'Canvasa ekle ya da aç', w.map(([n, k]) => tile('wd', n, wArt(k), n)).join('')]);
  }
  if (want('stickers')) {
    const s = STAMPS.filter(x => !q || q.length < 2);
    if (s.length) groups.push(['Çıkartmalar', 'Canvasa büyük bir emoji bırak', s.map(e => tile('stk', e, `<span class="emojiArt big">${e}</span>`, '')).join('')]);
  }
  pop.innerHTML = `<div class="ppTop"><label class="ppSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg><input placeholder="Düşündüğünden fazlası burada" value="${esc(plusQ)}" aria-label="Ara"></label>
      <button class="icon" data-pt="close" aria-label="Kapat">${I.x}</button></div>
    <div class="ppTabs">${PLUS_TABS.map(([k, n]) => `<button data-ptab="${k}" class="${k === plusTab ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="ppBody">${groups.map(([h, d, html]) => `<section class="ppGroup"><h3>${h}</h3><p>${d}</p><div class="ptGrid">${html}</div></section>`).join('') || '<p class="ppEmpty">Bir şey bulamadım. Başka bir kelime dene.</p>'}</div>`;
}
async function useTemplate(t) {
  const c = viewCenter(), cols = Math.min(t.notes.length, 3), rows = Math.ceil(t.notes.length / 3);
  const W = cols * (CARD_W + 30) + 50, H = rows * (CARD_H + 30) + 80;
  const x0 = Math.round(c.x - W / 2), y0 = Math.round(c.y - H / 2);
  send({ type: 'section', x: x0, y: y0, w: W, h: H, name: t.name, color: t.color });
  for (const [i, n] of t.notes.entries()) {
    const before = new Set(S.board.cards.map(k => k.id));
    send({ type: 'create', x: x0 + 25 + (i % 3) * (CARD_W + 30), y: y0 + 55 + Math.floor(i / 3) * (CARD_H + 30), tasks: !!n.tasks, color: n.color });
    const k = await new Promise(res => { const t0 = Date.now(), iv = setInterval(() => { const f = S.board.cards.find(x => !before.has(x.id) && !x.kind); if (f || Date.now() - t0 > 1500) { clearInterval(iv); res(f); } }, 30); });
    if (!k) break;
    send({ type: 'write', id: k.id, data: { title: n.title, body: n.body } });
    send({ type: 'release', id: k.id });
  }
  stopEditing?.();
  toast(`“${t.name}” şablonu eklendi`);
}
$('#plusPop').addEventListener('pointerdown', e => e.stopPropagation());
$('#plusPop').addEventListener('input', e => { if (e.target.matches('.ppSearch input')) { plusQ = e.target.value; const pos = e.target.selectionStart; renderPlus(); const i = $('#plusPop input'); i.focus(); i.setSelectionRange(pos, pos); } });
$('#plusPop').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); togglePlus(false); } });
$('#plusPop').addEventListener('click', e => {
  const tab = e.target.closest('[data-ptab]');
  if (tab) { plusTab = tab.dataset.ptab; renderPlus(); return; }
  // rename / delete a saved component right on its tile
  const cr = e.target.closest('[data-pcr]'), cd = e.target.closest('[data-pcd]');
  if (cr) { const k = S.components.find(x => x.id === cr.dataset.pcr); askText('Bileşen adı', k.name, v => send({ type: 'compRename', comp: k.id, name: v })); return; }
  if (cd) { const k = S.components.find(x => x.id === cd.dataset.pcd); confirmBox(`“${k.name}” bileşeni silinsin mi?`, 'Kopyalar canvasta kalır, yalnızca bileşen bağı kopar.', 'Sil', () => send({ type: 'compDelete', comp: k.id })); return; }
  const b = e.target.closest('[data-pt]'); if (!b) return;
  const k = b.dataset.key, kind = b.dataset.pt;
  if (kind === 'close') { togglePlus(false); return; }
  togglePlus(false);
  const c = viewCenter();
  if (kind === 'tpl') useTemplate(PLUS_TEMPLATES[+k]);
  if (kind === 'comp') send({ type: 'instance', comp: k, x: Math.round(c.x - CARD_W / 2), y: Math.round(c.y - CARD_H / 2) });
  if (kind === 'wd') WIDGETS().find(w => w[0] === k)?.[2]();
  if (kind === 'stk') send({ type: 'shape', item: 'text', name: k, x: Math.round(c.x - 50), y: Math.round(c.y - 50), w: 100, h: 100, color: 0 });
});
document.addEventListener('pointerdown', e => { if (!$('#plusPop').hidden && !e.target.closest('#plusPop, #plusBtn')) togglePlus(false); });
$('#plusBtn').onclick = () => togglePlus();

/* ---------- wiring ---------- */
const _setToolT = setTool;
setTool = function (t) {
  _setToolT(t);
  renderPenPop();
  $('#penTool')?.style.setProperty('--pen', PEN_COLORS[S.pen.color][1]);
  if (t !== 'text') ghost.hidden = true;
  if (t === 'comment') toast('Yorum bırakmak istediğin yere tıkla');
};
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.target.closest('input, textarea, [contenteditable]') || !$('#modal').hidden) return;
  const k = e.key.toLowerCase();
  if (k === 'm') { e.preventDefault(); e.stopImmediatePropagation(); setTool(S.tool === 'pen' ? 'select' : 'pen'); }
  if (e.key === 'Escape' && ['pen', 'text', 'comment'].includes(S.tool)) setTool('select');
}, true);
addEventListener('resize', renderPenPop);

/* ---------- copy & paste: between canvases, and from FigJam ----------
   ⌘C puts the selected cards on the system clipboard as HTML that carries
   them (data-purjam) plus readable text, so they paste into any canvas,
   in any tab. A FigJam paste carries its layers in Figma's own binary
   format; we take its text and make one sticky per paragraph. */
let lastPt = null;
addEventListener('pointermove', e => { lastPt = { x: e.clientX, y: e.clientY }; }, { passive: true });

const editingText = e => e.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"]') || String(getSelection?.() || '').length > 0;
const b64 = s => btoa(unescape(encodeURIComponent(s)));
const unb64 = s => decodeURIComponent(escape(atob(s)));

function copiedCards() {
  const ids = S.multi.size ? [...S.multi] : S.sel ? [S.sel] : [];
  const set = new Set(ids), cards = ids.map(id => card(id)).filter(Boolean);
  // a section brings what sits inside it
  for (const s of cards.filter(c => c.kind === 'section')) {
    for (const c of S.board.cards) if (!set.has(c.id) && c.kind !== 'section' && c.x >= s.x && c.y >= s.y && c.x < s.x + s.w && c.y < s.y + s.h) { set.add(c.id); cards.push(c); }
  }
  const links = (S.board.links || []).filter(l => set.has(l.from) && set.has(l.to));
  return { cards: cards.map(c => { const o = JSON.parse(JSON.stringify(c)); delete o.owner; delete o.locked; delete o.hidden; delete o.comp; delete o.stamps; return o; }), links };
}

function cardText(c) {
  if (c.kind === 'doc') return (c.blocks || []).map(b => b.text || '').filter(Boolean).join('\n');
  if (c.kind === 'draw' || c.image || c.kind === 'file') return '';
  if (c.kind === 'pin') return (c.comments || []).map(k => k.text).join('\n');
  if (c.cols) return c.cols.map(k => k.name + ':\n' + k.items.map(i => '- ' + i.text).join('\n')).join('\n');
  return [c.title, c.body].filter(Boolean).join('\n');
}

function onCopy(e, cut) {
  if (editingText(e) || !S.board) return;
  const data = copiedCards();
  if (!data.cards.length) return;
  e.preventDefault();
  const json = JSON.stringify({ v: 1, from: S.canvas, ...data });
  const text = data.cards.map(cardText).filter(Boolean).join('\n\n') || 'PurJam';
  e.clipboardData.setData('text/plain', text);
  e.clipboardData.setData('text/html', `<meta charset="utf-8"><div data-purjam="${b64(json)}">${esc(text).replace(/\n/g, '<br>')}</div>`);
  try { localStorage.purjamClip = JSON.stringify({ text, json }); } catch { /* full: the clipboard still has it */ }
  toast(`${data.cards.length} öğe kopyalandı`);
  if (cut) { send({ type: 'batch', col: 'delete', ids: data.cards.map(c => c.id) }); S.multi.clear(); S.sel = null; };
}
addEventListener('copy', e => onCopy(e, false));
addEventListener('cut', e => onCopy(e, true));

function pasteTarget() {
  const inside = lastPt && lastPt.x > 0 && lastPt.y > 0 && lastPt.x < innerWidth && lastPt.y < innerHeight;
  return inside ? toWorld(lastPt.x, lastPt.y) : viewCenter();
}

function pasteCards(cards, links = []) {
  if (!cards.length || !S.board) return;
  const box = cards.reduce((b, c) => { const s = sizeOf(c); return { x0: Math.min(b.x0, c.x), y0: Math.min(b.y0, c.y), x1: Math.max(b.x1, c.x + s.w), y1: Math.max(b.y1, c.y + s.h) }; }, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  const t = pasteTarget(), dx = Math.round(t.x - (box.x0 + box.x1) / 2), dy = Math.round(t.y - (box.y0 + box.y1) / 2);
  const before = new Set(S.board.cards.map(c => c.id));
  send({ type: 'paste', cards: cards.map(c => ({ ...c, x: Math.round(c.x + dx), y: Math.round(c.y + dy) })), links });
  // select what arrived, like FigJam
  let tries = 0;
  (function pick() {
    const fresh = S.board?.cards.filter(c => !before.has(c.id)) || [];
    if (fresh.length) { S.multi = new Set(fresh.map(c => c.id)); S.sel = fresh.length === 1 ? fresh[0].id : null; render(); toast(`${fresh.length} öğe yapıştırıldı`); return; }
    if (++tries < 40) setTimeout(pick, 50);
  })();
}

// FigJam / plain text → stickies: one per paragraph, laid out in a grid
function textToNotes(text) {
  const parts = text.replace(/\r/g, '').split(/\n\s*\n/).map(s => s.trim()).filter(Boolean).slice(0, 120);
  const cols = Math.min(4, Math.ceil(Math.sqrt(parts.length)));
  return parts.map((p, i) => {
    const lines = p.split('\n'), short = lines.length === 1 && p.length <= 80;
    const tasks = lines.length > 1 && lines.slice(1).every(l => /^\s*([-*•]|\[[ x]\]|☐|☑)\s+/.test(l));
    const body = (short ? '' : lines.slice(1).join('\n')).replace(/^\s*([-*•]|\[[ x]\]|☐|☑)\s+/gm, '');
    return { id: 'p' + i, title: short ? p : lines[0].slice(0, 300), body: tasks ? lines.slice(1).map(l => l.replace(/^\s*([-*•]|\[[ x]\]|☐|☑)\s+/, '')).join('\n') : body,
      tasks, done: [], color: 0, x: (i % cols) * (CARD_W + 24), y: Math.floor(i / cols) * (CARD_H + 24) };
  });
}

addEventListener('paste', e => {
  if (e.defaultPrevented || editingText(e) || !S.board) return;
  if ([...(e.clipboardData?.files || [])].length) return; // images: handled by the upload paste
  const html = e.clipboardData.getData('text/html') || '', text = e.clipboardData.getData('text/plain') || '';
  const own = html.match(/data-purjam="([^"]+)"/);
  let data = null;
  if (own) { try { data = JSON.parse(unb64(own[1])); } catch { /* not ours after all */ } }
  if (!data && text) { try { const c = JSON.parse(localStorage.purjamClip || 'null'); if (c && c.text === text) data = JSON.parse(c.json); } catch { /* ignore */ } }
  if (data?.cards) { e.preventDefault(); pasteCards(data.cards, data.links || []); return; }
  const figma = /\(figma\)|\(figmeta\)|data-metadata=/.test(html);
  if (figma && !text.trim()) { e.preventDefault(); toast('FigJam metin göndermedi: FigJam’de sağ tık → Kopyala/Yapıştır → “Copy as text” deyip tekrar yapıştır'); return; }
  if (text.trim()) { e.preventDefault(); pasteCards(textToNotes(text)); if (figma) toast('FigJam’den yapıştırıldı: metinler not oldu'); }
});


/* ---------- text tool, as FigJam: "Metin ekle" rides on the cursor,
   a click drops a text box, and a dark format bar sits above it while you type ---------- */
const ghost = document.createElement('div');
ghost.id = 'textGhost'; ghost.textContent = 'Metin ekle'; ghost.hidden = true; ghost.setAttribute('aria-hidden', 'true');
document.body.append(ghost);
addEventListener('pointermove', e => {
  const on = S.tool === 'text' && !e.target.closest?.('.panel, .pill, .toolbar, #ctx, #textBar') && e.pointerType !== 'touch';
  ghost.hidden = !on;
  if (on) { ghost.style.transform = `translate(${e.clientX}px, ${e.clientY - 14 * S.view.z}px)`; ghost.style.fontSize = 20 * S.view.z + 'px'; }
}, { passive: true });
addEventListener('pointerdown', () => { if (S.tool !== 'text') ghost.hidden = true; }, true);

const TB_ICONS = {
  down: '<svg viewBox="0 0 24 24" class="chev"><path d="M8 10l4 4 4-4"/></svg>',
  b: '<svg viewBox="0 0 24 24"><path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/></svg>',
  s: '<svg viewBox="0 0 24 24"><path d="M4 12h16M16 7.5c-.6-1.6-2.2-2.5-4.2-2.5C9.4 5 8 6.3 8 7.8c0 1.3.9 2.1 2.4 2.7M8 16.4c.6 1.6 2.2 2.6 4.3 2.6 2.4 0 3.9-1.3 3.9-2.9 0-.6-.2-1.1-.5-1.6"/></svg>',
  l: '<svg viewBox="0 0 24 24"><path d="M10 6h10M10 12h10M10 18h10"/><circle cx="5" cy="6" r="1" class="fill"/><circle cx="5" cy="12" r="1" class="fill"/><circle cx="5" cy="18" r="1" class="fill"/></svg>',
};
let tbPop = '';
function textBarHTML(c) {
  const L = textLook(c), size = TEXT_SIZES.find(z => z[0] === L.size), al = TEXT_ALIGNS.find(a => a[0] === L.align);
  const pop = tbPop === 'color' ? `<div class="tbPop tbColors">${[0, ...SHAPE_COLORS.keys()].slice(1).map(i => i === 1 ? '' : `<button data-tcol="${i}" class="${(c.color > 1 ? c.color : 0) === (i > 1 ? i : 0) ? 'on' : ''}" style="--col:${i > 1 ? SHAPE_COLORS[i][2] : 'var(--txt)'}" title="${i > 1 ? SHAPE_COLORS[i][0] : 'Siyah'}" aria-label="${i > 1 ? SHAPE_COLORS[i][0] : 'Siyah'}"></button>`).join('')}</div>`
    : tbPop === 'font' ? `<div class="tbPop tbList">${TEXT_FONTS.map(f => `<button data-tfont="${f[0]}" class="${L.font === f[0] ? 'on' : ''}" style="font-family:${f[2]}">${f[1]}</button>`).join('')}</div>`
    : tbPop === 'size' ? `<div class="tbPop tbList">${TEXT_SIZES.map(z => `<button data-tsize="${z[0]}" class="${L.size === z[0] ? 'on' : ''}">${z[1]}</button>`).join('')}</div>`
    : tbPop === 'align' ? `<div class="tbPop tbRow">${TEXT_ALIGNS.map(a => `<button data-talign="${a[0]}" class="${L.align === a[0] ? 'on' : ''}" title="${a[1]}" aria-label="${a[1]}"><svg viewBox="0 0 24 24">${a[2]}</svg></button>`).join('')}</div>` : '';
  return `<button data-tb="color" class="tbDrop" title="Renk" aria-label="Renk"><i class="tbDot" style="--col:${textColor(c)}"></i>${TB_ICONS.down}</button><span class="tbSep"></span>
    <button data-tb="font" class="tbDrop" title="Yazı tipi" aria-label="Yazı tipi"><span class="tbAa">Aa</span>${TB_ICONS.down}</button><span class="tbSep"></span>
    <button data-tb="size" class="tbDrop tbSize" title="Boyut" aria-label="Boyut"><span>${size[1]}</span>${TB_ICONS.down}</button><span class="tbSep"></span>
    <button data-tt="b" class="${L.b ? 'on' : ''}" title="Kalın (⌘B)" aria-label="Kalın" aria-pressed="${L.b}">${TB_ICONS.b}</button>
    <button data-tt="s" class="${L.s ? 'on' : ''}" title="Üstü çizili" aria-label="Üstü çizili" aria-pressed="${L.s}">${TB_ICONS.s}</button>
    <button data-tt="l" class="${L.l ? 'on' : ''}" title="Madde işaretli liste" aria-label="Madde işaretli liste" aria-pressed="${L.l}">${TB_ICONS.l}</button><span class="tbSep"></span>
    <button data-tb="align" class="tbDrop" title="Hizalama" aria-label="Hizalama"><svg viewBox="0 0 24 24">${al[2]}</svg>${TB_ICONS.down}</button>${pop}`;
}
const textBar = document.createElement('div');
textBar.id = 'textBar'; textBar.className = 'textBar'; textBar.hidden = true; textBar.setAttribute('role', 'toolbar'); textBar.setAttribute('aria-label', 'Metin biçimi');
document.body.append(textBar);
textBar.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); }); // keep typing focus

function liveText() { const ta = $('#shapeEdit'); const c = ta && card(ta.dataset.id); return c?.shape === 'text' ? { ta, c } : null; }
function placeTextBar() {
  const t = liveText(); if (!t) { textBar.hidden = true; tbPop = ''; return; }
  textBar.innerHTML = textBarHTML(t.c); textBar.hidden = false;
  const r = t.ta.getBoundingClientRect(), w = textBar.offsetWidth;
  textBar.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
  textBar.style.top = Math.max(8, r.top - textBar.offsetHeight - 14) + 'px';
}
function styleLive(t) { // the edit box takes the text's look, scaled to the zoom
  const L = textLook(t.c), z = S.view.z, px = TEXT_SIZES.find(s => s[0] === L.size)[2];
  Object.assign(t.ta.style, { fontFamily: TEXT_FONTS.find(f => f[0] === L.font)[2], fontSize: px * z + 'px', fontWeight: L.b ? 700 : 400, textDecoration: L.s ? 'line-through' : 'none', textAlign: L.align, color: textColor(t.c) });
  fitLive(t);
}
function fitLive(t) {
  const ta = t.ta;
  ta.style.width = '1px'; ta.style.height = 'auto';
  ta.style.width = Math.max(ta.scrollWidth + 4, 40) + 'px'; ta.style.height = ta.scrollHeight + 'px';
}
function setLook(t, change) {
  const L = { ...textLook(t.c), ...change };
  t.c.style = lookStr(L); // drawn at once; the server confirms
  quickWrite(t.c, { style: t.c.style });
  styleLive(t); placeTextBar(); t.ta.focus();
}
textBar.addEventListener('click', e => {
  const t = liveText(); if (!t) return;
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tb) { tbPop = tbPop === b.dataset.tb ? '' : b.dataset.tb; placeTextBar(); return; }
  tbPop = '';
  if (b.dataset.tcol) { const col = +b.dataset.tcol; t.c.color = col; quickWrite(t.c, { color: col }); styleLive(t); placeTextBar(); t.ta.focus(); return; }
  if (b.dataset.tfont) return setLook(t, { font: b.dataset.tfont });
  if (b.dataset.tsize) return setLook(t, { size: b.dataset.tsize });
  if (b.dataset.talign) return setLook(t, { align: b.dataset.talign });
  if (b.dataset.tt === 'l') { // a list: a bullet starts every line, in the text itself
    const on = !textLook(t.c).l, ta = t.ta;
    ta.value = ta.value.split('\n').map(l => on ? (l.startsWith('• ') ? l : '• ' + l) : l.replace(/^• /, '')).join('\n');
    return setLook(t, { l: on });
  }
  if (b.dataset.tt) return setLook(t, { [b.dataset.tt]: !textLook(t.c)[b.dataset.tt] });
});

// Text boxes edit at their own top-left, grow as you type, and keep their look.
const _editShapeText = editShapeText;
editShapeText = function (c) {
  _editShapeText(c);
  const t = liveText(); if (!t) return;
  const el = cardEls.get(c.id), r = el.getBoundingClientRect();
  t.ta.classList.add('textEdit'); t.ta.placeholder = 'Metin ekle'; t.ta.rows = 1;
  t.ta.style.left = r.left + 'px'; t.ta.style.top = r.top + 'px';
  t.ta.addEventListener('input', () => {
    if (textLook(t.c).l) { const p = t.ta.selectionStart; const v = t.ta.value.replace(/\n(?!• )/g, '\n• '); if (v !== t.ta.value) { t.ta.value = v; t.ta.setSelectionRange(p + 2, p + 2); } }
    fitLive(t); placeTextBar();
    clearTimeout(t.ta._save); t.ta._save = setTimeout(() => { if (t.ta.isConnected && t.ta.value.trim()) send({ type: 'rename', id: t.c.id, name: t.ta.value.trim() }); }, 400); // saved as you type
  });
  styleLive(t); placeTextBar();
  t.ta.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') { e.preventDefault(); setLook(t, { b: !textLook(t.c).b }); }
  });
};
const _closeShapeText = closeShapeText;
closeShapeText = function () {
  const ta = $('#shapeEdit'), c = ta && card(ta.dataset.id);
  if (c?.shape === 'text') {
    const z = S.view.z, w = Math.ceil(ta.offsetWidth / z), h = Math.ceil(ta.offsetHeight / z);
    const empty = !ta.value.trim();
    _closeShapeText();
    textBar.hidden = true; tbPop = '';
    if (empty) { send({ type: 'batch', col: 'delete', ids: [c.id] }); S.sel = null; return; } // an empty text leaves nothing, as in FigJam
    if (Math.abs(w - (c.w || 0)) > 1 || Math.abs(h - (c.h || 0)) > 1) send({ type: 'resize', id: c.id, x: c.x, y: c.y, w, h });
    return;
  }
  _closeShapeText();
};
addEventListener('resize', placeTextBar);
// A re-render rebuilds the card's class list: keep a text that is being typed hidden behind its edit box.
const _updateCardT = updateCard;
updateCard = function (el, c, i) {
  _updateCardT(el, c, i);
  if (c.kind === 'shape' && $('#shapeEdit')?.dataset.id === c.id) el.classList.add('typing');
};

/* ---------- table, as FigJam: a grid on the canvas. Click selects it,
   a click on a cell then types in it; + on the right / bottom adds a column / row. ---------- */
const tableRows = c => c.blocks?.[0]?.rows?.length ? c.blocks[0].rows : [['', '', ''], ['', '', ''], ['', '', '']];
function tableHTML(c) {
  const rows = tableRows(c), cols = Math.max(...rows.map(r => r.length));
  return `<table class="ftable"><tbody>${rows.map((r, i) => `<tr>${Array.from({ length: cols }, (_, j) => `<td><div class="tc" contenteditable="plaintext-only" spellcheck="false" data-r="${i}" data-c="${j}" aria-label="Hücre ${i + 1}, ${j + 1}">${esc(r[j] || '')}</div></td>`).join('')}</tr>`).join('')}</tbody></table>
    <button class="tAdd tAddCol" data-tadd="col" title="Sütun ekle" aria-label="Sütun ekle"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button>
    <button class="tAdd tAddRow" data-tadd="row" title="Satır ekle" aria-label="Satır ekle"><svg viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg></button>`;
}
const _paintCardT = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind !== 'table') return _paintCardT(el, c, lockedBy, handles, routeIdx);
  if (el.contains(document.activeElement) && document.activeElement.matches('.tc')) return; // keep the caret while typing
  el.innerHTML = tableHTML(c);
};
const _updateCardTb = updateCard;
updateCard = function (el, c, i) {
  _updateCardTb(el, c, i);
  if (c.kind === 'table') el.classList.add('tableCard');
};
function readTable(el) {
  const rows = [];
  el.querySelectorAll('tr').forEach(tr => rows.push([...tr.querySelectorAll('.tc')].map(d => d.textContent.slice(0, 300))));
  return rows;
}
function saveTable(c, rows) {
  send({ type: 'edit', id: c.id }); // always take the lease first: a stale local owner would get the write refused
  c.blocks = [{ t: 'table', rows }];
  send({ type: 'write', id: c.id, data: { blocks: c.blocks } });
}
let tableSave = null;
document.addEventListener('input', e => {
  const cell = e.target.closest?.('.tableCard .tc'); if (!cell) return;
  const el = cell.closest('.card'), c = card(el.dataset.id); if (!c) return;
  clearTimeout(tableSave); tableSave = setTimeout(() => saveTable(c, readTable(el)), 250);
});
document.addEventListener('focusout', e => {
  const cell = e.target.closest?.('.tableCard .tc'); if (!cell) return;
  const el = cell.closest('.card');
  setTimeout(() => {
    if (el.contains(document.activeElement)) return; // moved to another cell
    const c = card(el.dataset.id); if (!c) return;
    clearTimeout(tableSave); saveTable(c, readTable(el)); send({ type: 'release', id: c.id });
    el.dataset.key = ''; render();
  }, 0);
});
// Tab / Enter move between cells, as in a spreadsheet
document.addEventListener('keydown', e => {
  const cell = e.target.closest?.('.tableCard .tc'); if (!cell) return;
  e.stopPropagation();
  const el = cell.closest('.card'), r = +cell.dataset.r, k = +cell.dataset.c;
  const go = (rr, kk) => { const n = el.querySelector(`.tc[data-r="${rr}"][data-c="${kk}"]`); if (n) { n.focus(); getSelection().selectAllChildren(n); getSelection().collapseToEnd(); } };
  if (e.key === 'Tab') { e.preventDefault(); const cols = el.querySelectorAll('tr')[0].querySelectorAll('.tc').length; e.shiftKey ? go(k ? r : r - 1, k ? k - 1 : cols - 1) : go(k + 1 < cols ? r : r + 1, k + 1 < cols ? k + 1 : 0); }
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(r + 1, k); }
  if (e.key === 'Escape') { e.preventDefault(); cell.blur(); }
}, true);
// A cell of a selected table takes the click (to type); otherwise the table drags as a card.
stage.addEventListener('pointerdown', e => {
  const el = e.target.closest?.('.card.tableCard'); if (!el) return;
  const add = e.target.closest('[data-tadd]');
  if (add) {
    e.stopPropagation(); e.preventDefault();
    const c = card(el.dataset.id), rows = readTable(el);
    if (add.dataset.tadd === 'row' && rows.length < 30) rows.push(rows[0].map(() => ''));
    if (add.dataset.tadd === 'col' && rows[0].length < 12) rows.forEach(r => r.push(''));
    saveTable(c, rows); send({ type: 'release', id: c.id }); el.dataset.key = ''; render();
    return;
  }
  if (e.target.closest('.tc') && (S.sel === el.dataset.id)) e.stopPropagation();
}, true);
function addTable() {
  const v = viewCenter();
  send({ type: 'table', x: Math.round(v.x - 180), y: Math.round(v.y - 60) });
  const before = new Set(S.board.cards.map(c => c.id));
  let n = 0; (function pick() { const c = S.board?.cards.find(c => c.kind === 'table' && !before.has(c.id)); if (c) { S.sel = c.id; S.multi.clear(); render(); return; } if (++n < 40) setTimeout(pick, 50); })();
}

/* ---------- bottom bar wiring and FigJam-style tooltips ---------- */
$('#tableBtn').onclick = () => addTable();
addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, [contenteditable]') || !$('#modal').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.shiftKey && e.key.toLowerCase() === 't' && !S.locked) { e.preventDefault(); e.stopImmediatePropagation(); addTable(); }
}, true);
const tip = document.createElement('div');
tip.className = 'barTip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
document.body.append(tip);
let tipT = 0;
document.addEventListener('pointerover', e => {
  const b = e.target.closest?.('[data-tip]');
  clearTimeout(tipT);
  if (!b || e.pointerType === 'touch') { tip.hidden = true; return; }
  tipT = setTimeout(() => {
    tip.innerHTML = `<span>${esc(b.dataset.tip)}</span>${b.dataset.key ? `<kbd>${esc(b.dataset.key)}</kbd>` : ''}`;
    tip.hidden = false;
    const r = b.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, r.left + r.width / 2 - tip.offsetWidth / 2)) + 'px';
    tip.style.top = r.top - tip.offsetHeight - 10 + 'px';
    tip.style.setProperty('--ax', r.left + r.width / 2 - parseFloat(tip.style.left) + 'px');
  }, 350);
});
document.addEventListener('pointerdown', () => { clearTimeout(tipT); tip.hidden = true; }, true);
