// The launch film engine. All copy, prices, pictures and colours come from content.mjs.
// Everything is a pure function of time and is drawn on one canvas: 2D for type, cards and the
// receipt, Three.js for the phone. Fast moves are drawn several times per frame and averaged,
// which is what gives them motion blur.
import * as THREE from './assets/vendor/three.module.min.js';
import { RoomEnvironment } from './assets/vendor/RoomEnvironment.js';
import content from './content.mjs';
import { schedule, LETTER_STEP, WORD_STEP, CARD_LIFE } from './schedule.mjs';

const root = document.getElementById('root');
const W = Number(root.dataset.width), H = Number(root.dataset.height);
const wide = W > H;
const S = schedule(content);
const C = content.colors;

// ---------- easing ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const seg = (t, from, dur) => clamp((t - from) / dur);
const outExpo = (k) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
const outCubic = (k) => 1 - (1 - k) ** 3;
const inCubic = (k) => k ** 3;
const inOut = (k) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2);
const inExpo = (k) => (k <= 0 ? 0 : 2 ** (10 * k - 10));

// ---------- layout: the same shots framed for a tall or a wide picture ----------
const F = wide
  ? { type: 0.088 * H, wrap: 0.8 * W, hero: 0.8 * H, heroTop: 0.13 * H, list: 0.86 * H, small: 0.37 * H, zoom: 0.72 * H, zoomTop: 0.36 * H,
      rec: 0.44 * H, recZoom: 0.92 * H, mark: 0.2 * H, name: 0.42 * W, card: 0.285 * W, cardUnit: H / 1080,
      slots: [[0.025, 0.15], [0.68, 0.09], [0.008, 0.53], [0.707, 0.48]] }
  : { type: 0.104 * W, wrap: 0.86 * W, hero: 0.86 * W, heroTop: 0.17 * H, list: 0.92 * W, small: 0.6 * W, zoom: 0.8 * W, zoomTop: 0.47 * H,
      rec: 0.66 * W, recZoom: 0.92 * W, mark: 0.24 * W, name: 0.78 * W, card: 0.48 * W, cardUnit: W / 1080,
      slots: [[0.03, 0.075], [0.49, 0.125], [0.015, 0.285], [0.505, 0.31]] };
const ASPECT = 2.05; // phone height over width

const make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return c; };
// 2D drawing stays on the CPU: rendering machines rarely have a GPU and emulating one is far slower
const ctx = (c) => c.getContext('2d', { willReadFrequently: true });
const out = ctx(document.getElementById('film'));
const frame = make(W, H);
let g = ctx(frame);

// ---------- pictures ----------
const pictures = {};
async function load(src) {
  if (!src || pictures[src]) return;
  const img = new Image();
  img.src = src;
  try { await img.decode(); } catch { throw new Error(`launch film: could not load the picture ${src}`); }
  // draw it once at a sensible size: rasterising an SVG or a large PNG on every frame is slow
  const k = Math.min(1, 1100 / Math.max(img.width, img.height)) * (src.endsWith('.svg') && img.width < 1100 ? 1100 / img.width : 1);
  const c = make(img.width * k, img.height * k);
  ctx(c).drawImage(img, 0, 0, c.width, c.height);
  pictures[src] = c;
}
function contain(x, src, cx, cy, w, h) {
  const im = pictures[src];
  if (!im) return;
  const k = Math.min(w / im.width, h / im.height);
  x.imageSmoothingQuality = 'high'; // small thumbnails turn jagged without it
  x.drawImage(im, cx - (im.width * k) / 2, cy - (im.height * k) / 2, im.width * k, im.height * k);
}

