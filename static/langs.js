'use strict';
/* Supported languages (165), based on WordPress.org core translations
   plus Turkish and English, sorted by native name. */
const LANG_LIST = [
  { code: "af", native: "Afrikaans", english: "Afrikaans", dir: "ltr" },
  { code: "so_SO", native: "Afsoomaali", english: "Somali", dir: "ltr" },
  { code: "arg", native: "Aragonés", english: "Aragonese", dir: "ltr" },
  { code: "ast", native: "Asturianu", english: "Asturian", dir: "ltr" },
  { code: "ibo", native: "Asụsụ Igbo", english: "Igbo", dir: "ltr" },
  { code: "az", native: "Azərbaycan dili", english: "Azerbaijani", dir: "ltr" },
  { code: "id_ID", native: "Bahasa Indonesia", english: "Indonesian", dir: "ltr" },
  { code: "ms_MY", native: "Bahasa Melayu", english: "Malay", dir: "ltr" },
  { code: "jv_ID", native: "Basa Jawa", english: "Javanese", dir: "ltr" },
  { code: "su_ID", native: "Basa Sunda", english: "Sundanese", dir: "ltr" },
  { code: "bs_BA", native: "Bosanski", english: "Bosnian", dir: "ltr" },
  { code: "bre", native: "Brezhoneg", english: "Breton", dir: "ltr" },
  { code: "ca", native: "Català", english: "Catalan", dir: "ltr" },
  { code: "ca_valencia", native: "Català (Valencià)", english: "Catalan (Valencian)", dir: "ltr" },
  { code: "ceb", native: "Cebuano", english: "Cebuano", dir: "ltr" },
  { code: "sna", native: "ChiShona", english: "Shona", dir: "ltr" },
  { code: "co", native: "Corsu", english: "Corsican", dir: "ltr" },
  { code: "me_ME", native: "Crnogorski jezik", english: "Montenegrin", dir: "ltr" },
  { code: "cy", native: "Cymraeg", english: "Welsh", dir: "ltr" },
  { code: "da_DK", native: "Dansk", english: "Danish", dir: "ltr" },
  { code: "de_DE", native: "Deutsch", english: "German", dir: "ltr" },
  { code: "de_CH", native: "Deutsch (Schweiz)", english: "German (Switzerland)", dir: "ltr" },
  { code: "de_CH_informal", native: "Deutsch (Schweiz, Du)", english: "German (Switzerland, Informal)", dir: "ltr" },
  { code: "de_DE_formal", native: "Deutsch (Sie)", english: "German (Formal)", dir: "ltr" },
  { code: "de_AT", native: "Deutsch (Österreich)", english: "German (Austria)", dir: "ltr" },
  { code: "et", native: "Eesti", english: "Estonian", dir: "ltr" },
  { code: "en", native: "English", english: "English", dir: "ltr" },
  { code: "en_AU", native: "English (Australia)", english: "English (Australia)", dir: "ltr" },
  { code: "en_CA", native: "English (Canada)", english: "English (Canada)", dir: "ltr" },
  { code: "en_NZ", native: "English (New Zealand)", english: "English (New Zealand)", dir: "ltr" },
  { code: "en_ZA", native: "English (South Africa)", english: "English (South Africa)", dir: "ltr" },
  { code: "en_GB", native: "English (UK)", english: "English (UK)", dir: "ltr" },
  { code: "es_ES", native: "Español", english: "Spanish (Spain)", dir: "ltr" },
  { code: "es_AR", native: "Español de Argentina", english: "Spanish (Argentina)", dir: "ltr" },
  { code: "es_CL", native: "Español de Chile", english: "Spanish (Chile)", dir: "ltr" },
  { code: "es_CO", native: "Español de Colombia", english: "Spanish (Colombia)", dir: "ltr" },
  { code: "es_CR", native: "Español de Costa Rica", english: "Spanish (Costa Rica)", dir: "ltr" },
  { code: "es_EC", native: "Español de Ecuador", english: "Spanish (Ecuador)", dir: "ltr" },
  { code: "es_GT", native: "Español de Guatemala", english: "Spanish (Guatemala)", dir: "ltr" },
  { code: "es_HN", native: "Español de Honduras", english: "Spanish (Honduras)", dir: "ltr" },
  { code: "es_MX", native: "Español de México", english: "Spanish (Mexico)", dir: "ltr" },
  { code: "es_PE", native: "Español de Perú", english: "Spanish (Peru)", dir: "ltr" },
  { code: "es_PR", native: "Español de Puerto Rico", english: "Spanish (Puerto Rico)", dir: "ltr" },
  { code: "es_DO", native: "Español de República Dominicana", english: "Spanish (Dominican Republic)", dir: "ltr" },
  { code: "es_UY", native: "Español de Uruguay", english: "Spanish (Uruguay)", dir: "ltr" },
  { code: "es_VE", native: "Español de Venezuela", english: "Spanish (Venezuela)", dir: "ltr" },
  { code: "eo", native: "Esperanto", english: "Esperanto", dir: "ltr" },
  { code: "eu", native: "Euskara", english: "Basque", dir: "ltr" },
  { code: "fr_FR", native: "Français", english: "French (France)", dir: "ltr" },
  { code: "fr_BE", native: "Français de Belgique", english: "French (Belgium)", dir: "ltr" },
  { code: "fr_CA", native: "Français du Canada", english: "French (Canada)", dir: "ltr" },
  { code: "fy", native: "Frysk", english: "Frisian", dir: "ltr" },
  { code: "fo", native: "Føroyskt", english: "Faroese", dir: "ltr" },
  { code: "ga", native: "Gaeilge", english: "Irish", dir: "ltr" },
  { code: "gl_ES", native: "Galego", english: "Galician", dir: "ltr" },
  { code: "gd", native: "Gàidhlig", english: "Scottish Gaelic", dir: "ltr" },
  { code: "hau", native: "Harshen Hausa", english: "Hausa", dir: "ltr" },
  { code: "hr", native: "Hrvatski", english: "Croatian", dir: "ltr" },
  { code: "kin", native: "Ikinyarwanda", english: "Kinyarwanda", dir: "ltr" },
  { code: "xho", native: "isiXhosa", english: "Xhosa", dir: "ltr" },
  { code: "zul", native: "isiZulu", english: "Zulu", dir: "ltr" },
  { code: "it_IT", native: "Italiano", english: "Italian", dir: "ltr" },
  { code: "sw", native: "Kiswahili", english: "Swahili", dir: "ltr" },
  { code: "hat", native: "Kreyòl ayisyen", english: "Haitian Creole", dir: "ltr" },
  { code: "kmr", native: "Kurdî", english: "Kurdish (Kurmanji)", dir: "ltr" },
  { code: "la", native: "Latina", english: "Latin", dir: "ltr" },
  { code: "lv", native: "Latviešu valoda", english: "Latvian", dir: "ltr" },
  { code: "lt_LT", native: "Lietuvių kalba", english: "Lithuanian", dir: "ltr" },
  { code: "lin", native: "Lingála", english: "Lingala", dir: "ltr" },
  { code: "lb_LU", native: "Lëtzebuergesch", english: "Luxembourgish", dir: "ltr" },
  { code: "hu_HU", native: "Magyar", english: "Hungarian", dir: "ltr" },
  { code: "mg_MG", native: "Malagasy", english: "Malagasy", dir: "ltr" },
  { code: "mlt", native: "Malti", english: "Maltese", dir: "ltr" },
  { code: "nl_NL", native: "Nederlands", english: "Dutch", dir: "ltr" },
  { code: "nl_BE", native: "Nederlands (België)", english: "Dutch (Belgium)", dir: "ltr" },
  { code: "nl_NL_formal", native: "Nederlands (Formeel)", english: "Dutch (Formal)", dir: "ltr" },
  { code: "pcm", native: "Nigerian Pidgin", english: "Nigerian Pidgin", dir: "ltr" },
  { code: "nb_NO", native: "Norsk bokmål", english: "Norwegian (Bokmål)", dir: "ltr" },
  { code: "nn_NO", native: "Norsk nynorsk", english: "Norwegian (Nynorsk)", dir: "ltr" },
  { code: "oci", native: "Occitan", english: "Occitan", dir: "ltr" },
  { code: "lug", native: "Oluganda", english: "Luganda", dir: "ltr" },
  { code: "uz_UZ", native: "O‘zbekcha", english: "Uzbek", dir: "ltr" },
  { code: "pl_PL", native: "Polski", english: "Polish", dir: "ltr" },
  { code: "pt_PT", native: "Português", english: "Portuguese (Portugal)", dir: "ltr" },
  { code: "pt_PT_ao90", native: "Português (AO90)", english: "Portuguese (Portugal, AO90)", dir: "ltr" },
  { code: "pt_AO", native: "Português de Angola", english: "Portuguese (Angola)", dir: "ltr" },
  { code: "pt_BR", native: "Português do Brasil", english: "Portuguese (Brazil)", dir: "ltr" },
  { code: "ro_RO", native: "Română", english: "Romanian", dir: "ltr" },
  { code: "roh", native: "Rumantsch", english: "Romansh", dir: "ltr" },
  { code: "srd", native: "Sardu", english: "Sardinian", dir: "ltr" },
  { code: "sq", native: "Shqip", english: "Albanian", dir: "ltr" },
  { code: "scn", native: "Sicilianu", english: "Sicilian", dir: "ltr" },
  { code: "sk_SK", native: "Slovenčina", english: "Slovak", dir: "ltr" },
  { code: "sl_SI", native: "Slovenščina", english: "Slovenian", dir: "ltr" },
  { code: "fi", native: "Suomi", english: "Finnish", dir: "ltr" },
  { code: "sv_SE", native: "Svenska", english: "Swedish", dir: "ltr" },
  { code: "tl", native: "Tagalog", english: "Tagalog", dir: "ltr" },
  { code: "mri", native: "Te Reo Māori", english: "Maori", dir: "ltr" },
  { code: "vi", native: "Tiếng Việt", english: "Vietnamese", dir: "ltr" },
  { code: "tuk", native: "Türkmençe", english: "Turkmen", dir: "ltr" },
  { code: "tr", native: "Türkçe", english: "Turkish", dir: "ltr" },
  { code: "vec", native: "Vèneto", english: "Venetian", dir: "ltr" },
  { code: "wol", native: "Wolof", english: "Wolof", dir: "ltr" },
  { code: "yor", native: "Yorùbá", english: "Yoruba", dir: "ltr" },
  { code: "is_IS", native: "Íslenska", english: "Icelandic", dir: "ltr" },
  { code: "cs_CZ", native: "Čeština", english: "Czech", dir: "ltr" },
  { code: "el", native: "Ελληνικά", english: "Greek", dir: "ltr" },
  { code: "ba", native: "Башҡорт теле", english: "Bashkir", dir: "ltr" },
  { code: "bel", native: "Беларуская мова", english: "Belarusian", dir: "ltr" },
  { code: "bg_BG", native: "Български", english: "Bulgarian", dir: "ltr" },
  { code: "kir", native: "Кыргызча", english: "Kyrgyz", dir: "ltr" },
  { code: "mk_MK", native: "Македонски јазик", english: "Macedonian", dir: "ltr" },
  { code: "mn", native: "Монгол", english: "Mongolian", dir: "ltr" },
  { code: "ru_RU", native: "Русский", english: "Russian", dir: "ltr" },
  { code: "sr_RS", native: "Српски језик", english: "Serbian", dir: "ltr" },
  { code: "tt_RU", native: "Татар теле", english: "Tatar", dir: "ltr" },
  { code: "tg", native: "Тоҷикӣ", english: "Tajik", dir: "ltr" },
  { code: "uk", native: "Українська", english: "Ukrainian", dir: "ltr" },
  { code: "kk", native: "Қазақ тілі", english: "Kazakh", dir: "ltr" },
  { code: "hy", native: "Հայերեն", english: "Armenian", dir: "ltr" },
  { code: "ne_NP", native: "नेपाली", english: "Nepali", dir: "ltr" },
  { code: "mr", native: "मराठी", english: "Marathi", dir: "ltr" },
  { code: "hi_IN", native: "हिन्दी", english: "Hindi", dir: "ltr" },
  { code: "as", native: "অসমীয়া", english: "Assamese", dir: "ltr" },
  { code: "bn_BD", native: "বাংলা", english: "Bengali (Bangladesh)", dir: "ltr" },
  { code: "bn_IN", native: "বাংলা (ভারত)", english: "Bengali (India)", dir: "ltr" },
  { code: "pa_IN", native: "ਪੰਜਾਬੀ", english: "Panjabi (India)", dir: "ltr" },
  { code: "gu", native: "ગુજરાતી", english: "Gujarati", dir: "ltr" },
  { code: "te", native: "తెలుగు", english: "Telugu", dir: "ltr" },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada", dir: "ltr" },
  { code: "my_MM", native: "ဗမာစာ", english: "Myanmar (Burmese)", dir: "ltr" },
  { code: "ka_GE", native: "ქართული", english: "Georgian", dir: "ltr" },
  { code: "tir", native: "ትግርኛ", english: "Tigrinya", dir: "ltr" },
  { code: "ja", native: "日本語", english: "Japanese", dir: "ltr" },
  { code: "zh_CN", native: "简体中文", english: "Chinese (China)", dir: "ltr" },
  { code: "ko_KR", native: "한국어", english: "Korean", dir: "ltr" }
];

