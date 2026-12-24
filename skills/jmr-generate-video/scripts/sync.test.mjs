import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { matchIncompetech, tempoFits, tempoRange } from './music-find.mjs';

const here = fileURLToPath(new URL('.', import.meta.url));
const cache = process.env.JMR_VIDEO_CACHE ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'jmr-generate-video');
const python = join(cache, 'voice-venv', 'bin', 'python');
const hasVoiceEnv = existsSync(python)
  && spawnSync(python, ['-I', '-c', 'import librosa, pyloudnorm, soundfile'], { encoding: 'utf8' }).status === 0;
const skip = !hasVoiceEnv && 'the voice env is not built (run setup)';

const py = (code) => spawnSync(python, ['-I', '-W', 'ignore', '-c', `import sys; sys.path.insert(0, ${JSON.stringify(here)})\n${code}`], { encoding: 'utf8' });

test('half and double time count as the same feel', () => {
  assert.ok(tempoFits(120, [110, 135]));
  assert.ok(tempoFits(62, [110, 135]));
  assert.ok(!tempoFits(90, [110, 135]));
  assert.deepEqual(tempoRange({ music: { mood: 'calm' } }), [70, 100]);
  assert.deepEqual(tempoRange({ music: { bpm: [95, 105] } }), [95, 105]);
});

test('Incompetech pieces match on feel, keep the tempo and drop dark moods', () => {
  const pieces = [
    { title: 'Sunny Steps', filename: 'Sunny Steps.mp3', length: '00:02:30', bpm: '120', feel: 'Bright, Bouncy', description: 'happy ukulele', instruments: 'Ukulele' },
    { title: 'Slow Sun', filename: 'Slow Sun.mp3', length: '00:02:30', bpm: '90', feel: 'Bright, Calming', description: '', instruments: 'Piano' },
    { title: 'Bright Shadows', filename: 'Bright Shadows.mp3', length: '00:03:00', bpm: '120', feel: 'Dark, Bright', description: '', instruments: 'Synth' },
    { title: 'Bright Jingle', filename: 'Bright Jingle.mp3', length: '00:00:20', bpm: '120', feel: 'Bright', description: '', instruments: 'Bells' },
  ];
  const found = matchIncompetech(pieces, ['bright', 'ukulele'], [110, 135]);
  assert.deepEqual(found.map((t) => t.title), ['Sunny Steps']);
  assert.equal(found[0].license, 'by');
  assert.match(found[0].credit, /Kevin MacLeod \(incompetech\.com\)/);
  assert.match(found[0].url, /Sunny%20Steps\.mp3$/);
});

test('a take that misreads a word always loses to one that reads every word', { skip }, () => {
  const result = py(`
import voice
script = "Twenty rand each, at shop dot com. [chuckle]"
assert voice.tokens(script) == ["twenty", "rand", "each", "at", "shop", "dot", "com"], voice.tokens(script)
assert voice.distance(["two", "rand"], ["2", "rand"]) == 0
words = lambda text, step: [{"w": w, "start": i * step, "end": i * step + 0.25, "p": 0.9} for i, w in enumerate(text.split())]
right = voice.judge(words("Twenty rand each at shop dot com", 0.35), -0.4, script)
wrong = voice.judge(words("Twenty rand at shop dot com", 0.35), -0.1, script)
assert wrong > right + 50, (right, wrong)
`);
  assert.equal(result.status, 0, result.stderr);
});

