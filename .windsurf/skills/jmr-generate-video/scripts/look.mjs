#!/usr/bin/env node
// Measures a rendered film for what a viewer sees and `hyperframes check` cannot:
// pictures that sit still, too few different pictures and an empty lower frame.
// It reads no taste. A pass means the film is not obviously static, and nothing more.
// It also writes the sheets a reviewer judges motion from: every cut at 10 fps and one
// frame per shot. Reviews of steady stills missed broken transitions and repeated layouts.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const FPS = 5;
const ANALYSIS_WIDTH = 90;
const WINDOW_SECONDS = 3;
const END_CARD_SECONDS = 4;
// Similarity ignores brightness and contrast, so a sparse dark film counts the same as a
// bright one and a slow push on a photo still counts as the same picture.
const SAME_PICTURE = 0.97;
const NEW_PICTURE = 0.7;
// Each film shape (references/film-shapes.md) has its own limits. A launch film was calibrated
// against HeyGen's films (1.2-1.7 s per picture, 0% still) and two rejected reels (4.5-4.9 s,
// 13-25% still). A walkthrough keeps one screen up while it acts, so it changes picture less
// often: the owner's approved walkthrough measured 5.0 s per picture, 0% still and 28% dark
// lower frame. No shape lets a picture freeze for more than 4 s.
export const SHAPES = {
  launch: { longestStillSeconds: 4, stillShare: 0.08, secondsPerNewPicture: 3, emptyLowerShare: 0.25 },
  walkthrough: { longestStillSeconds: 4, stillShare: 0.12, secondsPerNewPicture: 6, emptyLowerShare: 0.35 },
  story: { longestStillSeconds: 4, stillShare: 0.1, secondsPerNewPicture: 4, emptyLowerShare: 0.3 },
};
export const DEFAULT_SHAPE = 'launch';
export const LIMITS = SHAPES[DEFAULT_SHAPE];
const EMPTY_LOWER = { fromHeight: 0.7, maxLuma: 45, maxSpread: 9 };
// Neighbouring frames this different are a cut or the middle of a transition.
const CUT = 0.5;
export const SHEET = { cutFps: 10, framesEachSide: 4, cutsPerSheet: 6, minGapSeconds: 1, shotColumns: 6, tileWidth: 216 };

const normalise = (frame) => {
  let sum = 0;
  for (const value of frame) sum += value;
  const mean = sum / frame.length;
  const out = new Float32Array(frame.length);
  let energy = 0;
  for (let i = 0; i < frame.length; i += 1) {
    out[i] = frame[i] - mean;
    energy += out[i] ** 2;
  }
  const norm = Math.max(Math.sqrt(energy), 1);
  for (let i = 0; i < out.length; i += 1) out[i] /= norm;
  return out;
};

const similarity = (a, b) => {
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += a[i] * b[i];
  return total;
};

const isLowerEmpty = (frame, width, height) => {
  const lower = frame.subarray(Math.floor(height * EMPTY_LOWER.fromHeight) * width);
  let sum = 0;
  for (const value of lower) sum += value;
  const mean = sum / lower.length;
  let spread = 0;
  for (const value of lower) spread += (value - mean) ** 2;
  return mean <= EMPTY_LOWER.maxLuma && Math.sqrt(spread / lower.length) <= EMPTY_LOWER.maxSpread;
};

const measureStillness = (normalised) => {
  const gap = WINDOW_SECONDS * FPS;
  const counted = Math.max(0, normalised.length - gap - END_CARD_SECONDS * FPS);
  let stillWindows = 0;
  let run = 0;
  let longest = { windows: 0, start: 0 };
  for (let i = 0; i < counted; i += 1) {
    const still = similarity(normalised[i], normalised[i + gap]) > SAME_PICTURE;
    stillWindows += still ? 1 : 0;
    run = still ? run + 1 : 0;
    if (run > longest.windows) longest = { windows: run, start: i - run + 1 };
  }
  return {
    longestStillSeconds: longest.windows ? longest.windows / FPS + WINDOW_SECONDS : 0,
    longestStillAt: longest.start / FPS,
    stillShare: counted ? stillWindows / counted : 0,
  };
};

