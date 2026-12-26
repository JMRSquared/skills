#!/usr/bin/env node
// launch-film.mjs new <composition> [story|wide]   copy the starter
// launch-film.mjs time <composition>               check the reading times and set the film's length
// launch-film.mjs sheet <composition> <out.jpg> [t1,t2,...]   draw moments of the film on one sheet
// launch-film.mjs voice <composition>              record content.voice's lines with the narrator (the folder above must hold composition/)
// launch-film.mjs mix <composition> <track> <lift>  cut the music so its lift (seconds into the track) lands on the white cut, and lay the voice over it
// launch-film.mjs finish <raw.mp4> <out.mp4>       fine grain against banding and a web-ready encode
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const STARTER = join(dirname(fileURLToPath(import.meta.url)), '../assets/launch-film');
const SIZES = { story: [1080, 1920], wide: [1920, 1080] };
const MIN_HOLD = 1.35;
const SHEET_BUDGET = 45000;
const WORDS_PER_SECOND = 2.6; // a narrator's pace, used before the lines are recorded
const VOICE_GAP = 0.25; // the shortest breath between two lines
const VOICE_LUFS = -16; // every line is brought to this level before mixing
const BED_GAIN = 0.36; // the music under the voice, after it is normalised
const SELF = dirname(fileURLToPath(import.meta.url));

const module = (dir, name) => import(pathToFileURL(join(dir, name)).href);

function create(dir, format = 'story') {
  if (!SIZES[format]) throw new Error('the format must be story (1080x1920) or wide (1920x1080).');
  if (existsSync(dir)) throw new Error(`${dir} already exists.`);
  cpSync(STARTER, dir, { recursive: true });
  const [w, h] = SIZES[format], file = join(dir, 'index.html');
  writeFileSync(file, readFileSync(file, 'utf8')
    .replace('width=1080, height=1920', `width=${w}, height=${h}`)
    .replace('width: 1080px; height: 1920px', `width: ${w}px; height: ${h}px`)
    .replace('data-width="1080" data-height="1920"', `data-width="${w}" data-height="${h}"`)
    .replace('width="1080" height="1920"', `width="${w}" height="${h}"`));
  console.log(`new: ${dir} (${format}, ${w}x${h}). Write content.mjs next.`);
}

const wordCount = (text) => text.trim().split(/\s+/).length;

/** Where each voice line starts and ends. `at` names a schedule moment ("mark", "cards.2"); `lengths` holds recorded seconds per line id. */
export function voicePlan(content, s, lengths = {}) {
  const lines = content.voice?.lines ?? [];
  const plan = lines.map((line, i) => {
    const [key, index] = line.at.split('.');
    const anchor = index === undefined ? s[key] : s[key]?.[Number(index)];
    if (typeof anchor !== 'number') throw new Error(`voice line ${i + 1} is at "${line.at}", which is not a moment in schedule.mjs.`);
    const id = `v${i + 1}`, start = anchor + (line.offset ?? 0);
    const seconds = lengths[id] ?? wordCount(line.text) / WORDS_PER_SECOND;
    return { id, text: line.text, start, end: start + seconds, recorded: id in lengths };
  });
  const found = [];
  plan.forEach((p, i) => {
    if (i && p.start < plan[i - 1].end + VOICE_GAP) found.push(`voice line "${p.text}" starts at ${p.start.toFixed(2)} s, before "${plan[i - 1].text}" has finished (${plan[i - 1].end.toFixed(2)} s). Move it later or shorten the line before it.`);
    if (p.end > s.end - 0.3) found.push(`voice line "${p.text}" ends at ${p.end.toFixed(2)} s, too close to the film's end at ${s.end.toFixed(2)} s.`);
  });
  const words = lines.reduce((n, l) => n + wordCount(l.text), 0);
  if (lines.length && (words < 15 || words > 50)) found.push(`the voice has ${words} words. Keep it between 15 and 50 so the film breathes.`);
  return { plan, problems: found };
}

const voiceLengths = (dir) => {
  const file = join(dir, 'assets/voice/voice.json');
  if (!existsSync(file)) return {};
  return Object.fromEntries(Object.entries(JSON.parse(readFileSync(file, 'utf8')).lines).map(([id, l]) => [id, l.seconds]));
};

