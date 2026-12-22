// Mermaid diagrams on the canvas: a card that keeps its code, a window to write
// it with a live preview, and ready-made templates.

const dgTR = () => (document.documentElement.lang || 'tr').startsWith('tr');
const dg = (tr, en) => dgTR() ? tr : en;
// Sample text inside a diagram is Turkish or English; the names are translated like the rest of the app.
const DIAGRAMS = [
  ['Akış şeması', 'Adımlar ve kararlar', () => dg(`flowchart TD
  A([Başla]) --> B[İşi seç]
  B --> C{5 dakikada biter mi?}
  C -->|Evet| D[Hemen yap]
  C -->|Hayır| E[Küçük adımlara böl]
  E --> F[İlk adımı yap]
  D --> G([Bitti 🎉])
  F --> G`, `flowchart TD
  A([Start]) --> B[Pick a task]
  B --> C{Done in 5 minutes?}
  C -->|Yes| D[Do it now]
  C -->|No| E[Split into small steps]
  E --> F[Do the first step]
  D --> G([Done 🎉])
  F --> G`)],
  ['Zihin haritası', 'Bir fikrin dalları', () => dg(`mindmap
  root((Yeni proje))
    Fikirler
      İsim
      Logo
    İşler
      Tasarım
      Kod
      Test
    Kişiler
      Ekip
      Müşteri
    Riskler
      Zaman
      Bütçe`, `mindmap
  root((New project))
    Ideas
      Name
      Logo
    Work
      Design
      Code
      Test
    People
      Team
      Client
    Risks
      Time
      Budget`)],
  ['Sıra diyagramı', 'Kim kime ne söylüyor', () => dg(`sequenceDiagram
  actor K as Kullanıcı
  participant S as Site
  participant V as Veritabanı
  K->>S: Giriş yap
  S->>V: Hesabı bul
  V-->>S: Hesap bilgisi
  alt Şifre doğru
    S-->>K: Hoş geldin
  else Şifre yanlış
    S-->>K: Tekrar dene
  end`, `sequenceDiagram
  actor U as User
  participant S as Site
  participant D as Database
  U->>S: Log in
  S->>D: Find account
  D-->>S: Account
  alt Password is right
    S-->>U: Welcome
  else Password is wrong
    S-->>U: Try again
  end`)],
  ['Gantt planı', 'İşler takvimde', () => { const d = n => { const t = new Date(Date.now() + n * 864e5); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }; return dg(`gantt
  title Proje planı
  dateFormat YYYY-MM-DD
  axisFormat %d.%m
  section Hazırlık
  Araştırma :a1, ${d(0)}, 3d
  Taslak :a2, after a1, 2d
  section Yapım
  Tasarım :b1, after a2, 4d
  Geliştirme :b2, after b1, 6d
  section Yayın
  Test :c1, after b2, 2d
  Yayınla :milestone, after c1, 0d`, `gantt
  title Project plan
  dateFormat YYYY-MM-DD
  axisFormat %d.%m
  section Prepare
  Research :a1, ${d(0)}, 3d
  Draft :a2, after a1, 2d
  section Build
  Design :b1, after a2, 4d
  Development :b2, after b1, 6d
  section Launch
  Testing :c1, after b2, 2d
  Release :milestone, after c1, 0d`); }],
  ['Durum diyagramı', 'Bir işin geçtiği durumlar', () => dg(`stateDiagram-v2
  s1: Yapılacak
  s2: Yapılıyor
  s3: Kontrolde
  s4: Bitti
  [*] --> s1
  s1 --> s2: başla
  s2 --> s3: gönder
  s3 --> s2: düzelt
  s3 --> s4: onayla
  s4 --> [*]`, `stateDiagram-v2
  s1: To do
  s2: Doing
  s3: In review
  s4: Done
  [*] --> s1
  s1 --> s2: start
  s2 --> s3: submit
  s3 --> s2: fix
  s3 --> s4: approve
  s4 --> [*]`)],
  ['Zaman çizelgesi', 'Olaylar sırayla', () => dg(`timeline
  title Yol haritası
  Ocak : Fikir : Araştırma
  Şubat : Tasarım
  Mart : İlk sürüm : Geri bildirim
  Nisan : Yayın`, `timeline
  title Roadmap
  January : Idea : Research
  February : Design
  March : First version : Feedback
  April : Launch`)],
  ['Öncelik matrisi', 'Önemli mi, acil mi?', () => dg(`quadrantChart
  title Öncelik matrisi
  x-axis "Acil değil" --> "Acil"
  y-axis "Önemsiz" --> "Önemli"
  quadrant-1 "Hemen yap"
  quadrant-2 "Planla"
  quadrant-3 "Bırak"
  quadrant-4 "Devret"
  "Fatura": [0.85, 0.8]
  "Spor": [0.25, 0.75]
  "Bildirimler": [0.75, 0.25]
  "Eski e-postalar": [0.2, 0.2]`, `quadrantChart
  title Priority matrix
  x-axis "Not urgent" --> "Urgent"
  y-axis "Not important" --> "Important"
  quadrant-1 "Do now"
  quadrant-2 "Plan"
  quadrant-3 "Drop"
  quadrant-4 "Delegate"
  "Bill": [0.85, 0.8]
  "Exercise": [0.25, 0.75]
  "Notifications": [0.75, 0.25]
  "Old emails": [0.2, 0.2]`)],
  ['Pasta grafiği', 'Bütünün parçaları', () => dg(`pie showData
  title Günüm nasıl geçti?
  "Odak" : 4
  "Toplantı" : 2
  "Mola" : 1
  "Dağıldım" : 3`, `pie showData
  title Where did my day go?
  "Focus" : 4
  "Meetings" : 2
  "Breaks" : 1
  "Distracted" : 3`)],
  ['Kullanıcı yolculuğu', 'Adım adım deneyim', () => dg(`journey
  title Alışveriş deneyimi
  section Keşfet
    Siteyi aç: 5: Müşteri
    Ürün ara: 3: Müşteri
  section Satın al
    Sepete ekle: 4: Müşteri
    Ödeme yap: 2: Müşteri, Destek`, `journey
  title Shopping experience
  section Discover
    Open the site: 5: Customer
    Search a product: 3: Customer
  section Buy
    Add to cart: 4: Customer
    Pay: 2: Customer, Support`)],
  ['Veritabanı şeması', 'Tablolar ve ilişkiler', () => `erDiagram
  USER ||--o{ CANVAS : owns
  CANVAS ||--|{ CARD : contains
  USER {
    string id PK
    string name
    string email
  }
  CANVAS {
    string id PK
    string title
  }
  CARD {
    string id PK
    string text
    int color
  }`],
  ['Sınıf diyagramı', 'Sınıflar ve bağları', () => `classDiagram
  class Card {
    +String title
    +move(x, y)
  }
  class Note {
    +String body
    +addStep()
  }
  class Image {
    +String url
  }
  Card <|-- Note
  Card <|-- Image
  Canvas "1" *-- "many" Card`],
  ['Git dalları', 'Dallar ve birleşmeler', () => `gitGraph
  commit id: "init"
  branch feature
  checkout feature
  commit id: "design"
  commit id: "code"
  checkout main
  commit id: "hotfix"
  merge feature
  commit id: "release" tag: "v1.0"`],
];
W_ICON.diagram = '<rect x="8.5" y="3.5" width="7" height="5" rx="1.2"/><rect x="3" y="15.5" width="7" height="5" rx="1.2"/><rect x="14" y="15.5" width="7" height="5" rx="1.2"/><path d="M12 8.5V12M6.5 15.5V12h11v3.5"/>';
W_ART.diagram = () => `<span class="mini mDiagram"><svg viewBox="0 0 92 64"><path d="M46 20v12M22 44V32h48v12" fill="none" stroke="var(--dim)" stroke-width="1.6"/><rect x="32" y="8" width="28" height="13" rx="3" fill="#80caff"/><rect x="9" y="43" width="26" height="13" rx="3" fill="#ffd966"/><rect x="57" y="43" width="26" height="13" rx="3" fill="#85e0a3"/></svg></span>`;

