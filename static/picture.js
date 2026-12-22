/* Simple picture editing: crop, straighten in quarter turns, mirror, and light,
   contrast and colour. The result is uploaded as a new picture and takes the
   card over, so undo brings the old one back. */
'use strict';

const canEditPic = c => !!c?.image && !c.locked && canEditHere() && !/\.gif($|\?)/i.test(c.image) && (c.image.startsWith('/uploads/') || c.image.startsWith('https://upload.wikimedia.org/'));
const PIC_RATIOS = [['free', 'Serbest', 0], ['1', '1:1', 1], ['4:3', '4:3', 4 / 3], ['16:9', '16:9', 16 / 9], ['3:4', '3:4', 3 / 4]];
const PIC_SLIDERS = [['light', 'Parlaklık'], ['contrast', 'Kontrast'], ['color', 'Doygunluk']];
const PX_I = {
  left: '<path d="M4 9h9a6 6 0 1 1 0 12H9M4 9l4-4M4 9l4 4"/>', right: '<path d="M20 9h-9a6 6 0 1 0 0 12h4M20 9l-4-4M20 9l-4 4"/>',
  flipX: '<path d="M12 3v18M8.5 7v10L3.5 17zM15.5 7v10l5 0z"/>', flipY: '<path d="M3 12h18M7 8.500h10L17 3.500zM7 15.500h10l0 5z"/>',
};
const PIC = { c: null, img: null, turn: 0, fx: 1, fy: 1, light: 100, contrast: 100, color: 100, gray: false, ratio: 'free', crop: null, busy: false };

const picBox = document.createElement('div'); picBox.id = 'picEdit'; picBox.hidden = true; picBox.setAttribute('role', 'dialog'); picBox.setAttribute('aria-modal', 'true'); document.body.append(picBox);
const picFilter = () => `brightness(${PIC.light}%) contrast(${PIC.contrast}%) saturate(${PIC.gray ? 0 : PIC.color}%)`;
// the picture's size once it is turned
const picSize = () => PIC.turn % 2 ? [PIC.img.naturalHeight, PIC.img.naturalWidth] : [PIC.img.naturalWidth, PIC.img.naturalHeight];

async function editPicture(c) {
  if (!canEditPic(c)) return;
  const img = new Image(); img.crossOrigin = 'anonymous'; img.src = c.image;
  try { await img.decode(); } catch { toast('Bu resim düzenlenemiyor'); return; }
  Object.assign(PIC, { c, img, turn: 0, fx: 1, fy: 1, light: 100, contrast: 100, color: 100, gray: false, ratio: 'free', crop: { x: 0, y: 0, w: 1, h: 1 }, busy: false });
  const btn = (a, t) => `<button data-px="${a}" title="${t}" aria-label="${t}">${emSVG(PX_I[a])}</button>`;
  picBox.innerHTML = `<header><b>Resmi düzenle</b><span class="grow"></span><button data-px="reset">Sıfırla</button><button data-px="cancel">Vazgeç</button><button class="primary" data-px="save">Kaydet</button></header>
    <div class="pxStage"><div class="pxPic"><canvas></canvas><div class="pxCrop">${['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(h => `<i data-h="${h}"></i>`).join('')}</div></div></div>
    <footer><div class="pxRow">${btn('left', 'Sola döndür')}${btn('right', 'Sağa döndür')}${btn('flipX', 'Yatay çevir')}${btn('flipY', 'Dikey çevir')}</div>
      <div class="pxRow pxRatio" role="group" aria-label="Kırpma oranı">${PIC_RATIOS.map(([k, n]) => `<button data-ratio="${k}">${n}</button>`).join('')}</div>
      <div class="pxRow pxTune">${PIC_SLIDERS.map(([k, n]) => `<label><span>${n}</span><input type="range" min="0" max="200" value="100" data-tune="${k}" aria-label="${n}"></label>`).join('')}<button data-px="gray" aria-pressed="false">Siyah beyaz</button></div></footer>`;
  picBox.hidden = false; drawPic(); $('[data-px="save"]', picBox).focus();
}
function closePic() { picBox.hidden = true; picBox.innerHTML = ''; PIC.c = PIC.img = null; stage.focus?.(); }
function paintPic(cv, W, H) { // the whole picture, turned and mirrored, W × H
  cv.width = W; cv.height = H; const g = cv.getContext('2d'), [nw, nh] = PIC.turn % 2 ? [H, W] : [W, H];
  g.filter = picFilter(); g.translate(W / 2, H / 2); g.scale(PIC.fx, PIC.fy); g.rotate(PIC.turn * Math.PI / 2); g.drawImage(PIC.img, -nw / 2, -nh / 2, nw, nh);
}
const softFilter = (() => { const g = document.createElement('canvas').getContext('2d'); return 'filter' in g; })(); // older Safari has none on a canvas
function drawPic() {
  if (!PIC.img) return;
  const area = $('.pxStage', picBox), [w, h] = picSize(), k = Math.min(1, (area.clientWidth - 48) / w, (area.clientHeight - 48) / h), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k)), cv = $('canvas', picBox), d = Math.min(2, devicePixelRatio || 1);
  paintPic(cv, Math.round(W * d), Math.round(H * d)); cv.style.width = W + 'px'; cv.style.height = H + 'px'; cv.style.filter = softFilter ? '' : picFilter();
  placeCrop();
  picBox.querySelectorAll('[data-ratio]').forEach(b => b.classList.toggle('on', b.dataset.ratio === PIC.ratio));
  const g = $('[data-px="gray"]', picBox); g.classList.toggle('on', PIC.gray); g.setAttribute('aria-pressed', PIC.gray);
}
function placeCrop() { const c = PIC.crop, s = $('.pxCrop', picBox).style; s.left = c.x * 100 + '%'; s.top = c.y * 100 + '%'; s.width = c.w * 100 + '%'; s.height = c.h * 100 + '%'; }
// The largest box of the chosen shape, in the middle. Crop is kept in parts of the turned picture (0–1).
function setRatio(k) {
  PIC.ratio = k; const r = PIC_RATIOS.find(x => x[0] === k)[2], [w, h] = picSize();
  if (r) { const cw = Math.min(1, r * h / w), ch = cw * w / h / r; PIC.crop = { x: (1 - cw) / 2, y: (1 - ch) / 2, w: cw, h: ch }; }
  drawPic();
}
function turnPic(by) { PIC.turn = (PIC.turn + by + 4) % 4; PIC.crop = { x: 0, y: 0, w: 1, h: 1 }; PIC.ratio = 'free'; drawPic(); }