/** Problems a viewer would notice: text that leaves too soon and sums that do not add up. */
export function problems(content, holds, end) {
  const found = [];
  for (const h of holds) if (h.to - h.from < MIN_HOLD) found.push(`"${h.text}" is still for only ${(h.to - h.from).toFixed(2)} s (at least ${MIN_HOLD} s).`);
  if (end > 40) found.push(`the film is ${end.toFixed(1)} s long. Cut words, rows or cards to bring it under 40 s.`);
  if (content.total.finish !== undefined) {
    const sum = content.total.start + content.total.cards.reduce((n, c) => n + (c.add ?? 0), 0);
    if (sum !== content.total.finish) found.push(`the cards add up to ${sum}, but total.finish is ${content.total.finish}.`);
  }
  if (JSON.stringify(content).includes('REPLACE')) found.push('content.mjs still has REPLACE text from the starter.');
  return found;
}

async function time(dir) {
  const { default: content } = await module(dir, 'content.mjs');
  const { schedule, holds } = await module(dir, 'schedule.mjs');
  const s = schedule(content), h = holds(content), bad = problems(content, h, s.end);
  for (const x of h) console.log(`${x.from.toFixed(2).padStart(6)} to ${x.to.toFixed(2).padStart(5)}  still ${(x.to - x.from).toFixed(2)} s  ${x.text.replace(/\n/g, ' ')}`);
  const file = join(dir, 'index.html');
  writeFileSync(file, readFileSync(file, 'utf8').replace(/data-duration="[\d.]+"/g, `data-duration="${s.end.toFixed(3)}"`));
  console.log(`length ${s.end.toFixed(2)} s. The white cut, where the music should lift, is at ${s.white.toFixed(3)} s.`);
  if (content.voice) {
    const v = voicePlan(content, s, voiceLengths(dir));
    for (const p of v.plan) console.log(`${p.start.toFixed(2).padStart(6)} to ${p.end.toFixed(2).padStart(5)}  voice${p.recorded ? '' : ' (estimated)'}  ${p.text}`);
    bad.push(...v.problems);
  }
  if (bad.length) { bad.forEach((b) => console.error(`FAIL ${b}`)); process.exitCode = 1; }
}

