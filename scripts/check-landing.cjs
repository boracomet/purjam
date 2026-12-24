// node scripts/check-landing.cjs [code…]  (from the repo root) checks the landing page's texts, static/landing-text/<code>.json,
// against en.json: every id is there and translated, short things are short, nothing in it could break the page.
const fs = require('fs'), dir = 'static/landing-text/', load = c => JSON.parse(fs.readFileSync(dir + c + '.json', 'utf8'));
const en = load('en'), ids = Object.keys(en), all = fs.readdirSync(dir).map(f => f.replace('.json', '')), ask = process.argv.slice(2), codes = ask.length ? ask : all;
// the most characters that still look right; the page makes a long word smaller, but only so far
const MOST = [[/^meta\.title$/, 66], [/^meta\.desc$/, 175], [/^s\./, 15], [/^cta\.start$/, 12], [/^cta\.free$/, 26], [/^nav\.(price|faq|login)$/, 17], [/^t\.(langs|h)$/, 14], [/^t\.\w+b$/, 44], [/^t\./, 17], [/^n\d$/, 26], [/^n\db$/, 46], [/^talk\.\d$/, 46], [/^focus\.\d$/, 34], [/^focus\.h$/, 34], [/^ad\.watch$/, 36], [/^listen\.o/, 30], [/^hero\.[ab]$/, 38], [/^film\.h$/, 32], [/^price\.h$/, 34], [/^dot$/, 2]];
const width = s => [...s.normalize('NFC')].reduce((n, c) => n + (/\p{M}/u.test(c) ? 0 : /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uff60]/.test(c) ? 1.8 : 1), 0);
let bad = 0; const say = (c, ...m) => { console.log(c, ...m); bad++; };
for (const c of codes) {
  let t; try { t = load(c); } catch (e) { say(c, e.message); continue; }
  const miss = ids.filter(k => typeof t[k] !== 'string' || !t[k].trim()), extra = Object.keys(t).filter(k => !(k in en)); if (miss.length) say(c, 'missing', miss.join(' ')); if (extra.length) say(c, 'unknown', extra.join(' '));
  for (const k of ids) { const v = t[k]; if (!v) continue;
    const m = MOST.find(([r]) => r.test(k)); if (m && width(v) > m[1]) say(c, k, `${Math.round(width(v))} characters, at most ${m[1]}:`, v);
    if (/[<>{}]/.test(v.replace('{n}', '')) || /^\s|\s$|\s\s/.test(v)) say(c, k, 'has < > { } or stray spaces:', v);
    if (en[k].includes('{n}') !== v.includes('{n}')) say(c, k, 'needs {n}'); if (en[k].includes('PurJam') && !v.includes('PurJam')) say(c, k, 'lost the name PurJam:', v);
    if (!/^en/.test(c) && v === en[k] && v.length > 16) say(c, k, 'is still English:', v);
    if (/^s\./.test(k) && /[.。।!]$/.test(v)) say(c, k, 'ends with a stop; the page adds "dot" itself:', v); }
}
console.log(bad ? `${bad} to look at` : `${codes.length} ok`); process.exit(bad ? 1 : 0);
