// Base Turkish copy for the landing page's animated demo and comparison table.
// Other languages live in /static/landing-i18n/<code>.js and are loaded on demand.

export const STRINGS_TR = {
  'lang.title': 'Dil',
  'lang.search': 'Dil ara…',
  'lang.empty': 'Sonuç yok',
  'st.stop': 'Hareketi durdur',
  'st.start': 'Hareketi başlat',
};

export const DEMO_TR = {
  intro: 'Bir dakikada PurJam: gerçek bir çalışma anı.',
  captions: [
    'Çift tıkla, aklındakini yaz. Arkadaşın da aynı anda ekliyor.',
    'Bir görsel ekle; ilham hep gözünün önünde dursun.',
    'Notları oklarla bağla, işin akışı ortaya çıksın.',
    '⌘K ile her şeyi bul: not, görev, belge.',
    'Karar veremiyor musun? "Şimdi ne?" sıradakini seçsin.',
    'Büyük işi beş dakikalık adımlara böl.',
    'Odak rotası, zamanlayıcı ve lo-fi. Sadece sıradakine bak.',
  ],
  board: 'Ana pano', canvases: 'Canvaslar', next: '✨ Şimdi ne?', share: 'Paylaş',
  note: 'NOT', you: 'Sen', now: 'şimdi',
  n1: ['Sunum hazırla', 'Cuma 10:00 toplantısı'],
  n2: ["Mail'e cevap", 'Ayşe Hanım bekliyor'],
  n3: ['Faturayı öde', 'Son gün yarın'],
  n4: ['Su iç 💧', 'Her saat bir bardak'],
  img: 'ilham.jpg',
  query: 'fatura', hit: ['Fatura', 'yı öde'], hit2: ['Fatura', ' klasörü'], kindNote: 'Not', kindDoc: 'Belge',
  pickMeta: '~25 dk · en önemlisi bu',
  split: '✂️ Adımlara böl',
  steps: ['Slaytları aç', 'Başlığı yaz', '3 ana madde ekle'],
  lofi: 'Lo-fi · yağmurlu kafe',
  roomTasks: ['Tez', 'Kod', 'Mail', 'Çizim', 'Fatura', 'Okuma'],
  toast: '🎉 1. durak bitti! Sıradaki: Faturayı öde',
};

export const COMPARE_MARKS = [
  ['yes', 'yes'],
  ['yes', 'partial'],
  ['yes', 'no'],
  ['yes', 'partial'],
  ['yes', 'no'],
  ['yes', 'no'],
  ['yes', 'yes'],
  ['yes', 'yes'],
  ['yes', 'yes'],
  ['yes', 'partial'],
  ['yes', 'partial'],
  ['partial', 'yes'],
  ['yes', 'yes'],
  ['no', 'yes'],
  ['yes', 'partial'],
  ['yes', 'partial'],
];

export const COMPARE_TR = {
  rows: [
    ['Not, bölüm, şekil, bağlantı', 'Hepsi var', 'Temel araçlar'],
    ['Görev, kanban, takvim', 'Hazır kart türleri', 'Tablo ve widget ile'],
    ['"Şimdi ne?" ve adımlara bölme', 'Sıradakini seçer, işi böler', 'Yok'],
    ['Odak rotası ve zamanlayıcı', 'Rota, sayaç, sakin sesler', 'Toplantı sayacı ve müzik'],
    ['Bugün paneli ve seriler', 'Günlük görünüm, seri sayacı', 'Yok'],
    ['Birlikte odaklanma odası', 'Özel oda', 'Yok'],
    ['Sesli sohbet', '6 kişiye kadar', 'Ücretli planlarda'],
    ['Damga ve oylama', 'Damga ve oy sayısı', 'Gizli oylama oturumları'],
    ['Yorum, @bahsetme, imleç sohbeti', 'Var', 'Var'],
    ['Kendi rollerin ve gizleme', 'Rol başına izin, gizli kart ve sayfa', 'Görüntüleme ve düzenleme rolleri'],
    ['Yazı kanalları', 'Dosya da gönderilen kanallar', 'Yorumlar ve imleç sohbeti'],
    ['Şablonlar', 'Hazır şablon ve diyagramlar', '300+ şablon'],
    ['Yapay zekâ', 'Kendi kullandığını bağlarsın', 'Diyagram üreten ajan'],
    ['Eklenti ve entegrasyonlar', 'Sade, kapalı set', 'Jira, GitHub, Slack…'],
    ['Şifreli tuval ve yedek', 'Şifre, saatlik yedek', 'Özel klasör ücretli'],
    ['Fiyat', 'Her şey $0', 'Ücretsiz katman, fazlası ücretli'],
  ],
  pur: [
    'Tuvalin sadece beyin fırtınası değil, gününü de yönetsin istiyorsan.',
    'Zamanlayıcı, sakin sesler ve birlikte odaklanma odasıyla odaklanmak istiyorsan.',
    'Eklenti yığını olmayan, sade ve tek amaçlı bir araç arıyorsan.',
  ],
  fig: [
    'Ekibin zaten Figma kullanıyor; şablon, yapay zekâ ve Jira/Slack lazım.',
    'Büyük atölyeler yürütüyorsun: çok katılımcı ve gizli oylama.',
  ],
};