const dgSize = d => { const k = Math.min(1, 900 / d.w, 900 / d.h); return { w: Math.max(60, Math.round(d.w * k)) + 32, h: Math.max(60, Math.round(d.h * k)) + 32 }; };
const dgClean = s => String(s || '').replace(/^\s*```(?:mermaid)?[ \t]*\n/, '').replace(/\n?```\s*$/, '').replace(/\r/g, '').trimEnd();
const dgStart = /^(?:\s*(?:%%[^\n]*|---[\s\S]*?\n---)\s*\n)*\s*(?:(?:flowchart|graph)\s+(?:TB|TD|BT|RL|LR)\b|sequenceDiagram\b|classDiagram(?:-v2)?\b|stateDiagram(?:-v2)?\b|erDiagram\b|gantt\b\s*\n|pie\b.*\n|mindmap\s*\n|timeline\s*\n|journey\s*\n|gitGraph\b|quadrantChart\s*\n)/;
const isMermaid = s => /^\s*```mermaid\b/.test(s) || dgStart.test(s);
const dgWhy = e => String(e?.message || e).split('\n').slice(0, 4).join('\n').slice(0, 300);

function sendDiagram(code, name, size, at = roomFor(size.w, size.h)) {
  send({ type: 'mermaid', name, x: Math.round(at.x - size.w / 2), y: Math.round(at.y - size.h / 2), w: size.w, h: size.h, data: { body: code } });
}

/* ---------- the card ---------- */
const _paintCardD = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind !== 'mermaid') return _paintCardD(el, c, lockedBy, handles, routeIdx);
  const grips = handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : '';
  const show = html => { const old = el.querySelector('.dgBox'); if (old) old.innerHTML = html; };
  const last = el._dg; // the picture stays up while a new one is drawn
  el.innerHTML = `<div class="dgBox" role="img" aria-label="${esc(c.title)}">${last ? `<img src="${last}" alt="" draggable="false">` : '<span class="dgWait">Diyagram çiziliyor…</span>'}</div>${grips}`;
  const code = c.body;
  drawMermaid(code).then(d => {
    if (card(c.id)?.body !== code) return;
    if (el._dg !== d.url || !el.querySelector('.dgBox img')) { el._dg = d.url; show(`<img src="${d.url}" alt="" draggable="false">`); }
  }).catch(e => {
    if (card(c.id)?.body !== code) return;
    el._dg = ''; show(`<div class="dgErr"><b>Bu diyagram çizilemedi</b><pre data-user>${esc(dgWhy(e))}</pre></div>`);
  });
};
new MutationObserver(() => { // another theme: draw again in its colours
  for (const c of S.board?.cards || []) if (c.kind === 'mermaid') { const el = cardEls.get(c.id); if (el) el.dataset.key = ''; }
  if (S.board) scheduleRender();
}).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ---------- the window: templates, code, live preview ---------- */
function openDiagram(c, start) {
  if (c?.locked) return toast('Katman kilitli');
  if (c?.owner && c.owner !== S.me) return toast('Bu kart şu an düzenleniyor');
  const first = start ?? DIAGRAMS[0];
  const code0 = c ? c.body : typeof first === 'string' ? first : first[2]();
  let picked = c || typeof first === 'string' ? '' : first[0], drawn = null, t = 0;
  modal(`<h2>Mermaid diyagramı</h2>
    <div class="dgTpls" role="group" aria-label="Hazır şablonlar">${DIAGRAMS.map(([n, d], i) => `<button data-dgt="${i}" class="${n === picked ? 'on' : ''}" title="${esc(d)}">${esc(n)}</button>`).join('')}</div>
    <div class="dgEdit"><textarea id="dgCode" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="20000" aria-label="Mermaid kodu"></textarea>
      <div class="dgView" id="dgView" aria-live="polite"></div></div>
    <p class="dgMsg" id="dgMsg" data-user></p>
    <div class="mFoot"><a href="https://mermaid.js.org/intro/syntax-reference.html" target="_blank" rel="noopener">Yazım rehberi</a><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep disabled>${c ? 'Kaydet' : 'Canvasa ekle'}</button></div>`, async act => {
    if (act !== 'ok' || !drawn) return false;
    const code = dgClean(inp.value);
    if (c) {
      const now = card(c.id); if (!now) { closeModal(); return false; }
      if (now.owner && now.owner !== S.me) { toast('Bu kart şu an düzenleniyor'); return false; }
      if (code !== now.body) {
        // keep the zoom it was given: only the shape follows the new drawing
        const s = dgSize(drawn), was = await drawMermaid(now.body).then(dgSize, () => s), k = was.w ? now.w / was.w : 1;
        quickWrite(now, { body: code, ...(picked ? { title: tr(picked) } : {}) });
        send({ type: 'resize', id: c.id, x: now.x, y: now.y, w: Math.round(s.w * k), h: Math.round(s.h * k) });
      }
    } else sendDiagram(code, tr(picked || 'Diyagram'), dgSize(drawn));
    closeModal();
    return false;
  });
  $('#modalBox').classList.add('dgModal');
  const inp = $('#dgCode'), view = $('#dgView'), msg = $('#dgMsg'), ok = $('#modalBox [data-act="ok"]');
  inp.value = code0;
  const refresh = async () => {
    const code = dgClean(inp.value);
    if (!code.trim()) { drawn = null; ok.disabled = true; view.innerHTML = ''; msg.textContent = ''; return; }
    if (!view.firstChild) view.innerHTML = '<span class="dgWait">Diyagram çiziliyor…</span>';
    try {
      const d = await drawMermaid(code);
      if (!inp.isConnected || dgClean(inp.value) !== code) return;
      drawn = d; ok.disabled = false; msg.textContent = '';
      view.innerHTML = `<img src="${d.url}" alt="">`; view.classList.remove('old');
    } catch (e) {
      if (!inp.isConnected || dgClean(inp.value) !== code) return;
      drawn = null; ok.disabled = true; msg.textContent = dgWhy(e); view.classList.add('old');
    }
  };
  inp.addEventListener('input', () => { ok.disabled = true; clearTimeout(t); t = setTimeout(refresh, 350); });
  inp.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); inp.setRangeText('  ', inp.selectionStart, inp.selectionEnd, 'end'); }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); ok.click(); }
    if (e.key === 'Escape') closeModal();
  });
  $('.dgTpls').addEventListener('click', e => {
    const b = e.target.closest('[data-dgt]'); if (!b) return;
    const x = DIAGRAMS[+b.dataset.dgt], mine = dgClean(inp.value) !== dgClean(code0) && !DIAGRAMS.some(k => dgClean(k[2]()) === dgClean(inp.value));
    if (mine && !b.classList.contains('sure')) { b.classList.add('sure'); msg.textContent = tr('Yazdıkların silinecek: değiştirmek için şablona bir daha tıkla'); return; }
    picked = x[0]; $$('.dgTpls button').forEach(k => { k.classList.toggle('on', k === b); k.classList.remove('sure'); });
    inp.value = x[2](); msg.textContent = ''; refresh();
  });
  refresh(); inp.focus(); inp.setSelectionRange(0, 0);
}
const _closeModalD = closeModal;
closeModal = function () { $('#modalBox').classList.remove('dgModal'); _closeModalD(); };
const _modalD = modal;
modal = function (...a) { $('#modalBox').classList.remove('dgModal'); return _modalD(...a); };

const _startEditingD = startEditing;
startEditing = function (id) {
  const c = card(id);
  if (c?.kind === 'mermaid') { openDiagram(c); return; }
  return _startEditingD(id);
};

/* ---------- paste ---------- */
// Mermaid code pasted on the canvas becomes a diagram
addEventListener('paste', e => {
  if (e.defaultPrevented || editingText(e) || !S.board || !$('#modal').hidden || !canEditHere()) return;
  const text = e.clipboardData?.getData('text/plain') || '';
  if (!isMermaid(text) || /data-purjam=/.test(e.clipboardData.getData('text/html') || '')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const code = dgClean(text).slice(0, 20000);
  drawMermaid(code).then(d => sendDiagram(code, tr('Diyagram'), dgSize(d)), () => openDiagram(null, code));
}, true);
