'use strict';
/* Design pages: what a .fig file holds (see figread.js) as frames, shapes, texts and pictures.
   Fetched only when someone opens one.

   Components are worked out into what they show. A text stays a text, and keeps the outlines of its
   letters as Figma drew them until someone changes it: so it looks the same without its font. */

const FG_BOXES = new Set(['FRAME', 'GROUP', 'SYMBOL', 'INSTANCE', 'SECTION', 'SLIDE', 'RESPONSIVE_SET', 'WEBPAGE']);
const FG_SKIP = new Set(['SLICE', 'VARIABLE', 'VARIABLE_SET', 'VARIABLE_OVERRIDE', 'KEYFRAME', 'KEYFRAME_TRACK', 'BRUSH', 'MODULE', 'SLIDE_GRID', 'SLIDE_ROW']);
const FG_STYLED = { styleIdForText: ['fontSize', 'fontName', 'lineHeight', 'letterSpacing', 'textCase', 'textDecoration'], styleIdForFill: ['fillPaints'], styleIdForStrokeFill: [['fillPaints', 'strokePaints']], styleIdForEffect: ['effects'] };
const FG_SIZES = ['strokeWeight', 'cornerRadius', 'rectangleTopLeftCornerRadius', 'rectangleTopRightCornerRadius', 'rectangleBottomLeftCornerRadius', 'rectangleBottomRightCornerRadius', 'borderTopWeight', 'borderRightWeight', 'borderBottomWeight', 'borderLeftWeight', 'stackSpacing', 'stackCounterSpacing', 'stackPadding', 'stackHorizontalPadding', 'stackVerticalPadding', 'stackPaddingRight', 'stackPaddingBottom', 'fontSize'];
const FG_WEIGHTS = [[/thin|hairline/, 100], [/extra ?light|ultra ?light/, 200], [/light/, 300], [/medium/, 500], [/semi ?bold|demi/, 600], [/extra ?bold|ultra ?bold/, 800], [/black|heavy/, 900], [/bold/, 700]];

