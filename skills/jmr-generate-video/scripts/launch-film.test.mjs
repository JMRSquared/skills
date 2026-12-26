import { test } from 'node:test';
import assert from 'node:assert/strict';
import { problems, voicePlan } from './launch-film.mjs';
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

const voiced = { ...content, voice: { lines: [
  { at: 'opener', offset: 0.2, text: 'Controllers, cables and a missing remote.' },
  { at: 'mark', text: 'Meet the new brand.' },
  { at: 'cards.1', text: 'Stands start at ninety rand.' },
] } };

test('voice lines start at their schedule moments and use recorded lengths', () => {
  const s = schedule(voiced);
  const { plan, problems: found } = voicePlan(voiced, s, { v1: 2.4 });
  assert.deepEqual(found, []);
  assert.equal(plan[0].start, s.opener + 0.2);
  assert.equal(plan[0].end, s.opener + 0.2 + 2.4);
  assert.equal(plan[1].start, s.mark);
  assert.equal(plan[2].start, s.cards[1]);
  assert.equal(plan[1].recorded, false);
});

test('overlapping lines, a line past the end and an unknown moment are reported', () => {
  const s = schedule(voiced);
  const late = { ...voiced, voice: { lines: [{ at: 'mark', text: 'One line here.' }, { at: 'mark', offset: 0.5, text: 'Too soon after.' }, { at: 'end', text: 'Past the end.' }] } };
  const found = voicePlan(late, s, { v1: 2, v2: 1, v3: 1 }).problems.join('\n');
  assert.match(found, /Too soon after/);
  assert.match(found, /Past the end/);
  assert.throws(() => voicePlan({ ...voiced, voice: { lines: [{ at: 'nowhere', text: 'x' }] } }, s), /not a moment/);
});

test('a film without a voice has no voice plan', () => {
  assert.deepEqual(voicePlan(content, schedule(content)), { plan: [], problems: [] });
});
