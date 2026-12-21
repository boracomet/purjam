/* Stickers and labels from the "+" panel. Each one is a shape card, so it
   moves, resizes and takes a colour like any other shape. The published page
   (page.js) draws them with the same code. */
'use strict';

const INK = ['', '#6f6f6f', '#e5534b', '#ee8a2c', '#d9a900', '#3ea34a', '#1ea38e', '#3d8bf2', '#8b67d6', '#df559e'];
// Hand-drawn, on a 64 × 64 sheet
const STICKERS = {
  stBulb: ['Ampul', '<path d="M24 45c0-6-8-9-8-19a16 16 0 0 1 32 0c0 10-8 13-8 19z"/><path d="M25 51h14M27 57h10M32 45V33m-5-4c0 5 5 5 5 0s5-5 5 0-5 5-5 4"/><path d="M32 3V1M9 10L6 7M55 10l3-3M7 27H3M61 27h-4"/>'],
  stClock: ['Saat', '<path d="M33 6c17 0 26 12 25 27S46 58 31 58 6 47 6 32 17 6 34 6"/><path d="M32 16v17l12 4"/>'],
  stMusic: ['Müzik', '<path d="M24 49V13l28-7v37"/><path d="M24 23l28-7"/><ellipse cx="17" cy="50" rx="8" ry="6.5" transform="rotate(-15 17 50)"/><ellipse cx="45" cy="44" rx="8" ry="6.5" transform="rotate(-15 45 44)"/>'],
  stHeart: ['Kalp', '<path d="M32 56C14 43 5 33 7 21 9 9 25 6 32 19 38 6 55 8 57 21c2 12-8 22-25 35z"/><path d="M16 20c1-3 3-5 6-5"/>'],
  stCheck: ['Onay', '<path d="M8 35c6 4 11 10 15 17C31 33 42 19 57 9" stroke-width="5"/>'],
  stCross: ['Çarpı', '<path d="M12 12c13 12 26 25 40 41M52 10C38 23 25 37 12 54" stroke-width="5"/>'],
  stAsk: ['Soru', '<path d="M19 20c1-10 9-14 16-13 9 1 13 9 10 17-3 7-13 8-13 18" stroke-width="5"/><path d="M32 55v1" stroke-width="7"/>'],
  stBang: ['Dikkat', '<path d="M32 6c2 13 1 24 0 35" stroke-width="6"/><path d="M32 55v1" stroke-width="7"/>'],
  stSpark: ['Parıltı', '<path d="M28 10c2 14 6 18 19 21-13 3-17 7-19 21-2-14-6-18-19-21 13-3 17-7 19-21z"/><path d="M51 6c1 5 2 6 7 7-5 1-6 3-7 8-1-5-2-7-7-8 5-1 6-2 7-7zM51 45c1 4 2 5 6 6-4 1-5 2-6 6-1-4-2-5-6-6 4-1 5-2 6-6z"/>'],
  stRocket: ['Roket', '<path d="M22 42C22 24 32 10 54 8c-1 22-14 32-32 34z"/><path d="M23 34H11l8-11h9M31 41v12l11-8v-9"/><circle cx="41" cy="22" r="4.5"/><path d="M18 45c-6 1-8 5-9 11 6-1 10-3 11-9"/>'],
  stCoffee: ['Kahve', '<path d="M10 27h36v16c0 8-6 13-14 13h-8c-8 0-14-5-14-13z"/><path d="M46 31c13-3 13 15 0 14M19 19c-4-5 4-7 0-12M28 19c-4-5 4-7 0-12M37 19c-4-5 4-7 0-12"/>'],
  stFlag: ['Bayrak', '<path d="M14 59C13 40 13 22 14 6"/><path d="M14 9c12-6 21 6 37 0-3 8-3 13 1 22-16 6-25-6-38 0"/>'],
  stFire: ['Ateş', '<path d="M31 5c4 12 18 17 18 34 0 12-8 19-17 19S15 51 15 40c0-8 5-12 7-19 4 3 5 6 6 10 4-7 5-16 3-26z"/><path d="M32 57c-6-2-8-6-7-11 1-4 5-6 6-11 6 5 9 9 8 14-1 5-3 7-7 8z"/>'],
  stTrophy: ['Kupa', '<path d="M18 8h28c1 18-3 29-14 30C21 37 17 26 18 8z"/><path d="M18 13H8c0 11 4 16 12 17M46 13h10c0 11-4 16-12 17M32 38v11M21 56c2-6 20-6 22 0z"/><path d="M27 17l5-3v13"/>'],
  stEye: ['Göz', '<path d="M4 33c14-24 42-24 56 0-14 22-42 22-56 0z"/><circle cx="32" cy="32" r="9"/><path d="M32 29v3M14 14l-4-6M32 9V3M50 14l4-6"/>'],
  stSun: ['Güneş', '<path d="M33 20c8 0 12 5 12 12s-6 12-13 12-12-5-12-12 6-12 14-12"/><path d="M32 4v8M32 52v8M4 32h8M52 32h8M12 12l6 6M46 46l6 6M12 52l6-6M46 18l6-6"/>'],
  stMoon: ['Ay', '<path d="M40 7C22 9 11 21 13 36c2 14 15 23 30 20 5-1 8-3 11-7-15 1-26-7-26-20 0-9 4-17 12-22z"/><path d="M50 14v8M46 18h8"/>'],
  stTarget: ['Hedef', '<circle cx="29" cy="35" r="23"/><circle cx="29" cy="35" r="13"/><circle cx="29" cy="35" r="3"/><path d="M29 35L52 12M46 18l1-9 8-7 1 6 6 1-7 8z"/>'],
  stCat: ['Kedi', '<path d="M12 27L11 7l13 9c5-1 11-1 16 0l13-9-1 20c6 17-4 29-20 29S6 44 12 27z"/><path d="M22 32v3M42 32v3M29 40h6l-3 4zM32 44c-1 4-6 5-8 2M32 44c1 4 6 5 8 2M3 38l10 1M4 47l9-3M61 38l-10 1M60 47l-9-3"/>'],
  stArrow: ['Kıvrık ok', '<path d="M5 47c14 6 32 0 31-15-1-11-16-10-15 0 1 12 20 13 34-9"/><path d="M42 21l14-1 1 14"/>'],
  stRing: ['Daire içine al', '<path d="M41 9C22 5 4 16 5 33c1 16 19 23 34 20s23-15 20-28C56 13 42 8 24 13"/>'],
  stLine: ['Altını çiz', '<path d="M4 30c18-5 37-6 56-5C43 27 27 30 14 36c14-2 28-3 40-2"/>'],
  stGift: ['Hediye', '<path d="M8 22h48v11H8zM12 33h40v24H12zM32 22v35"/><path d="M32 22C22 22 15 15 21 9c6-5 11 4 11 13 0-9 5-18 11-13 6 6-1 13-11 13z"/>'],
  stSmile: ['Gülümseme', '<path d="M33 5c16 0 26 11 26 27S48 59 32 59 5 48 5 32 16 5 34 5"/><path d="M22 23v5M42 23v5M17 37c5 13 25 13 30 0"/>'],
};
const isTag = k => k === 'tagR' || k === 'tagL';
const isSticker = k => k in STICKERS;
// Drawing for a label or a sticker inside a w × h box ('' for any other shape)
function stickerSVG(k, w, h, color) {
  if (isTag(k)) {
    const t = Math.min(h * 0.5, w * 0.35), p = k === 'tagR' ? [[0, 0], [w - t, 0], [w, h / 2], [w - t, h], [0, h]] : [[t, 0], [w, 0], [w, h], [t, h], [0, h / 2]];
    return `<svg class="stSvg" viewBox="0 0 ${w} ${h}"><polygon points="${p.map(q => q.join(',')).join(' ')}" fill="${INK[color] || '#1e1e1e'}" stroke="${INK[color] || '#1e1e1e'}" stroke-width="3" stroke-linejoin="round"/></svg>`;
  }
  if (!isSticker(k)) return '';
  return `<svg class="stSvg" viewBox="-2 -2 68 68" fill="none" stroke="${INK[color] || 'currentColor'}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${STICKERS[k][1]}</svg>`;
}
const tagText = color => color === 3 || color === 4 ? '#1e1e1e' : '#fff';

