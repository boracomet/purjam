/* The landing page. The server writes the words (landing.go); what a script says by itself is in #words. */
'use strict';
const WORDS = JSON.parse(document.getElementById('words').textContent);

/* ---- loops that only play while they can be seen, the film window, one scroll loop ---- */
const LP = (() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, t) => a + (b - a) * t, seg = (v, a, b) => clamp((v - a) / (b - a));
  const io = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, out = t => 1 - (1 - t) ** 3, smooth = t => t * t * (3 - 2 * t);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  document.documentElement.classList.toggle('calm', calm.matches);

  // loops: <video class="loop" src data-poster muted loop playsinline preload="none">. Their pictures come when the page itself is there
  const dress = v => { if (v.dataset.poster) { v.poster = v.dataset.poster; delete v.dataset.poster; } };
  addEventListener('load', () => setTimeout(() => $$('video.loop').forEach(dress), 300));
  const go = v => { if (v.on && !v.held && !calm.matches) v.play().catch(() => {}); else v.pause(); };
  const seen = new IntersectionObserver(es => { for (const e of es) { e.target.on = e.isIntersecting; if (e.isIntersecting) dress(e.target); go(e.target); } }, { rootMargin: '4% 0px' });
  const loops = (r = document) => $$('video.loop', r).forEach(v => { v.muted = true; seen.observe(v); });
  const hold = (v, held) => { if (v.held !== held) { v.held = held; go(v); } };

  // the whole film, with sound, in a window: any [data-film]
  let dlg;
  const film = () => {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'film'; dlg.setAttribute('aria-label', WORDS.film);
      dlg.innerHTML = '<button type="button"></button><video controls playsinline preload="metadata" src="/static/landing/purjam-ad.mp4" poster="/static/landing/world.webp"></video>'; $('button', dlg).textContent = WORDS.close; document.body.append(dlg);
      $('button', dlg).onclick = () => dlg.close(); dlg.onclick = e => { if (e.target === dlg) dlg.close(); }; dlg.onclose = () => $('video', dlg).pause();
    }
    dlg.showModal(); const v = $('video', dlg); v.currentTime = 0; v.play().catch(() => {});
  };
  document.addEventListener('click', e => { if (e.target.closest('[data-film]')) { e.preventDefault(); film(); } });

  // one loop for everything that follows the scroll
  const subs = []; let asked = false;
  const run = () => { asked = false; for (const f of subs) f(scrollY, innerHeight); };
  const ask = () => { if (!asked) { asked = true; requestAnimationFrame(run); } };
  addEventListener('scroll', ask, { passive: true }); addEventListener('resize', ask); addEventListener('load', ask);
  const onScroll = f => { subs.push(f); ask(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => loops()); else loops();
  return { $, $$, clamp, mix, seg, io, out, smooth, calm, loops, hold, film, onScroll, ask };
})();

