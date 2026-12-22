'use strict';
/* Design pages: a frame as a web page. One HTML file with its CSS and pictures inside, no scripts.
   Automatic frames become flexbox and grid, so the page follows the width of the screen; what
   lies free in a frame keeps its place in it. */

const dzSlug = s => (s || '').toLowerCase().replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
async function dzHtml(root, title) {
  const top = dzNode(root); if (!top) return null; const auto = dzAuto(top), W = Math.max(1, top.w), R = v => +(+v).toFixed(2), X = v => R(v) ? R(v) + 'px' : '0';
  const rules = new Map(), names = new Set(), ids = new Set(), pics = new Map(), texts = dzAll([root]).map(dzNode).filter(n => n.t === 'text' && !n.hid), biggest = Math.max(0, ...texts.map(n => n.fs || 16)); let h1 = false, seq = 0;
  for (const src of new Set(dzAll([root]).map(id => dzNode(id).src).filter(Boolean))) try { const f = await (await fetch(src)).blob(); pics.set(src, await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); })); } catch { }
  const cls = (n, css, phone = '') => { // the same look, the same class
    const key = css.filter(Boolean).join(';') + '|' + phone; let c = rules.get(key); if (c) return c.name; const base = dzSlug(n.n) || { frame: 'kutu', group: 'grup', rect: 'kutu', ellipse: 'daire', text: 'yazi', image: 'resim', icon: 'ikon', line: 'cizgi', path: 'cizim' }[n.t]; let name = /^\d/.test(base) ? 'k-' + base : base; for (let i = 2; names.has(name); i++) name = (/^\d/.test(base) ? 'k-' : '') + base + '-' + i;
    names.add(name); rules.set(key, { name, css: css.filter(Boolean), phone }); return name;
  };
  const face = n => { const sh = DZ_SHADOWS[n.sh || 0]; return [n.f2 ? `background:linear-gradient(${R(((n.fa ?? 90) + 90) % 360)}deg,${n.f || '#ffffff00'},${n.f2})` : n.f && `background:${n.f}`, n.s && n.sw && `border:${X(n.sw)} ${n.sd ? 'dashed' : 'solid'} ${n.s}`, n.t === 'ellipse' ? 'border-radius:50%' : n.rad && `border-radius:${X(n.rad)}`, sh && `box-shadow:0 ${X(sh[1])} ${X(sh[2])} rgba(0,0,0,${sh[3]})`, n.o != null && n.o < 1 && `opacity:${n.o}`]; };
  const soft = v => auto && W >= 800 && v > 32 ? `clamp(20px,${R(v / W * 100)}vw,${X(v)})` : X(v); // wide room gives way on a narrow screen
  const lineOf = (n, p) => { const out = []; let l = [], x = -Infinity, low = Infinity; for (const k of dzKids(p.id).map(dzNode)) { if (k.hid || k.abs) continue; const b = dzBounds([k.id]); if (!b) continue; if (b.x <= x || b.y > low - .01) { out.push(l); l = []; } l.push(k); x = b.x; low = b.y + b.h; } out.push(l); return out.find(q => q.includes(n)) || [n]; };
  const softY = v => auto && W >= 800 && v > 56 ? `clamp(${X(Math.round(v * .55))},${R(v / W * 100)}vw,${X(v)})` : X(v);
  const calm = id => dzPath(id).some(p => { const n = dzNode(p); return p !== root && (n.ln || (n.p === root && /^(ust|menu|site-menu|nav|header|alt-bilgi|footer)/.test(dzSlug(n.n)))); }); // no headings in the menu, in the footer, on a button
  // Where a thing stands, by what it lies in. own: it knows its size itself.
  const stand = (n, p, o, tall) => {
    if (n === top) return []; const box = n.t === 'group' ? { ...dzBounds([n.id]), r: 0 } : dzRect(n.id), turn = n.r ? `transform:rotate(${R(n.r)}deg)` : '', hugW = dzAuto(n) ? n.hw : n.t === 'text' && n.aw, hugH = dzAuto(n) ? n.hh : n.t === 'text';
    if (!dzAuto(p) || n.abs) return ['position:absolute', `left:${X(box.x - o.x)}`, `top:${X(box.y - o.y)}`, !hugW && `width:${X(n.w || box.w)}`, !hugH && `height:${X(tall ?? (n.h || box.h))}`, turn];
    const out = [], col = p.lay === 'col', grid = p.lay === 'grid', can = n.t !== 'group', fx = n.sx && can, fy = n.sy && can, w = n.t === 'group' ? box.w : n.w, h = n.t === 'group' ? box.h : n.h;
    // a box that fills a direction where nothing else gives a size keeps its own
    const wraps = p.wr && !col && !grid && !p.hw, line = grid || wraps ? lineOf(n, p) : dzKids(p.id).map(dzNode).filter(k => !k.hid && !k.abs), alone = (key, list) => dzHollow(n, key) && list.every(k => dzHollow(k, key));
    if (grid) {
      const fh = fy && !alone('sy', line), fw = fx && !(p.hw && alone('sx', dzKids(p.id).map(dzNode).filter(k => !k.hid && !k.abs))); out.push(n.cs > 1 && `grid-column:span ${Math.min(n.cs, p.gc || 2)}`, fw ? '' : `justify-self:${{ center: 'center', end: 'end' }[p.ai] || 'start'}`, fh && 'align-self:stretch', fh && n.t === 'image' && 'contain:size');
      if (!fw && !hugW) out.push(`width:${X(w)}`); if (!fh && !hugH) out.push(`${dzAuto(n) ? 'min-height' : 'height'}:${X(h)}`);
    } else if (wraps) {
      const fh = fy && !alone('sy', line); out.push(fx ? 'flex:0 0 100%' : 'flex:none', fh && 'align-self:stretch', fh && n.t === 'image' && 'contain:size'); if (!fx && !hugW) out.push(`width:${X(w)}`); if (!fh && !hugH) out.push(`${dzAuto(n) ? 'min-height' : 'height'}:${X(h)}`);
    } else {
      const main = col ? fy && !p.hh : fx && !p.hw, side = col ? fx && !(p.hw && alone('sx', line)) : fy && !(p.hh && alone('sy', line)), key = col ? 'sy' : 'sx';
      // the same room for each: all start from the widest padding among them
      const least = main && Math.max(0, ...line.filter(k => dzFills(k, key)).map(k => dzAuto(k) ? dzPadOf(k, col) : 0));
      out.push(main ? `flex:1 1 ${X(least)}` : 'flex:none', main && !col && 'min-width:0', side && 'align-self:stretch', side && n.t === 'image' && 'contain:size');
      if (!(col ? side : main) && !hugW) out.push(`width:${X(w)}`); if (!(col ? main : side) && !hugH) out.push(`${dzAuto(n) ? 'min-height' : 'height'}:${X(h)}`);
    }
    out.push('max-width:100%', turn); return out;
  };
  const draw = async n => (await dzSvg([n.id], 's' + ++seq + '-')) || '';
  const link = (n, tag) => n.ln ? 'a' : tag, attrs = (n, name, extra = '') => `${n.ln ? ` href="${esc(n.ln)}"${/^https?:/.test(n.ln) ? ' rel="noopener"' : ''}` : ''} class="${name}"${extra}`;
  const go = async (id, p, o, depth) => {
    const n = dzNode(id); if (n.hid) return ''; const pad = '  '.repeat(depth + 1);
    if (n.t === 'text') {
      const fs = n.fs || 16, at = stand(n, p, o), big = !calm(id) && /\p{L}{2}/u.test(n.tx || '') && fs >= 18 && (fs >= 24 || (n.fw || 400) >= 600), tag = !big ? 'p' : !h1 && fs === biggest ? (h1 = true, 'h1') : fs >= 24 ? 'h2' : 'h3', flows = auto && dzInAuto(n);
      return `${pad}<${link(n, tag)}${attrs(n, cls(n, [...at, n.aw && (flows ? 'width:max-content' : 'white-space:pre'), `font-size:${auto && W >= 800 && fs >= 36 ? `clamp(${X(Math.round(fs * .55 + 4))},${R(fs / W * 100 * 1.25)}vw,${X(fs)})` : X(fs)}`, `line-height:${n.lh || 1.3}`, (n.fw || 400) !== 400 && `font-weight:${n.fw}`, (n.ff || n.fn) && `font-family:${dzFamily(n)}`, n.it && 'font-style:italic', n.ul && 'text-decoration:underline', n.ls && `letter-spacing:${X(n.ls)}`, n.al && `text-align:${n.al}`, `color:${n.f || '#1e1e1e'}`, n.o != null && n.o < 1 && `opacity:${n.o}`, n.sh && `text-shadow:0 ${X(DZ_SHADOWS[n.sh][1])} ${X(DZ_SHADOWS[n.sh][2])} rgba(0,0,0,${DZ_SHADOWS[n.sh][3]})`]))}>${esc(n.tx || '')}</${link(n, tag)}>\n`;
    }
    if (n.t === 'image' && pics.has(n.src)) return `${pad}${n.ln ? `<a href="${esc(n.ln)}">` : ''}<img class="${cls(n, [...stand(n, p, o), ...face(n), `object-fit:${n.fit === 'contain' ? 'contain' : 'cover'}`])}" src="${pics.get(n.src)}" alt="${esc(n.n || '')}">${n.ln ? '</a>' : ''}\n`;
    if (n.t === 'line' && !n.a && !n.r) return `${pad}<div class="${cls(n, [...stand(n, p, o, 0).filter(x => x && !x.startsWith('height')), 'height:0', `border-top:${X(n.sw || 2)} ${n.sd ? 'dashed' : 'solid'} ${n.s || '#1e1e1e'}`, `margin:${X(-(n.sw || 2) / 2)} 0`])}"></div>\n`;
    if (['icon', 'path', 'line'].includes(n.t) || (n.t === 'image' && !n.src)) { // drawn; turned already
      const b = dzBounds([id]), k = { ...n, r: 0, w: b.w, h: Math.max(1, b.h) }, at = stand(k, p, o).filter(x => x && !/^(left|top|width|height):/.test(x)); if (!dzAuto(p) || n.abs) at.push(`left:${X(b.x - o.x)}`, `top:${X(b.y - o.y)}`);
      const s = (await draw(n)).replace('CLASS', `class="${cls(n, [...at, !(dzInAuto(n) && n.sx) && `width:${X(b.w)}`, `height:${X(Math.max(1, b.h))}`, 'overflow:visible'])}"`); return `${pad}${n.ln ? `<a href="${esc(n.ln)}">${s}</a>` : s}\n`;
    }
    if (n.t === 'rect' || n.t === 'ellipse' || n.t === 'image') return `${pad}<${link(n, 'div')}${attrs(n, cls(n, [...stand(n, p, o), ...face(n)]))}></${link(n, 'div')}>\n`;
    const b = n.t === 'group' ? dzBounds([id]) : dzRect(id); if (!b) return ''; const flows = dzAuto(n), css = [...stand(n, p, o)]; let phone = '';
    if (n.t === 'frame') css.push(...face(n), !n.nc && n !== top && 'overflow:hidden;overflow:clip');
    if (flows) {
      const side = { center: 'center', end: 'flex-end' }[n.ai] || 'flex-start', g = n.gr != null && n.gr !== (n.gap || 0) ? `${X(Math.max(0, n.gr))} ${X(Math.max(0, n.gap || 0))}` : n.gap > 0 && X(n.gap);
      if (n.lay === 'grid') css.push('display:grid', `grid-template-columns:repeat(${n.gc || 2},minmax(0,1fr))`, `align-items:${{ center: 'center', end: 'end' }[n.ai] || 'start'}`, 'align-content:start');
      else css.push('display:flex', n.lay === 'col' && 'flex-direction:column', n.jc && `justify-content:${{ center: 'center', end: 'flex-end', between: 'space-between' }[n.jc]}`, `align-items:${side}`, n.wr && n.lay === 'row' && !n.hw && `flex-wrap:wrap;align-content:${side}`);
      css.push(g && `gap:${g}`, (n.pt || n.pr || n.pb || n.pl) && `padding:${softY(n.pt || 0)} ${soft(n.pr || 0)} ${softY(n.pb || 0)} ${soft(n.pl || 0)}`);
      if (n.mb) phone = n.lay === 'grid' ? 'grid-template-columns:1fr' : 'flex-direction:column;align-items:stretch';
      else if (n.lay === 'grid' && (n.gc || 2) > 2) phone = 'grid-template-columns:repeat(2,minmax(0,1fr))'; else if (n.lay === 'row' && (!n.wr || n.hw) && W >= 800) phone = 'flex-wrap:wrap';
    } else if (n !== top && (dzAuto(p) && !n.abs)) css.push('position:relative');
    if (n === top) css.push(...(flows ? ['width:100%', W < 600 && `max-width:${X(W)}`, 'min-height:100vh', 'margin:0 auto'] : ['position:relative', `width:${X(W)}`, `height:${X(n.h)}`, 'margin:0 auto', !n.nc && 'overflow:hidden']));
    if (flows && n !== top && dzKids(id).some(k => dzNode(k).abs)) css.push('position:relative');
    let inner = ''; for (const k of dzKids(id)) inner += await go(k, n.t === 'group' ? null : n, { x: b.x + (n.s && n.sw && n.t === 'frame' && !flows ? n.sw : 0), y: b.y + (n.s && n.sw && n.t === 'frame' && !flows ? n.sw : 0) }, depth + 1);
    const part = p === top && auto && n.t === 'frame', nm = dzSlug(n.n); let tag = n === top ? 'main' : 'div', extra = '';
    if (part) { const list = dzKids(root), low = nm; tag = /^(ust|menu|site-menu|nav|header|baslik-cubugu)/.test(low) && list[0] === id ? 'header' : /(alt-bilgi|footer)/.test(low) && list.at(-1) === id ? 'footer' : 'section'; if (nm && !ids.has(nm)) { ids.add(nm); extra = ` id="${nm}"`; } }
    tag = n === top ? tag : link(n, tag); return `${pad}<${tag}${attrs(n === top ? { ...n, ln: '' } : n, cls(n, css, phone), extra)}>\n${inner}${pad}</${tag}>\n`;
  };
  const body = await go(root, null, { x: 0, y: 0 }, 0), phones = [...rules.values()].filter(r => r.phone);
  const css = `*{box-sizing:border-box;margin:0;padding:0}\nhtml{scroll-behavior:smooth;-webkit-text-size-adjust:100%}\nbody{font:16px/1.3 ${DZ_FONTS['']};${top.f && !top.f2 ? `background:${top.f};` : ''}-webkit-font-smoothing:antialiased}\nh1,h2,h3{font-weight:400}\nh1,h2,h3,p,a{white-space:pre-wrap;overflow-wrap:break-word}\na{color:inherit;text-decoration:none}\nimg,svg{display:block}\n`
    + [...rules.values()].map(r => `.${r.name}{${r.css.join(';')}}`).join('\n') + (auto && phones.length ? `\n@media (max-width:640px){\n${phones.map(r => `  .${r.name}{${r.phone}}`).join('\n')}\n${phones.filter(r => /column;/.test(r.phone)).map(r => `  .${r.name}>*{flex:none}`).join('\n')}\n}` : '') + '\n';
  return `<!DOCTYPE html>\n<html lang="${esc(document.documentElement.lang || 'tr')}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="${auto || W < 600 ? 'width=device-width,initial-scale=1' : `width=${Math.round(W)}`}">\n<title>${esc(title || dzName(top))}</title>\n<style>\n${css}</style>\n</head>\n<body>\n${body}</body>\n</html>\n`;
}

