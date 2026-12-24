import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const SKILL = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILM_SKILL = join(SKILL, '..', 'jmr-generate-video');
const PRESET = join(SKILL, 'assets', 'paper-inserts');
const PAPER = join(PRESET, 'paper.sh');
const NOTES = [
  join(SKILL, 'references', 'paper-inserts.md'),
  join(SKILL, 'references', 'saas-explainer-motion.md'),
  join(FILM_SKILL, 'references', 'paper-inserts.md'),
];
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

const probe = (file) =>
  execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height,r_frame_rate', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();

const scratch = () => mkdtempSync(join(tmpdir(), 'paper-inserts-'));

test('the notes follow the plain-language rules', () => {
  for (const file of NOTES) {
    const text = readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /—/, `${file} has an em dash`);
    assert.doesNotMatch(text, /, and\b/, `${file} has a comma before "and"`);
  }
});

test('both skills link their notes', () => {
  const editing = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  assert.match(editing, /references\/paper-inserts\.md/);
  assert.match(editing, /references\/saas-explainer-motion\.md/);
  const film = readFileSync(join(FILM_SKILL, 'SKILL.md'), 'utf8');
  assert.match(film, /references\/paper-inserts\.md/);
  const filmNote = readFileSync(join(FILM_SKILL, 'references', 'paper-inserts.md'), 'utf8');
  assert.match(filmNote, /jmr-video-editing\/references\/paper-inserts\.md/);
});

test('the SaaS note covers the three patterns', () => {
  const text = readFileSync(join(SKILL, 'references', 'saas-explainer-motion.md'), 'utf8');
  assert.match(text, /## Step progress tracker/);
  assert.match(text, /## Scanner highlight bar over proof cards/);
  assert.match(text, /## Dark-to-light contrast flip/);
});

test('the insert loads nothing over the network and its length matches its timeline', () => {
  const html = readFileSync(join(PRESET, 'insert.html'), 'utf8');
  assert.doesNotMatch(html, /(src|href)="(https?:)?\/\//);
  assert.match(html, /data-composition-id="main"/);
  const cut = Number(html.match(/const CUT = ([\d.]+);/)[1]);
  const tail = Number(html.match(/const TAIL = ([\d.]+);/)[1]);
  const total = Number(html.match(/data-composition-id="main" data-start="0" data-duration="([\d.]+)"/)[1]);
  assert.equal(cut + tail, total);
  assert.match(html, new RegExp(`id="sheet"[^>]*data-duration="${cut}"`));
  assert.match(html, new RegExp(`id="next"[^>]*data-start="${cut}" data-duration="${tail}"`));
  assert.match(html, /mode: 'highlighter'/);
  assert.match(html, /CONFIG\.mode === 'highlighter'/);
});

test('paper.sh prints a frame, makes a blank sheet and joins clips', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, () => {
  const dir = scratch();
  try {
    const clip = join(dir, 'clip.mp4');
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=320x180:d=1:r=30', '-pix_fmt', 'yuv420p', clip]);
    execFileSync(PAPER, ['print', clip, join(dir, 'print.png'), '--at', '0.5', '--size', '270x480']);
    assert.equal(probe(join(dir, 'print.png')).split(',').slice(0, 2).join('x'), '270x480');
    execFileSync(PAPER, ['plain', join(dir, 'plain.png'), '--size', '270x480']);
    execFileSync(PAPER, ['print', clip, join(dir, 'sheet.png'), '--size', '270x480', '--sheet', join(dir, 'plain.png')]);
    assert.equal(probe(join(dir, 'sheet.png')).split(',').slice(0, 2).join('x'), '270x480');
    execFileSync(PAPER, ['join', join(dir, 'joined.mp4'), clip, clip, '--size', '270x480']);
    assert.equal(probe(join(dir, 'joined.mp4')), '270,480,24/1');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('paper.sh says how to use it when a command is wrong', () => {
  const result = spawnSync(PAPER, ['print'], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /usage: paper\.sh print/);
  const bad = spawnSync(PAPER, ['plain', 'x.png', '--size', 'big'], { encoding: 'utf8' });
  assert.match(bad.stderr, /--size must look like 1080x1920/);
});
