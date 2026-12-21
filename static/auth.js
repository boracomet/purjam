'use strict';
// Sign-in, sign-up, first-run setup and forgotten password (/login, /signup, /setup, /forgot, /reset).
(async () => {
  const $ = s => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const setup = location.pathname === '/setup';
  const signup = setup || location.pathname === '/signup';
  // only a path on this site: no "//host", "/\host" or control characters (browsers drop tabs and newlines)
  const rawNext = q.get('next') || '/';
  const next = /^\/(?![\/\\])[^\\\x00-\x1f\x7f]*$/.test(rawNext) ? rawNext : '/';
  const invite = q.get('invite') || (next.match(/invite=(\w+)/) || [])[1] || '';
  const show = (el, on = true) => { el.hidden = !on; };
  const err = m => { $('#err').textContent = m; show($('#err'), !!m); };

  let me = {};
  try { me = await fetch('/api/me').then(r => r.json()); } catch {}
  const post = async (url, body) => {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Olmadı, tekrar dene'), { expired: j.expired });
    return j;
  };
  if (location.pathname === '/reset') { resetPage(); return; }
  if (me.user) { location.replace(next); return; }
  if (!setup && me.hasUsers === false) { location.replace('/setup'); return; }

  if (location.pathname === '/forgot') { forgotPage(); return; }
  if (!signup) { show($('#forgot')); $('#forgot a').href = '/forgot?' + new URLSearchParams({ next }); }

  document.title = (signup ? 'Kayıt ol' : 'Giriş') + ' · PurJam';
  $('#title').textContent = signup ? 'PurJam hesabını oluştur' : "PurJam'e giriş yap";
  $('#lead').textContent = signup
    ? (me.hasUsers ? 'Ücretsiz. Adın her canvasta aynı görünür, davet gönderebilirsin.' : 'İlk hesap bu sunucunun admini olur.')
    : 'Canvaslarına ve ekibine kaldığın yerden devam et.';
  if (setup) {
    document.title = 'Kurulum · PurJam';
    $('#title').textContent = "PurJam'i kur";
    $('#lead').textContent = 'Bu sunucuda henüz hesap yok. Açacağın hesap admin olur. Setup token sunucu günlüğünde yazar; ya da SETUP_TOKEN ile verdiğin değerdir.';
    show($('#setupRow'));
  }
  if (signup) {
    show($('#nameRow'));
    $('#whoLbl').textContent = 'E-posta';
    $('#who').type = 'email'; $('#who').autocomplete = 'email';
    $('#pass').autocomplete = 'new-password'; $('#pass').placeholder = 'Güçlü bir şifre seç';
    show($('#passHint')); passwordHint($('#pass'), $('#passHint'), () => [$('#name').value, $('#who').value]);
    $('#go').textContent = 'Hesap oluştur';
    if (me.requireLogin && me.hasUsers) { show($('#invRow')); $('#invite').value = invite; }
  }
  const keep = new URLSearchParams({ next }); if (invite) keep.set('invite', invite);
  $('#switch').innerHTML = setup ? 'Token\'ı görmek için sunucuda: <code>purjam setup-token</code>' : signup
    ? `Hesabın var mı? <a href="/login?${keep}">Giriş yap</a>`
    : `Hesabın yok mu? <a href="/signup?${keep}">Kayıt ol</a>`;
  if (me.requireLogin || setup) show($('#fine'), false);
  if (me.google && !setup) {
    show($('#google')); show($('#or'));
    $('#google').href = '/auth/google?' + keep;
  }
  if (q.get('error')) err(q.get('error'));
  (setup ? $('#setup') : signup ? $('#name') : $('#who')).focus();

  $('#form').addEventListener('submit', async e => {
    e.preventDefault();
    err('');
    const body = signup
      ? { name: $('#name').value, email: $('#who').value, password: $('#pass').value, invite: $('#invite').value || invite, setup: setup ? $('#setup').value : undefined }
      : { name: $('#who').value, password: $('#pass').value };
    if (setup && !body.setup.trim()) { err('Setup token\'ı yaz'); return; }
    if (signup && !body.email) { err('E-posta adresini yaz'); return; }
    if (signup) { const why = passwordIssue(body.password, body.name, body.email); if (why) { err(why); return; } }
    $('#go').disabled = true;
    try {
      const r = await fetch(signup ? '/api/register' : '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Olmadı, tekrar dene');
      if (j.user?.name) localStorage.name = j.user.name;
      if (j.canvas) { if (j.token) localStorage['tok:' + j.canvas] = j.token; location.replace('/#c=' + j.canvas); return; }
      location.replace(setup ? '/admin' : next);
    } catch (x) { err(x.message); $('#go').disabled = false; }
  });

  // --- ask for a link by e-mail
  function forgotPage() {
    document.title = 'Şifremi unuttum · PurJam';
    $('#title').textContent = 'Şifreni mi unuttun?';
    $('#lead').textContent = 'Hesabının e-posta adresini yaz; yeni şifre belirlemen için bir bağlantı gönderelim.';
    $('#whoLbl').textContent = 'E-posta';
    $('#who').type = 'email'; $('#who').autocomplete = 'email';
    show($('#passRow'), false); show($('#fine'), false);
    $('#go').textContent = 'Bağlantı gönder';
    $('#switch').innerHTML = '<a href="/login">Girişe dön</a>';
    if (!me.reset) { err('Bu sunucuda e-posta gönderimi ayarlı değil. Şifreni sıfırlaması için site yöneticisine yaz.'); show($('#form'), false); return; }
    $('#who').focus();
    $('#form').addEventListener('submit', async e => {
      e.preventDefault(); err('');
      const email = $('#who').value.trim();
      if (!email) { err('E-posta adresini yaz'); return; }
      $('#go').disabled = true;
      try {
        await post('/api/forgot', { email, lang: typeof LANG === 'string' ? LANG : 'tr' });
        show($('#form'), false);
        $('#done').textContent = 'Bu adresle bir hesap varsa bağlantıyı gönderdik. Birkaç dakika içinde gelmezse spam klasörüne bak. Bağlantı 1 saat geçerli.';
        show($('#done'));
      } catch (x) { err(x.message); $('#go').disabled = false; }
    });
  }

  // --- the link from the e-mail: choose the new password
  async function resetPage() {
    const token = (location.hash.match(/t=([^&]+)/) || [])[1] || '';
    history.replaceState(null, '', '/reset'); // not left in the address bar or history
    document.title = 'Yeni şifre · PurJam';
    $('#title').textContent = 'Yeni şifreni belirle';
    $('#lead').textContent = 'Kaydedince diğer bütün cihazlardaki oturumların kapanır.';
    show($('#whoRow'), false); show($('#fine'), false); show($('#form'), false);
    $('#switch').innerHTML = '<a href="/forgot">Yeni bağlantı iste</a>';
    let who;
    try { who = await post('/api/reset', { token, check: true }); } catch (x) { err(x.message); return; }
    show($('#form'));
    $('#passLbl').textContent = 'Yeni şifre';
    $('#pass').autocomplete = 'new-password'; $('#pass').placeholder = 'Güçlü bir şifre seç';
    $('#who').value = who.email; // for password managers
    show($('#passHint')); passwordHint($('#pass'), $('#passHint'), () => [who.name, who.email]);
    $('#go').textContent = 'Şifreyi kaydet';
    $('#pass').focus();
    $('#form').addEventListener('submit', async e => {
      e.preventDefault(); err('');
      const password = $('#pass').value, why = passwordIssue(password, who.name, who.email);
      if (why) { err(why); return; }
      $('#go').disabled = true;
      try {
        const j = await post('/api/reset', { token, password });
        localStorage.name = j.user.name;
        location.replace('/');
      } catch (x) { err(x.message); if (x.expired) show($('#form'), false); $('#go').disabled = false; }
    });
  }
})();
