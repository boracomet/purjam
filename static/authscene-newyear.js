'use strict';
// The moving picture beside the sign-in form around New Year: four people put up a tree on
// one canvas, hang what they find in the box, and the lights go on when the star is up.
// It stands in for authscene.js, which stays as it is: to bring that one back, change the
// script line in auth.html to it and take out the line of authscene-newyear.css.
(() => {
  const room = matchMedia('(min-width: 1000px) and (min-height: 560px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const box = document.querySelector('#scene'), W = 720, H = 620;
  if (!box) return;
  const svg = (d, more = '') => `<svg viewBox="0 0 24 24" ${more}>${d}</svg>`;
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const t = s => esc(tr(s));
  const WISH = tr('Yeni yıl dileğim: daha çok kahve, daha az telaş.');
  const CAPS = ['Bir ağaç dik.', 'Birlikte süsle.', 'Mutlu yıllar!'];
  const PEOPLE = [['B', 'Bora', '#e8590c'], ['E', 'Emma', '#0d99ff'], ['M', 'Maya', '#9747ff'], ['L', 'Leo', '#e5484d']];
  const TOOLS = ['<path d="M6 4l5.200 14 2.200-5.800 5.800-2.200z"/>', '<path d="M8 20l1-9 3-7 3 7 1 9z"/>', '<path d="M5 5h14v9l-5 5H5z"/><path d="M19 14h-5v5"/>', '<path d="M4 4h10v10H4z"/><circle cx="15.500" cy="15.500" r="4.500"/>', '<path d="M5 6h14M12 6v13"/>', '<path d="M4 5h16v14H4zM4 10h16M10 5v14"/>', '<circle cx="12" cy="12" r="8"/><path d="M9 14c1.500 1.800 4.500 1.800 6 0M9.500 10v.2M14.500 10v.2"/>', '<path d="M12 5v14M5 12h14"/>'];

  // the tree: [top, half its width, foot] of each layer, from the ground up
  const LAYERS = [[318, 184, 490], [234, 146, 398], [158, 108, 304], [100, 70, 212]];
  const layer = ([top, w, foot], i) => {
    const n = 4 - (i > 1), step = 2 * w / n, x = 360 - w, hem = Array.from({ length: n }, () => `q${step / 2} 17 ${step} 0`).join('');
    const d = `M360 ${top}Q${360 - w * .4} ${top + (foot - top) * .62} ${x} ${foot}${hem}Q${360 + w * .4} ${top + (foot - top) * .62} 360 ${top}z`;
    return `<g class="nyLayer" style="--i:${i}">${i ? `<path d="${d}" transform="translate(0 9)" fill="#0b5a37" stroke="#0b5a37" opacity=".22"/>` : ''}<path d="${d}" fill="url(#nyG${i})" stroke="url(#nyG${i})"/></g>`;
  };
  const GREENS = [['#1f9d5b', '#178a4e'], ['#27ac66', '#1c9757'], ['#33ba73', '#26a463'], ['#43c882', '#32b26f']];
  // the string of lights, one stroke of the pen for each layer; every other one goes back
  const STRINGS = ['M312 178Q358 224 413 199', 'M462 285Q374 320 269 264', 'M229 350Q350 422 494 376', 'M530 470Q372 506 202 440'];
  const BULBS = ['#ffd43b', '#ff6b6b', '#74c0fc', '#ffffff', '#da9bff'];

  const ball = c => `<svg viewBox="-17 -22 34 40"><path d="M-4-18h8v6h-8z" fill="#e0a526"/><circle r="14" fill="${c}"/><path d="M-9.500-2.500a10 10 0 0 1 7-7" fill="none" stroke="#fff" stroke-width="2.600" stroke-linecap="round" opacity=".75"/></svg>`;
  const cane = '<svg viewBox="-17 -22 34 40"><path d="M5 15V-7a6.500 6.500 0 0 0-13 0v3" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/><path d="M5 15V-7a6.500 6.500 0 0 0-13 0v3" fill="none" stroke="#e5383b" stroke-width="8" stroke-dasharray="5 5.500"/></svg>';
  const STAR = '<svg viewBox="-30 -30 60 60"><path d="M0-25L7.300-9.800 24-7.700 11.800 3.900 14.900 20.400 0 12.400-14.900 20.400-11.800 3.900-24-7.700-7.300-9.800z" fill="#ffd43b" stroke="#f5a800" stroke-width="3" stroke-linejoin="round"/></svg>';
  // what is in the box: how it looks, who hangs it (in this order), where
  const THINGS = [
    [ball('#e5383b'), 'M', 322, 243], [ball('#339af0'), 'L', 402, 250], [cane, 'M', 258, 421],
    [ball('#ff8fab'), 'L', 446, 339], [STAR, 'B', 360, 92], ['<img src="/static/purjam-logo.svg?v=2" alt="">', 'M', 366, 343],
    [ball('#ffd43b'), 'M', 344, 440], [cane, 'L', 490, 427], [ball('#9775fa'), 'L', 424, 443]];
  const cell = i => [60 + i % 3 * 46, 158 + (i / 3 | 0) * 48];
  // the presents: where, how big, paper and ribbon
  const GIFTS = [[196, 494, 70, 58, '#ffb8a8', '#e5484d'], [448, 484, 66, 68, '#a8daff', '#0d74ce'], [522, 510, 56, 42, '#ffe37e', '#9747ff']];
  const gift = ([x, y, w, h, c, r]) => `<div class="nyGift" style="left:${x}px;top:${y}px"><svg viewBox="-3 -17 ${w + 6} ${h + 20}" width="${w + 6}" height="${h + 20}"><rect y="8" x="3" width="${w - 6}" height="${h - 8}" rx="3" fill="${c}"/><rect width="${w}" height="14" rx="3" fill="${c}"/><path d="M3 14h${w - 6}v4H3z" opacity=".12"/><path d="M${w / 2 - 5} 0h10v${h}h-10z" fill="${r}"/><path d="M${w / 2} 0c-6-16-22-15-19-6 2 5 12 6 19 6zm0 0c6-16 22-15 19-6-2 5-12 6-19 6z" fill="${r}"/></svg></div>`;

  let timers = [], frame = 0, stage, fit;
  const at = (ms, f) => timers.push(setTimeout(f, ms)), $ = s => stage.querySelector(s), $$ = s => [...stage.querySelectorAll(s)];
  const stop = () => { timers.forEach(clearTimeout); timers = []; cancelAnimationFrame(frame); };
  const put = (e, x, y) => { e.style.transform = `translate(${x}px, ${y}px)`; }, move = (who, x, y) => put($('#ny' + who), x, y);
  const cap = n => box.querySelectorAll('.scCap span').forEach((e, i) => e.classList.toggle('on', i === n));
  const tool = n => $$('.scTools i').forEach((e, i) => e.classList.toggle('on', i === n));
  const night = on => { box.classList.toggle('night', on); stage.classList.toggle('lit', on); };

  function draw() {
    box.classList.remove('night'); box.classList.add('newYear');
    box.innerHTML = `<div class="nySnow">${Array.from({ length: 30 }, (_, i) => `<i style="left:${(i * 37 + 11) % 100}%;--s:${3 + i * 7 % 5}px;--t:${7 + i * 5 % 7}s;--d:${-(i * 1.7 % 12)}s;--x:${(i * 13 % 60) - 30}px"></i>`).join('')}</div><div class="scFit"><div class="scStage" data-user>
      <div class="nyGlow"></div>
      <div class="scPill l"><img src="/static/purjam-logo-outline-dark.svg?v=2" alt=""><span>${t('Yılbaşı ağacımız')}</span></div>
      <div class="scPill r">${PEOPLE.map(([k, , c], i) => `<i class="nyFace" style="background:${c};--i:${i}">${k}</i>`).join('')}<b>${t('Paylaş')}</b></div>
      <svg class="nyTree" viewBox="0 0 ${W} ${H}"><defs>${GREENS.map(([a, b], i) => `<linearGradient id="nyG${i}" gradientUnits="userSpaceOnUse" x1="0" x2="${W}"><stop offset=".5" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/></linearGradient>`).join('')}</defs>
        <ellipse class="nyGround" cx="360" cy="552" rx="250" ry="12"/>
        <g class="nyPot"><path d="M345 470h30v50h-30z" fill="#8a5a3b"/><path d="M312 510h96l-10 42h-76z" fill="#e8590c"/><path d="M306 502h108v14H306z" fill="#ff7a33"/></g>
        ${LAYERS.map(layer).join('')}
        <g class="nyStrings">${STRINGS.map(d => `<path d="${d}"/>`).join('')}</g><g class="nyBulbs"></g></svg>
      ${GIFTS.map(gift).join('')}
      <div class="nyBox"><small>${t('Süsler')}</small></div>
      <div class="scNote nyWish"><small>${t('Not')}</small><p></p><footer><i>B</i>Bora</footer></div>
      ${THINGS.map(([d], i) => `<div class="nyThing${i === 4 ? ' star' : ''}"><span>${d}</span></div>`).join('')}
      <div class="scTools">${TOOLS.map(d => `<i>${svg(d)}</i>`).join('')}</div>
      ${PEOPLE.map(([k, name, c]) => `<div class="scCur nyCur" id="ny${k}" style="--c:${c}"><svg viewBox="0 0 20 20"><path d="M3 2l5.200 14.500 2.300-6 6-2.300z"/></svg><b>${name}</b></div>`).join('')}
      <div class="scSay nySay">${t('Yıldızı sen tak ⭐')}</div>
      ${['🎉', '❤️', '✨', '🥳'].map((e, i) => `<div class="nyCheer" style="left:${[214, 474, 268, 520][i]}px;top:${[250, 214, 380, 330][i]}px;--d:${i * .35}s">${e}</div>`).join('')}
    </div></div><p class="scCap">${CAPS.map(c => `<span>${t(c)}</span>`).join('')}</p>`;
    stage = box.querySelector('.scStage'); tool(0);
    THINGS.forEach((_, i) => put($$('.nyThing')[i], ...cell(i)));
    $('.nyBulbs').innerHTML = $$('.nyStrings path').map((p, k) => { // a bulb about every 27 px; "at" says when the pen gets there
      const len = p.getTotalLength(), n = Math.round(len / 27);
      return Array.from({ length: n }, (_, i) => { const f = (i + .5) / n, q = p.getPointAtLength(len * f); return `<g data-at="${k + f}" style="--c:${BULBS[(i + k * 2) % 5]};--d:${-((i * 7 + k * 3) % 10) / 4}s"><circle class="halo" cx="${q.x}" cy="${q.y + 4}" r="11"/><circle cx="${q.x}" cy="${q.y + 4}" r="4.600"/></g>`; }).join('');
    }).join('');
    $$('.nyStrings path').forEach(p => { p.style.strokeDasharray = p.style.strokeDashoffset = p.getTotalLength() + 1; });
    fit?.disconnect(); fit = new ResizeObserver(() => { const f = box.querySelector('.scFit'); stage.style.scale = Math.min(f.clientWidth / W, f.clientHeight / H, 1.25); }); fit.observe(box.querySelector('.scFit'));
  }
  // Emma draws the lights: the line grows under her cursor, and it glides over to the next one
  function lights(each = 640, glide = 260) {
    const lines = $$('.nyStrings path'), lens = lines.map(p => p.getTotalLength()), bulbs = $$('.nyBulbs g'), me = $('#nyE'), from = performance.now();
    const ease = x => x < .5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2, spot = (k, f) => lines[k].getPointAtLength(lens[k] * f);
    me.style.transition = 'opacity .3s';
    const step = now => {
      const s = Math.max(0, now - from), k = Math.min(lines.length - 1, s / (each + glide) | 0), r = s - k * (each + glide), f = ease(Math.min(1, r / each));
      lines.forEach((p, i) => { p.style.strokeDashoffset = i < k ? 0 : i > k ? lens[i] + 1 : (lens[i] + 1) * (1 - f); });
      bulbs.forEach(b => b.classList.toggle('on', +b.dataset.at <= k + f));
      let p = spot(k, f);
      if (r > each && k < lines.length - 1) { const g = ease(Math.min(1, (r - each) / glide)), q = spot(k + 1, 0); p = { x: p.x + (q.x - p.x) * g, y: p.y + (q.y - p.y) * g }; }
      put(me, p.x - 3, p.y - 2);
      if (k < lines.length - 1 || r < each) frame = requestAnimationFrame(step); else me.style.transition = '';
    };
    frame = requestAnimationFrame(step);
  }
  // someone fetches a thing from the box and hangs it; the thing and the cursor travel alike
  function hang(ms, i) {
    const [, who, x, y] = THINGS[i], [cx, cy] = cell(i), e = $$('.nyThing')[i];
    at(ms, () => move(who, cx + 2, cy + 3));
    at(ms + 820, () => { e.classList.add('held'); put(e, x, y); move(who, x + 2, y + 3); });
    at(ms + 1640, () => { e.classList.remove('held'); e.classList.add('hung'); });
  }
  function end() { // the last moment, for those who want no motion
    stage.classList.add('in', 'pot', 'tree', 'all', 'gifts', 'note'); $('.nyWish p').textContent = WISH;
    $$('.nyThing').forEach((e, i) => { put(e, THINGS[i][2], THINGS[i][3]); e.classList.add('hung'); }); $$('.nyGift').forEach(e => e.classList.add('on'));
    $$('.nyStrings path').forEach(p => { p.style.strokeDashoffset = 0; }); $$('.nyBulbs g').forEach(b => b.classList.add('on'));
    move('B', 396, 74); move('E', 196, 318); move('M', 150, 420); move('L', 566, 398); night(true); cap(2);
  }
  function play() {
    stop(); draw();
    if (still.matches) { end(); return; }
    move('B', 470, 590); move('E', 760, 300); move('M', -60, 420); move('L', 760, 480); cap(0);
    at(80, () => stage.classList.add('in'));
    at(400, () => move('B', 372, 524));
    at(1200, () => { stage.classList.add('pot'); });
    at(1500, () => { stage.classList.add('tree'); move('B', 384, 120); });
    at(2700, () => { stage.classList.add('all'); cap(1); });
    // Bora writes a wish, Emma draws the lights, Maya and Leo empty the box
    at(2900, () => { move('B', 676, 226); tool(1); move('E', 309, 176); });
    at(3700, () => stage.classList.add('note'));
    const each = Math.min(48, 2100 / WISH.length); [...WISH].forEach((_, i, a) => at(4000 + i * each, () => { $('.nyWish p').textContent = a.slice(0, i + 1).join(''); }));
    at(3750, () => lights());
    [0, 5, 2, 6].forEach((i, n) => hang(2900 + n * 1800, i)); [1, 3, 8, 7].forEach((i, n) => hang(3800 + n * 1800, i));
    at(7400, () => tool(0));
    GIFTS.forEach(([x, y, w], i) => { at(7300 + i * 750, () => move('E', x + w / 2, y + 10)); at(7950 + i * 750, () => $$('.nyGift')[i].classList.add('on')); });
    at(6400, () => move('B', 600, 290));
    at(10100, () => { move('M', 34, 372); stage.classList.add('say'); });
    hang(10700, 4);
    at(11600, () => stage.classList.remove('say'));
    at(11700, () => { move('M', 150, 372); move('E', 566, 446); });
    at(12450, () => { move('B', 412, 78); move('L', 560, 330); });
    at(12500, () => { night(true); cap(2); });
    at(13300, () => stage.classList.add('cheer'));
    at(14600, () => { move('L', 598, 296); move('E', 540, 420); }); at(15800, () => { move('M', 128, 330); move('B', 436, 96); });
    at(19000, () => { stage.classList.remove('in'); box.classList.remove('night'); });
    at(20000, play);
  }
  const start = () => { stop(); if (room.matches && !document.hidden) play(); else if (!room.matches) { fit?.disconnect(); box.textContent = ''; box.classList.remove('night'); } };
  room.addEventListener('change', start); still.addEventListener('change', start); document.addEventListener('visibilitychange', start);
  start();
})();