/* ---- 136 languages, one drawing: where the words need more room than there is, the letters get smaller ---- */
function fit() {
  const { $, $$ } = LP, root = document.documentElement, wide = matchMedia('(min-width: 1081px), (min-width: 761px) and (orientation: landscape)').matches, fly = root.classList.contains('fly');
  const shrink = (els, over, least) => { let k = 1; const F = els.map(e => { e.style.fontSize = ''; return parseFloat(getComputedStyle(e).fontSize); }); while (over() && (k -= .04) > least) els.forEach((e, i) => { e.style.fontSize = F[i] * k + 'px'; }); };
  const px = (e, v) => parseFloat(getComputedStyle(e).getPropertyValue(v)) || 1e5, out = e => e.scrollWidth > e.clientWidth + 1, word = (e, room) => { e.style.width = 'min-content'; const w = e.offsetWidth; e.style.width = ''; return w > room; }; // its longest word
  for (const h of $$('h1, h2, .hush, .st .big, .end p, .tag h2')) { const w = wide && fly ? px(h, '--w') : 1e5, most = wide && fly ? px(h, '--h') : 1e5; h.style.maxWidth = ''; if (!wide && h.tagName === 'H1') h.style.maxWidth = out(h) ? '100%' : getComputedStyle(h).maxWidth; shrink([h], () => out(h) || h.offsetWidth > w + 1 || h.offsetHeight > most || wide && fly && h.tagName === 'H2' && word(h, w), .34);
    if (!wide && fly && h.closest('.plan, .write, .design, .present, .talk, .chat, .listen') && h.tagName === 'H2') shrink([h], () => out(h) || h.offsetHeight > parseFloat(getComputedStyle(h).fontSize) * 1.9, .56); } // one word, one line
  if (!fly) return;
  for (const s of $$('.say')) { const w = px(s, '--w'), high = n => s.offsetHeight > parseFloat(getComputedStyle(s).fontSize) * n; if (wide) shrink([s], () => s.offsetWidth > w, .5); else { shrink([s], () => high(3.2), .8); if (high(3.2)) shrink([s], () => high(4), .5); } } // on a phone one line, else two
  for (const n of $$('.st .note')) shrink([n, $('b', n)], () => out(n) || n.scrollHeight > n.clientHeight + 1, .6);
  for (const t of $$('.tiles li')) { const e = $('span', t); shrink(e ? [e] : [t, $('b', t)], () => (e ? word(e, t.clientWidth) || e.offsetHeight > parseFloat(getComputedStyle(e).fontSize) * 2.1 : out(t) || word($('b', t), $('b', t).clientWidth) || t.scrollHeight > t.clientHeight + 1), .5); }
  for (const b of $$('.st .btn, .stops button')) shrink([b], () => out(b), .6);
  // on a phone the clip keeps a good part of its stop, and nothing runs out of a stop that has none
  if (!wide) for (const s of $$('.st')) {
    const text = [...s.children].filter(e => e.matches('h1, h2, .big, .hush')), clip = $('.win, .follow, .voice, .tiles, .screen', s), k = s.classList[1], room = { write: .5, plan: .5, design: .34, chat: .42, ai: .42 }[k];
    const over = () => { if (k === 'hero') return [...s.children].filter(e => !e.matches('.note')).reduce((h, e) => h + e.offsetHeight + 14, 0) > s.clientHeight - 104; if (k === 'now' && text[0].offsetTop < 0) return true; return s.scrollHeight > s.clientHeight + 1 || k === 'talk' && s.clientHeight - text.at(-1).offsetTop - text.at(-1).offsetHeight < Math.min(290, s.clientHeight * .5) || room && clip.offsetHeight < s.clientHeight * room; };
    if (!over()) continue; const F = text.map(e => parseFloat(getComputedStyle(e).fontSize)); for (let q = .96; over() && q > .6; q -= .04) text.forEach((e, i) => { e.style.fontSize = Math.max(13.5, F[i] * q) + 'px'; });
  }
  // the header and the row of stops keep to one line each
  const top = $('.top'), brand = $('.brand'), nav = $('.top nav'), tools = $('.tools'); root.classList.remove('tight', 'tighter');
  for (const c of ['tight', 'tighter']) if (brand.offsetWidth + nav.offsetWidth + 10 > top.clientWidth) root.classList.add(c);
  const row = room => { tools.style.cssText = ''; for (let p = 12, f = 15; tools.children.length && tools.offsetWidth > innerWidth - room && p > 4; p -= 1, f -= .35) { tools.style.setProperty('--p', p + 'px'); tools.style.setProperty('--f', f + 'px'); } return tools.offsetWidth <= innerWidth - room; };
  root.classList.remove('nomap'); if (!row(innerWidth > 1080 ? 330 : 24) && innerWidth > 1080) { root.classList.add('nomap'); row(24); } // long words before the little map
}

