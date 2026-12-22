'use strict';
/* Reading a .fig file (a design saved out of Figma) in the browser. Fetched only when someone
   opens one, see dzOpenFig in designopen.js; designfig.js makes design nodes of what is read here.

   The file is a zip: canvas.fig and the pictures. canvas.fig is "fig-kiwi", a version and two
   packed pieces: the shape of the data (a Kiwi schema, so nothing about it has to be guessed)
   and the data itself, packed with deflate or Zstandard. */

const FG_MOST = 400 << 20; // unpacked; more than this is not opened

/* ---------- zip ---------- */

function fgZip(b) { // name → what gives its bytes
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = new Map(), u32 = i => v.getUint32(i, true), u16 = i => v.getUint16(i, true), u64 = i => u32(i) + u32(i + 4) * 2 ** 32;
  let e = b.length - 22; while (e >= 0 && u32(e) !== 0x06054b50) e--; if (e < 0) throw Error('zip');
  let n = u16(e + 10), p = u32(e + 16); if (p === 0xffffffff || n === 0xffff) { const l = u32(e - 20) === 0x07064b50 ? u64(e - 12) : 0; n = u64(l + 32); p = u64(l + 48); }
  for (let i = 0; i < n && u32(p) === 0x02014b50; i++) {
    const how = u16(p + 10), nl = u16(p + 28), xl = u16(p + 30), cl = u16(p + 32), name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl)); let size = u32(p + 20), full = u32(p + 24), at = u32(p + 42);
    for (let x = p + 46 + nl, end = x + xl; x + 4 <= end; x += 4 + u16(x + 2)) if (u16(x) === 1) { let q = x + 4; if (full === 0xffffffff) q += 8; if (size === 0xffffffff) { size = u64(q); q += 8; } if (at === 0xffffffff) at = u64(q); }
    out.set(name, async () => { const s = at + 30 + u16(at + 26) + u16(at + 28), d = b.subarray(s, s + size); if (how === 0) return d; if (how === 8) return fgInflate(d); throw Error('zip'); });
    p += 46 + nl + xl + cl;
  }
  return out;
}
async function fgInflate(d) {
  const r = new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > FG_MOST) { r.cancel(); throw Error('big'); } parts.push(value); }
  const out = new Uint8Array(n); let i = 0; for (const x of parts) { out.set(x, i); i += x.length; } return out;
}

/* ---------- Zstandard (RFC 8878) ---------- */

