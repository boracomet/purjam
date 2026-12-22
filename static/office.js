/* Word and Excel files, read in the browser: a .docx becomes a document card, an
   .xlsx a table for each sheet. Both are zip files with XML in them, so no
   library is needed. What does not fit or can not be read stays a file card. */
'use strict';

const OFFICE_RX = /\.(docx|xlsx|xlsm|md|markdown)$/i;
const OFFICE_MAX = 60 << 20; // what one file may unpack to

/* ---------- zip ---------- */
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = new Map(); let end = buf.byteLength - 22, left = OFFICE_MAX;
  while (end >= 0 && end > buf.byteLength - 65600 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0 || v.getUint32(end, true) !== 0x06054b50) throw new Error('zip');
  let at = v.getUint32(end + 16, true); const n = v.getUint16(end + 10, true);
  for (let i = 0; i < n && v.getUint32(at, true) === 0x02014b50; i++) {
    const nl = v.getUint16(at + 28, true), name = new TextDecoder().decode(u8.subarray(at + 46, at + 46 + nl));
    files.set(name, { how: v.getUint16(at + 10, true), size: v.getUint32(at + 20, true), at: v.getUint32(at + 42, true) });
    at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  return { has: name => files.has(name), async text(name) {
    const f = files.get(name); if (!f) return '';
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), raw = u8.subarray(from, from + f.size);
    if (f.how === 0) return new TextDecoder().decode(raw);
    if (f.how !== 8) throw new Error('zip');
    const rd = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = [];
    for (;;) { const { done, value } = await rd.read(); if (done) break; left -= value.length; if (left < 0) { rd.cancel(); throw new Error('size'); } parts.push(value); }
    return new Blob(parts).text();
  } };
}
const xml = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.getElementsByTagName('parsererror').length) throw new Error('xml'); return d; };
const tags = (el, name) => el ? [...el.getElementsByTagNameNS('*', name)] : [];
const kid = (el, name) => el ? [...el.children].find(k => k.localName === name) : null;
const att = (el, name) => el ? el.getAttribute(name) ?? [...el.attributes].find(a => a.localName === name)?.value ?? '' : '';

/* ---------- Word ---------- */
async function readDocx(buf) {
  const z = await unzip(buf), doc = xml(await z.text('word/document.xml')), nums = {}, heads = {}; let cut = false;
  if (z.has('word/numbering.xml')) { // bullets or numbers
    const d = xml(await z.text('word/numbering.xml')), kinds = {};
    for (const a of tags(d, 'abstractNum')) kinds[att(a, 'abstractNumId')] = att(tags(a, 'numFmt')[0], 'val') === 'bullet' ? 'ul' : 'ol';
    for (const n of tags(d, 'num')) nums[att(n, 'numId')] = kinds[att(kid(n, 'abstractNumId'), 'val')] || 'ul';
  }
  if (z.has('word/styles.xml')) for (const s of tags(xml(await z.text('word/styles.xml')), 'style')) { // a heading's id differs by language, its outline level does not
    const name = att(kid(s, 'name'), 'val').toLowerCase(), lvl = tags(s, 'outlineLvl')[0], m = name.match(/^heading (\d)/);
    if (name === 'title') heads[att(s, 'styleId')] = 1; else if (m) heads[att(s, 'styleId')] = +m[1]; else if (lvl && +att(lvl, 'val') < 9) heads[att(s, 'styleId')] = +att(lvl, 'val') + 1; else if (/quote/.test(name)) heads[att(s, 'styleId')] = 'q';
  }
  const words = p => { let t = ''; const walk = el => { for (const k of el.children) { const n = k.localName; if (n === 't') t += k.textContent; else if (n === 'tab') t += '\t'; else if (n === 'br' || n === 'cr') t += '\n'; else if (!['pPr', 'rPr', 'del', 'instrText', 'drawing', 'pict', 'Fallback'].includes(n)) walk(k); } }; walk(p); return t; };
  const out = [], push = b => { if (out.length < 400) out.push(b); else cut = true; };
  const walk = body => { for (const el of body.children) {
    if (el.localName === 'p') {
      const pr = kid(el, 'pPr'), h = heads[att(kid(pr, 'pStyle'), 'val')], num = att(kid(kid(pr, 'numPr'), 'numId'), 'val'), t = words(el).replace(/\s+$/, '');
      if (t.length > 4000) cut = true;
      if (tags(el, 'drawing').length || tags(el, 'pict').length) cut = true; // pictures are left out
      if (!t) { if (out.length && out.at(-1).t !== 'p' || out.at(-1)?.text) push({ t: 'p', text: '' }); continue; }
      const typed = !h && !num && t.match(/^\t?(?:([•·▪◦‣])|\d{1,3}[.)]?)\t(.+)/s); if (typed) { push({ t: typed[1] ? 'ul' : 'ol', text: typed[2].slice(0, 4000) }); continue; } // a list written out by hand
      push({ t: h === 'q' ? 'quote' : h ? 'h' + Math.min(3, h) : num && num !== '0' ? nums[num] || 'ul' : 'p', text: t.slice(0, 4000) });
    } else if (el.localName === 'tbl') {
      const rows = [...el.children].filter(r => r.localName === 'tr').map(r => [...r.children].filter(c => c.localName === 'tc').map(c => [...c.children].filter(p => p.localName === 'p').map(words).join('\n').trim().slice(0, 300)));
      const w = Math.max(1, ...rows.map(r => r.length)); if (rows.length > SHEET_ROWS || w > SHEET_COLS) cut = true;
      if (rows.length) push({ t: 'table', rows: rows.slice(0, SHEET_ROWS).map(r => Array.from({ length: Math.min(w, SHEET_COLS) }, (_, i) => r[i] || '')) });
    } else if (el.localName === 'sdt') { const c = kid(el, 'sdtContent'); if (c) walk(c); }
  } };
  walk(tags(doc, 'body')[0]);
  while (out.length && out.at(-1).t === 'p' && !out.at(-1).text) out.pop();
  return { blocks: out, cut };
}

