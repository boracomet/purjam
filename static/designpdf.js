'use strict';
/* Design pages: frames as one PDF, made here in the browser without a library. Each page is the
   picture of a frame, so it looks as it does on the screen, and over it lie the same texts unseen:
   the file can be searched, copied from and read aloud. Links stay links. */

const dzTopFrames = () => dzKids('').filter(id => dzNode(id).t === 'frame' && !dzNode(id).hid);
const dzReading = ids => inRows(ids.map(id => ({ id, ...dzRect(id) }))).map(r => r.id);
// What each page shows: the frames chosen, all of them where nothing is, or the parts chosen as one page.
function dzPdfLots(ids = [...DZ.sel]) {
  ids = ids.filter(id => dzNode(id) && !dzNode(id).hid);
  if (!ids.length) ids = dzTopFrames();
  return ids.length && ids.every(id => dzIsFrameTop(dzNode(id))) ? dzReading(ids).map(id => [id]) : ids.length ? [dzOrder(ids)] : [];
}

// The texts and links of a page, each with where it stands: [a b c d e f], y down.
function dzPdfOver(ids, b) {
  const texts = [], links = [];
  const walk = (list, m) => { for (const id of list) {
    const n = dzNode(id); if (n.hid) continue; if (n.t === 'group') { walk(dzKids(id), m); continue; }
    let k = m.translate(n.x, n.y); if (n.r) k = k.translate(n.w / 2, n.h / 2).rotate(n.r).translate(-n.w / 2, -n.h / 2);
    if (n.t === 'text') {
      const { lines } = dzLines(n), lh = dzLH(n), fs = n.fs || 16, top = n.va === 'bottom' ? n.h - lines.length * lh : n.va === 'middle' ? (n.h - lines.length * lh) / 2 : 0; dzSetFont(dzMeasure, n);
      lines.forEach((l, i) => { if (!l.trim()) return; const w = dzMeasure.measureText(l).width, p = k.translate(n.al === 'center' ? (n.w - w) / 2 : n.al === 'right' ? n.w - w : 0, top + i * lh + lh / 2 + fs * .35); if (w > 0) texts.push({ m: [p.a, p.b, p.c, p.d, p.e, p.f], fs, w, tx: l }); });
    }
    if (/^(https?:|mailto:|tel:)/.test(n.ln || '')) { const c = [[0, 0], [n.w, 0], [0, n.h], [n.w, n.h]].map(([x, y]) => k.transformPoint(new DOMPoint(x, y))), xs = c.map(p => p.x), ys = c.map(p => p.y); links.push({ x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys), url: n.ln }); }
    if (n.t === 'frame') walk(dzKids(id), k);
  } };
  for (const id of ids) { const o = dzOff(id); walk([id], new DOMMatrix().translate(o.x - b.x, o.y - b.y)); }
  return { texts, links };
}

