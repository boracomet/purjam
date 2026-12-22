/* The calendar's week: hours down the left, plans at their time. A calendar
   opens as a month; giving a plan a time turns it into a week by itself, unless
   someone has chosen the view (see calView in board.go). */
'use strict';

const HOUR_PX = 44, CAL_STEP = 15; // height of an hour; plans snap to a quarter
const toMin = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const toTime = m => pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
const calSpan = it => (it.time || '') + (it.time && it.end ? '-' + it.end : ''); // what goes to the server
const calHours = c => (c.hours || '8-20').split('-').map(Number);
const isWeek = c => c.view === 'week';
const dayPlus = (s, n) => { const d = parseDay(s); d.setDate(d.getDate() + n); return ymd(d); };
const mondayOf = s => dayPlus(s, -((parseDay(s).getDay() + 6) % 7));
const weekOf = c => mondayOf(S.cal.week[c.id] || today());
// a plan without an end is drawn an hour long
const itemMins = it => { const a = toMin(it.time), b = it.end ? toMin(it.end) : a + 60; return [a, Math.min(1440, Math.max(b, a + CAL_STEP))]; };

// The hours shown: the chosen ones, wider when a plan this week is outside them
function weekRange(c, days) {
  let [a, b] = calHours(c);
  for (const it of c.cal) if (it.time && days.includes(it.date)) { const [x, y] = itemMins(it); a = Math.min(a, Math.floor(x / 60)); b = Math.max(b, Math.ceil(y / 60)); }
  const inp = S.cal.input; if (inp?.card === c.id && inp.time) { a = Math.min(a, +inp.time.slice(0, 2)); b = Math.max(b, +inp.time.slice(0, 2) + 1); }
  return [a, b];
}
// Plans at the same time share the width of the day
function lanes(items) {
  const out = new Map(); let group = [], ends = [], last = -1;
  const close = () => { for (const it of group) out.get(it).n = ends.length; group = []; ends = []; };
  for (const it of [...items].sort((a, b) => itemMins(a)[0] - itemMins(b)[0] || itemMins(b)[1] - itemMins(a)[1])) {
    const [a, b] = itemMins(it);
    if (a >= last) { close(); last = -1; }
    let k = ends.findIndex(e => e <= a); if (k < 0) k = ends.length;
    ends[k] = b; last = Math.max(last, b); group.push(it); out.set(it, { k, n: 1 });
  }
  close(); return out;
}
// 21 – 27 Dec 2026, written the way the reader's language does
function weekName(from) {
  const a = parseDay(from), b = parseDay(dayPlus(from, 6)), o = { day: 'numeric', month: 'short', year: 'numeric' };
  try { return new Intl.DateTimeFormat(LOCALE, o).formatRange(a, b); } catch { return a.toLocaleDateString(LOCALE, o); }
}
function calSwitch(c, busy) {
  const w = isWeek(c), dis = busy ? 'disabled' : '';
  return `<span class="calSeg" role="group"><button data-cal="month" aria-pressed="${!w}" ${dis}>Aylık</button><button data-cal="week" aria-pressed="${w}" ${dis}>Haftalık</button></span>${w && !busy ? `<button class="calNav" data-cal="hours" title="Saat aralığı" aria-label="Saat aralığı">${li('<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>')}</button>` : ''}`;
}
function weekHTML(c, busy, itemHTML, noteHTML, dues) {
  const now = today(), start = weekOf(c), days = Array.from({ length: 7 }, (_, i) => dayPlus(start, i)), [from, to] = weekRange(c, days);
  const inp = S.cal.input?.card === c.id && !busy ? S.cal.input : null, box = d => `<textarea class="calIn" data-add="${d}"${inp.time ? ` data-time="${inp.time}"` : ''} rows="2" placeholder="Örn. 14:30 Dişçi" aria-label="Yeni plan"></textarea>`;
  const cls = (d, i) => `${d === now ? ' today' : ''}${d < now ? ' past' : ''}${i > 4 ? ' wkend' : ''}`;
  const names = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
  const heads = days.map((d, i) => `<div class="calWd">${names[i]}</div>`).join('');
  const tops = days.map((d, i) => `<div class="calCell day${cls(d, i)}" data-date="${d}"><div class="calDay"><span>${parseDay(d).getDate()}</span>${busy ? '' : `<button data-cal="add" title="${esc(longDate(d))}: plan ekle" aria-label="Plan ekle">${I.plus}</button>`}</div>${(dues[d] || []).map(x => noteHTML(x, d)).join('')}${c.cal.filter(it => it.date === d && !it.time).map(itemHTML).join('')}${inp && inp.date === d && !inp.time ? box(d) : ''}</div>`).join('');
  const at = m => (m - from * 60) / 60 * HOUR_PX;
  const cols = days.map((d, i) => {
    const items = c.cal.filter(it => it.date === d && it.time), lane = lanes(items);
    return `<div class="calCol${cls(d, i)}" data-date="${d}">${items.map(it => { const [a, b] = itemMins(it), l = lane.get(it); return `<div class="calSlot${l.n > 1 ? ' slim' : ''}" style="top:${at(a) + 1}px;height:${Math.max(20, at(b) - at(a) - 2)}px;left:${l.k / l.n * 100}%;width:${100 / l.n}%">${itemHTML(it).replace('<b>' + calSpan(it).replace('-', '–'), m => l.n > 1 ? '<b>' + it.time : m)}</div>`; }).join('')}${inp && inp.date === d && inp.time ? `<div class="calSlot new" style="top:${at(toMin(inp.time)) + 1}px">${box(d)}</div>` : ''}${d === now ? '<i class="calLine"></i>' : ''}</div>`;
  }).join('');
  const gut = Array.from({ length: to - from }, (_, i) => `<span style="top:${i * HOUR_PX}px">${pad2(from + i)}:00</span>`).join('');
  return `<div class="calWeek" data-from="${from}" data-to="${to}"><div></div>${heads}<div class="calAll">Tüm gün</div>${tops}<div class="calGut" style="height:${(to - from) * HOUR_PX}px">${gut}</div>${cols}</div>`;
}
// the line at the time it is now
function nowLines() {
  const d = new Date(), m = d.getHours() * 60 + d.getMinutes();
  for (const l of $$('.calLine')) { const w = l.closest('.calWeek'), a = w.dataset.from * 60, b = w.dataset.to * 60; l.hidden = m < a || m > b; l.style.top = (m - a) / 60 * HOUR_PX + 'px'; }
}
setInterval(nowLines, 30000);

