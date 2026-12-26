#!/usr/bin/env node
// cutouts.mjs <model.glb> <out-prefix> [--color name=#hex]... [--paint stand] [--hide plate,remote] [--yaw 32] [--pitch 18] [--size 1000]
// Renders a product's 3D model as transparent PNGs, one per colour: <out-prefix>-<name>.png.
// --paint and --hide take words found in part names. A model with several parts needs --paint, so
// that props and accessories are never recoloured with the product.
// With no --color the model keeps its own materials and the file is <out-prefix>.png.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from './page.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const VENDOR = join(HERE, '../assets/launch-film/assets/vendor');

function parse(argv) {
  const opts = { colors: [], yaw: 32, pitch: 18, size: 1000, paint: [], hide: [], files: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--color') {
      const [name, hex] = argv[++i].split('=');
      if (!/^#[0-9a-f]{6}$/i.test(hex ?? '')) throw new Error(`--color takes name=#rrggbb, got "${argv[i]}".`);
      opts.colors.push({ name, hex });
    } else if (/^--(yaw|pitch|size)$/.test(argv[i])) opts[argv[i].slice(2)] = Number(argv[++i]);
    else if (/^--(paint|hide)$/.test(argv[i])) opts[argv[i].slice(2)] = argv[++i].toLowerCase().split(',');
    else opts.files.push(argv[i]);
  }
  if (opts.files.length !== 2) throw new Error('usage: cutouts <model.glb> <out-prefix> [--color name=#rrggbb]... [--yaw 32] [--pitch 18]');
  return opts;
}

const PAGE = `<!doctype html><script type="importmap">{"imports":{"three":"/v/three.module.min.js"}}</script><script type="module">
import * as THREE from 'three';
import { GLTFLoader } from '/s/GLTFLoader.js';
import { MeshoptDecoder } from '/s/meshopt_decoder.module.js';
import { RoomEnvironment } from '/v/RoomEnvironment.js';
// The renderer, lights and model are set up once: without a GPU that costs far more than a frame.
let set;
async function build({ yaw, pitch, size, paint, hide, recolor }) {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size); r.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight('#fff4e8', 2.6); key.position.set(-3, 5, 4); scene.add(key);
  const model = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync('/model.glb')).scene;
  const meshes = [];
  model.traverse((o) => { if (o.isMesh) { if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals(); meshes.push(o); } });
  const has = (o, list) => list.some((w) => \`\${o.name} \${o.material?.name ?? ''}\`.toLowerCase().includes(w));
  const names = meshes.map((o) => \`\${o.name || 'unnamed'} (\${o.material?.name || 'no material name'})\`).join(', ');
  for (const o of meshes) if (has(o, hide)) o.removeFromParent();
  const shown = meshes.filter((o) => !has(o, hide)), painted = paint.length ? shown.filter((o) => has(o, paint)) : shown;
  if (recolor && !paint.length && shown.length > 1) throw new Error(\`this model has several parts: \${names}. Say which to colour with --paint and which to leave out with --hide.\`);
  if (!shown.length || !painted.length) throw new Error(\`--paint or --hide left nothing to draw. The parts are: \${names}.\`);
  scene.add(model);
  const box = new THREE.Box3().setFromObject(model), c = box.getCenter(new THREE.Vector3());
  const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, rad = box.getSize(new THREE.Vector3()).length() / 2;
  const cam = new THREE.PerspectiveCamera(24, 1, rad / 50, rad * 50), d = rad / Math.sin(12 * Math.PI / 180);
  cam.position.set(c.x + d * Math.sin(a) * Math.cos(b), c.y + d * Math.sin(b), c.z + d * Math.cos(a) * Math.cos(b));
  cam.lookAt(c);
  return { r, scene, cam, meshes: painted, paint: new THREE.MeshStandardMaterial({ roughness: 0.62 }) };
}
window.shoot = async ({ hex, ...view }) => {
  const { size } = view;
  set ??= await build({ ...view, recolor: Boolean(hex) });
  if (hex) { set.paint.color.set(hex); for (const m of set.meshes) m.material = set.paint; }
  set.r.render(set.scene, set.cam);
  const src = document.createElement('canvas'); src.width = src.height = size;
  const x = src.getContext('2d', { willReadFrequently: true }); x.drawImage(set.r.domElement, 0, 0);
  const px = x.getImageData(0, 0, size, size).data;
  let l = size, t = size, rt = 0, bt = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 8) { const p = (i - 3) / 4, X = p % size, Y = (p / size) | 0; l = Math.min(l, X); rt = Math.max(rt, X); t = Math.min(t, Y); bt = Math.max(bt, Y); }
  if (rt <= l) throw new Error('the model rendered empty');
  const out = document.createElement('canvas'); out.width = rt - l + 1; out.height = bt - t + 1;
  out.getContext('2d').drawImage(src, -l, -t);
  return out.toDataURL('image/png');
};
window.ready = true;
</script>`;

async function main() {
  const opts = parse(process.argv.slice(2));
  const [model, prefix] = opts.files.map((f) => resolve(f));
  const { page, close } = await openPage({ '/v/': VENDOR, '/s/': join(HERE, 'vendor') }, { '/': ['text/html', PAGE], '/model.glb': ['application/octet-stream', readFileSync(model)] }, 'window.ready');
  try {
    mkdirSync(dirname(prefix), { recursive: true });
    for (const c of opts.colors.length ? opts.colors : [{}]) {
      const url = await page.evaluate((o) => window.shoot(o), { hex: c.hex, yaw: opts.yaw, pitch: opts.pitch, size: opts.size, paint: opts.paint, hide: opts.hide });
      const file = `${prefix}${c.name ? `-${c.name}` : ''}.png`;
      writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
      console.log(file);
    }
  } finally { await close(); }
}
main().catch((e) => { console.error(`cutouts: ${e.message}`); process.exit(1); });