const countPictures = (normalised) => {
  const kept = [];
  for (let i = 0; i < normalised.length; i += FPS) {
    if (kept.every((picture) => similarity(picture, normalised[i]) < NEW_PICTURE)) kept.push(normalised[i]);
  }
  return kept.length;
};

// Cuts in seconds. A transition spans several changed frames, so changes closer than
// SHEET.minGapSeconds count as one cut, timed at the first.
export const findCuts = (normalised) => {
  const cuts = [];
  for (let i = 1; i < normalised.length; i += 1) {
    if (similarity(normalised[i - 1], normalised[i]) >= CUT) continue;
    const at = i / FPS;
    if (!cuts.length || at - cuts[cuts.length - 1] >= SHEET.minGapSeconds) cuts.push(at);
  }
  return cuts;
};

// The middle of each shot between cuts, in seconds, so the shot sheet shows every layout in order.
export const shotMiddles = (cuts, seconds) => {
  const edges = [0, ...cuts, seconds];
  const middles = [];
  for (let i = 1; i < edges.length; i += 1) {
    if (edges[i] - edges[i - 1] > 0) middles.push((edges[i - 1] + edges[i]) / 2);
  }
  return middles;
};

// Frame numbers at SHEET.cutFps around each cut, one row of the same length per cut.
export const cutFrames = (cuts, seconds) => {
  const last = Math.floor(seconds * SHEET.cutFps) - 1;
  const span = SHEET.framesEachSide * 2 + 1;
  return cuts.map((at) => {
    const first = Math.min(Math.max(Math.round(at * SHEET.cutFps) - SHEET.framesEachSide, 0), Math.max(last - span + 1, 0));
    return Array.from({ length: span }, (_, i) => Math.min(first + i, last));
  });
};

export const analyse = (frames, width, height) => {
  const seconds = frames.length / FPS;
  const normalised = frames.map(normalise);
  const pictures = countPictures(normalised);
  return {
    seconds,
    pictures,
    cuts: findCuts(normalised),
    secondsPerNewPicture: seconds / Math.max(pictures, 1),
    emptyLowerShare: height > width ? frames.filter((frame) => isLowerEmpty(frame, width, height)).length / frames.length : 0,
    ...measureStillness(normalised),
  };
};

export const problems = (result, shape = DEFAULT_SHAPE) => {
  const LIMITS = SHAPES[shape];
  if (!LIMITS) throw new Error(`unknown shape "${shape}". Use one of: ${Object.keys(SHAPES).join(', ')}.`);
  const found = [];
  if (result.longestStillSeconds > LIMITS.longestStillSeconds) {
    found.push(`the same picture sits for ${result.longestStillSeconds.toFixed(1)} s from ${result.longestStillAt.toFixed(1)} s. Change it or make it act within ${LIMITS.longestStillSeconds} s`);
  }
  if (result.stillShare > LIMITS.stillShare) {
    found.push(`${Math.round(result.stillShare * 100)}% of the film barely changes over ${WINDOW_SECONDS} s. Keep it under ${Math.round(LIMITS.stillShare * 100)}%`);
  }
  if (result.secondsPerNewPicture > LIMITS.secondsPerNewPicture) {
    found.push(`there are ${result.pictures} different pictures, one every ${result.secondsPerNewPicture.toFixed(1)} s. Build a new one at least every ${LIMITS.secondsPerNewPicture} s`);
  }
  if (result.emptyLowerShare > LIMITS.emptyLowerShare) {
    found.push(`the lower 30% of the frame is dark and empty for ${Math.round(result.emptyLowerShare * 100)}% of the film. Extend the world under the platform's buttons`);
  }
  return found;
};

