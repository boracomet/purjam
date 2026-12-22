'use strict';
/* Design pages: saving a design as a .fig file, the way figread.js reads one. All of it is made
   here in the browser, and this file is fetched only when someone saves one.

   A .fig is a zip: canvas.fig (the design), a small picture, a few facts, and the pictures used.
   Figma turns a file away when the small picture is missing, so there always is one.
   canvas.fig says first how its records look (FW_FORM: the part of Figma's own form that is used
   here, with the same names, kinds and numbers) and then holds the records, one for each thing. */

const FW_FORM = `
m Message type:MessageType:1 sessionID:uint:2 ackID:uint:3 nodeChanges:NodeChange*:4 blobs:Blob*:6 nodeChangeOrder:NodeChangeOrder:48
e MessageType NODE_CHANGES:1
m NodeChange guid:GUID:1 phase:NodePhase:2 parentIndex:ParentIndex:3 type:NodeType:4 name:string:5 styleID:uint:49 fontSize:float:21 textAlignHorizontal:TextAlignHorizontal:32 textAlignVertical:TextAlignVertical:33 textDecoration:TextDecoration:35 lineHeight:Number:40 fontName:FontName:41 textData:TextData:42 letterSpacing:Number:165 textUserLayoutVersion:uint:203 textExplicitLayoutVersion:uint:396 hyperlink:Hyperlink:223 textBidiVersion:uint:279 visible:bool:6 locked:bool:7 opacity:float:8 size:Vector:11 transform:Matrix:12 dashPattern:float*:13 backgroundOpacity:float:19 cornerRadius:float:20 strokeWeight:float:26 strokeAlign:StrokeAlign:29 strokeCap:StrokeCap:30 strokeJoin:StrokeJoin:31 fillPaints:Paint*:38 strokePaints:Paint*:39 effects:Effect*:43 backgroundColor:Color:50 fillGeometry:Path*:51 strokeGeometry:Path*:52 rectangleTopLeftCornerRadius:float:145 rectangleTopRightCornerRadius:float:146 rectangleBottomLeftCornerRadius:float:147 rectangleBottomRightCornerRadius:float:148 bordersTakeSpace:bool:294 stackMode:StackMode:105 stackSpacing:float:107 stackHorizontalPadding:float:209 stackVerticalPadding:float:210 stackPrimarySizing:StackSize:229 stackPrimaryAlignItems:StackJustify:230 stackCounterAlignItems:StackAlign:231 stackChildPrimaryGrow:float:232 stackPaddingRight:float:233 stackPaddingBottom:float:234 stackChildAlignSelf:StackCounterAlign:236 stackPositioning:StackPositioning:269 stackWrap:StackWrap:323 stackCounterSpacing:float:324 stackLayoutVersion:uint:574 isPageDivider:bool:380 autoRename:bool:14 backgroundEnabled:bool:15 textAutoResize:TextAutoResize:46 frameMaskDisabled:bool:115 resizeToFit:bool:117 vectorData:VectorData:48 internalOnly:bool:142 stackCounterSizing:StackSize:221 documentColorProfile:DocumentColorProfile:349 arcData:ArcData:195
s Blob bytes:byte*:1
e NodeChangeOrder GUID:0 PREORDER:1 TOPOLOGICAL:2
s GUID sessionID:uint:1 localID:uint:2
e NodePhase CREATED:0
s ParentIndex guid:GUID:1 position:string:2
e NodeType DOCUMENT:1 CANVAS:2 FRAME:4 VECTOR:6 LINE:8 ELLIPSE:9 ROUNDED_RECTANGLE:12 TEXT:13
e TextAlignHorizontal LEFT:0 CENTER:1 RIGHT:2 JUSTIFIED:3
e TextAlignVertical TOP:0 CENTER:1 BOTTOM:2
e TextDecoration NONE:0 UNDERLINE:1 STRIKETHROUGH:2
s Number value:float:1 units:NumberUnits:2
s FontName family:string:1 style:string:2 postscript:string:3
m TextData characters:string:1 lines:TextLineData*:12
m Hyperlink url:string:1
s Vector x:float:1 y:float:2
s Matrix m00:float:1 m01:float:2 m02:float:3 m10:float:4 m11:float:5 m12:float:6
e StrokeAlign CENTER:0 INSIDE:1 OUTSIDE:2
e StrokeCap NONE:0 ROUND:1 SQUARE:2 ARROW_LINES:3 ARROW_EQUILATERAL:4 DIAMOND_FILLED:5 TRIANGLE_FILLED:6
e StrokeJoin MITER:0 BEVEL:1 ROUND:2
m Paint type:PaintType:1 color:Color:2 opacity:float:3 visible:bool:4 blendMode:BlendMode:5 stops:ColorStop*:6 transform:Matrix:7 image:Image:8 imageScaleMode:ImageScaleMode:10 originalImageWidth:uint:19 originalImageHeight:uint:20
m Effect type:EffectType:1 offset:Vector:3 radius:float:4 visible:bool:5 blendMode:BlendMode:6 spread:float:7 showShadowBehindNode:bool:8 color:Color:2
s Color r:float:1 g:float:2 b:float:3 a:float:4
m Path windingRule:WindingRule:1 commandsBlob:uint:2 styleID:uint:3
e StackMode NONE:0 HORIZONTAL:1 VERTICAL:2 GRID:3
e StackSize FIXED:0 RESIZE_TO_FIT:1 RESIZE_TO_FIT_WITH_IMPLICIT_SIZE:2
e StackJustify MIN:0 CENTER:1 MAX:2 SPACE_EVENLY:3 SPACE_BETWEEN:4
e StackAlign MIN:0 CENTER:1 MAX:2 BASELINE:3
e StackCounterAlign MIN:0 CENTER:1 MAX:2 STRETCH:3 AUTO:4 BASELINE:5
e StackPositioning AUTO:0 ABSOLUTE:1
e StackWrap NO_WRAP:0 WRAP:1
e TextAutoResize NONE:0 WIDTH_AND_HEIGHT:1 HEIGHT:2
m ArcData startingAngle:float:1 endingAngle:float:2 innerRadius:float:3
m VectorData vectorNetworkBlob:uint:1 normalizedSize:Vector:2 styleOverrideTable:NodeChange*:3
e DocumentColorProfile LEGACY:0 SRGB:1 DISPLAY_P3:2
e NumberUnits RAW:0 PIXELS:1 PERCENT:2
m TextLineData lineType:LineType:1 styleId:int:10 indentationLevel:int:2 sourceDirectionality:SourceDirectionality:9 listStartOffset:int:7 isFirstLineOfList:bool:8
e PaintType SOLID:0 GRADIENT_LINEAR:1 IMAGE:5
e BlendMode PASS_THROUGH:0 NORMAL:1
s ColorStop color:Color:1 position:float:2
m Image hash:byte*:1 name:string:2
e ImageScaleMode STRETCH:0 FIT:1 FILL:2 TILE:3
e EffectType DROP_SHADOW:1
e WindingRule NONZERO:0 ODD:1
e LineType PLAIN:0
e SourceDirectionality AUTO:0`;

