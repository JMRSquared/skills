#!/usr/bin/env node
// Measures a finished film for what `hyperframes check` cannot see: it moves smoothly at 24 fps
// (no stepped or frozen shots), it is not lost in the dark, no picture freezes too long, the
// offer holds at the end and the sound sits at social loudness. It reads no taste. It also
// writes qa/look/board.jpg, one frame a second, for judging the film by eye.
//
//   look.mjs <video.mp4>
//
// Exit 0 when every measure passes, 1 when any misses, 2 on bad usage.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LIMITS = {
  fps: 24,
  // Share of moving moments where one frame of a pair repeats the other. Smooth motion scores
  // near 0; a 12 or 16 fps shot padded to 24 by repeating frames scores high and judders.
  twosShare: 0.35,
  // Mean brightness of the film (0-255) and the share of frames darker than DARK_LUMA.
  // Low-key light is welcome; a film the viewer cannot see is not.
  meanLuma: 55,
  darkShare: 0.2,
  // No picture freezes longer than this, apart from the offer at the end.
  longestHoldSeconds: 3.5,
  // The offer holds at least this long at the end.
  endHoldSeconds: 2,
  minSeconds: 6,
  maxSeconds: 60,
  loudness: [-15.5, -12.5],
  truePeak: -1,
};
const DARK_LUMA = 30;
// The first frame must already show something: its commonest colour may cover no more than this.
const EMPTY_OPENING = 0.975;
const GRAY_WIDTH = 96;
const COLOR_WIDTH = 64;
const COLOR_FPS = 2;
const HOLD_FPS = 4;
const SAME_DRAWING = 0.35;
const MOVING = 1.2;
const SAME_PICTURE = 0.97;
// Hold frames are averaged down by this factor first, so grain never counts as a new picture
// and a word landing always does.
const HOLD_SHRINK = 4;
const END_EXEMPT_SECONDS = 4;

const run = (args) => {
  const result = spawnSync(args[0], args.slice(1), { maxBuffer: 1 << 30 });
  if (result.status !== 0) throw new Error(`${args[0]} failed: ${result.stderr.toString().slice(-400)}`);
  return result;
};

const probe = (file) => {
  const out = run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,width,height,r_frame_rate:format=duration', '-of', 'json', file]).stdout.toString();
  const info = JSON.parse(out);
  const video = info.streams.find((s) => s.codec_type === 'video');
  const [num, den] = video.r_frame_rate.split('/').map(Number);
  return {
    width: video.width,
    height: video.height,
    fps: num / den,
    seconds: Number(info.format.duration),
    hasAudio: info.streams.some((s) => s.codec_type === 'audio'),
  };
};

const frames = (file, filter, bytesPerFrame) => {
  const raw = run(['ffmpeg', '-v', 'error', '-i', file, '-vf', filter, '-f', 'rawvideo', '-']).stdout;
  const list = [];
  for (let at = 0; at + bytesPerFrame <= raw.length; at += bytesPerFrame) list.push(raw.subarray(at, at + bytesPerFrame));
  return list;
};

export const meanDiff = (a, b) => {
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
  return total / a.length;
};

// diffs[i] is the change from frame i to frame i + 1. Pairs of neighbouring changes are
// read together: on twos, one of each pair is a repeat whatever the phase.
export const twosShare = (diffs) => {
  let moving = 0;
  let stepped = 0;
  for (let i = 0; i + 1 < diffs.length; i += 2) {
    const [a, b] = [diffs[i], diffs[i + 1]];
    if (Math.max(a, b) < MOVING) continue;
    moving += 1;
    if (Math.min(a, b) < SAME_DRAWING) stepped += 1;
  }
  return moving ? stepped / moving : 1;
};

export const luma = (rgb) => {
  let total = 0;
  for (let i = 0; i < rgb.length; i += 3) total += 0.2126 * rgb[i] + 0.7152 * rgb[i + 1] + 0.0722 * rgb[i + 2];
  return total / (rgb.length / 3);
};