// pages: [{ w, h, jpg, iw, ih, texts, links }], sizes in design pixels
function dzPdfMake(pages, title) {
  const enc = new TextEncoder(), parts = [], at = [], N = v => String(+v.toFixed(3)), hex = s => { let h = ''; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i).toString(16).padStart(4, '0'); return `<${h}>`; };
  let size = 0; const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (id, dict, stream) => { at[id] = size; put(`${id} 0 obj\n`); if (stream === undefined) put(dict); else { const b = typeof stream === 'string' ? enc.encode(stream) : stream; put(`<<${dict}/Length ${b.length}>>\nstream\n`); put(b); put('\nendstream'); } put('\nendobj\n'); };
  let next = 8; const kids = [];
  // Every letter used gets a number in the unseen font: its own, or for an emoji, too far up for that, one nobody uses.
  const used = new Map(), codes = s => Array.from(s, ch => { let to = used.get(ch); if (!to) used.set(ch, to = ch.length < 2 ? ch : String.fromCharCode(0xd800 + used.size % 2048)); return to; }).join('');
  put('%PDF-1.7\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
  for (const p of pages) {
    const pt = Math.min(.75, 14400 / Math.max(p.w, p.h)), page = next++, body = next++, pic = next++, W = p.w * pt, H = p.h * pt, notes = []; // 96 pixels are 72 points; no page is longer than 14400
    for (const l of p.links) { const id = next++; notes.push(id + ' 0 R'); obj(id, `<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[${[l.x * pt, H - l.y2 * pt, l.x2 * pt, H - l.y * pt].map(N).join(' ')}]/A<</S/URI/URI(${encodeURI(l.url).replace(/%25/g, '%').replace(/[\\()]/g, '\\$&')})>>>>`); }
    obj(pic, `/Type/XObject/Subtype/Image/Width ${p.iw}/Height ${p.ih}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode`, p.jpg);
    // every letter of the unseen font is half as wide as it is high; Tz stretches a line to its real width
    const text = p.texts.map(t => { const [a, b, c, d, e, f] = t.m, tx = codes(t.tx); return `/F ${N(t.fs * pt)} Tf ${N(t.w / (tx.length * t.fs * .5) * 100)} Tz ${[a, -b, -c, d, e * pt, H - f * pt].map(N).join(' ')} Tm ${hex(tx)} Tj`; });
    obj(body, '', `q ${N(W)} 0 0 ${N(H)} 0 0 cm /I Do Q\nBT 3 Tr\n${text.join('\n')}\nET`);
    obj(page, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${N(W)} ${N(H)}]/Contents ${body} 0 R/Resources<</XObject<</I ${pic} 0 R>>/Font<</F 3 0 R>>>>${notes.length ? `/Annots[${notes.join(' ')}]` : ''}>>`);
    kids.push(page + ' 0 R');
  }
  obj(1, '<</Type/Catalog/Pages 2 0 R/PageLayout/SinglePage/ViewerPreferences<</DisplayDocTitle true>>>>');
  obj(2, `<</Type/Pages/Count ${kids.length}/Kids[${kids.join(' ')}]>>`);
  obj(3, '<</Type/Font/Subtype/Type0/BaseFont/Unseen/Encoding/Identity-H/DescendantFonts[4 0 R]/ToUnicode 6 0 R>>');
  obj(4, '<</Type/Font/Subtype/CIDFontType2/BaseFont/Unseen/CIDSystemInfo<</Registry(Adobe)/Ordering(Identity)/Supplement 0>>/DW 500/FontDescriptor 5 0 R>>');
  obj(5, '<</Type/FontDescriptor/FontName/Unseen/Flags 4/FontBBox[0 -200 500 800]/ItalicAngle 0/Ascent 800/Descent -200/CapHeight 700/StemV 80>>');
  const pairs = [...used], map = []; while (pairs.length) { const some = pairs.splice(0, 100); map.push(`${some.length} beginbfchar\n${some.map(([ch, to]) => hex(to) + ' ' + hex(ch)).join('\n')}\nendbfchar\n`); }
  obj(6, '', '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CMapName /U def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n' + map.join('') + 'endcmap\nend\nend');
  obj(7, `<</Title${hex('\ufeff' + title)}/Producer(PurJam)>>`);
  const xref = size;
  put(`xref\n0 ${next}\n0000000000 65535 f \n`); for (let i = 1; i < next; i++) put(String(at[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<</Size ${next}/Root 1 0 R/Info 7 0 R>>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// small: sharp on a screen; otherwise about 4K for a slide, which prints well too
async function dzPdf(lots, title, small) {
  const pages = [];
  for (const ids of lots) {
    const b = ids.every(dzNode) && dzSaveBox(ids); if (!b) continue; // taken away meanwhile
    const w = Math.max(1, b.w), h = Math.max(1, b.h), k = Math.min(16000 / w, 16000 / h, Math.max(small ? 1 : 1.5, Math.min(small ? 2 : 3, Math.sqrt((small ? 2.6e6 : 8.3e6) / (w * h)))));
    const cv = await dzRender(ids, k, true), jpg = cv && await new Promise(ok => cv.toBlob(ok, 'image/jpeg', small ? .8 : .9)); if (!jpg) return null;
    pages.push({ w, h, iw: cv.width, ih: cv.height, jpg: new Uint8Array(await jpg.arrayBuffer()), ...dzPdfOver(ids, b) });
    cv.width = cv.height = 0; await new Promise(ok => setTimeout(ok)); // give the memory back, let the page breathe
  }
  return pages.length ? dzPdfMake(pages, title) : null;
}
async function dzPdfSave(ids) {
  if (!DZ.ready || DZ.saving) return; if (DZ.edit) dzEndText();
  const lots = dzPdfLots(ids); if (!lots.length) { toast('Önce bir çerçeve ekle: her çerçeve bir sayfa olur'); return; }
  const title = (lots.length > 1 ? pagesOf().find(p => p.id === DZ.page)?.name : dzSlideName(dzNode(lots[0][0]))) || tr('Sunum'), name = title.replace(/[\\/:*?"<>|\n]+/g, ' ').trim().slice(0, 60) || 'sunum';
  DZ.saving = true; dzPanels(); if (lots.length > 5) toast('PDF hazırlanıyor…'); await new Promise(ok => setTimeout(ok, 30)); // the button says so first
  try {
    const blob = await dzPdf(lots, title, DZ.small); if (!blob) { toast('PDF hazırlanamadı'); return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name + '.pdf'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch (e) { console.warn('pdf', e); toast('PDF hazırlanamadı'); } finally { DZ.saving = false; dzPanels(); }
}
