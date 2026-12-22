/* The "+" panel, laid out like FigJam's: search, tabs, themed groups on "All",
   stickers in a grid, templates and tools as large previews, what you used
   last on top, and a plain list under "More". */
'use strict';

const PLUS_TABS = [['all', 'Tümü'], ['stickers', 'Çıkartmalar'], ['templates', 'Şablonlar'], ['widgets', 'Araçlar'], ['components', 'Bileşenler'], ['more', 'Daha fazlası']];
const blank = (n, color, title = 'Not') => Array.from({ length: n }, () => ({ title, body: '', color }));
const PLUS_TEMPLATES = [
  { name: 'Günlük plan', desc: 'Bugünün 3 işi, mola ve not', color: 2, notes: [
    { title: 'Bugünün 3 işi', body: '1. iş\n2. iş\n3. iş', tasks: true, color: 2 }, { title: 'Mola', body: 'Su iç, esne, 5 dakika ekransız.', color: 3 }, { title: 'Aklımdakiler', body: '', color: 0 }] },
  { name: 'Beyin fırtınası', desc: 'Soru ve dört boş fikir', color: 0, notes: [
    { title: 'Soru', body: 'Neyi çözmek istiyoruz?', color: 1 }, ...[1, 2, 3, 4].map(i => ({ title: `Fikir ${i}`, body: '', color: 0 }))] },
  { name: 'Toplantı notu', desc: 'Kim, konu, kararlar, sonraki adım', color: 1, notes: [
    { title: 'Toplantı', body: 'Kim:\nKonu:\nKararlar:\nSonraki adım:', color: 1 }] },
  { name: 'Yapışkan notlar', desc: 'Üç renkte dokuz boş not', color: 0, notes: [0, 1, 2].flatMap(() => [0, 3, 1].flatMap(c => blank(1, c))) },
  { name: 'Retrospektif', desc: 'İyi gitti, zorladı, deneyeceğiz', color: 1, notes: [
    { title: 'İyi gitti 🙂', body: '', color: 2 }, { title: 'Zorladı 😮‍💨', body: '', color: 3 }, { title: 'Deneyeceğiz 🧪', body: '', color: 1 }] },
  { name: 'Haftalık plan', desc: 'Beş gün, her biri bir not', color: 4, notes: ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma'].map((d, i) => ({ title: d, body: '', tasks: true, color: i % 5 })) },
  { name: 'Günlük durum', desc: 'Dün, bugün, engeller', color: 2, notes: [{ title: 'Dün', body: '', color: 2 }, { title: 'Bugün', body: '', color: 1 }, { title: 'Engeller', body: '', color: 3 }] },
  { name: 'Artılar ve eksiler', desc: 'Karar vermeden önce iki sütun', color: 1, cols: 2, notes: [{ title: 'Artılar', body: '', color: 2 }, { title: 'Eksiler', body: '', color: 3 }] },
  { name: 'SWOT analizi', desc: 'Güçlü, zayıf, fırsat, tehdit', color: 4, cols: 2, notes: [{ title: 'Güçlü yönler', body: '', color: 2 }, { title: 'Zayıf yönler', body: '', color: 3 }, { title: 'Fırsatlar', body: '', color: 1 }, { title: 'Tehditler', body: '', color: 0 }] },
  { name: 'Başla, bırak, sürdür', desc: 'Alışkanlıkları gözden geçir', color: 3, notes: [{ title: 'Başla', body: '', color: 2 }, { title: 'Bırak', body: '', color: 3 }, { title: 'Sürdür', body: '', color: 1 }] },
  { name: 'Cornell ders notu', desc: 'Anahtar kelimeler, notlar, özet', color: 1, notes: [{ title: 'Anahtar kelimeler', body: '', color: 0 }, { title: 'Ders notları', body: '', color: 1 }, { title: 'Kendi cümlelerimle özet', body: '', color: 2 }] },
  { name: 'Sınav çalışma planı', desc: 'Konular, tekrar, deneme, sınav günü', color: 4, cols: 2, notes: [{ title: 'Konular', body: '1. konu\n2. konu\n3. konu', tasks: true, color: 1 }, { title: 'Tekrar günleri', body: 'Bir gün sonra\nÜç gün sonra\nBir hafta sonra', tasks: true, color: 2 }, { title: 'Deneme soruları', body: '', color: 0 }, { title: 'Sınav günü', body: 'Kimlik ve kalem hazır\nErken çık', tasks: true, color: 3 }] },
  { name: 'OKR', desc: 'Bir hedef, üç ölçülebilir sonuç', color: 2, cols: 2, notes: [{ title: 'Hedef', body: '', color: 2 }, { title: '1. ana sonuç', body: '', color: 1 }, { title: '2. ana sonuç', body: '', color: 1 }, { title: '3. ana sonuç', body: '', color: 1 }] },
  { name: 'Birebir görüşme', desc: 'Nasılsın, konular, geri bildirim, sonraki adım', color: 3, cols: 2, notes: [{ title: 'Nasıl gidiyor?', body: '', color: 0 }, { title: 'Konuşulacaklar', body: '', color: 1 }, { title: 'Geri bildirim', body: '', color: 3 }, { title: 'Sonraki adımlar', body: '', tasks: true, color: 2 }] },
];
// "All" opens on ideas, not on lists: a tool, a template and a sticker each
const PLUS_THEMES = [
  ['Birlikte fikir üretin', 'İlham bulun, fikirleri dökün, beğendiklerinizi seçin.', [['wd', 'Beyin boşaltma'], ['tpl', 'Beyin fırtınası'], ['stk', 'stBulb']]],
  ['Toplantı yapın', 'Kısa durumlar, retrolar ve notlar, ekibinle birlikte.', [['wd', 'Sesli sohbet'], ['tpl', 'Toplantı notu'], ['stk', 'stClock']]],
  ['Diyagram çizin', 'Akışları, planları ve ilişkileri bağlayın.', [['wd', 'Diyagram'], ['dg', 'Akış şeması'], ['stk', 'stArrow']]],
  ['Planlayın', 'İşleri güne ve takvime yerleştirin.', [['wd', 'Takvim'], ['tpl', 'Haftalık plan'], ['stk', 'stTarget']]],
  ['Mola verin', 'Müzik aç, su iç, biraz nefes al.', [['wd', 'Plak çalar'], ['tpl', 'Günlük plan'], ['stk', 'stCoffee']]],
];
const LI = {
  mind: '<rect x="3" y="9" width="6" height="6" rx="2"/><rect x="15" y="3.5" width="6" height="6" rx="2"/><rect x="15" y="14.5" width="6" height="6" rx="2"/><path d="M9 12h2.5a1.5 1.5 0 0 0 1.5-1.5v-2A2 2 0 0 1 15 6.5M11.5 12A1.5 1.5 0 0 1 13 13.5v2a2 2 0 0 0 2 2"/>',
  doc: '<rect x="6" y="3.5" width="12" height="17" rx="1.5"/><path d="M9 7.5h2.5M14 7.5h1M9 11h6M9 14h6M9 17h4"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
};
const PLUS_MORE = () => [
  ['mind', LI.mind, 'Zihin haritası', 'Bir fikri dallara ayır.', addMindMap],
  ['doc', LI.doc, 'Belge', 'Canvasa bir belge ekle.', () => newDoc()],
  ['section', '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M4 10h5.5a1 1 0 0 0 1-1V4"/>', 'Bölüm', 'Kartları bir çerçevede topla.', () => setTool('section')],
  ['table', '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M4 14.5h16M9.5 5v14M14.5 5v14"/>', 'Tablo', 'Satır ve sütunlarla düzenle.', () => addTable()],
  ['code', LI.code, 'Kod bloğu', 'Renklendirilmiş kod yaz.', () => addCode()],
  ['timer', W_ICON.timer, 'Zamanlayıcı', 'Zamanlayıcıyı, müziği ve oylamayı aç.', () => $('#timerChip').click()],
  ['media', W_ICON.image, 'Medya', 'Bu canvastaki resimlere bak, yenisini yükle.', null],
  ['photo', '<rect x="3.5" y="5" width="17" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.500 3.500 3 3-2.500L20 17"/>', 'Fotoğraf', 'Unsplash fotoğraflarında ara, canvasa ekle.', () => openPhotos()],
  ['link', LI.link, 'Bağlantı', 'Webden bir bağlantı ekle.', () => addLink()],
];
// a small drawing for each diagram, so they can be told apart at a glance
const box = (x, y, w, h, f) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="3" fill="${f}"/>`;
const ln = (d, c = 'var(--dim)') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="1.6"/>`;
const A = '#80caff', B = '#ffd966', C = '#85e0a3', D = '#ffb3a1', E = '#c9b8f5';
const DG_ART = {
  'Akış şeması': ln('M60 24v10M60 52v8M74 43h16') + box(42, 8, 36, 16, A) + `<path d="M60 33l15 10-15 10-15-10z" fill="${B}"/>` + box(42, 60, 36, 14, C) + box(90, 36, 24, 14, D),
  'Zihin haritası': ln('M60 40C40 40 42 18 26 18M60 40C40 40 42 62 26 62M60 40C80 40 78 18 94 18M60 40C80 40 78 62 94 62') + `<circle cx="60" cy="40" r="13" fill="${A}"/>` + box(8, 11, 26, 14, B) + box(8, 55, 26, 14, C) + box(86, 11, 26, 14, D) + box(86, 55, 26, 14, E),
  'Sıra diyagramı': box(12, 8, 26, 13, A) + box(82, 8, 26, 13, C) + ln('M25 21v52M95 21v52') + ln('M25 34h68M95 48H27M25 62h68', 'var(--txt)'),
  'Gantt planı': ln('M34 8v64M60 8v64M86 8v64', 'var(--border)') + box(14, 14, 40, 10, A) + box(38, 30, 38, 10, B) + box(58, 46, 30, 10, C) + box(76, 62, 32, 10, D),
  'Durum diyagramı': ln('M22 40h12M62 40h12M98 40h6') + '<circle cx="17" cy="40" r="5" fill="var(--txt)"/>' + box(34, 32, 28, 16, A) + box(72, 32, 26, 16, B) + '<circle cx="108" cy="40" r="5" fill="none" stroke="var(--txt)" stroke-width="1.6"/>',
  'Zaman çizelgesi': ln('M8 40h104', 'var(--txt)') + box(14, 16, 22, 15, A) + box(48, 49, 22, 15, B) + box(82, 16, 22, 15, C) + ln('M25 31v9M59 40v9M93 31v9'),
  'Öncelik matrisi': `<rect x="26" y="8" width="33" height="31" fill="${C}"/><rect x="61" y="8" width="33" height="31" fill="${A}"/><rect x="26" y="41" width="33" height="31" fill="${B}"/><rect x="61" y="41" width="33" height="31" fill="${D}"/>`,
  'Pasta grafiği': `<circle cx="60" cy="40" r="30" fill="${A}"/><path d="M60 40V10a30 30 0 0 1 28 40z" fill="${B}"/><path d="M60 40l28 10a30 30 0 0 1-34 19z" fill="${C}"/>`,
  'Kullanıcı yolculuğu': ln('M18 54L40 26 62 46 84 20 104 30', 'var(--txt)') + [[18, 54, D], [40, 26, C], [62, 46, B], [84, 20, C], [104, 30, A]].map(([x, y, f]) => `<circle cx="${x}" cy="${y}" r="6" fill="${f}"/>`).join(''),
  'Veritabanı şeması': ln('M48 30h12v22h12') + box(10, 14, 38, 34, A) + box(72, 34, 38, 34, B) + ln('M10 25h38M10 36h38M72 45h38M72 56h38', 'rgba(0,0,0,.25)'),
  'Sınıf diyagramı': ln('M60 34v12M32 58V46h56v12') + `<path d="M60 30l5 8H55z" fill="var(--panel)" stroke="var(--dim)" stroke-width="1.4"/>` + box(42, 8, 36, 22, A) + box(14, 54, 36, 18, C) + box(70, 54, 36, 18, D),
  'Git dalları': ln('M12 26h96M30 26c10 0 8 28 20 28h22c12 0 10-28 20-28', 'var(--txt)') + [[16, 26, A], [58, 54, C], [72, 54, C], [44, 26, A], [94, 26, B]].map(([x, y, f]) => `<circle cx="${x}" cy="${y}" r="6" fill="${f}"/>`).join(''),
};
const dgArt = name => `<svg class="dgMini" viewBox="0 0 120 80" aria-hidden="true">${DG_ART[name] || ''}</svg>`;
const tplArt = t => { const cols = t.cols || Math.min(t.notes.length, 3); return `<span class="tplBig" style="--tc:var(--c${t.color});grid-template-columns:repeat(${cols},1fr)">${t.notes.slice(0, 9).map(n => `<i style="background:var(--c${n.color})">${n.title !== 'Not' ? `<b>${esc(n.title)}</b>` : ''}${n.tasks ? '<u></u><u></u>' : ''}</i>`).join('')}</span>`; };

let plusTab = 'all', plusQ = '';
const plusRecent = () => { try { return JSON.parse(localStorage.plusRecent || '[]'); } catch { return []; } };
function plusUsed(kind, key) {
  localStorage.plusRecent = JSON.stringify([[kind, key], ...plusRecent().filter(r => r[0] !== kind || r[1] !== key)].slice(0, 24));
}
// Components live in the "+" panel (the side panel has no Components tab).
function openComponents() { plusTab = 'components'; togglePlus(true); }
function togglePlus(open = $('#plusPop').hidden) {
  $('#plusPop').hidden = !open;
  $('#plusBtn').classList.toggle('on', open);
  if (open) { plusQ = ''; renderPlus(); requestAnimationFrame(() => $('#plusPop input')?.focus()); } else plusTab = 'all';
}

/* ---------- what there is ---------- */
const LABEL_COLORS = [0, 2, 3, 4, 5, 6, 7, 8, 9];
const stickerList = () => [
  ...LABEL_COLORS.flatMap(c => ['tagR', 'tagL'].map(k => ({ key: `${k}:${c}`, group: 'Etiketler', name: `${tr('Açıklama')} · ${tr(c ? SHAPE_COLORS[c][0] : 'Siyah')}`, find: 'Açıklama etiket not annotation label', art: `<span class="tagArt">${stickerSVG(k, 120, 38, c)}<b style="color:${tagText(c)}" class="${k}">${esc(tr('Açıklama'))}</b></span>` }))),
  ...Object.entries(STICKERS).map(([k, [n]]) => ({ key: k, group: 'Çizimler', name: tr(n), find: n + ' ' + k.slice(2), art: stickerSVG(k, 64, 64, 0) })),
  ...STAMPS.map(e => ({ key: e, group: 'Emojiler', name: e, find: e, art: `<span class="emojiArt big">${e}</span>` })),
];
const stickerOf = key => stickerList().find(s => s.key === key);
const widgetsNow = () => WIDGETS().filter(x => focusOn() || !['route', 'spark', 'sun'].includes(x[1]));
const stTile = s => `<button class="stTile" data-pt="stk" data-key="${esc(s.key)}" data-ptip="${esc(s.name)}" aria-label="${esc(s.name)}">${s.art}</button>`;
const bigCard = (kind, key, art, name, sub, cls = '') => `<button class="pbCard" data-pt="${kind}" data-key="${esc(key)}"><span class="pbArt ${cls}">${art}</span><span class="pbName">${esc(name)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 6l6 6-6 6"/></svg></span>${sub ? `<small>${esc(sub)}</small>` : ''}</button>`;
const tplCard = t => bigCard('tpl', t.name, tplArt(t), t.name, t.desc, 'dots');
const dgCard = d => bigCard('dg', d[0], dgArt(d[0]), d[0], d[1], 'dots');
const wdCard = w => bigCard('wd', w[0], wArt(w[1]), w[0], '', 'soft');
const compCard = k => `<div class="pbWrap">${bigCard('comp', k.id, `<span class="compArt" style="background:var(--c${k.color})"><b>${esc(k.title)}</b>${esc(k.body.split('\n').slice(0, 3).map(l => (k.tasks ? '☐ ' : '') + l).join('\n'))}</span>`, k.name, '', 'soft')}
  <span class="ptActs"><button data-pcr="${k.id}" title="Yeniden adlandır" aria-label="Yeniden adlandır">${I.pen}</button><button data-pcd="${k.id}" title="Bileşeni sil" aria-label="Bileşeni sil">${I.trash}</button></span></div>`;

function renderPlus() {
  const pop = $('#plusPop'), low = s => s.toLocaleLowerCase('tr'), q = low(plusQ.trim());
  const hit = (...ss) => !q || ss.some(s => low(s + ' ' + tr(s)).includes(q));
  const sec = (title, html, grid, more = 0, tab = '') => html ? `<section class="pbSec"><header><h3>${esc(title)}</h3>${more > 0 ? `<button data-ptab="${tab}" data-keepq>${esc(tr('Hepsini gör'))} (${more})</button>` : ''}</header><div class="${grid}">${html}</div></section>` : '';
  const stickers = stickerList().filter(s => hit(s.find, s.name)), tpls = PLUS_TEMPLATES.filter(t => hit(t.name, t.desc, ...t.notes.map(n => n.title)));
  const dgs = DIAGRAMS.filter(d => hit(d[0], d[1], 'mermaid', 'Diyagram')), wds = widgetsNow().filter(w => hit(w[0])), comps = (S.components || []).filter(k => hit(k.name + ' ' + k.title));
  const more = PLUS_MORE().filter(m => hit(m[2], m[3]));
  const recent = kinds => q ? [] : plusRecent().filter(r => kinds.includes(r[0]));
  const moreRow = m => `<button class="pmRow" data-pt="more" data-key="${m[0]}"><span class="pmIco"><svg viewBox="0 0 24 24">${m[1]}</svg></span><span><b>${esc(m[2])}</b><small>${esc(m[3])}</small></span></button>`;
  const byKey = ([k, key]) => k === 'tpl' ? PLUS_TEMPLATES.filter(t => t.name === key).map(tplCard)[0] : k === 'dg' ? DIAGRAMS.filter(d => d[0] === key).map(dgCard)[0] : widgetsNow().filter(w => w[0] === key).map(wdCard)[0];
  let body = '';
  if (plusTab === 'all' && !q) {
    body = PLUS_THEMES.map(([h, d, items]) => `<section class="ppGroup"><h3>${h}</h3><p>${d}</p><div class="thGrid">${items.map(([k, key]) => {
      const x = k === 'stk' ? stickerOf(key) : k === 'tpl' ? PLUS_TEMPLATES.find(t => t.name === key) : k === 'dg' ? DIAGRAMS.find(g => g[0] === key) : WIDGETS().find(w => w[0] === key);
      if (!x) return '';
      const art = k === 'stk' ? x.art : k === 'tpl' ? tplArt(x) : k === 'dg' ? dgArt(key) : wArt(x[1]);
      return `<button class="thItem ${k}" data-pt="${k}" data-key="${esc(key)}"><span class="thArt${k === 'tpl' || k === 'dg' ? ' dots' : ''}">${art}</span><span>${esc(k === 'stk' ? x.name : key)}</span></button>`;
    }).join('')}</div></section>`).join('');
  } else if (plusTab === 'all') {
    body = sec('Çıkartmalar', stickers.slice(0, 12).map(stTile).join(''), 'stGrid', stickers.length - 12, 'stickers')
      + sec('Şablonlar', [...tpls.map(tplCard), ...dgs.map(dgCard)].slice(0, 4).join(''), 'pbGrid', tpls.length + dgs.length - 4, 'templates')
      + sec('Araçlar', wds.slice(0, 4).map(wdCard).join(''), 'pbGrid', wds.length - 4, 'widgets')
      + sec('Bileşenler', comps.slice(0, 4).map(compCard).join(''), 'pbGrid', comps.length - 4, 'components')
      + sec('Daha fazlası', more.map(moreRow).join(''), 'pmList');
  } else if (plusTab === 'stickers') {
    body = sec('Son kullandıkların', recent(['stk']).slice(0, 6).map(r => stickerOf(r[1])).filter(Boolean).map(stTile).join(''), 'stGrid')
      + ['Çizimler', 'Etiketler', 'Emojiler'].map(g => sec(g, stickers.filter(s => s.group === g).map(stTile).join(''), 'stGrid')).join('');
  } else if (plusTab === 'templates') {
    body = sec('Son kullandıkların', recent(['tpl', 'dg']).slice(0, 2).map(byKey).filter(Boolean).join(''), 'pbGrid') + sec('Hazır şablonlar', tpls.map(tplCard).join(''), 'pbGrid') + sec('Diyagramlar', dgs.map(dgCard).join(''), 'pbGrid');
  } else if (plusTab === 'widgets') {
    body = sec('Son kullandıkların', recent(['wd']).slice(0, 2).map(byKey).filter(Boolean).join(''), 'pbGrid') + sec('Araçlar', wds.map(wdCard).join(''), 'pbGrid');
  } else if (plusTab === 'components') {
    body = sec('Bileşenler', comps.map(compCard).join(''), 'pbGrid') || (q ? '' : '<p class="ppEmpty">Henüz bileşen yok. Bir kartı seçip araç çubuğundan “Bileşen yap” de; burada her canvasta kullanırsın.</p>');
  } else if (plusTab === 'more') body = `<div class="pmList">${more.map(moreRow).join('')}</div>`;
  else if (plusTab === 'media') {
    const seen = new Set(), imgs = (S.board?.cards || []).filter(c => c.image && !seen.has(c.image) && seen.add(c.image) && hit(c.title));
    body = `<div class="pmTop"><button data-ptab="more" class="pmBack">‹ ${esc(tr('Daha fazlası'))}</button><span class="grow"></span><button data-pt="wd" data-key="GIF">GIF</button><button class="primary" data-pt="wd" data-key="Resim">${esc(tr('Resim yükle'))}</button></div>`
      + (imgs.length ? `<div class="mdGrid">${imgs.map(c => `<button data-pt="media" data-key="${c.id}" title="${esc(c.title)}"><img src="${esc(c.image)}" alt="${esc(c.title)}" loading="lazy"></button>`).join('')}</div>` : '<p class="ppEmpty">Bu canvasta henüz resim yok.</p>');
  }
  body ||= '<p class="ppEmpty">Bir şey bulamadım. Başka bir kelime dene.</p>';
  if (!pop.firstChild) {
    pop.innerHTML = `<div class="ppTop"><label class="ppSearch"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg><input placeholder="Araç, şablon ya da çıkartma ara" aria-label="Ara"></label>
      <button class="icon" data-pt="close" aria-label="Kapat">${I.x}</button></div><div class="ppTabs" role="tablist"></div><div class="ppBody"></div>`;
  }
  const inp = $('input', pop); if (inp.value !== plusQ) inp.value = plusQ;
  const on = plusTab === 'media' ? 'more' : plusTab;
  $('.ppTabs', pop).innerHTML = PLUS_TABS.map(([k, n]) => `<button role="tab" aria-selected="${k === on}" data-ptab="${k}" class="${k === on ? 'on' : ''}">${n}</button>`).join('');
  $('.ppBody', pop).innerHTML = body;
}

/* ---------- putting things on the canvas ---------- */
// Everything at once, in the middle of the view: one step to undo.
function putCards(cards, links = []) {
  const v = viewCenter(), b = cards.reduce((b, c) => ({ x0: Math.min(b.x0, c.x), y0: Math.min(b.y0, c.y), x1: Math.max(b.x1, c.x + (c.w || CARD_W)), y1: Math.max(b.y1, c.y + (c.h || CARD_H)) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
  let dx = Math.round(v.x - (b.x0 + b.x1) / 2); const dy = Math.round(v.y - (b.y0 + b.y1) / 2), x0 = dx;
  // never on top of what is there: step to the right until there is room
  const all = S.board.cards.map(rectOf).sort((p, q) => p.x - q.x);
  for (const r of [...all, ...all]) if (r.x < b.x1 + dx + 20 && r.x + r.w > b.x0 + dx - 20 && r.y < b.y1 + dy + 20 && r.y + r.h > b.y0 + dy - 20) dx = Math.round(r.x + r.w + 60 - b.x0);
  if (dx !== x0) animateView({ ...S.view, x: S.view.x - (dx - x0) * S.view.z });
  send({ type: 'paste', cards: cards.map(c => ({ ...c, x: c.x + dx, y: c.y + dy })), links });
}
// a template is written on the board in the reader's language
const trLines = s => (tr(s) !== s && tr(s)) || s.split('\n').map(l => tr(l)).join('\n');
function useTemplate(t) {
  const cols = innerWidth < 700 ? (t.notes.length > 3 ? 2 : 1) : t.cols || Math.min(t.notes.length, 3), rows = Math.ceil(t.notes.length / cols), G = 30;
  putCards([{ id: 's', kind: 'section', title: tr(t.name), color: t.color, x: 0, y: 0, w: cols * (CARD_W + G) + 20, h: rows * (CARD_H + G) + 50 },
    ...t.notes.map((n, i) => ({ id: 'n' + i, title: tr(n.title), body: trLines(n.body), tasks: !!n.tasks, done: [], color: n.color, x: 25 + (i % cols) * (CARD_W + G), y: 55 + Math.floor(i / cols) * (CARD_H + G) }))]);
  toast(tr('Şablon eklendi'));
  if (innerWidth < 700) S.fitNew = Date.now(); // too large for a phone at this zoom: show all of it (touch.js)
}
function addMindMap() {
  const s = (id, shape, title, color, x, y, w = 150, h = 56) => ({ id, kind: 'shape', shape, title: tr(title), color, x, y, w, h });
  putCards([s('m', 'pill', 'Ana fikir', 7, 260, 126, 180, 72), s('a', 'pill', 'Dal 1', 5, 0, 0), s('b', 'pill', 'Dal 2', 4, 0, 268), s('c', 'pill', 'Dal 3', 3, 550, 0), s('d', 'pill', 'Dal 4', 9, 550, 268)],
    ['a', 'b', 'c', 'd'].map(to => ({ id: to, from: 'm', to, style: 'curve' })));
}
function useSticker(key) {
  const c = viewCenter(), [k, col] = key.split(':');
  if (isTag(k)) send({ type: 'shape', item: k, name: tr('Açıklama'), x: Math.round(c.x - 95), y: Math.round(c.y - 28), w: 190, h: 56, color: +col });
  else if (isSticker(k)) send({ type: 'shape', item: k, name: '', x: Math.round(c.x - 60), y: Math.round(c.y - 60), w: 120, h: 120, color: 0 });
  else send({ type: 'shape', item: 'text', name: k, x: Math.round(c.x - 50), y: Math.round(c.y - 50), w: 100, h: 100, color: 0 });
}
function usePlus(kind, k) {
  if (kind === 'more' && k === 'media') { plusTab = 'media'; renderPlus(); return; }
  togglePlus(false);
  if (['stk', 'tpl', 'dg', 'wd'].includes(kind)) plusUsed(kind, k);
  if (kind === 'tpl') useTemplate(PLUS_TEMPLATES.find(t => t.name === k));
  if (kind === 'dg') openDiagram(null, DIAGRAMS.find(d => d[0] === k));
  if (kind === 'stk') useSticker(k);
  if (kind === 'wd') WIDGETS().find(w => w[0] === k)?.[2]();
  if (kind === 'more') PLUS_MORE().find(m => m[0] === k)?.[4]();
  if (kind === 'comp') { const c = viewCenter(); send({ type: 'instance', comp: k, x: Math.round(c.x - CARD_W / 2), y: Math.round(c.y - CARD_H / 2) }); }
  if (kind === 'media') { const c = card(k), v = viewCenter(); if (c) send({ type: 'image', image: c.image, name: c.title, credit: c.credit || '', x: Math.round(v.x - c.w / 2), y: Math.round(v.y - c.h / 2), w: c.w, h: c.h }); }
}
$('#plusPop').addEventListener('pointerdown', e => e.stopPropagation());
$('#plusPop').addEventListener('input', e => { if (e.target.matches('.ppSearch input')) { plusQ = e.target.value; renderPlus(); $('#plusPop .ppBody').scrollTop = 0; } });
$('#plusPop').addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); togglePlus(false); $('#plusBtn').focus(); } });
$('#plusPop').addEventListener('click', e => {
  const tab = e.target.closest('[data-ptab]');
  if (tab) { plusTab = tab.dataset.ptab; renderPlus(); $('#plusPop .ppBody').scrollTop = 0; return; }
  // rename / delete a saved component right on its card
  const cr = e.target.closest('[data-pcr]'), cd = e.target.closest('[data-pcd]');
  if (cr) { const k = S.components.find(x => x.id === cr.dataset.pcr); askText('Bileşen adı', k.name, v => send({ type: 'compRename', comp: k.id, name: v })); return; }
  if (cd) { const k = S.components.find(x => x.id === cd.dataset.pcd); confirmBox(`“${k.name}” bileşeni silinsin mi?`, 'Kopyalar canvasta kalır, yalnızca bileşen bağı kopar.', 'Sil', () => send({ type: 'compDelete', comp: k.id })); return; }
  const b = e.target.closest('[data-pt]'); if (!b) return;
  if (b.dataset.pt === 'close') { togglePlus(false); return; }
  usePlus(b.dataset.pt, b.dataset.key);
});
// a sticker's name, on a dark tip under it
$('#plusPop').addEventListener('pointerover', e => {
  const b = e.target.closest('[data-ptip]');
  if (!b || e.pointerType === 'touch') { $('#ptip')?.remove(); return; }
  let t = $('#ptip'); if (!t) { t = document.createElement('div'); t.id = 'ptip'; t.setAttribute('role', 'tooltip'); document.body.append(t); }
  t.textContent = b.dataset.ptip;
  const r = b.getBoundingClientRect();
  t.style.left = r.left + r.width / 2 + 'px'; t.style.top = r.bottom + 8 + 'px';
});
$('#plusPop').addEventListener('pointerleave', () => $('#ptip')?.remove());
$('#plusPop').addEventListener('click', () => $('#ptip')?.remove(), true);
document.addEventListener('pointerdown', e => { if (!$('#plusPop').hidden && !e.target.closest('#plusPop, #plusBtn, .modal')) togglePlus(false); });
$('#plusBtn').onclick = () => togglePlus();