const fgBack = (b, s, e) => { // bits read from the end towards the start
  if (!b[e - 1]) throw Error('zstd'); let pos = (e - s) * 8 - 8 + 31 - Math.clz32(b[e - 1]); const at = i => i < s ? 0 : b[i];
  const read = n => { if (!n) return 0; if (n > 24) { const hi = read(n - 16); return hi * 65536 + read(16); } pos -= n; const i = s + (pos >> 3), k = pos & 7; return ((at(i) | at(i + 1) << 8 | at(i + 2) << 16 | at(i + 3) << 24) >>> k) & ((1 << n) - 1); };
  return { read, get left() { return pos; }, back(n) { pos += n; } };
};
function fgCounts(b, p, most) { // how often each symbol comes, as the file writes it down
  let bit = p * 8; const peek = n => ((b[bit >> 3] | b[(bit >> 3) + 1] << 8 | b[(bit >> 3) + 2] << 16 | b[(bit >> 3) + 3] << 24) >>> (bit & 7)) & ((1 << n) - 1), take = n => { const v = peek(n); bit += n; return v; };
  const al = take(4) + 5, list = []; if (al > most) throw Error('zstd'); let left = 1 << al;
  while (left > 0 && list.length < 256) {
    const n = 32 - Math.clz32(left + 1), low = (1 << (n - 1)) - 1, edge = (1 << n) - 2 - left; let v = take(n); if ((v & low) < edge) { bit--; v &= low; } else if (v > low) v -= edge;
    left -= Math.abs(v - 1); list.push(v - 1); if (v === 1) for (let r = 3; r === 3;) { r = take(2); for (let i = 0; i < r; i++) list.push(0); }
  }
  if (left) throw Error('zstd'); return { al, list, end: (bit + 7) >> 3 };
}
function fgFse(al, list) {
  const size = 1 << al, sym = new Uint8Array(size), nb = new Uint8Array(size), base = new Uint16Array(size), next = []; let high = size, pos = 0;
  list.forEach((c, s) => { next[s] = c < 0 ? 1 : c; if (c < 0) sym[--high] = s; });
  const step = (size >> 1) + (size >> 3) + 3; list.forEach((c, s) => { for (let i = 0; i < c; i++) { sym[pos] = s; do pos = (pos + step) & (size - 1); while (pos >= high); } });
  for (let i = 0; i < size; i++) { const n = next[sym[i]]++, k = al - 31 + Math.clz32(n); nb[i] = k; base[i] = (n << k) - size; }
  return { al, sym, nb, base };
}
function fgHuff(b, p) { // the tree of the literals
  const head = b[p++], w = [];
  if (head >= 128) { const n = head - 127; for (let i = 0; i < n; i++) w.push(i & 1 ? b[p + (i >> 1)] & 15 : b[p + (i >> 1)] >> 4); p += (n + 1) >> 1; }
  else {
    const c = fgCounts(b, p, 6), t = fgFse(c.al, c.list), r = fgBack(b, c.end, p + head); let x = r.read(t.al), y = r.read(t.al);
    for (;;) { w.push(t.sym[x]); x = t.base[x] + r.read(t.nb[x]); if (r.left < 0) { w.push(t.sym[y]); break; } w.push(t.sym[y]); y = t.base[y] + r.read(t.nb[y]); if (r.left < 0) { w.push(t.sym[x]); break; } if (w.length > 255) throw Error('zstd'); }
    p += head;
  }
  let sum = 0; for (const x of w) if (x) sum += 1 << (x - 1); const log = 32 - Math.clz32(sum), rest = (1 << log) - sum; if (!sum || log > 12) throw Error('zstd'); w.push(32 - Math.clz32(rest));
  const sym = new Uint8Array(1 << log), nb = new Uint8Array(1 << log); let at = 0; for (let k = 1; k <= log; k++) w.forEach((x, s) => { if (x === k) { sym.fill(s, at, at + (1 << (k - 1))); nb.fill(log + 1 - k, at, at + (1 << (k - 1))); at += 1 << (k - 1); } });
  return { log, sym, nb, end: p };
}
const FG_LL = [[], []], FG_ML = [[], []]; // what the codes of a length stand for: from here on, and this many bits more
for (let i = 0; i < 36; i++) { const x = i < 16 ? 0 : [1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16][i - 16]; FG_LL[1].push(x); FG_LL[0].push(i ? FG_LL[0][i - 1] + 2 ** FG_LL[1][i - 1] : 0); }
for (let i = 0; i < 53; i++) { const x = i < 32 ? 0 : [1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16][i - 32]; FG_ML[1].push(x); FG_ML[0].push(i ? FG_ML[0][i - 1] + 2 ** FG_ML[1][i - 1] : 3); }
const FG_FSE0 = [[6, [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1]], [5, [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1]], [6, [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1]]];