/* ---------- looking at it as a site ---------- */

async function dzSiteView(id) {
  const n = dzNode(id); if (!n) return; const html = await dzHtml(id, dzName(n)); if (!html) return; $('#dzView')?.remove();
  const el = document.createElement('div'); el.id = 'dzView'; el.className = 'dzView'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', tr('Site önizleme'));
  el.innerHTML = `<header><b>${esc(dzName(n))}</b><div class="dzSeg" role="group">${[['', 'Bilgisayar'], ['820', 'Tablet'], ['390', 'Telefon']].map(([w, t]) => `<button data-w="${w}">${t}</button>`).join('')}</div><button class="icon" data-x aria-label="Kapat">${I.x}</button></header><div class="dzViewIn"><iframe sandbox="" title="Site önizleme"></iframe></div>`;
  const fr = $('iframe', el), wide = w => { fr.style.width = w ? w + 'px' : '100%'; $$('[data-w]', el).forEach(b => b.classList.toggle('on', b.dataset.w === w)); }, off = () => { el.remove(); removeEventListener('keydown', key, true); }, key = e => { if (['Tab', 'Enter', ' '].includes(e.key)) return; e.stopImmediatePropagation(); if (e.key === 'Escape') { e.preventDefault(); off(); } };
  fr.srcdoc = html; el.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) wide(b.dataset.w); if (e.target.closest('[data-x]')) off(); }); addEventListener('keydown', key, true); document.body.append(el); wide(n.w < 600 ? '390' : ''); $('[data-x]', el).focus();
}
