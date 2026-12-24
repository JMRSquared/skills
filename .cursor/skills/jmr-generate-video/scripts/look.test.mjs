import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colourShares, endHold, flatness, LIMITS, longestHold, luma, problems, shrink, similarity, twosShare } from './look.mjs';

const seeded = (seed) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

const noise = (seed, length = 24 * 30) => {
  const random = seeded(seed);
  return Float32Array.from({ length }, () => random() * 255);
};

const solid = (r, g, b, pixels = 400) => Uint8Array.from({ length: pixels * 3 }, (_, i) => [r, g, b][i % 3]);

const passing = {
  fps: 24,
  twos: 0.05,
  meanLuma: 120,
  darkShare: 0.02,
  hold: { seconds: 2, at: 4 },
  endHold: 3,
  openingShare: 0.9,
  seconds: 20,
  hasAudio: true,
  lufs: -14,
  peak: -1.4,
};

test('a film that steps on twos scores near 1 and smooth motion near 0', () => {
  const twos = Array.from({ length: 48 }, (_, i) => (i % 2 ? 0 : 6));
  const smooth = Array.from({ length: 48 }, () => 3);
  assert.equal(twosShare(twos), 1);
  assert.equal(twosShare(smooth), 0);
});

test('stillness does not count against the twos share', () => {
  assert.equal(twosShare(Array.from({ length: 48 }, () => 0.1)), 1);
});

test('brightness and flat colour are read from pixels', () => {
  assert.ok(luma(solid(255, 255, 255)) > 250);
  assert.ok(luma(solid(10, 10, 10)) < 15);
  assert.equal(flatness(solid(240, 120, 80)), 1);
  const random = seeded(3);
  const photo = Uint8Array.from({ length: 1200 }, () => Math.floor(random() * 256));
  assert.ok(flatness(photo) < 0.2);
  assert.equal(colourShares(solid(240, 120, 80))[0], 1);
});

test('a hold is measured until the picture changes and the end is exempt', () => {
  const a = noise(1);
  const b = noise(2);
  const samples = [b, b, a, a, a, a, a, a, a, a, a, a];
  assert.equal(longestHold(samples, 4, 0).seconds, 9 / 4);
  assert.equal(longestHold(samples, 4, 2).seconds, 1 / 4);
  assert.equal(endHold(samples, 4), 9 / 4);
});

test('shrinking averages blocks so a small shake barely moves the picture', () => {
  const width = 96;
  const random = seeded(9);
  // A word block on a field, as look sees a 1080-wide frame at 96 wide. The boil moves it a
  // pixel or two at full size, which is a fraction of a pixel here: one pixel is the worst case.
  const word = (shift) => Uint8Array.from({ length: width * 120 }, (_, i) => {
    const x = (i % width) - shift;
    const y = Math.floor(i / width);
    return (x > 20 && x < 70 && y > 30 && y < 50 ? 30 : 235) + Math.floor(random() * 4);
  });
  const frame = word(0);
  const shaken = word(1);
  const changed = word(0).map((v, i) => (Math.floor(i / width) > 70 && Math.floor(i / width) < 90 && i % width > 20 && i % width < 70 ? 30 : v));
  assert.ok(similarity(shrink(frame, width, 4), shrink(changed, width, 4)) < 0.9);
  assert.ok(similarity(shrink(frame, width, 4), shrink(shaken, width, 4)) > 0.97);
  assert.equal(shrink(frame, width, 4).length, 24 * 30);
});

test('a smooth, well lit film has no problems', () => {
  assert.deepEqual(problems(passing), []);
});

test('the paper look and a film lost in the dark are both reported', () => {
  const paper = { ...passing, fps: 12, twos: 1 };
  const found = problems(paper).join('\n');
  assert.match(found, /12 fps/);
  assert.match(found, /repeat frames/);
  const dark = problems({ ...passing, meanLuma: 40, darkShare: 0.5 }).join('\n');
  assert.match(dark, /brightness/);
  assert.match(dark, /near black/);
});

test('a long hold, a short ending, an empty opening and loud sound are reported', () => {
  const found = problems({ ...passing, hold: { seconds: 5, at: 3 }, endHold: 0.5, openingShare: 0.99, peak: 0.4, lufs: -9 }).join('\n');
  assert.match(found, /freezes for 5.0 s/);
  assert.match(found, /offer holds for 0.5 s/);
  assert.match(found, /first frame/);
  assert.match(found, /peaks at 0.4/);
  assert.match(found, /-9 LUFS/);
  assert.ok(LIMITS.longestHoldSeconds < 5);
});
