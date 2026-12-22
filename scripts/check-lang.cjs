// node scripts/check-lang.cjs <code>...  (run from the repo root) checks static/i18n/<code>.js and static/landing-i18n/<code>.js
// against the German files: same Turkish keys, every value translated (non-empty).
const fs = require('fs'), vm = require('vm');
const load = f => { const ctx = { EN: {}, EN_RX: [], PHRASES: {}, PHRASES_EN: {}, Object, console }; ctx.window = ctx; ctx.globalThis = ctx;
  let src = fs.readFileSync(f, 'utf8').replace(/^\s*export\s+(const|let|var)\s+/gm, 'var ').replace(/^\s*export\s+default\s+/gm, 'var __default = ');
  vm.runInNewContext(src, ctx); return ctx; };
const keys = o => Object.keys(o || {});
const ref = load('static/i18n/de_DE.js');
let bad = 0;
for (const c of process.argv.slice(2)) {
  for (const f of [`static/i18n/${c}.js`, `static/landing-i18n/${c}.js`]) if (!fs.existsSync(f)) { console.log(c, 'MISSING', f); bad++; }
  if (!fs.existsSync(`static/i18n/${c}.js`)) continue;
  try {
    const x = load(`static/i18n/${c}.js`);
    const miss = keys(ref.EN).filter(k => !(k in x.EN) || !String(x.EN[k]).trim());
    if (miss.length) { console.log(c, 'app: missing', miss.length, 'keys, e.g.', JSON.stringify(miss.slice(0, 3))); bad++; }
    else {
      // a copy of another language is not a translation
      const long = keys(ref.EN).filter(k => ref.EN[k].length > 15), base = s => s.split('_')[0];
      let worst = 0, who = '';
      for (const f of fs.readdirSync('static/i18n')) {
        const o = f.replace(/\.js$/, ''); if (o === c || base(o) === base(c)) continue;
        let y; try { y = load(`static/i18n/${f}`).EN; } catch { continue; }
        const same = long.filter(k => x.EN[k] === y[k]).length / long.length;
        if (same > worst) { worst = same; who = o; }
      }
      if (worst > 0.5) { console.log(c, `app: ${Math.round(worst * 100)}% identical to ${who}: translate it, do not copy`); bad++; }
      else console.log(c, 'app ok', keys(x.EN).length);
    }
    if (fs.existsSync(`static/landing-i18n/${c}.js`)) {
      const lr = load('static/landing-i18n/de_DE.js'), l = load(`static/landing-i18n/${c}.js`);
      const lm = keys(lr.STRINGS).filter(k => !l.STRINGS || !(k in l.STRINGS) || !String(l.STRINGS[k]).trim());
      const shape = ['DEMO', 'COMPARE'].filter(n => !l[n] || JSON.stringify(Object.keys(l[n])) !== JSON.stringify(Object.keys(lr[n])));
      if (lm.length || shape.length) { console.log(c, 'landing: missing', lm.length, 'strings', shape.join(' ')); bad++; } else console.log(c, 'landing ok');
    }
  } catch (e) { console.log(c, 'ERROR', e.message); bad++; }
}
process.exit(bad ? 1 : 0);
