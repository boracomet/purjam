// PurJam landing hero: a ~1 minute, looping "real use" demo drawn with
// plain DOM + CSS. A cursor adds notes, drops an image, links the flow,
// searches with ⌘K, asks "Şimdi ne?", breaks a task into steps and starts
// a focus session. Light: its own clock only runs while the demo is on
// screen and the tab is visible; reduced motion shows one still frame.

import { STRINGS_TR, DEMO_TR, COMPARE_MARKS, COMPARE_TR } from '/static/landing-i18n.js';

const demo = document.getElementById('demo');
const stage = document.getElementById('stage');
const caption = document.getElementById('demo-caption');
const chips = [...document.querySelectorAll('.demo-steps li')];
const chipBtns = chips.map((li) => li.querySelector('button'));
const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');

// ---- faces: DiceBear "Notionists" (CC0), drawn from a seed -----------------
const FACE_BG = ['ffd43b', '8ce0b8', '9fd2ff', 'ffb3c4', 'ffc98f', 'd6e4ff', 'c3f0e0', 'ffe3a3'];
function face(seed, bg = 'transparent') {
  return `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(seed)}&backgroundColor=${bg}`;
}
function paintFaces(root = document) {
  root.querySelectorAll('img[data-face]').forEach((img) => {
    const src = face(img.dataset.face, img.dataset.bg);
    if (img.getAttribute('src') !== src) img.src = src;
    img.loading = 'lazy';
    img.decoding = 'async';
  });
}
const NAMES = ['Emma', 'Deniz', 'Selin', 'Arda', 'Mert', 'Zeynep', 'Kaan', 'Ela', 'Can', 'Ayşe', 'Bora', 'Lina', 'Umut', 'Nil', 'Efe', 'Defne'];
const rand = (n) => Math.floor(Math.random() * n);

// ---- language ---------------------------------------------------------------
const _modUrl = new URL(import.meta.url);
const _ver = _modUrl.search || '';
const lang = window.detectLang ? window.detectLang(new URLSearchParams(location.search).get('lang')) : 'en';
const langInfo = window.langMeta ? window.langMeta(lang) : { code: lang, dir: 'ltr' };
document.documentElement.lang = window.langToHtmlTag ? window.langToHtmlTag(lang) : lang;
document.documentElement.dir = langInfo.dir || 'ltr';

const AI_ROW = 12;
let LSTR = STRINGS_TR;
let D = DEMO_TR;
let C = COMPARE_TR;

// English stands in for what a language does not say yet.
if (lang !== 'tr') {
  const load = (code) => import(`/static/landing-i18n/${encodeURIComponent(code)}.js${_ver}`).catch((err) => { console.warn('Could not load landing language', code, err); return {}; });
  const [en, own] = await Promise.all([load('en'), lang === 'en' ? {} : load(lang)]);
  LSTR = { ...STRINGS_TR, ...en.STRINGS, ...own.STRINGS };
  D = own.DEMO || en.DEMO || D;
  C = own.COMPARE || en.COMPARE || C;
  if (own.STRINGS && !own.STRINGS['new.ai'] && en.STRINGS) { // a language still waiting for the 0.6 texts: its old lines on AI and on space are no longer true
    if (own.COMPARE && en.COMPARE) C.rows[AI_ROW] = en.COMPARE.rows[AI_ROW];
    LSTR['price.lead'] = en.STRINGS['price.lead'];
  }
}

const MARK = { yes: '✓', no: '—', partial: '◐', unknown: '?' };
function renderCompare() {
  const cell = (mk, note) => `<td><span class="mk ${mk}" aria-hidden="true">${MARK[mk]}</span>${note}</td>`;
  document.getElementById('cmp-rows').innerHTML = C.rows
    .map((r, idx) => {
      const m = COMPARE_MARKS[idx] || ['yes', 'yes'];
      return `<tr><th scope="row">${r[0]}</th>${cell(m[0], r[1])}${cell(m[1], r[2])}</tr>`;
    }).join('');
  document.getElementById('cmp-pur').innerHTML = C.pur.map((t) => `<li>${t}</li>`).join('');
  document.getElementById('cmp-fig').innerHTML = C.fig.map((t) => `<li>${t}</li>`).join('');
}

