// The same rule as password.go: the server has the last word; this only
// tells people early what is missing.
function passwordIssue(pw, name, email) {
  if (pw.length > 72) return 'Şifre en fazla 72 karakter olabilir';
  if ([...pw].length < 10) return 'Şifre en az 10 karakter olmalı';
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{L}\p{Nd}]/u].filter(r => r.test(pw)).length;
  if (kinds < 3 && [...pw].length < 16) return 'Şifrede büyük harf, küçük harf, rakam ve sembolden en az üçü olmalı (ya da 16+ karakterlik bir cümle kullan)';
  const low = pw.toLocaleLowerCase('tr');
  if (new Set(low).size < 5) return 'Şifre çok tekrarlı: daha çeşitli karakterler kullan';
  const parts = [(name || '').trim().toLocaleLowerCase('tr'), (name || '').replace(/ /g, '').toLocaleLowerCase('tr'), (email || '').split('@')[0].toLocaleLowerCase('tr')];
  if (parts.some(p => [...p].length >= 3 && low.includes(p))) return 'Şifre adını ya da e-posta adresini içermemeli';
  return '';
}
function passwordHint(input, out, ctx) {
  const show = () => {
    const v = input.value, why = v ? passwordIssue(v, ...ctx()) : '';
    out.textContent = !v ? 'En az 10 karakter; büyük-küçük harf, rakam ve sembolden en az üçü. Uzun bir cümle de olur.' : why ? (typeof t === 'function' ? t(why) : why) : 'Güçlü şifre ✓';
    out.className = 'pwHint' + (v && !why ? ' ok' : v ? ' bad' : '');
  };
  input.addEventListener('input', show); show();
}