// The day and quarter of an hour under a point; `grab` is how far below the plan's top it was taken
function calSpot(x, y, id, grab = 0) {
  const el = document.elementsFromPoint(x, y).find(n => n.matches('.calCell, .calCol')); if (!el || el.closest('.card')?.dataset.id !== id) return null;
  if (!el.matches('.calCol')) return { el, date: el.dataset.date, time: '' };
  const w = el.closest('.calWeek'), r = el.getBoundingClientRect(), a = w.dataset.from * 60, b = w.dataset.to * 60;
  const m = a + (y - grab - r.top) / r.height * (b - a);
  return { el, date: el.dataset.date, time: toTime(Math.max(a, Math.min(b - CAL_STEP, Math.round(m / CAL_STEP) * CAL_STEP))), raw: m };
}
function calGoto(c, view) {
  const wk = S.cal.week[c.id], mo = S.cal.month[c.id], now = today();
  if (view === 'week' && !isWeek(c)) S.cal.week[c.id] = !mo || mo === now.slice(0, 7) ? now : mo + '-01';
  if (view === 'month' && isWeek(c) && wk) S.cal.month[c.id] = dayPlus(mondayOf(wk), 3).slice(0, 7);
  S.cal.input = S.cal.edit = null; send({ type: 'calView', id: c.id, name: view }); render();
}
function calHoursModal(c) {
  const [a, b] = calHours(c), opt = (from, to, on) => Array.from({ length: to - from + 1 }, (_, i) => `<option value="${from + i}"${from + i === on ? ' selected' : ''}>${pad2(from + i)}:00</option>`).join('');
  modal(`<h2>Saat aralığı</h2><p>Bu saatlerin dışında bir plan varsa takvim onu da gösterir.</p>
    <div class="calHr"><label>Başlangıç<select id="calA">${opt(0, 23, a)}</select></label><label>Bitiş<select id="calB">${opt(1, 24, b)}</select></label></div>
    <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep>Kaydet</button></div>`, () => {
    const x = +$('#calA').value, y = +$('#calB').value; if (y <= x) { toast('Bitiş başlangıçtan sonra olmalı'); return false; }
    send({ type: 'calHours', id: c.id, to: x + '-' + y });
  });
}
