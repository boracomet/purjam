// Saving a design as a file, all of it made here in the browser: PNG, JPG, WebP and AVIF from the
// drawing, SVG as real shapes. AVIF is one AV1 picture from the browser's own encoder in a small
// box of its own, so no library has to be loaded for it.
const DZ_SAVE = { png: ['PNG', 'image/png'], jpg: ['JPG', 'image/jpeg'], pdf: ['PDF', 'application/pdf'], webp: ['WebP', 'image/webp'], avif: ['AVIF', 'image/avif'], svg: ['SVG', 'image/svg+xml'], html: ['HTML', 'text/html'], fig: ['Figma (.fig)', 'application/octet-stream'] };
const dzSaves = { png: true, jpg: true, pdf: true, svg: true, html: true, fig: 'CompressionStream' in window && !!window.crypto?.subtle, webp: document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'), avif: false }; // what this browser can write
const dzAv1 = (w, h) => ({ codec: `av01.1.${w * h > 8912896 ? 16 : 13}M.08`, width: w, height: h, bitrateMode: 'quantizer', latencyMode: 'quality', framerate: 1 }); // profile 1: every pixel keeps its own colour
const dzCanAvif = (w, h) => 'VideoEncoder' in window ? VideoEncoder.isConfigSupported(dzAv1(w, h)).then(r => !!r.supported, () => false) : Promise.resolve(false);
dzCanAvif(1080, 1080).then(ok => { dzSaves.avif = ok; if (ok && typeof dzPanels === 'function') dzPanels(true); });

// A canvas as a file. small: a lighter one, otherwise as good as the kind can be.
async function dzEncode(cv, kind, small) {
  if (kind === 'avif') return dzAvif(cv, small ? 30 : 10);
  const q = { jpg: small ? .8 : .95, webp: small ? .82 : 1 }[kind]; // WebP at 1 loses nothing
  const blob = await new Promise(ok => cv.toBlob(ok, DZ_SAVE[kind][1], q));
  return blob && blob.type === DZ_SAVE[kind][1] ? blob : null;
}

/* ---------- AVIF ---------- */

async function dzAvif(cv, q) {
  const w = cv.width, h = cv.height, n = w * h, px = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const yuv = new Uint8Array(n * 3), al = new Uint8Array(n * 3).fill(128, n); let clear = false;
  for (let i = 0, p = 0; i < n; i++, p += 4) { // BT.601 over the full range, the same as JPG
    const r = px[p], g = px[p + 1], b = px[p + 2];
    yuv[i] = .299 * r + .587 * g + .114 * b + .5; yuv[n + i] = Math.min(255, 128.5 - .168736 * r - .331264 * g + .5 * b); yuv[2 * n + i] = Math.min(255, 128.5 + .5 * r - .418688 * g - .081312 * b);
    if ((al[i] = px[p + 3]) < 255) clear = true;
  }
  const pic = await dzAv1One(yuv, w, h, q), mask = clear ? await dzAv1One(al, w, h, Math.min(q, 12)) : null;
  return pic && (!clear || mask) ? new Blob([dzAvifBox(w, h, pic, mask)], { type: 'image/avif' }) : null;
}
async function dzAv1One(data, w, h, q) {
  const out = []; let bad = null;
  const enc = new VideoEncoder({ output: c => { const b = new Uint8Array(c.byteLength); c.copyTo(b); out.push(b); }, error: e => { bad = e; } });
  const colorSpace = { primaries: 'bt709', transfer: 'iec61966-2-1', matrix: 'smpte170m', fullRange: true };
  try {
    enc.configure(dzAv1(w, h));
    const f = new VideoFrame(data, { format: 'I444', codedWidth: w, codedHeight: h, timestamp: 0, colorSpace });
    enc.encode(f, { keyFrame: true, av1: { quantizer: q } }); f.close(); await enc.flush();
  } catch (e) { bad = e; }
  if (enc.state !== 'closed') enc.close();
  return bad || !out.length ? null : dzObus(out[0]);
}
// The parts of an AV1 frame: without the time mark, which a still picture has no use for, and what its header says of it.
function dzObus(b) {
  const keep = []; let head = null;
  for (let i = 0; i < b.length;) {
    const type = b[i] >> 3 & 15, ext = b[i] >> 2 & 1, sized = b[i] >> 1 & 1; let p = i + 1 + ext, len = 0;
    if (sized) { let s = 0, c; do { c = b[p++]; len += (c & 127) * 2 ** s; s += 7; } while (c & 128); } else len = b.length - p;
    if (type === 1) head = b.subarray(p, p + len);
    if (type !== 2) keep.push(b.subarray(i, p + len));
    i = p + len;
  }
  if (!head) return null;
  let at = 0; const bits = k => { let v = 0; while (k--) { v = v * 2 + (head[at >> 3] >> (7 - (at & 7)) & 1); at++; } return v; };
  const profile = bits(3); bits(1); let level = 0, tier = 0;
  if (bits(1)) level = bits(5); else if (!bits(1)) { bits(1); bits(5); bits(12); level = bits(5); if (level > 7) tier = bits(1); } else level = 16;
  return { data: dzJoin(keep), av1C: [0x81, profile << 5 | level, tier << 7 | (profile === 1 ? 0 : 0x0c), 0] };
}
const dzJoin = list => { const out = new Uint8Array(list.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of list) { out.set(x, i); i += x.length; } return out; };
function dzAvifBox(w, h, pic, mask) {
  const u16 = v => [v >> 8 & 255, v & 255], u32 = v => [...u16(v >>> 16), ...u16(v & 65535)], str = s => [...s].map(c => c.charCodeAt(0));
  const box = (t, ...parts) => { const b = parts.flat(); return [...u32(b.length + 8), ...str(t), ...b]; }, full = (t, v, f, ...parts) => box(t, [v, 0, 0, f], ...parts);
  const items = mask ? [pic, mask] : [pic];
  const meta = at => full('meta', 0, 0,
    full('hdlr', 0, 0, u32(0), str('pict'), u32(0), u32(0), u32(0), [0]),
    full('pitm', 0, 0, u16(1)),
    full('iloc', 0, 0, [0x44, 0], u16(items.length), ...items.map((it, i) => [...u16(i + 1), ...u16(0), ...u16(1), ...u32(at + (i ? pic.data.length : 0)), ...u32(it.data.length)])),
    full('iinf', 0, 0, u16(items.length), ...items.map((_, i) => full('infe', 2, i, u16(i + 1), u16(0), str('av01'), str(i ? 'Alpha' : 'Color'), [0]))),
    mask ? full('iref', 0, 0, box('auxl', u16(2), u16(1), u16(1))) : [],
    box('iprp', box('ipco',
      full('ispe', 0, 0, u32(w), u32(h)), full('pixi', 0, 0, [3, 8, 8, 8]), box('av1C', pic.av1C), box('colr', str('nclx'), u16(1), u16(13), u16(6), [0x80]),
      ...(mask ? [box('av1C', mask.av1C), full('auxC', 0, 0, str('urn:mpeg:mpegB:cicp:systems:auxiliary:alpha'), [0])] : [])),
    full('ipma', 0, 0, u32(items.length), u16(1), [4, 1, 2, 0x83, 4], mask ? [...u16(2), 4, 1, 2, 0x85, 6] : [])));
  const ftyp = box('ftyp', str('avif'), u32(0), str('avifmif1miafMA1A')), size = ftyp.length + meta(0).length + 8, all = items.reduce((s, x) => s + x.data.length, 0);
  return dzJoin([new Uint8Array([...ftyp, ...meta(size), ...u32(all + 8), ...str('mdat')]), ...items.map(x => x.data)]);
}

// What a file of these shows: a frame just itself, other things with their lines and shadows.
function dzSaveBox(ids) {
  if (ids.length === 1 && dzNode(ids[0]).t === 'frame') return dzRect(ids[0]);
  return dzUnion(dzMovers(ids).filter(id => !dzNode(id).hid).map(id => {
    const n = dzNode(id), b = dzAround(dzRect(id)), sw = n.t === 'line' ? n.sw || 2 : n.t === 'path' && n.s ? n.sw || 0 : 0, l = n.t === 'line' && n.a ? Math.max(8, sw * 3.5) * .55 : sw / 2, sh = DZ_SHADOWS[n.sh || 0], p = sh ? sh[2] + 2 : 0, e = Math.max(l, p);
    return { x: Math.floor(b.x - e), y: Math.floor(b.y - Math.max(l, p - (sh?.[1] || 0))), w: Math.ceil(b.w + e * 2), h: Math.ceil(b.h + Math.max(l, p - (sh?.[1] || 0)) + Math.max(l, p + (sh?.[1] || 0))) };
  }));
}

/* ---------- SVG ---------- */

// The same drawing as dzDrawNode, in shapes: texts stay texts, pictures go along inside the file.
async function dzSvg(ids, inPage) { // inPage: a piece of a web page, marks its parts with this
  const b = inPage ? dzBounds(ids) : dzSaveBox(ids); if (!b) return null; if (inPage) { b.w = Math.max(b.w, 1); b.h = Math.max(b.h, 1); }
  const pics = new Map();
  for (const src of new Set(dzAll(ids).map(dzNode).filter(n => n.t === 'image' && n.src).map(n => n.src))) {
    const im = dzImg(src); try { await im.decode(); const file = await (await fetch(src)).blob(); pics.set(src, { w: im.naturalWidth, h: im.naturalHeight, url: await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); }) }); } catch { }
  }
  const defs = [], R = v => +v.toFixed(3), at = o => Object.entries(o).map(([k, v]) => v == null || v === '' ? '' : ` ${k}="${esc(String(typeof v === 'number' ? R(v) : v).replace(/[\x00-\x1f]/g, ' '))}"`).join('');
  const el = (t, o, inner) => `<${t}${at(o)}${inner == null ? '/>' : `>${inner}</${t}>`}`, def = (t, o, inner) => { const id = (inPage || '') + 'pj' + (defs.length + 1); defs.push(el(t, { id, ...o }, inner)); return `url(#${id})`; };
  const ink = (k, v, alpha) => { const a = (v.length === 9 ? parseInt(v.slice(7), 16) / 255 : 1) * alpha; return { [k]: v.slice(0, 7), [k + '-opacity']: a < 1 ? a : null }; }; // other programs do not read #rrggbbaa
  const shape = (n, o, inset = 0) => {
    const w = Math.max(0, n.w - inset * 2), h = Math.max(0, n.h - inset * 2);
    if (n.t === 'ellipse') return el('ellipse', { cx: n.w / 2, cy: n.h / 2, rx: w / 2, ry: h / 2, ...o });
    return el('rect', { x: inset || null, y: inset || null, width: w, height: h, rx: n.rad ? Math.max(0, Math.min(n.rad - inset, w / 2, h / 2)) || null : null, ...o });
  };
  const fill = (n, alpha) => {
    if (!n.f2) return ink('fill', n.f, alpha);
    const a = (n.fa ?? 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), l = (Math.abs(n.w * dx) + Math.abs(n.h * dy)) / 2;
    return { fill: def('linearGradient', { gradientUnits: 'userSpaceOnUse', x1: n.w / 2 - dx * l, y1: n.h / 2 - dy * l, x2: n.w / 2 + dx * l, y2: n.h / 2 + dy * l }, el('stop', { offset: 0, ...ink('stop-color', n.f || '#ffffff00', 1) }).replace('stop-color-opacity', 'stop-opacity') + el('stop', { offset: 1, ...ink('stop-color', n.f2, 1) }).replace('stop-color-opacity', 'stop-opacity')), 'fill-opacity': alpha < 1 ? alpha : null };
  };
  const shade = (n, inner) => {
    const s = DZ_SHADOWS[n.sh || 0]; if (!s || !inner) return inner; const pad = s[2] * 2 + s[1] + 4;
    return el('g', { filter: def('filter', { x: -pad, y: -pad, width: n.w + pad * 2, height: n.h + pad * 2, filterUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' },
      el('feGaussianBlur', { in: 'SourceAlpha', stdDeviation: s[2] / 2 }) + el('feOffset', { dx: s[0], dy: s[1] }) + el('feColorMatrix', { values: `0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 ${s[3]} 0` }) + el('feMerge', {}, '<feMergeNode/><feMergeNode in="SourceGraphic"/>')) }, inner);
  };
  const body = (n, alpha) => {
    if (n.t === 'text' && n.d) { const [kx, ky] = dzPathK(n); return el('path', { d: kx === 1 && ky === 1 ? n.d : dzPathTo(n.d, [kx, 0, 0, ky, 0, 0]), 'aria-label': n.tx, ...ink('fill', n.f || '#1e1e1e', alpha) }); }
    if (n.t === 'text') {
      const { lines } = dzLines(n), fs = n.fs || 16, lh = dzLH(n), top = n.va === 'bottom' ? n.h - lines.length * lh : n.va === 'middle' ? (n.h - lines.length * lh) / 2 : 0;
      const x = n.al === 'center' ? n.w / 2 : n.al === 'right' ? n.w : 0, y = i => top + i * lh + lh / 2 + fs * .35, col = ink('fill', n.f || '#1e1e1e', alpha); dzSetFont(dzMeasure, n);
      const wide = l => dzMeasure.measureText(l).width, under = n.ul ? lines.map((l, i) => { const w = wide(l); return l && el('rect', { x: x - (n.al === 'center' ? w / 2 : n.al === 'right' ? w : 0), y: y(i) + fs * .12, width: w, height: Math.max(1, fs * .06), ...col }); }).join('') : '';
      // the width is written down too: with another font on another computer the lines still end where they should
      return el('text', { 'font-family': dzFamily(n), 'font-size': fs, 'font-weight': n.fw || 400, 'font-style': n.it ? 'italic' : null, 'letter-spacing': n.ls || null, 'text-anchor': { center: 'middle', right: 'end' }[n.al], 'xml:space': 'preserve', ...col },
        lines.map((l, i) => l && el('tspan', { x, y: y(i), textLength: l.trim().length > 1 && !n.ls ? wide(l) : null, lengthAdjust: l.trim().length > 1 && !n.ls ? 'spacingAndGlyphs' : null }, esc(l.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')))).join('')) + under;
    }
    if (n.t === 'line') {
      const sw = n.sw || 2, c = n.s || '#1e1e1e', head = n.a ? Math.max(8, sw * 3.5) : 0, y = n.h / 2, tip = (x, d) => el('path', { d: `M${R(x)} ${R(y)}L${R(x - d * head)} ${R(y - head * .55)}V${R(y + head * .55)}Z`, ...ink('fill', c, alpha) });
      return el('path', { d: `M${R(n.a === 2 ? head * .7 : 0)} ${R(y)}H${R(n.w - head * .7)}`, fill: 'none', ...ink('stroke', c, alpha), 'stroke-width': sw, 'stroke-linecap': n.sd ? null : 'round', 'stroke-dasharray': n.sd ? `${R(sw * 3)} ${R(sw * 2)}` : null }) + (n.a ? tip(n.w, 1) : '') + (n.a === 2 ? tip(0, -1) : '');
    }
    if (n.t === 'icon') {
      const p = DZ_ICONS[n.ic], k = Math.min(n.w, n.h) / 24; if (!p) return '';
      return el('path', { transform: `translate(${R((n.w - 24 * k) / 2)} ${R((n.h - 24 * k) / 2)}) scale(${+k.toFixed(5)})`, d: p, fill: 'none', ...ink('stroke', n.s || '#1e1e1e', alpha), 'stroke-width': n.sw || 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
    }
    if (n.t === 'path') {
      const [kx, ky] = dzPathK(n), d = kx === 1 && ky === 1 ? n.d : dzPathTo(n.d, [kx, 0, 0, ky, 0, 0]);
      return el('path', { d, ...(n.f || n.f2 ? fill(n, alpha) : { fill: 'none' }), 'fill-rule': n.eo ? 'evenodd' : null, ...(n.s && n.sw ? { ...ink('stroke', n.s, alpha), 'stroke-width': n.sw, 'stroke-linecap': n.rc ? 'round' : null, 'stroke-linejoin': n.rc ? 'round' : null, 'stroke-dasharray': n.sd ? `${R(n.sw * 3)} ${R(n.sw * 2)}` : null } : {}) });
    }
    let h = '';
    if (n.t === 'image') {
      const im = pics.get(n.src); if (!im || n.f || n.sh) h += shape(n, ink('fill', n.f || '#e4e4e7', alpha));
      const cut = { 'clip-path': def('clipPath', {}, shape(n, {})) };
      if (im) { const k = (n.fit === 'contain' ? Math.min : Math.max)(n.w / im.w, n.h / im.h), w = im.w * k, ih = im.h * k; h += el('g', cut, el('image', { x: (n.w - w) / 2, y: (n.h - ih) / 2, width: w, height: ih, preserveAspectRatio: 'none', opacity: alpha < 1 ? alpha : null, href: im.url })); }
      else h += el('g', cut, el('path', { d: `M0 0L${R(n.w)} ${R(n.h)}M${R(n.w)} 0L0 ${R(n.h)}`, fill: 'none', ...ink('stroke', '#00000029', alpha), 'stroke-width': Math.max(1, Math.min(n.w, n.h) / 120) }));
    } else if (n.f || n.f2) h += shape(n, fill(n, alpha));
    if (n.s && n.sw) h += shape(n, { fill: 'none', ...ink('stroke', n.s, alpha), 'stroke-width': n.sw, 'stroke-linejoin': n.rad ? 'round' : null, 'stroke-dasharray': n.sd ? `${R(n.sw * 3)} ${R(n.sw * 2)}` : null }, Math.min(n.sw, n.w, n.h) / 2);
    return h;
  };
  const list = (kids, alpha, dx = 0, dy = 0) => kids.map(id => {
    const n = dzNode(id), a = alpha * (n.o ?? 1); if (n.hid) return '';
    if (n.t === 'group') return el('g', { id: n.n }, list(dzKids(id), a, dx, dy));
    const put = `translate(${R(n.x + dx)} ${R(n.y + dy)})` + (n.r ? ` rotate(${R(n.r)} ${R(n.w / 2)} ${R(n.h / 2)})` : '');
    if (n.t !== 'frame') return el('g', { transform: put }, shade(n, body(n, a)));
    const kin = dzKids(id), in_ = kin.length ? list(kin, a) : '';
    return el('g', { transform: put, id: n.n }, shade(n, body(n, a)) + (in_ && (n.nc ? in_ : el('g', { 'clip-path': def('clipPath', {}, shape(n, {})) }, in_))));
  }).join('\n');
  const inside = ids.map(id => { const o = dzOff(id); return list([id], 1, o.x - b.x, o.y - b.y); }).join('\n');
  if (inPage) return `<svg viewBox="0 0 ${R(b.w)} ${R(b.h)}" aria-hidden="true" CLASS>${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${inside}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${R(b.w)}" height="${R(b.h)}" viewBox="0 0 ${R(b.w)} ${R(b.h)}">${defs.length ? `<defs>${defs.join('')}</defs>` : ''}\n${inside}\n</svg>\n`;
}
