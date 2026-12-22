'use strict';
// Someone's own AI at work on the canvas (agent.go): its cursor goes from card
// to card, cards pop in and are written before your eyes, connectors draw
// themselves, and a small bar says what it is doing, with follow, stop and
// undo. Below that, the "Connect your AI" window.

const aiStill = matchMedia('(prefers-reduced-motion: reduce)');
const aiRuns = new Map(); // agent id → what it is doing, for the bars
let aiQueue = [];         // steps to show with the next drawing
const aiLinks = new Map(); // connector id → when it began to draw itself
const AI_EASE = 'cubic-bezier(.2,.9,.3,1.2)';

/* ---------- steps as they come ---------- */

const _onMessageAI = onMessage;
onMessage = function (m) { _onMessageAI(m); if (m.ai) aiEvent(m); };
function aiEvent(m) {
  let r = aiRuns.get(m.from);
  if (m.ai === 'start' || !r) {
    r = { follow: r ? r.follow : localStorage.aiFollow === '1', n: 0, steps: m.steps || 0 };
    aiRuns.delete(m.from); aiRuns.set(m.from, r);
  }
  clearTimeout(r.timer);
  Object.assign(r, { id: m.from, name: m.name, mine: !!m.mine, canvas: m.canvas, canvasName: m.canvasName, state: 'on' });
  if (m.say) r.say = m.say; else if (m.ai === 'start') r.say = '';
  if (m.ai === 'end') {
    r.state = 'done'; r.did = m.did || {}; r.page = m.page; r.box = { x: m.x, y: m.y, w: m.w, h: m.h };
    const some = Object.values(r.did).some(Boolean);
    r.timer = setTimeout(() => { aiRuns.delete(m.from); paintAI(); }, some ? 16000 : 600);
  } else if (m.ai === 'say') r.timer = setTimeout(() => { aiRuns.delete(m.from); paintAI(); }, 30000);
  else {
    r.timer = setTimeout(() => { aiRuns.delete(m.from); paintAI(); }, 60000); // it went quiet
    if (m.ai !== 'start') {
      r.n++;
      if (m.canvas === S.canvas) { r.last = m; aiQueue.push(m); scheduleRender(); if (r.follow) aiFollow(m); }
    }
  }
  paintAI();
}
const aiIn = r => { const z = S.view.z, x = r.x * z + S.view.x, y = r.y * z + S.view.y; return x > 40 && y > 90 && x + r.w * z < innerWidth - 40 && y + r.h * z < innerHeight - 110; };
function aiShow(b, ms) {
  const z = Math.min(1, Math.max(0.15, Math.min((innerWidth - 160) / Math.max(b.w, 1), (innerHeight - 260) / Math.max(b.h, 1))));
  animateView({ z, x: innerWidth / 2 - (b.x + b.w / 2) * z, y: innerHeight / 2 - (b.y + b.h / 2) * z - 8 }, ms);
}
function aiFollow(m) {
  if (m.w == null || aiIn(m) || (peerPage(S.board?.people[m.from]) !== curPage())) return;
  const z = Math.min(S.view.z, 1, (innerWidth - 160) / Math.max(m.w, 1), (innerHeight - 260) / Math.max(m.h, 1));
  animateView({ z, x: innerWidth / 2 - (m.x + m.w / 2) * z, y: innerHeight / 2 - (m.y + m.h / 2) * z }, 380);
}
// Moving the canvas yourself lets go of the AI
const aiLetGo = e => { if (!e.isTrusted) return; let any = false; for (const r of aiRuns.values()) if (r.follow && r.state === 'on') { r.follow = false; any = true; } if (any) paintAI(); };
stage.addEventListener('wheel', aiLetGo, { capture: true, passive: true });
stage.addEventListener('pointerdown', aiLetGo, true);

/* ---------- drawing them ---------- */