// { name, pages: [{ id, name, count }], make(id) → { nodes, plain, pics, words } }
function fgDesign({ msg, pics, name }) {
  const key = g => g ? g.sessionID + ':' + g.localID : '', all = new Map(), kids = new Map(), byKey = new Map(), blobs = msg.blobs || [];
  for (const n of msg.nodeChanges || []) if (n.phase !== 'REMOVED') { all.set(key(n.guid), n); if (n.key) byKey.set(n.key, n); }
  for (const n of all.values()) if (n.parentIndex) { const p = key(n.parentIndex.guid); kids.has(p) ? kids.get(p).push(n) : kids.set(p, [n]); }
  for (const l of kids.values()) l.sort((a, b) => a.parentIndex.position < b.parentIndex.position ? -1 : a.parentIndex.position > b.parentIndex.position ? 1 : 0);
  const under = (id, depth = 0) => (kids.get(id) || []).reduce((s, n) => s + 1 + (depth < 60 ? under(key(n.guid), depth + 1) : 0), 0);
  const pages = [...all.values()].filter(n => n.type === 'CANVAS' && !n.internalOnly).sort((a, b) => a.parentIndex.position < b.parentIndex.position ? -1 : 1).map(n => ({ id: key(n.guid), name: n.name || '', count: under(key(n.guid)) })).filter(p => p.count);

  /* a drawing: its commands, from the space of the thing itself */
  const drawn = new Map();
  const path = i => {
    if (drawn.has(i)) return drawn.get(i); const b = blobs[i]?.bytes, out = []; drawn.set(i, out); if (!b) return out; const v = new DataView(b.buffer, b.byteOffset, b.byteLength); let x = 0, y = 0;
    for (let p = 0; p < b.length;) {
      const c = b[p++], n = [0, 2, 2, 4, 6][c]; if (n === undefined || p + n * 4 > b.length) break; const a = []; for (let k = 0; k < n; k++, p += 4) a.push(v.getFloat32(p, true)); if (!a.every(isFinite)) break;
      if (c === 0) { if (out.length && out.at(-1)[0] !== 'Z') out.push(['Z']); continue; } // they also begin with one
      if (c === 3) out.push(['C', x + (a[0] - x) * 2 / 3, y + (a[1] - y) * 2 / 3, a[2] + (a[0] - a[2]) * 2 / 3, a[3] + (a[1] - a[3]) * 2 / 3, a[2], a[3]]); else out.push([' MLQC'[c], ...a]); x = a[n - 2]; y = a[n - 1];
    }
    return out;
  };
  // the lines someone drew with the pen, as they are and not as wide as they look
  const net = n => {
    const b = blobs[n.vectorData?.vectorNetworkBlob]?.bytes; if (!b || b.length < 12) return null; const v = new DataView(b.buffer, b.byteOffset, b.byteLength), V = v.getUint32(0, true), E = v.getUint32(4, true); if (12 + V * 12 + E * 28 > b.length || !E || E > 20000) return null;
    const s = n.vectorData.normalizedSize || n.size, kx = s.x ? n.size.x / s.x : 1, ky = s.y ? n.size.y / s.y : 1, f = i => v.getFloat32(i, true), at = i => { const p = 12 + i * 12; return [f(p + 4) * kx, f(p + 8) * ky]; }, segs = [];
    for (let i = 0, p = 12 + V * 12; i < E; i++, p += 28) segs.push({ a: v.getUint32(p + 4, true), b: v.getUint32(p + 16, true), t: [f(p + 8) * kx, f(p + 12) * ky, f(p + 20) * kx, f(p + 24) * ky] }); if (segs.some(q => q.a >= V || q.b >= V)) return null;
    const out = [], free = new Set(segs), of = new Map(); for (const q of segs) for (const k of [q.a, q.b]) of.has(k) ? of.get(k).push(q) : of.set(k, [q]);
    const ends = [...of].filter(([, l]) => l.length === 1).map(x => x[0]), starts = [...ends, ...segs.map(q => q.a)];
    for (const from of starts) for (;;) {
      let here = from, q = of.get(here).find(x => free.has(x)); if (!q) break; out.push(['M', ...at(here)]);
      while (q) { free.delete(q); const flip = q.b === here && q.a !== here, [t0, t1, t2, t3] = flip ? [q.t[2], q.t[3], q.t[0], q.t[1]] : q.t, to = flip ? q.a : q.b, A = at(here), B = at(to); if (t0 || t1 || t2 || t3) out.push(['C', A[0] + t0, A[1] + t1, B[0] + t2, B[1] + t3, ...B]); else out.push(['L', ...B]); here = to; if (here === from) { out.push(['Z']); break; } q = of.get(here).find(x => free.has(x)); }
    }
    return out;
  };

  // a straight line whose ends may differ: 1 an arrow at its end, 2 at both, -1 at its start; null when it is not one
  const heads = n => {
    const b = blobs[n.vectorData?.vectorNetworkBlob]?.bytes, cap = c => /ARROW/.test(c || '') || !(!c || /^(NONE|ROUND|SQUARE)$/.test(c)) && NaN; if (!b || b.length < 64) return null; const v = new DataView(b.buffer, b.byteOffset, b.byteLength), u = i => v.getUint32(i, true); if (u(0) !== 2 || u(4) !== 1 || u(8) || [44, 48, 56, 60].some(i => v.getFloat32(i, true))) return null;
    const own = i => { const s = (n.vectorData.styleOverrideTable || []).find(s => s.styleID === u(12 + i * 12)); return cap(s?.strokeCap ?? n.strokeCap); }, a = own(u(40)), z = own(u(52)); return a !== a || z !== z ? null : a && z ? 2 : z ? 1 : a ? -1 : 0; // TRIANGLE_FILLED is a head that points backwards: not an arrow of ours
  };

  /* a component and what an instance of it changes */
  const strip = ({ guidPath, ...o }) => o, layer = d => { const m = new Map(), put = (o, k) => { const p = (o.guidPath?.guids || []).map(key).join('/'); m.set(p, { ...m.get(p), [k]: strip(o) }); }; for (const o of d.symbolData?.symbolOverrides || []) put(o, 'by'); for (const o of d.derivedSymbolData || []) put(o, 'got'); return m; };
  const styled = n => { let o = n; for (const id in FG_STYLED) { const s = n[id] && (all.get(key(n[id].guid)) || byKey.get(n[id].assetRef?.key)); if (!s) continue; o = o === n ? { ...n } : o; for (const f of FG_STYLED[id]) { const [a, b] = Array.isArray(f) ? f : [f, f]; if (s[a] !== undefined || b === 'textCase' || b === 'textDecoration') o[b] = s[a]; } } return o; };
  const own = n => key(n.overrideKey || n.guid);
  // Everything in a scaled instance is written down in the sizes of its component, except what is
  // listed as worked out (derivedSymbolData): that is already as large as it is in that instance.
  // A layer's `by` and `got` say how much its changes and its worked out values still have to grow.
  const scaled = (n, k) => { const o = { ...n }; for (const f of FG_SIZES) if (typeof o[f] === 'number') o[f] *= k(f); if (o.size) o.size = { x: o.size.x * k('size'), y: o.size.y * k('size') }; if (o.transform) o.transform = { ...o.transform, m02: o.transform.m02 * k('transform'), m12: o.transform.m12 * k('transform') }; return o; };
  function see(raw, ctx) { // a node as it is where it is seen
    if (!ctx) return styled(raw); let n = raw, fresh = false; const at = [...ctx.path, own(raw)], from = {}, k = f => from[f] ?? ctx.k;
    for (let i = ctx.layers.length - 1; i >= 0; i--) { // the outermost has the last word
      const l = ctx.layers[i], o = l.map.get(at.slice(l.at).join('/')); if (!o) continue;
      if (o.by) { n = { ...n, ...o.by }; for (const f in o.by) from[f] = l.by; if (o.by.textData && !o.got?.derivedTextData) fresh = true; }
      if (o.got) { n = { ...n, ...o.got }; for (const f in o.got) from[f] = l.got; if (o.got.derivedTextData) fresh = false; }
    }
    for (const r of raw.componentPropRefs || []) {
      const v = !r.isDeleted && ctx.props.get(key(r.defID)); if (!v) continue;
      if (r.componentPropNodeField === 'TEXT_DATA' && v.textValue) { if (v.textValue.characters !== raw.textData?.characters && n.derivedTextData === raw.derivedTextData) fresh = true; n = { ...n, textData: v.textValue }; }
      if (r.componentPropNodeField === 'VISIBLE' && v.boolValue !== undefined) n = { ...n, visible: v.boolValue }; if (r.componentPropNodeField === 'OVERRIDDEN_SYMBOL_ID' && v.guidValue) n = { ...n, overriddenSymbolID: v.guidValue };
    }
    const o = scaled(styled(n), k), grew = f => from[f] !== undefined ? [from[f], from[f]] : [raw.size?.x ? o.size.x / raw.size.x : ctx.k, raw.size?.y ? o.size.y / raw.size.y : ctx.k];
    if (fresh) o.derivedTextData = undefined; return Object.assign(o, { fillBy: grew('fillGeometry'), lineBy: grew('strokeGeometry'), textBy: k('derivedTextData'), allBy: ctx.k });
  }
  function enter(n, raw, ctx) { // an instance: { n: with what its component gives it, list, ctx }
    const sym = all.get(key(n.overriddenSymbolID || n.symbolData?.symbolID)); if (!sym) return { n, list: [], ctx }; const got = ctx?.k || 1, k = got * (n.symbolData?.uniformScaleFactor || 1), at = ctx ? [...ctx.path, own(raw)] : [], me = own(sym);
    const props = new Map(ctx?.props); for (const a of n.componentPropAssignments || []) if (a.value) props.set(key(a.defID), a.value);
    const inner = { path: at, layers: [...(ctx?.layers || []), { at: at.length, map: layer(raw), by: k, got }], props, k }; let top = {}; for (let i = inner.layers.length - 1; i >= 0; i--) { const l = inner.layers[i], o = l.map.get([...at, me].slice(l.at).join('/')); if (o?.by) top = { ...top, ...scaled(o.by, () => l.by) }; }
    const { size, transform, name: _, ...rest } = top, look = scaled(styled(sym), () => k); for (const f of ['visible', 'name', 'opacity', 'stackChildPrimaryGrow', 'stackChildAlignSelf', 'stackPositioning']) delete look[f];
    return { n: styled({ ...look, ...n, ...rest }), list: kids.get(key(sym.guid)) || [], ctx: inner };
  }

  const hex = v => Math.round(Math.min(1, Math.max(0, v || 0)) * 255).toString(16).padStart(2, '0'), ink = (c, a = 1) => { const o = (c.a ?? 1) * a; return '#' + hex(c.r) + hex(c.g) + hex(c.b) + (o < .9985 ? hex(o) : ''); };

  function make(id) {
    const nodes = [], want = []; let seq = 0, plain = 0, bytes = 0; const words = [], cast = [], fonts = new Set(), out = (n, p) => { n.id = 'n' + ++seq; if (p) n.p = p; if (nodes.length > 20000) throw Error('many'); nodes.push(n); return n; };
    const seen = l => (l || []).filter(p => p.visible !== false && (p.opacity ?? 1) > 0);
    const paints = l => { let q = seen(l); for (let i = q.length - 1; i > 0; i--) if (q[i].type === 'SOLID' && (q[i].opacity ?? 1) === 1 && (q[i].color?.a ?? 1) === 1) { q = q.slice(i); break; } return q; }; // what lies under a full colour does not show
    // a paint as the fields of a node; box: where the node lies within the thing it was made for
    const face = (p, w, h, box = { x: 0, y: 0, w, h }) => {
      const a = p.opacity ?? 1; if (p.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(p.blendMode)) plain++; if (p.type === 'SOLID') return { f: ink(p.color || {}, a) };
      if (p.type === 'IMAGE' || p.type === 'VIDEO') return { pic: p }; const st = p.stops || []; if (!st.length) { plain++; return null; }
      const at = t => { let i = st.findIndex(s => s.position >= t); if (i === 0) return st[0].color; if (i < 0) return st.at(-1).color; const u = st[i - 1], v = st[i], k = (t - u.position) / (v.position - u.position || 1), m = f => u.color[f] + (v.color[f] - u.color[f]) * k; return { r: m('r'), g: m('g'), b: m('b'), a: m('a') }; }, T = p.transform || { m00: 1, m01: 0, m02: 0 };
      if (p.type !== 'GRADIENT_LINEAR') { plain++; return { f: ink(at(.5), a) }; }
      const gx = T.m00 / (w || 1), gy = T.m01 / (h || 1), len = Math.hypot(gx, gy); if (!len) return { f: ink(at(T.m02), a) }; const dx = gx / len, dy = gy / len, l = (Math.abs(box.w * dx) + Math.abs(box.h * dy)) / 2, cx = box.x + box.w / 2, cy = box.y + box.h / 2, t = k => (cx + dx * l * k) * gx + (cy + dy * l * k) * gy + T.m02, A = at(t(-1)), B = at(t(1));
      if ([-.6, -.2, .2, .6].some(k => { const c = at(t(k)), e = (k + 1) / 2; return ['r', 'g', 'b', 'a'].some(f => Math.abs(c[f] - (A[f] + (B[f] - A[f]) * e)) > .07); })) plain++; // it has more colours than two
      return { f: ink(A, a).slice(0, 9), f2: ink(B, a).slice(0, 9), fa: dzR((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360) };
    };
    const inkOf = l => { const p = paints(l).at(-1); if (!p) return null; if (p.type === 'SOLID') return ink(p.color || {}, p.opacity ?? 1); plain++; return p.stops?.length ? ink(p.stops[p.stops.length >> 1].color, p.opacity ?? 1) : '#1e1e1e'; };
    const mul = (m, t) => { if (!t) return m; const [a, b, c, d, e, f] = m; return [a * t.m00 + c * t.m10, b * t.m00 + d * t.m10, a * t.m01 + c * t.m11, b * t.m01 + d * t.m11, a * t.m02 + c * t.m12 + e, b * t.m02 + d * t.m12 + f]; }, turned = m => Math.abs(m[1]) > 1e-4 || Math.abs(m[2]) > 1e-4 || m[0] < 0 || m[3] < 0, angle = m => Math.atan2(m[1], m[0]) * 180 / Math.PI, flipped = m => m[0] * m[3] - m[1] * m[2] < 0;
    // a box of w x h at (x, y) in the thing's own space, where it stands
    const place = (m, w, h, x = 0, y = 0) => { const cx = x + w / 2, cy = y + h / 2; return { x: dzR(m[0] * cx + m[2] * cy + m[4] - w / 2), y: dzR(m[1] * cx + m[3] * cy + m[5] - h / 2), w: dzR(w), h: dzR(h), r: dzTurn(dzR(angle(m))) || undefined }; };
    const outline = (list, m, style, w, h) => { // a drawing; style may ask for the box it fills
      if (flipped(m)) { list = dzPathMove(list, [m[0], m[1], m[2], m[3], 0, 0]); m = [1, 0, 0, 1, m[4], m[5]]; } const b = dzPathBox(list); if (!b) return null; const s = typeof style === 'function' ? style(b) : style; if (!s) return null;
      const d = dzPathWrite(dzPathMove(list, [1, 0, 0, 1, -b.x, -b.y]), Math.max(b.w, b.h) < 64 ? 3 : 2); if (d.length > 200000) { plain++; return null; } return { t: 'path', ...place(m, b.w, b.h, b.x, b.y), vw: dzR(b.w), vh: dzR(b.h), d, ...s };
    };
    const shade = n => { let sh = 0; for (const e of n.effects || []) { if (e.visible === false) continue; if (e.type !== 'DROP_SHADOW') { plain++; continue; } const k = dzNearShadow((e.radius || 0) + (e.spread || 0)), q = DZ_SHADOWS[k]; sh = Math.max(sh, k); if (!q || Math.abs(e.offset?.x || 0) > 2 || Math.abs((e.offset?.y || 0) - q[1]) > 4 || Math.abs((e.color?.a ?? 1) - q[3]) > .1) plain++; } return sh || undefined; };
    const corners = n => { const c = n.cornerRadius || 0, l = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(k => n[`rectangle${k}CornerRadius`] ?? c); return l.every(v => Math.abs(v - l[0]) < .01) ? l[0] : l; };
    const sides = n => { // its line: { s, w } all around, or { s, each: [top, right, bottom, left] }
      const s = seen(n.strokePaints).length && inkOf(n.strokePaints); if (!s) return null; if (!n.borderStrokeWeightsIndependent) return n.strokeWeight > 0 ? { s, w: n.strokeWeight } : null;
      const e = ['Top', 'Right', 'Bottom', 'Left'].map(k => n[`border${k}Hidden`] ? 0 : n[`border${k}Weight`] || 0); return e.every(v => !v) ? null : e.every(v => v === e[0]) ? { s, w: e[0] } : { s, each: e };
    };
    const common = n => ({ n: (n.name || '').slice(0, 80) || undefined, o: (n.opacity ?? 1) < 1 ? Math.round(n.opacity * 1000) / 1000 : undefined, hid: n.visible === false || undefined, lock: n.locked || undefined, sh: shade(n) });
    const inFlow = (n, f) => { // how it behaves in a frame that lays things out
      if (!f?.lay) return {}; if (n.stackPositioning === 'ABSOLUTE') return { abs: true }; const row = f.lay === 'row', s = {}; if (n.stackChildPrimaryGrow > 0) s[row ? 'sx' : 'sy'] = true; if (n.stackChildAlignSelf === 'STRETCH') s[row ? 'sy' : 'sx'] = true; return s;
    };
    const layout = (n, line) => {
      const row = n.stackMode === 'HORIZONTAL'; if (!row && n.stackMode !== 'VERTICAL') return {}; const pad = n.stackPadding || 0, e = n.bordersTakeSpace && line ? line.each || [line.w, line.w, line.w, line.w] : [0, 0, 0, 0], jc = { CENTER: 'center', MAX: 'end', SPACE_EVENLY: 'between', SPACE_BETWEEN: 'between' }[n.stackPrimaryAlignItems], main = n.stackPrimarySizing !== 'FIXED', cross = !!n.stackCounterSizing && n.stackCounterSizing !== 'FIXED', wrap = row && n.stackWrap === 'WRAP', v = x => dzR(x) || undefined;
      return { lay: row ? 'row' : 'col', gap: v(n.stackSpacing || 0), gr: wrap && n.stackCounterSpacing !== undefined ? dzR(n.stackCounterSpacing) : undefined, pt: v((n.stackVerticalPadding ?? pad) + e[0]), pr: v((n.stackPaddingRight ?? pad) + e[1]), pb: v((n.stackPaddingBottom ?? pad) + e[2]), pl: v((n.stackHorizontalPadding ?? pad) + e[3]), jc, ai: { CENTER: 'center', MAX: 'end', BASELINE: 'end' }[n.stackCounterAlignItems], wr: wrap || undefined, hw: (row ? main && !wrap : cross) || undefined, hh: (row ? cross : main) || undefined };
    };

    function text(n, m, p, at, dark) {
      const tx = n.textData?.characters || '', got = n.derivedTextData, w = n.size?.x || 0, h = n.size?.y || 0, K = n.textBy || 1, glyphs = got?.glyphs || [], font = got?.fontMetaData?.[0], fam = (font?.key?.family || n.fontName?.family || '').trim(), cut = (font?.key?.style || n.fontName?.style || '').toLowerCase(), base = got?.baselines || []; if (!tx.trim()) return;
      const big = glyphs.find(g => g.fontSize)?.fontSize, fs = big ? big * K : n.fontSize || 16, L = n.lineHeight || {}, LS = n.letterSpacing || {}, own = font?.fontLineHeight || 1.21, step = base.length > 1 ? (base[1].lineY - base[0].lineY) * K : 0;
      const lh = step > 0 && !n.paragraphSpacing ? step / fs : L.units === 'RAW' ? L.value : L.units === 'PIXELS' ? L.value * (n.allBy || 1) / fs : own * (L.units === 'PERCENT' ? L.value / 100 : 1), ids = n.textData?.characterStyleIDs || [], table = new Map((n.textData?.styleOverrideTable || []).map(s => [s.styleID, s]));
      if (new Set(ids.map(i => table.get(i)).filter(s => s && (s.fillPaints || s.fontName || s.fontSize || s.styleIdForFill || s.styleIdForText))).size) plain++; // one look for all of it here
      if (seen(n.strokePaints).length && n.strokeWeight > 0) plain++;
      const up = { UPPER: s => s.toLocaleUpperCase(), LOWER: s => s.toLocaleLowerCase(), TITLE: s => s.replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase()) }[n.textCase] || (s => s), low = fam.toLowerCase(), box = place(m, w, h), weight = font?.fontWeight || FG_WEIGHTS.find(([r]) => r.test(cut))?.[1] || 400, url = n.hyperlink?.url;
      const o = { t: 'text', ...box, ...common(n), n: n.autoRename === false && n.name !== tx ? (n.name || '').slice(0, 80) || undefined : undefined, tx: up(tx), fs: dzR(fs), fw: Math.min(900, Math.max(100, Math.round(weight / 100) * 100)), it: font?.fontStyle === 'ITALIC' || /italic|oblique/.test(cut) || undefined, ul: n.textDecoration === 'UNDERLINE' || undefined, fn: /^[\p{L}\p{N}][\p{L}\p{N} ._+-]{0,59}$/u.test(fam) ? fam : undefined,
        ff: /mono|code|courier|consol|menlo/.test(low) ? 'mono' : /rounded|nunito|quicksand|varela/.test(low) ? 'round' : /serif|times|georgia|gelasio|garamond|playfair|merriweather|\blora\b|baskerville|bodoni|fraunces|caslon|didot/.test(low.replace(/sans[ -]?serif/g, '')) ? 'serif' : undefined, lh: Math.abs(lh - 1.3) < .001 ? undefined : Math.round(lh * 1000) / 1000, ls: dzR(LS.units === 'PERCENT' ? fs * LS.value / 100 : (LS.value || 0) * (n.allBy || 1)) || undefined,
        al: { CENTER: 'center', RIGHT: 'right' }[n.textAlignHorizontal], va: { CENTER: 'middle', BOTTOM: 'bottom' }[n.textAlignVertical], aw: n.textAutoResize === 'WIDTH_AND_HEIGHT' || undefined, f: inkOf(n.fillPaints) || '#00000000', ln: url && /^(https?:\/\/|mailto:|tel:)[^\s"'<>]*$/.test(url) ? url.slice(0, 500) : undefined, ...inFlow(n, at) };
      if (fam) fonts.add(fam); if (o.va && n.textAutoResize !== 'NONE') delete o.va; out(o, p); if (!dark && !flipped(m) && glyphs.length && !glyphs.some(g => g.emojiCodePoints?.length)) words.push({ o, glyphs, rects: (got.decorations || []).flatMap(d => d.rects || []), w, h, K });
    }
    // the outlines of the letters, written short: from point to point
    function letters({ glyphs, rects, w, h, K }) {
      let d = '', x = 0, y = 0; const dec = w < 64 || h < 24 ? 100 : h < 90 ? 50 : 20, R = v => Math.round(v * dec), S = v => { const s = String(Math.round(v / dec * 100) / 100); return s.replace(/^(-?)0\./, '$1.'); }, put = (...v) => { let s = ''; for (const q of v) { const t = S(q); s += s && t[0] !== '-' ? ' ' + t : t; } d += s; };
      const draw = (list, f) => { let sx = 0, sy = 0; for (const [k, ...v] of list) { if (k === 'Z') { d += 'z'; x = sx; y = sy; continue; } const a = []; for (let i = 0; i < v.length; i += 2) { const [u, q] = f(v[i], v[i + 1]); a.push(R(u), R(q)); } if (k === 'M') { d += 'M'; put(a[0], a[1]); sx = a[0]; sy = a[1]; } else { d += k.toLowerCase(); put(...a.map((q, i) => q - (i & 1 ? y : x))); } x = a.at(-2); y = a.at(-1); } };
      for (const g of glyphs) { if (g.commandsBlob === undefined) continue; const { x: gx, y: gy } = g.position || { x: 0, y: 0 }, s = g.fontSize || 1, c = Math.cos(g.rotation || 0), i = Math.sin(g.rotation || 0); draw(path(g.commandsBlob), (u, v) => [(gx + (u * c + v * i) * s) * K, (gy + (u * i - v * c) * s) * K]); }
      for (const r of rects) draw([['M', r.x, r.y], ['L', r.x + r.w, r.y], ['L', r.x + r.w, r.y + r.h], ['L', r.x, r.y + r.h], ['Z']], (u, v) => [u * K, v * K]); return d;
    }

    const image = (p, w, h) => { const id = p.image?.hash && [...p.image.hash].map(v => v.toString(16).padStart(2, '0')).join(''), k = pics.has(id) ? id : p.image?.name, T = p.transform; if (p.type === 'VIDEO' || !pics.has(k)) { plain++; return {}; } if (p.imageScaleMode === 'TILE') plain++; const o = { fit: p.imageScaleMode === 'FIT' ? 'contain' : undefined, o: (p.opacity ?? 1) < 1 ? p.opacity : undefined }; want.push({ k, o, cut: p.imageScaleMode === 'STRETCH' && T && [T.m00, T.m01, T.m02, T.m10, T.m11, T.m12].some((v, i) => Math.abs(v - [1, 0, 0, 0, 1, 0][i]) > .001) ? T : null, w, h }); return o; };
    // the sides of a box that have a line of their own
    const edges = (each, s, m, w, h, p, flow) => each.forEach((v, i) => { if (!v) return; const [x, y, a, b] = [[0, 0, w, v], [w - v, 0, v, h], [0, h - v, w, v], [0, 0, v, h]][i]; out({ t: 'rect', ...place(m, a, b, x, y), f: s, n: tr('Kenar'), abs: flow ? true : undefined }, p); });
    const round = (w, h, r) => { const [a, b, c, d] = r.map(v => Math.min(v, w / 2, h / 2)); return dzPathRead(`M${a} 0H${w - b}A${b} ${b} 0 0 1 ${w} ${b}V${h - c}A${c} ${c} 0 0 1 ${w - c} ${h}H${d}A${d} ${d} 0 0 1 0 ${h - d}V${a}A${a} ${a} 0 0 1 ${a} 0Z`); };

    function shape(n, m, p, at) { // rectangles, circles, lines and drawings
      const w = n.size?.x || 0, h = n.size?.y || 0, line = sides(n), fills = paints(n.fillPaints), base = { ...common(n), ...inFlow(n, at) }, arc = n.arcData, whole = !arc || (Math.abs(Math.abs((arc.endingAngle ?? 7) - (arc.startingAngle || 0)) - 2 * Math.PI) < .001 && !arc.innerRadius), dash = n.dashPattern?.some(v => v > 0) || undefined, sw = line?.w || 0, soft = n.strokeCap === 'ROUND' || n.strokeJoin === 'ROUND' || undefined;
      if (n.type === 'LINE') { if (!line) return; const l = { ...place(m, w, 0) }; out({ t: 'line', ...l, ...base, s: line.s, sw: dzR(sw), sd: dash, a: /ARROW/.test(n.strokeCap || '') ? 2 : undefined }, p); return; }
      const tips = n.type === 'VECTOR' && line && heads(n); if (tips) { const [a, b] = net(n), P = q => [m[0] * q[1] + m[2] * q[2] + m[4], m[1] * q[1] + m[3] * q[2] + m[5]], [A, B] = tips < 0 ? [P(b), P(a)] : [P(a), P(b)], L = Math.hypot(B[0] - A[0], B[1] - A[1]); out({ t: 'line', x: dzR((A[0] + B[0] - L) / 2), y: dzR((A[1] + B[1]) / 2), w: dzR(L), h: 0, r: dzTurn(dzR(Math.atan2(B[1] - A[1], B[0] - A[0]) * 180 / Math.PI)) || undefined, ...base, s: line.s, sw: dzR(sw), sd: dash, a: Math.abs(tips) }, p); return; }
      const rad = corners(n), boxy = (['RECTANGLE', 'ROUNDED_RECTANGLE'].includes(n.type) && !Array.isArray(rad)) || (n.type === 'ELLIPSE' && whole), parts = [];
      if (boxy) {
        const grow = sw ? { CENTER: sw / 2, OUTSIDE: sw }[n.strokeAlign] || 0 : 0, W = w + grow * 2, H = h + grow * 2, t = n.type === 'ELLIPSE' ? 'ellipse' : 'rect', r = t === 'rect' && rad ? dzR(rad + grow) : undefined, box = place(m, W, H, -grow, -grow);
        fills.forEach((q, i) => { const s = face(q, w, h, { x: -grow, y: -grow, w: W, h: H }); if (!s) return; if (s.pic) parts.push(Object.assign(image(s.pic, W, H), { t: 'image', ...box, rad: t === 'ellipse' ? dzR(Math.min(W, H) / 2) : r })); else parts.push({ t, ...box, rad: r, ...s }); }); if (!fills.length && line) parts.push({ t, ...box, rad: r });
        if (parts.length && sw) Object.assign(parts.at(-1), { s: line.s, sw: dzR(sw), sd: dash });
      } else {
        const fit = (l, k = n.fillBy) => k && (Math.abs(k[0] - 1) > 1e-6 || Math.abs(k[1] - 1) > 1e-6) ? dzPathMove(l, [k[0], 0, 0, k[1], 0, 0]) : l, table = new Map((n.vectorData?.styleOverrideTable || []).map(s => [s.styleID, s])), groups = new Map();
        for (const g of n.fillGeometry || []) { const id = (table.get(g.styleID)?.fillPaints ? g.styleID : 0) + g.windingRule; groups.has(id) ? groups.get(id).list.push(...path(g.commandsBlob)) : groups.set(id, { list: [...path(g.commandsBlob)], eo: g.windingRule === 'ODD' || undefined, own: table.get(g.styleID)?.fillPaints }); }
        if (!groups.size && Array.isArray(rad)) groups.set(0, { list: round(w, h, rad) });
        for (const g of groups.values()) for (const q of g.own ? paints(g.own) : fills) { const list = fit(g.list), o = outline(list, m, b => { const s = face(q, w, h, b); return s && (s.pic ? { pic: s.pic } : { ...s, eo: g.eo }); }); if (!o) continue; if (o.pic) { const { d, vw, vh, pic, ...b } = o; plain++; parts.push(Object.assign(image(pic, b.w, b.h), b, { t: 'image' })); } else parts.push(o); }
        if (sw) {
          const plainCap = [n, ...(n.vectorData?.styleOverrideTable || [])].every(q => !q.strokeCap || ['NONE', 'ROUND', 'SQUARE'].includes(q.strokeCap)) || !n.strokeGeometry?.length, live = plainCap && (!n.strokeAlign || n.strokeAlign === 'CENTER' || !n.strokeGeometry?.length), list = live && (n.type === 'VECTOR' ? net(n) : groups.size && fit([...groups.values()].flatMap(g => g.list)));
          const o = list?.length ? outline(list, m, { s: line.s, sw: dzR(sw), sd: dash, rc: soft }) : outline(fit((n.strokeGeometry || []).flatMap(g => path(g.commandsBlob)), n.lineBy), m, { f: line.s });
          if (o) { const one = parts.length === 1 && o.s && parts[0].d === o.d && parts[0]; one ? Object.assign(one, { s: o.s, sw: o.sw, sd: o.sd, rc: o.rc }) : parts.push(o); }
        }
      }
      if (boxy && line?.each) { if (!parts.length) parts.push(null); } if (!parts.length) return;
      if (parts.length === 1 && !line?.each) { const { o, ...b } = base; out(Object.assign(parts[0], b, { o: o === undefined ? parts[0].o : (parts[0].o ?? 1) * o }), p); return; }
      const g = out({ t: 'group', x: 0, y: 0, w: 0, h: 0, ...base, sh: undefined, sx: undefined, sy: undefined }, p); for (const q of parts) if (q) out(Object.assign(q, { sh: q === parts[0] ? base.sh : undefined }), g.id); if (line?.each) edges(line.each, line.s, m, w, h, g.id);
    }

    function walk(raw, ctx, m0, p, at, dark, depth) { // at: the frame it lies in, p: that or a group in it
      if (depth > 60 || FG_SKIP.has(raw.type) || raw.phase === 'REMOVED') return; let n = see(raw, ctx), list = null, inner = ctx; const m = mul(m0, n.transform); dark ||= n.visible === false;
      if (n.blendMode && !['NORMAL', 'PASS_THROUGH'].includes(n.blendMode)) plain++;
      if (n.type === 'TEXT') { text(n, m, p, at, dark); return; } if (!FG_BOXES.has(n.type)) { if (n.type === 'STICKY' || n.type === 'SHAPE_WITH_TEXT' || n.type === 'CONNECTOR') plain++; shape(n, m, p, at); return; }
      if (n.type === 'INSTANCE') ({ n, list, ctx: inner } = enter(n, raw, ctx)); else list = kids.get(key(raw.guid)) || [];
      const w = n.size?.x || 0, h = n.size?.y || 0, fills = paints(n.fillPaints), line = sides(n), clip = n.type === 'SECTION' ? false : !n.frameMaskDisabled, group = n.type === 'GROUP' || (n.resizeToFit && !fills.length && !line), base = { ...common(n), ...inFlow(n, at) }; let next = [1, 0, 0, 1, 0, 0], home, frame;
      if (group || turned(m)) { // no frame here can stand at an angle: what is in it does
        home = out({ t: 'group', x: 0, y: 0, w: 0, h: 0, ...base, sh: undefined, sx: undefined, sy: undefined }, p); next = m; frame = at && { ...at, lay: undefined };
        if (!group && (fills.length || line)) shape({ ...n, type: 'ROUNDED_RECTANGLE', transform: undefined, name: '', opacity: 1, visible: true, stackPositioning: undefined }, m, home.id, null); if (!group && clip && fills.length && list.length) plain++;
      } else {
        const rad = corners(n), odd = Array.isArray(rad), o = { t: 'frame', x: dzR(m[4]), y: dzR(m[5]), w: dzR(w), h: dzR(h), ...base, rad: !odd && rad ? dzR(Math.min(rad, w / 2, h / 2)) : undefined, nc: !clip || undefined, ...layout(n, line) }; home = frame = out(o, p); const flow = !!o.lay, more = [];
        fills.forEach((q, i) => { const s = face(q, w, h); if (!s) return; if (!i && !s.pic && !odd) Object.assign(o, s); else if (s.pic) more.push(Object.assign(image(s.pic, w, h), { t: 'image', x: 0, y: 0, w: o.w, h: o.h, rad: o.rad, n: tr('Zemin') })); else more.push(odd ? { ...outline(round(w, h, rad), next, s), n: tr('Zemin') } : { t: 'rect', x: 0, y: 0, w: o.w, h: o.h, rad: o.rad, n: tr('Zemin'), ...s }); });
        for (const q of more) out(Object.assign(q, { abs: flow || undefined }), o.id);
        if (line?.w) { if (line.w > 2 && n.strokeAlign && n.strokeAlign !== 'INSIDE') plain++; if (odd) { const e = outline(round(w, h, rad), next, { s: line.s, sw: dzR(line.w) }); if (e) out({ ...e, n: tr('Kenar'), abs: flow || undefined }, o.id); } else Object.assign(o, { s: line.s, sw: dzR(line.w), sd: n.dashPattern?.some(v => v > 0) || undefined }); }
      }
      if (base.sh && !(home.t === 'frame' && (home.f || home.s)) && !(home.t === 'group' && (fills.length || line))) { cast.push([home.id, base.sh]); delete home.sh; }
      let mask = null; for (const k of list) { // a mask covers what comes after it: an upright box is a frame, for others it is left out
        const c = see(k, inner); if (c.mask && c.visible !== false) { const q = mul(next, c.transform); mask = null; if (['RECTANGLE', 'ROUNDED_RECTANGLE', 'FRAME', 'ELLIPSE'].includes(c.type) && !turned(q) && !Array.isArray(corners(c))) { const cw = c.size?.x || 0, ch = c.size?.y || 0, e = c.type === 'ELLIPSE'; if (e && Math.abs(cw - ch) > 1) plain++; const f = out({ t: 'frame', x: dzR(q[4]), y: dzR(q[5]), w: dzR(cw), h: dzR(ch), rad: dzR(e ? Math.min(cw, ch) / 2 : corners(c)) || undefined, n: (c.name || tr('Maske')).slice(0, 80), abs: frame?.lay ? true : undefined }, home.id); mask = { f, m: [next[0], next[1], next[2], next[3], next[4] - q[4], next[5] - q[5]] }; } else plain++; continue; }
        mask ? walk(k, inner, mask.m, mask.f.id, mask.f, dark, depth + 1) : walk(k, inner, next, home.id, frame, dark, depth + 1);
      }
      if (line?.each && home.t === 'frame') edges(line.each, line.s, [1, 0, 0, 1, 0, 0], w, h, home.id, !!home.lay);
    }
    for (const k of kids.get(id) || []) walk(k, null, [1, 0, 0, 1, 0, 0], '', null, false, 0);

    // what has no colour of its own throws the shadow of what is in it
    if (cast.length) { const of = new Map(); for (const n of nodes) of.has(n.p) ? of.get(n.p).push(n) : of.set(n.p, [n]); const fall = (id, sh) => { for (const n of of.get(id) || []) if (n.t === 'group' || (n.t === 'frame' && !n.f && !n.s)) fall(n.id, sh); else n.sh = Math.max(n.sh || 0, sh); }; for (const [id, sh] of cast) fall(id, sh); }
    // groups left with nothing in them, and one group around one thing
    for (let again = true; again;) { again = false; const n = new Map(); for (const x of nodes) if (x.p) n.set(x.p, (n.get(x.p) || 0) + 1); for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].t === 'group' && !n.get(nodes[i].id)) { nodes.splice(i, 1); again = true; } }
    // the letters of the largest texts first, as long as there is room for them
    words.sort((a, b) => b.o.fs - a.o.fs); let bare = 0; for (const x of words) { if (bytes > 3 << 20) { bare++; continue; } const d = letters(x); if (!d || d.length > 150000) { bare++; continue; } bytes += d.length; Object.assign(x.o, { d, vw: x.o.w, vh: x.o.h }); }
    const z = new Map(); for (const n of nodes) { const k = (z.get(n.p) || 0) + 1; z.set(n.p, k); n.z = k; for (const f in n) if (n[f] === undefined || (f === 'o' && n[f] === 1)) delete n[f]; }
    return { nodes, plain, bare, want, bytes, fonts: [...fonts] };
  }
  return { name, pages, make, pics };
}