test('lines start on beats, the track ending lands after the last line and the composition is retimed', { skip }, () => {
  const root = mkdtempSync(join(tmpdir(), 'sync-'));
  const voiceDir = join(root, 'composition', 'assets', 'voice');
  mkdirSync(voiceDir, { recursive: true });
  mkdirSync(join(root, 'music'));
  writeFileSync(join(root, 'composition', 'index.html'),
    '<div id="root" data-start="0" data-duration="20"><section id="hook" data-start="0" data-duration="4"></section>'
    + '<section id="offer" data-start="4" data-duration="16"></section><audio id="mix" data-start="0" data-duration="20"></audio></div>');
  writeFileSync(join(root, 'film.json'), JSON.stringify({
    music: { track: 'music/track.wav' },
    scenes: [{ id: 'hook', line: 'one two three' }, { id: 'offer', line: 'four five' }],
  }));
  writeFileSync(join(voiceDir, 'voice.json'), JSON.stringify({ lines: {
    hook: { text: 'one two three', file: 'line-hook.wav', seconds: 1.8, words: [{ w: 'one', start: 0, end: 0.4 }, { w: 'two', start: 0.6, end: 1 }, { w: 'three', start: 1.2, end: 1.7 }] },
    offer: { text: 'four five', file: 'line-offer.wav', seconds: 1.2, words: [{ w: 'four', start: 0, end: 0.5 }, { w: 'five', start: 0.6, end: 1.1 }] },
  } }));
  // A 120 bpm track: a low thump on every bar line, clicks on the other beats, then it stops at 40 s.
  const made = py(`
import numpy as np, soundfile as sf
rate = 48000
out = np.zeros(int(42 * rate))
t = np.arange(int(0.12 * rate)) / rate
for k in range(80):
    at = int(k * 0.5 * rate)
    tone = np.sin(2 * np.pi * (60 if k % 4 == 0 else 1200) * t) * np.exp(-t * 30) * (0.9 if k % 4 == 0 else 0.3)
    out[at:at + len(tone)] += tone
out += np.sin(2 * np.pi * 220 * np.arange(len(out)) / rate) * 0.05 * (np.arange(len(out)) < 40 * rate)
sf.write(${JSON.stringify(join(root, 'music', 'track.wav'))}, np.stack([out, out], 1), rate)
speech = lambda s: (np.sin(2 * np.pi * 180 * np.arange(int(s * rate)) / rate) * 0.3).astype(np.float32)
sf.write(${JSON.stringify(join(voiceDir, 'line-hook.wav'))}, speech(1.8), rate)
sf.write(${JSON.stringify(join(voiceDir, 'line-offer.wav'))}, speech(1.2), rate)
`);
  assert.equal(made.status, 0, made.stderr);

  const run = spawnSync(python, ['-I', '-W', 'ignore', join(here, 'sync.py'), root], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  const timing = JSON.parse(readFileSync(join(root, 'timing.json'), 'utf8'));
  const { hook, offer } = timing.scenes;
  assert.equal(hook.start, 0);
  const onBeat = (t) => timing.beats.some((b) => Math.abs(b - t) < 0.05);
  assert.ok(onBeat(offer.say), `offer starts on a beat: ${offer.say}`);
  assert.ok(offer.say >= hook.sayEnd + 0.3, 'a breath between lines');
  assert.ok(offer.start < offer.say, 'the picture leads the voice');
  assert.ok(timing.duration >= offer.sayEnd + 2 && timing.duration <= offer.sayEnd + 5.5, `end hold: ${timing.duration - offer.sayEnd}`);
  assert.equal(offer.words[1].w, 'five');
  assert.ok(Math.abs(offer.words[1].at - (offer.say + 0.6)) < 1 / 12);

  const html = readFileSync(join(root, 'composition', 'index.html'), 'utf8');
  assert.match(html, new RegExp(`id="root" data-start="0" data-duration="${timing.duration}"`));
  assert.match(html, new RegExp(`id="offer" data-start="${offer.start}"`));
  assert.match(readFileSync(join(root, 'composition', 'assets', 'timing.js'), 'utf8'), /^\/\/ Written by sync[\s\S]*window\.TIMING = \{/);

  const level = py(`
import soundfile as sf, pyloudnorm as pl
mix, rate = sf.read(${JSON.stringify(join(root, 'composition', 'assets', 'audio', 'mix.wav'))})
print(round(pl.Meter(rate).integrated_loudness(mix), 1), round(abs(mix).max(), 3))
`);
  const [lufs, peak] = level.stdout.trim().split(' ').map(Number);
  assert.ok(Math.abs(lufs + 14) < 1, `loudness ${lufs}`);
  assert.ok(peak <= 0.85, `peak ${peak}`);
});