/* ---------- bytes ---------- */

class FwBytes { // a file that grows as it is written
  constructor(size = 65536) { this.b = new Uint8Array(size); this.n = 0; this.f = new DataView(new ArrayBuffer(4)); }
  room(k) { if (this.n + k > this.b.length) { const b = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); b.set(this.b); this.b = b; } }
  byte(v) { this.room(1); this.b[this.n++] = v; }
  bytes(v) { this.room(v.length); this.b.set(v, this.n); this.n += v.length; }
  u16(v) { this.byte(v & 255); this.byte(v >>> 8 & 255); }
  u32(v) { this.u16(v & 65535); this.u16(v >>> 16); }
  f32(v) { this.f.setFloat32(0, v, true); this.u32(this.f.getUint32(0, true)); }
  uint(v) { v >>>= 0; while (v > 127) { this.byte(v & 127 | 128); v >>>= 7; } this.byte(v); }
  int(v) { this.uint(v << 1 ^ v >> 31); }
  float(v) { this.f.setFloat32(0, isFinite(v) ? v : 0, true); const q = this.f.getUint32(0, true), r = (q >>> 23 | q << 9) >>> 0; if (r & 255) this.u32(r); else this.byte(0); } // the exponent first: nought takes one byte
  string(v) { this.bytes(new TextEncoder().encode(v.replace(/\0/g, ''))); this.byte(0); }
  done() { return this.b.slice(0, this.n); }
}

const FW_PLAIN = ['', 'bool', 'byte', 'int', 'uint', 'float', 'string'];
const fwForm = FW_FORM.trim().split('\n').map(l => { const [k, name, ...f] = l.split(' '); return { kind: 'esm'.indexOf(k), name, f: f.map(x => { const [n, a, b] = x.split(':'); return k === 'e' ? { name: n, id: +a } : { name: n, type: a.replace('*', ''), many: a.endsWith('*'), id: +b }; }) }; });
const fwKinds = new Map(fwForm.map(d => [d.name, d])); for (const d of fwForm) d.of = new Map(d.f.map(x => [x.name, x]));