/* ---- the languages: each has its own address; the one picked is kept for the app, too ---- */
(() => {
  const root = document.documentElement, box = document.querySelector('.lang'), btn = box.querySelector('button'), list = document.getElementById('langs'), find = list.querySelector('input'), none = list.querySelector('p'), rows = [...list.querySelectorAll('li')], plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const keep = code => { try { localStorage.setItem('purjam-lang', code); } catch {} document.cookie = `purjam-lang=${code};path=/;max-age=31536000;samesite=lax${location.protocol === 'https:' ? ';secure' : ''}`; };
  let names; const name = r => { try { names ??= new Intl.DisplayNames([root.lang], { type: 'language' }); return names.of(r.firstChild.hreflang); } catch { return ''; } }, words = r => r.words ??= plain(r.textContent + ' ' + name(r)); // "almanca" finds Deutsch, too
  const seen = () => rows.filter(r => !r.hidden).map(r => r.firstChild), search = () => { const q = plain(find.value.trim()); for (const r of rows) r.hidden = q && !words(r).includes(q) && r.firstChild.dataset.code.toLowerCase() !== q; none.hidden = seen().length > 0; };
  const open = (on, back) => { list.hidden = !on; btn.setAttribute('aria-expanded', on); if (on) { find.value = ''; search(); const ul = list.querySelector('ul'), cur = list.querySelector('[aria-current]'); const at = rows.indexOf(cur?.parentNode); ul.scrollTop = at > 3 ? rows[at - 3].offsetTop - ul.offsetTop - 6 : 0; /* three whole rows above it */ if (matchMedia('(pointer: fine)').matches) find.focus({ preventScroll: true }); } else if (back) btn.focus({ preventScroll: true }); };
  btn.onclick = () => open(list.hidden); find.oninput = search;
  list.addEventListener('click', e => { const a = e.target.closest('a'); if (!a) return; keep(a.dataset.code); try { sessionStorage.landingY = scrollY; } catch {} }); // the same place in the next language
  document.addEventListener('pointerdown', e => { if (!box.contains(e.target)) open(false); }); box.addEventListener('focusout', e => { if (e.relatedTarget && !box.contains(e.relatedTarget)) open(false); });
  box.addEventListener('keydown', e => { if (list.hidden) return; const all = seen(), i = all.indexOf(document.activeElement); if (e.key === 'Escape') { e.preventDefault(); open(false, true); } else if (e.key === 'Enter' && e.target === find && find.value.trim()) all[0]?.click(); const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (d && all.length) { e.preventDefault(); if (i + d < 0) find.focus(); else all[Math.min(all.length - 1, i + d)].focus(); } });
  // whoever starts from this page starts in the language they read it in
  for (const t of ['pointerdown', 'click']) document.addEventListener(t, e => { if (e.target.closest('a[href="/try"], a[href="/login"]')) keep(root.dataset.code); });

  const gh = document.querySelector('.gh'), n = gh.querySelector('.stars'), short = v => v < 1000 ? String(v) : (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k', tell = () => gh.setAttribute('aria-label', 'PurJam, ' + WORDS.stars.replace('{n}', n.textContent)); tell();
  fetch('/api/github-stars').then(r => r.ok ? r.json() : null).then(j => { if (typeof j?.stars !== 'number') return; n.textContent = short(j.stars); tell(); }).catch(() => {});
})();
/** back to where the visitor was before the language changed */
function stay() { try { const y = sessionStorage.landingY; delete sessionStorage.landingY; if (y) scrollTo({ top: +y, behavior: 'instant' }); } catch {} }

/* The camera: scroll moves it from stop to stop, pulls back between them, and at the end shows the whole canvas. */
(() => {
  const { $, $$, clamp, mix, seg, io, onScroll, loops } = LP;
  // the one next step: the boxes can be ticked, and the scroll ticks them too
  const boxes = $$('.one input'), one = $('.one'), count = () => one.style.setProperty('--d', boxes.filter(b => b.checked).length / 3); boxes.forEach(b => b.onchange = () => { b.mine = true; count(); });

  // the record: PurJam's own, only when asked
  const needle = $('#needle'), deck = $('.deck'); let song;
  needle.onclick = () => { song ??= Object.assign(new Audio('/static/music/highball.mp3'), { loop: true, volume: .7 }); const on = song.paused; if (on) song.play().catch(() => {}); else song.pause(); deck.classList.toggle('spin', on); needle.setAttribute('aria-pressed', on); needleText(); };
  const needleText = () => { needle.textContent = deck.classList.contains('spin') ? WORDS.off : WORDS.on; };

  // the walk starts when there is room for it, and a phone turned on its side gets the plain page
  const root = document.documentElement, flat = matchMedia('(prefers-reduced-motion: reduce), (max-height: 500px) and (pointer: coarse)'); let begun = false;
  const begin = () => { if (!begun) { begun = true; canvas(); } };
  fit(); if (root.classList.contains('fly')) begin(); else stay();
  flat.addEventListener('change', () => { root.classList.toggle('fly', !flat.matches); if (flat.matches) $('.world').style.transform = ''; else begin(); dispatchEvent(new Event('resize')); });

  function canvas() {
  const walk = $('.walk'), view = $('.view'), world = $('.world'), st = $$('.st'), wires = $('.wires'), tools = $('.tools'), bar = $('.bar'), sheet = $('.sheet'), stops = $('.stops'), top = $('.top'), small = matchMedia('(max-width: 760px), (max-width: 1080px) and (orientation: portrait)'), map = $('.map'), cam = $('i', map), end = $('.end'), curs = $$('.cur');
  const WIDE = [[0, 0], [1, 0], [2, 0], [3, 0], [3, 1], [2, 1], [1, 1], [0, 1], [0, 2], [1, 2], [2, 2], [3, 2]], TALL = WIDE.map((_, i) => [i / 4 | 0, i % 4]), N = st.length; 
  st.forEach((s, i) => { s.id = 'stop' + i; });
  const links = st.map((s, i) => { const a = document.createElement('a'); a.href = '#stop' + i; a.textContent = s.dataset.n; a.onclick = e => { e.preventDefault(); to(i); }; tools.append(a); const b = document.createElement('b'); map.prepend(b); return a; }), dots = $$('b', map).reverse();
  const step = () => (walk.offsetHeight - view.offsetHeight) / (N - 1 + 1.6), spot = i => walk.offsetTop + Math.round(i * step()) + 1, to = i => scrollTo({ top: spot(i), behavior: 'smooth' });

  // small screens: a bar that says where you are, a sheet with all the stops, and a place to rest at each one
  const LAST = N - 1 + 1.36, cells = [], jumps = [], rests = [...st, 0].map(() => { const i = document.createElement('i'); i.className = 'snap'; walk.append(i); return i; }), probe = document.createElement('i'); probe.style.cssText = 'position:fixed;visibility:hidden;width:1px;height:100svh'; document.body.append(probe);
  st.forEach((s, i) => { const c = document.createElement('i'), b = document.createElement('button'), k = s.classList[1]; $('.mini').append(c); cells.push(c); b.type = 'button'; b.textContent = s.dataset.n; b.classList.toggle('dark', k === 'present' || k === 'listen'); b.onclick = () => { sheet.close(); to(i); }; stops.append(b); jumps.push(b); });
  $('.where', bar).onclick = () => sheet.showModal(); $('.shut').onclick = () => sheet.close(); sheet.onclick = e => { if (e.target === sheet || e.target.closest('a')) sheet.close(); };
  $('.step', bar).onclick = () => { const n = bar.go; if (n <= N - 1) to(n); else if (n === N) to(LAST); else $('#price').scrollIntoView({ behavior: 'smooth' }); };
  function say() {
    const all = bar.go > N, s = st[Math.max(0, at)], n = bar.go < N ? st[bar.go].dataset.n : bar.go === N ? WORDS.map : WORDS.price;
    $('.where b', bar).textContent = all ? WORDS.map : s.dataset.n; $('.where small', bar).textContent = all ? 'PurJam' : `${Math.max(0, at) + 1} / ${N}`; $('.where', bar).setAttribute('aria-label', `${$('.where b', bar).textContent}, ${Math.max(0, at) + 1} / ${N}. ${WORDS.all}`); $('.step', bar).setAttribute('aria-label', `${WORDS.next}: ${n}`);
  }

  let R = [], S = false, WW = 0, WH = 0, vw = 0, vh = 0, pad = 0, paths = [];
  function measure() {
    if (!root.classList.contains('fly')) return;
    S = small.matches; walk.style.setProperty('--stops', S ? N + .6 : N + 1.6); (S ? TALL : WIDE).forEach(([c, r], i) => { st[i].style.setProperty('--col', c + 1); st[i].style.setProperty('--row', r + 1); });
    vw = view.clientWidth; vh = S ? probe.offsetHeight : view.clientHeight; rests.forEach((r, i) => { r.style.top = Math.round((i < N ? i : LAST) * step()) + 1 + 'px'; }); R = st.map(s => ({ x: s.offsetLeft, y: s.offsetTop, w: s.offsetWidth, h: s.offsetHeight })); WW = world.offsetWidth; WH = world.offsetHeight; pad = S ? 0 : 70;
    wires.innerHTML = ''; paths = R.slice(0, -1).map((a, i) => {
      const b = R[i + 1], p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), side = i === 0 ? 40 : pad, tip = S ? 13 : 26; let d;
      if (S) {
        const [x1, y1, x2, y2, x3, y3, x4, y4] = b.x === a.x ? [a.x + a.w * .5, a.y + a.h + 12, a.x + a.w * .5 - 46, a.y + a.h + 34, a.x + a.w * .5 + 46, b.y - 40, a.x + a.w * .5, b.y - 14] : [a.x + a.w + 12, a.y + a.h * .7, b.x + 10, a.y + a.h * .7, a.x + a.w - 10, b.y + b.h * .3, b.x - 14, b.y + b.h * .3], down = b.x === a.x;
        d = `M${x1} ${y1}C${x2} ${y2} ${x3} ${y3} ${x4} ${y4}` + (down ? `M${x4 - tip} ${y4 - tip}L${x4} ${y4}L${x4 + tip} ${y4 - tip}` : `M${x4 - tip} ${y4 - tip}L${x4} ${y4}L${x4 - tip} ${y4 + tip}`);
      } else if (b.y === a.y) { const s = Math.sign(b.x - a.x), x1 = s > 0 ? a.x + a.w + side + 20 : a.x - side - 20, x2 = s > 0 ? b.x - pad - 24 : b.x + b.w + pad + 24, y1 = a.y + a.h * .5, y2 = b.y + b.h * .42, m = (x1 + x2) / 2; d = `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}M${x2 - s * tip} ${y2 - tip * .8}L${x2} ${y2}L${x2 - s * tip} ${y2 + tip * .8}`; }
      else { const x = a.x + a.w / 2, y1 = a.y + a.h + pad + 20, y2 = b.y - (i === 7 ? 30 : pad + 74); d = `M${x} ${y1}C${x - 120} ${mix(y1, y2, .35)} ${x + 120} ${mix(y1, y2, .65)} ${x} ${y2}M${x - tip * .8} ${y2 - tip}L${x} ${y2}L${x + tip * .8} ${y2 - tip}`; }
      p.setAttribute('d', d); p.setAttribute('pathLength', 1); wires.append(p); return p;
    });
    const k = Math.min(138 / (WW + 900), 92 / (WH + 900)), ox = (138 - WW * k) / 2, oy = (92 - WH * k) / 2; map.k = [k, ox, oy];
    dots.forEach((d, i) => { const r = R[i]; d.style.cssText = `left:${ox + r.x * k}px;top:${oy + r.y * k}px;width:${r.w * k}px;height:${r.h * k}px;background:${getComputedStyle(st[i]).getPropertyValue('--bg') || '#fff'}`; for (const e of [cells[i], jumps[i]]) e.style.setProperty('--bg', getComputedStyle(st[i]).getPropertyValue('--bg') || '#fff'); });
  }
  bar.go = 1; measure(); requestAnimationFrame(() => { stay(); root.classList.add('rests'); }); // only now: the resting places are where they belong
  addEventListener('resize', () => { const was = S; fit(); measure(); if (was !== S) { const i = at; at = -1; arrive(Math.max(0, i)); } }); document.fonts?.ready.then(() => { fit(); measure(); LP.ask(); });

  // where each friend stands at each stop, in parts of the stop
  const OFF = [[[-.06, .5], [.99, .3], [.8, .93], [.3, 1.02]], [[.6, .86], [.86, .92], [.26, .92], [-.1, .45]], [[.4, .18], [1.03, .25], [-.11, .6], [1.08, .8]], [[.2, .86], [1.09, .5], [.76, .84], [-.11, .3]],
    [[.96, .93], [.6, .95], [.78, .84], [-.1, .4]], [[.68, .98], [.15, .06], [.74, -.07], [.2, .95]], [[.74, .8], [.32, .88], [1.08, .4], [.1, .95]], [[.4, .92], [.55, .96], [.7, .92], [.85, .96]],
    [[.93, .34], [2, .2], [2, .6], [2, .9]], [[.42, .93], [.62, .9], [.84, .95], [-.1, .4]], [[.62, .04], [.8, .09], [1.08, .5], [-.1, .6]], [[-.01, .2], [.96, .5], [.93, .14], [.04, .5]]];
  // on a small screen Emma and Maya only come where no clip has cursors of its own
  const OFFS = { 4: [[.08, .84], [.72, .9]], 7: [[.1, .74], [.62, .62]] };
  let at = -1, still;
  function arrive(i) {
    if (i === at) return; at = i; const o2 = OFFS[i]; view.classList.toggle('alone', S && !o2); cells.forEach((c, j) => c.classList.toggle('on', j === i)); jumps.forEach((b, j) => { if (j === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); }); links.forEach((a, j) => { if (j === i) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current'); });
    curs.forEach((c, k) => { const r = R[i], o = S ? o2?.[k / 2] || [.5, .5] : OFF[i][k]; c.style.transitionDelay = k * .12 + 's'; c.style.transform = `translate(${r.x + o[0] * r.w}px,${r.y + o[1] * r.h}px)`; });
    bar.go = i + 1; say();
  }

  onScroll(() => {
    if (!root.classList.contains('fly')) return;
    const box = walk.getBoundingClientRect(), p = clamp(-box.top / Math.max(1, box.height - view.offsetHeight)) * (N - 1 + 1.6), last = N - 1, i = Math.min(last, Math.floor(p)), f = p - i, t = i < last ? (S ? LP.smooth(seg(f, .02, .97)) : io(seg(f, .3, .94))) : io(seg(f, S ? .1 : .3, 1.15)); top.classList.toggle('solid', box.bottom < 90);
    const fit = r => S ? 1 : Math.min(vw * .82 / r.w, (vh - 150) / (r.h + 190)), mid = r => [r.x + r.w / 2, r.y + r.h / 2]; let x, y, z;
    if (i < last) { const a = R[i], b = R[i + 1], A = mid(a), B = mid(b); z = mix(fit(a), fit(b), t) * (1 - (S ? a.x === b.x ? .1 : .5 : .36) * Math.sin(Math.PI * t)); x = mix(A[0], B[0], t); y = mix(A[1], B[1], t); }
    else { const a = R[last], A = mid(a), z2 = S ? Math.min((vw - 24) / WW, (vh - 160) / WH) : Math.min(vw / (WW + 500), vh / (WH + 420)); z = Math.exp(mix(Math.log(fit(a)), Math.log(z2), t)); const k = (1 / z - 1 / fit(a)) / (1 / z2 - 1 / fit(a) || 1); x = mix(A[0], WW / 2, k); y = mix(A[1], WH / 2, k); }
    const dy = S ? -6 : 25 * z - 8; world.style.transform = `translate(${(vw / 2 - x * z).toFixed(2)}px,${(vh / 2 + dy - y * z).toFixed(2)}px) scale(${z.toFixed(5)})`;
    paths.forEach((q, j) => { q.style.strokeDashoffset = 1 - seg(p, j + .22, j + .8); q.style.opacity = p > j + .2 ? 1 : 0; });
    arrive(i < last && t > .5 ? i + 1 : i); const all = i === last && f > .3; if (all) links.forEach(a => a.removeAttribute('aria-current')); const go = i === last ? f > 1 ? N + 1 : N : at + 1; if (go !== bar.go) { bar.go = go; say(); }
    boxes.forEach((b, k) => { if (!b.mine) b.checked = p > (S ? 7.99 : 7.86) + k * (S ? .16 : .14); }); count(); const ring = $('.ring'), r0 = S ? 7.95 : 7.7, r1 = S ? 8.7 : 8.6; ring.style.setProperty('--left', 1 - seg(p, r0, r1)); $('b', ring).textContent = `${String(Math.floor(25 - 25 * seg(p, S ? r0 : 7.8, r1))).padStart(2, '0')}:00`;
    const o = i === last ? seg(f, .85, 1.2) : 0; end.style.setProperty('--o', o); end.classList.toggle('on', o > 0); end.setAttribute('aria-hidden', o < 1); $('a', end).tabIndex = o < 1 ? -1 : 0;
    const [k, ox, oy] = map.k; cam.style.transform = `translate(${ox + (x - vw / 2 / z) * k}px,${oy + (y - vh / 2 / z) * k}px)`; cam.style.width = vw / z * k + 'px'; cam.style.height = vh / z * k + 'px';
    if (song && !song.paused && Math.abs(p - 7) > .8) needle.click();
    view.classList.add('moving'); clearTimeout(still); still = setTimeout(() => view.classList.remove('moving'), 180);
  });

  // the visitor has a name on the canvas, too
  // thirteen little clips at once is a lot for a phone: a few play, in turns
  let turn = 0; const little = $$('.tiles video'), some = () => little.forEach((v, i) => { const rest = S && (i + turn) % 4 > 0; if (rest && !v.held && v.currentTime) { v.pause(); v.load(); } LP.hold(v, rest); }); some(); setInterval(() => { if (S && at === 10 && !document.hidden) { turn++; some(); } }, 2600);

  const you = $('.you'); if (matchMedia('(hover: hover) and (pointer: fine)').matches) { view.addEventListener('pointermove', e => { you.classList.add('on'); you.style.transform = `translate(${e.clientX + 14}px,${e.clientY + 18}px)`; }); view.addEventListener('pointerleave', () => you.classList.remove('on')); }
  }
})();
