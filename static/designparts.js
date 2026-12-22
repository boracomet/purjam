'use strict';
/* Design pages: what comes ready-made. Icons (24 × 24, drawn as lines), frame
   sizes, wireframe parts and small layouts for social posts. A part is a few
   plain nodes in a group: once on the page it is changed like anything else. */

const DZ_ICONS = {
  menu: 'M4 7h16M4 12h16M4 17h16', search: 'M11 4.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M16 16l4.5 4.5', user: 'M12 4.5a3.8 3.8 0 1 0 0 7.6a3.8 3.8 0 1 0 0-7.6M4.5 20a7.5 7.5 0 0 1 15 0',
  home: 'M4 11l8-7 8 7v9h-5.5v-6h-5v6H4z', heart: 'M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z', star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.7l5.9-.8z',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4', gear: 'M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
  plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.5l4.5 4.5L19 7.5', right: 'M9 5l7 7-7 7', left: 'M15 5l-7 7 7 7', down: 'M5 9l7 7 7-7', arrow: 'M4 12h16M14 6l6 6-6 6',
  cart: 'M3 4h2.5l2.2 11h10l2.3-8H6.5M9 18.5a1.2 1.2 0 1 0 0 2.4a1.2 1.2 0 1 0 0-2.4M17 18.5a1.2 1.2 0 1 0 0 2.4a1.2 1.2 0 1 0 0-2.4', mail: 'M3.5 6h17v12h-17zM3.5 7l8.5 6.5L20.5 7', phone: 'M7.5 3.5h9v17h-9zM11 17.5h2',
  pin: 'M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 7.7a2.3 2.3 0 1 0 0 4.6a2.3 2.3 0 1 0 0-4.6', cal: 'M4 5.5h16V20H4zM4 10h16M8 3.5v4M16 3.5v4', chat: 'M4 5h16v11.5H11L6.5 20v-3.5H4z', image: 'M3.5 5h17v14h-17zM20.5 15.5l-5-5-9 8.5M8.5 8.5a1.4 1.4 0 1 0 0 2.8a1.4 1.4 0 1 0 0-2.8',
  play: 'M8 5v14l11-7z', lock: 'M5.5 11h13v9h-13zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6', share: 'M12 15V4M8 7.5L12 3.5l4 4M5 12v8h14v-8', trash: 'M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5', dots: 'M5 12h.01M12 12h.01M19 12h.01',
};
const DZ_ICON_NAMES = { menu: 'Menü', search: 'Ara', user: 'Kişi', home: 'Ana sayfa', heart: 'Kalp', star: 'Yıldız', bell: 'Zil', gear: 'Ayarlar', plus: 'Artı', x: 'Kapat', check: 'Onay', right: 'Sağ', left: 'Sol', down: 'Aşağı', arrow: 'Ok', cart: 'Sepet', mail: 'E-posta', phone: 'Telefon', pin: 'Konum', cal: 'Takvim', chat: 'Sohbet', image: 'Görsel', play: 'Oynat', lock: 'Kilit', eye: 'Göz', share: 'Paylaş', trash: 'Çöp kutusu', dots: 'Üç nokta' };

const DZ_FRAMES = [
  ['Ekranlar', [['Telefon', 390, 844], ['Tablet', 834, 1194], ['Web', 1440, 1024]]],
  ['Sosyal medya', [['Instagram gönderisi', 1080, 1350], ['Kare gönderi', 1080, 1080], ['Hikâye', 1080, 1920], ['YouTube kapağı', 1280, 720], ['X / LinkedIn', 1200, 675]]],
  ['Diğer', [['Sunum', 1920, 1080], ['A4', 794, 1123]]],
];

/* ---------- parts ---------- */