const _renderAI = render;
render = function (...a) {
  if (!aiQueue.length || !S.board) { _renderAI(...a); return; }
  const q = aiQueue; aiQueue = [];
  if (aiStill.matches || document.hidden) { _renderAI(...a); return; }
  const were = new Map(); // where a board's items were, so they glide
  for (const m of q) {
    const el = cardEls.get(m.card);
    if (m.ai === 'edit' && el && el.classList.contains('kanban')) for (const it of el.querySelectorAll('.kbItem[data-item]')) were.set(it.dataset.item, it.getBoundingClientRect());
    if (m.ai === 'delete' && el) {
      const g = el.cloneNode(true); g.classList.add('aiGone'); g.removeAttribute('data-id'); world.append(g);
      g.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.6) rotate(4deg)' }], { duration: 320, easing: 'ease-in' }).finished.catch(() => {}).then(() => g.remove());
    }
  }
  _renderAI(...a);
  const boards = new Set();
  for (const m of q) {
    const el = cardEls.get(m.card), c = card(m.card);
    if (m.ai === 'link') { const l = S.board.links.findLast(x => x.to === m.card); if (l) { aiLinks.set(l.id, performance.now()); aiDrawLinks(); } continue; }
    if (!el || !c || c.hidden) continue;
    if (m.ai === 'add') {
      el.animate(c.kind === 'section'
        ? [{ opacity: 0, clipPath: 'inset(0 100% 100% 0)' }, { opacity: 1, clipPath: 'inset(-40px -10px -10px -10px)' }]
        : [{ opacity: 0, transform: 'translateY(16px) scale(.7) rotate(-3deg)' }, { opacity: 1, transform: 'none' }], { duration: c.kind === 'section' ? 480 : 380, easing: c.kind === 'section' ? 'ease-out' : AI_EASE });
      aiWrite(c.id);
    }
    const it = m.item && el.querySelector(`.kbItem[data-item="${CSS.escape(m.item)}"]`);
    if (el.classList.contains('kanban') && m.ai === 'edit') boards.add(el);
    if (it) it.animate([{ boxShadow: '0 0 0 2px #0d99ff, 0 4px 18px rgba(13,153,255,.45)' }, { boxShadow: '0 0 0 2px rgba(13,153,255,0), 0 4px 18px rgba(13,153,255,0)' }], { duration: 1100, easing: 'ease-out' });
    else aiRing(c);
    if (m.ai === 'edit' && !it) aiWrite(c.id);
  }
  for (const el of boards) for (const it of el.querySelectorAll('.kbItem[data-item]')) {
    const was = were.get(it.dataset.item), now = it.getBoundingClientRect(), z = S.view.z;
    if (!was) it.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: AI_EASE });
    else if (Math.hypot(was.left - now.left, was.top - now.top) > 2) it.animate([{ transform: `translate(${(was.left - now.left) / z}px, ${(was.top - now.top) / z}px)`, zIndex: 3 }, { transform: 'none', zIndex: 3 }], { duration: 420, easing: 'cubic-bezier(.3,.8,.3,1)' });
  }
};
// a glow around the card it just touched
function aiRing(c) {
  const s = sizeOf(c), el = document.createElement('div');
  el.className = 'aiRing'; Object.assign(el.style, { left: c.x + 'px', top: c.y + 'px', width: s.w + 'px', height: s.h + 'px' });
  world.append(el);
  el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.2 }, { opacity: 0 }], { duration: 1100, easing: 'ease-out' }).finished.catch(() => {}).then(() => el.remove());
}
// a connector grows from one card to the other
function aiDrawLinks() {
  const now = performance.now();
  for (const [id, t] of aiLinks) {
    if (now - t > 500) { aiLinks.delete(id); continue; }
    const p = $(`#linkLayer .linkHit[data-link="${CSS.escape(id)}"] + .link`);
    if (!p || p.dataset.ai) continue;
    p.dataset.ai = '1';
    const len = p.getTotalLength();
    const an = p.animate([{ strokeDasharray: `${len}`, strokeDashoffset: len }, { strokeDasharray: `${len}`, strokeDashoffset: 0 }], { duration: 500, easing: 'ease-out' });
    an.currentTime = now - t;
  }
}
const _renderLinksAI = renderLinks;
renderLinks = function (...a) { _renderLinksAI(...a); if (aiLinks.size) aiDrawLinks(); };