function applyLang() {
  const swap = (sel, get, set) => document.querySelectorAll(sel).forEach((n) => {
    const key = n.getAttribute(sel.slice(1, -1));
    if (n.dataset.trOrig === undefined) n.dataset.trOrig = get(n);
    set(n, lang !== 'tr' && LSTR[key] !== undefined ? LSTR[key] : n.dataset.trOrig);
  });
  swap('[data-i18n]', (n) => n.innerHTML, (n, v) => { n.innerHTML = v; });
  swap('[data-i18n-aria]', (n) => n.getAttribute('aria-label'), (n, v) => n.setAttribute('aria-label', v));
  swap('[data-i18n-content]', (n) => n.getAttribute('content'), (n, v) => n.setAttribute('content', v));
  renderCompare();
  document.querySelectorAll('#room .task').forEach((t, i) => { t.textContent = D.roomTasks[i % D.roomTasks.length]; });
}

// The headline is written for a few short words; other languages need more.
// Make it smaller until it takes at most four lines and its marked part fits.
function fitTitle() {
  const h = document.querySelector('.hero h1'), em = h?.querySelector('em');
  if (!h) return;
  em?.classList.remove('wraps');
  let k = 1;
  const tooBig = () => h.scrollWidth > h.clientWidth + 1 || h.offsetHeight > parseFloat(getComputedStyle(h).fontSize) * .98 * (innerWidth < 700 ? 5.2 : 3.2);
  h.style.setProperty('--h1', k);
  while (tooBig() && k > .62) h.style.setProperty('--h1', k = +(k - .06).toFixed(2));
  if (em && h.scrollWidth > h.clientWidth + 1) em.classList.add('wraps');
}
let fitW = 0;
const refit = () => { if (fitW !== innerWidth) { fitW = innerWidth; fitTitle(); } };
addEventListener('resize', refit);
document.fonts?.ready.then(fitTitle);

if (window.mountLangPicker) {
  const host = document.getElementById('langPickerMount');
  if (host) {
    window.mountLangPicker(host, {
      lang,
      title: LSTR['lang.title'] || 'Dil',
      searchPlaceholder: LSTR['lang.search'] || 'Dil ara…',
      emptyText: LSTR['lang.empty'] || 'Sonuç yok',
    });
  }
}

// Positions in stage pixels for a wide and a narrow (phone) frame.
const LAYOUTS = {
  wide: { name: 'wide', w: 1000, h: 580, n1: [110, 120], n2: [360, 100], n3: [150, 350], n4: [430, 330],
    img: [650, 130, 220, 160], me: [560, 460], ece: [860, 420] },
  narrow: { name: 'narrow', w: 420, h: 640, n1: [24, 84], n2: [252, 84], n3: [24, 336], n4: [252, 420],
    img: [222, 248, 176, 128], me: [200, 520], ece: [360, 600] },
};

const ICON = {
  pointer: '<svg viewBox="0 0 24 24"><path d="M5 3l14 7-6 2-2 6z"/></svg>',
  hand: '<svg viewBox="0 0 24 24"><path d="M8 13V6a1.5 1.5 0 013 0v5m0-6a1.5 1.5 0 013 0v6m0-4a1.5 1.5 0 013 0v7a6 6 0 01-6 6h-1a6 6 0 01-5-3l-2-4a1.5 1.5 0 012.5-1.5L8 15"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M4 6h3M4 12h3M4 18h3M10 6h10M10 12h10M10 18h10"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M7 3h7l4 4v14H7zM14 3v4h4M10 12h5M10 16h5"/></svg>',
  image: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg>',
  cursor: '<svg viewBox="0 0 20 20"><path d="M2 2l6 16 2.4-6.6L17 9z"/></svg>',
};

