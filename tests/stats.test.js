import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyStats, recordResult, isValidStats } from '../site/js/stats.js';

function freeze(x) {
  if (x && typeof x === 'object') Object.values(x).forEach(freeze);
  return Object.freeze(x);
}
const record = (stats, result) =>
  freeze(recordResult(stats, { drawCount: 1, won: true, elapsed: 1000, moves: 100, ...result }));

test('emptyStats', () => {
  const bucket = { played: 0, won: 0, streak: 0, bestStreak: 0, bestTime: null, fewestMoves: null };
  assert.deepEqual(emptyStats(), { draw1: bucket, draw3: bucket });
  assert.notEqual(emptyStats().draw1, emptyStats().draw1);
});

test('wins build streaks and keep best time and moves', () => {
  let s = record(freeze(emptyStats()));
  s = record(s, { elapsed: 800, moves: 120 });
  s = record(s, { elapsed: 900, moves: 90 });
  assert.deepEqual(s.draw1, {
    played: 3, won: 3, streak: 3, bestStreak: 3, bestTime: 800, fewestMoves: 90,
  });
  assert.deepEqual(s.draw3, emptyStats().draw3);
});

test('a loss resets the streak only', () => {
  let s = record(freeze(emptyStats()));
  s = record(s, { won: false, elapsed: 1, moves: 1 });
  assert.deepEqual(s.draw1, {
    played: 2, won: 1, streak: 0, bestStreak: 1, bestTime: 1000, fewestMoves: 100,
  });
});

test('draw 3 has its own bucket', () => {
  const s = record(freeze(emptyStats()), { drawCount: 3 });
  assert.equal(s.draw3.won, 1);
  assert.equal(s.draw1.played, 0);
});

test('isValidStats', () => {
  assert.ok(isValidStats(emptyStats()));
  assert.ok(isValidStats(record(freeze(emptyStats()))));
  const withBucket = (change) => ({ ...emptyStats(), draw3: { ...emptyStats().draw3, ...change } });
  const bad = [
    null, undefined, 3, 'x', [], {},
    { draw1: emptyStats().draw1 },
    withBucket({ played: -1 }),
    withBucket({ played: 1.5 }),
    withBucket({ played: '1' }),
    withBucket({ won: 1 }),
    withBucket({ streak: 1 }),
    withBucket({ bestTime: -1 }),
    withBucket({ bestTime: undefined }),
    withBucket({ fewestMoves: 2.5 }),
    { get draw1() { throw new Error('boom'); } },
  ];
  for (const value of bad) assert.equal(isValidStats(value), false);
});