// ---------- type ----------
const font = (px, weight = 600) => `${weight} ${px}px Inter, sans-serif`;
function text(x, str, px, py, size, { color = '#fff', weight = 600, align = 'left', track = -0.03, max } = {}) {
  x.font = font(size, weight);
  x.letterSpacing = `${size * track}px`;
  if (max) { const w = x.measureText(str).width; if (w > max) { size *= max / w; x.font = font(size, weight); x.letterSpacing = `${size * track}px`; } }
  x.textAlign = align; x.textBaseline = 'alphabetic'; x.fillStyle = color;
  x.fillText(str, px, py);
  return x.measureText(str).width;
}
const mix = (a, b, k) => { const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); const A = p(a), B = p(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], k))).join(',')})`; };
const fade = (hex, a) => { const p = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return `rgba(${p.join(',')},${a})`; };

// lays a line out once: wrapped rows, then the place of every word and letter
const laid = new Map();
function layout(str) {
  if (laid.has(str)) return laid.get(str);
  g.font = font(F.type); g.letterSpacing = `${F.type * -0.035}px`;
  const width = (s) => g.measureText(s).width;
  const rows = [];
  for (const part of str.split('\n')) {
    let row = '';
    for (const w of part.split(' ')) { const next = row ? `${row} ${w}` : w; if (row && width(next) > F.wrap) { rows.push(row); row = w; } else row = next; }
    rows.push(row);
  }
  const letters = [], wordsOut = [], lead = F.type * 1.16;
  rows.forEach((row, r) => {
    const x0 = -width(row) / 2, y = (r - (rows.length - 1) / 2) * lead + F.type * 0.35;
    let at = 0;
    for (const w of row.split(' ')) {
      wordsOut.push({ s: w, x: x0 + width(row.slice(0, at)), y, w: width(w) });
      for (let i = 0; i < w.length; i++) letters.push({ s: w[i], x: x0 + width(row.slice(0, at + i)), y });
      at += w.length + 1;
    }
  });
  const res = { letters, words: wordsOut };
  laid.set(str, res);
  return res;
}
function glyphs(x, s, px, py, color, alpha, blur = 0) {
  if (alpha <= 0.003) return;
  x.save();
  x.globalAlpha *= alpha;
  if (blur > 0.4) x.filter = `blur(${blur}px)`;
  x.font = font(F.type); x.letterSpacing = `${F.type * -0.035}px`; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; x.fillStyle = color;
  x.fillText(s, px, py);
  x.restore();
}

// ---------- phone screens ----------
const SW = 1080, SH = Math.round(SW * 2.105);
const screen = make(SW, SH), sx = ctx(screen);
function screenBase(x, glow = 1) {
  x.fillStyle = C.screen; x.fillRect(0, 0, SW, SH);
  const a = x.createLinearGradient(0, 0, 0, SH * 0.62);
  a.addColorStop(0, fade(C.brand, 0.95 * glow)); a.addColorStop(0.45, fade(C.brandDeep, 0.75 * glow)); a.addColorStop(1, fade(C.brandDeep, 0));
  x.fillStyle = a; x.fillRect(0, 0, SW, SH);
  const b = x.createRadialGradient(SW * 0.88, SH * 0.06, 0, SW * 0.88, SH * 0.06, SW * 0.85);
  b.addColorStop(0, fade(C.glow, 0.9 * glow)); b.addColorStop(0.4, fade(C.glow, 0.32 * glow)); b.addColorStop(1, fade(C.glow, 0));
  x.fillStyle = b; x.fillRect(0, 0, SW, SH);
}
function chrome(x, title) {
  text(x, '9:41', 118, 118, 50, { weight: 600 });
  x.fillStyle = '#fff';
  for (let i = 0; i < 4; i++) { x.beginPath(); x.roundRect(806 + i * 15, 114 - 11 - i * 8, 10, 12 + i * 8, 3); x.fill(); }
  x.lineWidth = 4; x.strokeStyle = 'rgba(255,255,255,.55)'; x.beginPath(); x.roundRect(892, 82, 66, 34, 11); x.stroke();
  x.beginPath(); x.roundRect(898, 88, 48, 22, 6); x.fill();
  x.fillStyle = '#000'; x.beginPath(); x.roundRect(SW / 2 - 165, 48, 330, 96, 48); x.fill();
  x.fillStyle = '#fff'; x.beginPath(); x.arc(112, 236, 46, 0, 7); x.fill();
  contain(x, content.logo.mark, 112, 236, 54, 54);
  text(x, title, 180, 254, 50, { weight: 600, max: 560 });
  for (const cx of [856, 968]) { x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.arc(cx, 236, 46, 0, 7); x.fill(); }
  x.strokeStyle = '#fff'; x.lineWidth = 5; x.lineCap = 'round';
  x.beginPath(); x.arc(852, 232, 14, 0, 7); x.moveTo(863, 243); x.lineTo(874, 254); x.stroke();
  x.beginPath(); for (const [i, w] of [[-14, 20], [0, 14], [14, 8]]) { x.moveTo(968 - w, 236 + i); x.lineTo(968 + w, 236 + i); } x.stroke();
}
function row(x, r, y, alpha) {
  if (alpha <= 0) return;
  x.save(); x.globalAlpha = alpha;
  x.fillStyle = r.tint ?? '#f3efe9'; x.beginPath(); x.arc(136, y, 66, 0, 7); x.fill();
  if (r.image) contain(x, r.image, 136, y, 96, 96); else text(x, r.icon ?? '', 136, y + 20, 56, { align: 'center', color: '#1a1a1a' });
  const pw = text(x, r.price, SW - 72, y + 15, 46, { align: 'right', weight: 500 });
  text(x, r.name, 236, y - 4, 46, { weight: 600, max: SW - 72 - pw - 270 });
  text(x, r.note, 236, y + 48, 34, { weight: 400, color: 'rgba(255,255,255,.6)', track: -0.01 });
  x.restore();
}
const LIST_TOP = 930, ROW = 196;
function drawHome(t) {
  const x = sx, h = content.home;
  screenBase(x); chrome(x, h.title);
  text(x, h.label, SW / 2, 470, 46, { align: 'center', weight: 500, color: 'rgba(255,255,255,.86)' });
  text(x, h.amount, SW / 2, 655, 196, { align: 'center', weight: 600, track: -0.05, max: SW - 140 });
  text(x, h.note, SW / 2, 738, 42, { align: 'center', weight: 500 });
  text(x, h.section, 72, LIST_TOP - 60, 44, { weight: 600 });
  h.rows.forEach((r, i) => row(x, r, LIST_TOP + 60 + i * ROW, outCubic(seg(t, S.scroll + 0.12 + i * 0.13, 0.4))));
  text(x, h.more, SW / 2, SH - 96, 42, { align: 'center', weight: 500, color: 'rgba(255,255,255,.8)' });
}
function drawPick(t) {
  const x = sx, p = content.pick;
  screenBase(x, 0.72); chrome(x, p.title);
  let n = -1; S.taps.forEach((at, i) => { if (t >= at) n = i; });
  const now = p.choices[n < 0 ? p.start : p.taps[n]], before = p.choices[n < 1 ? p.start : p.taps[n - 1]];
  const k = n < 0 ? 1 : outCubic(seg(t, S.taps[n], 0.3));
  const light = x.createRadialGradient(SW / 2, 690, 0, SW / 2, 690, 470);
  light.addColorStop(0, 'rgba(255,244,232,.34)'); light.addColorStop(1, 'rgba(255,244,232,0)');
  x.fillStyle = light; x.fillRect(0, 220, SW, 940);
  x.save(); x.globalAlpha = 1 - k; if (k < 1) contain(x, before.image, SW / 2, 680, 880, 520);
  x.globalAlpha = k; const pop = 0.94 + 0.06 * k; contain(x, now.image, SW / 2, 680, 880 * pop, 520 * pop); x.restore();
  text(x, p.name, SW / 2, 400, 54, { align: 'center', max: SW - 140 });
  text(x, p.price, SW / 2, 1130, 170, { align: 'center', track: -0.05 });
  text(x, now.name, SW / 2, 1210, 46, { align: 'center', weight: 500, color: 'rgba(255,255,255,.8)' });
  x.fillStyle = C.brand; x.beginPath(); x.roundRect(SW - 72 - 210, 1270, 210, 112, 34); x.fill();
  x.strokeStyle = '#fff'; x.lineWidth = 9; x.lineCap = x.lineJoin = 'round';
  x.beginPath(); x.moveTo(850, 1326); x.lineTo(940, 1326); x.moveTo(908, 1296); x.lineTo(940, 1326); x.lineTo(908, 1356); x.stroke();
  text(x, p.hint, 72, 1342, 46, { weight: 600 });
  const kw = 298, kh = 236;
  p.choices.forEach((c, i) => {
    const cx = 72 + (i % 3) * (kw + 21) + kw / 2, cy = 1430 + Math.floor(i / 3) * (kh + 21) + kh / 2;
    const tapAt = S.taps.filter((_, j) => p.taps[j] === i).findLast((at) => t >= at - 0.12);
    const press = tapAt === undefined ? 0 : Math.sin(Math.PI * seg(t, tapAt - 0.12, 0.36));
    x.save(); x.translate(cx, cy); x.scale(1 - 0.07 * press, 1 - 0.07 * press);
    x.fillStyle = now === c ? 'rgba(255,255,255,.26)' : 'rgba(255,255,255,.11)'; x.beginPath(); x.roundRect(-kw / 2, -kh / 2, kw, kh, 34); x.fill();
    if (press > 0) { x.fillStyle = `rgba(255,255,255,${0.4 * press})`; x.fill(); }
    x.fillStyle = c.color; x.beginPath(); x.arc(0, -26, 54, 0, 7); x.fill(); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 3; x.stroke();
    if (now === c) { x.strokeStyle = '#fff'; x.lineWidth = 6; x.beginPath(); x.arc(0, -26, 68, 0, 7); x.stroke(); }
    text(x, c.name, 0, 88, 34, { align: 'center', weight: 500 });
    x.restore();
  });
}
function totalAt(t) {
  const v = content.total;
  return v.start + v.cards.reduce((sum, c, i) => sum + (c.add ?? 0) * outCubic(seg(t, S.cards[i] + 0.15, 0.8)), 0);
}
function drawTotal(t) {
  const x = sx, v = content.total;
  screenBase(x); chrome(x, v.title);
  text(x, v.label, SW / 2, 470, 50, { align: 'center', weight: 500, color: 'rgba(255,255,255,.88)' });
  text(x, `${v.prefix}${Math.round(totalAt(t))}`, SW / 2, 665, 210, { align: 'center', track: -0.05 });
  text(x, v.section, 72, LIST_TOP - 60, 44, { weight: 600 });
  v.rows.forEach((r, i) => row(x, r, LIST_TOP + 60 + i * ROW, 1));
  text(x, content.home.more, SW / 2, SH - 96, 42, { align: 'center', weight: 500, color: 'rgba(255,255,255,.8)' });
}

// ---------- the phone ----------
const gl = make(W, H);
const renderer = new THREE.WebGLRenderer({ canvas: gl, antialias: false, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.7;
const DIST = 1.35 * Math.max(W, H);
const camera = new THREE.PerspectiveCamera((2 * Math.atan(H / 2 / DIST) * 180) / Math.PI, W / H, 20, DIST * 6);
camera.position.z = DIST;
const lamp = new THREE.DirectionalLight('#ffffff', 1.6); lamp.position.set(-0.6, 1, 1.4); scene.add(lamp);

function slab(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
function flat(w, h, r) {
  const geo = new THREE.ShapeGeometry(slab(w, h, r), 24), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return geo;
}
const solid = (w, h, r, d, b) => { const e = new THREE.ExtrudeGeometry(slab(w - 2 * b, h - 2 * b, r - b), { depth: d - 2 * b, bevelSize: b, bevelThickness: b, bevelSegments: 5, curveSegments: 24 }); e.translate(0, 0, -(d - 2 * b) / 2); return e; };
const metal = new THREE.MeshStandardMaterial({ color: '#77736f', metalness: 1, roughness: 0.32 });
const glass = new THREE.MeshStandardMaterial({ color: '#29272a', metalness: 0.35, roughness: 0.42 });
const ink = new THREE.MeshBasicMaterial({ color: '#050506' });
const lensMat = new THREE.MeshPhysicalMaterial({ color: '#07080c', roughness: 0.08, metalness: 0.4, clearcoat: 1 });
const phone = new THREE.Group(), pivot = new THREE.Group();
pivot.add(phone); scene.add(pivot);
const D = 0.108, add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); phone.add(m); return m; };
// only the edge of the body is drawn: its flat faces are always behind the screen or the back plate
add(solid(1, ASPECT, 0.168, D, 0.016), [new THREE.MeshBasicMaterial({ visible: false }), metal]);
// drawn front to back, so the parts hidden behind the screen cost nothing
add(flat(0.975, ASPECT - 0.025, 0.156), ink, 0, 0, D / 2 + 0.0008).renderOrder = -1;
const tex = new THREE.CanvasTexture(screen); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 1;
add(flat(0.932, 0.932 * (SH / SW), 0.136), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 0, D / 2 + 0.0018).renderOrder = -2;
const frontParts = phone.children.length;
const backPlate = add(flat(0.972, ASPECT - 0.028, 0.154), glass, 0, 0, -D / 2 - 0.001); backPlate.rotation.y = Math.PI;
add(solid(0.3, 0.56, 0.15, 0.05, 0.014), glass, 0.3, 0.68, -D / 2 - 0.018);
for (const y of [0.81, 0.55]) {
  const ring = add(new THREE.CylinderGeometry(0.112, 0.112, 0.04, 40), metal, 0.3, y, -D / 2 - 0.05); ring.rotation.x = Math.PI / 2;
  const lens = add(new THREE.CylinderGeometry(0.094, 0.094, 0.045, 40), lensMat, 0.3, y, -D / 2 - 0.052); lens.rotation.x = Math.PI / 2;
}
add(new THREE.SphereGeometry(0.036, 20, 12), new THREE.MeshStandardMaterial({ color: '#fff3dc', roughness: 0.3 }), 0.06, 0.8, -D / 2).scale.z = 0.2;
const backParts = phone.children.slice(frontParts);
for (const [x, y, h] of [[-0.503, 0.42, 0.17], [-0.503, 0.2, 0.17], [-0.503, 0.62, 0.08], [0.503, 0.34, 0.28]]) add(solid(0.018, h, 0.009, 0.05, 0.004), metal, x, y, 0);

const corner = new THREE.Vector3();
const shade = ctx(make(W / 8, H / 8)), still = ctx(make(W, H));
const JITTER = [[-0.33, 0.1], [0.05, -0.36], [0.31, 0.27]];
const raw = ctx(make(W, H)), pixels = raw.createImageData(W, H), bytes = new Uint8Array(pixels.data.buffer);
/** Renders the phone and draws it on a 2D canvas. Reading the pixels is much faster than drawImage(gl) here. */
function shoot(target) {
  renderer.render(scene, camera);
  const c = renderer.getContext();
  c.readPixels(0, 0, W, H, c.RGBA, c.UNSIGNED_BYTE, bytes);
  raw.putImageData(pixels, 0, 0);
  target.save(); target.translate(0, H); target.scale(1, -1); target.drawImage(raw.canvas, 0, 0); target.restore();
}
let moving = false; // true while a frame is being averaged for motion blur
/** x, y are screen pixels of the pivot point; `top` puts the pivot on the phone's top edge. */
function drawPhone(p, shadow) {
  pivot.position.set(p.x - W / 2, H / 2 - p.y, p.z ?? 0);
  pivot.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
  pivot.scale.setScalar(p.w);
  phone.position.y = p.top ? -ASPECT / 2 : 0;
  const away = Math.cos(p.ry ?? 0) < 0.35;
  for (const m of backParts) m.visible = away;
  if (shadow) {
    pivot.updateMatrixWorld(true);
    const pts = [[-0.47, 1], [0.47, 1], [0.47, -1], [-0.47, -1]].map(([x, y]) => { corner.set(x, y, -D / 2).applyMatrix4(phone.matrixWorld); if (corner.z > DIST * 0.8) return null; corner.project(camera); return [(corner.x * 0.5 + 0.5) * W, (0.5 - corner.y * 0.5) * H]; });
    if (!pts.includes(null)) {
      // blurred at an eighth of the size, where it costs almost nothing and looks the same
      shade.clearRect(0, 0, W / 8, H / 8); shade.filter = `blur(${(0.05 * p.w) / 8}px)`; shade.fillStyle = '#3c2c22'; shade.beginPath();
      pts.forEach(([x, y], i) => shade[i ? 'lineTo' : 'moveTo']((x + 0.02 * p.w) / 8, (y + 0.07 * p.w) / 8)); shade.fill();
      g.save(); g.globalAlpha = 0.34 * shadow; g.imageSmoothingQuality = 'high'; g.drawImage(shade.canvas, 0, 0, W, H); g.restore();
    }
  }
  if (moving) { shoot(g); return; }
  // a still phone gets smooth edges from passes shifted by part of a pixel
  still.clearRect(0, 0, W, H); still.globalCompositeOperation = 'lighter'; still.globalAlpha = 1 / JITTER.length;
  for (const [x, y] of JITTER) { camera.setViewOffset(W, H, x, y, W, H); shoot(still); }
  camera.clearViewOffset();
  g.drawImage(still.canvas, 0, 0);
}

// ---------- backgrounds ----------
function glowSpot(x, y, r, color, a) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, fade(color, a)); q.addColorStop(1, fade(color, 0)); g.fillStyle = q; g.fillRect(0, 0, W, H); }
function darkBg(t) {
  g.fillStyle = C.dark; g.fillRect(0, 0, W, H);
  const R = Math.max(W, H);
  glowSpot(W * (0.5 + 0.42 * Math.sin(t * 0.55 + 2.4)), H * (0.32 + 0.2 * Math.cos(t * 0.43)), R * 0.62, C.brand, 0.3);
  glowSpot(W * (0.5 - 0.45 * Math.sin(t * 0.4 + 1)), H * (0.85 + 0.1 * Math.sin(t * 0.5)), R * 0.5, C.brandDeep, 0.34);
}
function whiteBg(t) {
  g.fillStyle = C.light; g.fillRect(0, 0, W, H);
  const R = Math.max(W, H);
  glowSpot(W * (0.5 + 0.2 * Math.sin(t * 0.5)), H * 0.42, R * 0.6, '#ffffff', 0.9);
  glowSpot(W * (0.5 - 0.5 * Math.cos(t * 0.35)), H * 1.02, R * 0.5, C.glow, 0.13);
  if (C.gobo !== false) {
    // Soft diagonal window-shadow bands give light studio scenes warm depth instead of flat white.
    g.save();
    g.filter = `blur(${Math.round(Math.min(W, H) * 0.035)}px)`;
    g.translate(W * 0.5, H * 0.5);
    g.rotate(-0.48);
    g.fillStyle = 'rgba(130, 108, 90, 0.095)';
    const drift = Math.sin(t * 0.28) * Math.min(W, H) * 0.03;
    const span = R * 1.6;
    g.fillRect(-span / 2, -R * 0.62 + drift, span, R * 0.22);
    g.fillRect(-span / 2, R * 0.18 + drift, span, R * 0.28);
    g.restore();
  }
}

// ---------- the logo: the mark wipes on, then slides left as the name comes out from behind it ----------
function drawLogo(t, at, nameAt, leaveAt, nameSrc, address) {
  const mark = pictures[content.logo.mark], name = pictures[nameSrc];
  const gap = 0.16, unit = F.name / (mark.width / mark.height + gap + name.width / name.height); // height of the lockup's mark
  const k = outExpo(seg(t, at, 0.75)), slide = outExpo(seg(t, nameAt, 0.75));
  const creep = 1 - 0.05 * seg(t, nameAt, 3.2), gone = leaveAt ? inExpo(seg(t, leaveAt - 0.32, 0.32)) : 0;
  const big = F.mark / unit, size = lerp(big * lerp(1.35, 1, k), 1, slide) * creep * (1 - 0.55 * gone) * unit;
  const mw = size * (mark.width / mark.height), nw = size * (name.width / name.height), full = mw + gap * size + nw;
  const cx = W / 2, cy = H / 2, mx = lerp(cx - mw / 2, cx - full / 2, slide);
  const wipe = seg(t, at, 0.5);
  if (wipe <= 0) return;
  const pad = 40, layer = make(mw + pad * 2, size + pad * 2), l = ctx(layer);
  l.drawImage(mark, pad, pad, mw, size);
  if (wipe < 1) { l.globalCompositeOperation = 'destination-in'; const e = lerp(-0.6, 1, wipe) * layer.width, m = l.createLinearGradient(e, 0, e + layer.width * 0.6, layer.height * 0.25); m.addColorStop(0, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); l.fillStyle = m; l.fillRect(0, 0, layer.width, layer.height); }
  g.save(); if (k < 0.9) g.filter = `blur(${(1 - k) * 10}px)`; g.drawImage(layer, mx - pad, cy - size / 2 - pad); g.restore();
  const show = seg(t, nameAt + 0.06, 0.6);
  if (show > 0) {
    const nl = make(nw + pad * 2, size + pad * 2), n = ctx(nl);
    n.drawImage(name, pad, pad, nw, size);
    n.globalCompositeOperation = 'destination-in'; const e = lerp(-0.5, 1, show) * nl.width, m = n.createLinearGradient(e, 0, e + nl.width * 0.5, 0); m.addColorStop(0, '#000'); m.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = m; n.fillRect(0, 0, nl.width, nl.height);
    g.save(); if (show < 0.8) g.filter = `blur(${(1 - show) * 8}px)`; g.drawImage(nl, mx + mw + gap * size - pad - (1 - outExpo(show)) * size * 0.9, cy - size / 2 - pad); g.restore();
  }
  if (address) {
    const a = outCubic(seg(t, nameAt + 0.5, 0.5));
    g.save(); g.globalAlpha = a; text(g, address, cx, cy + unit * 1.25 + F.type * 0.35 + (1 - a) * 24, F.type * 0.46, { align: 'center', weight: 500, color: C.ink, track: -0.02 }); g.restore();
  }
}

// ---------- the receipt ----------
const RW = 900, RH = 1280;
let receiptFace;
function paintReceipt() {
  const r = content.receipt;
  g.save(); g.shadowColor = 'rgba(80,56,40,.2)'; g.shadowBlur = 90; g.shadowOffsetY = 34; g.fillStyle = '#fffdf9'; g.beginPath(); g.roundRect(0, 0, RW, RH, 64); g.fill(); g.restore();
  g.strokeStyle = 'rgba(40,28,20,.1)'; g.lineWidth = 2; g.stroke();
  contain(g, content.logo.mark, RW / 2, 142, 130, 130);
  text(g, r.title, RW / 2, 286, 46, { align: 'center', color: C.ink });
  text(g, r.sub, RW / 2, 338, 31, { align: 'center', weight: 400, color: '#77716b', track: -0.01, max: RW - 120 });
  const line = (y) => { g.fillStyle = 'rgba(40,28,20,.13)'; g.fillRect(64, y, RW - 128, 2); };
  line(388); text(g, r.section, 64, 462, 36, { color: C.ink });
  r.lines.forEach(([a, b], i) => { const bw = text(g, b, RW - 64, 540 + i * 74, 35, { align: 'right', weight: 500, color: C.ink, track: -0.015, max: 400 }); text(g, a, 64, 540 + i * 74, 35, { weight: 400, color: '#4d4843', track: -0.015, max: RW - 170 - bw }); });
  line(884); text(g, r.total[0], 64, 972, 46, { color: C.ink }); text(g, r.total[1], RW - 64, 972, 46, { align: 'right', color: C.ink });
}
function drawReceipt(t) {
  const r = content.receipt;
  const up = outExpo(seg(t, S.receipt, 0.8)), zoom = inOut(seg(t, S.receiptZoom, 0.85)), whip = inCubic(seg(t, S.whip - 0.12, 0.36));
  const push = 1 + 0.07 * seg(t, S.receipt + 0.3, S.receiptZoom - S.receipt);
  const w = lerp(F.rec * lerp(0.62, 1, up) * push, F.recZoom * (1 + 0.025 * seg(t, S.receiptZoom + 0.6, 3)), zoom), k = w / RW;
  // at rest the whole receipt is centred; after the zoom the coloured bar sits just under the middle
  const cy = lerp(H / 2 + lerp(0.1 * H, 0, up), H * (wide ? 0.62 : 0.56) - (RH / 2 - 140) * k, zoom);
  g.save(); g.globalAlpha = seg(t, S.receipt, 0.22) * (1 - seg(t, S.whip + 0.1, 0.14));
  g.translate(W / 2 - whip * W * 0.95, cy); g.scale(k, k); g.translate(-RW / 2, -RH / 2);
  g.imageSmoothingQuality = 'high';
  g.drawImage((receiptFace ??= once(RW, RH, 130, paintReceipt)), -130, -130);
  const bx = 48, by = 1064, bw = RW - 96, bh = 152;
  g.save(); g.beginPath(); g.roundRect(bx, by, bw, bh, 34); g.clip(); g.fillStyle = '#bfe3cb'; g.fillRect(bx, by, bw, bh);
  const sweep = seg(t, S.receiptZoom + 0.2, 0.9); // a brighter green passes across the bar as the camera arrives
  if (sweep > 0 && sweep < 1) { const c = lerp(bx - 300, bx + bw + 300, sweep), q = g.createLinearGradient(c - 300, 0, c + 300, 0); q.addColorStop(0, 'rgba(38,190,96,0)'); q.addColorStop(0.5, 'rgba(38,190,96,.85)'); q.addColorStop(1, 'rgba(38,190,96,0)'); g.fillStyle = q; g.fillRect(bx, by, bw, bh); }
  g.restore();
  g.fillStyle = '#12693a'; g.beginPath(); g.arc(bx + 78, by + 76, 38, 0, 7); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(bx + 61, by + 77); g.lineTo(bx + 74, by + 90); g.lineTo(bx + 97, by + 63); g.stroke();
  text(g, r.bar[0], bx + 142, by + 91, 42, { color: '#0e4f2c' }); text(g, r.bar[1], bx + bw - 40, by + 91, 42, { align: 'right', color: '#0e4f2c' });
  g.restore();
}

// ---------- cards that come and go behind the phone ----------
const CARD_W = 560, CARD_H = 330;
const CARD_PAD = 110, faces = [];
/** Runs a drawing once on its own canvas and hands the picture back. */
function once(w, h, pad, draw) { const c = make(w + pad * 2, h + pad * 2), keep = g; g = ctx(c); g.translate(pad, pad); draw(); g = keep; return c; }
const cardFace = (i) => (faces[i] ??= once(CARD_W, CARD_H, CARD_PAD, () => paintCard(content.total.cards[i])));
function paintCard(c) {
  g.save(); g.shadowColor = 'rgba(90,60,40,.16)'; g.shadowBlur = 60; g.shadowOffsetY = 22; g.fillStyle = c.tint; g.beginPath(); g.roundRect(0, 0, CARD_W, CARD_H, 46); g.fill(); g.restore();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(92, 88, 52, 0, 7); g.fill();
  if (c.image) contain(g, c.image, 92, 88, 76, 76); else if (c.swatches) c.swatches.forEach((s, j) => { const an = (j / c.swatches.length) * Math.PI * 2; g.fillStyle = s; g.beginPath(); g.arc(92 + 25 * Math.cos(an), 88 + 25 * Math.sin(an), 12, 0, 7); g.fill(); }); else contain(g, content.logo.mark, 92, 88, 58, 58);
  text(g, c.title, 166, 104, 40, { weight: 500, color: C.ink, max: CARD_W - 200 });
  const bw = text(g, c.big, 44, 236, 96, { weight: 600, color: C.ink, track: -0.05, max: CARD_W - (c.unit ? 210 : 88) });
  if (c.unit) text(g, c.unit, 58 + bw, 236, 38, { weight: 500, color: C.ink });
  text(g, c.note, 44, 292, 32, { weight: 500, color: '#6b635c', track: -0.01, max: CARD_W - 88 });
}
function drawCards(t) {
  content.total.cards.forEach((c, i) => {
    const a = t - S.cards[i];
    if (a <= 0 || a >= CARD_LIFE) return;
    const come = outCubic(seg(a, 0, 0.5)), go = seg(a, CARD_LIFE - 0.45, 0.45), k = (F.card / CARD_W) * lerp(0.92, 1, come);
    const [fx, fy] = F.slots[i % 4], left = i % 2 === 0;
    g.save(); g.globalAlpha = come * (1 - go);
    const soft = (1 - come) * 12 + go * 10; if (soft > 0.5) g.filter = `blur(${soft}px)`;
    g.translate(fx * W + (left ? -1 : 1) * (1 - come) * 70, fy * H + (1 - come) * 60 - a * 9 - inCubic(go) * 46); g.scale(k, k);
    g.drawImage(cardFace(i), -CARD_PAD, -CARD_PAD);
    g.restore();
  });
}

// ---------- type scenes ----------
function drawOpener(t) {
  const away = inOut(seg(t, S.rise, 0.55));
  if (away >= 1) return;
  g.save(); g.translate(W / 2, H / 2 - away * 0.09 * H); const k = 1.05 - 0.05 * outCubic(seg(t, S.opener, S.rise - S.opener)); g.scale(k, k); g.globalAlpha = 1 - away;
  layout(content.opener).letters.forEach((l, i) => { const a = t - S.opener - i * LETTER_STEP; glyphs(g, l.s, l.x, l.y, mix(C.accent, '#ffffff', seg(a, 0.12, 0.5)), seg(a, 0, 0.28), (1 - seg(a, 0, 0.28)) * 8); });
  g.restore();
}
function drawQuestion(t) {
  if (t < S.lineB + 0.38) {
    // Rack-focus blur: line 1 softens into depth as line 2 snaps sharp into focus.
    const go = inCubic(seg(t, S.lineB - 0.16, 0.46)), k = 1.04 - 0.05 * seg(t, S.lineA, S.lineB - S.lineA);
    g.save(); g.translate(W / 2 - go * W * 0.12, H / 2 - go * H * 0.045); g.scale(k * (1 - 0.08 * go), k * (1 - 0.08 * go)); g.globalAlpha = 1 - go;
    if (go > 0.02) g.filter = `blur(${(go * 16).toFixed(1)}px)`;
    layout(content.question[0]).words.forEach((w, i) => { const a = outCubic(seg(t, S.lineA + i * WORD_STEP, 0.42)); glyphs(g, w.s, w.x + (1 - a) * 60, w.y, '#ffffff', a, (1 - a) * 9); });
    g.restore();
  }
  if (t >= S.lineB) {
    // the second line keeps shrinking slowly, then falls into the point where the logo appears
    const hold = seg(t, S.lineB, S.mark - S.lineB), fall = inExpo(seg(t, S.mark - 0.34, 0.36)), k = (1.06 - 0.12 * hold) * (1 - 0.6 * fall);
    g.save(); g.translate(W / 2, H / 2); g.scale(k, k); g.globalAlpha = 1 - inCubic(seg(t, S.mark - 0.14, 0.16));
    layout(content.question[1]).words.forEach((w, i) => { const a = outExpo(seg(t, S.lineB + i * WORD_STEP, 0.6)); glyphs(g, w.s, w.x + (1 - a) * 170, w.y, '#ffffff', seg(t, S.lineB + i * WORD_STEP, 0.3), (1 - a) * 9); });
    g.restore();
  }
}

// Optional frosted-glass floating UI card with live cursor click (when content.pick.style === 'card').
function drawPickCard(t) {
  const enter = outExpo(seg(t, S.white, 0.55));
  const leave = inCubic(seg(t, S.dive, 0.42));
  if (leave >= 1) return;
  const rows = content.pick.choices.slice(0, 3);
  const cw = wide ? W * 0.52 : W * 0.82;
  const rowH = cw * 0.175;
  const ch = cw * 0.34 + rows.length * (rowH + cw * 0.032) + cw * 0.18;
  const cx = W / 2, cy = H / 2;
  let activeIdx = content.pick.start ?? 0;
  S.taps.forEach((at, i) => { if (t >= at) activeIdx = content.pick.taps[i] % rows.length; });
  const lastTap = S.taps.at(-1) ?? S.white + 1;
  const clickK = seg(t, lastTap - 0.08, 0.22);
  const scale = lerp(0.9, 1, enter) * (1 - 0.08 * leave);

  g.save();
  g.globalAlpha = enter * (1 - leave);
  g.translate(cx, cy + (1 - enter) * H * 0.04 - leave * H * 0.08);
  g.scale(scale, scale);

  // Frosted card surface
  g.save();
  g.shadowColor = 'rgba(20, 18, 16, 0.16)'; g.shadowBlur = 64; g.shadowOffsetY = 24;
  g.fillStyle = 'rgba(255, 255, 255, 0.88)';
  g.beginPath(); g.roundRect(-cw / 2, -ch / 2, cw, ch, cw * 0.055); g.fill();
  g.restore();
  g.strokeStyle = 'rgba(255, 255, 255, 0.75)'; g.lineWidth = 2; g.stroke();

  text(g, content.pick.hint || content.pick.name, 0, -ch / 2 + cw * 0.125, cw * 0.058, { align: 'center', weight: 700, color: C.ink });

  const listTop = -ch / 2 + cw * 0.21;
  const pad = cw * 0.065;
  rows.forEach((opt, i) => {
    const ry = listTop + i * (rowH + cw * 0.032);
    const selected = i === activeIdx;
    g.save();
    g.beginPath(); g.roundRect(-cw / 2 + pad, ry, cw - pad * 2, rowH, cw * 0.03);
    g.fillStyle = selected ? 'rgba(255, 255, 255, 0.96)' : 'rgba(245, 245, 247, 0.65)';
    g.fill();
    g.strokeStyle = selected ? C.ink : 'rgba(20, 20, 24, 0.1)';
    g.lineWidth = selected ? 3 : 1.5;
    g.stroke();
    if (opt.image && pictures[opt.image]) {
      contain(g, opt.image, -cw / 2 + pad + rowH * 0.62, ry + rowH / 2, rowH * 0.85, rowH * 0.72);
    } else {
      g.fillStyle = opt.color || C.brand;
      g.beginPath(); g.arc(-cw / 2 + pad + rowH * 0.55, ry + rowH / 2, rowH * 0.24, 0, Math.PI * 2); g.fill();
    }
    text(g, opt.name, -cw / 2 + pad + rowH * 1.18, ry + rowH * 0.58, cw * 0.048, { weight: 600, color: C.ink, max: cw * 0.48 });
    if (opt.meta || content.pick.price) {
      text(g, opt.meta || content.pick.price, cw / 2 - pad - cw * 0.04, ry + rowH * 0.58, cw * 0.036, { align: 'right', weight: 500, color: '#6b6b72' });
    }
    g.restore();
  });

  // Dark CTA bar
  const btnY = ch / 2 - cw * 0.185;
  const btnH = cw * 0.12;
  const press = clickK > 0 && clickK < 1 ? 1 - 0.025 * Math.sin(clickK * Math.PI) : 1;
  g.save();
  g.translate(0, btnY + btnH / 2); g.scale(press, press);
  g.fillStyle = C.ink;
  g.beginPath(); g.roundRect(-cw / 2 + pad, -btnH / 2, cw - pad * 2, btnH, cw * 0.024); g.fill();
  text(g, content.pick.cta || `Confirm ${rows[activeIdx]?.name || content.pick.name}`, 0, cw * 0.015, cw * 0.042, { align: 'center', weight: 600, color: '#ffffff' });
  g.restore();

  // Animated pointer cursor gliding to the selected row
  const targetY = listTop + activeIdx * (rowH + cw * 0.032) + rowH * 0.68;
  const curK = outExpo(seg(t, S.white + 0.35, 0.75));
  const curX = lerp(cw * 0.38, cw * 0.26, curK);
  const curY = lerp(ch * 0.36, targetY, curK);
  g.save();
  g.translate(curX, curY);
  g.fillStyle = '#1d1d21';
  g.strokeStyle = '#ffffff';
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(0, 0); g.lineTo(0, cw * 0.068); g.lineTo(cw * 0.022, cw * 0.05); g.lineTo(cw * 0.052, cw * 0.052); g.closePath();
  g.fill(); g.stroke();
  g.restore();

  g.restore();
}

// ---------- phone moves ----------
const full = (w) => w * ASPECT;
function phoneHome(t) {
  // rises tilted back and small, settles, rushes down its own list, creeps, then flies out of the top
  const up = outExpo(seg(t, S.rise, 1.15)), scroll = inOut(seg(t, S.scroll, 0.95)), creep = seg(t, S.rise + 0.5, S.scroll - S.rise), slow = seg(t, S.scroll + 0.7, S.leave - S.scroll - 0.7), go = inCubic(seg(t, S.leave - 0.15, 0.68));
  const w = lerp(lerp(F.hero * 0.42, F.hero * (1 + 0.03 * creep), up), F.list, scroll) * (1 - 0.42 * go);
  const settled = F.heroTop + full(w) / 2, listY = H - full(F.list) / 2 + (wide ? 0.05 : -0.035) * H;
  const listFrom = wide ? H * 0.06 - full(F.list) * 0.38 + full(F.list) / 2 : listY + 0.07 * H, listTo = listY - 0.02 * H;
  const y = lerp(lerp(H * 1.12 + full(w) / 2, settled, up), lerp(listFrom, listTo, slow), scroll) - go * H * 1.55;
  return { x: W / 2, y, w, rx: lerp(-1.0, 0, outCubic(seg(t, S.rise, 0.75))) + 0.75 * go, ry: 0.05 * Math.sin((t - S.rise) * 0.9) * (1 - go) };
}
function phonePick(t) {
  // cut in too close and pull back fast, drift, then tip away while the camera dives over the top edge
  const back = outExpo(seg(t, S.white, 1.1)), drift = seg(t, S.white, S.dive - S.white), tip = inOut(seg(t, S.dive - 0.1, 0.85)), close = inCubic(seg(t, S.dive, 1.12));
  const w = lerp(F.small * 1.75, F.small * (1 - 0.03 * drift), back), top = H / 2 - full(w) / 2 + (1 - back) * -0.02 * H + drift * 0.012 * H;
  return { top: true, x: W / 2, y: lerp(top, H * (wide ? 0.44 : 0.4), tip) + inCubic(seg(t, S.dive + 0.45, 0.72)) * H * 0.75, w: w * (1 + 0.25 * tip + 1.5 * close), z: 0, rx: -1.13 * tip, ry: 0.06 * (1 - back) };
}
function phoneTotal(t) {
  // enters from the right showing its back, turns round, comes closer, then drops out of the bottom
  const k = outCubic(seg(t, S.spin, 1.25)), zoom = inOut(seg(t, S.totalZoom, 0.8)), go = inCubic(seg(t, S.drop, 0.75));
  const w = lerp(F.small * lerp(1.12, 1.03, k), F.zoom * (1 + 0.02 * seg(t, S.totalZoom + 0.8, 5)), zoom), y0 = H / 2, y1 = F.zoomTop + full(F.zoom) / 2;
  return { x: lerp(W * 1.18 + w / 2, W / 2, outExpo(seg(t, S.spin, 1.5))), y: lerp(y0, y1, zoom) + go * H * 0.75, w, ry: lerp(Math.PI * 1.22, 0, k), rz: lerp(-0.2, 0, k) };
}

// ---------- one moment of the film ----------
const LEFT = S.leave + 0.55, DIVED = S.dive + 1.15, DROPPED = S.drop + 0.8;
let painted = '';
function paintScreen(t) {
  const which = t < LEFT ? 'home' : t < DIVED ? 'pick' : 'total';
  // the screen only needs painting again while something on it moves
  const busy = { home: [[S.scroll, 1.3]], pick: S.taps.map((at) => [at - 0.13, 0.5]), total: S.cards.map((at) => [at, 1]) }[which];
  const passed = busy.filter(([at]) => t >= at).length, live = busy.some(([at, d]) => t >= at && t <= at + d);
  const sharp = [[S.rise, 0.8], [S.leave - 0.15, 0.7], [S.dive - 0.1, 1.3], [S.spin, 1.3]].some(([at, d]) => t >= at && t <= at + d) ? 8 : 1;
  const key = `${which}:${sharp}:${live ? t.toFixed(4) : passed}`;
  if (painted === key) return;
  tex.anisotropy = sharp; // keeps a tilted screen readable, at a cost
  painted = key;
  ({ home: drawHome, pick: drawPick, total: drawTotal })[which](t);
  sx.setTransform(1, 0, 0, 1, 0, 0); tex.needsUpdate = true;
}
function moment(t) {
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.filter = 'none';
  if (t < S.white) {
    darkBg(t);
    if (t < S.rise + 0.6) drawOpener(t);
    if (t >= S.rise && t < LEFT) drawPhone(phoneHome(t), 0);
    if (t >= S.lineA && t < S.mark + 0.1) drawQuestion(t);
    if (t >= S.mark) drawLogo(t, S.mark, S.name, S.white, content.logo.nameLight);
  } else {
    whiteBg(t);
    if (t >= S.receipt && t < S.whip + 0.3) drawReceipt(t);
    if (t < DIVED) {
      if (content.pick.style === 'card') drawPickCard(t);
      else drawPhone(phonePick(t), 1 - seg(t, S.dive, 0.3));
    }
    if (t >= S.cards[0] && t < S.endMark + 1.5) drawCards(t);
    if (t >= S.spin && t < DROPPED) drawPhone(phoneTotal(t), 1);
    if (t >= S.endMark) drawLogo(t, S.endMark, S.endName, 0, content.logo.nameDark, content.address);
  }
}
// moments fast enough to need motion blur
const FAST = [[S.rise, 0.6], [S.scroll + 0.15, 0.7], [S.leave, 0.6], [S.lineB - 0.2, 0.5], [S.mark - 0.3, 0.4], [S.name, 0.3], [S.white - 0.25, 0.85], [S.dive + 0.1, 1.05], [S.receipt, 0.35], [S.receiptZoom + 0.15, 0.6], [S.whip - 0.1, 0.4], [S.spin, 0.95], [S.totalZoom + 0.1, 0.6], [S.drop + 0.1, 0.65], [S.endName, 0.3]];
const SHUTTER = 0.6 / 30, SAMPLES = 7;
export function renderAt(t) {
  t = clamp(t, 0, S.end);
  paintScreen(t);
  const n = FAST.some(([a, d]) => t >= a && t <= a + d) ? SAMPLES : 1;
  moving = n > 1;
  for (let i = 0; i < n; i++) {
    let at = t + (n === 1 ? 0 : (i / (n - 1) - 0.5) * SHUTTER);
    if ((at < S.white) !== (t < S.white)) at = t; // never blend across the cut
    moment(at);
    out.globalAlpha = 1 / (i + 1);
    out.drawImage(frame, 0, 0);
  }
  out.globalAlpha = 1;
}

async function start() {
  const wanted = [content.logo.mark, content.logo.nameLight, content.logo.nameDark, ...[...content.home.rows, ...content.pick.choices, ...content.total.cards, ...content.total.rows].map((r) => r.image)];
  await Promise.all([document.fonts.load('600 40px Inter'), ...wanted.map(load)]);
  // the first picture out of a new renderer can have a solid black background: spend it here, off screen
  paintScreen(0); renderer.render(scene, camera); renderer.render(scene, camera);
  let last = 0;
  window.addEventListener('hf-seek', (e) => { last = e.detail.time; renderAt(last); });
  renderAt(window.__hfTime ?? 0);
  window.__film = { schedule: S, renderAt };
}
window.__hf = window.__hf || {};
window.__hf.buildReady = window.__hf.buildReady || {};
window.__hf.buildReady.film = start();