const readFrames = (file) => {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  if (probe.status !== 0) throw new Error(`ffprobe could not read ${file}. Check the path and that ffmpeg is installed.`);
  const [sourceWidth, sourceHeight] = probe.stdout.trim().split(',').map(Number);
  const height = Math.round((ANALYSIS_WIDTH * sourceHeight) / sourceWidth / 2) * 2;
  const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `fps=${FPS},scale=${ANALYSIS_WIDTH}:${height},format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 31 - 1 });
  if (decode.status !== 0) throw new Error(`ffmpeg could not decode ${file}: ${String(decode.stderr).trim()}`);
  const size = ANALYSIS_WIDTH * height;
  const frames = [];
  for (let at = 0; at + size <= decode.stdout.length; at += size) frames.push(decode.stdout.subarray(at, at + size));
  return { frames, width: ANALYSIS_WIDTH, height };
};

// ffmpeg's select keeps each frame once, so tiles stay in order only when no number repeats.
const writeSheet = (file, fps, numbers, columns, out) => {
  const select = numbers.map((n) => `eq(n\\,${n})`).join('+');
  const rows = Math.ceil(numbers.length / columns);
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf',
    `fps=${fps},select='${select}',scale=${SHEET.tileWidth}:-2,tile=${columns}x${rows}:padding=4:color=white`,
    '-frames:v', '1', out]);
  if (run.status !== 0) throw new Error(`ffmpeg could not write ${out}: ${String(run.stderr).trim()}`);
};

export const writeSheets = (file, result, dir) => {
  mkdirSync(dir, { recursive: true });
  const written = [];
  const rows = cutFrames(result.cuts, result.seconds);
  for (let i = 0; i < rows.length; i += SHEET.cutsPerSheet) {
    const out = join(dir, `cuts-${String(i / SHEET.cutsPerSheet + 1).padStart(2, '0')}.jpg`);
    const numbers = rows.slice(i, i + SHEET.cutsPerSheet).flat();
    if (new Set(numbers).size !== numbers.length) continue;
    writeSheet(file, SHEET.cutFps, numbers, SHEET.framesEachSide * 2 + 1, out);
    written.push(out);
  }
  const shots = shotMiddles(result.cuts, result.seconds).map((at) => Math.min(Math.round(at * FPS), Math.round(result.seconds * FPS) - 1));
  if (new Set(shots).size === shots.length) {
    const out = join(dir, 'shots.jpg');
    writeSheet(file, FPS, shots, SHEET.shotColumns, out);
    written.push(out);
  }
  return written;
};

// The shape is the "- **Shape.** <name>" line at the top of SPEC.md, next to the video's
// composition folder, unless --shape names it.
export const readShape = (spec) => {
  const m = spec.match(/^\s*[-*]?\s*\**shape\**\.?\**\s*:?\s*\**\s*([a-z]+)/im);
  return m ? m[1].toLowerCase() : null;
};

const shapeFor = (file) => {
  const i = process.argv.indexOf('--shape');
  if (i > 0) return process.argv[i + 1];
  const spec = [join(dirname(file), 'composition', 'SPEC.md'), join(dirname(file), 'SPEC.md')].find(existsSync);
  return (spec && readShape(readFileSync(spec, 'utf8'))) || DEFAULT_SHAPE;
};

const main = () => {
  const file = process.argv[2];
  if (!file) {
    console.error('look needs a video file, for example <out>/video.mp4.');
    process.exit(2);
  }
  const { frames, width, height } = readFrames(file);
  const result = analyse(frames, width, height);
  const shape = shapeFor(file);
  if (!SHAPES[shape]) {
    console.error(`look: unknown shape "${shape}" in SPEC.md. Use one of: ${Object.keys(SHAPES).join(', ')}.`);
    process.exit(2);
  }
  console.log(`look: ${shape} film, ${result.seconds.toFixed(1)} s, ${result.pictures} different pictures (one every ${result.secondsPerNewPicture.toFixed(1)} s), longest still ${result.longestStillSeconds.toFixed(1)} s, still ${Math.round(result.stillShare * 100)}% of the film, lower frame empty ${Math.round(result.emptyLowerShare * 100)}%`);
  const sheets = writeSheets(file, result, join(dirname(file), 'qa', 'look'));
  console.log(`look: ${result.cuts.length} cuts. Review every sheet by eye: ${sheets.join(', ')}`);
  const found = problems(result, shape);
  for (const problem of found) console.log(`LOOK: ${problem}`);
  if (found.length) process.exit(1);
  console.log('look: nothing obviously static. This says nothing about taste, so still judge the frames against references/world-class.md and references/film-shapes.md.');
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