/* ---------- code blocks: a small highlighter for any language ---------- */
const CODE_WORDS = new Set('abstract as async await bool boolean break byte case catch char class const continue def default defer del delete do double elif else end enum except export extends extern false final finally float fn for foreach from func function global go goto if impl implements import in include int interface is lambda let long loop match mod module mut namespace new nil None not null of or and package pass private protected public pub raise range readonly return self short static string struct super switch template then this throw throws trait True true try type typedef typeof undefined union unsafe use using var virtual void volatile when where while with yield select SELECT FROM WHERE INSERT INTO VALUES UPDATE SET DELETE CREATE TABLE JOIN LEFT ON GROUP BY ORDER LIMIT AND OR NOT NULL echo fi done esac'.split(' '));
function codeHTML(src) {
  const e = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  let out = '', at = 0;
  for (const m of src.matchAll(/(\/\*[\s\S]*?\*\/|\/\/[^\n]*|<!--[\s\S]*?-->|(?<![^\s])(?:#|--)[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\b(\d[\w.]*)\b|([A-Za-z_$][\w$]*)/g)) {
    const cls = m[1] ? 'cm' : m[2] ? 'st' : m[3] ? 'nu' : CODE_WORDS.has(m[4]) ? 'kw' : src[m.index + m[0].length] === '(' ? 'fn' : '';
    out += e(src.slice(at, m.index)) + (cls ? `<i class="${cls}">${e(m[0])}</i>` : e(m[0]));
    at = m.index + m[0].length;
  }
  return out + e(src.slice(at));
}
// Only web addresses become links, whatever a card carries.
const webURL = s => { try { const u = new URL(s); return /^https?:$/.test(u.protocol) ? u : null; } catch { return null; } };