/* ---------- Excel ---------- */
const colOf = ref => { let n = 0; for (const ch of String(ref).match(/^[A-Z]+/)?.[0] || 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
async function readXlsx(buf) {
  const z = await unzip(buf), book = xml(await z.text('xl/workbook.xml')), rels = {}, shared = [], looks = []; let cut = false;
  for (const r of tags(xml(await z.text('xl/_rels/workbook.xml.rels')), 'Relationship')) rels[att(r, 'Id')] = att(r, 'Target').replace(/^\/?(xl\/)?/, 'xl/');
  if (z.has('xl/sharedStrings.xml')) for (const s of tags(xml(await z.text('xl/sharedStrings.xml')), 'si')) shared.push(tags(s, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join(''));
  if (z.has('xl/styles.xml')) { // which cells are dates or percentages
    const d = xml(await z.text('xl/styles.xml')), own = {};
    for (const f of tags(d, 'numFmt')) own[att(f, 'numFmtId')] = att(f, 'formatCode').replace(/"[^"]*"|\[[^\]]*\]|\\./g, '');
    for (const x of tags(tags(d, 'cellXfs')[0], 'xf')) {
      const id = +att(x, 'numFmtId'), f = own[id] || '';
      looks.push(f ? /[ymd]/i.test(f) ? (/h/i.test(f) ? 'dt' : 'd') : /h/i.test(f) ? 't' : f.includes('%') ? '%' : '' : id >= 14 && id <= 17 ? 'd' : id >= 18 && id <= 21 || id >= 45 && id <= 47 ? 't' : id === 22 ? 'dt' : id === 9 || id === 10 ? '%' : '');
    }
  }
  const base = att(tags(book, 'workbookPr')[0], 'date1904') === '1' ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const num = (raw, look) => {
    const n = Number(raw); if (raw === '' || !Number.isFinite(n)) return raw;
    if (look === '%') return (n * 100).toLocaleString(LOCALE, { maximumFractionDigits: 2 }) + '%';
    if (look) { const d = new Date(base + Math.round(n * 86400) * 1000), o = { timeZone: 'UTC' }; if (look !== 't') Object.assign(o, { day: '2-digit', month: '2-digit', year: 'numeric' }); if (look !== 'd') Object.assign(o, { hour: '2-digit', minute: '2-digit' }); return look === 't' ? d.toLocaleTimeString(LOCALE, o) : d.toLocaleString(LOCALE, o); }
    return Number.isInteger(n) ? String(n) : n.toLocaleString(LOCALE, { maximumFractionDigits: 6, useGrouping: false });
  };
  const sheets = [];
  for (const s of tags(book, 'sheet')) {
    if (['hidden', 'veryHidden'].includes(att(s, 'state'))) continue;
    if (sheets.length >= 6) { cut = true; break; }
    const file = rels[att(s, 'id')]; if (!file || !z.has(file) || !/worksheets/.test(file)) continue;
    const rows = [];
    for (const r of tags(xml(await z.text(file)), 'row')) {
      const i = (+att(r, 'r') || rows.length + 1) - 1, row = [];
      for (const c of r.children) {
        if (c.localName !== 'c') continue;
        const t = att(c, 't'), v = kid(c, 'v')?.textContent ?? '', j = att(c, 'r') ? colOf(att(c, 'r')) : row.length;
        const text = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('') : t === 'b' ? (v === '1' ? '✓' : '✗') : t === 'str' || t === 'e' ? v : num(v, looks[+att(c, 's') || 0]);
        if (!text) continue;
        if (i >= SHEET_ROWS || j >= SHEET_COLS || text.length > 300) cut = true;
        if (j < SHEET_COLS) row[j] = text.slice(0, 300);
      }
      if (i < SHEET_ROWS && row.length) rows[i] = row;
    }
    const all = Array.from(rows, r => r || []), w = Math.max(0, ...all.map(r => r.length));
    if (w) sheets.push({ name: att(s, 'name'), rows: all.map(r => Array.from({ length: w }, (_, i) => r[i] || '')) });
  }
  return { sheets, cut };
}

/* ---------- onto the canvas ---------- */
// true when it is there, false when it should stay a file
async function openOffice(f, at, near = viewCenter()) {
  const name = f.name.replace(/\.[^.]+$/, '').slice(0, 48); let cards = [], cut = false;
  if (/\.(md|markdown)$/i.test(f.name)) cards = [{ id: 'd', kind: 'doc', title: name, x: 0, y: 0, blocks: parseMD(await f.text()) }];
  else {
    const buf = await f.arrayBuffer();
    if (/docx$/i.test(f.name)) { const d = await readDocx(buf); cut = d.cut; if (d.blocks.length) cards = [{ id: 'd', kind: 'doc', title: name, x: 0, y: 0, blocks: d.blocks }]; }
    else { const x = await readXlsx(buf); cut = x.cut; let left = 0; for (const [i, s] of x.sheets.entries()) { cards.push({ id: 't' + i, kind: 'table', title: x.sheets.length > 1 ? s.name : name, x: left, y: 0, blocks: [{ t: 'table', rows: s.rows }] }); left += s.rows[0].length * 130 + 80; } }
  }
  if (!cards.length || JSON.stringify(cards).length > 9e5) return false; // more than one message may carry
  if (at) lastPt = { x: S.view.x + at.x * S.view.z, y: S.view.y + at.y * S.view.z };
  pasteCards(cards, [], at ? undefined : near);
  if (cut) toast('Sığmayan kısımlar ve resimler alınmadı; asıl dosya da eklendi');
  return !cut;
}
const _addFilesO = addFiles;
addFiles = async function (files, at) {
  const rest = []; let spot = at; if (S.locked || !S.board) return;
  for (const f of files) {
    if (!OFFICE_RX.test(f.name)) { rest.push(f); continue; }
    let whole = false; try { whole = await openOffice(f, spot); spot &&= { x: spot.x + 420, y: spot.y }; } catch { /* not what its name says, or an old browser */ }
    if (!whole) rest.push(f);
  }
  if (rest.length) return _addFilesO(rest, at);
};
const canOpenFile = c => c?.kind === 'file' && canEditHere() && (OFFICE_RX.test(c.title) || /\.pdf$/i.test(c.file));
async function openFileCard(c) {
  const r = rectOf(c);
  if (/\.pdf$/i.test(c.file)) { const p = roomFor(480, 654, { x: r.x + r.w + 280, y: r.y + 327 }); send({ type: 'pdf', image: c.file, name: c.title.replace(/\.pdf$/i, ''), size: c.size, x: Math.round(p.x - 240), y: Math.round(p.y - 327), w: 480, h: 654 }); return; }
  toast('Dosya açılıyor…');
  try {
    const b = await (await fetch(c.file + '?dl=1')).blob(), before = S.board.cards.length;
    await openOffice(new File([b], c.title), null, { x: r.x + r.w + 300, y: r.y + 200 });
    setTimeout(() => { if (S.board.cards.length === before) toast('Bu dosya canvasta açılamadı'); }, 3000);
  } catch { toast('Bu dosya canvasta açılamadı'); }
}