// a search hit; the part that matches the query is marked
function hitRow(k, sw, [a, b], kind) {
  const q = D.query.toLowerCase();
  const html = a.toLowerCase().startsWith(q) ? `<mark>${a}</mark>${b}` : `${a}<mark>${b}</mark>`;
  return `<li data-k="${k}"><span class="sw ${sw}"></span><span>${html}</span><small>${kind}</small></li>`;
}

function template(L) {
  return `
  <div class="d-bar d-left"><img src="/static/purjam-logo.svg?v=2" alt=""><b>${D.board}</b><span class="d-sep wide-only"></span><span class="wide-only">${D.canvases}</span></div>
  <div class="d-bar d-right">
    <span class="d-faces wide-only"><img class="face" data-face="Emma" data-bg="bfe8c8" alt="" style="--c:#bfe8c8"><img class="face" data-face="Selin" data-bg="fde79a" alt="" style="--c:#fde79a"></span>
    <button class="d-next" data-k="next" tabindex="-1">${D.next}</button>
    <span class="d-timer" data-k="timer"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8"/></svg><b data-k="time">25:00</b></span>
    <span class="d-share wide-only">${D.share}</span>
  </div>
  <svg class="d-links" data-k="links" viewBox="0 0 ${L.w} ${L.h}"></svg>
  <div data-k="layer"></div>
  <div class="d-tools">
    <span class="on">${ICON.pointer}</span><span class="wide-only">${ICON.hand}</span>
    <span class="tb-note"><i></i></span><span>${ICON.check}</span><span>${ICON.doc}</span>
    <span data-k="tbImg">${ICON.image}</span><span>GIF</span>
  </div>
  <div class="d-lofi" data-k="lofi"><span class="eq"><i></i><i></i><i></i></span>${D.lofi}</div>
  <div class="d-toast" data-k="toast">${D.toast}</div>
  <div class="d-search" data-k="search">
    <div class="d-input">🔍 <span data-k="q"></span><kbd>⌘K</kbd></div>
    <ul>
      ${hitRow('r1', 'b', D.hit, D.kindNote)}
      ${hitRow('r2', 'd', D.hit2, D.kindDoc)}
    </ul>
  </div>
  <div class="d-pop" data-k="pop"><small>${D.next}</small><b data-k="popTitle">…</b><span data-k="popMeta"></span></div>
  <div class="d-cursor ece" data-k="ece">${ICON.cursor}<span><img class="face" data-face="Emma" data-bg="ffffff" alt="">Emma</span></div>
  <div class="d-cursor me" data-k="me">${ICON.cursor}</div>`;
}

// ---- clock: advances only while the demo is visible -----------------------
const ABORT = Symbol('abort');
let clock = 0, last = 0, visible = true, gen = 0, instant = false;
let fast = false, skipTo = -1; // set when a step chip is clicked: run quietly up to that step
let timers = [];

function active() { return visible && !document.hidden; }
function tick(t) {
  requestAnimationFrame(tick);
  const dt = last ? Math.min(t - last, 400) : 0; // cap only guards long stalls
  last = t;
  if (!active() || !timers.length) return;
  clock += dt;
  const due = timers.filter((x) => x.at <= clock);
  if (!due.length) return;
  timers = timers.filter((x) => x.at > clock);
  due.forEach((x) => x.res());
}
function wait(ms) {
  if (instant || fast) return Promise.resolve();
  const g = gen;
  return new Promise((res, rej) => timers.push({ at: clock + ms, res: () => (g === gen ? res() : rej(ABORT)), rej }));
}
function abortAll() {
  gen++;
  const old = timers; timers = [];
  old.forEach((x) => x.rej(ABORT));
}
const quiet = (p) => p.catch((e) => { if (e !== ABORT) console.error(e); });

// ---- helpers ---------------------------------------------------------------
let K = {}, L = LAYOUTS.wide, scale = 1;

