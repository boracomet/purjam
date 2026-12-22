'use strict';
/* Design pages: the toolbar, the panel on the right, the layers on the left,
   the ready-made parts, the menu and saving frames as pictures. See design.js. */

document.body.insertAdjacentHTML('beforeend', `
<nav class="pill toolbar dzBar" id="dzBar" aria-label="Tasarım araçları"></nav>
<div class="panel dzPop" id="dzPop" role="dialog" hidden></div>
<aside class="panel dzProps" id="dzProps" aria-label="Özellikler"></aside>
<div class="dzStart" id="dzStart" hidden></div>`);

const dI = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const DZ_TOOLS = [
  ['select', 'Seç', 'V', '<path d="M5 3l14 8-6 1.5L10 19z"/>'], ['hand', 'Kaydır', 'H', '<path d="M8 11V5a1.5 1.5 0 0 1 3 0v5M11 10V4a1.5 1.5 0 0 1 3 0v6M14 10V5a1.5 1.5 0 0 1 3 0v8a7 7 0 0 1-7 7 6 6 0 0 1-5-3l-2.5-4.5a1.5 1.5 0 0 1 2.6-1.5L8 13"/>'], 0,
  ['frame', 'Çerçeve', 'F', '<path d="M8 3.5v17M16 3.5v17M3.5 8h17M3.5 16h17"/>'], ['rect', 'Dikdörtgen', 'R', '<rect x="4" y="5" width="16" height="14" rx="2"/>'], ['ellipse', 'Elips', 'O', '<circle cx="12" cy="12" r="8"/>'],
  ['line', 'Çizgi', 'L', '<path d="M5 19L19 5"/>'], ['arrow', 'Ok', '⇧L', '<path d="M5 19L19 5M10 5h9v9"/>'], ['text', 'Metin', 'T', '<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>'], ['image', 'Resim ekle', 'I', '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 16l-5-5-9 8.5"/>'], 0,
  ['parts', 'Hazır parçalar', 'P', '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="3.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><path d="M16.5 13.5v6M13.5 16.5h6"/>'],
];
function dzTools() {
  const edit = can('cards');
  $('#dzBar').innerHTML = DZ_TOOLS.filter(t => edit || !t || ['select', 'hand'].includes(t[0])).map((t, i, all) => !t ? (all[i + 1] ? '<span class="sep"></span>' : '') : `<button data-dt="${t[0]}" data-tip="${t[1]}" data-key="${t[2]}" aria-label="${t[1]}" class="${DZ.tool === t[0] || dzPop.open === t[0] ? 'on' : ''}">${dI(t[3])}</button>`).join('');
}
$('#dzBar').addEventListener('click', e => {
  const t = e.target.closest('[data-dt]')?.dataset.dt; if (!t) return;
  if (t === 'image') { dzPop(''); dzPickFile(); return; }
  if (t === 'parts') { dzPop(dzPop.open === 'parts' ? '' : 'parts'); return; }
  dzPop(''); dzTool(DZ.tool === t ? 'select' : t);
});

/* ---------- ready-made parts ---------- */

function dzPop(what) {
  if ((dzPop.open || '') === what) return;
  dzPop.open = what; document.body.classList.toggle('dzPick', !!what); const p = $('#dzPop'); p.hidden = !what; dzTools(); if (!what) { p.innerHTML = ''; return; }
  const groups = [...new Set(DZ_PARTS.map(x => x[1]))];
  p.setAttribute('aria-label', tr('Hazır parçalar'));
  p.innerHTML = `<div class="dzPopHead"><b>Hazır parçalar</b><button class="icon" data-dp="close" aria-label="Kapat">${I.x}</button></div><div class="dzPopBody">`
    + `<h3>Site bölümleri</h3><p class="dzHint">Tıkladıkça alt alta dizilir, ekrana göre daralır.</p><div class="dzParts">${['Bütün site', ...Object.keys(DZ_SITE)].map(x => `<button data-site="${esc(x)}"><canvas width="248" height="152"></canvas><span>${esc(x)}</span></button>`).join('')}</div>`
    + groups.map(g => `<h3>${esc(g)}</h3><div class="dzParts">${DZ_PARTS.filter(x => x[1] === g).map(x => `<button data-part="${esc(x[0])}"><canvas width="248" height="152"></canvas><span>${esc(x[0])}</span></button>`).join('')}</div>`).join('')
    + `<h3>İkonlar</h3><div class="dzIcons">${Object.keys(DZ_ICONS).map(k => `<button data-icon="${k}" title="${DZ_ICON_NAMES[k]}" aria-label="${DZ_ICON_NAMES[k]}">${dI(`<path d="${DZ_ICONS[k]}"/>`)}</button>`).join('')}</div></div>`;
  for (const b of $$('[data-part]', p)) dzThumb($('canvas', b), dzPart(b.dataset.part));
  setTimeout(() => { for (const b of $$('[data-site]', p)) dzThumb($('canvas', b), dzSection(b.dataset.site, 1200), true); });
}
function dzThumb(cv, nodes, site) { // drawn by the same hand as the page itself
  if (site) { const by = new Map(nodes.map(n => [n.id, n])); nodes = nodes.map(n => { let { x, y } = n; for (let p = by.get(n.p); p; p = by.get(p.p)) { x += p.x; y += p.y; } return { ...n, x, y }; }); }
  const c = cv.getContext('2d'), leaf = nodes.filter(n => n.t !== 'group'), b = dzUnion(leaf), k = site ? cv.width / b.w : Math.min((cv.width - 32) / b.w, (cv.height - 28) / b.h, 1.6);
  c.translate((cv.width - b.w * k) / 2 - b.x * k, Math.max(site ? 0 : -1e9, (cv.height - b.h * k) / 2) - b.y * k); c.scale(k, k);
  for (const n of leaf) { c.save(); c.translate(n.x, n.y); dzDrawNode(c, n, { k, alpha: 1, still: true }); c.restore(); }
}
function dzInsert(nodes, wide) {
  if (!dzCan()) return;
  const m = dzMiddle(), one = DZ.sel.size === 1 && [...DZ.sel][0], near = one && dzNode(one).t === 'frame' ? one : one ? dzFrameOf(one)?.id || '' : '', f = near || dzFrameAt(m), r = f && dzRect(f);
  if (typeof nodes === 'function') nodes = nodes(r ? r.w : 0);
  const b = dzUnion(nodes.filter(n => n.t !== 'group'));
  let x = m.x - b.w / 2, y = m.y - b.h / 2;
  if (r) { // in the frame: below what is there, or in its middle
    const kids = dzKids(f).filter(id => !dzNode(id).hid), had = kids.length ? dzBounds(kids) : null, low = had ? had.y + had.h : r.y, gap = had ? Math.round(Math.max(24, r.w * .045)) : Math.max(24, (r.w - b.w) / 2);
    x = r.x + (r.w - b.w) / 2; y = wide && !had ? r.y : low + b.h + gap <= r.y + r.h ? low + gap : r.y + (r.h - b.h) / 2;
    if (wide === 'low') y = r.y + r.h - b.h;
  }
  dzBegin(); const got = dzAdd(nodes, { x: Math.round(x - b.x), y: Math.round(y - b.y) }, f); dzEnd(); dzSelect(got);
}
// A section of a site: it joins the ones there are, one below the other.
function dzInsertSite(name) {
  if (!dzCan()) return;
  const one = [...DZ.sel][0], path = one ? dzPath(one) : [], whole = name === 'Bütün site', over = dzFrameAt(dzMiddle());
  const under = whole ? '' : dzNode(path[0])?.t === 'frame' ? path[0] : over ? dzPath(over)[0] : '';
  let root = under && !dzShut(under) ? under : '';
  const f = root && dzNode(root); if (f && (f.lay ? f.lay !== 'col' : dzKids(root).length)) root = '';
  dzBegin(); dzEndOrder(); let got;
  if (whole || !root) {
    const all = dzBounds(dzKids('')), m = dzMiddle(), W = 1440, x = all ? Math.round(all.x + all.w + 80) : Math.round(m.x - W / 2), y = all ? Math.round(all.y) : Math.round(m.y - 300);
    if (whole) got = dzAdd(dzSection(name, W), { x, y }, '');
    else { root = dzId(); dzDo([{ id: root, s: { t: 'frame', n: 'Site', lay: 'col', hh: true, z: dzNextZ(''), x, y, w: W, h: 600, f: '#ffffff' } }]); }
  } else if (!f.lay) dzDo([{ id: root, s: { lay: 'col', hh: true } }]);
  if (!whole) {
    const r = dzRect(root); got = dzAdd(dzSection(name, r.w), { x: r.x, y: r.y + r.h }, root);
    const rest = dzKids(root).filter(id => id !== got[0]), last = rest.at(-1), foot = !!last && dzNode(last).n === tr('Alt bilgi'), at = rest.indexOf(path[1]), end = foot ? rest.length - 1 : rest.length;
    dzBetween(got, rest, name === 'Site menüsü' ? 0 : name === 'Alt bilgi' ? rest.length : at >= 0 && at < end ? at + 1 : end);
  }
  dzEnd(); dzSelect(got);
  const b = dzBounds(got), a = dzScreen({ x: b.x, y: b.y }), z = dzScreen({ x: b.x + b.w, y: b.y + b.h }), m = dzRoom();
  if (a.x < m.x || a.y < m.y || z.x > m.x + m.w || z.y > m.y + m.h) dzFit(true, got);
}
$('#dzPop').addEventListener('click', e => {
  const site = e.target.closest('[data-site]')?.dataset.site; if (site) { dzInsertSite(site); if (innerWidth < 760) dzPop(''); return; }
  if (e.target.closest('[data-dp="close"]')) { dzPop(''); return; }
  const p = e.target.closest('[data-part]')?.dataset.part, ic = e.target.closest('[data-icon]')?.dataset.icon;
  if (p) dzInsert(w => dzPart(p, w), DZ_PARTS.find(x => x[0] === p)[2] ? '' : p === 'Alt menü' ? 'low' : 'top');
  if (ic) dzInsert([{ id: 'a', t: 'icon', ic, x: 0, y: 0, w: 32, h: 32, s: DZ_INK }]);
  if ((p || ic) && innerWidth < 760) dzPop('');
});

