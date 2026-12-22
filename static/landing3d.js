// The landing's one 3D scene, drawn with three.js behind the first five
// screens. Everything that floats around the headline is a thing PurJam holds;
// scrolling lays it on one canvas, lets people talk over it, work on it
// together, and then turns the lights down until one task is left.
//
// Kept calm on purpose: the scroll position is the only thing that moves the
// story, one thing is in front at a time, what moves by itself is slow, and it
// can be stopped. It draws only while it is on screen, and nothing at all once
// it stands still.

import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, Vector3, Quaternion, Euler, Color,
  Shape, ExtrudeGeometry, ShapeGeometry, PlaneGeometry, TubeGeometry, Curve, CapsuleGeometry,
  MeshLambertMaterial, MeshBasicMaterial, CanvasTexture, SRGBColorSpace, NoToneMapping, VSMShadowMap,
  HemisphereLight, DirectionalLight, PointLight, AdditiveBlending, DoubleSide,
} from '/static/vendor/three.min.js';

const INK = '#111318', SUN = '#ffd43b', MINT = '#2bc48a', SKY = '#3aa0ff', BRAND = '#ff5a1f';
const PAPER = { y: '#ffe58f', p: '#ffd1dc', b: '#bfe2ff', g: '#b8ecc8', o: '#ffd2b3' };
const SKY_OF = ['#ffffff', '#f4f2ec', '#e9f3fd', '#fdf3d6', '#111318']; // the page behind each step

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * t * (t * (6 * t - 15) + 10);
const FONT = '"Geist", -apple-system, "Segoe UI", Roboto, sans-serif', MONO = '"Geist Mono", ui-monospace, Menlo, monospace', DISPLAY = '"Bricolage Grotesque", "Geist", sans-serif';

// ---- where everything is -----------------------------------------------------
// The canvas is 16 × 10. Poses on it are [x, y, height, tilt, turn, spin, size].
// `out` is the place around the headline, as a share of the view, with a depth:
// one for wide screens, one for tall ones.
const FLAT = (x, y, spin = 0, s = 1) => [x, y, .02, 0, 0, spin, s];
const rest = (x, y, spin) => [0, 1, 2, 3].map(() => FLAT(x, y, spin));
const ITEMS = {
  task:  { out: [[-.93, -.30, 2, .2, .5, .16], [-.80, -.80, -2, .1, .3, .14]], at: [...rest(-6.2, -2.4, .03).slice(1), [-.3, .3, 4.4, .5, 0, -.09, 1.34]], wait: .15 },
  pink:  { out: [[-.69, .04, 1, -.35, .4, -.22], [-.92, .52, -4, -.1, .3, -.2]], at: rest(-3.3, -1.6, -.05), wait: .55 },
  blue:  { out: [[-.60, .72, -7, .3, .5, .12], [-.36, .80, -8, .2, .3, .12]], at: rest(-3.1, -3.8, .04), wait: .75 },
  green: { out: [[.24, -.99, 1, -.4, -.2, .2], [.92, -.54, -3, -.1, -.3, .2]], at: rest(-.8, -3.7, -.03), wait: .9 },
  kan:   { out: [[-.90, .48, -4, .25, .6, -.1], [-.62, .97, -9, .1, .3, -.1]], at: rest(-5.2, 2.7, 0), wait: 0 },
  des:   { out: [[.90, .50, -4, .2, -.6, .1], [.74, .84, -6, .1, -.3, .1]], at: [FLAT(-.2, 2.6), [-.1, 2.1, 1.1, .3, 0, 0, 1.36], FLAT(-.2, 2.6), FLAT(-.2, 2.6)], wait: .1 },
  sli:   { out: [[.60, .80, -9, .2, -.5, -.08], [.30, .99, -10, .1, -.2, -.08]], at: [FLAT(5, 2.9), FLAT(5, 2.9), [4.1, 3.5, 2.1, 1.1, 0, .16, 1.4], FLAT(5, 2.9)], wait: .3 },
  cal:   { out: [[.93, -.26, 1, .2, -.5, -.14], [.52, -.80, -5, .1, -.3, -.14]], at: rest(5.9, -2.4, 0), wait: .4 },
  m1:    { out: [[-.60, -.68, 0, -.3, .4, .1], [-.42, -.98, -3, -.1, .2, .1]], at: [FLAT(.6, -.1), [4.9, 2.7, 2.5, .46, 0, -.12, 1.22], FLAT(.6, -.1), FLAT(.6, -.1)], wait: .5 },
  m2:    { out: [[.72, .10, 1, .2, -.45, -.1], [.95, .55, -4, .1, -.3, -.1]], at: [FLAT(1.2, -1.6), [5.5, .8, 2.3, .46, 0, -.12, 1.22], FLAT(1.2, -1.6), FLAT(1.2, -1.6)], wait: .7 },
  voice: { out: [[.62, -.68, -1, -.1, -.4, .06], [-.10, -.70, -6, 0, 0, .06]], at: [FLAT(1.9, -3.7), [2.9, -1.4, 1.9, .46, 0, -.12, 1.3], FLAT(1.9, -3.7), FLAT(1.9, -3.7)], wait: .95 },
};
// People come when there is something to say; the AI joins to help; one friend stays.
const GONE = (x, y) => [x, y, 5, .3, 0, 0, 0];
const PEOPLE = {
  emma:  { at: [GONE(1, 1), [1.5, 1.7, 2.5, .4, 0, 0, 1], [1.2, 1.1, 1.1, .45, 0, .16, 1], [5.4, -.9, 1.2, .5, 0, 0, 1]], wait: .5 },
  deniz: { at: [GONE(-2, 0), [-1.7, .1, 1.6, .4, 0, 0, 1], [-3.9, 2.7, 1.1, .45, 0, .16, 1], GONE(-3.9, 2.7)], wait: .3 },
  ai:    { at: [GONE(5, -5), GONE(5, -5), [4.6, -3.3, 1.2, .45, 0, .16, 1], GONE(4.6, -3.3)], wait: .6 },
};
const CHIPS = [[5.05, -1.98], [6.05, -2.62], [6.75, -3.26]];
// The canvas itself: where its focal point sits in the view, how it is turned, how big, and that point.
const BOARD = {
  wide: [[0, -2.1, -1.4, 0, .2, .9, 0, 0], [.45, -.03, -.78, 0, .36, .76, 0, 0], [.42, .02, -.50, 0, .12, 1.12, 2.0, .7], [.43, -.12, -.90, 0, -.30, .79, 0, 0], [.46, -.05, -.56, 0, .10, .94, 0, 0]],
  tall: [[0, -2.1, -1.4, 0, .2, 1, 0, 0], [0, .30, -.80, 0, .40, .98, 0, 0], [0, .34, -.50, 0, .12, 1.5, 2.2, .9], [0, .26, -.90, 0, -.30, 1.02, 0, 0], [0, .27, -.56, 0, .10, 1.42, 0, 0]],
};

