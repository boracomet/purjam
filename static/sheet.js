/* Tables in and out: cells copied from Excel, Google Sheets or Numbers become a
   table, a CSV file dropped on the canvas too, and a table can be downloaded. */
'use strict';

const SHEET_ROWS = 100, SHEET_COLS = 20; // the server keeps no more
function parseSheet(text, sep) {
  const rows = [[]]; let cell = '', quoted = false; const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
    else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) { rows.at(-1).push(cell); cell = ''; }
    else if (ch === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else cell += ch;
  }
  rows.at(-1).push(cell);
  while (rows.length && rows.at(-1).every(c => !c.trim())) rows.pop();
  const w = Math.max(0, ...rows.map(r => r.length));
  return rows.map(r => Array.from({ length: w }, (_, i) => (r[i] || '').trim()));
}
// Tabs also indent code: only an even grid with something in its first column is a table
function cellsOf(text, html = '') {
  if (!text.includes('\t') || text.length > 4e5) return null;
  const rows = parseSheet(text, '\t'); if (!rows.length || rows[0].length < 2) return null;
  if (/<table[\s>]/i.test(html)) return rows;
  const n = text.replace(/\s+$/, '').split(/\r?\n/).map(l => l.split('\t').length);
  return n.every(x => x === n[0]) && rows.some(r => r[0]) ? rows : null;
}
const fitsTable = rows => rows.length <= SHEET_ROWS && rows[0].length <= SHEET_COLS;
function pasteTable(rows, title = '') {
  if (!fitsTable(rows)) toast('Tablo büyüktü: ilk 100 satır ve 20 sütun alındı');
  rows = rows.slice(0, SHEET_ROWS).map(r => r.slice(0, SHEET_COLS).map(c => c.slice(0, 300)));
  pasteCards([{ id: 't', kind: 'table', title: title || tr('Tablo'), x: 0, y: 0, blocks: [{ t: 'table', rows }] }]);
}
addEventListener('paste', e => {
  if (e.defaultPrevented || !S.board || !$('#modal').hidden || !canEditHere() || !e.clipboardData) return;
  const html = e.clipboardData.getData('text/html') || '', text = e.clipboardData.getData('text/plain') || '';
  const cell = e.target.closest?.('.tableCard .tc');
  if (!cell && (editingText(e) || /data-purjam=/.test(html))) return;
  const rows = cellsOf(text, html); if (!rows) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (cell) fillTable(cell, rows); else pasteTable(rows);
}, true);
// Pasted into a table: from this cell on, growing it where needed
function fillTable(cell, add) {
  const el = cell.closest('.card'), c = card(el.dataset.id), r0 = +cell.dataset.r, c0 = +cell.dataset.c, now = tableRows(c).map(r => [...r]);
  const H = Math.min(SHEET_ROWS, Math.max(now.length, r0 + add.length)), W = Math.min(SHEET_COLS, Math.max(...now.map(r => r.length), c0 + add[0].length));
  const rows = Array.from({ length: H }, (_, i) => Array.from({ length: W }, (_, j) => now[i]?.[j] || ''));
  for (const [k, v] of el._typed || []) { const [r, j] = k.split(',').map(Number); if (rows[r]) rows[r][j] = v; }
  add.forEach((row, i) => row.forEach((v, j) => { if (rows[r0 + i] && c0 + j < W) rows[r0 + i][c0 + j] = v.slice(0, 300); }));
  clearTimeout(el._save); el._typed = null; cell.blur(); c.blocks = [{ t: 'table', rows }];
  send({ type: 'edit', id: c.id, keep: true }); send({ type: 'write', id: c.id, data: { blocks: c.blocks }, keep: true }); send({ type: 'release', id: c.id, keep: true });
  el.dataset.key = ''; render();
}

// a CSV file: a table when it fits, a file card when it does not
const _addFilesS = addFiles;
addFiles = async function (files, at) {
  const rest = [];
  for (const f of files) {
    if (!/\.(csv|tsv)$/i.test(f.name) || f.size > 4e5) { rest.push(f); continue; }
    const text = await f.text(), first = text.split('\n')[0], sep = /\.tsv$/i.test(f.name) ? '\t' : [';', ',', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows = parseSheet(text, sep);
    if (rows.length && fitsTable(rows)) { if (at) lastPt = { x: S.view.x + at.x * S.view.z, y: S.view.y + at.y * S.view.z }; pasteTable(rows, f.name.replace(/\.[^.]+$/, '')); } else rest.push(f);
  }
  if (rest.length) return _addFilesS(rest, at);
};

// Excel splits on ";" where the comma is the decimal sign
function tableCSV(c) {
  const sep = (1.1).toLocaleString(LOCALE).includes(',') ? ';' : ',', q = v => /["\n\r;,\t]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  const text = '\uFEFF' + tableRows(c).map(r => r.map(v => q(String(v || ''))).join(sep)).join('\r\n'), a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })); a.download = ((c.title || tr('Tablo')).replace(/[^\p{L}\d -]/gu, '').trim() || 'table') + '.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