/* ---------- frames ---------- */

const dzPresets = () => DZ_FRAMES.map(([g, list]) => `<h3>${g}</h3>${list.map(([n, w, h]) => `<button class="dzPreset" data-frame="${esc(n)}"><i style="aspect-ratio:${w}/${h};${w > h ? 'width:20px' : 'height:20px'}"></i><span>${n}</span><small>${w} × ${h}</small></button>`).join('')}`).join('');
function dzFrameNew(name) {
  const [n, w, h] = DZ_FRAMES.flatMap(g => g[1]).find(x => x[0] === name), all = dzBounds(dzKids('')), m = dzMiddle();
  const x = all ? Math.round(all.x + all.w + 80) : Math.round(m.x - w / 2), y = all ? Math.round(all.y) : Math.round(m.y - h / 2);
  dzBegin(); const id = dzId(); dzDo([{ id, s: { t: 'frame', n: tr(n), z: dzNextZ(''), x, y, w, h, f: '#ffffff' } }]); dzEnd();
  dzTool('select'); dzSelect([id]); dzFit(true, [id]);
}

/* ---------- the panel on the right ---------- */

const dzSelNodes = () => [...DZ.sel].map(dzNode).filter(Boolean);
const dzHex = (v, a) => (v || '#000000').slice(0, 7) + (a == null || a >= 100 ? '' : Math.round(Math.max(0, a) * 255 / 100).toString(16).padStart(2, '0'));
const dzAlpha = v => v && v.length === 9 ? Math.round(parseInt(v.slice(7), 16) / 2.55) : 100;
const DZ_ALIGN = { l: ['Sola hizala', '<path d="M4 4v16M8 8h10M8 15h6"/>'], c: ['Yatay ortala', '<path d="M12 4v4M12 11v2M12 16v4M6 9.5h12M8 14.5h8"/>'], r: ['Sağa hizala', '<path d="M20 4v16M6 8h10M10 15h6"/>'], t: ['Üste hizala', '<path d="M4 4h16M8 8v10M15 8v6"/>'], m: ['Dikey ortala', '<path d="M4 12h4M11 12h2M16 12h4M9.5 6v12M14.5 8v8"/>'], b: ['Alta hizala', '<path d="M4 20h16M8 6v10M15 10v6"/>'], dx: ['Yatay eşit aralık', '<path d="M4 4v16M20 4v16M10 8h4v8h-4z"/>'], dy: ['Dikey eşit aralık', '<path d="M4 4h16M4 20h16M8 10v4h8v-4z"/>'] };
const dzNum = (k, label, title, o = '') => `<label class="dzF" title="${title}"><i>${label}</i><input type="text" inputmode="decimal" data-n="${k}" aria-label="${title}" ${o}></label>`;
const dzColor = (k, title) => `<div class="dzC"><label class="dzSw"><input type="color" data-c="${k}" aria-label="${title}"><i></i></label><input type="text" data-hex="${k}" maxlength="7" spellcheck="false" aria-label="${title}"><label class="dzPct"><input type="text" inputmode="numeric" data-al="${k}" aria-label="Saydamlık"><i>%</i></label></div>`;
const dzSeg = (k, list) => `<div class="dzSeg" role="group">${list.map(([v, t, ic]) => `<button data-seg="${k}" data-v="${v}" title="${t}" aria-label="${t}">${ic.startsWith('<') ? dI(ic) : ic}</button>`).join('')}</div>`;
const dzSelc = (k, title, list) => `<select data-sel="${k}" aria-label="${title}" title="${title}">${list.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>`;
const dzSec = (title, body, act = '') => `<section><h3>${title}<span class="grow"></span>${act}</h3>${body}</section>`;
const dzAddBtn = (k, on) => `<button class="icon" data-act="${on ? '-' : '+'}${k}" title="${on ? 'Kaldır' : 'Ekle'}" aria-label="${on ? 'Kaldır' : 'Ekle'}">${dI(on ? '<path d="M6 12h12"/>' : '<path d="M12 6v12M6 12h12"/>')}</button>`;