let pxDrag = null;
picBox.addEventListener('pointerdown', e => {
  const box = e.target.closest('.pxCrop'); if (!box) return;
  e.preventDefault(); const r = $('canvas', picBox).getBoundingClientRect();
  pxDrag = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, W: r.width, H: r.height, o: { ...PIC.crop } }; box.setPointerCapture(e.pointerId);
});
picBox.addEventListener('pointermove', e => {
  const d = pxDrag; if (!d) return;
  const dx = (e.clientX - d.x) / d.W, dy = (e.clientY - d.y) / d.H, o = d.o, min = Math.min(1, 24 / Math.min(d.W, d.H)), lim = (v, a, b) => Math.max(a, Math.min(b, v));
  if (d.h === 'move') { PIC.crop = { ...o, x: lim(o.x + dx, 0, 1 - o.w), y: lim(o.y + dy, 0, 1 - o.h) }; placeCrop(); return; }
  let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
  if (d.h.includes('w')) x1 = lim(x1 + dx, 0, x2 - min); if (d.h.includes('e')) x2 = lim(x2 + dx, x1 + min, 1);
  if (d.h.includes('n')) y1 = lim(y1 + dy, 0, y2 - min); if (d.h.includes('s')) y2 = lim(y2 + dy, y1 + min, 1);
  const r = PIC_RATIOS.find(x => x[0] === PIC.ratio)[2];
  if (r) { // keep the shape: the side that moved decides, the corner across stays
    const [w, h] = picSize(), q = r * h / w; let cw = x2 - x1, ch = y2 - y1;
    if (d.h === 'n' || d.h === 's') cw = ch * q; else ch = cw / q;
    const roomW = d.h.includes('w') ? o.x + o.w : 1 - o.x, roomH = d.h.includes('n') ? o.y + o.h : 1 - o.y, k = Math.min(1, roomW / cw, roomH / ch); cw *= k; ch *= k;
    if (d.h.includes('w')) x1 = o.x + o.w - cw; else { x1 = o.x; } x2 = x1 + cw;
    if (d.h.includes('n')) y1 = o.y + o.h - ch; else { y1 = o.y; } y2 = y1 + ch;
  }
  PIC.crop = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }; placeCrop();
});
for (const t of ['pointerup', 'pointercancel']) picBox.addEventListener(t, () => { pxDrag = null; });
picBox.addEventListener('input', e => { const k = e.target.dataset.tune; if (k) { PIC[k] = +e.target.value; if (k === 'color') PIC.gray = false; drawPic(); } });
picBox.addEventListener('click', e => {
  const r = e.target.closest('[data-ratio]'); if (r) { setRatio(r.dataset.ratio); return; }
  const a = e.target.closest('[data-px]')?.dataset.px; if (!a || PIC.busy) return;
  if (a === 'left') turnPic(PIC.fx * PIC.fy < 0 ? 1 : -1);
  if (a === 'right') turnPic(PIC.fx * PIC.fy < 0 ? -1 : 1);
  if (a === 'flipX' || a === 'flipY') { const k = a === 'flipX' ? 'fx' : 'fy', q = a === 'flipX' ? 'x' : 'y', s = a === 'flipX' ? 'w' : 'h'; PIC[k] *= -1; PIC.crop[q] = 1 - PIC.crop[q] - PIC.crop[s]; drawPic(); }
  if (a === 'gray') { PIC.gray = !PIC.gray; drawPic(); }
  if (a === 'reset') { Object.assign(PIC, { turn: 0, fx: 1, fy: 1, light: 100, contrast: 100, color: 100, gray: false, ratio: 'free', crop: { x: 0, y: 0, w: 1, h: 1 } }); picBox.querySelectorAll('[data-tune]').forEach(i => { i.value = 100; }); drawPic(); }
  if (a === 'cancel') closePic();
  if (a === 'save') savePic();
});
addEventListener('keydown', e => {
  if (picBox.hidden) return;
  e.stopImmediatePropagation(); // the canvas behind takes no keys
  if (e.key === 'Escape' && !PIC.busy) { e.preventDefault(); closePic(); }
  if (e.key === 'Enter' && !e.target.closest('button')) { e.preventDefault(); savePic(); }
}, true);
addEventListener('resize', () => { if (!picBox.hidden) drawPic(); });