// The words appear as if typed. The text is all there from the start, only
// not yet painted (CSS highlights), so nothing jumps and links stay put.
const aiTyping = new Map(); // card → { from, ms }
let aiHide = null, aiTypeRaf = 0;
function aiWrite(id) {
  if (!window.Highlight || !CSS.highlights) return;
  if (!aiHide) { aiHide = new Highlight(); CSS.highlights.set('ai-hide', aiHide); }
  aiTyping.set(id, { from: performance.now() + 120 });
  if (!aiTypeRaf) aiTypeRaf = requestAnimationFrame(aiTypeStep);
}
function aiTypeStep(now) {
  aiTypeRaf = 0; aiHide.clear();
  for (const [id, t] of aiTyping) {
    const box = cardEls.get(id); if (!box) { aiTyping.delete(id); continue; }
    const nodes = [], w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let len = 0;
    for (let n; (n = w.nextNode());) if (n.data.trim() && n.parentElement.closest('.noteContent, .shapeText, .docBody, .specTitle, .secTitle, .codeBox, .kbTitle')) { nodes.push([n, len]); len += n.data.length; }
    t.ms ||= Math.min(1500, Math.max(260, len * 16));
    const at = Math.max(0, (now - t.from) / t.ms) * len;
    if (at >= len) { aiTyping.delete(id); continue; }
    for (const [n, start] of nodes) {
      const cut = Math.max(0, Math.floor(at - start)); if (cut >= n.data.length) continue;
      const r = new Range(); r.setStart(n, cut); r.setEnd(n, n.data.length); aiHide.add(r);
    }
  }
  if (aiTyping.size) aiTypeRaf = requestAnimationFrame(aiTypeStep);
}

/* ---------- the bar ---------- */

const aiBars = document.createElement('div'); aiBars.id = 'aiBars'; aiBars.setAttribute('role', 'status'); aiBars.setAttribute('aria-live', 'polite'); document.body.append(aiBars);
function aiDid(d) {
  const out = [];
  if (d.add) out.push(tr('{n} öğe ekledi').replace('{n}', d.add));
  if (d.edit) out.push(tr('{n} yeri değiştirdi').replace('{n}', d.edit));
  if (d.move) out.push(tr('{n} öğeyi taşıdı').replace('{n}', d.move));
  if (d.link) out.push(tr('{n} bağlantı kurdu').replace('{n}', d.link));
  if (d.delete) out.push(tr('{n} öğe sildi').replace('{n}', d.delete));
  if (d.comment) out.push(tr('Yorum yazdı'));
  return out.join(' · ') || tr('Bitti');
}
function paintAI() {
  const html = [...aiRuns.values()].slice(-3).map(r => {
    const here = r.canvas === S.canvas, boss = r.mine || S.role === 'owner', on = r.state === 'on';
    const text = r.undone ? tr('Geri alındı') : on ? (r.say || tr('Çalışıyor…')) : aiDid(r.did);
    const where = here ? '' : `<small data-user>${esc(r.canvasName || '')}</small>`;
    return `<div class="aiBar${on ? ' on' : ''}${aiBars.querySelector(`[data-ai="${CSS.escape(r.id)}"]`) ? '' : ' new'}" data-ai="${esc(r.id)}"><span class="aiFace">${AI_STAR}</span><span class="aiText" data-user><b>${esc(r.name)}</b><span>${esc(text)}</span>${where}</span>${
      !here ? `<button data-aib="open">${esc(tr('Aç'))}</button>`
      : on ? `<button data-aib="follow" class="${r.follow ? 'sel' : ''}" aria-pressed="${!!r.follow}">${esc(tr('Takip et'))}</button>${boss ? `<button data-aib="stop" class="stop">${esc(tr('Durdur'))}</button>` : ''}`
      : r.undone ? '' : `${r.box?.w ? `<button data-aib="show">${esc(tr('Göster'))}</button>` : ''}${boss && (r.did.add || r.did.edit || r.did.move || r.did.link || r.did.delete) ? `<button data-aib="undo">${esc(tr('Geri al'))}</button>` : ''}`
      }${on ? '' : `<button data-aib="close" class="x" title="${esc(tr('Kapat'))}" aria-label="${esc(tr('Kapat'))}">${I.x}</button>`}${on ? '<i></i>' : ''}</div>`;
  }).join(''), key = html.replaceAll(' new"', '"');
  if (paintAI.last !== key) { aiBars.innerHTML = html; paintAI.last = key; }
  for (const el of $$('.aiBar.on', aiBars)) { const r = aiRuns.get(el.dataset.ai); el.lastElementChild.style.width = (r?.steps ? Math.min(100, r.n / r.steps * 100) : 0) + '%'; }
}
aiBars.addEventListener('click', e => {
  const b = e.target.closest('[data-aib]'); if (!b) return;
  const id = b.closest('[data-ai]').dataset.ai, r = aiRuns.get(id), a = b.dataset.aib; if (!r) return;
  if (a === 'open') { switchCanvas(r.canvas); return; }
  if (a === 'follow') { r.follow = !r.follow; localStorage.aiFollow = r.follow ? '1' : ''; if (r.follow && r.last) aiFollow(r.last); }
  if (a === 'stop') { send({ type: 'aiStop', id }); r.say = tr('Durduruluyor…'); }
  if (a === 'undo') { send({ type: 'aiUndo', id }); r.undone = true; clearTimeout(r.timer); r.timer = setTimeout(() => { aiRuns.delete(id); paintAI(); }, 2500); }
  if (a === 'show') { if (r.page && r.page !== curPage()) setPage(r.page); aiShow(r.box); }
  if (a === 'close') { clearTimeout(r.timer); aiRuns.delete(id); }
  paintAI();
});

