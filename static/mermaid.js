// Mermaid diagrams: code in, a picture out. The library (static/vendor) is big,
// so it is fetched only when a diagram is on screen. The drawing is shown as an
// <img>: whatever someone writes in a diagram, it cannot run or restyle the page.
const mmdSrc = '/static/vendor/mermaid.min.js?v=11.17.2';
const mmdDone = new Map(); // theme + code → promise of { url, w, h }
let mmdLib = null, mmdQueue = Promise.resolve(), mmdN = 0;

function mmdLoad() {
  return mmdLib ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = mmdSrc; s.onload = () => ok(window.mermaid);
    s.onerror = () => { mmdLib = null; s.remove(); no(new Error('Diyagram çizici yüklenemedi')); };
    document.head.append(s);
  });
}
async function mmdDraw(code, dark) {
  const m = await mmdLoad();
  m.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, htmlLabels: false, theme: dark ? 'dark' : 'default',
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', flowchart: { htmlLabels: false, useMaxWidth: false } });
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;left:-9999px;top:0;width:1200px;visibility:hidden';
  document.body.append(box);
  try {
    const { svg } = await m.render('mmd' + ++mmdN, code, box);
    // back through the HTML parser, so the picture is well-formed XML
    const el = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg');
    const vb = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
    const w = Math.max(40, Math.ceil(vb[2] || parseFloat(el.getAttribute('width')) || 400)), h = Math.max(40, Math.ceil(vb[3] || parseFloat(el.getAttribute('height')) || 300));
    el.setAttribute('width', w); el.setAttribute('height', h); el.style.maxWidth = ''; el.style.backgroundColor = '';
    return { url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(el)), w, h };
  } finally { box.remove(); }
}
// One at a time: the library keeps its settings in one place.
function drawMermaid(code, dark = document.documentElement.dataset.theme === 'dark') {
  const key = (dark ? 'd' : 'l') + code;
  if (!mmdDone.has(key)) {
    const p = mmdQueue.then(() => mmdDraw(code, dark));
    mmdQueue = p.catch(() => {});
    p.catch(() => mmdDone.delete(key));
    mmdDone.set(key, p);
    if (mmdDone.size > 80) mmdDone.delete(mmdDone.keys().next().value);
  }
  return mmdDone.get(key);
}