const DZ_INK = '#1e1e1e', DZ_SOFT = '#8a8a93', DZ_LINE = '#d4d4da', DZ_FILL = '#f1f1f4', DZ_MAIN = '#0d99ff';
const pBox = (x, y, w, h, o) => ({ t: 'rect', x, y, w, h, ...o });
const pTxt = (x, y, w, tx, fs, o = {}) => ({ t: 'text', x, y, w, h: Math.round(fs * 1.3), tx: tr(tx), fs, f: DZ_INK, ...o });
const pIco = (x, y, s, ic, c = DZ_INK) => ({ t: 'icon', x, y, w: s, h: s, ic, s: c });
const pRow = (y, w, ic, a, b) => [{ t: 'ellipse', x: 0, y: y + 12, w: 40, h: 40, f: '#e4e4e9' }, pIco(10, y + 22, 20, ic, DZ_SOFT), pTxt(54, y + 13, w - 90, a, 15, { fw: 600 }), pTxt(54, y + 33, w - 90, b, 13, { f: DZ_SOFT }), pIco(w - 20, y + 23, 18, 'right', DZ_SOFT)];

// name, group, how wide (0: as wide as the frame it goes into), its nodes
const DZ_PARTS = [
  ['Düğme', 'Wireframe', 160, w => [pBox(0, 0, w, 48, { f: DZ_MAIN, rad: 10 }), pTxt(0, 14, w, 'Devam et', 15, { fw: 600, f: '#ffffff', al: 'center' })]],
  ['İkincil düğme', 'Wireframe', 160, w => [pBox(0, 0, w, 48, { f: '#ffffff', s: DZ_LINE, sw: 1.5, rad: 10 }), pTxt(0, 14, w, 'Vazgeç', 15, { fw: 600, al: 'center' })]],
  ['Giriş kutusu', 'Wireframe', 320, w => [pTxt(0, 0, w, 'E-posta', 13, { fw: 600 }), pBox(0, 24, w, 48, { f: '#ffffff', s: DZ_LINE, sw: 1.5, rad: 10 }), pTxt(14, 38, w - 28, 'ornek@eposta.com', 15, { f: DZ_SOFT })]],
  ['Arama kutusu', 'Wireframe', 320, w => [pBox(0, 0, w, 44, { f: DZ_FILL, rad: 22 }), pIco(14, 12, 20, 'search', DZ_SOFT), pTxt(42, 12, w - 60, 'Ara', 15, { f: DZ_SOFT })]],
  ['Onay kutusu', 'Wireframe', 220, w => [pBox(0, 0, 22, 22, { f: DZ_MAIN, rad: 6 }), pIco(3, 3, 16, 'check', '#ffffff'), pTxt(32, 1, w - 32, 'Beni hatırla', 15)]],
  ['Anahtar', 'Wireframe', 52, () => [pBox(0, 0, 52, 30, { f: '#14ae5c', rad: 15 }), { t: 'ellipse', x: 25, y: 3, w: 24, h: 24, f: '#ffffff', sh: 1 }]],
  ['Üst çubuk', 'Wireframe', 0, w => w < 700
    ? [pBox(0, 0, w, 56, { f: '#ffffff' }), pIco(16, 17, 22, 'menu'), pTxt(56, 18, w - 112, 'Başlık', 16, { fw: 600, al: 'center' }), pIco(w - 38, 17, 22, 'bell'), pBox(0, 55, w, 1, { f: DZ_LINE })]
    : [pBox(0, 0, w, 72, { f: '#ffffff' }), pBox(40, 24, 24, 24, { f: DZ_MAIN, rad: 7 }), pTxt(74, 25, 120, 'Marka', 17, { fw: 700 }), pTxt(w / 2 - 170, 26, 100, 'Ürün', 15, { al: 'center' }), pTxt(w / 2 - 50, 26, 100, 'Fiyatlar', 15, { al: 'center' }), pTxt(w / 2 + 70, 26, 100, 'Hakkında', 15, { al: 'center' }), pBox(w - 160, 16, 120, 40, { f: DZ_INK, rad: 10 }), pTxt(w - 160, 26, 120, 'Giriş yap', 14, { fw: 600, f: '#ffffff', al: 'center' }), pBox(0, 71, w, 1, { f: DZ_LINE })]],
  ['Alt menü', 'Wireframe', 0, w => [pBox(0, 0, w, 72, { f: '#ffffff' }), pBox(0, 0, w, 1, { f: DZ_LINE }), ...['home', 'search', 'heart', 'user'].flatMap((ic, i) => { const x = w / 4 * i, c = i ? DZ_SOFT : DZ_MAIN; return [pIco(x + w / 8 - 12, 12, 24, ic, c), pTxt(x, 42, w / 4, ['Ana sayfa', 'Ara', 'Favoriler', 'Profil'][i], 11, { al: 'center', f: c, fw: 500 })]; })]],
  ['Karşılama', 'Wireframe', 0, w => { const s = w < 700, fs = s ? 32 : 56, x = s ? 24 : w / 2 - 400, W = s ? w - 48 : 800, h2 = s ? 84 : 73; return [pTxt(x, 48, W, 'Aklındakini hızla göster', fs, { fw: 700, al: 'center', h: h2 }), pTxt(x, 64 + h2, W, 'Kısa bir açıklama buraya gelir. İki satırı geçmesin.', s ? 16 : 20, { f: DZ_SOFT, al: 'center', h: s ? 42 : 26 }), pBox(w / 2 - 85, 130 + h2, 170, 52, { f: DZ_MAIN, rad: 12 }), pTxt(w / 2 - 85, 146 + h2, 170, 'Hemen başla', 16, { fw: 600, f: '#ffffff', al: 'center' })]; }],
  ['Bilgi kartı', 'Wireframe', 320, w => [pBox(0, 0, w, 320, { f: '#ffffff', rad: 16, sh: 1 }), { t: 'image', x: 12, y: 12, w: w - 24, h: 170, rad: 10, f: '#e4e4e9' }, pTxt(20, 200, w - 40, 'Kart başlığı', 18, { fw: 600 }), pTxt(20, 230, w - 40, 'Kısa bir açıklama', 14, { f: DZ_SOFT }), pTxt(20, 274, w - 40, 'Ayrıntılar', 14, { fw: 600, f: DZ_MAIN })]],
  ['Liste', 'Wireframe', 342, w => [0, 1, 2].flatMap(i => [...pRow(i * 64, w, ['mail', 'cal', 'pin'][i], ['Mesajlar', 'Takvim', 'Konum'][i], 'İkinci satır'), ...(i < 2 ? [pBox(54, i * 64 + 64, w - 54, 1, { f: DZ_LINE })] : [])])],
  ['Pencere', 'Wireframe', 340, w => [pBox(0, 0, w, 196, { f: '#ffffff', rad: 18, sh: 3 }), pTxt(24, 26, w - 48, 'Silinsin mi?', 19, { fw: 700 }), pTxt(24, 60, w - 48, 'Bu işlem geri alınamaz.', 15, { f: DZ_SOFT }), pBox(24, 124, (w - 60) / 2, 46, { f: DZ_FILL, rad: 10 }), pTxt(24, 137, (w - 60) / 2, 'Vazgeç', 15, { fw: 600, al: 'center' }), pBox(w / 2 + 6, 124, (w - 60) / 2, 46, { f: '#e5484d', rad: 10 }), pTxt(w / 2 + 6, 137, (w - 60) / 2, 'Sil', 15, { fw: 600, f: '#ffffff', al: 'center' })]],
  ['Profil resmi', 'Wireframe', 56, w => [{ t: 'ellipse', x: 0, y: 0, w, h: w, f: '#dfe3ea' }, pIco(w * .25, w * .25, w * .5, 'user', '#6d7684')]],
  ['Görsel yeri', 'Wireframe', 320, w => [{ t: 'image', x: 0, y: 0, w, h: Math.round(w * .62), rad: 12, f: '#e4e4e9' }]],
  ['Etiket', 'Wireframe', 84, w => [pBox(0, 0, w, 28, { f: '#e5f4ff', rad: 14 }), pTxt(0, 6, w, 'Yeni', 12.5, { fw: 600, f: '#0768b5', al: 'center' })]],
  ['İlerleme', 'Wireframe', 320, w => [pTxt(0, 0, w, 'Adım 2 / 3', 13, { fw: 600 }), pBox(0, 26, w, 8, { f: '#e4e4e9', rad: 4 }), pBox(0, 26, w * .66, 8, { f: DZ_MAIN, rad: 4 })]],
  ['Alıntı', 'Sosyal medya', 880, w => [pTxt(0, 0, 200, '“', 200, { fw: 800, f: '#ffcd29', h: 150, lh: .8 }), pTxt(0, 170, w, 'Küçük adımlar da ilerlemedir.', 84, { fw: 700, h: 200, lh: 1.15 }), pBox(0, 410, 80, 6, { f: DZ_INK, rad: 3 }), pTxt(0, 440, w, '@kullaniciadi', 34, { f: DZ_SOFT, fw: 500 })]],
  ['Duyuru', 'Sosyal medya', 880, w => [pBox(0, 0, w, 560, { f: '#6d4aff', f2: '#ff5fa2', fa: 35, rad: 48 }), pBox(56, 56, 190, 60, { f: '#ffffff', rad: 30 }), pTxt(56, 68, 190, 'Yeni', 28, { fw: 700, al: 'center' }), pTxt(56, 190, w - 112, 'Büyük haber burada', 88, { fw: 800, f: '#ffffff', h: 200, lh: 1.1 }), pTxt(56, 440, w - 112, 'Ayrıntılar bağlantıda', 34, { f: '#ffffff', fw: 500 })]],
  ['Madde listesi', 'Sosyal medya', 880, w => [pTxt(0, 0, w, '3 kolay adım', 76, { fw: 800 }), ...[0, 1, 2].flatMap(i => [{ t: 'ellipse', x: 0, y: 150 + i * 140, w: 88, h: 88, f: ['#ffe580', '#a7dbff', '#aeebb9'][i] }, pTxt(0, 170 + i * 140, 88, String(i + 1), 38, { fw: 700, al: 'center' }), pTxt(120, 170 + i * 140, w - 120, ['Birini seç', 'Küçük başla', 'Bitince kutla'][i], 40, { fw: 600 })])]],
  ['Profil satırı', 'Sosyal medya', 520, w => [{ t: 'image', x: 0, y: 0, w: 96, h: 96, rad: 48, f: '#dfe3ea' }, pTxt(120, 14, w - 120, 'Ad Soyad', 32, { fw: 700 }), pTxt(120, 54, w - 120, '@kullaniciadi', 26, { f: DZ_SOFT })]],
];