function fgZstd(b) {
  let out = new Uint8Array(Math.min(FG_MOST, Math.max(1 << 16, b.length * 4))), n = 0, p = 0;
  const room = k => { if (n + k <= out.length) return; if (n + k > FG_MOST) throw Error('big'); const o = new Uint8Array(Math.min(FG_MOST, Math.max(n + k, out.length * 2))); o.set(out.subarray(0, n)); out = o; };
  while (p + 4 <= b.length) {
    const magic = (b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0; p += 4;
    if (magic >>> 4 === 0x184d2a5) { p += 4 + ((b[p] | b[p + 1] << 8 | b[p + 2] << 16 | b[p + 3] << 24) >>> 0); continue; } if (magic !== 0xfd2fb528) throw Error('zstd');
    const d = b[p++], one = d >> 5 & 1; if (!one) p++; if (d & 3) p += [0, 1, 2, 4][d & 3]; // which dictionary: none is ever used here
    p += [one, 2, 4, 8][d >> 6]; const rep = [1, 4, 8], tables = [null, null, null], first = n; let huff = null;
    for (let last = 0; !last;) {
      const h = b[p] | b[p + 1] << 8 | b[p + 2] << 16, type = h >> 1 & 3, size = h >> 3; last = h & 1; p += 3; if (p > b.length || type === 3) throw Error('zstd');
      if (type === 0) { room(size); out.set(b.subarray(p, p + size), n); n += size; p += size; continue; } if (type === 1) { room(size); out.fill(b[p++], n, n + size); n += size; continue; }
      const end = p + size; if (end > b.length) throw Error('zstd');
      // the bytes that are written out
      const kind = b[p] & 3, form = b[p] >> 2 & 3; let lit, count;
      if (kind < 2) { if (!(form & 1)) count = b[p++] >> 3; else if (form === 1) { count = (b[p] | b[p + 1] << 8) >> 4; p += 2; } else { count = (b[p] | b[p + 1] << 8 | b[p + 2] << 16) >> 4; p += 3; } if (kind === 0) { lit = b.subarray(p, p + count); p += count; } else lit = new Uint8Array(count).fill(b[p++]); }
      else {
        const k = [10, 10, 14, 18][form], head = b[p] + b[p + 1] * 2 ** 8 + b[p + 2] * 2 ** 16 + (form > 1 ? b[p + 3] * 2 ** 24 : 0) + (form > 2 ? b[p + 4] * 2 ** 32 : 0), all = Math.floor(head / 16); count = all % 2 ** k; const packed = Math.floor(all / 2 ** k) % 2 ** k; p += [3, 3, 4, 5][form]; const stop = p + packed;
        if (kind === 2) { huff = fgHuff(b, p); p = huff.end; } if (!huff) throw Error('zstd'); lit = new Uint8Array(count);
        const { log, sym, nb } = huff, run = (s, e, i, to) => { const r = fgBack(b, s, e); while (i < to) { const v = r.read(log); lit[i++] = sym[v]; r.back(log - nb[v]); } };
        if (!form) run(p, stop, 0, count); else { const part = (count + 3) >> 2; let s = p + 6; for (let i = 0; i < 4; i++) { const e = i < 3 ? s + (b[p + i * 2] | b[p + i * 2 + 1] << 8) : stop; run(s, e, part * i, i < 3 ? part * (i + 1) : count); s = e; } } p = stop;
      }
      // and where to copy the rest from
      let seqs = b[p++]; if (seqs > 127) { if (seqs < 255) seqs = ((seqs - 128) << 8) + b[p++]; else { seqs = b[p] + (b[p + 1] << 8) + 0x7f00; p += 2; } } let from = 0;
      if (seqs) {
        const how = b[p++]; [how >> 6, how >> 4 & 3, how >> 2 & 3].forEach((m, i) => { if (m === 0) tables[i] = fgFse(...FG_FSE0[i]); else if (m === 1) tables[i] = { al: 0, sym: [b[p++]], nb: [0], base: [0] }; else if (m === 2) { const c = fgCounts(b, p, [9, 8, 9][i]); p = c.end; tables[i] = fgFse(c.al, c.list); } else if (!tables[i]) throw Error('zstd'); });
        const [L, O, M] = tables, r = fgBack(b, p, end); let l = r.read(L.al), o = r.read(O.al), m = r.read(M.al);
        for (let i = 0; i < seqs; i++) {
          const oc = O.sym[o], far = 2 ** oc + r.read(oc), mc = M.sym[m], len = FG_ML[0][mc] + r.read(FG_ML[1][mc]), lc = L.sym[l], own = FG_LL[0][lc] + r.read(FG_LL[1][lc]); let off;
          if (far > 3) { off = far - 3; rep[2] = rep[1]; rep[1] = rep[0]; rep[0] = off; } else { const k = far - 1 + (own ? 0 : 1); off = k === 3 ? rep[0] - 1 : rep[k]; if (k > 1) rep[2] = rep[1]; if (k) { rep[1] = rep[0]; rep[0] = off; } }
          room(own + len); if (own) { out.set(lit.subarray(from, from + own), n); from += own; n += own; } if (!(off > 0) || off > n - first) throw Error('zstd');
          if (off >= len) out.copyWithin(n, n - off, n - off + len); else for (let k = 0; k < len; k++) out[n + k] = out[n + k - off]; n += len;
          if (i < seqs - 1) { l = L.base[l] + r.read(L.nb[l]); m = M.base[m] + r.read(M.nb[m]); o = O.base[o] + r.read(O.nb[o]); }
        }
      }
      if (from < lit.length) { room(lit.length - from); out.set(lit.subarray(from), n); n += lit.length - from; } p = end;
    }
    if (d & 4) p += 4;
  }
  return out.subarray(0, n);
}

/* ---------- Kiwi ---------- */

function fgKiwi(shape, data) { // the data as plain objects, by its own schema
  const f32 = new Float32Array(1), i32 = new Uint32Array(f32.buffer), text = new TextDecoder(); let b, p;
  const byte = () => { if (p >= b.length) throw Error('kiwi'); return b[p++]; }, uint = () => { let v = 0, s = 0, c; do { c = byte(); v |= (c & 127) << s; s += 7; } while (c & 128 && s < 35); return v >>> 0; }, int = () => { const v = uint(); return v & 1 ? ~(v >>> 1) : v >>> 1; };
  const long = () => { let v = 0, k = 1, c; for (let i = 0; i < 9; i++) { c = byte(); if (i === 8) return v + c * k; v += (c & 127) * k; k *= 128; if (!(c & 128)) return v; } return v; };
  const float = () => { const c = byte(); if (!c) return 0; const v = (c | b[p] << 8 | b[p + 1] << 16 | b[p + 2] << 24) >>> 0; p += 3; i32[0] = (v << 23) | (v >>> 9); return f32[0]; };
  const str = () => { const s = p; while (byte()); return text.decode(b.subarray(s, p - 1)); }, plain = [null, () => !!byte(), byte, int, uint, float, str, long, long];
  b = shape; p = 0; const defs = [];
  for (let i = uint(); i > 0; i--) { const name = str(), kind = byte(), fields = []; for (let k = uint(); k > 0; k--) fields.push({ name: str(), type: int(), many: !!(byte() & 1), id: uint() }); defs.push({ name, kind, fields, by: new Map(fields.map(f => [f.id, f])) }); }
  const one = t => {
    if (t < 0) return plain[-t](); const d = defs[t], o = {};
    if (d.kind === 0) { const v = uint(); return d.by.get(v)?.name ?? v; } if (d.kind === 1) { for (const f of d.fields) o[f.name] = field(f); return o; }
    for (let id; (id = uint());) { const f = d.by.get(id); if (!f) throw Error('kiwi'); o[f.name] = field(f); } return o;
  };
  const field = f => { if (!f.many) return one(f.type); const n = uint(); if (n > b.length - p) throw Error('kiwi'); if (f.type === -2) { const v = b.subarray(p, p + n); p += n; return v; } const list = []; for (let i = 0; i < n; i++) list.push(one(f.type)); return list; };
  b = data; p = 0; return one(defs.findIndex(d => d.name === 'Message'));
}

/* ---------- the file ---------- */

// { msg, pics: name → what gives its bytes, name }
async function fgFile(buf) {
  let b = new Uint8Array(buf), pics = new Map(), name = '';
  if (b[0] === 80 && b[1] === 75) { // PK: a zip
    const zip = fgZip(b), main = zip.get('canvas.fig'); if (!main) throw Error('zip'); try { name = JSON.parse(new TextDecoder().decode(await zip.get('meta.json')())).file_name || ''; } catch { }
    for (const [k, v] of zip) if (k.startsWith('images/') && k.length > 7) pics.set(k.slice(7).replace(/\.\w+$/, ''), v); b = await main();
  }
  if (!/^fig-/.test(String.fromCharCode(...b.subarray(0, 8)))) throw Error('fig');
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), parts = []; for (let p = 12; p + 4 <= b.length && parts.length < 2;) { const n = v.getUint32(p, true), d = b.subarray(p + 4, p + 4 + n); parts.push(d[0] === 0x28 && d[1] === 0xb5 && d[2] === 0x2f && d[3] === 0xfd ? fgZstd(d) : await fgInflate(d)); p += 4 + n; }
  if (parts.length < 2) throw Error('fig'); return { msg: fgKiwi(parts[0], parts[1]), pics, name };
}
