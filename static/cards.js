/* Two small cards: a block of code with colours, and a link to a web page. */
'use strict';

const CODE_LINE = 20, codeSize = s => { const ls = s.split('\n'); return { w: Math.round(Math.min(900, Math.max(320, Math.max(...ls.map(l => l.length)) * 7.85 + 36))), h: Math.min(2000, Math.max(1, ls.length) * CODE_LINE + 28) }; };
const _paintCardC = paintCard;
paintCard = function (el, c, lockedBy, handles, routeIdx) {
  if (c.kind === 'code') {
    el.innerHTML = `<pre class="codeBox" data-user>${c.body ? codeHTML(c.body) : `<i class="cm">${esc(tr('Kodunu buraya yaz…'))}</i>`}</pre>${handles ? ['nw', 'ne', 'sw', 'se'].map(h => `<i class="handle ${h}" data-h="${h}"></i>`).join('') : ''}`;
    return;
  }
  if (c.kind === 'link') {
    const u = webURL(c.body);
    el.innerHTML = `<span class="lkIco"><svg viewBox="0 0 24 24">${LI.link}</svg></span><span class="lkTxt" data-user><b>${esc(c.title)}</b><small>${esc(u ? u.host.replace(/^www\./, '') + (u.pathname.length > 1 ? u.pathname : '') : '')}</small></span>
      ${u ? `<a class="lkGo" href="${esc(u.href)}" target="_blank" rel="noopener noreferrer" title="Bağlantıyı aç" aria-label="Bağlantıyı aç">${I.openLink}</a>` : ''}`;
    return;
  }
  _paintCardC(el, c, lockedBy, handles, routeIdx);
};
function openLink(c) { const u = webURL(c.body); if (u) window.open(u.href, '_blank', 'noopener,noreferrer'); }
stage.addEventListener('pointerdown', e => { if (e.target.closest('.lkGo')) e.stopPropagation(); }, true);

// The card this tab just asked for: call back once it is on the board
function whenAdded(kind, cb) {
  const before = new Set(S.board.cards.map(c => c.id)); let n = 0;
  return function pick() { const c = S.board?.cards.find(c => c.kind === kind && !before.has(c.id)); if (c) { cb(c); return; } if (++n < 60) setTimeout(pick, 50); };
}
function addCode(body = '') {
  const s = codeSize(body), v = roomFor(s.w, s.h), wait = whenAdded('code', c => { S.multi.clear(); S.sel = c.id; render(); if (!body) editCode(c); });
  send({ type: 'code', name: tr('Kod'), x: Math.round(v.x - s.w / 2), y: Math.round(v.y - s.h / 2), w: s.w, h: s.h, data: { body } }); wait();
}
// Type right on the block: a see-through text box over the coloured code
function editCode(c) {
  if ($('#codeEdit')) return;
  if (c.locked) return toast('Katman kilitli');
  if (c.owner && c.owner !== S.me) return toast('Bu kart şu an düzenleniyor');
  const el = cardEls.get(c.id); if (!el) return;
  const wrap = document.createElement('div'); wrap.id = 'codeEdit'; wrap.className = 'codeEdit'; wrap.dataset.user = '';
  wrap.innerHTML = '<pre class="codeBox" aria-hidden="true"></pre><textarea spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="20000"></textarea>';
  const ta = $('textarea', wrap), pre = $('pre', wrap); ta.setAttribute('aria-label', tr('Kod')); ta.placeholder = tr('Kodunu buraya yaz…'); ta.value = c.body || '';
  el.append(wrap); el.classList.add('coding');
  const fit = () => { const s = codeSize(ta.value); wrap.style.width = Math.max(s.w, c.w) + 'px'; wrap.style.height = Math.max(s.h, c.body ? c.h : 0) + 'px'; pre.innerHTML = codeHTML(ta.value) + '\n'; };
  let done = false;
  const end = save => {
    if (done) return; done = true;
    const now = card(c.id), v = ta.value.trimEnd(); wrap.remove(); el.classList.remove('coding');
    if (!now) return;
    if (!v && !now.body) { send({ type: 'batch', col: 'delete', ids: [c.id] }); S.sel = null; return; } // nothing written: nothing stays
    if (save && v !== now.body) {
      const s = codeSize(v), was = codeSize(now.body || '');
      quickWrite(now, { body: v });
      if (now.w <= was.w + 1 || s.w > now.w || now.h <= was.h + 1 || s.h > now.h) send({ type: 'resize', id: c.id, x: now.x, y: now.y, w: s.w, h: s.h });
    }
  };
  ta.addEventListener('input', fit);
  ta.addEventListener('scroll', () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; });
  ta.addEventListener('blur', () => end(true));
  wrap.addEventListener('pointerdown', e => e.stopPropagation());
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); fit(); }
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); end(true); stage.focus(); }
  });
  fit(); ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);
}
// A repaint while you type must not take the box away
const _updateCardC = updateCard;
updateCard = function (el, c, i) {
  const box = c.kind === 'code' && el.querySelector('#codeEdit');
  if (box) { el.style.zIndex = i + 1; return; }
  _updateCardC(el, c, i);
};
const _startEditingC = startEditing;
startEditing = function (id) {
  const c = card(id);
  if (c?.kind === 'code') { editCode(c); return; }
  if (c?.kind === 'link') { openLink(c); return; }
  return _startEditingC(id);
};

async function sendLink(url, at) {
  const u = webURL(/^[a-z][\w+.-]*:/i.test(url) ? url : 'https://' + url);
  if (!u || !u.host.includes('.') && u.hostname !== 'localhost') { toast('Geçerli bir web adresi yaz'); return false; }
  const href = u.href.replace(/'/g, '%27');
  if (href.length > 900) { toast('Bu bağlantı çok uzun'); return false; }
  const yt = /(^|\.)(youtube\.com|youtu\.be)$/.test(u.hostname) ? await ytTitle(href) : '';
  at ||= roomFor(300, 76);
  send({ type: 'linkCard', name: (yt || u.hostname.replace(/^www\./, '')).slice(0, 48), x: Math.round(at.x - 150), y: Math.round(at.y - 38), data: { body: href } });
  return true;
}
function addLink() {
  modal(`<h2>Bağlantı ekle</h2><input type="url" id="lkIn" maxlength="900" placeholder="https://" aria-label="Web adresi"><div class="mFoot"><span class="grow"></span><button data-close>Vazgeç</button><button class="primary" data-act="ok" data-keep>Ekle</button></div>`, async act => {
    if (act === 'ok' && $('#lkIn').value.trim() && await sendLink($('#lkIn').value.trim())) closeModal();
    return false;
  });
  $('#lkIn').focus();
  $('#lkIn').addEventListener('keydown', e => { if (e.key === 'Enter') $('[data-act="ok"]').click(); });
}
// A web address pasted on the canvas becomes a link card
addEventListener('paste', e => {
  if (e.defaultPrevented || editingText(e) || !S.board || !$('#modal').hidden || !canEditHere()) return;
  const t = (e.clipboardData?.getData('text/plain') || '').trim();
  if (!/^https?:\/\/\S+$/.test(t) || /data-purjam=/.test(e.clipboardData.getData('text/html') || '')) return;
  e.preventDefault(); e.stopImmediatePropagation();
  sendLink(t, pasteTarget());
}, true);