function fwFormBytes() {
  const w = new FwBytes(8192); w.uint(fwForm.length);
  for (const d of fwForm) { w.string(d.name); w.byte(d.kind); w.uint(d.f.length); for (const x of d.f) { const p = FW_PLAIN.indexOf(x.type); w.string(x.name); w.int(!d.kind ? 0 : p > 0 ? -p : fwForm.findIndex(q => q.name === x.type)); w.byte(x.many ? 1 : 0); w.uint(x.id); } }
  return w.done();
}
function fwPut(w, type, v) { // one value of this kind
  const d = fwKinds.get(type);
  if (!d) { if (type === 'bool') w.byte(v ? 1 : 0); else w[type](v); return; }
  if (!d.kind) { const x = d.of.get(v); if (!x) throw Error(`fig: ${type} ${v}`); w.uint(x.id); return; }
  const one = (x, q) => { if (!x.many) { fwPut(w, x.type, q); return; } w.uint(q.length); if (x.type === 'byte') w.bytes(q); else for (const e of q) fwPut(w, x.type, e); };
  if (d.kind === 1) { for (const x of d.f) one(x, v[x.name]); return; }
  for (const k in v) { if (v[k] === undefined) continue; const x = d.of.get(k); if (!x) throw Error(`fig: ${type}.${k}`); w.uint(x.id); one(x, v[k]); } w.uint(0);
}

// A zstd frame that keeps the bytes as they are: what Figma's files use, without a library to pack it.
function fwZstd(b) {
  const w = new FwBytes(b.length + 64 + (b.length >> 15)); w.u32(0xfd2fb528); w.byte(0xa0); w.u32(b.length);
  for (let p = 0; ;) { const k = Math.min(131072, b.length - p), last = p + k >= b.length, h = k << 3 | (last ? 1 : 0); w.byte(h & 255); w.byte(h >>> 8 & 255); w.byte(h >>> 16); w.bytes(b.subarray(p, p + k)); p += k; if (last) break; }
  return w.done();
}
const fwDeflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());

let fwCrcT = null;
function fwCrc(b) {
  fwCrcT ||= Uint32Array.from({ length: 256 }, (_, i) => { for (let k = 0; k < 8; k++) i = i & 1 ? 0xedb88320 ^ i >>> 1 : i >>> 1; return i; });
  let c = -1; for (let i = 0; i < b.length; i++) c = fwCrcT[(c ^ b[i]) & 255] ^ c >>> 8; return ~c >>> 0;
}
function fwZip(files) { // [[name, bytes]], none of them packed: they already are, or are small
  const w = new FwBytes(files.reduce((s, [, b]) => s + b.length + 200, 100)), list = [], t = new Date(), time = t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1, day = Math.max(0, t.getFullYear() - 1980) << 9 | t.getMonth() + 1 << 5 | t.getDate();
  const head = ({ name, b, crc }) => { w.u16(10); w.u16(0); w.u16(0); w.u16(time); w.u16(day); w.u32(crc); w.u32(b.length); w.u32(b.length); w.u16(name.length); w.u16(0); };
  for (const [n, b] of files) { const x = { name: new TextEncoder().encode(n), b, crc: fwCrc(b), at: w.n }; list.push(x); w.u32(0x04034b50); head(x); w.bytes(x.name); w.bytes(b); }
  const from = w.n; for (const x of list) { w.u32(0x02014b50); w.u16(10); head(x); w.u16(0); w.u16(0); w.u16(0); w.u32(x.b.length ? 0 : 16); w.u32(x.at); w.bytes(x.name); }
  const size = w.n - from; w.u32(0x06054b50); w.u16(0); w.u16(0); w.u16(list.length); w.u16(list.length); w.u32(size); w.u32(from); w.u16(0); return w.done();
}

/* ---------- the records ---------- */

const FW_CUTS = { 100: 'Thin', 200: 'Extra Light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semi Bold', 700: 'Bold', 800: 'Extra Bold', 900: 'Black' };
const FW_FONTS = { '': 'Inter', serif: 'Gelasio', mono: 'Roboto Mono', round: 'Nunito' }; // what comes nearest among the fonts Figma has: Gelasio is as wide as Georgia
function fwFont(n) { // Inter writes “Semi Bold”, most others “SemiBold”, those of Apple “Semibold”
  const family = n.fn || FW_FONTS[n.ff || ''] || 'Inter', cut = FW_CUTS[Math.min(9, Math.max(1, Math.round((n.fw || 400) / 100))) * 100];
  const style = family === 'Inter' ? cut : /^(SF|New York|Avenir|Helvetica|Segoe)/.test(family) ? cut[0] + cut.slice(1).replace(' ', '').toLowerCase() : cut.replace(' ', '');
  return { family, style: n.it ? (style === 'Regular' ? 'Italic' : style + ' Italic') : style, postscript: '' };
}
// Things stand in the order of these words. Never '!' alone at the end, so that something fits before each.
const fwSpot = (i, of) => { let s = ''; for (let k = Math.max(1, Math.ceil(Math.log(of) / Math.log(92) - 1e-9)); k--; i = Math.floor(i / 92)) s = String.fromCharCode(34 + i % 92) + s; return s; };

