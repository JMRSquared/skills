#!/usr/bin/env node
// showreel.mjs new <composition> [story|wide|feed|square]   copy the Swiss kinetic starter
// showreel.mjs time <composition> [--scene <name>]          check reading times and set composition duration (or single-scene insert)
// showreel.mjs sheet <composition> <out.jpg> [t1,t2,...]    draw moments of the showreel or insert on one contact sheet
// showreel.mjs mix <composition> <track> <lift>             cut the music so its lift lands on the light-to-dark flip
// showreel.mjs finish <raw.mp4> <out.mp4>                   fine grain against banding and a web-ready encode
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const STARTER = join(dirname(fileURLToPath(import.meta.url)), '../assets/showreel');
const SIZES = {
  story: [1080, 1920],
  wide: [1920, 1080],
  feed: [1080, 1350],
  square: [1080, 1080],
};
const MIN_HOLD = 1.35;
const SHEET_BUDGET = 45000;

const loadMod = (dir, name) => import(pathToFileURL(join(dir, name)).href);

function create(dir, format = 'story') {
  if (!SIZES[format]) {
    throw new Error('the format must be story (1080x1920), wide (1920x1080), feed (1080x1350) or square (1080x1080).');
  }
  if (existsSync(dir)) throw new Error(`${dir} already exists.`);
  cpSync(STARTER, dir, { recursive: true });
  const [w, h] = SIZES[format];
  const file = join(dir, 'index.html');
  writeFileSync(
    file,
    readFileSync(file, 'utf8')
      .replace('width=1080, height=1920', `width=${w}, height=${h}`)
      .replace('width: 1080px; height: 1920px', `width: ${w}px; height: ${h}px`)
      .replace('data-width="1080" data-height="1920"', `data-width="${w}" data-height="${h}"`)
      .replace('width="1080" height="1920"', `width="${w}" height="${h}"`),
  );
  console.log(`new: ${dir} (${format}, ${w}x${h}). Write content.mjs next.`);
}

/** Checks for holds that leave too quickly, overly long runtimes and leftover starter placeholders. */
export function problems(content, holdList, duration, sceneName = '') {
  const found = [];
  for (const h of holdList) {
    if (h.to - h.from < MIN_HOLD) {
      found.push(`"${h.text}" is still for only ${(h.to - h.from).toFixed(2)} s (at least ${MIN_HOLD} s).`);
    }
  }
  if (!sceneName && duration > 40) {
    found.push(`the showreel is ${duration.toFixed(1)} s long. Cut items or words to bring it under 40 s.`);
  }
  if (sceneName) {
    const relevant = sceneName === 'identity'
      ? { brand: content.brand, statement: content.statement, identity: content.identity }
      : { brand: content.brand, address: content.address, [sceneName]: content[sceneName] };
    if (JSON.stringify(relevant).includes('REPLACE')) {
      found.push(`content.mjs still has REPLACE text in the "${sceneName}" scene.`);
    }
  } else if (JSON.stringify(content).includes('REPLACE')) {
    found.push('content.mjs still has REPLACE text from the starter.');
  }
  return found;
}

async function time(dir, sceneName = '') {
  const { default: content } = await loadMod(dir, 'content.mjs');
  const { schedule, holds, sceneRange } = await loadMod(dir, 'schedule.mjs');
  const s = schedule(content);
  const range = sceneName ? sceneRange(content, sceneName) : { from: 0, to: s.end, duration: s.end };
  const h = holds(content, sceneName);
  const bad = problems(content, h, range.duration, sceneName);

  for (const x of h) {
    const relFrom = x.from - range.from;
    const relTo = x.to - range.from;
    console.log(`${relFrom.toFixed(2).padStart(6)} to ${relTo.toFixed(2).padStart(5)}  still ${(x.to - x.from).toFixed(2)} s  ${x.text.replace(/\n/g, ' ')}`);
  }

  const file = join(dir, 'index.html');
  const updated = readFileSync(file, 'utf8')
    .replace(/data-duration="[\d.]+"/g, `data-duration="${range.duration.toFixed(3)}"`)
    .replace(/data-scene="[^"]*"/, `data-scene="${sceneName}"`);
  writeFileSync(file, updated);

  if (sceneName) {
    console.log(`insert "${sceneName}" length ${range.duration.toFixed(2)} s.`);
  } else {
    console.log(`length ${s.end.toFixed(2)} s. The light-to-dark flip, where the music should lift, is at ${s.dark.toFixed(3)} s.`);
  }
  if (bad.length) {
    bad.forEach((b) => console.error(`FAIL ${b}`));
    process.exitCode = 1;
  }
}