const LANGS = LANG_LIST.map(l => l.code);
const _LANG_MAP = Object.create(null);
const _LANG_LOWER = Object.create(null);
for (const l of LANG_LIST) {
  _LANG_MAP[l.code] = l;
  _LANG_LOWER[l.code.toLowerCase()] = l.code;
}

// Aliases and preferred base-language defaults for browser detection.
const _LANG_BASE = {
  en: 'en', tr: 'tr', ar: 'ar', es: 'es_ES', de: 'de_DE', fr: 'fr_FR',
  pt: 'pt_PT', nl: 'nl_NL', it: 'it_IT', ru: 'ru_RU', ja: 'ja', ko: 'ko_KR',
  zh: 'zh_CN', pl: 'pl_PL', cs: 'cs_CZ', da: 'da_DK', sv: 'sv_SE', nb: 'nb_NO',
  nn: 'nn_NO', no: 'nb_NO', el: 'el', he: 'he_IL', iw: 'he_IL', hi: 'hi_IN',
  bn: 'bn_BD', ta: 'ta_IN', pa: 'pa_IN', fa: 'fa_IR', hu: 'hu_HU', ro: 'ro_RO',
  sk: 'sk_SK', sl: 'sl_SI', sr: 'sr_RS', bg: 'bg_BG', lt: 'lt_LT', is: 'is_IS',
  ka: 'ka_GE', hy: 'hy', mk: 'mk_MK', mn: 'mn', bs: 'bs_BA', gl: 'gl_ES',
  uz: 'uz_UZ', tt: 'tt_RU', my: 'my_MM', ne: 'ne_NP', si: 'si_LK', ml: 'ml_IN',
  kn: 'kn', te: 'te', gu: 'gu', mr: 'mr', as: 'as', ug: 'ug_CN', so: 'so_SO',
  mg: 'mg_MG', lb: 'lb_LU', sa: 'sa_IN', id: 'id_ID', in: 'id_ID', ms: 'ms_MY',
  jv: 'jv_ID', su: 'su_ID', be: 'bel', ky: 'kir', an: 'arg', lg: 'lug',
  oc: 'oci', sd: 'snd', yo: 'yor', mt: 'mlt', ht: 'hat', ha: 'hau', ig: 'ibo',
  zu: 'zul', xh: 'xho', sn: 'sna', mi: 'mri', rw: 'kin', tk: 'tuk', or: 'ory',
  br: 'bre', rm: 'roh', sc: 'srd', ti: 'tir', wo: 'wol', ln: 'lin', ku: 'kmr',
  fil: 'tl',
};

