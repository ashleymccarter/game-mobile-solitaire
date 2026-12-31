import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, draw } from '../site/js/engine.js';
import {
  HISTORY_LIMIT, newSession, apply, canUndo, undo, addTime, isValidSession,
} from '../site/js/session.js';

function freeze(x) {
  if (x && typeof x === 'object') Object.values(x).forEach(freeze);
  return Object.freeze(x);
}
const start = () => freeze(newSession(newGame(1, () => 0.5)));
const step = (session) => freeze(apply(session, draw(session.state)));

test('newSession', () => {
  const state = newGame(3);
  assert.deepEqual(newSession(state), { state, past: [], elapsed: 0, recorded: false });
});

test('apply pushes history and ignores null', () => {
  const a = start();
  const b = step(a);
  assert.deepEqual(b.past, [a.state]);
  assert.equal(b.state.moves, 1);
  assert.equal(apply(b, null), b);
});

test('undo restores the exact prior state and keeps elapsed', () => {
  const a = start();
  const b = freeze(addTime(step(a), 500));
  assert.ok(canUndo(b));
  const back = undo(b);
  assert.deepEqual(back.state, a.state);
  assert.deepEqual(back.past, []);
  assert.equal(back.elapsed, 500);
  assert.equal(canUndo(back), false);
  assert.equal(undo(a), a);
});

test('cannot undo a won game', () => {
  const foundations = [0, 1, 2, 3].map((s) => Array.from({ length: 13 }, (_, r) => s * 13 + r));
  const won = { ...start().state, stock: [], foundations };
  const session = freeze(apply(start(), won));
  assert.equal(canUndo(session), false);
  assert.equal(undo(session), session);
});

test('history is limited, dropping the oldest', () => {
  let session = start();
  for (let i = 0; i < HISTORY_LIMIT + 5; i++) session = apply(session, draw(session.state));
  assert.equal(HISTORY_LIMIT, 500);
  assert.equal(session.past.length, HISTORY_LIMIT);
  assert.equal(session.past[0].moves, 5);
});

test('addTime ignores bad values', () => {
  const a = start();
  for (const ms of [0, -5, NaN, Infinity, '10', undefined, null]) {
    assert.equal(addTime(a, ms), a);
  }
  assert.equal(addTime(a, 250).elapsed, 250);
});

test('isValidSession', () => {
  const good = step(start());
  assert.ok(isValidSession(good));
  assert.ok(isValidSession(JSON.parse(JSON.stringify(good))));
  const bad = [
    null, undefined, 1, 'x', [], {},
    { ...good, state: null },
    { ...good, past: null },
    { ...good, past: [null] },
    { ...good, past: [{ ...good.state, stock: [] }] },
    { ...good, past: new Array(1) },
    { ...good, elapsed: -1 },
    { ...good, elapsed: NaN },
    { ...good, elapsed: '0' },
    { ...good, recorded: 0 },
    { get state() { throw new Error('boom'); } },
  ];
  for (const value of bad) assert.equal(isValidSession(value), false);
});