// The records of these things of the page that is open. pics: address → { hash, w, h }.
function fwRecords(ids, page, pics) {
  const DOC = { sessionID: 0, localID: 0 }, PAGE = { sessionID: 0, localID: 1 }, FLAT = { m00: 1, m01: 0, m02: 0, m10: 0, m11: 1, m12: 0 }, base = { visible: true, opacity: 1, transform: FLAT, strokeWeight: 0, strokeAlign: 'CENTER', strokeJoin: 'BEVEL' }, NEAR = { r: .9607843, g: .9607843, b: .9607843, a: 1 };
  const out = [{ guid: DOC, phase: 'CREATED', type: 'DOCUMENT', name: 'Document', ...base, documentColorProfile: 'SRGB' }, { guid: PAGE, phase: 'CREATED', parentIndex: { guid: DOC, position: '!' }, type: 'CANVAS', name: page, ...base, backgroundOpacity: 1, backgroundColor: NEAR, backgroundEnabled: true, isPageDivider: false },
    { guid: { sessionID: 0, localID: 2 }, phase: 'CREATED', parentIndex: { guid: DOC, position: '~' }, type: 'CANVAS', name: 'Internal Only Canvas', ...base, visible: false, backgroundOpacity: 1, backgroundColor: NEAR, backgroundEnabled: true, internalOnly: true }];
  const blobs = [], had = new Map(); let seq = 0, plain = 0;
  const blob = (key, make) => { let i = had.get(key); if (i === undefined) { i = blobs.length; blobs.push({ bytes: make() }); had.set(key, i); } return i; };
  const put = (type, parent, position, fields) => { const guid = { sessionID: 1, localID: ++seq }; out.push({ guid, phase: 'CREATED', parentIndex: { guid: parent, position }, type, ...fields }); return guid; };

  const geo = (list, rule = 'NONZERO') => { const key = 'g' + dzPathWrite(list, 4); return [{ windingRule: rule, commandsBlob: blob(key, () => { const w = new FwBytes(list.length * 26 + 1); for (const [k, ...v] of list) { w.byte('ZMLQC'.indexOf(k)); for (const q of v) w.f32(q); } return w.done(); }), styleID: 0 }]; };
  const round = (w, h, r, q = 0) => { const a = w - q, b = h - q, k = Math.max(0, Math.min(r - q, (w - q * 2) / 2, (h - q * 2) / 2)); return dzPathRead(k ? `M${q + k} ${q}H${a - k}A${k} ${k} 0 0 1 ${a} ${q + k}V${b - k}A${k} ${k} 0 0 1 ${a - k} ${b}H${q + k}A${k} ${k} 0 0 1 ${q} ${b - k}V${q + k}A${k} ${k} 0 0 1 ${q + k} ${q}Z` : `M${q} ${q}H${a}V${b}H${q}Z`); };
  const oval = (w, h, q = 0) => { const x = w / 2 - q, y = h / 2 - q; return dzPathRead(`M${w - q} ${h / 2}A${x} ${y} 0 0 1 ${w / 2} ${h - q}A${x} ${y} 0 0 1 ${q} ${h / 2}A${x} ${y} 0 0 1 ${w / 2} ${q}A${x} ${y} 0 0 1 ${w - q} ${h / 2}Z`); };
  const back = list => { const p = [], o = []; for (const [k, ...v] of list) if (k !== 'Z') p.push([k, v]); const end = i => p[i][1].slice(-2); o.push(['M', ...end(p.length - 1)]); for (let i = p.length - 1; i > 0; i--) { const [k, v] = p[i]; o.push(k === 'C' ? ['C', v[2], v[3], v[0], v[1], ...end(i - 1)] : ['L', ...end(i - 1)]); } o.push(['Z']); return o; };
  // the line inside a box, as the ring it is; one that is broken into dashes is left to Figma
  const ring = (n, shape) => { const q = n.sw; if (!n.s || !q || n.sd) return undefined; const whole = shape(0); return geo(q * 2 >= Math.min(n.w, n.h) ? whole : [...whole, ...back(shape(q))]); };

  const color = c => ({ r: parseInt(c.slice(1, 3), 16) / 255, g: parseInt(c.slice(3, 5), 16) / 255, b: parseInt(c.slice(5, 7), 16) / 255, a: 1 }), clear = c => c.length === 9 ? parseInt(c.slice(7), 16) / 255 : 1;
  const solid = c => ({ type: 'SOLID', color: color(c), opacity: clear(c), visible: true, blendMode: 'NORMAL' });
  const paint = n => {
    if (!n.f2) return n.f ? [solid(n.f)] : []; const a = (n.fa ?? 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a), l = Math.abs(n.w * dx) + Math.abs(n.h * dy) || 1, m00 = n.w * dx / l, m01 = n.h * dy / l, m10 = -n.w * dy / l, m11 = n.h * dx / l;
    const stop = (c, position) => ({ color: { ...color(c), a: clear(c) }, position }); return [{ type: 'GRADIENT_LINEAR', stops: [stop(n.f || '#ffffff00', 0), stop(n.f2, 1)], transform: { m00, m01, m02: .5 - (m00 + m01) / 2, m10, m11, m12: .5 - (m10 + m11) / 2 }, opacity: 1, visible: true, blendMode: 'NORMAL' }];
  };
  const shade = n => { const s = DZ_SHADOWS[n.sh || 0]; return s ? [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: s[3] }, offset: { x: s[0], y: s[1] }, radius: s[2], visible: true, blendMode: 'NORMAL', spread: 0, showShadowBehindNode: false }] : undefined; };
  const dash = (n, w) => n.sd ? [w * 3, w * 2] : undefined;

  // where a thing stands in what it lies in: o is the corner of that, in the frame the thing counts from
  const stand = (n, o) => { const a = (n.r || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), x = n.x - o.x + n.w / 2, y = n.y - o.y + n.h / 2; return n.r ? { m00: c, m01: -s, m02: x - (c * n.w - s * n.h) / 2, m10: s, m11: c, m12: y - (s * n.w + c * n.h) / 2 } : { ...FLAT, m02: n.x - o.x, m12: n.y - o.y }; };
  const within = (m, x, y) => ({ ...m, m02: m.m02 + m.m00 * x + m.m01 * y, m12: m.m12 + m.m10 * x + m.m11 * y });
  const flow = (n, f) => { // how it behaves in a frame that lays things out
    if (!f) return {}; if (n.abs) return { stackPositioning: 'ABSOLUTE' }; const row = f.lay === 'row', main = row ? n.sx : n.sy, cross = row ? n.sy : n.sx; return n.t === 'group' ? {} : { stackChildPrimaryGrow: main ? 1 : undefined, stackChildAlignSelf: cross ? 'STRETCH' : undefined };
  };
  const common = (n, o, f) => ({ name: dzName(n), visible: !n.hid, locked: n.lock || undefined, opacity: n.o ?? 1, size: { x: n.w, y: n.h }, transform: stand(n, o), effects: shade(n), ...flow(n, f) });
  const lined = (n, fallback) => ({ strokePaints: n.s && n.sw ? [solid(n.s)] : fallback, strokeWeight: n.s && n.sw || 1, dashPattern: n.s && n.sw ? dash(n, n.sw) : undefined });
  const corner = r => r ? { cornerRadius: r, rectangleTopLeftCornerRadius: r, rectangleTopRightCornerRadius: r, rectangleBottomLeftCornerRadius: r, rectangleBottomRightCornerRadius: r } : {};

  // a drawing. list: its commands, m: where its zero stands. What is only a line keeps its open ends.
  function vector(list, m, parent, at, fields, { fill, rule, s, sw, soft, ends, sd }) {
    const b = dzPathBox(list); if (!b) return; list = dzPathMove(list, [1, 0, 0, 1, -b.x, -b.y]); const V = [], E = [], loops = []; let here = 0, first = 0, edges = [];
    const shut = () => { if (edges.length && here === first) loops.push(edges); edges = []; }, near = (i, x, y) => Math.abs(V[i][0] - x) < .002 && Math.abs(V[i][1] - y) < .002, knot = (x, y) => near(first, x, y) && edges.length ? first : V.push([x, y]) - 1;
    const edge = (to, a) => { edges.push(E.length); E.push([here, a[0], a[1], to, a[2], a[3]]); here = to; };
    list.forEach(([k, ...v], i) => {
      if (k === 'M') { shut(); first = here = V.push([v[0], v[1]]) - 1; return; } if (k === 'Z') { if (here !== first) edge(first, [0, 0, 0, 0]); shut(); return; } if (!V.length) return;
      if (!edges.length && list[i - 1]?.[0] === 'Z') first = here; const [x, y] = v.slice(-2), last = !list[i + 1] || 'MZ'.includes(list[i + 1][0]), A = V[here]; if (k === 'L' && near(here, x, y)) return;
      const to = last ? knot(x, y) : V.push([x, y]) - 1; edge(to, k === 'C' ? [v[0] - A[0], v[1] - A[1], v[2] - x, v[3] - y] : [0, 0, 0, 0]);
    }); shut(); if (!E.length) return;
    if (fill && !loops.length) fill = null;
    const heads = ends && [0, V.length - 1].filter((_, i) => i || ends === 2), w = new FwBytes(16 + V.length * 12 + E.length * 32); w.u32(V.length); w.u32(E.length); w.u32(fill ? 1 : 0);
    V.forEach(([x, y], i) => { w.u32(heads?.includes(i) ? 1 : 0); w.f32(x); w.f32(y); }); for (const [a, ax, ay, c, cx, cy] of E) { w.u32(0); w.u32(a); w.f32(ax); w.f32(ay); w.u32(c); w.f32(cx); w.f32(cy); }
    if (fill) { w.u32(rule === 'ODD' ? 0 : 1); w.u32(loops.length); for (const l of loops) { w.u32(l.length); for (const e of l) w.u32(e); } }
    const size = { x: b.w, y: b.h }, net = w.done(), one = s ? [solid(s)] : undefined;
    put('VECTOR', parent, at, { ...fields, size, transform: within(m, b.x, b.y), fillPaints: fill || [], strokePaints: one, strokeWeight: sw || 1, strokeAlign: 'CENTER', strokeCap: soft && !ends ? 'ROUND' : 'NONE', strokeJoin: soft ? 'ROUND' : 'MITER', dashPattern: s && sd ? [sw * 3, sw * 2] : undefined, fillGeometry: fill ? geo(list, rule) : undefined,
      vectorData: { vectorNetworkBlob: blob('n' + net.join(), () => net), normalizedSize: size, styleOverrideTable: ends ? [{ styleID: 1, strokeCap: 'ARROW_EQUILATERAL' }] : undefined } });
  }

  function walk(id, parent, at, o, f) { // f: the frame it lies in, if that lays things out
    const n = dzNode(id); if (!n) return; const m = stand(n, o), all = common(n, o, f);
    if (n.t === 'group') {
      const b = dzBounds([id]), k = dzKids(id); if (!b) return; const z = dzOff(id), c = { x: b.x - z.x, y: b.y - z.y };
      const g = put('FRAME', parent, at, { ...all, size: { x: b.w, y: b.h }, transform: { ...FLAT, m02: c.x - o.x, m12: c.y - o.y }, resizeToFit: true, frameMaskDisabled: true, fillPaints: [], strokeWeight: 1, strokeAlign: 'INSIDE', strokeJoin: 'MITER' }); k.forEach((q, i) => walk(q, g, fwSpot(i, k.length), c, null)); return;
    }
    if (n.t === 'frame') {
      const k = dzKids(id), box = q => round(n.w, n.h, n.rad || 0, q), flat = !paint(n).length && !(n.s && n.sw), lay = n.lay === 'row' || n.lay === 'col' ? n : null; if (n.lay === 'grid') plain++; // a grid keeps its places, not its rule
      const g = put('FRAME', parent, at, { ...all, effects: flat ? undefined : all.effects, ...corner(n.rad), ...lined(n), strokeAlign: 'INSIDE', strokeJoin: 'MITER', fillPaints: paint(n), fillGeometry: geo(box(0)), strokeGeometry: ring(n, box), frameMaskDisabled: !!n.nc, ...stack(n, lay, f) });
      k.forEach((q, i) => walk(q, g, fwSpot(i, k.length), { x: 0, y: 0 }, lay)); return;
    }
    if (n.t === 'text') { words(n, all, parent, at); return; }
    if (n.t === 'line') {
      const sw = n.sw || 2, c = n.s || '#1e1e1e', mid = { ...n, y: n.y + n.h / 2, h: 0 }, place = stand(mid, o); if (n.a) { vector([['M', 0, 0], ['L', n.w, 0]], place, parent, at, all, { s: c, sw, soft: !n.sd, ends: n.a, sd: n.sd }); return; }
      put('LINE', parent, at, { ...all, size: { x: n.w, y: 0 }, transform: place, strokePaints: [solid(c)], strokeWeight: sw, strokeAlign: 'CENTER', strokeCap: n.sd ? 'NONE' : 'ROUND', strokeJoin: 'MITER', dashPattern: dash(n, sw) }); return;
    }
    if (n.t === 'icon') { // a frame as large as the icon, and the drawing in it
      const k = Math.min(n.w, n.h) / 24, d = DZ_ICONS[n.ic]; if (!d) return; const list = dzPathMove(dzPathRead(d), [k, 0, 0, k, (n.w - 24 * k) / 2, (n.h - 24 * k) / 2]);
      const g = put('FRAME', parent, at, { ...all, effects: undefined, fillPaints: [], strokeWeight: 1, strokeAlign: 'INSIDE', strokeJoin: 'MITER', frameMaskDisabled: true, fillGeometry: geo(round(n.w, n.h, 0)) }); vector(list, FLAT, g, fwSpot(0, 1), { name: tr('Çizim'), visible: true, opacity: 1, effects: all.effects }, { s: n.s || '#1e1e1e', sw: (n.sw || 1.8) * k, soft: true }); return;
    }
    if (n.t === 'path') {
      const [kx, ky] = dzPathK(n), list = dzPathMove(dzPathRead(n.d), [kx, 0, 0, ky, 0, 0]), fill = paint(n), line = n.s && n.sw ? { s: n.s, sw: n.sw, soft: n.rc, sd: n.sd } : {}, rule = n.eo ? 'ODD' : 'NONZERO'; if (!fill.length && !line.s) return;
      const closed = []; let open = false; list.forEach((c, i) => { closed.push(c); if (c[0] !== 'Z' && c[0] !== 'M' && (!list[i + 1] || list[i + 1][0] === 'M')) { open = true; closed.push(['Z']); } }); // a colour fills open lines too, in Figma only closed ones
      if (!fill.length || !open) { vector(list, m, parent, at, all, { fill: fill.length ? fill : null, rule, ...line }); return; } if (!line.s) { vector(closed, m, parent, at, all, { fill, rule }); return; }
      const g = put('FRAME', parent, at, { ...all, effects: undefined, resizeToFit: true, frameMaskDisabled: true, fillPaints: [], strokeWeight: 1, strokeAlign: 'INSIDE', strokeJoin: 'MITER' }), part = { name: all.name, visible: true, opacity: 1 }; vector(closed, FLAT, g, fwSpot(0, 2), { ...part, effects: all.effects }, { fill, rule }); vector(list, FLAT, g, fwSpot(1, 2), part, line); return;
    }
    const oval_ = n.t === 'ellipse', box = q => oval_ ? oval(n.w, n.h, q) : round(n.w, n.h, n.rad || 0, q); let fill = paint(n);
    if (n.t === 'image') { const p = pics.get(n.src); if (p) fill = [...fill, { type: 'IMAGE', opacity: 1, visible: true, blendMode: 'NORMAL', image: { hash: p.hash, name: '' }, transform: FLAT, imageScaleMode: n.fit === 'contain' ? 'FIT' : 'FILL', originalImageWidth: p.w, originalImageHeight: p.h }]; else { if (n.src) plain++; if (!fill.length) fill = [solid('#e4e4e7')]; } }
    put(oval_ ? 'ELLIPSE' : 'ROUNDED_RECTANGLE', parent, at, { ...all, ...corner(oval_ ? 0 : n.rad), ...lined(n), strokeAlign: 'INSIDE', strokeJoin: 'MITER', fillPaints: fill, fillGeometry: geo(box(0)), strokeGeometry: ring(n, box), arcData: oval_ ? { startingAngle: 0, endingAngle: 2 * Math.PI, innerRadius: 0 } : undefined });
  }
  function stack(n, lay, f) {
    if (!lay) return {}; const row = n.lay === 'row', wrap = row && n.wr, held = (a, b) => f && !n.abs && n[a] || !n[b]; // what fills its frame is not as large as its content
    const w = wrap || held('sx', 'hw'), h = held('sy', 'hh'), main = row ? w : h, cross = row ? h : w;
    return { stackMode: row ? 'HORIZONTAL' : 'VERTICAL', stackLayoutVersion: 1, bordersTakeSpace: false, stackSpacing: n.gap || 0, stackVerticalPadding: n.pt || 0, stackPaddingRight: n.pr || 0, stackPaddingBottom: n.pb || 0, stackHorizontalPadding: n.pl || 0, stackPrimarySizing: main ? 'FIXED' : undefined, stackCounterSizing: cross ? undefined : 'RESIZE_TO_FIT_WITH_IMPLICIT_SIZE',
      stackPrimaryAlignItems: { center: 'CENTER', end: 'MAX', between: 'SPACE_BETWEEN' }[n.jc], stackCounterAlignItems: { center: 'CENTER', end: 'MAX' }[n.ai], stackWrap: wrap ? 'WRAP' : undefined, stackCounterSpacing: wrap ? n.gr ?? n.gap ?? 0 : undefined };
  }
  function words(n, all, parent, at) {
    const tx = (n.tx || '').replace(/\r/g, ''); if (!tx) return; const tall = !n.aw && !n.d && n.h > dzLines(n).lines.length * dzLH(n) + 1, url = /^(https?:|mailto:|tel:)/.test(n.ln || '') ? n.ln : '';
    put('TEXT', parent, at, { ...all, autoRename: !n.n, fontSize: n.fs || 16, fontName: fwFont(n), lineHeight: { value: n.lh || 1.3, units: 'RAW' }, letterSpacing: { value: n.ls || 0, units: 'PIXELS' }, textAlignHorizontal: { center: 'CENTER', right: 'RIGHT' }[n.al] || 'LEFT', textAlignVertical: { middle: 'CENTER', bottom: 'BOTTOM' }[n.va] || 'TOP', textDecoration: n.ul ? 'UNDERLINE' : undefined,
      textAutoResize: n.aw ? 'WIDTH_AND_HEIGHT' : n.va || tall ? 'NONE' : 'HEIGHT', textData: { characters: tx, lines: tx.split('\n').map(() => ({ lineType: 'PLAIN', styleId: 0, indentationLevel: 0, sourceDirectionality: 'AUTO', listStartOffset: 0, isFirstLineOfList: false })) }, hyperlink: url ? { url } : undefined,
      textUserLayoutVersion: 5, textExplicitLayoutVersion: 1, textBidiVersion: 1, fillPaints: [solid(n.f || '#1e1e1e')], strokeWeight: 1, strokeAlign: 'OUTSIDE', strokeJoin: 'MITER' });
  }
  ids.forEach((id, i) => { const o = dzOff(id); walk(id, PAGE, fwSpot(i, ids.length), { x: -o.x, y: -o.y }, null); });
  return { msg: { type: 'NODE_CHANGES', sessionID: 0, ackID: 0, nodeChanges: out, blobs, nodeChangeOrder: 'GUID' }, plain };
}