async function savePic() {
  if (PIC.busy) return;
  const plain = !PIC.turn && PIC.fx === 1 && PIC.fy === 1 && PIC.light === 100 && PIC.contrast === 100 && PIC.color === 100 && !PIC.gray, C = PIC.crop;
  if (plain && C.w > .999 && C.h > .999) { closePic(); return; }
  PIC.busy = true; const save = $('[data-px="save"]', picBox); save.disabled = true; save.textContent = tr('Kaydediliyor…');
  try {
    const [w, h] = picSize(), k = Math.min(1, 6000 / Math.max(w, h)), whole = document.createElement('canvas'), out = document.createElement('canvas');
    paintPic(whole, Math.round(w * k), Math.round(h * k));
    out.width = Math.max(1, Math.round(whole.width * C.w)); out.height = Math.max(1, Math.round(whole.height * C.h));
    out.getContext('2d').drawImage(whole, -Math.round(whole.width * C.x), -Math.round(whole.height * C.y));
    if (!softFilter) tunePixels(out);
    const jpg = /\.jpe?g$/i.test(PIC.c.image), blob = await new Promise(r => out.toBlob(r, jpg ? 'image/jpeg' : 'image/png', .92));
    let file = new File([blob], jpg ? 'resim.jpg' : 'resim.png', { type: blob.type });
    if (file.size > 14 << 20) { const b = await new Promise(r => out.toBlob(r, 'image/jpeg', .88)); file = new File([b], 'resim.jpg', { type: 'image/jpeg' }); }
    const up = await upFile(file), now = card(PIC.c.id);
    if (now) { // the same scale on the canvas as before, around the same middle
      const r = rectOf(now), before = PIC.turn % 2 ? PIC.img.naturalHeight : PIC.img.naturalWidth, scale = (PIC.turn % 2 ? r.h : r.w) / before, W = Math.max(40, Math.round(before * C.w * scale)), H = Math.max(40, Math.round(W * out.height / out.width));
      send({ type: 'imageEdit', id: now.id, image: up.url, x: Math.round(r.x + r.w / 2 - W / 2), y: Math.round(r.y + r.h / 2 - H / 2), w: W, h: H });
    }
    PIC.busy = false; closePic();
  } catch (err) { PIC.busy = false; save.disabled = false; save.textContent = tr('Kaydet'); toast(err?.message || 'Yüklenemedi'); }
}
// the same three changes by hand, for a browser whose canvas has no filter
function tunePixels(cv) {
  const g = cv.getContext('2d'), im = g.getImageData(0, 0, cv.width, cv.height), d = im.data, l = PIC.light / 100, k = PIC.contrast / 100, s = PIC.gray ? 0 : PIC.color / 100;
  for (let i = 0; i < d.length; i += 4) {
    const p = [0, 1, 2].map(j => (Math.min(255, d[i + j] * l) - 127.5) * k + 127.5), y = p[0] * .2126 + p[1] * .7152 + p[2] * .0722;
    for (let j = 0; j < 3; j++) d[i + j] = y + (p[j] - y) * s;
  }
  g.putImageData(im, 0, 0);
}