/* ---------- its pictures ---------- */

// Sends the pictures a page needs and tells its nodes their addresses. said: how many are done.
async function fgPictures(fig, made, said) {
  const sent = new Map(); let lost = 0, n = 0;
  for (const { k, o, cut, w, h } of made.want) {
    const id = k + (cut ? JSON.stringify([cut, Math.round(w), Math.round(h)]) : ''); if (!sent.has(id)) {
      let url = ''; try { const b = await fig.pics.get(k)(), type = b[0] === 0x89 ? 'image/png' : b[0] === 0xff ? 'image/jpeg' : b[0] === 0x47 ? 'image/gif' : 'image/webp'; let f = new Blob([b], { type }); if (cut) f = await fgCut(f, cut, w, h); if (f) url = await dzSendPic(new File([f], 'figma.' + f.type.split('/')[1], { type: f.type })); } catch (e) { console.warn('fig', e); }
      sent.set(id, url); if (!url) lost++;
    }
    if (sent.get(id)) o.src = sent.get(id); said?.(++n, made.want.length);
  }
  return lost;
}
async function fgCut(blob, T, w, h) { // the piece of a picture that shows, placed by hand in Figma
  const im = await createImageBitmap(blob), D = T.m00 * T.m11 - T.m01 * T.m10; if (!D) return null; const k = Math.min(4096 / Math.max(w, h), Math.max(1, im.width * Math.hypot(T.m00, T.m10) / w)), cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * k)); cv.height = Math.max(1, Math.round(h * k)); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
  // T leads from the box to the picture, both counted from 0 to 1: the way back is what is needed to draw it
  c.setTransform(cv.width, 0, 0, cv.height, 0, 0); c.transform(T.m11 / D, -T.m10 / D, -T.m01 / D, T.m00 / D, (T.m01 * T.m12 - T.m11 * T.m02) / D, (T.m10 * T.m02 - T.m00 * T.m12) / D); c.drawImage(im, 0, 0, 1, 1); im.close(); return new Promise(ok => cv.toBlob(ok, 'image/png'));
}