async function sheet(dir, out, list) {
  const { openPage } = await import('./page.mjs');
  const { default: content } = await module(dir, 'content.mjs');
  const { schedule } = await module(dir, 'schedule.mjs');
  const s = schedule(content), n = 24;
  const times = list ? list.split(',').map(Number) : Array.from({ length: n }, (_, i) => ((i + 0.5) / n) * s.end);
  // half size is four times faster and enough to judge framing and motion
  const html = readFileSync(join(dir, 'index.html'), 'utf8').replace(/((?:data-)?(?:width|height)=")(\d+)"/g, (_, a, v) => `${a}${v / 2}"`);
  const { page, close } = await openPage({ '/': dir }, { '/': ['text/html', html] }, 'window.__film', { width: 1000, height: 1000 });
  try {
    await page.evaluate((count) => {
      const c = document.getElementById('film'), w = c.width > c.height ? 480 : 300, h = Math.round((w * c.height) / c.width), cols = Math.min(count, c.width > c.height ? 4 : 6);
      const o = document.createElement('canvas'); o.width = cols * w; o.height = Math.ceil(count / cols) * h;
      const x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.font = '18px sans-serif';
      window.__sheet = { o, add(t, i) { window.__film.renderAt(t); const X = (i % cols) * w, Y = Math.floor(i / cols) * h; x.drawImage(c, X, Y, w, h); x.fillStyle = '#f0f'; x.fillText(t.toFixed(2), X + 6, Y + 20); x.getImageData(0, 0, 1, 1); } };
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
    console.log(`${out}: ${done} of ${times.length} moments, ${((Date.now() - began) / done / 1000).toFixed(2)} s each.${done < times.length ? ` Stopped at the ${SHEET_BUDGET / 1000} s limit: ask for the rest from ${times[done].toFixed(2)}.` : ''}`);
  } finally { await close(); }
}

async function voice(dir) {
  const { default: content } = await module(dir, 'content.mjs');
  if (!content.voice?.lines?.length) throw new Error('content.mjs has no voice.lines to record.');
  if (!dir.endsWith('/composition')) throw new Error('the composition folder must be called composition, inside the film\'s output folder, so the voice lands in composition/assets/voice.');
  const out = dirname(dir), { ref = 'narrator:kara', temperature = 0.7, name } = content.voice;
  writeFileSync(join(out, 'film.json'), JSON.stringify({
    voice: { name: name ?? ref, ref, temperature },
    scenes: content.voice.lines.map((l, i) => ({ id: `v${i + 1}`, line: l.text, ...(l.temperature ? { temperature: l.temperature } : {}) })),
  }, null, 2));
  execFileSync(join(SELF, 'jmr-generate-video.sh'), ['speak', out], { stdio: 'inherit' });
  console.log('voice: recorded. Run time again to see each line on the film, then mix.');
}

const lufs = (file) => {
  const log = spawnSync('ffmpeg', ['-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  return Number(log.trim().split('\n').reverse().find((l) => l.trim().startsWith('I:')).trim().split(/\s+/)[1]);
};

/** Lay the recorded lines over the music: each at the same level, the music dipping under them. */
function layVoice(dir, music, content, s) {
  const lengths = voiceLengths(dir);
  if (!Object.keys(lengths).length) throw new Error('content.mjs has a voice but nothing is recorded yet. Run: launch-film.mjs voice <composition>');
  const { plan, problems: bad } = voicePlan(content, s, lengths);
  if (bad.length) throw new Error(bad.join(' '));
  const recorded = JSON.parse(readFileSync(join(dir, 'assets/voice/voice.json'), 'utf8')).lines;
  const inputs = ['-i', music], parts = [];
  plan.forEach((p, i) => {
    const file = join(dir, 'assets/voice', recorded[p.id].file), ms = Math.round(p.start * 1000);
    inputs.push('-i', file);
    parts.push(`[${i + 1}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${(VOICE_LUFS - lufs(file)).toFixed(2)}dB,alimiter=limit=0.89,adelay=${ms}|${ms},apad[v${i + 1}]`);
  });
  const graph = [...parts,
    `${plan.map((_, i) => `[v${i + 1}]`).join('')}amix=inputs=${plan.length}:normalize=0:duration=longest,atrim=0:${s.end.toFixed(3)},asplit[key][vox]`,
    `[0:a]volume=${BED_GAIN}[bed]`,
    '[bed][key]sidechaincompress=threshold=0.08:ratio=2.5:attack=30:release=400[duck]',
    '[duck][vox]amix=inputs=2:normalize=0:duration=first,loudnorm=I=-14:TP=-1.5:LRA=9[out]'].join(';');
  const out = join(dir, 'assets/audio/mix.wav'), tmp = join(dir, 'assets/audio/mix.voice.wav');
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', '[out]', '-ar', '48000', '-ac', '2', '-t', s.end.toFixed(3), tmp], { stdio: 'inherit' });
  renameSync(tmp, out);
  for (const p of plan) console.log(`${p.start.toFixed(2).padStart(6)} to ${p.end.toFixed(2).padStart(5)}  ${p.text}`);
}

async function mix(dir, track, lift) {
  const { default: content } = await module(dir, 'content.mjs');
  const { schedule } = await module(dir, 'schedule.mjs');
  const s = schedule(content), from = Number(lift) - s.white;
  if (!(from >= 0)) throw new Error(`the lift must be at least ${s.white.toFixed(1)} s into the track, so the music can build up to it.`);
  const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', track], { encoding: 'utf8' }));
  if (from + s.end > length) throw new Error(`the track ends ${(from + s.end - length).toFixed(1)} s before the film does. Pick an earlier lift.`);
  const out = join(dir, 'assets/audio/mix.wav');
  mkdirSync(dirname(out), { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(s.end), '-i', track, '-af', `afade=t=in:d=0.3,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=${(s.end - 1.6).toFixed(3)}:d=1.6`, '-ar', '48000', '-ac', '2', out], { stdio: 'inherit' });
  if (content.voice?.lines?.length) layVoice(dir, out, content, s);
  console.log(`${out}: from ${from.toFixed(2)} s of the track, the lift is on the white cut at ${s.white.toFixed(2)} s.${content.voice?.lines?.length ? ' The voice is laid over it.' : ''}`);
}

function finish(raw, out) {
  const part = out.replace(/\.mp4$/, '') + '.part.mp4'; // renamed once complete, so a half-written film is never picked up
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', 'noise=alls=3:allf=t,format=yuv420p', '-c:v', 'libx264', '-crf', '18', '-maxrate', '14M', '-bufsize', '28M', '-preset', 'medium', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', part], { stdio: 'inherit' });
  renameSync(part, out);
  console.log(out);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b, c] = process.argv.slice(2);
  const run = { new: () => create(resolve(a), b), time: () => time(resolve(a)), voice: () => voice(resolve(a)), sheet: () => sheet(resolve(a), resolve(b), c), mix: () => mix(resolve(a), resolve(b), c), finish: () => finish(resolve(a), resolve(b)) }[cmd];
  if (!run || !a || (['sheet', 'mix', 'finish'].includes(cmd) && !b)) { console.error('usage: launch-film.mjs new <composition> [story|wide] | time <composition> | voice <composition> | sheet <composition> <out.jpg> [t1,t2] | mix <composition> <track> <lift seconds> | finish <raw.mp4> <out.mp4>'); process.exit(2); }
  Promise.resolve().then(run).catch((e) => { console.error(`launch-film: ${e.message}`); process.exit(1); });
}