const _LANG_EXACT_ALIAS = {
  tr_tr: 'tr', en_us: 'en', zh_hans: 'zh_CN', zh_hans_cn: 'zh_CN',
  zh_hans_sg: 'zh_SG', zh_hant: 'zh_TW', zh_hant_tw: 'zh_TW', zh_hant_hk: 'zh_HK',
  zh_mo: 'zh_HK', pt_br: 'pt_BR', es_419: 'es_MX', sr_latn: 'bs_BA', sr_cyrl: 'sr_RS',
  pa_arab: 'pa_PK', pa_guru: 'pa_IN', az_arab: 'azb', ku_arab: 'ckb', ku_latn: 'kmr',
  he: 'he_IL', nb: 'nb_NO', nn: 'nn_NO',
};

function langMeta(code) {
  return _LANG_MAP[code] || _LANG_MAP.en;
}

function matchLang(tag) {
  if (!tag || typeof tag !== 'string') return null;
  const norm = tag.trim().replace(/-/g, '_').toLowerCase();
  if (!norm) return null;
  if (_LANG_LOWER[norm]) return _LANG_LOWER[norm];
  if (_LANG_EXACT_ALIAS[norm]) return _LANG_EXACT_ALIAS[norm];
  // Try dropping script subtag (e.g. pt_Latn_BR -> pt_BR)
  const parts = norm.split('_');
  if (parts.length >= 3) {
    const two = parts[0] + '_' + parts[parts.length - 1];
    if (_LANG_LOWER[two]) return _LANG_LOWER[two];
    if (_LANG_EXACT_ALIAS[two]) return _LANG_EXACT_ALIAS[two];
  }
  const base = parts[0];
  if (_LANG_BASE[base]) return _LANG_BASE[base];
  if (_LANG_LOWER[base]) return _LANG_LOWER[base];
  for (const l of LANG_LIST) {
    if (l.code.toLowerCase().startsWith(base + '_')) return l.code;
  }
  return null;
}