// The nodes of a part, in a group of its own.
function dzPart(name, wide) {
  const [n, , w, make] = DZ_PARTS.find(p => p[0] === name), W = w || wide || 390;
  return [{ id: 'g', t: 'group', n: tr(n), z: 0 }, ...make(W).map((k, i) => ({ id: 'k' + i, p: 'g', z: i + 1, ...k }))];
}

/* ---------- sections of a site ---------- */

// Built from frames that lay out what is in them, so they fit any width and go out as a real web page.
// A node here is written with its children: [{…fields}, child, child, …].
const sTxt = (tx, fs, o = {}) => [{ t: 'text', tx: tr(tx), fs, f: DZ_INK, aw: true, ...o }];
const sPar = (tx, fs, o = {}) => sTxt(tx, fs, { aw: null, sx: true, lh: 1.5, f: '#5b5b66', ...o });
const sRow = (o, ...k) => [{ t: 'frame', nc: true, lay: 'row', ai: 'center', hw: true, hh: true, ...o }, ...k];
const sCol = (o, ...k) => [{ t: 'frame', nc: true, lay: 'col', hw: true, hh: true, ...o }, ...k];
const sBtn = (tx, main, ln, o = {}) => sRow({ n: tr(tx), pt: 13, pb: 13, pl: 22, pr: 22, rad: 10, jc: 'center', ln, ...(main ? { f: DZ_MAIN } : { f: '#ffffff', s: DZ_LINE, sw: 1.5 }), ...o }, sTxt(tx, 16, { fw: 600, f: main ? '#ffffff' : DZ_INK }));
const sTo = name => '#' + dzSlug(tr(name));
const sPad = w => (w < 700 ? { pl: 24, pr: 24 } : { pl: 80, pr: 80 });
const sSec = (name, w, o, ...k) => sCol({ n: tr(name), hw: null, w, sx: true, f: '#ffffff', pt: w < 700 ? 56 : 88, pb: w < 700 ? 56 : 88, gap: w < 700 ? 28 : 48, ...sPad(w), ...o }, ...k);
const sHead = (w, a, b) => sCol({ hw: null, sx: true, gap: 12, ai: 'center' }, sPar(a, w < 700 ? 30 : 42, { fw: 700, f: DZ_INK, al: 'center', lh: 1.2 }), sPar(b, 18, { al: 'center' }));
const sCard = o => ({ hw: null, sx: true, sy: true, hh: null, f: '#f7f7f9', rad: 18, pt: 28, pr: 28, pb: 28, pl: 28, gap: 12, ...o });
const DZ_SITE = {
  'Site menüsü': w => [{ ...sSec('Menü', w)[0], lay: 'row', ai: 'center', jc: 'between', pt: 18, pb: 18, gap: 16 },
    sRow({ n: 'Logo', gap: 10 }, [{ t: 'rect', w: 28, h: 28, rad: 8, f: DZ_MAIN }], sTxt('Marka', 19, { fw: 700 })),
    ...(w < 700 ? [[{ t: 'icon', ic: 'menu', w: 26, h: 26, s: DZ_INK }]] : [sRow({ n: tr('Bağlantılar'), gap: 32 }, sTxt('Neler var', 16, { ln: sTo('Neler var') }), sTxt('Fiyatlar', 16, { ln: sTo('Fiyatlar') }), sTxt('Hakkında', 16, { ln: sTo('Hakkında') })), sBtn('Hemen başla', true, sTo('Fiyatlar'), { pt: 10, pb: 10, pl: 18, pr: 18 })])],
  'Site karşılama': w => sSec('Karşılama', w, { ai: 'center', gap: 22, pt: w < 700 ? 64 : 120, pb: w < 700 ? 64 : 120, f: '#f3f8ff', f2: '#ffffff', fa: 90 },
    sPar('Aklındakini hızla göster', w < 700 ? 38 : 68, { fw: 800, f: DZ_INK, al: 'center', lh: 1.1, ls: -1 }), sPar('Kısa bir açıklama buraya gelir. İki satırı geçmesin.', w < 700 ? 17 : 21, { al: 'center' }),
    sRow({ n: tr('Düğmeler'), gap: 12, jc: 'center' }, sBtn('Hemen başla', true, sTo('Fiyatlar')), sBtn('Daha fazla', false, sTo('Neler var')))),
  'Neler var': w => sSec('Neler var', w, {}, sHead(w, 'Neler yapabilirsin?', 'Üç kısa madde, daha fazlası değil.'),
    [{ t: 'frame', n: tr('Kartlar'), nc: true, lay: 'grid', gc: w < 700 ? 1 : 3, gap: w < 700 ? 16 : 24, hh: true, sx: true, mb: true }, ...[['star', 'Kolay', 'İlk dakikada kullanmaya başlarsın.'], ['heart', 'Sade', 'Ekranda yalnız gerekli olan durur.'], ['share', 'Birlikte', 'Aynı sayfada ekibinle çalışırsın.']].map(([ic, a, b]) => sCol(sCard({ n: tr(a) }), [{ t: 'icon', ic, w: 32, h: 32, s: DZ_MAIN }], sPar(a, 21, { fw: 700, f: DZ_INK }), sPar(b, 16)))]),
  'Görsel ve yazı': w => { const pic = [{ t: 'image', w: 560, h: w < 700 ? 240 : 380, sx: true, rad: 20, f: '#e4e4e9' }], text = sCol({ n: tr('Yazı'), hw: null, sx: true, gap: 16 }, sPar('Bizi biraz tanı', w < 700 ? 30 : 42, { fw: 700, f: DZ_INK, lh: 1.2 }), sPar('Buraya birkaç cümleyle kim olduğunu ve neden bu işi yaptığını yaz. Kısa tutmak okunmasını kolaylaştırır.', 18), sBtn('Daha fazla', false)); return sSec('Hakkında', w, w < 700 ? { gap: 28 } : { lay: 'row', ai: 'center', gap: 64, mb: true }, pic, text); },
  'Fiyatlar': w => sSec('Fiyatlar', w, { f: '#f7f7f9' }, sHead(w, 'Sana uyanı seç', 'İstediğin zaman değiştirebilirsin.'),
    (w < 700 ? sCol : sRow)({ n: tr('Kartlar'), hw: null, sx: true, ai: null, gap: 24, mb: w >= 700 || null }, ...[['Başlangıç', '₺0', ['1 proje', 'Temel destek']], ['Standart', '₺149', ['Sınırsız proje', 'Hızlı destek', 'Ekip paylaşımı']], ['Ekip', '₺399', ['Her şey dahil', 'Öncelikli destek']]].map(([a, b, list], i) => sCol(sCard({ n: tr(a), f: '#ffffff', s: i === 1 ? DZ_MAIN : DZ_LINE, sw: i === 1 ? 2 : 1, gap: 18 }), sPar(a, 18, { fw: 600, f: DZ_INK }), sPar(b, 44, { fw: 800, f: DZ_INK, lh: 1.1 }),
      sCol({ n: tr('Liste'), hw: null, hh: null, sx: true, sy: true, gap: 10 }, ...list.map(x => sRow({ hw: null, sx: true, gap: 10 }, [{ t: 'icon', ic: 'check', w: 18, h: 18, s: DZ_MAIN }], sPar(x, 16)))), sBtn('Seç', i === 1, '', { hw: null, sx: true }))))),
  'Çağrı': w => sSec('Çağrı', w, {}, sCol({ n: tr('Kutu'), hw: null, sx: true, f: '#4b2fd6', f2: '#0d99ff', fa: 25, rad: 28, pt: w < 700 ? 44 : 72, pb: w < 700 ? 44 : 72, pl: 28, pr: 28, gap: 18, ai: 'center' }, sPar('Hazırsan başlayalım', w < 700 ? 30 : 46, { fw: 800, f: '#ffffff', al: 'center', lh: 1.15 }), sPar('Kurulum yok, kredi kartı yok.', 18, { f: '#ffffff', al: 'center' }), sBtn('Hemen başla', false, sTo('Fiyatlar'), { s: null, sw: null }))),
  'Alt bilgi': w => [{ ...sSec('Alt bilgi', w)[0], lay: 'row', ai: 'center', jc: w < 700 ? 'center' : 'between', wr: true, pt: 32, pb: 32, gap: 24, f: '#1e1e1e' }, sTxt('© 2026 Marka', 15, { f: '#b9b9c2' }), sRow({ n: tr('Bağlantılar'), gap: 24 }, sTxt('İletişim', 15, { f: '#ffffff', ln: 'mailto:merhaba@example.com' }), sTxt('Gizlilik', 15, { f: '#ffffff' }))],
};
const dzIsSite = name => name in DZ_SITE || name === 'Bütün site';
// The nodes of a section (or of the whole site) for this width, laid out, counting from its own corner.
function dzSection(name, w) {
  const nodes = [], map = new Map(), kids = new Map();
  const put = ([n, ...list], p, z) => {
    const s = { x: 0, y: 0, w: 10, h: 10, ...n, id: 's' + nodes.length, z }; if (p) s.p = p; for (const k in s) if (s[k] == null || s[k] === '') delete s[k];
    if (s.t === 'text') Object.assign(s, dzTextFit(s)); nodes.push(s); map.set(s.id, s); kids.set(s.id, []); if (p) kids.get(p).push(s.id); list.forEach((k, i) => put(k, s.id, i + 1));
  };
  put(name === 'Bütün site' ? [{ t: 'frame', n: 'Site', lay: 'col', hh: true, w, f: '#ffffff' }, ...Object.keys(DZ_SITE).map(k => DZ_SITE[k](w))] : DZ_SITE[name](w));
  for (const op of dzFlowRun('s0', { node: id => map.get(id), kids: id => kids.get(id) || [], bounds: () => null, off: () => ({ x: 0, y: 0 }) })) for (const k in op.s) op.s[k] === null ? delete map.get(op.id)[k] : map.get(op.id)[k] = op.s[k];
  return nodes;
}