// Colours counted in 8 levels a channel, so paper texture and anti-aliasing stay in one bin.
export const colourShares = (rgb) => {
  const bins = new Map();
  for (let i = 0; i < rgb.length; i += 3) {
    const key = ((rgb[i] >> 5) << 6) | ((rgb[i + 1] >> 5) << 3) | (rgb[i + 2] >> 5);
    bins.set(key, (bins.get(key) ?? 0) + 1);
  }
  const pixels = rgb.length / 3;
  return [...bins.values()].sort((a, b) => b - a).map((count) => count / pixels);
};

export const flatness = (rgb) => colourShares(rgb).slice(0, 6).reduce((sum, share) => sum + share, 0);

export const shrink = (frame, width, factor) => {
  const height = frame.length / width;
  const w = Math.floor(width / factor);
  const h = Math.floor(height / factor);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h * factor; y += 1) {
    for (let x = 0; x < w * factor; x += 1) out[Math.floor(y / factor) * w + Math.floor(x / factor)] += frame[y * width + x];
  }
  return out;
};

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

export const similarity = (a, b) => {
  const x = normalise(a);
  const y = normalise(b);
  let total = 0;
  for (let i = 0; i < x.length; i += 1) total += x[i] * y[i];
  // Two flat frames of one colour have no pattern to compare; call them the same picture.
  return Number.isFinite(total) && (x.some((v) => v) || y.some((v) => v)) ? total : 1;
};

// Longest run of samples (at HOLD_FPS) where the picture stays the same, outside the exempt end.
export const longestHold = (samples, fps, exemptSeconds) => {
  const counted = Math.max(0, samples.length - Math.round(exemptSeconds * fps));
  let run = 0;
  let longest = { seconds: 0, at: 0 };
  for (let i = 1; i < counted; i += 1) {
    run = similarity(samples[i - 1], samples[i]) > SAME_PICTURE ? run + 1 : 0;
    if (run / fps > longest.seconds) longest = { seconds: run / fps, at: (i - run) / fps };
  }
  return longest;
};

// How long the last picture has held, counted back from the final sample.
export const endHold = (samples, fps) => {
  const last = samples.at(-1);
  let i = samples.length - 2;
  while (i >= 0 && similarity(samples[i], last) > SAME_PICTURE) i -= 1;
  return (samples.length - 2 - i) / fps;
};

const loudness = (file) => {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 1 << 26 });
  const summary = result.stderr.toString().split('Summary:').at(-1);
  const integrated = summary.match(/I:\s+(-?[\d.]+) LUFS/);
  const peak = summary.match(/Peak:\s+(-?[\d.]+) dBFS/);
  return { lufs: integrated ? Number(integrated[1]) : null, peak: peak ? Number(peak[1]) : null };
};

export const problems = (m) => {
  const found = [];
  if (Math.round(m.fps) !== LIMITS.fps) found.push(`runs at ${m.fps} fps. Render with --fps ${LIMITS.fps} and run finish.`);
  if (m.twos > LIMITS.twosShare) found.push(`${Math.round(m.twos * 100)}% of moves repeat frames (allowed ${LIMITS.twosShare * 100}%), so motion judders. Make the shots at 24 fps (video.model wan5b) and run gpu conform again.`);
  if (m.meanLuma < LIMITS.meanLuma) found.push(`mean brightness is ${Math.round(m.meanLuma)} of 255 (need ${LIMITS.meanLuma}). Light the stills brighter: say where the light comes from in film.json "look".`);
  if (m.darkShare > LIMITS.darkShare) found.push(`${Math.round(m.darkShare * 100)}% of frames are near black (allowed ${LIMITS.darkShare * 100}%). Shorten the dark shots or light them.`);
  if (m.hold.seconds > LIMITS.longestHoldSeconds) found.push(`the picture freezes for ${m.hold.seconds.toFixed(1)} s from ${m.hold.at.toFixed(1)} s (allowed ${LIMITS.longestHoldSeconds}). Give that shot motion or cut sooner.`);
  if (m.endHold < LIMITS.endHoldSeconds) found.push(`the offer holds for ${m.endHold.toFixed(1)} s at the end (need ${LIMITS.endHoldSeconds}). Let the end card sit for the last bar.`);
  if (m.openingShare > EMPTY_OPENING) found.push(`the first frame is ${Math.round(m.openingShare * 100)}% one colour. Open on a picture.`);
  if (m.seconds < LIMITS.minSeconds || m.seconds > LIMITS.maxSeconds) found.push(`runs ${m.seconds.toFixed(1)} s (keep it between ${LIMITS.minSeconds} and ${LIMITS.maxSeconds}).`);
  if (!m.hasAudio) found.push('has no sound. Run sync, which writes the mix, and render again.');
  else {
    if (m.lufs === null || m.lufs < LIMITS.loudness[0] || m.lufs > LIMITS.loudness[1]) found.push(`sound is ${m.lufs} LUFS (keep it between ${LIMITS.loudness[0]} and ${LIMITS.loudness[1]}). Run sync again; it sets the level.`);
    if (m.peak !== null && m.peak > LIMITS.truePeak) found.push(`sound peaks at ${m.peak} dBFS (keep it at ${LIMITS.truePeak} or lower).`);
  }
  return found;
};

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