// ---- pictures of the cards, drawn in 1/100 units ------------------------------
const rr = (c, x, y, w, h, r, fill) => { c.beginPath(); c.roundRect(x, y, w, h, r); if (fill) { c.fillStyle = fill; c.fill(); } };
function put(c, text, x, y, { size = 20, weight = 600, color = INK, font = FONT, width = 0, lines = 1, align = 'left', lead = 1.22 } = {}) {
  c.font = `${weight} ${size}px ${font}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic';
  if (!width) { c.fillText(text, x, y); return 1; }
  const cut = (s) => { if (c.measureText(s).width <= width) return s; const a = [...s]; while (a.length > 1 && c.measureText(a.join('') + '…').width > width) a.pop(); return a.join('') + '…'; };
  const words = text.split(/\s+/), rows = [];
  let row = '';
  for (const w of words) { const next = row ? row + ' ' + w : w; if (row && c.measureText(next).width > width) { rows.push(row); row = w; } else row = next; }
  rows.push(row);
  if (rows.length > lines) rows.splice(lines - 1, rows.length, rows.slice(lines - 1).join(' '));
  rows.forEach((r, i) => c.fillText(cut(r), x, y + i * size * lead));
  return rows.length;
}
function facePic(c, img, x, y, r, bg, ring) {
  c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = bg; c.fill();
  if (img) { c.clip(); c.drawImage(img, x - r, y - r, r * 2, r * 2); }
  c.restore();
  if (ring) { c.beginPath(); c.arc(x, y, r + 1.5, 0, 7); c.lineWidth = 3; c.strokeStyle = ring; c.stroke(); }
}
const bar = (c, x, y, w, h = 9, color = 'rgba(17,19,24,.14)') => rr(c, x, y, w, h, h / 2, color);

function pictures(S, faces) {
  const note = (bg, [title, sub], who) => (c, w, h) => {
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    const n = put(c, title, 19, 47, { size: 23.5, weight: 700, width: w - 34, lines: 2 });
    put(c, sub, 19, 47 + n * 29, { size: 17, weight: 500, color: 'rgba(17,19,24,.6)', width: w - 40, lines: 2 });
    facePic(c, faces[who], 32, h - 30, 13, '#ffffff'); put(c, who, 52, h - 24, { size: 16, weight: 600, color: 'rgba(17,19,24,.6)' });
  };
  return {
    task: (done) => (c, w, h) => {
      c.fillStyle = PAPER.y; c.fillRect(0, 0, w, h);
      put(c, S.task, 24, 54, { size: 28, weight: 750, width: w - 48, lines: 2, font: DISPLAY });
      S.steps.forEach((s, i) => {
        const y = 126 + i * 50, ok = i < done;
        rr(c, 24, y - 19, 25, 25, 7, ok ? INK : 'rgba(255,255,255,.75)');
        if (!ok) { c.lineWidth = 2; c.strokeStyle = 'rgba(17,19,24,.35)'; c.stroke(); } else { c.lineWidth = 3.4; c.strokeStyle = SUN; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.moveTo(30.5, y - 6.5); c.lineTo(35, y - 2); c.lineTo(43, y - 11.5); c.stroke(); }
        put(c, s, 60, y, { size: 19.5, weight: ok ? 500 : 600, color: ok ? 'rgba(17,19,24,.45)' : INK, width: w - 80 });
      });
      facePic(c, faces.Bora, 38, h - 34, 15, '#ffffff'); put(c, S.min, 62, h - 27, { size: 17, weight: 600, color: 'rgba(17,19,24,.6)' });
    },
    pink: note(PAPER.p, S.n1, 'Emma'), blue: note(PAPER.b, S.n2, 'Bora'), green: note(PAPER.g, S.n3, 'Deniz'),
    kan: (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      const col = (w - 60) / 3, fills = [['#f1f0ec', '#f1f0ec', '#f1f0ec'], [PAPER.y, PAPER.b], [PAPER.g, PAPER.g, PAPER.g]];
      S.kan.forEach((name, i) => {
        const x = 20 + i * (col + 10);
        put(c, name, x + 4, 44, { size: 20, weight: 700, width: col - 6 });
        fills[i].forEach((f, j) => { rr(c, x, 62 + j * 76, col, 66, 9, f); bar(c, x + 13, 80 + j * 76, col * (.72 - j * .14)); bar(c, x + 13, 98 + j * 76, col * .4); });
        if (i === 1) facePic(c, faces.Emma, x + col - 21, 107, 12, '#fff');
      });
    },
    des: (c, w, h) => { // a frame on a design page: someone is drawing a site
      c.fillStyle = '#f0f1f3'; c.fillRect(0, 0, w, h);
      put(c, '1440 × 900', 26, 32, { size: 16, weight: 600, color: '#0d79d0', width: w - 52 });
      c.fillStyle = '#fff'; c.fillRect(26, 44, w - 52, h - 70);
      rr(c, 44, 60, 22, 22, 6, BRAND); bar(c, w - 150, 68, 28); bar(c, w - 112, 68, 28); bar(c, w - 74, 68, 28);
      bar(c, 44, 106, 150, 19, INK); bar(c, 44, 133, 112, 19, INK); bar(c, 44, 168, 128); bar(c, 44, 184, 96);
      rr(c, 44, 210, 74, 27, 9, BRAND);
      rr(c, 224, 102, w - 268, 136, 12, PAPER.b); c.save(); rr(c, 224, 102, w - 268, 136, 12); c.clip();
      c.fillStyle = SUN; c.beginPath(); c.arc(w - 88, 142, 19, 0, 7); c.fill(); c.fillStyle = '#8ddcb1'; c.beginPath(); c.ellipse(262, 262, 96, 62, 0, 0, 7); c.fill(); c.fillStyle = '#6fcf9d'; c.beginPath(); c.ellipse(w - 70, 272, 92, 60, 0, 0, 7); c.fill(); c.restore();
      c.lineWidth = 2.6; c.strokeStyle = '#0d99ff'; c.strokeRect(219, 97, w - 258, 146);
      [[219, 97], [w - 39, 97], [219, 243], [w - 39, 243]].forEach(([x, y]) => { c.fillStyle = '#fff'; c.fillRect(x - 5, y - 5, 10, 10); c.strokeRect(x - 5, y - 5, 10, 10); });
    },
    sli: (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      put(c, S.slide, 34, 66, { size: 36, weight: 800, font: DISPLAY, width: w - 68 });
      [[.42, PAPER.b], [.60, PAPER.y], [.52, PAPER.p], [.9, MINT]].forEach(([k, f], i) => { const H = 142 * k; rr(c, 36 + i * 62, h - 36 - H, 48, H, [9, 9, 0, 0], f); });
      [.9, .66, .8, .5].forEach((k, i) => bar(c, 302, 112 + i * 30, 124 * k, 12));
      put(c, '2 / 5', w - 30, h - 26, { size: 16, weight: 600, align: 'right', color: 'rgba(17,19,24,.45)' });
    },
    cal: (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); rr(c, 0, 0, w, 58, 0, BRAND);
      put(c, S.month, 22, 38, { size: 23, weight: 750, color: '#fff', font: DISPLAY, width: w - 44 });
      for (let i = 0; i < 20; i++) rr(c, 20 + (i % 5) * 57, 74 + Math.floor(i / 5) * 51, 50, 44, 8, i % 5 > 3 ? '#f7f5f0' : '#efede7');
    },
    msg: (who, bg, text) => (c, w, h) => {
      c.fillStyle = '#fff'; c.fillRect(0, 0, w, h);
      facePic(c, faces[who], 46, h / 2, 28, bg);
      put(c, who, 90, 47, { size: 20, weight: 700, width: w - 108 }); put(c, text, 90, 75, { size: 18.5, weight: 500, color: '#454a55', width: w - 108, lines: 2 });
    },
    voice: (c, w, h) => {
      c.fillStyle = INK; c.fillRect(0, 0, w, h);
      [['Emma', '#ffd43b'], ['Deniz', '#8ce0b8'], ['Bora', '#ffb3c4']].forEach(([n, bg], i) => facePic(c, faces[n], 52 + i * 58, h / 2, 24, bg, i ? '' : MINT));
    },
    name: (who, color, bg, label) => (c, w, h) => {
      c.fillStyle = color; c.fillRect(0, 0, w, h);
      if (who) facePic(c, faces[who], 27, h / 2, 19, bg); else { c.fillStyle = SUN; c.beginPath(); const x = 29, y = h / 2, r = 15; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, k = i % 2 ? r * .36 : r; c[i ? 'lineTo' : 'moveTo'](x + Math.sin(a) * k, y - Math.cos(a) * k); } c.fill(); }
      put(c, label, 54, h / 2 + 8, { size: 22, weight: 650, color: '#fff', width: w - 70 });
    },
    chip: (bg, text) => (c, w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); put(c, text, w / 2, h / 2 + 5.5, { size: 16, weight: 700, align: 'center', width: w - 10 }); },
    time: (text) => (c, w, h) => { c.fillStyle = SUN; c.fillRect(0, 0, w, h); put(c, text, w / 2, h / 2 + 12, { size: 34, weight: 500, align: 'center', font: MONO }); },
  };
}

// ---- building blocks -----------------------------------------------------------
function roundShape(w, h, r) {
  const s = new Shape(), x = w / 2, y = h / 2; r = Math.min(r, x, y);
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2);
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

export function mountScene(host, { text: S, face, still = false }) {
  const gl = new WebGLRenderer({ antialias: true, powerPreference: 'low-power' });
  gl.toneMapping = NoToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = VSMShadowMap;
  const small = Math.min(innerWidth, innerHeight) < 600, aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
  gl.domElement.setAttribute('aria-hidden', 'true'); host.prepend(gl.domElement);

  const DAY = 2.72, SUNNY = .75;
  const scene = new Scene(), camera = new PerspectiveCamera(34, 1, 6, 110), CAM = 32.6;
  scene.background = new Color(SKY_OF[0]);
  const hemi = new HemisphereLight('#ffffff', '#f3f1ec', DAY), sun = new DirectionalLight('#ffffff', SUNNY), lamp = new PointLight('#ffe9bd', 0, 0, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(small ? 1024 : 2048); sun.shadow.radius = small ? 5 : 9; sun.shadow.blurSamples = 14; sun.shadow.bias = -.0004; sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 12, far: 62 });
  scene.add(hemi, sun, sun.target, lamp);

  // a picture that can be drawn again (faces arrive late, steps get ticked)
  const shots = [];
  function shot(w, h, draw, density = small ? 150 : 200) {
    const cv = document.createElement('canvas'); cv.width = Math.round(w * density); cv.height = Math.round(h * density);
    const map = new CanvasTexture(cv); map.colorSpace = SRGBColorSpace; map.anisotropy = aniso;
    const it = { map, draw, paint(d = it.draw) { it.draw = d; const c = cv.getContext('2d'); c.setTransform(density / 100, 0, 0, density / 100, 0, 0); c.clearRect(0, 0, w * 100, h * 100); d(c, w * 100, h * 100); map.needsUpdate = true; } };
    shots.push(it); return it;
  }
  // a thin slab with rounded corners and a picture on top
  function slab(w, h, draw, { r = .18, depth = .1, edge = '#ffffff', lit = true, density } = {}) {
    const g = new Group(), bevel = .025, pic = shot(w, h, draw, density), Mat = lit ? MeshLambertMaterial : MeshBasicMaterial;
    const body = new Mesh(new ExtrudeGeometry(roundShape(w - bevel * 2, h - bevel * 2, r), { depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 8 }), new Mat({ color: edge }));
    const geo = new ShapeGeometry(roundShape(w - bevel * 2, h - bevel * 2, r), 8), p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5);
    const top = new Mesh(geo, new Mat({ map: pic.map })); top.position.z = depth + bevel + .008;
    body.castShadow = body.receiveShadow = true; top.receiveShadow = lit;
    g.add(body, top); g.pic = pic; return g;
  }
  // a sticky note: one sheet whose lower edge lifts a little
  function sticky(w, h, draw) {
    const geo = new PlaneGeometry(w, h, 8, 12), p = geo.attributes.position, g = new Group(), pic = shot(w, h, draw);
    for (let i = 0; i < p.count; i++) { const k = .5 - p.getY(i) / h; p.setZ(i, .03 + .2 * k * k * k + .03 * k * k * (p.getX(i) / w)); }
    geo.computeVertexNormals();
    const m = new Mesh(geo, new MeshLambertMaterial({ map: pic.map, side: DoubleSide })); m.castShadow = m.receiveShadow = true;
    g.add(m); g.pic = pic; return g;
  }

  const faces = {}, P = pictures(S, faces);
  // the canvas: paper with a dot grid
  const board = new Group();
  const sheet = slab(16.6, 10.6, (c, w, h) => { c.fillStyle = '#f3f1eb'; c.fillRect(0, 0, w, h); c.fillStyle = '#d3cfc4'; for (let x = 40; x < w; x += 40) for (let y = 40; y < h; y += 40) { c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); } }, { r: .7, depth: .3, edge: '#e9e5da', density: small ? 60 : 110 });
  sheet.position.z = -.34; sheet.children[0].castShadow = false; board.add(sheet); scene.add(board);

  const meshes = {
    task: slab(2.9, 3.4, P.task(0), { edge: '#f5d66e', r: .14, density: small ? 220 : 300 }), pink: sticky(2.1, 2.1, P.pink), blue: sticky(2.1, 2.1, P.blue), green: sticky(2.1, 2.1, P.green),
    kan: slab(4.7, 3.2, P.kan), des: slab(4, 3.1, P.des), sli: slab(4.6, 2.8, P.sli, { density: small ? 150 : 240 }), cal: slab(3.2, 2.9, P.cal, { edge: '#fff' }),
    m1: slab(3.7, 1.25, P.msg('Deniz', '#8ce0b8', S.msg1), { r: .4, density: small ? 170 : 260 }), m2: slab(3.7, 1.25, P.msg('Emma', '#ffd43b', S.msg2), { r: .4, density: small ? 170 : 260 }), voice: slab(3.1, 1, P.voice, { r: .5, edge: '#1c1f27', density: small ? 170 : 240 }),
  };
  // the voices in the room, as five small bars
  const bars = [0, 1, 2, 3, 4].map((i) => { const m = new Mesh(new CapsuleGeometry(.045, .3, 4, 10), new MeshBasicMaterial({ color: MINT })); m.position.set(.56 + i * .17, 0, .19); meshes.voice.add(m); return m; });

  // in the air there is nothing for a shadow to fall on, so each thing brings a soft one
  const softPic = shot(1.28, 1.28, (c, w) => { c.shadowColor = '#000'; c.shadowBlur = 40; c.shadowOffsetX = 400; c.fillRect(45 - 400, 45, w - 90, w - 90); }, 100);
  const soft = (g, w, h) => { const m = new Mesh(new PlaneGeometry(w * 1.3 + 1.6, h * 1.3 + 1.8), new MeshBasicMaterial({ map: softPic.map, color: '#4a4334', transparent: true, depthWrite: false, opacity: 0 })); m.position.set(.1, -.42, -.9); g.add(m); return m; };
  const SIZE = { task: [2.9, 3.4], kan: [4.7, 3.2], des: [4, 3.1], sli: [4.6, 2.8], cal: [3.2, 2.9], m1: [3.7, 1.25], m2: [3.7, 1.25], voice: [3.1, 1] };
  const list = [];
  for (const [id, it] of Object.entries(ITEMS)) { scene.add(meshes[id]); list.push({ ...it, g: meshes[id], air: soft(meshes[id], ...(SIZE[id] || [2.1, 2.1])), phase: list.length * 1.7 }); }

  // cursors: a soft arrow with a name beside it
  const arrow = new Shape(); [[0, 0], [.375, -1], [.525, -.5875], [.9375, -.4375]].forEach(([x, y], i) => arrow[i ? 'lineTo' : 'moveTo'](x, y)); arrow.closePath();
  const arrowGeo = new ExtrudeGeometry(arrow, { depth: .12, bevelThickness: .06, bevelSize: .06, bevelSegments: 4 });
  const person = (who, color, bg, label) => {
    const g = new Group(), a = new Mesh(arrowGeo, new MeshLambertMaterial({ color })); a.castShadow = true;
    const w = clamp(.86 + [...label].length * .155, 1.4, 3.2), tag = slab(w, .56, P.name(who, color, bg, label), { r: .28, depth: .05, edge: color, density: small ? 170 : 240 }); tag.position.set(.55 + w / 2, -1.12, 0);
    g.add(a, tag); return g;
  };
  const crowd = { emma: person('Emma', '#2fa866', '#ffffff', 'Emma'), deniz: person('Deniz', '#2b7fe0', '#ffffff', 'Deniz'), ai: person('', INK, '', S.ai) };
  for (const [id, it] of Object.entries(PEOPLE)) { scene.add(crowd[id]); list.push({ ...it, g: crowd[id], who: id, phase: list.length * 1.3 }); }
  // what the AI plans lands on the calendar, one after another
  CHIPS.forEach(([x, y], i) => { const g = slab(1.02, .4, P.chip([PAPER.b, PAPER.y, PAPER.g][i], S.chips[i]), { r: .1, depth: .06, edge: [PAPER.b, PAPER.y, PAPER.g][i], density: small ? 170 : 260 }); scene.add(g); list.push({ g, at: [[x, y, 4, 0, 0, 0, 0], [x, y, 4, 0, 0, 0, 0], [x, y, .16, 0, 0, 0, 1], [x, y, .16, 0, 0, 0, 1]], wait: .55 + i * .22, phase: 0 }); });

  // the time left, as a ring of light behind the one task
  class Circle extends Curve { getPoint(t, o = new Vector3()) { const a = Math.PI / 2 - t * Math.PI * 2; return o.set(Math.cos(a), Math.sin(a), 0); } }
  const SEG = 160, ring = new Group(), tube = new TubeGeometry(new Circle(), SEG, .022, 10), arcGeo = new TubeGeometry(new Circle(), SEG, .03, 10);
  const track = new Mesh(tube, new MeshBasicMaterial({ color: '#2b2e37' })), arc = new Mesh(arcGeo, new MeshBasicMaterial({ color: SUN }));
  const glowPic = shot(2, 2, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,212,90,.5)'); g.addColorStop(.45, 'rgba(255,190,70,.16)'); g.addColorStop(1, 'rgba(255,180,60,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, 128);
  const glow = new Mesh(new PlaneGeometry(4.4, 4.4), new MeshBasicMaterial({ map: glowPic.map, transparent: true, blending: AdditiveBlending, depthWrite: false })); glow.position.z = -.15;
  const clock = slab(1.7, .66, P.time('25:00'), { r: .33, depth: .06, edge: '#e8bd23', lit: false, density: small ? 170 : 240 });
  ring.add(glow, track, arc); scene.add(ring, clock);

  // ---- the view ----------------------------------------------------------------
  let W = 1, H = 1, halfW = 1, halfH = 1, tall = false, base = 1, ratio = 1;
  const cap = small ? 1.6 : 2;
  let quality = Math.min(devicePixelRatio || 1, cap);
  function size() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    W = w; H = h; ratio = W / H; tall = ratio < 1;
    camera.aspect = ratio; camera.updateProjectionMatrix();
    halfH = Math.tan(camera.fov * Math.PI / 360) * CAM; halfW = halfH * ratio;
    base = tall ? Math.min(halfW * 2.1, halfH * 0.98) / 16 : Math.min(halfW * 1.2, halfH * 1.95) / 16;
    gl.setPixelRatio(quality); gl.setSize(W, H, false); wake();
  }

  // ---- one frame -----------------------------------------------------------------
  let target = 0, p = 0, time = 0, last = 0, raf = 0, seen = true, moving = !still, ticks = 0, inFocus = 0, shown = '';
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 }, bq = new Quaternion(), bp = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion(), e = new Euler(), v = new Vector3(), v2 = new Vector3(), cA = new Color(), cB = new Color();
  const skies = SKY_OF.map((c) => new Color(c));

  // each step rests while its words are in the middle, and changes in between
  function part() { const i = clamp(Math.floor(p), 0, 3), f = clamp((p - i - .2) / .62); return [i, f]; }

  function place(it, i, f) {
    const t = ease(clamp((f - it.wait * .34) / .66)), g = it.g, idle = moving ? 1 : 0;
    if (i === 0 && it.out) { // from the air around the headline onto the canvas
      const o = it.out[tall ? 1 : 0], a = it.at[0], k = (CAM - o[2]) / CAM, wob = (1 - t) * idle;
      v2.set(o[0] * halfW * k, o[1] * halfH * k, o[2]); v2.x += Math.sin(time * .32 + it.phase) * .2 * wob; v2.y += Math.sin(time * .41 + it.phase * 2) * .26 * wob;
      v.set(a[0], a[1], a[2]).multiplyScalar(board.scale.x).applyQuaternion(bq).add(bp);
      g.position.lerpVectors(v2, v, t); g.position.z += Math.sin(t * Math.PI) * 3.4;
      q1.setFromEuler(e.set(o[3] + Math.sin(time * .3 + it.phase) * .05 * wob, o[4] + Math.sin(time * .23 + it.phase) * .07 * wob, o[5])); q2.setFromEuler(e.set(a[3], a[4], a[5])).premultiply(bq);
      g.quaternion.slerpQuaternions(q1, q2, t); g.scale.setScalar(mix(tall ? .56 : 1, a[6] * board.scale.x, t)); g.visible = true; it.air.material.opacity = .2 * (1 - t); it.air.visible = t < .98; return;
    }
    if (it.air) it.air.visible = false;
    const a = it.at[Math.max(0, i - 1)], b = i === 0 ? a : it.at[i], n = [0, 1, 2, 3, 4, 5, 6].map((k) => mix(a[k], b[k], t));
    if (it.out) n[2] += Math.sin(t * Math.PI) * (Math.abs(a[2] - b[2]) > .1 ? .5 : 0); // things in motion lift a little
    if (it.who) { const slow = it.who === 'emma' && i === 3 ? 1 - t * .7 : 1; n[0] += Math.sin(time * .5 + it.phase) * .22 * idle * slow; n[1] += Math.sin(time * .37 + it.phase) * .18 * idle * slow; }
    else if (n[2] > 1) n[2] += Math.sin(time * .6 + it.phase) * .06 * idle;
    g.visible = n[6] > .01; if (!g.visible) return;
    g.position.set(n[0], n[1], n[2]).multiplyScalar(board.scale.x).applyQuaternion(bq).add(bp);
    g.quaternion.setFromEuler(e.set(n[3], n[4], n[5])).premultiply(bq); g.scale.setScalar(n[6] * board.scale.x);
  }

  function draw() {
    const [i, f] = part(), t = ease(f), B = BOARD[tall ? 'tall' : 'wide'], n = B[i].map((a, k) => mix(a, B[i + 1][k], t));
    bq.setFromEuler(e.set(n[2], n[3], n[4])); const s = n[5] * base;
    bp.set(n[0] * halfW, n[1] * halfH, 0).sub(v.set(n[6], n[7], 0).multiplyScalar(s).applyQuaternion(bq));
    board.position.copy(bp); board.quaternion.copy(bq); board.scale.setScalar(s); board.visible = p > .1;
    list.forEach((it) => place(it, i, f));

    const night = i === 3 ? ease(clamp((f - .1) / .8)) : 0;
    scene.background.copy(cA.copy(skies[i]).lerp(cB.copy(skies[i + 1]), i === 3 ? night : t));
    host.style.setProperty('--sky', '#' + scene.background.getHexString());
    hemi.intensity = mix(DAY, .26, night); sun.intensity = mix(SUNNY, .08, night);
    sun.position.set(bp.x - 9, bp.y + 16, 34); sun.target.position.copy(bp);

    const task = meshes.task, on = ease(clamp((night - .35) / .65));
    ring.visible = clock.visible = on > .01;
    if (ring.visible) {
      const k = task.scale.x;
      ring.quaternion.copy(task.quaternion); ring.position.set(0, 0, -.5 * k).applyQuaternion(task.quaternion).add(task.position); ring.scale.setScalar(k * 2.75 * mix(.8, 1, on));
      glow.material.opacity = on * (.8 + Math.sin(time * .5) * .08 * (moving ? 1 : 0)); track.visible = on > .2;
      arcGeo.setDrawRange(0, Math.round(SEG * .74 * on) * 60);
      clock.quaternion.copy(task.quaternion); clock.position.set(0, -2.75 * k, .2 * k).applyQuaternion(task.quaternion).add(task.position); clock.scale.setScalar(k * on);
      lamp.position.set(-.5 * k, .7 * k, 2.7 * k).applyQuaternion(task.quaternion).add(task.position); lamp.intensity = 2.7 * Math.pow(2.7 * k, 2.4) * on;
    } else lamp.intensity = 0;

    bars.forEach((m, j) => { m.scale.y = moving ? .45 + .55 * Math.abs(Math.sin(time * 2.1 + j * 1.1) * Math.sin(time * .9 + j)) : [.5, 1, .7, .9, .5][j]; });
    camera.position.set(mouse.x * 1.1, mouse.y * .6, CAM); camera.lookAt(0, 0, 0);
    gl.render(scene, camera);
  }

  // once the lights are down: a step gets ticked now and then, and the time runs
  function live(dt) {
    inFocus = p > 3.75 ? inFocus + dt : 0;
    const n = p < 3.6 ? 0 : moving ? clamp(Math.floor((inFocus - .8) / 2.6) + 1, 0, 2) : 1;
    if (n !== ticks) { ticks = n; meshes.task.pic.paint(P.task(n)); }
    const left = 25 * 60 - Math.floor(moving ? inFocus : 0) - 402, label = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    if (p > 3.3 && label !== shown) { shown = label; clock.pic.paint(P.time(label)); }
  }

  let slow = 0, frames = 0;
  const watchers = new Set();
  function frame(now) {
    raf = 0; if (!seen || document.hidden) { last = 0; return; }
    const dt = last ? Math.min((now - last) / 1000, .1) : .016; last = now;
    if (moving) time += dt;
    const gap = target - p;
    if (still) p = Math.round(target); else { if (Math.abs(gap) > 1.15) p = target - Math.sign(gap) * 1.15; p += (target - p) * (1 - Math.exp(-dt * 5.5)); if (Math.abs(target - p) < .0006) p = target; }
    mouse.x += (mouse.tx - mouse.x) * (1 - Math.exp(-dt * 2.5)); mouse.y += (mouse.ty - mouse.y) * (1 - Math.exp(-dt * 2.5));
    live(dt); draw(); watchers.forEach((w) => w(p));
    // a slow machine gets fewer pixels rather than fewer frames
    if (dt > .026) slow++; if (++frames === 50) { if (slow > 25) { if (quality > 1) { quality = Math.max(1, quality - .5); gl.setPixelRatio(quality); gl.setSize(W, H, false); } else sun.castShadow = false; } frames = slow = 0; }
    const settled = (still || p === target) && Math.abs(mouse.tx - mouse.x) + Math.abs(mouse.ty - mouse.y) < .002;
    if (moving || !settled) raf = requestAnimationFrame(frame); else last = 0;
  }
  function wake() { if (!raf) raf = requestAnimationFrame(frame); }

  // ---- start ------------------------------------------------------------------------
  const point = (ev) => { if (!moving || ev.pointerType !== 'mouse') return; mouse.tx = ev.clientX / innerWidth * 2 - 1; mouse.ty = 1 - ev.clientY / innerHeight * 2; wake(); };
  addEventListener('pointermove', point, { passive: true });
  new ResizeObserver(size).observe(host);
  new IntersectionObserver(([x]) => { seen = x.isIntersecting; if (seen) wake(); }).observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  gl.domElement.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); host.classList.remove('on'); });
  gl.domElement.addEventListener('webglcontextrestored', () => { host.classList.add('on'); wake(); });

  const paintAll = () => { shots.forEach((s) => s.paint()); wake(); };
  const portraits = ['Emma', 'Deniz', 'Bora'].map((n) => new Promise((done) => { const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { faces[n] = img; done(); }; img.onerror = done; img.src = face(n) + '&size=160'; }));
  const words = Object.values(S).flat(2).join(' ');
  const fonts = ['600 20px "Geist"', '700 20px "Geist"', '800 20px "Bricolage Grotesque"', '500 20px "Geist Mono"'].map((f) => document.fonts.load(f, words).catch(() => {}));
  const soon = (list, ms) => Promise.race([Promise.allSettled(list), new Promise((r) => setTimeout(r, ms))]);
  const ready = soon([...portraits, ...fonts], 1600).then(() => { paintAll(); size(); host.classList.add('on'); });
  Promise.allSettled([...portraits, ...fonts]).then(paintAll);

  return {
    ready,
    go(to) { target = clamp(to, 0, 4); wake(); },
    jump(to) { target = p = clamp(to, 0, 4); wake(); },
    onStep(fn) { watchers.add(fn); wake(); },
    setMoving(on) { moving = on && !still; if (!moving) mouse.tx = mouse.ty = 0; wake(); },
  };
}