function detectLang(override) {
  if (override) {
    const m = matchLang(override);
    if (m) return m;
  }
  try {
    const saved = localStorage.getItem('purjam-lang');
    if (saved) {
      const m = matchLang(saved);
      if (m) return m;
    }
  } catch (_) {}
  const nav = (typeof navigator !== 'undefined' && Array.isArray(navigator.languages) && navigator.languages.length)
    ? navigator.languages
    : (typeof navigator !== 'undefined' && navigator.language ? [navigator.language] : []);
  for (const tag of nav) {
    const m = matchLang(tag);
    if (m) return m;
  }
  return 'en';
}

// Map WP codes to clean BCP-47 tags valid for <html lang> and Intl.
const _BCP47_MAP = {
  tr: 'tr-TR', en: 'en-US', arg: 'an', bel: 'be', bre: 'br', hat: 'ht',
  hau: 'ha', ibo: 'ig', kin: 'rw', kir: 'ky', lin: 'ln', lug: 'lg',
  mlt: 'mt', mri: 'mi', oci: 'oc', ory: 'or', roh: 'rm', sna: 'sn',
  snd: 'sd', srd: 'sc', tir: 'ti', tuk: 'tk', wol: 'wo', xho: 'xh',
  yor: 'yo', zul: 'zu', ca_valencia: 'ca-ES', de_DE_formal: 'de-DE',
  de_CH_informal: 'de-CH', nl_NL_formal: 'nl-NL', pt_PT_ao90: 'pt-PT',
  me_ME: 'sr-Latn-ME',
};