let dzPRaf = 0;
function dzPanels(force) { if (force) DZ.panel = ''; if (DZ.on) dzPRaf ||= requestAnimationFrame(() => { dzPRaf = 0; if (!DZ.on) return; dzProps(); if (S.side === 'layers' && !DZ.drag) dzLayers(); dzStartCard(); }); }
function dzProps() {
  const box = $('#dzProps'), ns = dzSelNodes(), edit = dzCan(), has = f => ns.length && ns.every(f), any = f => ns.some(f);
  box.classList.toggle('dzNone', !ns.length && DZ.tool !== 'frame');
  const deck = dzDeck().length; if (!DZ.picked) DZ.kind = deck ? 'pdf' : 'png'; // slides are mostly wanted as one PDF
  const sig = [edit, DZ.ready, DZ.gone, deck, DZ.tool === 'frame', DZ.kind, DZ.scale, DZ.small, DZ.saving, DZ.kind === 'pdf' && dzPdfLots().length, dzSaves.avif, !DZ.nodes.size, ...ns.map(n => [n.id, n.f ? 1 : 0, n.f2 ? 1 : 0, n.s && n.sw ? 1 : 0, n.sh ? 1 : 0, n.lock ? 1 : 0, n.src ? 1 : 0, n.lay, n.fn, dzInAuto(n) ? 1 : 0, n.p && dzNode(n.p)?.lay].join())].join('|');
  if (sig !== DZ.panel) { DZ.panel = sig; const top = box.scrollTop; box.innerHTML = dzPropsHTML(ns, edit, has, any); box.scrollTop = top; if (!edit) $$('input, select, [data-seg], [data-act], [data-align]', box).forEach(x => { if (!x.closest('.dzOut')) x.disabled = true; }); }
  dzFill(box, ns);
}
function dzPropsHTML(ns, edit, has, any) {
  if (DZ.gone) return '<p class="dzNote">Bu tasarım açılamadı.</p>';
  if (!DZ.ready) return `<p class="dzNote">${S.live ? 'Tasarım açılıyor…' : 'Tasarım sayfası için internet gerekiyor.'}</p>`;
  if (DZ.tool === 'frame' && edit) return `<section class="dzList"><p class="dzNote">Bir boyut seç ya da sayfada sürükleyerek çiz.</p>${dzPresets()}</section>`;
  const frames = dzKids('').filter(id => dzNode(id).t === 'frame');
  if (!ns.length && dzDeck().length) return `<header><b>Sunum</b></header><p class="dzNote dzDeck">Her çerçeve bir slayt, numara sırasıyla oynar. Sırayı değiştirmek için slaytı adından tutup taşı.</p>` + dzOut(DZ.kind === 'fig' ? 'Bütün sayfayı indir' : 'Tüm çerçeveleri indir');
  if (!ns.length) return (edit ? '<p class="dzNote">Bir parça seç: rengi, boyutu ve yazısı burada değişir.</p>' : '<p class="dzNote">Bu tasarımı yalnızca görüntüleyebilirsin.</p>') + (DZ.kind === 'fig' && DZ.nodes.size ? dzOut('Bütün sayfayı indir') : frames.length ? dzOut('Tüm çerçeveleri indir') : '');
  const one = ns.length === 1 && ns[0], line = has(n => n.t === 'line'), text = has(n => n.t === 'text'), box = any(dzBoxy), group = any(n => n.t === 'group'), canAlign = ns.length > 1 || dzFrameOf(ns[0].id);
  const title = one ? tr(one.t === 'line' && one.a ? 'Ok' : DZ_NAMES[one.t]) : tr(`${ns.length} parça`);
  let h = `<header><b>${esc(title)}</b><span class="grow"></span><button class="icon${any(n => n.lock) ? ' on' : ''}" data-act="lock" title="${any(n => n.lock) ? 'Kilidi aç' : 'Kilitle'}" aria-label="${any(n => n.lock) ? 'Kilidi aç' : 'Kilitle'}">${any(n => n.lock) ? I.lock : I.unlock}</button><button class="icon" data-act="more" title="Daha fazlası" aria-label="Daha fazlası">${I.dots}</button></header>`;
  if (canAlign && !ns.every(dzInAuto)) h += `<div class="dzAlign">${Object.entries(DZ_ALIGN).filter(([k]) => k.length === 1 || ns.length > 2).map(([k, [t, d]]) => `<button data-align="${k}" title="${t}" aria-label="${t}">${dI(d)}</button>`).join('')}</div>`;
  h += `<section class="dzGrid">${dzNum('x', 'X', 'Soldan')}${dzNum('y', 'Y', 'Üstten')}${dzNum('w', '↔', 'Genişlik')}${line ? '' : dzNum('h', 'Y', 'Yükseklik').replace('<i>Y</i>', '<i>↕</i>')}${any(n => n.t === 'frame') ? '' : dzNum('r', '∠', 'Döndür')}${has(n => ['rect', 'frame', 'image'].includes(n.t)) ? dzNum('rad', '◜', 'Köşe yuvarlaklığı') : ''}${dzNum('o', '%', 'Saydamlık')}</section>`;
  if (ns.some(n => dzAuto(dzNode(n.p))) || has(dzAuto)) h += dzSizing(ns, has);
  if (has(n => n.t === 'frame')) h += dzLayout(ns, any);
  if (text) h += dzSec('Yazı', `<div class="dzRow2">${dzSelc('ff', 'Yazı tipi', [...(ns[0].fn && has(n => n.fn === ns[0].fn) ? [['@', esc(ns[0].fn)]] : []), ['', 'Sade'], ['serif', 'Tırnaklı'], ['round', 'Yuvarlak'], ['mono', 'Kod']])}${dzSelc('fw', 'Kalınlık', [[400, 'Normal'], [500, 'Orta'], [600, 'Yarı kalın'], [700, 'Kalın'], [800, 'Çok kalın']])}</div>
    <div class="dzGrid three">${dzNum('fs', 'A', 'Yazı boyutu')}${dzNum('lh', '≡', 'Satır aralığı')}${dzNum('ls', 'AV', 'Harf aralığı')}</div>
    <div class="dzRow2">${dzSeg('al', [['', 'Sola yasla', '<path d="M4 6h16M4 12h10M4 18h13"/>'], ['center', 'Ortala', '<path d="M4 6h16M7 12h10M5.5 18h13"/>'], ['right', 'Sağa yasla', '<path d="M4 6h16M10 12h10M7 18h13"/>']])}${dzSeg('style', [['it', 'Eğik', '<path d="M10 5h7M7 19h7M14 5l-4 14"/>'], ['ul', 'Altı çizili', '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>']])}</div>`);
  if (!line && !group && has(n => n.t !== 'icon' && (n.t !== 'image' || n.f))) {
    const on = has(n => n.f || n.f2), grad = has(n => n.f2) && !text;
    h += dzSec(text ? 'Renk' : 'Dolgu', on ? dzColor('f', 'Dolgu rengi') + (grad ? dzColor('f2', 'İkinci renk') + `<div class="dzGrid">${dzNum('fa', '∠', 'Geçişin yönü')}</div>` : '') : '', (on && !text && !any(n => n.t === 'image') ? `<button class="dzTxt" data-act="grad">${grad ? 'Tek renk' : 'Geçişli'}</button>` : '') + (text ? '' : dzAddBtn('f', on)));
  }
  if (!text && !group) {
    const on = line || has(n => n.t === 'icon') || has(n => n.s && n.sw);
    h += dzSec(line || has(n => n.t === 'icon') ? 'Çizgi' : 'Kenarlık', on ? dzColor('s', 'Çizgi rengi') + `<div class="dzRow2">${dzNum('sw', '―', 'Kalınlık')}${any(n => n.t === 'icon') ? '' : dzSeg('sd', [['', 'Düz çizgi', '<path d="M4 12h16"/>'], ['1', 'Kesik çizgi', '<path d="M4 12h4M10 12h4M16 12h4"/>']])}</div>` + (line ? dzSeg('a', [['', 'Uçsuz', '<path d="M4 12h16"/>'], ['1', 'Tek yönlü ok', '<path d="M4 12h16M14 6l6 6-6 6"/>'], ['2', 'İki yönlü ok', '<path d="M4 12h16M15 7l5 5-5 5M9 7l-5 5 5 5"/>']]) : '') : '', line || any(n => n.t === 'icon') ? '' : dzAddBtn('s', on));
  }
  if (one?.t === 'image') h += dzSec('Görsel', `<div class="dzRow2">${dzSeg('fit', [['', 'Doldur', 'Doldur'], ['contain', 'Sığdır', 'Sığdır']])}<button class="dzBtn" data-act="pic">${one.src ? 'Değiştir' : 'Resim seç'}</button></div>`);
  if (one?.t === 'icon') h += dzSec('İkon', `<div class="dzIcons">${Object.keys(DZ_ICONS).map(k => `<button data-act="ic:${k}" class="${one.ic === k ? 'on' : ''}" title="${DZ_ICON_NAMES[k]}" aria-label="${DZ_ICON_NAMES[k]}">${dI(`<path d="${DZ_ICONS[k]}"/>`)}</button>`).join('')}</div>`);
  if (!line && !group) h += dzSec('Gölge', dzSeg('sh', [['0', 'Yok', 'Yok'], ['1', 'Hafif', 'Hafif'], ['2', 'Orta', 'Orta'], ['3', 'Güçlü', 'Güçlü']]));
  if (one?.t === 'frame') h += `<label class="dzCheck"><input type="checkbox" data-chk="nc"> Taşanı gizle</label>`;
  if (one && dzAll([dzPath(one.id)[0]]).some(id => dzAuto(dzNode(id))) && !dzIsFrameTop(one)) h += dzSec('Bağlantı', `<div class="dzC"><input type="text" class="dzLn" data-ln maxlength="500" spellcheck="false" placeholder="https://… ya da #bölüm" aria-label="Bağlantı"></div>`);
  if (box) { const cs = dzColors([...DZ.sel]); if (cs.length) h += dzSec('İçindeki renkler', `<div class="dzUsed">${cs.map(c => `<label class="dzSw" title="${c}"><input type="color" data-used="${c}" value="${c}" aria-label="${c}"><i style="--c:${c}"></i></label>`).join('')}</div>`); }
  return h + dzOut('İndir');
}
const dzOut = label => {
  const kind = DZ.kind, svg = kind === 'svg', pdf = kind === 'pdf', plain = svg || pdf || kind === 'html' || kind === 'fig', kinds = Object.entries(DZ_SAVE).map(([k, [n]]) => `<option value="${k}" ${dzSaves[k] ? '' : 'disabled'}>${dzSaves[k] ? n : `${n} (bu tarayıcıda yok)`}</option>`).join('');
  return `<section class="dzOut"><h3>Dışa aktar</h3><div class="${plain ? '' : 'dzRow2'}"><select data-sel="kind" aria-label="Tür" title="Tür">${kinds}</select>${plain ? '' : dzSelc('scale', 'Boyut', [[1, '1×'], [2, '2×'], [3, '3×'], [4, '4×']])}</div>${['jpg', 'webp', 'avif', 'pdf'].includes(kind) ? `<div class="dzSeg" role="group" aria-label="Kalite">${[['', 'En iyi kalite'], ['1', 'Küçük dosya']].map(([v, t]) => `<button data-act="small${v}" class="${!!v === !!DZ.small ? 'on' : ''}">${t}</button>`).join('')}</div>` : svg ? '<small>Her boyutta net kalır, sonra düzenlenebilir.</small>' : kind === 'html' ? '<small>Tek dosyalık site. Yerleşimi olan çerçeveler ekrana uyar.</small><button class="dzBtn" data-act="view">Önizle</button>' : kind === 'fig' ? '<small>Katmanlar, yazılar ve yerleşim düzenlenebilir kalır.</small>' : ''}<button class="dzBtn wide" data-act="save" ${DZ.saving ? 'disabled' : ''}>${DZ.saving ? 'Hazırlanıyor…' : pdf ? tr(`${dzPdfLots().length} sayfalık PDF indir`) : label}</button></section>`;
};
const DZ_LAYS = [['', 'Serbest', '<rect x="4" y="5" width="7" height="6" rx="1.5"/><rect x="12" y="13" width="8" height="6" rx="1.5"/>'], ['row', 'Yan yana', '<rect x="4" y="6" width="4" height="12" rx="1"/><rect x="10" y="6" width="4" height="12" rx="1"/><rect x="16" y="6" width="4" height="12" rx="1"/>'], ['col', 'Alt alta', '<rect x="6" y="4" width="12" height="4" rx="1"/><rect x="6" y="10" width="12" height="4" rx="1"/><rect x="6" y="16" width="12" height="4" rx="1"/>'], ['grid', 'Izgara', '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>']];
function dzLayout(ns, any) { // how a frame places what is in it
  const lay = ns.every(n => (n.lay || '') === (ns[0].lay || '')) ? ns[0].lay || '' : null, col = lay === 'col', d = a => dI(a);
  let h = `<div class="dzSeg" role="group">${DZ_LAYS.map(([v, t, ic]) => `<button data-lay="${v}" class="${v === lay ? 'on' : ''}" title="${t}" aria-label="${t}">${d(ic)}</button>`).join('')}</div>`;
  if (lay) {
    h += `<div class="dzGrid">${dzNum('gap', '⇹', 'Aradaki boşluk')}${lay === 'grid' ? dzNum('gc', '▦', 'Sütun sayısı') : ''}${dzNum('padx', '↔', 'Yanlarda iç boşluk')}${dzNum('pady', '↕', 'Üstte ve altta iç boşluk')}</div>`;
    const m = col ? ['<path d="M5 4h14M8 8h8v3H8zM8 14h8v3H8z"/>', '<path d="M5 12h3M16 12h3M8 6h8v4H8zM8 14h8v4H8z"/>', '<path d="M5 20h14M8 7h8v3H8zM8 13h8v3H8z"/>', '<path d="M5 4h14M5 20h14M8 7h8v3H8zM8 14h8v3H8z"/>'] : ['<path d="M4 5v14M8 8v8h3V8zM14 8v8h3V8z"/>', '<path d="M12 5v3M12 16v3M6 8v8h4V8zM14 8v8h4V8z"/>', '<path d="M20 5v14M7 8v8h3V8zM13 8v8h3V8z"/>', '<path d="M4 5v14M20 5v14M7 8v8h3V8zM14 8v8h3V8z"/>'], a = col || lay === 'grid' ? ['<path d="M5 4v16M8 7h9M8 12h6M8 17h8"/>', '<path d="M12 4v16M7 8h10M9 16h6"/>', '<path d="M19 4v16M7 7h9M10 12h6M8 17h8"/>'] : ['<path d="M4 5h16M7 8v9M12 8v6M17 8v8"/>', '<path d="M4 12h16M8 7v10M16 9v6"/>', '<path d="M4 19h16M7 7v9M12 10v6M17 8v8"/>'];
    h += `<div class="dzRow2">${lay === 'grid' ? '' : dzSeg('jc', [['', 'Başta', m[0]], ['center', 'Ortada', m[1]], ['end', 'Sonda', m[2]], ['between', 'Araya yay', m[3]]])}${dzSeg('ai', [['', col ? 'Solda' : 'Üstte', a[0]], ['center', 'Ortada', a[1]], ['end', col ? 'Sağda' : 'Altta', a[2]]])}</div>`;
    if (lay === 'row') h += '<label class="dzLine"><input type="checkbox" data-flag="wr"> Sığmayan alta geçsin</label>'; if (lay !== 'col') h += '<label class="dzLine"><input type="checkbox" data-flag="mb"> Telefonda alt alta</label>';
  }
  return dzSec('Yerleşim', h);
}
function dzSizing(ns, has) { // fixed, as large as what is in it, or all the room there is
  const flows = ns.every(dzInAuto), inside = ns.every(n => dzAuto(dzNode(n.p))), auto = has(dzAuto), text = has(n => n.t === 'text'), group = ns.some(n => n.t === 'group'), opt = hug => [['fix', 'Sabit'], ...(hug ? [['hug', 'İçeriğe göre']] : []), ...(flows && !group ? [['fill', 'Doldur']] : [])], grid = flows && ns.every(n => dzNode(n.p).lay === 'grid');
  if (group && !auto) return inside ? `<section><label class="dzLine"><input type="checkbox" data-flag="abs"> Düzenin dışında kalsın</label></section>` : '';
  return dzSec('Boyutlanma', `<div class="dzRow2">${dzSelc('szw', 'Genişlik', opt(auto || text))}${text ? '' : dzSelc('szh', 'Yükseklik', opt(auto))}</div>${grid ? `<div class="dzGrid">${dzNum('cs', '⇿', 'Kapladığı sütun')}</div>` : ''}${inside ? '<label class="dzLine"><input type="checkbox" data-flag="abs"> Düzenin dışında kalsın</label>' : ''}`);
}
const dzSzOf = (n, k) => n[k === 'szw' ? 'sx' : 'sy'] && dzInAuto(n) ? 'fill' : (dzAuto(n) ? n[k === 'szw' ? 'hw' : 'hh'] : n.t === 'text' && (k === 'szh' || n.aw)) ? 'hug' : 'fix';
function dzSzPut(k, v) {
  const w = k === 'szw'; dzDo(dzSelNodes().filter(n => n.t !== 'group').map(n => { const s = { [w ? 'sx' : 'sy']: v === 'fill' ? true : null }; if (dzAuto(n)) s[w ? 'hw' : 'hh'] = v === 'hug' ? true : null; if (n.t === 'text' && w) { s.aw = v === 'hug' ? true : null; if (v === 'hug') Object.assign(s, dzTextFit({ ...n, aw: true })); } return { id: n.id, s }; }));
}
function dzColors(ids) {
  const n = new Map(); for (const id of dzAll(ids)) { const k = dzNode(id); for (const f of ['f', 'f2', 's']) if (k[f] && (f !== 's' || k.sw || k.t === 'icon')) n.set(k[f].slice(0, 7).toLowerCase(), (n.get(k[f].slice(0, 7).toLowerCase()) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 12).map(x => x[0]);
}
// What the panel shows for a field, over everything chosen ('' where they differ).
function dzVal(ns, k) {
  if (['x', 'y', 'w', 'h', 'r'].includes(k)) {
    const b = dzSelBox(ns.map(n => n.id)); if (!b) return ''; const f = ns.length === 1 && dzFrameOf(ns[0].id), o = f ? dzRect(f.id) : { x: 0, y: 0 };
    return dzR(k === 'x' ? b.x - o.x : k === 'y' ? b.y - o.y : b[k] || 0);
  }
  const get = n => k === 'o' ? Math.round((n.o ?? 1) * 100) : k === 'fs' ? n.fs || 16 : k === 'lh' ? n.lh || 1.3 : k === 'fa' ? n.fa ?? 90 : k === 'padx' ? ((n.pl || 0) === (n.pr || 0) ? n.pl || 0 : '') : k === 'pady' ? ((n.pt || 0) === (n.pb || 0) ? n.pt || 0 : '') : k === 'gc' ? n.gc || 2 : k === 'cs' ? n.cs || 1 : k === 'sw' ? n.sw || (n.t === 'icon' ? 1.8 : n.t === 'line' ? 2 : 0) : n[k] ?? 0;
  const v = get(ns[0]); return ns.every(n => get(n) === v) ? v : '';
}
function dzFill(box, ns) {
  const set = (el, v) => { if (el !== document.activeElement && el.value !== String(v)) el.value = v; };
  if (ns.length) {
    for (const el of $$('[data-n]', box)) { const v = dzVal(ns, el.dataset.n); set(el, v); el.placeholder = v === '' ? '–' : ''; }
    for (const el of $$('[data-c]', box)) { const k = el.dataset.c, v = ns[0][k] || (k === 's' || ns[0].t === 'text' ? '#1e1e1e' : '#ffffff'); if (el !== document.activeElement || !DZ.tx) el.value = v.slice(0, 7).toLowerCase(); el.nextElementSibling.style.setProperty('--c', v); }
    for (const el of $$('[data-hex]', box)) { const k = el.dataset.hex, v = ns[0][k] || (k === 's' || ns[0].t === 'text' ? '#1e1e1e' : '#ffffff'); set(el, ns.every(n => (n[k] || '') === (ns[0][k] || '')) ? v.slice(1, 7).toUpperCase() : ''); }
    for (const el of $$('[data-al]', box)) set(el, dzAlpha(ns[0][el.dataset.al]));
    for (const b of $$('[data-seg]', box)) { const k = b.dataset.seg, v = b.dataset.v; b.classList.toggle('on', k === 'style' ? ns.every(n => n[v]) : ns.every(n => String(n[k] === true ? 1 : n[k] || (k === 'sh' ? 0 : '')) === v)); }
    for (const el of $$('[data-chk]', box)) el.checked = !ns[0].nc;
    for (const el of $$('[data-flag]', box)) { const k = el.dataset.flag; el.checked = ns.every(n => n[k]); }
    for (const el of $$('[data-ln]', box)) set(el, ns[0].ln || '');
    for (const el of $$('[data-n="x"], [data-n="y"]', box)) el.disabled = !dzCan() || ns.every(dzInAuto);
    for (const el of $$('[data-sel]', box)) if (['szw', 'szh'].includes(el.dataset.sel)) { const v = dzSzOf(ns[0], el.dataset.sel); set(el, ns.every(n => dzSzOf(n, el.dataset.sel) === v) ? v : ''); } else if (!['scale', 'kind'].includes(el.dataset.sel)) set(el, el.dataset.sel === 'fw' ? ns[0].fw || 400 : el.dataset.sel === 'ff' && ns[0].fn ? '@' : ns[0][el.dataset.sel] || '');
  }
  for (const el of $$('[data-sel="scale"]', box)) el.value = DZ.scale; for (const el of $$('[data-sel="kind"]', box)) el.value = DZ.kind;
}
// One field on everything chosen.
function dzPut(k, v) {
  const ns = dzSelNodes(); if (!ns.length) return;
  if (['x', 'y', 'w', 'h', 'r'].includes(k)) {
    const ids = ns.map(n => n.id), b = dzSelBox(ids), one = ns.length === 1 && ns[0].t !== 'group' && ns[0]; if (!b) return;
    if (k === 'x' || k === 'y') { const d = v - dzVal(ns, k); dzNudge(k === 'x' ? d : 0, k === 'y' ? d : 0, ids); return; }
    if (k === 'r') { const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }, t = v - (b.r || 0); dzDo(dzStart(ids).filter(([, r]) => r.n.t !== 'frame').map(([id, r]) => { const q = dzRot(r.x + r.w / 2 - c.x, r.y + r.h / 2 - c.y, t); return { id, s: { x: dzR(c.x + q.x - r.w / 2 - r.ox), y: dzR(c.y + q.y - r.h / 2 - r.oy), r: dzTurn(r.r + t) } }; })); return; }
    v = Math.max(1, v);
    if (one) { const s = { [k]: v }; if (one.t === 'text') { if (k === 'w') s.aw = null; const t = dzTextFit({ ...one, ...s, aw: s.aw === null ? null : one.aw, al: '' }); s.h = k === 'h' ? Math.max(t.h, v) : t.h; } dzSet(one.id, s); } else dzResize(dzStart(ids), b, { ...b, [k]: v }, false);
    return;
  }
  if (k === 'padx' || k === 'pady') { v = Math.max(0, v); dzDo(ns.map(n => ({ id: n.id, s: k === 'padx' ? { pl: v || null, pr: v || null } : { pt: v || null, pb: v || null } }))); return; }
  if (k === 'gc' || k === 'cs') v = Math.min(24, Math.max(1, Math.round(v)));
  if (k === 'o') { v = Math.min(100, Math.max(0, v)) / 100; v = v === 1 ? null : v; }
  if (['rad', 'sw'].includes(k)) v = Math.max(0, v);
  if (k === 'fs') v = Math.min(2000, Math.max(1, v)); if (k === 'lh') v = Math.min(10, Math.max(.5, v));
  const fits = ['fs', 'lh', 'ls', 'ff', 'fw', 'it', 'aw'].includes(k);
  dzDo(ns.map(n => { const s = { [k]: v }; if (fits && n.t === 'text') Object.assign(s, dzTextFit({ ...n, ...s })); return { id: n.id, s }; }));
}
const dzMath = t => { t = String(t).replace(',', '.').replace(/[^\d.+\-*/() ]/g, ''); const m = /^\s*(-?[\d.]+)\s*(?:([+\-*/])\s*(-?[\d.]+))?\s*$/.exec(t); if (!m) return NaN; const a = +m[1], b = +m[3]; return !m[2] ? a : m[2] === '+' ? a + b : m[2] === '-' ? a - b : m[2] === '*' ? a * b : b ? a / b : NaN; }; // 1080/2 works too
const dzLive = fn => { if (!DZ.tx) dzBegin(); fn(); }; // while a colour is being picked: one step
const dzPB = $('#dzProps');
dzPB.addEventListener('keydown', e => {
  const el = e.target; if (!el.matches('input[type="text"]')) return; e.stopPropagation();
  if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') el.value = el.defaultValue = ''; el.blur(); dzPanels(); }
  if (el.dataset.n && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); const k = el.dataset.n, v = dzMath(el.value || dzVal(dzSelNodes(), k)); if (isNaN(v)) return; const to = dzR(v + (e.key === 'ArrowUp' ? 1 : -1) * (k === 'lh' ? .1 : e.shiftKey ? 10 : 1)); el.value = to; dzPut(k, to); }
});
let dzFresh = null; // a field just entered: all of it is chosen, so typing replaces it
dzPB.addEventListener('focusin', e => { if (e.target.matches('input[type="text"]')) { dzFresh = e.target; e.target.select(); } });
dzPB.addEventListener('click', e => { if (e.target === dzFresh && e.target.selectionStart === e.target.selectionEnd) e.target.select(); dzFresh = null; });
dzPB.addEventListener('input', e => {
  const d = e.target.dataset;
  if (d.c) dzLive(() => dzDo(dzSelNodes().map(n => ({ id: n.id, s: { [d.c]: dzHex(e.target.value, dzAlpha(n[d.c])) } }))));
  if (d.used) { const from = d.now || d.used, to = e.target.value; dzLive(() => dzDo(dzAll([...DZ.sel]).flatMap(id => { const n = dzNode(id), s = {}; for (const f of ['f', 'f2', 's']) if (n[f]?.slice(0, 7).toLowerCase() === from) s[f] = to + n[f].slice(7); return Object.keys(s).length ? [{ id, s }] : []; }))); d.now = to; e.target.nextElementSibling.style.setProperty('--c', to); }
});
dzPB.addEventListener('change', e => {
  const el = e.target, d = el.dataset;
  if (d.c || d.used) { if (DZ.tx && !DZ.edit) dzEnd(); if (d.used) dzPanels(true); return; }
  if (d.n) { const v = dzMath(el.value); if (!isNaN(v) && el.value !== '') dzPut(d.n, dzR(v)); el.blur(); dzPanels(); return; }
  if (d.hex) { const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(el.value.trim()); if (m) { const h = '#' + (m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1]).toLowerCase(); dzDo(dzSelNodes().map(n => ({ id: n.id, s: { [d.hex]: dzHex(h, dzAlpha(n[d.hex])) } }))); } el.blur(); dzPanels(); return; }
  if (d.al) { const v = dzMath(el.value); if (!isNaN(v)) dzDo(dzSelNodes().map(n => ({ id: n.id, s: { [d.al]: dzHex(n[d.al] || '#1e1e1e', v) } }))); el.blur(); dzPanels(); return; }
  if (d.sel === 'scale') { DZ.scale = +el.value; return; } if (d.sel === 'kind') { DZ.kind = el.value; DZ.picked = true; dzPanels(); return; }
  if (d.sel === 'szw' || d.sel === 'szh') { dzSzPut(d.sel, el.value); return; }
  if ('ln' in d) { let v = el.value.trim(); if (v && !/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(v)) v = /^[^\s@]+@[^\s@]+\.\w+$/.test(v) ? 'mailto:' + v : 'https://' + v; if (/[\s"'<>]/.test(v)) toast('Bu bağlantı geçerli değil'); else dzPut('ln', v || null); el.blur(); dzPanels(); return; }
  if (d.sel === 'ff') { const ff = el.value || null; if (ff !== '@') dzDo(dzSelNodes().map(n => { const s = { ff, fn: null }; return { id: n.id, s: { ...s, ...dzTextFit({ ...n, ...s }) } }; })); return; }
  if (d.sel) dzPut(d.sel, d.sel === 'fw' ? +el.value : el.value || null);
  if (d.chk) dzPut(d.chk, el.checked ? null : true); if (d.flag) dzPut(d.flag, el.checked || null);
});
dzPB.addEventListener('click', e => {
  const al = e.target.closest('[data-align]')?.dataset.align; if (al) { dzAlign(al); return; }
  const fr = e.target.closest('[data-frame]')?.dataset.frame; if (fr) { dzFrameNew(fr); return; }
  const ly = e.target.closest('[data-lay]'); if (ly) { const v = ly.dataset.lay; dzLayOn(dzSelNodes().filter(n => n.t === 'frame').map(n => n.id), v); return; }
  const seg = e.target.closest('[data-seg]');
  if (seg) { const { seg: k, v } = seg.dataset; if (k === 'style') dzPut(v, dzSelNodes().every(n => n[v]) ? null : true); else dzPut(k, k === 'sd' ? (v ? true : null) : ['a', 'sh'].includes(k) ? +v || null : v || null); return; }
  const b = e.target.closest('[data-act]'), a = b?.dataset.act; if (!a) return;
  const ns = dzSelNodes();
  if (a === 'save') dzExport([...DZ.sel]);
  if (a === 'view') { const f = DZ.sel.size ? dzPath([...DZ.sel][0])[0] : dzKids('').find(id => dzNode(id).t === 'frame'); if (f) dzSiteView(f); }
  if (a === 'small' || a === 'small1') { DZ.small = a === 'small1'; dzPanels(); }
  if (a === 'lock') { const on = ns.some(n => n.lock); dzDo(ns.map(n => ({ id: n.id, s: { lock: on ? null : true } }))); }
  if (a === 'more') { const r = b.getBoundingClientRect(); dzMenu(r.right - 210, r.bottom + 4); }
  if (a === 'pic') dzPickFile(ns[0].id);
  if (a.startsWith('ic:')) dzSet(ns[0].id, { ic: a.slice(3) });
  if (a === '+f') dzDo(ns.map(n => ({ id: n.id, s: { f: n.f || '#d9d9de' } }))); if (a === '-f') dzDo(ns.map(n => ({ id: n.id, s: { f: null, f2: null } })));
  if (a === '+s') dzDo(ns.map(n => ({ id: n.id, s: { s: n.s || '#1e1e1e', sw: n.sw || 1 } }))); if (a === '-s') dzDo(ns.map(n => ({ id: n.id, s: { s: null, sw: null } })));
  if (a === 'grad') { const on = ns.every(n => n.f2); dzDo(ns.map(n => ({ id: n.id, s: on ? { f2: null, fa: null } : { f: n.f || '#6d4aff', f2: '#ff5fa2', fa: 45 } }))); }
});

/* ---------- layers: the "Katmanlar" tab of the left panel ---------- */

const DZ_LICON = { path: '<path d="M5 18C6 9 10 5 12 9s4 8 7-3"/>', frame: '<path d="M8 4v16M16 4v16M4 8h16M4 16h16"/>', group: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>', rect: '<rect x="5" y="6" width="14" height="12" rx="1.5"/>', ellipse: '<circle cx="12" cy="12" r="7"/>', line: '<path d="M6 18L18 6"/>', text: '<path d="M6 7V5h12v2M12 5v14M9.5 19h5"/>', image: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M20 15l-4-4-8 8"/>', icon: '<path d="M12 4l2.3 5 5.4.600-4 3.7 1.1 5.4L12 16l-4.8 2.7 1.1-5.4-4-3.7 5.4-.6z"/>' };
function dzLayers() {
  const box = $('#sideBody'); if (box.querySelector('input')) return;
  if (DZ.sel.size && DZ.sel.size < 50) for (const id of DZ.sel) for (const p of dzPath(id).slice(0, -1)) DZ.open.add(p); // show where it is
  let n = 0; const rows = [], MOST = 500;
  const go = (ids, d) => { for (let i = ids.length - 1; i >= 0; i--) { if (++n > MOST) return; const k = dzNode(ids[i]), kids = dzBoxy(k) && dzKids(k.id).length, open = kids && DZ.open.has(k.id);
    rows.push(`<div class="row dzRow${DZ.sel.has(k.id) ? ' on' : ''}${k.hid ? ' hiddenL' : ''}" data-dl="${k.id}" draggable="${dzCan()}" style="--d:${d}"><button class="dzFold${open ? ' open' : ''}" data-dla="fold" ${kids ? '' : 'style="visibility:hidden"'} aria-label="Aç / kapat">${TL_I.chev}</button><span class="ico">${dI(DZ_LICON[k.t])}</span><span class="name">${esc(dzName(k))}</span>
      ${dzCan() ? `<button class="act${k.lock ? ' keep' : ''}" data-dla="lock" title="${k.lock ? 'Kilidi aç' : 'Kilitle'}" aria-label="${k.lock ? 'Kilidi aç' : 'Kilitle'}">${k.lock ? I.lock : I.unlock}</button><button class="act${k.hid ? ' keep' : ''}" data-dla="hid" title="${k.hid ? 'Göster' : 'Gizle'}" aria-label="${k.hid ? 'Göster' : 'Gizle'}">${k.hid ? I.eyeOff : I.eye}</button>` : ''}</div>`);
    if (open) go(dzKids(k.id), d + 1); } };
  go(dzKids(''), 0);
  const html = `<div class="secHead"><span>${tr('Katmanlar')} · ${DZ.nodes.size}</span></div>` + (rows.join('') || `<div class="empty">${DZ.ready ? 'Bu tasarımda henüz bir şey yok.' : 'Tasarım açılıyor…'}</div>`) + (n > MOST ? '<div class="empty">Daha fazlası için bir çerçeveyi kapat.</div>' : '');
  if (dzLayers.html === html && box.querySelector('.dzRow, .empty')) return; dzLayers.html = html;
  const top = box.scrollTop; box.innerHTML = html; box.scrollTop = top;
}
const _renderSideD = renderSide;
renderSide = function () {
  _renderSideD(); dzLayers.html = '';
  if (DZ.on && S.side === 'layers') { $('#sideBody').innerHTML = ''; dzLayers(); }
};
const dzSide = $('#side');
dzSide.addEventListener('click', e => {
  const row = e.target.closest('[data-dl]'); if (!row) return; e.stopImmediatePropagation();
  const id = row.dataset.dl, a = e.target.closest('[data-dla]')?.dataset.dla; if (!dzNode(id)) return;
  if (a === 'fold') { DZ.open.has(id) ? DZ.open.delete(id) : DZ.open.add(id); if (!DZ.open.has(id)) for (const s of [...DZ.sel]) if (s !== id && dzPath(s).includes(id)) DZ.sel.delete(s); dzPaint(1); dzPanels(); return; }
  if (a) { dzSet(id, { [a]: dzNode(id)[a] ? null : true }); return; }
  dzSelect([id], e.shiftKey || e.metaKey || e.ctrlKey);
  const b = dzBounds([id]), m = dzRoom(), p = b && dzScreen(b); // bring it into view if it is not
  if (b && (p.x > m.x + m.w || p.y > m.y + m.h || p.x + b.w * S.view.z < m.x || p.y + b.h * S.view.z < m.y)) animateView({ ...S.view, x: m.x + m.w / 2 - (b.x + b.w / 2) * S.view.z, y: m.y + m.h / 2 - (b.y + b.h / 2) * S.view.z });
}, true);
dzSide.addEventListener('dblclick', e => {
  const row = e.target.closest('[data-dl]'); if (!row || e.target.closest('button') || !dzCan()) return;
  const id = row.dataset.dl, span = $('.name', row), n = dzNode(id); span.innerHTML = `<input class="tlEdit" maxlength="60" value="${esc(dzName(n))}" aria-label="Ad">`;
  const inp = $('input', span); inp.focus(); inp.select(); let done = false;
  const end = ok => { if (done) return; done = true; const v = inp.value.trim(); inp.remove(); if (ok && v && v !== dzName(n)) dzSet(id, { n: v }); dzLayers.html = ''; dzPanels(); };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') end(true); if (e.key === 'Escape') end(false); }); inp.addEventListener('blur', () => end(true));
});
let dzLDrag = null;
const dzSpot = (e, row) => { const r = row.getBoundingClientRect(), f = (e.clientY - r.top) / r.height; return dzBoxy(dzNode(row.dataset.dl)) && f > .3 && f < .7 ? 'in' : f < .5 ? 'over' : 'under'; };
const dzUnmark = () => $$('#side .dzRow').forEach(r => r.classList.remove('dIn', 'dOver', 'dUnder'));
dzSide.addEventListener('dragstart', e => { const row = e.target.closest?.('[data-dl]'); if (!row) return; const id = row.dataset.dl; if (!DZ.sel.has(id)) dzSelect([id]); dzLDrag = dzOrder(DZ.sel); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-layer', id); });
dzSide.addEventListener('dragover', e => { const row = e.target.closest?.('[data-dl]'); if (!row || !dzLDrag) return; e.preventDefault(); dzUnmark(); if (dzNode(row.dataset.dl) && !dzPath(row.dataset.dl).some(p => dzLDrag.includes(p))) row.classList.add({ in: 'dIn', over: 'dOver', under: 'dUnder' }[dzSpot(e, row)]); });
dzSide.addEventListener('drop', e => {
  const row = e.target.closest?.('[data-dl]'), ids = dzLDrag; if (!row || !ids) return; e.preventDefault(); e.stopPropagation(); dzUnmark(); dzLDrag = null;
  const at = row.dataset.dl, spot = dzSpot(e, row); if (!dzNode(at) || dzPath(at).some(p => ids.includes(p))) return;
  const p = spot === 'in' ? at : dzNode(at).p || '';
  dzBegin(); const homes = new Set(ids.map(id => dzNode(id).p).filter(Boolean)), move = ids.filter(id => (dzNode(id).p || '') !== p); if (move.length) dzInto(move, p);
  const list = dzKids(p).filter(id => !ids.includes(id)); dzBetween(ids, list, spot === 'in' ? list.length : list.indexOf(at) + (spot === 'over' ? 1 : 0)); dzSweep(homes); dzEnd();
});
dzSide.addEventListener('dragend', () => { dzLDrag = null; dzUnmark(); });

/* ---------- the menu ---------- */

function dzMenu(x, y) {
  const r = { left: x, right: x, top: y, bottom: y - 6, width: 0, height: 0 }, edit = dzCan(); if (!DZ.ready) return;
  const hit = dzLeafAt(toWorld(x, y)), top = dzTitleAt(x, y) || dzPick(hit), over = document.elementFromPoint(x, y) === dzO; if (over && top && !DZ.sel.has(top)) dzSelect([top]);
  const ns = dzSelNodes(), some = ns.length > 0, k = (label, key = '') => ({ label, key: MOD === '⌘' ? key : key.replace('⇧⌘', 'Ctrl+⇧').replace('⌘', 'Ctrl+') });
  tlMenu({ getBoundingClientRect: () => r, dataset: {} }, [
    ...(edit && some ? [
      { ...k('Çoğalt', '⌘D'), run: dzDup }, { ...k('Yeniden adlandır'), off: ns.length > 1, run: () => setTimeout(() => dzRename(ns[0].id)) }, '-',
      { ...k('Öne getir', ']'), run: () => dzStack('front') }, { ...k('Arkaya gönder', '['), run: () => dzStack('back') }, '-',
      { ...k('Grupla', '⌘G'), off: ns.length < 2, run: dzGroup }, { ...k('Grubu çöz', '⇧⌘G'), off: !ns.some(n => n.t === 'group'), run: dzUngroup },
      { ...k(ns.some(n => n.lock) ? 'Kilidi aç' : 'Kilitle'), run: () => { const on = ns.some(n => n.lock); dzDo(ns.map(n => ({ id: n.id, s: { lock: on ? null : true } }))); } }, { ...k('Gizle'), run: () => { dzDo(ns.map(n => ({ id: n.id, s: { hid: true } }))); dzSelect([]); } }, '-'] : []),
    ...(some ? [{ ...k('Dışa aktar', '⌘E'), run: () => dzExport([...DZ.sel]) }] : [{ ...k('Ekrana sığdır', '⇧1'), run: () => dzFit() }]),
    ...(edit && !some ? [{ ...k('Hepsini göster ve kilitleri aç'), run: () => dzDo([...DZ.nodes.values()].filter(n => n.lock || n.hid).map(n => ({ id: n.id, s: { lock: null, hid: null } }))) }] : []),
    ...(edit && some ? ['-', { ...k('Sil', '⌫'), danger: true, run: dzDelete }] : []),
  ]);
}

/* ---------- saving as a picture: made here in the browser ---------- */

async function dzExport(ids) {
  if (!DZ.ready || DZ.saving) return; if (DZ.edit) dzEndText(); if (DZ.kind === 'pdf') return dzPdfSave(ids); if (DZ.kind === 'fig') return dzExportFig(ids);
  ids = (ids.length ? dzOrder(ids) : dzKids('').filter(id => dzNode(id).t === 'frame')).filter(id => dzNode(id) && !dzNode(id).hid);
  if (!ids.length) { toast('Önce bir çerçeve ya da parça seç'); return; }
  const kind = DZ.kind, lots = ids.every(id => dzIsFrameTop(dzNode(id))) || kind === 'html' ? ids.map(id => [id]) : [ids], used = new Set();
  DZ.saving = true; dzPanels(); await new Promise(ok => setTimeout(ok, 30)); // the button says so first
  try {
    for (const lot of lots) {
      if (!lot.every(dzNode)) continue; // taken away meanwhile
      let name = (dzName(dzNode(lot[0])).replace(/[\\/:*?"<>|\n]+/g, ' ').trim() || 'tasarim').slice(0, 60), blob; for (let i = 2, n = name; used.has(name); i++) name = `${n} ${i}`; used.add(name);
      if (kind === 'svg') { await document.fonts?.ready; const s = await dzSvg(lot); blob = s && new Blob([s], { type: 'image/svg+xml' }); }
      else if (kind === 'html') { const s = await dzHtml(lot[0], name); blob = s && new Blob([s], { type: 'text/html' }); }
      else {
        const cv = await dzRender(lot, DZ.scale, kind === 'jpg'); if (!cv || (kind === 'avif' && !await dzCanAvif(cv.width, cv.height))) { toast('Bu boyut çok büyük: daha küçük bir ölçek seç'); continue; }
        blob = await dzEncode(cv, kind, DZ.small);
      }
      if (!blob) { toast('Resim hazırlanamadı'); continue; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${name}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      if (lots.length > 1) await new Promise(ok => setTimeout(ok, 250)); // browsers drop downloads that come at once
    }
  } finally { DZ.saving = false; dzPanels(); }
}
async function dzExportFig(ids) { // all of it in one file: what is chosen, or the whole page
  const page = pagesOf().find(p => p.id === DZ.page)?.name || 'Figma', all = !ids.length; ids = dzTop(all ? dzKids('') : dzOrder(ids)); if (!ids.length) { toast('Bu sayfa boş'); return; }
  const name = ((ids.length === 1 && !all ? dzName(dzNode(ids[0])) : page).replace(/[\\/:*?"<>|\n]+/g, ' ').trim() || 'tasarim').slice(0, 60);
  DZ.saving = true; dzPanels(); await new Promise(ok => setTimeout(ok, 30));
  try {
    await dzLib('figwrite.js'); const got = await fwFile(ids, page); if (!got) { toast('Dosya hazırlanamadı'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(got.blob); a.download = name + '.fig'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    if (got.lost) toast('Bazı görseller dosyaya eklenemedi'); else if (got.plain) toast('İndirildi. Izgaralar yerinde duruyor ama kendiliğinden dizilmez.');
  } catch (e) { console.warn('fig', e); toast(e.message === 'net' ? 'İnternet gerekiyor' : 'Dosya hazırlanamadı'); } finally { DZ.saving = false; dzPanels(); }
}
async function dzRender(ids, k, ground) {
  const b = dzSaveBox(ids); if (!b) return null;
  const w = Math.max(1, Math.round(b.w * k)), h = Math.max(1, Math.round(b.h * k)); if (w > 16000 || h > 16000 || w * h > 120e6) return null;
  const all = dzAll(ids).map(dzNode); await Promise.all(all.filter(n => n.src).map(n => dzImg(n.src).decode().catch(() => {}))); await document.fonts?.ready;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d');
  if (ground) { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); }
  c.setTransform(k, 0, 0, k, -b.x * k, -b.y * k);
  const groups = new Map(); for (const id of ids) { const o = dzOff(id), key = o.x + ',' + o.y; groups.set(key, [...(groups.get(key) || []), id]); }
  for (const [key, list] of groups) { const [x, y] = key.split(',').map(Number); dzDrawList(c, list, x, y, b, { k, dpr: 1, alpha: 1, still: true }); }
  return cv;
}

/* ---------- an empty page ---------- */

function dzStartCard() {
  const el = $('#dzStart'), on = DZ.ready && !DZ.nodes.size && DZ.tool === 'select' && dzCan() && !dzPop.open; if (el.hidden === !on) return;
  el.hidden = !on; if (!on) { el.innerHTML = ''; return; }
  const pick = ['Telefon', 'Web', 'Sunum', 'Instagram gönderisi', 'Hikâye'], all = DZ_FRAMES.flatMap(g => g[1]);
  el.innerHTML = `<h2>Ne tasarlıyoruz?</h2><div>${pick.map(n => { const [, w, h] = all.find(x => x[0] === n), k = 76 / Math.max(w, h); return `<button data-frame="${n}"><span><i style="width:${w * k}px;height:${h * k}px"></i></span><b>${n}</b><small>${w} × ${h}</small></button>`; }).join('')}<button data-site><span><i class="dzMini" style="width:62px;height:76px"></i></span><b>Site</b><small>hazır bölümlerle</small></button></div><p>Başka boyutlar için <kbd>F</kbd>, boş sayfaya çizmek için alttan bir araç seç.<br>Figma dosyan varsa buraya sürükle ya da <button class="dzFig" data-fig>.fig dosyası aç</button></p>`;
}
$('#dzStart').addEventListener('click', e => { if (e.target.closest('[data-fig]')) { dzPickFile(null, '.fig'); return; } if (e.target.closest('[data-site]')) { dzInsertSite('Bütün site'); return; } const f = e.target.closest('[data-frame]')?.dataset.frame; if (f) dzFrameNew(f); });
dzTools();
