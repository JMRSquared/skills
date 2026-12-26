import { test } from 'node:test';
import assert from 'node:assert/strict';
import { problems } from './showreel.mjs';
import { schedule, holds, sceneRange, readTime, SCENES } from '../assets/showreel/schedule.mjs';

const content = {
  brand: 'Studio Nine',
  address: 'studionine.co',
  music: { bpm: 112 },
  opener: { number: '28', label: 'years of design', hourglass: true },
  statement: { lines: ['I design', 'identities'] },
  identity: {
    kicker: 'I design',
    heading: 'identities',
    sub: 'Logo & brand identity',
    items: [
      { year: '2026', name: 'Mixora', image: '', monogram: 'M' },
      { year: '2025', name: 'Kova', image: '', monogram: 'K' },
    ],
  },
  interfaces: { kicker: 'I design', heading: 'interfaces', sub: 'UI/UX design', ribbon: 'templates', cards: [] },
  idea: { kicker: 'I design', heading: 'ideas', sub: 'Graphic design', word: 'Pill', accentStyle: 'pill' },
  counter: { start: 0, finish: 256, suffix: '', label: 'projects' },
  end: { logo: '', theme: 'light' },
  rackFocus: { lines: ['Delivered.', 'Where to?'] },
  cardPick: { title: 'Choose a ride', cta: 'Confirm UberX', activeIndex: 0, rows: [{ name: 'UberX', meta: '2 min' }, { name: 'UberXL', meta: '4 min' }] },
};

test('showreel scenes happen in strict order at any tempo', () => {
  for (const bpm of [84, 112, 136]) {
    const s = schedule({ ...content, music: { bpm } });
    const order = [s.opener, s.openerRead, s.statement, s.statementRead, s.identity, ...s.identityItems, s.dark, s.interfacesRead, s.idea, s.ideaRead, s.counter, s.counterRead, s.endFlip, s.endRead, s.end];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `bpm ${bpm}`);
  }
});

test('the light-to-dark flip and end flip land on music beats', () => {
  const s = schedule(content);
  const beat = 60 / 112;
  assert.ok(Math.abs(s.dark / beat - Math.round(s.dark / beat)) < 1e-6);
  assert.ok(Math.abs(s.endFlip / beat - Math.round(s.endFlip / beat)) < 1e-6);
});

test('every line holds long enough to read and single-scene inserts slice cleanly', () => {
  const s = schedule(content);
  assert.deepEqual(problems(content, holds(content), s.end), []);
  assert.ok(readTime('one two three four five six') > readTime('one two'));
  for (const name of SCENES) {
    const r = sceneRange(content, name);
    assert.ok(r.duration >= 1.8, `${name} duration`);
    assert.deepEqual(problems(content, holds(content, name), r.duration, name), []);
  }
  assert.throws(() => sceneRange(content, 'missing'), /unknown scene/);
});

test('short holds, long runtimes and starter placeholders are reported', () => {
  const bad = { ...content, brand: 'REPLACE Studio' };
  const found = problems(bad, [{ text: 'Too fast', from: 1, to: 1.5 }], 45).join('\n');
  assert.match(found, /Too fast/);
  assert.match(found, /45\.0 s/);
  assert.match(found, /REPLACE/);
});
