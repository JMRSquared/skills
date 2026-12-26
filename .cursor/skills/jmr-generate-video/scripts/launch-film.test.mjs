import { test } from 'node:test';
import assert from 'node:assert/strict';
import { problems } from './launch-film.mjs';
import { schedule, holds, readTime } from '../assets/launch-film/schedule.mjs';

const cards = [90, 120, 150, 0].map((add, i) => ({ title: `Card ${i}`, add }));
const content = {
  brand: 'Brand', address: 'example.com', music: { bpm: 99 }, opener: 'Clear your desk',
  home: { label: 'Stands from', amount: 'R90', rows: Array(6).fill({}) },
  question: ['What if everything', 'had a place?'], pick: { taps: [1, 2, 3] },
  receipt: { bar: ['Paid online', 'R150'] }, total: { start: 0, finish: 360, cards },
};

test('scenes happen in order at any tempo', () => {
  for (const bpm of [70, 99, 140]) {
    const s = schedule({ ...content, music: { bpm } });
    const order = [s.opener, s.rise, s.scroll, s.leave, s.lineA, s.lineB, s.mark, s.name, s.white, ...s.taps, s.dive, s.receipt, s.receiptZoom, s.whip, s.spin, s.totalZoom, ...s.cards, s.drop, s.endMark, s.endName, s.end];
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `bpm ${bpm}`);
  }
});

test('the white cut lands on a beat', () => {
  const beats = schedule(content).white / (60 / 99);
  assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6);
});

test('every line is still long enough to read, and longer lines wait longer', () => {
  assert.deepEqual(problems(content, holds(content), schedule(content).end), []);
  assert.ok(readTime('one two three four five six') > readTime('one two'));
});

test('a short hold, a wrong sum and starter text are reported', () => {
  const bad = { ...content, brand: 'REPLACE', total: { ...content.total, finish: 400 } };
  const found = problems(bad, [{ text: 'Too quick', from: 1, to: 1.5 }], 30).join('\n');
  assert.match(found, /Too quick/);
  assert.match(found, /add up to 360/);
  assert.match(found, /REPLACE/);
});
