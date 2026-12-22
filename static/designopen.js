'use strict';
/* Design pages: opening drawings made elsewhere. An SVG file, or one copied as SVG in Figma and
   the like, becomes shapes, texts, pictures and frames that can be changed here. */

/* ---------- path data ---------- */

// Any path data as [command, numbers…] of only M L C Z, from the page's zero.
function dzPathRead(d) {
  const out = [], bits = String(d || '').match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [], need = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, px = null, py = null, was = '';
  // the flags of an arc may be written without a space: "a1 1 0 01.5.5"
  const flag = () => { const t = bits[i]; if (t === undefined) return NaN; if (/^[01]./.test(t)) { bits[i] = t.slice(1); return +t[0]; } i++; return +t; };
  while (i < bits.length) {
    if (/^[a-zA-Z]$/.test(bits[i])) cmd = bits[i++]; else if (!cmd || /z/i.test(cmd)) break;
    const up = cmd.toUpperCase(), rel = cmd !== up, n = need[up]; if (n === undefined) break;
    const a = []; for (let k = 0; k < n; k++) { if (up === 'A' && (k === 3 || k === 4)) a.push(flag()); else { if (/^[a-zA-Z]$/.test(bits[i] ?? 'z')) return out; a.push(+bits[i++]); } }
    if (a.some(isNaN)) return out;
    const X = v => rel ? v + x : v, Y = v => rel ? v + y : v, line = (u, v) => { out.push(['L', u, v]); x = u; y = v; }, curve = (...c) => { out.push(['C', ...c]); x = c[4]; y = c[5]; };
    if (up === 'M') { x = X(a[0]); y = Y(a[1]); sx = x; sy = y; out.push(['M', x, y]); cmd = rel ? 'l' : 'L'; }
    else if (up === 'L') line(X(a[0]), Y(a[1])); else if (up === 'H') line(X(a[0]), y); else if (up === 'V') line(x, Y(a[0]));
    else if (up === 'Z') { out.push(['Z']); x = sx; y = sy; }
    else if (up === 'C') { const [p, q] = [X(a[2]), Y(a[3])]; curve(X(a[0]), Y(a[1]), p, q, X(a[4]), Y(a[5])); px = p; py = q; }
    else if (up === 'S') { const c = /[CS]/.test(was) ? [2 * x - px, 2 * y - py] : [x, y], p = X(a[0]), q = Y(a[1]); curve(...c, p, q, X(a[2]), Y(a[3])); px = p; py = q; }
    else if (up === 'Q' || up === 'T') {
      const p = up === 'Q' ? X(a[0]) : /[QT]/.test(was) ? 2 * x - px : x, q = up === 'Q' ? Y(a[1]) : /[QT]/.test(was) ? 2 * y - py : y, u = X(a[n - 2]), v = Y(a[n - 1]);
      curve(x + (p - x) * 2 / 3, y + (q - y) * 2 / 3, u + (p - u) * 2 / 3, v + (q - v) * 2 / 3, u, v); px = p; py = q;
    } else if (up === 'A') { const u = X(a[5]), v = Y(a[6]); for (const c of dzArc(x, y, a[0], a[1], a[2], a[3], a[4], u, v)) curve(...c); x = u; y = v; }
    was = up;
  }
  return out;
}
function dzArc(x1, y1, rx, ry, turn, large, sweep, x2, y2) { // an arc as curves of a quarter turn at most
  rx = Math.abs(rx); ry = Math.abs(ry); if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  const t = turn * Math.PI / 180, cos = Math.cos(t), sin = Math.sin(t), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, u = cos * dx + sin * dy, v = cos * dy - sin * dx;
  const big = (u / rx) ** 2 + (v / ry) ** 2; if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * v * v - ry * ry * u * u) / (rx * rx * v * v + ry * ry * u * u)));
  const cu = k * rx * v / ry, cv = -k * ry * u / rx, cx = cos * cu - sin * cv + (x1 + x2) / 2, cy = sin * cu + cos * cv + (y1 + y2) / 2;
  const a0 = Math.atan2((v - cv) / ry, (u - cu) / rx); let da = Math.atan2((-v - cv) / ry, (-u - cu) / rx) - a0; if (sweep && da < 0) da += 2 * Math.PI; if (!sweep && da > 0) da -= 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(da) / (Math.PI / 2) - 1e-9)), s = da / n, h = 4 / 3 * Math.tan(s / 4), out = [], at = (p, q) => [cx + cos * p * rx - sin * q * ry, cy + sin * p * rx + cos * q * ry];
  for (let i = 0; i < n; i++) { const a = a0 + s * i, b = a + s; out.push([...at(Math.cos(a) - h * Math.sin(a), Math.sin(a) + h * Math.cos(a)), ...at(Math.cos(b) + h * Math.sin(b), Math.sin(b) - h * Math.cos(b)), ...(i === n - 1 ? [x2, y2] : at(Math.cos(b), Math.sin(b)))]); }
  return out;
}
const dzPathMove = (list, [a, b, c, d, e, f]) => list.map(([k, ...v]) => { const o = [k]; for (let i = 0; i < v.length; i += 2) o.push(a * v[i] + c * v[i + 1] + e, b * v[i] + d * v[i + 1] + f); return o; });
const dzPathWrite = (list, dec = 2) => list.map(([k, ...v]) => k + v.map(n => +n.toFixed(dec)).join(' ')).join('');
const dzPathTo = (d, m) => dzPathWrite(dzPathMove(dzPathRead(d), m));
function dzPathBox(list) { // how far it reaches, curves followed exactly
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, x = 0, y = 0, sx = 0, sy = 0; const put = (u, v) => { if (u != null) { x0 = Math.min(x0, u); x1 = Math.max(x1, u); } if (v != null) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); } };
  const peaks = (p0, p1, p2, p3, f) => { const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0, ts = Math.abs(a) < 1e-9 ? (b ? [-c / b] : []) : (q => q < 0 ? [] : [(-b + Math.sqrt(q)) / (2 * a), (-b - Math.sqrt(q)) / (2 * a)])(b * b - 4 * a * c); for (const t of ts) if (t > 0 && t < 1) { const s = 1 - t; f(s * s * s * p0 + 3 * s * s * t * p1 + 3 * s * t * t * p2 + t * t * t * p3); } };
  for (const [k, ...v] of list) {
    if (k === 'Z') { x = sx; y = sy; continue; }
    if (k === 'M') { sx = v[0]; sy = v[1]; }
    if (k === 'C') { put(x, y); peaks(x, v[0], v[2], v[4], u => put(u, null)); peaks(y, v[1], v[3], v[5], u => put(null, u)); }
    if (k !== 'M' || list.length === 1) put(v.at(-2), v.at(-1)); if (k === 'L') put(x, y);
    x = v.at(-2); y = v.at(-1);
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// A drawing as a node: its box, and the path within it. list is in the space of its parent.
function dzPathNode(list, s) {
  const b = dzPathBox(list); if (!b) return null;
  const d = dzPathWrite(dzPathMove(list, [1, 0, 0, 1, -b.x, -b.y]), Math.max(b.w, b.h) < 64 ? 3 : 2); if (d.length > 200000) return null;
  return { t: 'path', x: dzR(b.x), y: dzR(b.y), w: dzR(b.w), h: dzR(b.h), vw: dzR(b.w), vh: dzR(b.h), d, ...s };
}

/* ---------- colours ---------- */

const dzCss = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
function dzColorOf(css, alpha = 1) { // any colour a browser knows as #rrggbb(aa)
  if (!css || css === 'none' || css === 'transparent') return null;
  dzCss.fillStyle = '#000'; dzCss.fillStyle = css; const v = dzCss.fillStyle; let hex = v, a = 1;
  if (v[0] !== '#') { const m = v.match(/[\d.]+/g); if (!m) return null; hex = '#' + m.slice(0, 3).map(x => Math.round(+x).toString(16).padStart(2, '0')).join(''); a = m[3] == null ? 1 : +m[3]; }
  a *= alpha; return a <= 0 ? null : dzHex(hex, a * 100);
}
const dzNearShadow = blur => { let best = 1; for (let i = 1; i < DZ_SHADOWS.length; i++) if (Math.abs(DZ_SHADOWS[i][2] - blur) < Math.abs(DZ_SHADOWS[best][2] - blur)) best = i; return best; };

/* ---------- SVG ---------- */

const DZ_SVG = 'http://www.w3.org/2000/svg';
// The text of an SVG as nodes, ready for dzAdd: { nodes, w, h, plain }; plain counts what lost something.
async function dzSvgRead(text, name) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml'), src = doc.documentElement; if (doc.querySelector('parsererror') || src.localName !== 'svg') return null;
  // nothing in it may run, load or reach out
  for (const el of [...src.querySelectorAll('script, foreignObject, animate, animateTransform, animateMotion, set, iframe, a > script')]) el.remove();
  for (const el of [src, ...src.querySelectorAll('*')]) for (const at of [...el.attributes]) {
    const n = at.localName.toLowerCase(), v = at.value.trim();
    if (n.startsWith('on')) el.removeAttributeNode(at); else if (n === 'href' && !v.startsWith('#') && !/^data:image\/(png|jpe?g|gif|webp);/i.test(v)) el.removeAttributeNode(at);
    else if (/url\(\s*['"]?(?!#|['"])/i.test(v)) el.removeAttributeNode(at);
  }
  for (const el of src.querySelectorAll('style')) if (/@import|url\(\s*['"]?(?!#)/i.test(el.textContent)) el.remove();
  const vb = (src.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number), size = (k, i) => { const v = src.getAttribute(k) || '', n = parseFloat(v); return n > 0 && !v.includes('%') ? n * ({ pt: 4 / 3, mm: 96 / 25.4, cm: 96 / 2.54, in: 96 }[v.replace(/[\d.\s]+/, '')] || 1) : vb[i] > 0 ? vb[i] : [300, 150][i - 2]; };
  const W = size('width', 2), H = size('height', 3), host = document.createElement('div'); src.setAttribute('width', W); src.setAttribute('height', H);
  host.style.cssText = 'all:initial;color:#000;position:fixed;left:-99999px;top:0;width:0;height:0;overflow:hidden;visibility:hidden;contain:strict'; document.body.append(host);
  const root = host.attachShadow({ mode: 'closed' }), svg = document.importNode(src, true); root.append(svg); // its styles stay in there
  try { return await dzSvgWalk(svg, W, H, name); } finally { host.remove(); }
}
async function dzSvgWalk(svg, W, H, name) {
  const nodes = [], pics = []; let seq = 0, plain = 0, nest = 0, uses = 0; const id = () => 'n' + ++seq, ref = v => { const m = /url\(["']?#([^"')]+)["']?\)/.exec(v || ''); return m && svg.querySelector('#' + CSS.escape(m[1])); }, link = el => el && (el.getAttribute('href') || el.getAttributeNS('http://www.w3.org/1999/xlink', 'href')) || '';
  const mat = el => { const m = el.getCTM?.(); return m ? [m.a, m.b, m.c, m.d, m.e, m.f] : [1, 0, 0, 1, 0, 0]; };
  const split = ([a, b, c, d]) => { const sx = Math.hypot(a, b) || 1e-6, det = a * d - b * c; return { sx, sy: Math.abs(det) / sx, r: Math.atan2(b, a) * 180 / Math.PI, straight: Math.abs(a * c + b * d) < 1e-3 * sx * (Math.hypot(c, d) || 1e-6), flip: det < 0 }; };
  const num = (el, k) => el[k]?.baseVal?.value ?? 0;
  const paint = (cs, k, m) => { // a fill or a line: { f } or { f, f2, fa } or { pic }
    const v = cs[k], al = parseFloat(cs[k + 'Opacity'] ?? 1); if (!v || v === 'none') return null;
    const g = ref(v); if (!g) return /url\(/.test(v) ? null : (c => c && { f: c })(dzColorOf(v, al));
    if (g.localName === 'pattern') { const im = g.querySelector('image') || svg.querySelector(CSS.escape ? '#' + CSS.escape(link(g.querySelector('use')).slice(1) || '-') : 'none'); return im && link(im).startsWith('data:') ? { pic: link(im) } : null; }
    let from = g; for (let i = 0; i < 5 && !from.querySelector('stop') && link(from).startsWith('#'); i++) from = svg.querySelector('#' + CSS.escape(link(from).slice(1))) || from;
    const stops = [...from.querySelectorAll('stop')].map(s => { const c = getComputedStyle(s); return dzColorOf(c.stopColor, (parseFloat(c.stopOpacity) || 0) * al) || (dzColorOf(c.stopColor) || '#ffffff') + '00'; }); if (!stops.length) return null;
    if (stops.length === 1) return { f: stops[0] }; if (stops.length > 2 || g.localName !== 'linearGradient') plain++;
    let fa = 90; if (g.localName === 'linearGradient') { const t = g.gradientTransform.baseVal.consolidate()?.matrix, dx = num(g, 'x2') - num(g, 'x1'), dy = num(g, 'y2') - num(g, 'y1'), u = t ? t.a * dx + t.c * dy : dx, w = t ? t.b * dx + t.d * dy : dy; fa = Math.atan2(m[1] * u + m[3] * w, m[0] * u + m[2] * w) * 180 / Math.PI; }
    return { f: stops[0].slice(0, 9), f2: stops.at(-1).slice(0, 9), fa: dzR((Math.round(fa * 100) / 100 + 360) % 360) };
  };
  const look = (el, cs, m, k) => { // what it looks like
    const s = {}, f = paint(cs, 'fill', m), l = paint(cs, 'stroke', m), w = parseFloat(cs.strokeWidth) * k; if (f) Object.assign(s, f);
    if (l && w > 0) { s.s = l.f || '#1e1e1e'; s.sw = dzR(w); if (l.f2) plain++; if (cs.strokeDasharray !== 'none') s.sd = true; if (cs.strokeLinecap === 'round' || cs.strokeLinejoin === 'round') s.rc = true; }
    return s;
  };
  const shade = el => { const f = ref(getComputedStyle(el).filter) || ref(el.getAttribute('filter')); if (!f) return 0; const b = Math.max(0, ...[...f.querySelectorAll('feGaussianBlur, feDropShadow')].map(x => x.stdDeviationX.baseVal)); if (f.querySelector('feOffset, feDropShadow')) { return dzNearShadow(b * 2); } plain++; return 0; };
  const put = (s, p, alpha, sh) => { if (!s) return null; const n = { id: id(), ...s, ...(p ? { p } : {}) }; if (alpha < 1) n.o = Math.round((n.o ?? 1) * alpha * 1000) / 1000; if (sh) n.sh = sh; if (n.pic) { pics.push(n); } nodes.push(n); return n; };
  const walk = (el, p, off, alpha, sh) => { // off: where the frame p begins
    const tag = el.localName; if (['defs', 'clipPath', 'mask', 'pattern', 'symbol', 'marker', 'title', 'desc', 'metadata', 'style', 'linearGradient', 'radialGradient', 'filter'].includes(tag) || !el.getCTM) return;
    const cs = getComputedStyle(el); if (cs.display === 'none') return; const hid = cs.visibility === 'hidden' && el.getAttribute('visibility') === 'hidden'; if (hid) return;
    const own = parseFloat(cs.opacity), a = alpha * (isNaN(own) ? 1 : own), shd = shade(el) || sh; if (a <= 0) return; if (cs.mixBlendMode !== 'normal' && cs.mixBlendMode) plain++; if (ref(cs.mask) || ref(el.getAttribute('mask'))) plain++;
    const m = mat(el); m[4] -= off.x; m[5] -= off.y; const { sx, sy, r, straight } = split(m), label = el.id && !/^(clip|filter|paint|pj)\d*_|^pj\d+$/.test(el.id) ? el.id.slice(0, 80) : '';
    if (['g', 'svg', 'a', 'switch', 'use'].includes(tag)) {
      let at = p, to = off, kids = [...el.children]; if (tag === 'use') { kids = []; const t = svg.querySelector('#' + CSS.escape(link(el).slice(1) || '-')); if (t && !t.contains(el)) { const g = document.createElementNS(DZ_SVG, 'g'); g.setAttribute('transform', `translate(${num(el, 'x')} ${num(el, 'y')})`); for (const x of t.localName === 'symbol' ? t.children : [t]) { const c = x.cloneNode(true); c.removeAttribute('id'); g.append(c); } el.after(g); g.setAttribute('transform', (el.getAttribute('transform') || '') + ' ' + g.getAttribute('transform')); g.setAttribute('style', el.getAttribute('style') || ''); for (const k of ['fill', 'stroke', 'stroke-width', 'opacity']) if (el.hasAttribute(k)) g.setAttribute(k, el.getAttribute(k)); if (nest < 8 && ++uses < 3000) { nest++; walk(g, p, off, alpha, sh); nest--; } g.remove(); } return; } // one that shows itself comes to an end
      const clip = ref(cs.clipPath) || ref(el.getAttribute('clip-path'));
      if (clip) { // cut to an upright box: that is a frame
        const c = clip.children.length === 1 && clip.children[0], inner = c && c.localName === 'rect' && clip.getAttribute('clipPathUnits') !== 'objectBoundingBox', t = inner && c.transform.baseVal.consolidate()?.matrix;
        const k = t ? [m[0] * t.a + m[2] * t.b, m[1] * t.a + m[3] * t.b, m[0] * t.c + m[2] * t.d, m[1] * t.c + m[3] * t.d, m[0] * t.e + m[2] * t.f + m[4], m[1] * t.e + m[3] * t.f + m[5]] : m, q = split(k);
        if (inner && q.straight && Math.abs(q.r) < .01) { const x = k[0] * num(c, 'x') + k[2] * num(c, 'y') + k[4], y = k[1] * num(c, 'x') + k[3] * num(c, 'y') + k[5], f = put({ t: 'frame', x: dzR(x), y: dzR(y), w: dzR(num(c, 'width') * q.sx), h: dzR(num(c, 'height') * q.sy), rad: dzR(num(c, 'rx') * q.sx) || undefined, n: label || undefined }, p, 1, 0); at = f.id; to = { x: off.x + x, y: off.y + y }; } else plain++;
      }
      const mark = nodes.length; if (at === p && tag === 'g' && (label || el.children.length > 1)) { const g = put({ t: 'group', x: 0, y: 0, w: 0, h: 0, n: label || undefined }, p, 1, 0); at = g.id; }
      for (const c of kids) walk(c, at, to, a, shd);
      const mine = nodes[mark]; if (mine && mine.id === at && mine.t === 'group') { const n = nodes.filter(x => x.p === at); if (!n.length) nodes.splice(nodes.indexOf(mine), 1); else if (n.length === 1) { n[0].n ||= mine.n; if (mine.p) n[0].p = mine.p; else delete n[0].p; nodes.splice(nodes.indexOf(mine), 1); } }
      return;
    }
    const k = Math.sqrt(sx * sy), box = (x, y, w, h) => { const c = [m[0] * (x + w / 2) + m[2] * (y + h / 2) + m[4], m[1] * (x + w / 2) + m[3] * (y + h / 2) + m[5]], bw = w * sx, bh = h * sy; return { x: dzR(c[0] - bw / 2), y: dzR(c[1] - bh / 2), w: dzR(bw), h: dzR(bh), r: dzTurn(dzR(r)) || undefined }; };
    const face = r => { const s = look(el, cs, m, k); if (s.f2 && r) s.fa = dzR((s.fa - r + 720) % 360); return s; }, named = label ? { n: label } : {};
    if (tag === 'rect' && straight) {
      let w = num(el, 'width'), h = num(el, 'height'), x = num(el, 'x'), y = num(el, 'y'); if (!w || !h) return; const s = face(r); if (!s.f && !s.s && !s.pic) return;
      const rx = el.rx.baseVal.value || el.ry.baseVal.value; if (s.s) { const g = s.sw / k; x -= g / 2; y -= g / 2; w += g; h += g; } // here the line lies inside the box
      put({ t: 'rect', ...box(x, y, w, h), rad: rx ? dzR(rx * sx + (s.s ? s.sw / 2 : 0)) : undefined, ...s, rc: undefined, ...named }, p, a, shd); return;
    }
    if ((tag === 'circle' || tag === 'ellipse') && straight) {
      let rx = num(el, tag === 'circle' ? 'r' : 'rx'), ry = num(el, tag === 'circle' ? 'r' : 'ry'); if (!rx || !ry) return; const s = face(r); if (!s.f && !s.s && !s.pic) return; if (s.s) { rx += s.sw / k / 2; ry += s.sw / k / 2; }
      put({ t: 'ellipse', ...box(num(el, 'cx') - rx, num(el, 'cy') - ry, rx * 2, ry * 2), ...s, rc: undefined, ...named }, p, a, shd); return;
    }
    if (tag === 'image') { const href = link(el); if (!href.startsWith('data:') || !num(el, 'width')) { plain++; return; } put({ t: 'image', ...box(num(el, 'x'), num(el, 'y'), num(el, 'width'), num(el, 'height')), pic: href, fit: /slice|none/.test(el.getAttribute('preserveAspectRatio') || '') ? undefined : 'contain', ...named }, p, a, shd); return; }
    if (tag === 'text') { dzSvgText(el, m, { sx, sy, r, k }, paint).forEach(s => put({ ...s, ...(s.n ? {} : named) }, p, a, shd)); return; }
    const pts = () => [...el.points].map(q => q.x + ' ' + q.y).join(' '), d = tag === 'path' ? el.getAttribute('d') : tag === 'line' ? `M${num(el, 'x1')} ${num(el, 'y1')}L${num(el, 'x2')} ${num(el, 'y2')}` : tag === 'polyline' ? 'M' + pts() : tag === 'polygon' ? 'M' + pts() + 'Z'
      : tag === 'rect' ? `M${num(el, 'x')} ${num(el, 'y')}h${num(el, 'width')}v${num(el, 'height')}h${-num(el, 'width')}z` : tag === 'circle' || tag === 'ellipse' ? (rx => ry => `M${num(el, 'cx') - rx} ${num(el, 'cy')}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`)(num(el, tag === 'circle' ? 'r' : 'rx'))(num(el, tag === 'circle' ? 'r' : 'ry')) : '';
    if (!d) return; const s = look(el, cs, m, k); if (s.pic) { const b = dzPathBox(dzPathMove(dzPathRead(d), m)); if (b) put({ t: 'image', x: dzR(b.x), y: dzR(b.y), w: dzR(b.w), h: dzR(b.h), pic: s.pic, ...named }, p, a, shd); return; } if (tag === 'line') { delete s.f; delete s.f2; } if (!s.f && !s.s) return;
    const n = dzPathNode(dzPathMove(dzPathRead(d), m), { ...s, eo: cs.fillRule === 'evenodd' || undefined, ...named }); n ? put(n, p, a, shd) : plain++;
  };
  const top = put({ t: 'frame', x: 0, y: 0, w: dzR(W), h: dzR(H), n: (name || 'SVG').slice(0, 80) }); for (const c of [...svg.children]) walk(c, top.id, { x: 0, y: 0 }, 1, 0);
  dzTidy(nodes);
  for (const n of pics) { // the pictures go up like any other
    const url = n.pic; delete n.pic; let to = ''; try { const b = await (await fetch(url)).blob(); to = await dzSendPic(new File([b], 'svg.' + b.type.split('/')[1], { type: b.type })); } catch { }
    if (to) { n.src = to; if (n.t !== 'image') { if (n.t === 'ellipse') plain++; n.t = 'image'; } } else plain++;
  }
  const at = new Map(); for (const n of nodes) { const z = (at.get(n.p) || 0) + 1; at.set(n.p, z); n.z = z; for (const k in n) if (n[k] === undefined) delete n[k]; }
  return nodes.length > 1 ? { nodes, w: W, h: H, plain } : null;
}
// Lines written one by one are one text again; every line keeps its place.
function dzSvgText(el, m, { r, k }, paint) {
  const runs = []; const go = (t, st) => { for (const c of t.childNodes) { if (c.nodeType === 3 && c.data.trim()) runs.push({ el: t, data: c.data }); else if (c.nodeType === 1 && c.localName !== 'title') go(c); } }; go(el);
  let at = 0; const all = el.textContent, lines = [];
  for (const q of runs) {
    const i = all.indexOf(q.data, at); at = i + q.data.length; const cs = getComputedStyle(q.el), keep = /pre/.test(cs.whiteSpace) || el.getAttribute('xml:space') === 'preserve', tx = keep ? q.data.replace(/\n/g, ' ') : q.data.replace(/\s+/g, ' ').trim(); if (!tx) continue;
    let p, w; try { const n = el.getNumberOfChars(); let from = Math.min(Math.max(0, n - 1), i); p = el.getStartPositionOfChar(keep ? from : Math.min(n - 1, from + (q.data.length - q.data.trimStart().length))); w = q.el === el ? el.getComputedTextLength() : q.el.getComputedTextLength(); } catch { continue; }
    const fs = parseFloat(cs.fontSize) * k, anchor = cs.textAnchor, f = paint(cs, 'fill', m), fam = cs.fontFamily.toLowerCase();
    lines.push({ tx, x: p.x, y: p.y, w, fs: dzR(fs), fw: Math.min(900, Math.max(100, Math.round((parseInt(cs.fontWeight) || 400) / 100) * 100)), it: cs.fontStyle !== 'normal' || undefined, ul: /underline/.test(cs.textDecorationLine || cs.textDecoration) || undefined, ls: dzR((parseFloat(cs.letterSpacing) || 0) * k) || undefined, al: { middle: 'center', end: 'right' }[anchor], f: f?.f || '#1e1e1e', ff: /mono|courier|menlo|consol/.test(fam) ? 'mono' : /rounded|nunito/.test(fam) ? 'round' : /georgia|times|(^|[^-])serif|playfair|garamond/.test(fam.replace(/sans-serif/g, '')) ? 'serif' : undefined });
  }
  const same = (a, b) => ['fs', 'fw', 'it', 'ul', 'ls', 'al', 'f', 'ff'].every(q => a[q] === b[q]), edge = l => l.x + (l.al === 'center' ? l.w / 2 : l.al === 'right' ? l.w : 0), blocks = [];
  for (const l of lines) { const b = blocks.at(-1), a = b?.at(-1), step = a && (l.y - a.y) * k, first = b && b.length > 1 ? (b[1].y - b[0].y) * k : step; if (a && same(a, l) && step > l.fs * .8 && Math.abs(edge(l) - edge(a)) < 1.5 && Math.abs(step - first) < .6) b.push(l); else blocks.push([l]); }
  return blocks.map(b => {
    const l = b[0], lh = b.length > 1 ? dzR((b[1].y - b[0].y) * k / l.fs) : 1.3, n = { t: 'text', tx: b.map(q => q.tx).join('\n'), fs: l.fs, fw: l.fw, it: l.it, ul: l.ul, ls: l.ls, al: l.al, f: l.f, ff: l.ff, lh: lh === 1.3 ? undefined : lh, aw: true, x: 0, y: 0, w: 0, h: 0 }, fit = dzTextFit({ ...n, al: '' }); n.w = fit.w; n.h = fit.h;
    // where its corner has to be for the first line to sit on its place, turned or not
    const base = dzLH(n) / 2 + l.fs * .35, ex = edge(l), px = m[0] * ex + m[2] * l.y + m[4], py = m[1] * ex + m[3] * l.y + m[5], ax = l.al === 'center' ? n.w / 2 : l.al === 'right' ? n.w : 0, v = dzRot(ax - n.w / 2, base - n.h / 2, r);
    n.x = dzR(px - v.x - n.w / 2); n.y = dzR(py - v.y - n.h / 2); if (Math.abs(r) > .01) n.r = dzTurn(dzR(r)); return n;
  });
}
// A box drawn right behind a frame of the same size, or first in it, is that frame's own ground.
function dzTidy(nodes) {
  const same = (a, b, x = b.x, y = b.y) => Math.abs(a.x - x) < .02 && Math.abs(a.y - y) < .02 && Math.abs(a.w - b.w) < .02 && Math.abs(a.h - b.h) < .02, bare = f => !f.f && !f.s;
  const take = (f, r) => { for (const k of ['f', 'f2', 'fa', 's', 'sw', 'sd', 'rad', 'sh', 'o']) if (r[k] !== undefined) f[k] = r[k]; if (r.n && !f.n) f.n = r.n; nodes.splice(nodes.indexOf(r), 1); };
  const plainRect = r => r && r.t === 'rect' && !r.r && !r.pic;
  for (const f of nodes.filter(n => n.t === 'frame')) {
    let kin = nodes.filter(n => n.p === f.id); if (bare(f) && plainRect(kin[0]) && same(kin[0], f, 0, 0) && (kin[0].o ?? 1) === 1) take(f, kin[0]);
    const sibs = nodes.filter(n => n.p === f.p), i = sibs.indexOf(f), r = sibs[i - 1]; if (bare(f) && plainRect(r) && same(r, f) && (r.o ?? 1) === 1) take(f, r);
  }
  for (let i = 1; i < nodes.length; i++) { // a filling and then its line, as dzSvg writes them, are one thing
    const a = nodes[i - 1], b = nodes[i]; if (a.t === b.t && ['rect', 'ellipse'].includes(a.t) && a.p === b.p && a.f && !a.s && b.s && !b.f && !b.pic && same(a, b) && (a.r || 0) === (b.r || 0) && Math.abs((a.rad || 0) - (b.rad || 0)) < .1 && (a.o ?? 1) === (b.o ?? 1)) { a.s = b.s; a.sw = b.sw; if (b.sd) a.sd = true; if (b.sh && !a.sh) a.sh = b.sh; nodes.splice(i--, 1); }
  }
  for (let again = true; again;) { // a frame or group around one frame of its own size says nothing
    again = false;
    for (const f of nodes) { if (f.t !== 'frame' && f.t !== 'group') continue; const kin = nodes.filter(n => n.p === f.id); if (kin.length !== 1 || kin[0].t !== 'frame') continue; const k = kin[0]; if (f.t === 'frame' && !(bare(f) && Math.abs(k.w - f.w) < .02 && Math.abs(k.h - f.h) < .02 && Math.abs(k.x) < .02 && Math.abs(k.y) < .02)) continue; if (f.t === 'frame') { k.x = f.x; k.y = f.y; } k.n ||= f.n; if (f.p) k.p = f.p; else delete k.p; nodes.splice(nodes.indexOf(f), 1); again = true; break; }
  }
}

/* ---------- opening ---------- */

async function dzOpenSvg(text, name, at) {
  const page = DZ.page; let got = null; try { got = await dzSvgRead(text, name); } catch (e) { console.warn('svg', e); }
  if (DZ.page !== page || !dzCan()) return false; if (!got) { toast('Bu SVG açılamadı'); return false; }
  dzPlace(got.nodes, got.w, got.h, at); if (got.plain) toast('Açıldı. Bazı efektler sadeleşti.'); return true;
}
function dzPlace(nodes, w, h, at) { // into the frame there if it fits, otherwise on the page beside the rest
  if (DZ.nodes.size + nodes.length > 8000) { toast('Bu tasarım çok büyük'); return; }
  const m = at || dzMiddle(), f = dzFrameAt(m), into = f && w <= dzNode(f).w && h <= dzNode(f).h ? f : '', all = !into && !at && dzBounds(dzKids(''));
  const to = all ? { x: Math.round(all.x + all.w + 80), y: Math.round(all.y) } : { x: Math.round(m.x - w / 2), y: Math.round(m.y - h / 2) };
  dzBegin(); const got = dzAdd(nodes, to, into); dzEnd(); dzSelect(got); if (all) dzFit(true, got);
}

/* ---------- .fig files ---------- */

const dzLibs = {}; // fetched the first time they are needed
const dzLib = f => dzLibs[f] ||= new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/static/' + f; s.onload = ok; s.onerror = () => { s.remove(); delete dzLibs[f]; no(Error('net')); }; document.head.append(s); });
const dzFigLoad = () => dzLib('figread.js').then(() => dzLib('designfig.js'));

async function dzOpenFig(file) {
  if (!dzCan()) return; if (file.size > 150 << 20) { toast('Bu dosya çok büyük'); return; } const canvas = S.canvas; toast('Dosya okunuyor…');
  let fig; try { await dzFigLoad(); fig = fgDesign(await fgFile(await file.arrayBuffer())); } catch (e) { console.warn('fig', e); toast(e.message === 'net' ? 'İnternet gerekiyor' : e.message === 'big' ? 'Bu dosya çok büyük' : 'Bu .fig dosyası açılamadı'); return; }
  if (!DZ.on || S.canvas !== canvas) return; if (!fig.pages.length) { toast('Bu dosyada çizim yok'); return; } const name = fig.name || file.name.replace(/\.fig$/i, '');
  if (fig.pages.length === 1) { dzFigPut(fig, fig.pages, name); return; }
  modal(`<h2 class="dzFigName">${esc(name)}</h2><p>Hangi sayfalar açılsın? Her biri yeni bir tasarım sayfası olur.</p><div class="dzFigs">${fig.pages.map((p, i) => `<label><input type="checkbox" value="${i}" checked><b>${esc(p.name)}</b><small>${esc(tr(`${p.count} parça`))}</small></label>`).join('')}</div><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok">Aç</button></div>`,
    () => { const got = $$('.dzFigs input:checked').map(x => fig.pages[+x.value]); if (got.length) dzFigPut(fig, got, name); });
}
const dzUntil = async (ok, most) => { for (const t = performance.now(); performance.now() - t < most;) { if (ok()) return true; await new Promise(r => setTimeout(r, 60)); } return false; };
// Every page of the file on a design page of its own; an empty one that is open takes the first.
async function dzFigPut(fig, pages, name) {
  const canvas = S.canvas, here = () => DZ.on && S.canvas === canvas; let plain = 0, done = 0, first = '';
  for (const p of pages) {
    let made, big = false; try { made = fig.make(p.id); } catch (e) { console.warn('fig', e); big = e.message === 'many'; } if (!made || made.nodes.length > 7900) { toast(`${p.name}: ${made || big ? 'bu sayfa çok büyük' : 'bu sayfa açılamadı'}`); continue; }
    if (!here()) return; const label = (fig.pages.length > 1 || !name ? p.name : name) || 'Figma';
    if (DZ.ready && !DZ.nodes.size && !done) { if (can('pages') && /^(Tasarım|Design)( \d+)?$/.test(pagesOf().find(x => x.id === DZ.page)?.name || '')) send({ type: 'pageRename', id: DZ.page, name: label }); }
    else if (!can('pages')) { toast('Bunun için iznin yok'); break; }
    else { const was = DZ.page; S.wantNewPage = true; send({ type: 'pageAdd', name: label, item: 'design' }); if (!await dzUntil(() => here() && DZ.page !== was && DZ.ready, 12000)) { S.wantNewPage = false; toast('Yeni sayfa açılamadı'); return; } }
    first ||= DZ.page; const page = DZ.page, lost = made.want.length ? await fgPictures(fig, made, (n, all) => toast(`Görseller yükleniyor: ${n} / ${all}`)) : 0; if (DZ.page !== page) return; plain += made.plain + lost;
    dzBegin(); DZ.tx.still = true; dzAdd(made.nodes, { x: 0, y: 0 }, ''); dzEnd(); dzSelect([]); dzFit(false); dzFlush(); done++; // it stands exactly as it did there
    await dzUntil(() => !here() || DZ.page !== page || (!DZ.out.length && !DZ.wait.length), 60000);
  }
  if (!done || !here()) return; if (done > 1) setPage(first); toast(plain ? 'Açıldı. Bazı efektler sadeleşti.' : 'Açıldı');
}