function langToLocale(code) {
  const raw = _BCP47_MAP[code] || String(code || 'en-US').replace(/_/g, '-');
  try {
    const canon = Intl.getCanonicalLocales(raw)[0];
    if (canon) {
      new Intl.DateTimeFormat(canon);
      return canon;
    }
  } catch (_) {}
  return 'en-US';
}

function langToHtmlTag(code) {
  if (code === 'tr') return 'tr';
  if (code === 'en') return 'en';
  return langToLocale(code);
}

function setLang(l) {
  const code = matchLang(l);
  if (!code) return;
  try { localStorage.setItem('purjam-lang', code); } catch (_) {}
  if (typeof location !== 'undefined') {
    const u = new URL(location.href);
    if (u.searchParams.has('lang')) {
      u.searchParams.set('lang', code);
      location.href = u.toString();
      return;
    }
    location.reload();
  }
}

// The server writes a person's first canvas and the examples in their language:
// it reads this cookie (pageLang in samples.go).
if (typeof document !== 'undefined') {
  try { document.cookie = 'purjam-lang=' + detectLang() + ';path=/;max-age=31536000;samesite=lax' + (location.protocol === 'https:' ? ';secure' : ''); } catch (_) {}
}

if (typeof window !== 'undefined') {
  window.LANG_LIST = LANG_LIST;
  window.LANGS = LANGS;
  window.langMeta = langMeta;
  window.matchLang = matchLang;
  window.detectLang = detectLang;
  window.langToLocale = langToLocale;
  window.langToHtmlTag = langToHtmlTag;
  window.setLang = setLang;
}
