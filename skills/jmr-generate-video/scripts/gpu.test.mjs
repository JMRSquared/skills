import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TOKEN = 'secret-token';

// A stand-in for colab/server.py: jobs finish on the second poll and return a tiny PNG or MP4.
const fakeGpu = (root) => {
  const png = join(root, 'fake.png');
  const mp4 = join(root, 'fake.mp4');
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=orange:s=64x112', '-frames:v', '1', png]);
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=64x112:r=24:d=1', '-pix_fmt', 'yuv420p', mp4]);
  const jobs = new Map();
  const seen = [];
  const server = createServer((req, res) => {
    if (req.headers.authorization !== `Bearer ${TOKEN}`) {
      res.writeHead(401).end('{"detail":"wrong token"}');
      return;
    }
    const send = (body) => res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
    if (req.url === '/health') return send({ gpu: 'Fake A100', vram_gb: 40, loaded: null, queued: jobs.size });
    if (req.method === 'POST' && req.url === '/jobs') {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString('latin1');
        const kind = body.match(/name="kind"\r\n\r\n(\w+)/)[1];
        const params = JSON.parse(body.match(/name="params"\r\n\r\n(.*)\r\n/)[1]);
        const files = (body.match(/name="files"/g) || []).length;
        const id = `job${jobs.size + 1}`;
        jobs.set(id, { kind, polls: 0 });
        seen.push({ kind, params, files });
        send({ id, kind, status: 'queued' });
      });
      return;
    }
    const match = req.url.match(/^\/jobs\/(\w+)(\/result)?$/);
    const job = match && jobs.get(match[1]);
    if (!job) return res.writeHead(404).end('{}');
    if (match[2]) return res.writeHead(200).end(readFileSync(job.kind === 'video' ? mp4 : png));
    job.polls += 1;
    send({ id: match[1], status: job.polls > 1 ? 'done' : 'running', step: 2, seconds: 1 });
  });
  return { server, seen };
};

const gpu = (args, env) =>
  new Promise((resolve) => {
    const child = spawn('python3', ['-I', join(here, 'gpu.py'), ...args], { env: { ...process.env, ...env, JMR_GPU_POLL: '0' } });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => resolve({ code, output }));
  });

test('shoot makes every still and shot once, places the product with an edit job and scales the shots', async () => {
  const root = mkdtempSync(join(tmpdir(), 'gpu-'));
  const { server, seen } = fakeGpu(root);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  const env = { XDG_CONFIG_HOME: join(root, 'config') };
  mkdirSync(join(root, 'config', 'jmr-generate-video'), { recursive: true });
  writeFileSync(join(root, 'config', 'jmr-generate-video', 'gpu.json'), JSON.stringify({ url, token: TOKEN }));

  const out = join(root, 'film');
  mkdirSync(join(out, 'context'), { recursive: true });
  mkdirSync(join(out, 'composition'), { recursive: true });
  writeFileSync(join(out, 'context', 'product.png'), readFileSync(join(root, 'fake.png')));
  writeFileSync(join(out, 'film.json'), JSON.stringify({
    format: 'story',
    look: 'golden hour.',
    scenes: [
      { id: 'room', still: { prompt: 'A sunlit living room.' }, motion: 'slow push in', beats: 4 },
      { id: 'hero', still: { prompt: 'The stand on a table.', refs: ['context/product.png'] }, motion: 'orbit left', line: 'Hello.' },
      { id: 'photo', still: { file: 'context/product.png' } },
    ],
  }));

  const first = await gpu(['shoot', out], env);
  assert.equal(first.code, 0, first.output);
  assert.deepEqual(seen.map((s) => s.kind), ['image', 'edit', 'video', 'video']);
  assert.equal(seen[0].params.prompt, 'A sunlit living room. golden hour.');
  assert.deepEqual([seen[0].params.width, seen[0].params.height], [1088, 1920]);
  assert.equal(seen[1].files, 1, 'the product photo goes with the edit job');
  assert.deepEqual([seen[2].params.width, seen[2].params.height], [704, 1280]);
  for (const name of ['room.png', 'room.mp4', 'hero.png', 'hero.mp4', 'photo.png']) assert.ok(existsSync(join(out, 'shots', name)), name);
  for (const name of ['room.mp4', 'hero.mp4', 'photo.mp4']) {
    const size = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', join(out, 'composition/assets/shots', name)]).stdout.toString().trim();
    assert.equal(size, '1080,1920,24/1', name);
  }

  const again = await gpu(['shoot', out], env);
  assert.equal(again.code, 0, again.output);
  assert.equal(seen.length, 4, 'nothing is made twice when no input changed');

  const wrong = await gpu(['status'], { XDG_CONFIG_HOME: join(root, 'config2') });
  assert.notEqual(wrong.code, 0);
  assert.match(wrong.output, /no GPU is connected/);
  server.close();
});