export const measure = (file) => {
  const info = probe(file);
  const grayHeight = Math.round((info.height / info.width) * GRAY_WIDTH / 2) * 2;
  const gray = frames(file, `scale=${GRAY_WIDTH}:${grayHeight}:flags=area,format=gray`, GRAY_WIDTH * grayHeight);
  const diffs = gray.slice(1).map((frame, i) => meanDiff(gray[i], frame));
  const holdSamples = gray
    .filter((_, i) => i % Math.max(1, Math.round(info.fps / HOLD_FPS)) === 0)
    .map((frame) => shrink(frame, GRAY_WIDTH, HOLD_SHRINK));
  const colorHeight = Math.round((info.height / info.width) * COLOR_WIDTH / 2) * 2;
  const color = frames(file, `fps=${COLOR_FPS},scale=${COLOR_WIDTH}:${colorHeight}:flags=area,format=rgb24`, COLOR_WIDTH * colorHeight * 3);
  const opening = frames(file, `select=eq(n\\,0),scale=${COLOR_WIDTH}:${colorHeight}:flags=area,format=rgb24`, COLOR_WIDTH * colorHeight * 3)[0];
  const lumas = color.map(luma);
  const sound = info.hasAudio ? loudness(file) : { lufs: null, peak: null };
  return {
    ...info,
    twos: twosShare(diffs),
    meanLuma: lumas.reduce((a, b) => a + b, 0) / Math.max(lumas.length, 1),
    darkShare: lumas.filter((value) => value < DARK_LUMA).length / Math.max(lumas.length, 1),
    hold: longestHold(holdSamples, HOLD_FPS, END_EXEMPT_SECONDS),
    endHold: endHold(holdSamples, HOLD_FPS),
    openingShare: opening ? colourShares(opening)[0] : 1,
    ...sound,
  };
};

const board = (file, seconds) => {
  const folder = join(dirname(file), 'qa', 'look');
  mkdirSync(folder, { recursive: true });
  const target = join(folder, 'board.jpg');
  const rows = Math.max(1, Math.ceil(seconds / 6));
  spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=1,scale=216:-2,tile=6x${rows}:padding=6:color=white`, '-frames:v', '1', '-q:v', '3', target]);
  return target;
};

const main = () => {
  const file = process.argv[2];
  if (!file || !existsSync(file)) {
    console.error('look needs a video file, for example <out>/video.mp4.');
    process.exit(2);
  }
  const m = measure(file);
  console.log(`look: ${m.width}x${m.height}, ${m.fps} fps, ${m.seconds.toFixed(1)} s`);
  console.log(`  repeated frames ${Math.round(m.twos * 100)}%, brightness ${Math.round(m.meanLuma)}, dark frames ${Math.round(m.darkShare * 100)}%`);
  console.log(`  longest hold ${m.hold.seconds.toFixed(1)} s, end hold ${m.endHold.toFixed(1)} s, sound ${m.lufs} LUFS peak ${m.peak} dBFS`);
  console.log(`  board: ${board(file, m.seconds)}`);
  const found = problems(m);
  for (const problem of found) console.log(`LOOK: ${problem}`);
  if (found.length) process.exit(1);
  console.log('look: every measure passes. Now judge the board by eye against references/cinema.md.');
};

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) main();