function el(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
function centerOf(node) {
  const r = node.getBoundingClientRect(), s = stage.getBoundingClientRect();
  return { x: (r.left + r.width / 2 - s.left) / scale, y: (r.top + r.height / 2 - s.top) / scale };
}
async function move(cur, x, y, ms = 700) {
  cur.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.2,1)`;
  cur.style.transform = `translate(${x}px, ${y}px)`;
  await wait(ms);
}
async function click(cur) {
  cur.classList.remove('click');
  void cur.offsetWidth;
  cur.classList.add('click');
  await wait(220);
}
async function type(node, text, per = 65) {
  node.classList.add('typing');
  for (let i = 1; i <= text.length; i++) {
    node.textContent = text.slice(0, i);
    await wait(per + (i % 3) * 12);
  }
  node.textContent = text;
  node.classList.remove('typing');
}
function phase(i) {
  if (fast && i >= skipTo) { // reached the chosen step: show it settled, then animate again
    fast = false; skipTo = -1;
    void stage.offsetWidth;
    if (!instant) stage.classList.remove('instant');
  }
  chips.forEach((c, j) => {
    c.classList.toggle('on', j === i); c.classList.toggle('done', j < i);
    if (j === i) chipBtns[j].setAttribute('aria-current', 'step'); else chipBtns[j].removeAttribute('aria-current');
  });
  caption.textContent = i >= 0 ? D.captions[i] : D.intro;
}

async function newNote(cur, color, pos, title, body, who) {
  await move(cur, pos[0] + 46, pos[1] + 54, 750);
  await click(cur);
  const n = el(`<div class="dn ${color}"><div class="dn-head">${D.note}</div><div class="dn-title"></div><div class="dn-body"></div>
    <div class="dn-foot"><img class="face" src="${face(who === 'Emma' ? 'Emma' : 'Bora', 'ffffff')}" alt="">${who} · ${D.now}</div><span class="badge"></span></div>`);
  n.style.left = pos[0] + 'px';
  n.style.top = pos[1] + 'px';
  n.dataset.x = pos[0]; n.dataset.y = pos[1];
  K.layer.append(n);
  void n.offsetWidth;
  n.classList.add('in');
  await wait(300);
  await type(n.querySelector('.dn-title'), title);
  if (body) await type(n.querySelector('.dn-body'), body, 30);
  return n;
}

function anchor(n, side) {
  const x = +n.dataset.x, y = +n.dataset.y, w = 140, h = n.offsetHeight || 140;
  if (side === 'r') return [x + w, y + h / 2, 1, 0];
  if (side === 'l') return [x, y + h / 2, -1, 0];
  if (side === 'b') return [x + w / 2, y + h, 0, 1];
  return [x + w / 2, y, 0, -1];
}
function curve(a, b) {
  const k = Math.max(40, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.4);
  return `M${a[0]} ${a[1]} C${a[0] + a[2] * k} ${a[1] + a[3] * k} ${b[0] + b[2] * k} ${b[1] + b[3] * k} ${b[0]} ${b[1]}`;
}
function svgPath(cls, d) {
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('class', cls);
  p.setAttribute('d', d);
  K.links.append(p);
  return p;
}
async function connect(cur, from, fs, to, ts) {
  const a = anchor(from, fs), b = anchor(to, ts);
  await move(cur, a[0], a[1], 600);
  await click(cur);
  const p = svgPath('link', curve(a, b));
  const len = p.getTotalLength();
  p.style.strokeDasharray = len;
  p.style.strokeDashoffset = len;
  void p.getBoundingClientRect();
  p.style.strokeDashoffset = 0;
  await move(cur, b[0], b[1], 900);
  // arrowhead: a small triangle pointing into the target's side
  const [bx, by, nx, ny] = b, px = -ny, py = nx;
  svgPath('arrow', `M${bx} ${by} L${bx + nx * 9 + px * 5} ${by + ny * 9 + py * 5} L${bx + nx * 9 - px * 5} ${by + ny * 9 - py * 5}Z`);
  await wait(250);
}

// ---- the scenario ----------------------------------------------------------
async function scene() {
  const { me, ece } = K;
  me.style.transform = `translate(${L.me[0]}px, ${L.me[1]}px)`;
  ece.style.transform = `translate(${L.ece[0]}px, ${L.ece[1]}px)`;
  phase(-1);
  await wait(900);

  // 1. Notes. Emma adds one at the same time.
  phase(0);
  const eceJob = (async () => {
    await wait(2600);
    return newNote(ece, 'g', L.n4, ...D.n4, 'Emma');
  })();
  eceJob.catch(() => {});
  const n1 = await newNote(me, 'y', L.n1, ...D.n1, D.you);
  const n2 = await newNote(me, 'p', L.n2, ...D.n2, D.you);
  const n3 = await newNote(me, 'b', L.n3, ...D.n3, D.you);
  const n4 = await eceJob;
  quiet(move(ece, L.ece[0] - 40, L.ece[1] - 30, 1600));
  await wait(1400);

  // 2. Image
  phase(1);
  const tb = centerOf(K.tbImg);
  await move(me, tb.x, tb.y, 900);
  K.tbImg.classList.add('on');
  await click(me);
  const [ix, iy, iw, ih] = L.img;
  const img = el(`<div class="dimg"><div class="art"></div><small>${D.img}</small></div>`);
  Object.assign(img.style, { width: iw + 'px', height: ih + 'px', left: tb.x + 'px', top: (tb.y - 40) + 'px', transform: 'scale(.3)', opacity: '0' });
  K.layer.append(img);
  void img.offsetWidth;
  img.style.opacity = '1';
  await wait(250);
  Object.assign(img.style, { left: ix + 'px', top: iy + 'px', transform: 'none' });
  await move(me, ix + iw / 2, iy + ih / 2, 900);
  await click(me);
  K.tbImg.classList.remove('on');
  await wait(1600);

  // 3. Flow: connect the notes
  phase(2);
  await connect(me, n1, 'r', n2, 'l');
  await connect(me, n1, 'b', n3, 't');
  await connect(me, n3, 'r', n4, 'l');
  await wait(1600);

  // 4. ⌘K search
  phase(3);
  K.search.classList.add('in');
  await wait(500);
  await type(K.q, D.query, 140);
  K.r1.classList.add('in', 'hit');
  await wait(150);
  K.r2.classList.add('in');
  await wait(1300);
  K.search.classList.remove('in');
  n3.classList.add('ping');
  await move(me, +n3.dataset.x + 90, +n3.dataset.y + 70, 700);
  await wait(1500);
  n3.classList.remove('ping');

  // 5. Şimdi ne?
  phase(4);
  const nb = centerOf(K.next);
  await move(me, nb.x, nb.y, 900);
  await click(me);
  K.pop.classList.add('in');
  const spin = [D.n2[0], D.n3[0], D.n4[0], D.n1[0]];
  for (let i = 0; i < 10; i++) {
    K.popTitle.textContent = spin[i % spin.length];
    await wait(90 + i * 28);
  }
  K.popTitle.textContent = D.n1[0];
  K.popMeta.textContent = D.pickMeta;
  n1.classList.add('ping');
  await wait(2200);
  K.pop.classList.remove('in');
  n1.classList.remove('ping');

  // 6. Break into steps
  phase(5);
  await move(me, +n1.dataset.x + 120, +n1.dataset.y + 20, 800);
  const tip = el(`<div class="d-tip">${D.split}</div>`);
  tip.style.left = (+n1.dataset.x + 96) + 'px';
  tip.style.top = (+n1.dataset.y - 34) + 'px';
  K.layer.append(tip);
  void tip.offsetWidth;
  tip.classList.add('in');
  await move(me, +n1.dataset.x + 140, +n1.dataset.y - 20, 500);
  await click(me);
  tip.classList.remove('in');
  n1.classList.add('tall');
  const body = n1.querySelector('.dn-body');
  body.innerHTML = `<ul class="dn-steps">${D.steps.map((t) => `<li><b></b>${t}</li>`).join('')}</ul>`;
  const steps = [...body.querySelectorAll('li')];
  for (const s of steps) { await wait(550); s.classList.add('in'); }
  await wait(1600);
  if (instant) { phase(-1); return; } // reduced motion: stop on a full, calm frame

  // 7. Focus
  phase(6);
  const tm = centerOf(K.timer);
  await move(me, tm.x, tm.y, 900);
  await click(me);
  stage.classList.add('focus');
  [n1, n3, n4].forEach((n, i) => {
    n.classList.add('route');
    const b = n.querySelector('.badge');
    b.textContent = i + 1;
    b.style.transitionDelay = i * 0.2 + 's';
    b.classList.add('in');
  });
  n1.classList.add('current');
  const a1 = anchor(n1, 'l'), a3 = anchor(n3, 'l'), a4 = anchor(n4, 'b');
  const r = svgPath('route', `M${a1[0]} ${a1[1]} C${a1[0] - 70} ${a1[1] + 60} ${a3[0] - 70} ${a3[1] - 40} ${a3[0]} ${a3[1]} S${a4[0]} ${a4[1] + 90} ${a4[0]} ${a4[1]}`);
  void r.getBoundingClientRect();
  r.classList.add('in');
  K.lofi.classList.add('in');
  let sec = 25 * 60;
  const ring = K.timer.querySelector('circle');
  quiet((async () => {
    for (;;) {
      await wait(1000);
      sec--;
      K.time.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
      ring.style.strokeDashoffset = (50.3 * (1 - sec / 1500)).toFixed(2);
    }
  })());
  await wait(1200);
  for (const s of steps) {
    const c = centerOf(s.querySelector('b'));
    await move(me, c.x, c.y, 700);
    await click(me);
    s.classList.add('ok');
    await wait(1500);
  }
  n1.classList.add('done');
  n1.classList.remove('current');
  n1.querySelector('.badge').textContent = '✓';
  n3.classList.add('current');
  K.toast.classList.add('in');
  await move(me, +n3.dataset.x + 100, +n3.dataset.y + 90, 1000);
  await wait(3000);
  K.toast.classList.remove('in');
  await wait(1200);
  stage.classList.add('out');
  await wait(900);
}

// ---- build, size and loop --------------------------------------------------
function pickLayout() {
  return demo.clientWidth < 640 ? LAYOUTS.narrow : LAYOUTS.wide;
}
function fit() {
  scale = Math.min(demo.clientWidth / L.w, 1.12);
  stage.style.transform = `scale(${scale})`;
  demo.style.height = Math.round(L.h * scale) + 'px';
}
function build() {
  abortAll(); // stop jobs left from the last round (e.g. the focus timer)
  L = pickLayout();
  stage.className = `stage ${L.name}${instant || fast ? ' instant' : ''}`;
  stage.style.width = L.w + 'px';
  stage.style.height = L.h + 'px';
  stage.innerHTML = template(L);
  paintFaces(stage);
  K = {};
  stage.querySelectorAll('[data-k]').forEach((n) => { K[n.dataset.k] = n; });
  fit();
}

async function run() {
  for (;;) {
    instant = reduce.matches;
    build();
    try {
      await scene();
      if (instant) return; // one still frame
    } catch (e) {
      if (e !== ABORT) { console.error(e); return; }
    }
  }
}

new ResizeObserver(() => {
  if (pickLayout() === L) { fit(); return; }
  if (instant) { build(); quiet(scene()); } else abortAll();
}).observe(demo);
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  stage.classList.toggle('paused', !active());
}).observe(demo);
document.addEventListener('visibilitychange', () => stage.classList.toggle('paused', !active()));
reduce.addEventListener('change', () => { if (reduce.matches && !instant) abortAll(); });

// a step chip restarts the demo and plays from that step
chipBtns.forEach((b, i) => b.addEventListener('click', () => {
  if (instant) return; // reduced motion keeps its still frame
  skipTo = i; fast = i > 0;
  abortAll();
}));

// ---- lists that change a picture: what to do with it, templates --------------
document.querySelectorAll('.pickable').forEach((box) => {
  const tabs = [...box.querySelectorAll('[role=tab]')], panels = [...box.querySelectorAll('[role=tabpanel]')];
  const wide = window.matchMedia('(min-width: 861px)'), list = box.querySelector('.pk-list');
  const turn = () => list.setAttribute('aria-orientation', wide.matches ? 'vertical' : 'horizontal');
  wide.addEventListener('change', turn); turn();
  const open = (i, focus) => {
    tabs.forEach((t, j) => { t.setAttribute('aria-selected', String(i === j)); t.tabIndex = i === j ? 0 : -1; panels[j].hidden = i !== j; });
    if (focus) tabs[i].focus();
    if (!wide.matches) list.scrollTo({ left: tabs[i].offsetLeft - list.clientWidth / 2 + tabs[i].offsetWidth / 2, behavior: reduce.matches ? 'auto' : 'smooth' });
  };
  tabs.forEach((t, i) => t.addEventListener('click', () => open(i)));
  list.addEventListener('keydown', (e) => {
    const rtl = document.documentElement.dir === 'rtl' && !wide.matches, i = tabs.indexOf(document.activeElement), n = tabs.length;
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, ArrowRight: i + (rtl ? -1 : 1), ArrowLeft: i + (rtl ? 1 : -1), Home: 0, End: n - 1 }[e.key];
    if (to === undefined || i < 0) return;
    e.preventDefault(); open((to + n) % n, true);
  });
});
// "Start with this template": the app puts it on the canvas it opens (access.js)
document.querySelectorAll('[data-tpl]').forEach((a) => a.addEventListener('click', () => { try { sessionStorage.startTpl = a.dataset.tpl; } catch (_) {} }));

// ---- body-doubling room: six random faces, one shuffle button --------------
const room = document.getElementById('room');
function fillRoom(animate) {
  const pool = [...NAMES].sort(() => Math.random() - .5).slice(0, 6);
  const tasks = D.roomTasks;
  const html = pool.map((n, i) => `<div class="tile${i === 1 ? ' talk' : ''}" style="--c:#${FACE_BG[(i + rand(3)) % FACE_BG.length]}">
    <img class="face" data-face="${n}-${rand(9999)}" alt=""><small>${n}</small><span class="task">${tasks[i % tasks.length]}</span></div>`).join('');
  if (!animate || reduce.matches) { room.innerHTML = html; paintFaces(room); return; }
  room.querySelectorAll('.tile').forEach((t) => t.classList.add('pop'));
  setTimeout(() => { room.innerHTML = html; paintFaces(room); }, 180);
}
document.getElementById('shuffle').addEventListener('click', () => fillRoom(true));
// whoever "talks" moves around now and then
setInterval(() => {
  if (reduce.matches || document.hidden) return;
  const tiles = room.querySelectorAll('.tile');
  tiles.forEach((t) => t.classList.remove('talk'));
  if (tiles.length) tiles[rand(tiles.length)].classList.add('talk');
}, 2600);

// ---- a strip of faces in the final call to action --------------------------
const strip = document.getElementById('marquee');
const stripFaces = Array.from({ length: 14 }, (_, i) => `<img class="face" data-face="purjam-${i * 7 + 3}" data-bg="${FACE_BG[i % FACE_BG.length]}" alt="">`).join('');
strip.innerHTML = stripFaces + stripFaces; // twice, so the loop is seamless

applyLang(); refit();
fillRoom(false);
paintFaces();
requestAnimationFrame(tick);
run();
story();

// ---- the story: five screens over one 3D scene (landing3d.js) ----------------
// The words are ordinary text on the page. With WebGL the scene stands behind
// them and follows the scroll; without it, or with data saving on, they are
// simply read one after another.
function story() {
  const root = document.documentElement, box = document.getElementById('hikaye'), host = document.getElementById('stage3d');
  const beats = [...box.querySelectorAll('.beat')], bar = host.querySelector('.st-bar'), links = [...host.querySelectorAll('.st-rail a')];
  const top = document.querySelector('.top'), btn = document.getElementById('st-still');
  const can = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (_) { return false; } };
  if (navigator.connection?.saveData || !can()) return;
  root.classList.add('is3d');
  if (location.hash.length > 1) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' }); // the page just got longer

  // where the middle of the window is between the middles of the screens
  let mids = [], vh = innerHeight, scene = null;
  const measure = () => { vh = innerHeight; const y = box.getBoundingClientRect().top; mids = beats.map((b) => { const r = b.getBoundingClientRect(); return r.top - y + r.height / 2; }); };
  const where = () => {
    const mid = vh / 2 - box.getBoundingClientRect().top, n = mids.length - 1;
    if (mid <= mids[0]) return 0;
    for (let i = 0; i < n; i++) if (mid < mids[i + 1]) return i + (mid - mids[i]) / (mids[i + 1] - mids[i]);
    return n;
  };
  const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  function show(p) {
    beats.forEach((b, i) => { const o = 1 - smooth(.24, .44, Math.abs(p - i)); b.style.setProperty('--o', o.toFixed(3)); b.classList.toggle('away', o < .01); });
    const now = Math.round(p), dark = p > 3.52, below = box.getBoundingClientRect().bottom;
    bar.classList.toggle('in', p > .5); bar.classList.toggle('night', dark); top.classList.toggle('night', dark && below > 40);
    links.forEach((a, i) => { a.style.setProperty('--f', Math.min(1, Math.max(0, p - i - .5)).toFixed(3)); if (i + 1 === now) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
  }
  const onScroll = () => { const p = where(); if (scene) scene.go(p); else show(p); if (box.getBoundingClientRect().bottom < 60) top.classList.remove('night'); else if (p > 3.52) top.classList.add('night'); };
  const again = () => { measure(); onScroll(); };
  new ResizeObserver(again).observe(box); addEventListener('resize', again); addEventListener('scroll', onScroll, { passive: true });
  measure(); show(where());

  // the cards in the scene say what the page already says in this language
  const said = (key) => document.querySelector(`[data-i18n="${key}"]`)?.textContent.trim() || '';
  const words = () => ({
    task: D.n1[0], steps: D.steps, min: D.pickMeta.split('·')[0].trim(), n1: D.n2, n2: D.n3, n3: D.n4,
    kan: ['tools.todo', 'm.doing', 'm.done'].map(said), slide: said('m.plan'), msg1: said('m.msg1'), msg2: said('m.msg2'), ai: said('m.ai'),
    month: new Intl.DateTimeFormat(root.lang, { month: 'long' }).format(new Date()), chips: [D.roomTasks[0], D.roomTasks[5], D.roomTasks[3]],
  });

  // hold it still: for anyone the movement distracts, remembered on this device
  let held = reduce.matches; try { held = held || localStorage.landingStill === '1'; } catch (_) {}
  const label = () => { btn.setAttribute('aria-pressed', String(held)); btn.querySelector('span').textContent = LSTR[held ? 'st.start' : 'st.stop']; };
  btn.hidden = reduce.matches; label();
  btn.addEventListener('click', () => { held = !held; try { localStorage.landingStill = held ? '1' : ''; } catch (_) {} label(); scene?.setMoving(!held); });

  import(`/static/landing3d.js${_ver}`).then(async ({ mountScene }) => {
    const s = mountScene(host, { text: words(), face: (n) => face(n), still: reduce.matches });
    s.setMoving(!held); s.jump(where()); await s.ready;
    scene = s; s.onStep(show); s.go(where());
  }).catch((err) => { console.warn('The 3D scene did not start', err); root.classList.remove('is3d'); top.classList.remove('night'); removeEventListener('scroll', onScroll); });
}

// GitHub star count next to the repo link; stays hidden when it is unknown.
fetch('/api/github-stars').then(r => r.ok ? r.json() : null).then(j => {
  if (!j || typeof j.stars !== 'number') return;
  const el = document.getElementById('ghStars');
  el.querySelector('b').textContent = j.stars >= 1000 ? (j.stars / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(j.stars);
  el.hidden = false;
}).catch(() => {});
