/* Which address belongs to which player of another site. Shared by the canvas
   and the published page; the server checks addresses again (media.go). */
'use strict';

function ytParts(src) {
  try {
    const u = new URL(src);
    let v = u.searchParams.get('v') || (u.hostname === 'youtu.be' ? u.pathname.slice(1) : '');
    const m = u.pathname.match(/\/(embed|shorts|live)\/([\w-]{6,})/); if (m) v = m[2];
    return { v: /^[\w-]{6,64}$/.test(v) ? v : '', list: /^[\w-]{6,64}$/.test(u.searchParams.get('list') || '') ? u.searchParams.get('list') : '' };
  } catch { return { v: '', list: '' }; }
}
const EMBED_NAMES = { yt: 'YouTube', spotify: 'Spotify', vimeo: 'Vimeo', loom: 'Loom', gdoc: 'Google', figma: 'Figma' };
function ytStart(u) {
  const m = String(u.searchParams.get('t') || u.searchParams.get('start') || '').match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  return m ? (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0) : 0;
}
// The plain address (what the server keeps), the frame to show and a size.
function embedOf(raw) {
  const uri = String(raw || '').trim().match(/^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]{10,40})$/);
  const u = webURL(uri ? `https://open.spotify.com/${uri[1]}/${uri[2]}` : String(raw || '').trim()); if (!u) return null;
  const h = u.hostname.replace(/^(www|m)\./, ''), p = u.pathname; let m;
  if (h === 'youtu.be' || /(^|\.)youtube\.com$/.test(h)) {
    const { v, list } = ytParts(u.href); if (!v && !list) return null;
    const t = v ? ytStart(u) : 0, short = /^\/shorts\//.test(p), q = new URLSearchParams({ autoplay: '1', playsinline: '1', rel: '0' });
    if (t) q.set('start', t); if (list) q.set('list', list); if (!v) q.delete('autoplay');
    return { k: 'yt', v, url: v ? `https://www.youtube.com/watch?v=${v}${list ? '&list=' + list : ''}${t ? '&t=' + t : ''}` : `https://www.youtube.com/playlist?list=${list}`,
      src: `https://www.youtube-nocookie.com/embed/${v || 'videoseries'}?${q}`, w: short ? 300 : 480, h: (short ? 533 : 270) + 34 };
  }
  if (h === 'open.spotify.com' && (m = p.match(/^\/(?:intl-[\w-]+\/)?(?:embed\/)?(?:user\/[^/]+\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]{10,40})/)))
    return { k: 'spotify', type: m[1], url: `https://open.spotify.com/${m[1]}/${m[2]}`, src: `https://open.spotify.com/embed/${m[1]}/${m[2]}`, w: 340, h: (m[1] === 'track' || m[1] === 'episode' ? 152 : 352) + 34 };
  if ((h === 'vimeo.com' || h === 'player.vimeo.com') && (m = p.match(/^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,16}))?/))) {
    const key = m[2] || (/^[0-9a-f]{6,16}$/.test(u.searchParams.get('h') || '') ? u.searchParams.get('h') : '');
    return { k: 'vimeo', url: `https://vimeo.com/${m[1]}${key ? '/' + key : ''}`, src: `https://player.vimeo.com/video/${m[1]}${key ? '?h=' + key : ''}`, w: 480, h: 304 };
  }
  if (h === 'loom.com' && (m = p.match(/^\/(?:share|embed)\/([0-9a-f]{20,40})/))) return { k: 'loom', url: `https://www.loom.com/share/${m[1]}`, src: `https://www.loom.com/embed/${m[1]}`, w: 480, h: 304 };
  if (h === 'docs.google.com' && (m = p.match(/^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]{20,100})/)))
    return { k: 'gdoc', url: `https://docs.google.com/${m[1]}/d/${m[2]}`, src: `https://docs.google.com/${m[1]}/d/${m[2]}/${m[1] === 'presentation' ? 'embed' : 'preview'}`, w: 640, h: m[1] === 'presentation' ? 420 : 560 };
  if (h === 'figma.com' && (m = p.match(/^\/(design|file|board|proto|slides)\/([A-Za-z0-9]{10,40})/))) {
    const url = `https://www.figma.com/${m[1]}/${m[2]}`;
    return { k: 'figma', url, src: 'https://www.figma.com/embed?embed_host=share&url=' + encodeURIComponent(url), w: 640, h: 484 };
  }
  return null;
}