/* ---------- the file ---------- */

const FW_VERSION = 101; // of the form of canvas.fig: what Figma's older files carry, and takes from new ones

// Pictures go along as they are; kinds Figma may not know, and very large ones, are drawn anew.
async function fwPictures(ids) {
  const pics = new Map(), files = new Map(); let lost = 0;
  for (const src of new Set(dzAll(ids).map(dzNode).filter(n => n.t === 'image' && n.src).map(n => n.src))) try {
    const im = dzImg(src); await im.decode(); let blob = await (await fetch(src)).blob(), w = im.naturalWidth, h = im.naturalHeight; const k = Math.min(1, 4096 / Math.max(w, h));
    if (k < 1 || !/^image\/(png|jpeg|gif)$/.test(blob.type)) { const cv = document.createElement('canvas'); w = cv.width = Math.max(1, Math.round(w * k)); h = cv.height = Math.max(1, Math.round(h * k)); const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, 0, 0, w, h); blob = await new Promise(ok => cv.toBlob(ok, blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', .95)); }
    const b = new Uint8Array(await blob.arrayBuffer()), hash = new Uint8Array(await crypto.subtle.digest('SHA-1', b)); pics.set(src, { hash, w, h }); files.set(Array.from(hash, v => v.toString(16).padStart(2, '0')).join(''), b);
  } catch (e) { console.warn('fig', src, e); lost++; }
  return { pics, files, lost };
}

// These things of the page that is open as a .fig: { blob, plain, lost }, null when there is nothing to see.
async function fwFile(ids, page) {
  const b = dzSaveBox(ids); if (!b) return null; const { pics, files, lost } = await fwPictures(ids), { msg, plain } = fwRecords(ids, page, pics); if (msg.nodeChanges.length < 4) return null;
  const w = new FwBytes(1 << 20); fwPut(w, 'Message', msg); const form = await fwDeflate(fwFormBytes()), body = fwZstd(w.done()), c = new FwBytes(form.length + body.length + 20); c.bytes(new TextEncoder().encode('fig-kiwi')); c.u32(FW_VERSION); for (const x of [form, body]) { c.u32(x.length); c.bytes(x); }
  const k = Math.min(2, 400 / b.w, 300 / b.h), png = q => new Promise(ok => q.toBlob(ok, 'image/png')); let cv = await dzRender(ids, k, true), small = cv && await png(cv); if (!small) { cv = document.createElement('canvas'); cv.width = cv.height = 1; small = await png(cv); }
  const meta = { client_meta: { background_color: { r: .9607843, g: .9607843, b: .9607843, a: 1 }, thumbnail_size: { width: cv.width, height: cv.height }, render_coordinates: { x: b.x, y: b.y, width: b.w, height: b.h } }, file_name: page, developer_related_links: [], exported_at: new Date().toISOString() };
  const zip = fwZip([['canvas.fig', c.done()], ['thumbnail.png', new Uint8Array(await small.arrayBuffer())], ['meta.json', new TextEncoder().encode(JSON.stringify(meta))], ['images/', new Uint8Array()], ...[...files].map(([n, x]) => ['images/' + n, x])]);
  return { blob: new Blob([zip], { type: 'application/octet-stream' }), plain, lost };
}