async function sheet(dir, out, list) {
  const { openPage } = await import('./page.mjs');
  const { default: content } = await loadMod(dir, 'content.mjs');
  const { schedule, sceneRange } = await loadMod(dir, 'schedule.mjs');
  const htmlRaw = readFileSync(join(dir, 'index.html'), 'utf8');
  const sceneMatch = htmlRaw.match(/data-scene="([^"]*)"/);
  const sceneName = sceneMatch ? sceneMatch[1].trim() : '';
  const duration = sceneName ? sceneRange(content, sceneName).duration : schedule(content).end;
  const n = sceneName ? 8 : 18;
  const times = list ? list.split(',').map(Number) : Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * duration);

  const html = htmlRaw.replace(/((?:data-)?(?:width|height)=")(\d+)"/g, (_, a, v) => `${a}${v / 2}"`);
  const { page, close } = await openPage({ '/': dir }, { '/': ['text/html', html] }, 'window.__film', { width: 1000, height: 1000 });
  try {
    await page.evaluate((count) => {
      const c = document.getElementById('film');
      const w = c.width > c.height ? 480 : 300;
      const h = Math.round((w * c.height) / c.width);
      const cols = Math.min(count, c.width > c.height ? 4 : 6);
      const o = document.createElement('canvas');
      o.width = cols * w;
      o.height = Math.ceil(count / cols) * h;
      const x = o.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.font = '18px sans-serif';
      window.__sheet = {
        o,
        add(t, i) {
          window.__film.renderAt(t);
          const X = (i % cols) * w;
          const Y = Math.floor(i / cols) * h;
          x.drawImage(c, X, Y, w, h);
          x.fillStyle = '#f0f';
          x.fillText(t.toFixed(2), X + 6, Y + 20);
          x.getImageData(0, 0, 1, 1);
        },
      };
    }, times.length);
    const began = Date.now();
    let done = 0;
    for (const t of times) {
      if (Date.now() - began > SHEET_BUDGET) break;
      await page.evaluate((at, i) => window.__sheet.add(at, i), t, done);
      done++;
    }
    const url = await page.evaluate(() => window.__sheet.o.toDataURL('image/jpeg', 0.9));
    writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
    console.log(`${out}: ${done} of ${times.length} moments, ${((Date.now() - began) / Math.max(done, 1) / 1000).toFixed(2)} s each.`);
  } finally {
    await close();
  }
}

async function mix(dir, track, lift) {
  const { default: content } = await loadMod(dir, 'content.mjs');
  const { schedule } = await loadMod(dir, 'schedule.mjs');
  const s = schedule(content);
  const from = Number(lift) - s.dark;
  if (!(from >= 0)) {
    throw new Error(`the lift must be at least ${s.dark.toFixed(1)} s into the track so the music builds up to the dark flip.`);
  }
  const length = Number(
    execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', track], { encoding: 'utf8' }),
  );
  if (from + s.end > length) {
    throw new Error(`the track ends ${(from + s.end - length).toFixed(1)} s before the showreel does. Pick an earlier lift.`);
  }
  const out = join(dir, 'assets/audio/mix.wav');
  mkdirSync(dirname(out), { recursive: true });
  execFileSync(
    'ffmpeg',
    [
      '-v', 'error', '-y', '-ss', String(from), '-t', String(s.end), '-i', track,
      '-af', `afade=t=in:d=0.3,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=${(s.end - 1.6).toFixed(3)}:d=1.6`,
      '-ar', '48000', '-ac', '2', out,
    ],
    { stdio: 'inherit' },
  );
  console.log(`${out}: from ${from.toFixed(2)} s of the track, the lift lands on the light-to-dark flip at ${s.dark.toFixed(2)} s.`);
}

function finish(raw, out) {
  const part = out.replace(/\.mp4$/, '') + '.part.mp4';
  execFileSync(
    'ffmpeg',
    [
      '-v', 'error', '-y', '-i', raw,
      '-vf', 'noise=alls=3:allf=t,format=yuv420p',
      '-c:v', 'libx264', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-preset', 'medium',
      '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', part,
    ],
    { stdio: 'inherit' },
  );
  renameSync(part, out);
  console.log(out);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [cmd, a, b, c] = args;
  const sceneIdx = args.indexOf('--scene');
  const sceneArg = sceneIdx >= 0 ? args[sceneIdx + 1] : '';
  const run = {
    new: () => create(resolve(a), b),
    time: () => time(resolve(a), sceneArg),
    sheet: () => sheet(resolve(a), resolve(b), c),
    mix: () => mix(resolve(a), resolve(b), c),
    finish: () => finish(resolve(a), resolve(b)),
  }[cmd];
  if (!run || !a || (['sheet', 'mix', 'finish'].includes(cmd) && !b)) {
    console.error('usage: showreel.mjs new <composition> [story|wide|feed|square] | time <composition> [--scene <name>] | sheet <composition> <out.jpg> [t1,t2] | mix <composition> <track> <lift seconds> | finish <raw.mp4> <out.mp4>');
    process.exit(2);
  }
  Promise.resolve().then(run).catch((e) => {
    console.error(`showreel: ${e.message}`);
    process.exit(1);
  });
}
