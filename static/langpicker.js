'use strict';
/* Shared dark language picker dropdown used by landing, canvas, auth, account and admin. */
(() => {
  const ICON_SVG = '<svg class="lpIco" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h10M9 4v2M12 6c-.7 3.6-2.9 6.6-7 8.5M6.5 9.2c1.2 2 3.1 3.9 5.5 5.3"/><path d="M13 20l4-10 4 10M14.3 17h5.4"/></svg>';
  const SEARCH_SVG = '<svg class="lpSearchIco" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>';

  let panel = null;
  let searchEl = null;
  let listEl = null;
  let anchorEl = null;
  let activeIdx = -1;
  let filtered = [];
  let opts = {};

  function norm(s) {
    return String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function currentCode() {
    if (opts.lang) return opts.lang;
    if (typeof LANG === 'string') return LANG;
    if (typeof window.detectLang === 'function') return window.detectLang();
    return 'en';
  }

  function labelFor(trKey, fallback) {
    if (typeof window.tr === 'function') return window.tr(trKey);
    return fallback || trKey;
  }

  function ensurePanel() {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.className = 'lpPanel';
    panel.hidden = true;
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', labelFor('Dil', 'Dil'));
    panel.innerHTML = `<div class="lpHead">${SEARCH_SVG}<input type="search" class="lpSearch" autocomplete="off" spellcheck="false" placeholder="Dil ara…" aria-label="Dil ara…"></div><div class="lpList" role="listbox"></div>`;
    document.body.appendChild(panel);
    searchEl = panel.querySelector('.lpSearch');
    listEl = panel.querySelector('.lpList');

    panel.addEventListener('pointerdown', e => e.stopPropagation());

    searchEl.addEventListener('input', () => {
      activeIdx = 0;
      renderList();
    });

    searchEl.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (!filtered.length) return;
        setActive((activeIdx + 1) % filtered.length, true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!filtered.length) return;
        setActive((activeIdx - 1 + filtered.length) % filtered.length, true);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const pick = filtered[activeIdx] || filtered[0];
        if (pick) choose(pick.code);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeLangPicker(true);
      }
    });

    listEl.addEventListener('click', e => {
      const row = e.target.closest('.lpRow');
      if (!row) return;
      choose(row.dataset.code);
    });

    listEl.addEventListener('mousemove', e => {
      const row = e.target.closest('.lpRow');
      if (!row) return;
      const idx = Number(row.dataset.idx);
      if (!Number.isNaN(idx) && idx !== activeIdx) setActive(idx, false);
    });

    window.addEventListener('pointerdown', e => {
      if (!panel || panel.hidden) return;
      if (panel.contains(e.target)) return;
      if (anchorEl && anchorEl.contains(e.target)) return;
      closeLangPicker(false);
    }, true);

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape' && panel && !panel.hidden) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeLangPicker(true);
      }
    }, true);

    window.addEventListener('resize', () => { if (panel && !panel.hidden) position(); });
    window.addEventListener('scroll', () => { if (panel && !panel.hidden) position(); }, true);
    return panel;
  }

  function choose(code) {
    closeLangPicker(false);
    if (typeof opts.onSelect === 'function') {
      opts.onSelect(code);
    } else if (typeof window.setLang === 'function') {
      window.setLang(code);
    }
  }

  function setActive(idx, scroll) {
    const prev = listEl.querySelector('.lpRow.active');
    if (prev) prev.classList.remove('active');
    activeIdx = idx;
    const next = listEl.querySelector(`.lpRow[data-idx="${idx}"]`);
    if (next) {
      next.classList.add('active');
      if (scroll) next.scrollIntoView({ block: 'nearest' });
    }
  }

  function escHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  }

  function renderList() {
    const list = window.LANG_LIST || [];
    const cur = currentCode();
    const rawQ = (searchEl.value || '').trim();
    const q = norm(rawQ);
    const qLow = rawQ.toLowerCase();

    filtered = q
      ? list.filter(l =>
          norm(l.native).includes(q) ||
          norm(l.english).includes(q) ||
          l.native.toLowerCase().includes(qLow) ||
          l.code.toLowerCase().includes(qLow))
      : list;

    if (!filtered.length) {
      const emptyTxt = opts.emptyText || labelFor('Sonuç yok', 'Sonuç yok');
      listEl.innerHTML = `<div class="lpEmpty">${escHtml(emptyTxt)}</div>`;
      activeIdx = -1;
      return;
    }

    if (activeIdx < 0 || activeIdx >= filtered.length) {
      const curIdx = filtered.findIndex(l => l.code === cur);
      activeIdx = curIdx >= 0 ? curIdx : 0;
    }

    listEl.innerHTML = filtered.map((l, i) => {
      const isCur = l.code === cur;
      const isAct = i === activeIdx;
      return `<button type="button" class="lpRow${isAct ? ' active' : ''}" role="option" aria-selected="${isCur}" data-code="${escHtml(l.code)}" data-idx="${i}"><span class="lpCheck" aria-hidden="true">${isCur ? '✓' : ''}</span><span class="lpNative" dir="${l.dir === 'rtl' ? 'rtl' : 'ltr'}">${escHtml(l.native)}</span><span class="lpEng" dir="ltr">${escHtml(l.english)}</span></button>`;
    }).join('');
  }

  function position() {
    if (!panel || panel.hidden) return;
    const pad = 8;
    const pw = Math.min(340, window.innerWidth - pad * 2);
    panel.style.width = pw + 'px';
    const r = anchorEl ? anchorEl.getBoundingClientRect() : { left: 12, right: 48, top: 12, bottom: 56 };
    const isRtl = document.documentElement.dir === 'rtl';

    let left;
    if (isRtl) {
      // Align start edge (right edge in RTL) with anchor right, or fall back to anchor left
      left = r.left;
      if (left + pw > window.innerWidth - pad) left = r.right - pw;
    } else {
      // Align panel's right edge with trigger button if trigger is on the right half of screen
      if (r.left > window.innerWidth / 2) {
        left = r.right - pw;
      } else {
        left = r.left;
      }
    }
    left = Math.max(pad, Math.min(left, window.innerWidth - pw - pad));

    let top = r.bottom + 8;
    const estH = Math.min(420, window.innerHeight * 0.65);
    if (top + estH > window.innerHeight - pad && r.top - estH - 8 > pad) {
      top = r.top - estH - 8;
    }
    top = Math.max(pad, top);

    panel.style.left = Math.round(left) + 'px';
    panel.style.top = Math.round(top) + 'px';
  }

  function openLangPicker(anchor, options = {}) {
    ensurePanel();
    if (!panel.hidden && anchorEl === anchor) {
      closeLangPicker(true);
      return;
    }
    if (anchorEl && anchorEl.setAttribute) anchorEl.setAttribute('aria-expanded', 'false');
    anchorEl = anchor || null;
    opts = options || {};

    const ph = opts.searchPlaceholder || labelFor('Dil ara…', 'Dil ara…');
    searchEl.placeholder = ph;
    searchEl.setAttribute('aria-label', ph);
    panel.setAttribute('aria-label', opts.title || labelFor('Dil', 'Dil'));
    searchEl.value = '';
    activeIdx = -1;
    renderList();

    panel.hidden = false;
    if (anchorEl && anchorEl.setAttribute) anchorEl.setAttribute('aria-expanded', 'true');
    position();

    const curRow = listEl.querySelector('.lpRow[aria-selected="true"]');
    if (curRow) curRow.scrollIntoView({ block: 'center' });
    requestAnimationFrame(() => searchEl.focus());
  }

  function closeLangPicker(restoreFocus) {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    const prev = anchorEl;
    if (prev && prev.setAttribute) prev.setAttribute('aria-expanded', 'false');
    anchorEl = null;
    if (restoreFocus && prev && typeof prev.focus === 'function') prev.focus();
  }

  function mountLangPicker(container, options = {}) {
    if (!container) return null;
    const lbl = options.title || labelFor('Dil seç', 'Dil seç');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lpBtn';
    btn.title = lbl;
    btn.setAttribute('aria-label', lbl);
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = ICON_SVG;
    btn.addEventListener('click', e => {
      e.stopPropagation();
      openLangPicker(btn, options);
    });
    container.innerHTML = '';
    container.classList.add('lpWrap');
    container.appendChild(btn);
    return btn;
  }

  window.openLangPicker = openLangPicker;
  window.closeLangPicker = closeLangPicker;
  window.mountLangPicker = mountLangPicker;

  // Auto-mount any declarative [data-lang-picker] placeholders on non-landing pages.
  const autoMount = () => {
    document.querySelectorAll('[data-lang-picker]').forEach(el => {
      if (!el.firstElementChild) mountLangPicker(el);
    });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoMount);
  else autoMount();
})();