/* ---------- live boards ---------- */

setInterval(() => { for (const el of $$('.kbLive[data-t]')) { const s = ago(+el.dataset.t); if (el.lastChild.data !== s) el.lastChild.data = s; } }, 30000);
world.addEventListener('click', e => {
  const b = e.target.closest('[data-kburl]'); if (!b) return;
  e.stopPropagation();
  if (/^https?:\/\//.test(b.dataset.kburl)) window.open(b.dataset.kburl, '_blank', 'noopener,noreferrer');
}, true);

/* ---------- "Connect your AI" ---------- */

const AI_APPS = [['claude', 'Claude'], ['chatgpt', 'ChatGPT'], ['code', 'Claude Code'], ['codex', 'Codex'], ['cursor', 'Cursor'], ['vscode', 'VS Code'], ['other', 'Başka']];
const AI_ASKS = ['Haftamı PurJam canvasımda planla', 'PurJam canvasımdaki dağınık notları konulara göre düzenle', 'GitHub repomun durumunu PurJam canvasımda canlı pano olarak göster'];
const aiWin = { app: localStorage.aiApp || 'claude', write: true, all: true, only: new Set(), data: null, token: '' };

async function openAI() {
  if (!S.user) {
    modal(`<h2>Yapay zekanı bağla</h2><p>Claude, ChatGPT ya da başka bir yapay zeka canvaslarında senin adına not alıp plan yapabilir. Bağlantı hesabına ait olduğu için önce giriş yapman gerekiyor.</p>
      <div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="in">Giriş yap</button></div>`, () => { location.href = '/login?next=' + encodeURIComponent('/app#c=' + S.canvas); });
    return;
  }
  aiWin.token = '';
  try { aiWin.data = await fetch('/api/ai').then(r => r.ok ? r.json() : Promise.reject()); } catch { toast('Bağlantı kurulamadı, tekrar dene'); return; }
  modal('<div class="aiWin"></div>');
  paintAIWin();
}
const aiCopy = (text, label = '') => `<div class="aiCopy"><code data-user>${esc(text)}</code><button data-aiw="copy">${label || 'Kopyala'}</button></div>`;
function aiHow() {
  const w = aiWin, url = w.data.url, tk = w.token, local = !/^https:/.test(url);
  const j = o => JSON.stringify(o, null, 2), head = { Authorization: 'Bearer ' + tk };
  const steps = (...s) => `<ol class="aiSteps">${s.map(x => `<li>${x}</li>`).join('')}</ol>`;
  const far = local ? '<p class="aiNote">Bu sunucu yalnızca bu bilgisayardan açılıyor. Claude ve ChatGPT’nin ulaşabilmesi için https adresli bir sunucu gerekir.</p>' : '';
  if (w.app === 'claude') return far + steps(`Bu adresi kopyala: ${aiCopy(url)}`, 'Claude’da Ayarlar → Bağlayıcılar → Özel bağlayıcı ekle’yi aç ve adresi yapıştır.', '“Bağlan”a bas. PurJam açılınca neye izin verdiğini seç.');
  if (w.app === 'chatgpt') return far + steps(`Bu adresi kopyala: ${aiCopy(url)}`, 'ChatGPT’de Ayarlar → Uygulamalar ve bağlayıcılar’ı aç, geliştirici modunu aç ve yeni bağlayıcı oluştur.', 'Adresi yapıştır, kimlik doğrulama olarak OAuth seç ve bağlan. PurJam açılınca neye izin verdiğini seç.');
  if (w.app === 'codex') return steps(`Terminalde çalıştır: ${aiCopy(`codex mcp add purjam --url ${url}`)}`, `Sonra giriş yap; PurJam açılınca neye izin verdiğini seç: ${aiCopy('codex mcp login purjam')}`);
  if (!tk) return aiRights();
  const done = '<p class="aiNote">Uygulama şifren bu komutun içinde. Bir daha gösterilmez; kaybolursa kaldırıp yenisini oluştur.</p>';
  if (w.app === 'code') return steps(`Terminalde çalıştır: ${aiCopy(`claude mcp add --transport http --scope user purjam ${url} --header "Authorization: Bearer ${tk}"`)}`, 'Claude Code’u yeniden aç. Hazır.') + done;
  if (w.app === 'cursor') return steps(`~/.cursor/mcp.json dosyasına ekle: ${aiCopy(j({ mcpServers: { purjam: { url, headers: head } } }))}`, 'Cursor’da Ayarlar → MCP bölümünde purjam’ı aç.') + done;
  if (w.app === 'vscode') return steps(`.vscode/mcp.json dosyasına ekle: ${aiCopy(j({ servers: { purjam: { type: 'http', url, headers: head } } }))}`, 'Dosyanın üstünde çıkan “Start”a bas. Şifre içerdiği için bu dosyayı paylaşma.') + done;
  return `<p>MCP destekleyen her uygulama bağlanabilir (Streamable HTTP).</p>${steps(`Adres: ${aiCopy(url)}`, `Uygulama şifresi (Authorization: Bearer …): ${aiCopy(tk)}`)}` + done;
}
function aiRights() {
  const w = aiWin, cv = w.data.canvases;
  return `<div class="aiRights"><b>Neye izin veriyorsun?</b>
    <label><input type="radio" name="aiW" value="1" ${w.write ? 'checked' : ''}><span>Okusun ve değiştirsin<small>Kart ekler, düzenler, taşır. Yaptığını tek tuşla geri alırsın.</small></span></label>
    <label><input type="radio" name="aiW" value="" ${w.write ? '' : 'checked'}><span>Yalnızca okusun</span></label>
    <b>Hangi canvaslar?</b>
    <label><input type="radio" name="aiC" value="1" ${w.all ? 'checked' : ''}><span>Bütün canvaslarım</span></label>
    <label><input type="radio" name="aiC" value="" ${w.all ? '' : 'checked'}><span>Yalnızca seçtiklerim</span></label>
    ${w.all ? '' : `<div class="aiPick">${cv.map(c => `<label><input type="checkbox" data-aic="${c.id}" ${w.only.has(c.id) ? 'checked' : ''}><span data-user>${esc(c.name)}</span></label>`).join('')}</div>`}
    <button class="primary aiMake" data-aiw="make" ${!w.all && !w.only.size ? 'disabled' : ''}>Uygulama şifresi oluştur</button></div>`;
}
function paintAIWin() {
  const box = $('.aiWin'); if (!box) return;
  const w = aiWin, keys = w.data.keys, names = new Map(w.data.canvases.map(c => [c.id, c.name]));
  const html = `<div class="aiHead"><span class="aiFace">${AI_STAR}</span><div><h2>Yapay zekanı bağla</h2><p>Kendi yapay zekan canvasında plan yapsın, notlarını düzenlesin, işlerini takip etsin. Çalışırken onu canlı izlersin.</p></div><button class="icon" data-close title="Kapat" aria-label="Kapat">${I.x}</button></div>
    <div class="aiTabs" role="tablist">${AI_APPS.map(([k, n]) => `<button role="tab" aria-selected="${w.app === k}" class="${w.app === k ? 'on' : ''}" data-aiapp="${k}">${n}</button>`).join('')}</div>
    <div class="aiBody">${aiHow()}</div>
    <div class="aiAsk"><b>Sonra ona şunu söyle</b>${AI_ASKS.map((t, i) => `<button data-aiask="${i}" title="Kopyala">${t}</button>`).join('')}</div>
    ${keys.length ? `<div class="aiKeys"><b>Bağlı olanlar</b>${keys.map(k => `<div class="aiKey"><span class="aiFace">${AI_STAR}</span><span><b data-user>${esc(k.name)}</b><small>${k.write ? 'Okur ve değiştirir' : 'Yalnızca okur'}</small><small>${k.canvases ? `<span data-user>${esc(k.canvases.map(id => names.get(id) || '…').join(', '))}</span>` : 'Bütün canvaslar'}</small><small>${k.used ? ago(k.used) : 'Henüz kullanılmadı'}</small></span><button data-aidrop="${k.id}">Kaldır</button></div>`).join('')}</div>` : ''}`;
  if (box.dataset.html === html) return;
  const top = $('#modalBox').scrollTop; box.innerHTML = html; box.dataset.html = html; $('#modalBox').scrollTop = top;
}
$('#modal').addEventListener('change', e => {
  if (!e.target.closest('.aiWin')) return;
  const t = e.target;
  if (t.name === 'aiW') aiWin.write = !!t.value;
  if (t.name === 'aiC') { aiWin.all = !!t.value; if (!aiWin.all && !aiWin.only.size && S.canvas) aiWin.only.add(S.canvas); }
  if (t.dataset.aic) t.checked ? aiWin.only.add(t.dataset.aic) : aiWin.only.delete(t.dataset.aic);
  paintAIWin();
});
$('#modal').addEventListener('click', async e => {
  const b = e.target.closest('.aiWin button'); if (!b) return;
  const w = aiWin, d = b.dataset;
  const reload = async () => { w.data = await fetch('/api/ai').then(r => r.json()); paintAIWin(); };
  if (d.aiapp) { w.app = d.aiapp; localStorage.aiApp = w.app; w.token = ''; paintAIWin(); }
  if (d.aiw === 'copy') { await navigator.clipboard?.writeText(b.parentElement.querySelector('code').textContent); b.textContent = tr('Kopyalandı ✓'); setTimeout(() => { if (b.isConnected) b.textContent = tr('Kopyala'); }, 1600); }
  if (d.aiask) { await navigator.clipboard?.writeText(tr(AI_ASKS[d.aiask])); toast('Kopyalandı: yapay zekana yapıştır'); }
  if (d.aiw === 'make') {
    b.disabled = true;
    try {
      const name = AI_APPS.find(([k]) => k === w.app)[1];
      const j = await api('/api/ai/key', { name: w.app === 'other' ? tr('Yapay zeka') : name, write: w.write, canvases: w.all ? [] : [...w.only] });
      w.token = j.token; await reload();
    } catch (err) { toast(err.message); b.disabled = false; }
  }
  if (d.aidrop) {
    if (!d.sure) { d.sure = 1; b.textContent = tr('Emin misin?'); b.classList.add('danger'); return; }
    try { await api('/api/ai/drop', { id: d.aidrop }); w.token = ''; await reload(); } catch (err) { toast(err.message); }
  }
});
ACTIONS.push(['Yapay zekanı bağla', '', () => openAI()]);
if (location.hash === '#ai') addEventListener('load', () => setTimeout(openAI, 900));
