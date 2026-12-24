'use strict';
// The moving picture beside the sign-in form: a thought is written down, broken
// into small steps and finished together. Only drawn where there is room for it;
// with reduced motion it stands still on its last moment.
(() => {
  const room = matchMedia('(min-width: 1000px) and (min-height: 560px)'), still = matchMedia('(prefers-reduced-motion: reduce)');
  const box = document.querySelector('#scene'), W = 720, H = 620;
  if (!box) return;
  const svg = (d, more = '') => `<svg viewBox="0 0 24 24" ${more}>${d}</svg>`;
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const t = s => esc(tr(s));
  const NOTE = tr('Cuma günü sunum var ve nereden başlayacağımı bilmiyorum…');
  const CARDS = [['green', 'Konuyu seç', '5', ['Üç fikir yaz', 'Birini seç']], ['blue', 'Kapağı hazırla', '15', ['Başlığı yaz', 'Bir resim bul']], ['coral', 'Prova yap', '10', ['Bir kez sesli oku', 'Süreyi ölç']]];
  const CAPS = ['Aklındakini yaz.', 'Küçük adımlara böl.', 'Birlikte bitir.'];
  const cursor = (id, name, c) => `<div class="scCur" id="${id}" style="--c:${c}"><svg viewBox="0 0 20 20"><path d="M3 2l5.200 14.500 2.300-6 6-2.300z"/></svg><b>${name}</b></div>`;
  const TOOLS = ['<path d="M6 4l5.200 14 2.200-5.800 5.800-2.200z"/>', '<path d="M8 20l1-9 3-7 3 7 1 9z"/>', '<path d="M5 5h14v9l-5 5H5z"/><path d="M19 14h-5v5"/>', '<path d="M4 4h10v10H4z"/><circle cx="15.500" cy="15.500" r="4.500"/>', '<path d="M5 6h14M12 6v13"/>', '<path d="M4 5h16v14H4zM4 10h16M10 5v14"/>', '<circle cx="12" cy="12" r="8"/><path d="M9 14c1.500 1.800 4.500 1.800 6 0M9.500 10v.2M14.500 10v.2"/>', '<path d="M12 5v14M5 12h14"/>'];

  let timers = [], stage, fit;
  const at = (ms, f) => timers.push(setTimeout(f, ms)), $ = s => stage.querySelector(s), $$ = s => [...stage.querySelectorAll(s)];
  const stop = () => { timers.forEach(x => { clearTimeout(x); clearInterval(x); }); timers = []; };
  const move = (id, x, y) => { $(id).style.transform = `translate(${x}px, ${y}px)`; };
  const cap = n => box.querySelectorAll('.scCap span').forEach((e, i) => e.classList.toggle('on', i === n));
  const tick = (card, i) => { const c = $$('.scCard')[card]; c.querySelectorAll('li')[i].classList.add('done'); c.style.setProperty('--p', (i + 1) / 2); if (i) c.classList.add('all'); };

  function draw() {
    box.innerHTML = `<div class="scFit"><div class="scStage" data-user>
      <div class="scPill l"><img src="/static/purjam-logo-outline-dark.svg?v=2" alt=""><span>${t('Bu haftam')}</span></div>
      <div class="scPill r"><i style="background:#e8590c">B</i><i class="em" style="background:#0d99ff">E</i><span class="scTime">${svg('<circle cx="12" cy="12" r="8"/>')}<em>25:00</em></span><b>${t('Paylaş')}</b></div>
      <div class="scNote"><small>${t('Not')}</small><p></p><footer><i>B</i>Bora</footer></div>
      <div class="scSplit">✨ ${t('Küçük adımlara böl')}</div>
      <svg class="scWires" viewBox="0 0 ${W} ${H}"><path pathLength="1" d="M165 296v44"/><path pathLength="1" d="M238 416h24"/><path pathLength="1" d="M458 416h24"/></svg>
      ${CARDS.map(([c, h, min, li], i) => `<div class="scCard ${c}" style="left:${42 + i * 220}px"><small>${t('Görevler')}<u>${t(min + ' dk')}</u></small><h4>${t(h)}</h4><ul>${li.map(x => `<li><i>${svg('<path d="M6 12.500l4 4 8-9"/>')}</i><span>${t(x)}</span></li>`).join('')}</ul><s></s></div>`).join('')}
      <div class="scParty">🎉</div>
      <div class="scTools">${TOOLS.map((d, i) => `<i${i ? '' : ' class="on"'}>${svg(d)}</i>`).join('')}</div>
      ${cursor('scB', 'Bora', '#e8590c')}${cursor('scE', 'Emma', '#0d99ff')}
      <div class="scSay">${t('Kapağı ben yaparım 🙌')}</div>
    </div></div><p class="scCap">${CAPS.map(c => `<span>${t(c)}</span>`).join('')}</p>`;
    stage = box.querySelector('.scStage');
    fit?.disconnect(); fit = new ResizeObserver(() => { const f = box.querySelector('.scFit'); stage.style.scale = Math.min(f.clientWidth / W, f.clientHeight / H, 1.25); }); fit.observe(box.querySelector('.scFit'));
  }
  function end() { // the last moment, for those who want no motion
    stage.classList.add('in', 'note', 'cards', 'emma'); $('.scNote p').textContent = NOTE; tick(0, 0); tick(0, 1); tick(1, 0);
    move('#scB', 196, 470); move('#scE', 420, 452); cap(2);
  }
  function play() {
    stop(); draw();
    if (still.matches) { end(); return; }
    move('#scB', 420, 520); move('#scE', 760, 250); cap(0);
    at(80, () => stage.classList.add('in'));
    at(500, () => move('#scB', 250, 236));
    at(1300, () => stage.classList.add('note'));
    const each = Math.min(45, 1900 / NOTE.length); [...NOTE].forEach((_, i, a) => at(1700 + i * each, () => { $('.scNote p').textContent = a.slice(0, i + 1).join(''); }));
    at(4000, () => { stage.classList.add('split'); move('#scB', 420, 206); });
    at(4900, () => stage.classList.add('press'));
    at(5150, () => { stage.classList.remove('press', 'split'); stage.classList.add('cards'); cap(1); });
    at(6300, () => { stage.classList.add('emma'); move('#scE', 400, 300); });
    let left = 1500; at(6900, () => timers.push(setInterval(() => { left--; $('.scTime em').textContent = `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}`; }, 1000)));
    at(7000, () => { stage.classList.add('focus'); move('#scB', 62, 418); });
    at(7900, () => { tick(0, 0); cap(2); });
    at(8300, () => move('#scB', 62, 443));
    at(8900, () => { tick(0, 1); stage.classList.add('party'); });
    at(9300, () => { stage.classList.add('say'); });
    at(10600, () => { stage.classList.remove('say'); move('#scE', 283, 418); move('#scB', 196, 500); });
    at(11500, () => tick(1, 0));
    at(14200, () => stage.classList.remove('in'));
    at(14900, play);
  }
  const start = () => { stop(); if (room.matches && !document.hidden) play(); else if (!room.matches) { fit?.disconnect(); box.textContent = ''; } };
  room.addEventListener('change', start); still.addEventListener('change', start); document.addEventListener('visibilitychange', start);
  start();
})();
