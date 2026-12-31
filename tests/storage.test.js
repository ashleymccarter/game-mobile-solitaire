import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newGame, draw } from '../site/js/engine.js';
import { newSession, apply } from '../site/js/session.js';
import { emptyStats, recordResult } from '../site/js/stats.js';
import { DEFAULT_BACK } from '../site/js/backs.js';
import { createStorage } from '../site/js/storage.js';

function memory() {
  const data = new Map();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
  };
}

const defaults = (storage) => {
  assert.equal(storage.loadSession(), null);
  assert.deepEqual(storage.loadStats(), emptyStats());
  assert.deepEqual(storage.loadSettings(), { drawCount: 1, back: DEFAULT_BACK });
};

test('empty backend gives defaults', () => defaults(createStorage(memory())));

test('round trip with prefixed keys', () => {
  const backend = memory();
  const storage = createStorage(backend);
  const first = newSession(newGame(3));
  const session = apply(first, draw(first.state));
  const stats = recordResult(emptyStats(), { drawCount: 3, won: true, elapsed: 5, moves: 6 });
  storage.saveSession(session);
  storage.saveStats(stats);
  storage.saveSettings({ drawCount: 3, back: { pattern: 'dots', color: 'red' } });
  assert.deepEqual(storage.loadSession(), session);
  assert.deepEqual(storage.loadStats(), stats);
  assert.deepEqual(storage.loadSettings(), { drawCount: 3, back: { pattern: 'dots', color: 'red' } });
  assert.equal(backend.data.size, 3);
  assert.ok([...backend.data.keys()].every((k) => k.startsWith('mobile-solitaire:')));
});

test('garbage and wrongly shaped JSON give defaults', () => {
  for (const garbage of ['{', 'undefined', '', 'null', '42', '"x"', '[]', '{}', '{"drawCount":2}']) {
    defaults(createStorage({ getItem: () => garbage, setItem() {} }));
  }
});

test('survives a backend that throws or is missing', () => {
  const fail = () => { throw new Error('denied'); };
  for (const backend of [{ getItem: fail, setItem: fail }, null, undefined]) {
    const storage = createStorage(backend);
    defaults(storage);
    assert.doesNotThrow(() => {
      storage.saveSession(newSession(newGame(1)));
      storage.saveStats(emptyStats());
      storage.saveSettings({ drawCount: 1 });
    });
  }
});

test('settings from an older version, or partly invalid, keep their good parts', () => {
  const read = (value) => createStorage({ getItem: () => JSON.stringify(value) }).loadSettings();
  assert.deepEqual(read({ drawCount: 3 }), { drawCount: 3, back: DEFAULT_BACK });
  assert.deepEqual(read({ drawCount: 7, back: { pattern: 'nope', color: 'red' } }),
    { drawCount: 1, back: { ...DEFAULT_BACK, color: 'red' } });
});
