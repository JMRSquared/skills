// Opens a local page in the browser HyperFrames already installed, for quick renders and contact sheets.
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { homedir } from 'node:os';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf' };

function findChrome() {
  const root = join(homedir(), '.cache/hyperframes/chrome/chrome-headless-shell');
  if (existsSync(root)) {
    for (const build of readdirSync(root).sort().reverse()) {
      const dir = join(root, build);
      for (const sub of readdirSync(dir)) {
        const bin = join(dir, sub, 'chrome-headless-shell');
        if (existsSync(bin)) return bin;
      }
    }
  }
  throw new Error('No HyperFrames browser found. Run jmr-generate-video.sh setup first.');
}

/** roots maps a URL prefix to a folder, files maps an exact URL to [type, body]. */
export async function openPage(roots, files, ready, size = { width: 800, height: 600 }) {
  const hf = process.env.HF;
  if (!hf) throw new Error('HF is not set. Run: eval "$(jmr-generate-video.sh env)"');
  const puppeteer = createRequire(join(dirname(hf), '../x.js'))('puppeteer-core');
  const server = createServer((req, res) => {
    const url = normalize(decodeURIComponent(req.url.split('?')[0]));
    if (files[url]) return res.setHeader('content-type', files[url][0]).end(files[url][1]);
    const prefix = Object.keys(roots).find((p) => url.startsWith(p));
    const file = prefix && join(roots[prefix], url.slice(prefix.length));
    if (!file || !existsSync(file)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream').end(readFileSync(file));
  }).listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const browser = await puppeteer.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const close = async () => { await browser.close(); server.close(); };
  try {
    const page = await browser.newPage();
    await page.setViewport(size);
    const failed = new Promise((_, no) => {
      page.on('pageerror', (e) => no(new Error(`the page failed: ${e.message}`)));
      page.on('response', (r) => { if (r.status() === 404 && !/favicon|\.wav$/.test(r.url())) no(new Error(`missing file ${r.url()}`)); });
    });
    failed.catch(() => {});
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await Promise.race([failed, page.waitForFunction(ready, { timeout: 40000 })]);
    return { page, close };
  } catch (e) { await close(); throw e; }
}
