import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  suitOf, rankOf, isRed, newGame, draw, canMove, move, bestMove, isWon,
  autoStep, canAutoComplete, isValidState,
} from '../site/js/engine.js';
import { newSession, apply, undo, isValidSession } from '../site/js/session.js';

const [S, H, C, D] = [0, 1, 2, 3];
const card = (rank, suit) => suit * 13 + rank - 1;
const run = (suit, from, to) => Array.from({ length: to - from + 1 }, (_, i) => card(from + i, suit));

function freeze(x) {
  if (x && typeof x === 'object') Object.values(x).forEach(freeze);
  return Object.freeze(x);
}

// Partial deals are enough for move rules; unspecified piles are empty.
function build({ drawCount = 1, stock = [], waste = [], foundations = [], tableau = [] } = {}) {
  return freeze({
    drawCount,
    moves: 0,
    stock,
    waste,
    foundations: Array.from({ length: 4 }, (_, i) => foundations[i] ?? []),
    tableau: Array.from({ length: 7 }, (_, i) => ({ down: [], up: [], ...tableau[i] })),
  });
}

function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('card helpers', () => {
  assert.equal(suitOf(card(5, D)), D);
  assert.equal(rankOf(card(13, C)), 13);
  assert.deepEqual([S, H, C, D].map((s) => isRed(card(1, s))), [false, true, false, true]);
});

test('newGame deals a valid Klondike layout', () => {
  for (const drawCount of [1, 3]) {
    const s = newGame(drawCount, seeded(1));
    assert.equal(s.drawCount, drawCount);
    assert.equal(s.moves, 0);
    assert.equal(s.stock.length, 24);
    assert.deepEqual(s.waste, []);
    assert.deepEqual(s.foundations, [[], [], [], []]);
    assert.deepEqual(s.tableau.map((c) => c.down.length), [0, 1, 2, 3, 4, 5, 6]);
    assert.ok(s.tableau.every((c) => c.up.length === 1));
    assert.ok(isValidState(s));
  }
  assert.deepEqual(newGame(1, seeded(7)), newGame(1, seeded(7)));
  assert.notDeepEqual(newGame(1, seeded(7)), newGame(1, seeded(8)));
  assert.ok(isValidState(newGame(1)));
});

test('draw 1 turns one card', () => {
  const s = draw(build({ stock: [1, 2, 3] }));
  assert.deepEqual([s.stock, s.waste, s.moves], [[1, 2], [3], 1]);
});

test('draw 3 turns cards one at a time with a short last draw', () => {
  const a = draw(build({ drawCount: 3, stock: [1, 2, 3, 4, 5] }));
  assert.deepEqual([a.stock, a.waste], [[1, 2], [5, 4, 3]]);
  const b = draw(freeze(a));
  assert.deepEqual([b.stock, b.waste, b.moves], [[], [5, 4, 3, 2, 1], 2]);
});

test('recycling reproduces the same order and counts as a move', () => {
  for (const drawCount of [1, 3]) {
    const start = build({ drawCount, stock: [1, 2, 3, 4, 5] });
    let s = start;
    const firstPass = [];
    while (s.stock.length) {
      s = freeze(draw(s));
      firstPass.push(s.waste);
    }
    const recycled = freeze(draw(s));
    assert.deepEqual([recycled.stock, recycled.waste], [start.stock, []]);
    assert.equal(recycled.moves, s.moves + 1);
    s = recycled;
    for (const waste of firstPass) {
      s = draw(s);
      assert.deepEqual(s.waste, waste);
    }
  }
});

test('draw returns null when stock and waste are empty', () => {
  assert.equal(draw(build()), null);
});

test('waste to tableau and foundation', () => {
  const s = build({
    waste: [card(9, C), card(1, H)],
    tableau: [{ up: [card(2, S)] }, { up: [card(2, D)] }, { up: [card(3, S)] }],
  });
  assert.ok(canMove(s, 'waste', 1, 'f2'));
  assert.ok(canMove(s, 'waste', 1, 't0'));
  assert.ok(!canMove(s, 'waste', 1, 't1'), 'same colour');
  assert.ok(!canMove(s, 'waste', 1, 't2'), 'rank gap');
  assert.ok(!canMove(s, 'waste', 1, 't3'), 'non-king to empty column');
  assert.ok(!canMove(s, 'waste', 2, 't0'));
  const next = move(s, 'waste', 1, 't0');
  assert.deepEqual(next.tableau[0].up, [card(2, S), card(1, H)]);
  assert.deepEqual(next.waste, [card(9, C)]);
  assert.equal(next.moves, 1);
  assert.equal(move(s, 'waste', 1, 't1'), null);
});

test('foundations take same suit ascending, any ace on any empty one', () => {
  const s = build({
    waste: [card(3, H)],
    foundations: [[], run(H, 1, 2), run(D, 1, 2), run(H, 1, 1)],
    tableau: [{ up: [card(1, C)] }],
  });
  assert.ok(canMove(s, 'waste', 1, 'f1'));
  assert.ok(!canMove(s, 'waste', 1, 'f2'), 'wrong suit');
  assert.ok(!canMove(s, 'waste', 1, 'f3'), 'skips a rank');
  assert.ok(!canMove(s, 'waste', 1, 'f0'), 'empty needs an ace');
  assert.ok(canMove(s, 't0', 1, 'f0'));
  assert.ok(!canMove(s, 't0', 1, 'f1'), 'ace on occupied');
});

test('foundation source', () => {
  const s = build({
    foundations: [run(H, 1, 5), run(S, 1, 13)],
    tableau: [{ up: [card(6, S)] }, { up: [card(6, H)] }],
  });
  assert.ok(canMove(s, 'f0', 1, 't0'));
  assert.ok(!canMove(s, 'f0', 1, 't1'));
  assert.ok(canMove(s, 'f1', 1, 't2'), 'king to empty column');
  assert.ok(!canMove(s, 'f0', 1, 't2'));
  assert.ok(!canMove(s, 'f0', 1, 'f2'));
  assert.ok(!canMove(s, 'f0', 2, 't0'));
  assert.ok(!canMove(s, 'f3', 1, 't0'), 'empty source');
  const next = move(s, 'f0', 1, 't0');
  assert.deepEqual(next.foundations[0], run(H, 1, 4));
  assert.deepEqual(next.tableau[0].up, [card(6, S), card(5, H)]);
});

test('tableau source moves runs and turns up the next card', () => {
  const s = build({
    tableau: [
      { down: [card(2, C), card(9, D)], up: [card(8, S), card(7, H), card(6, C)] },
      { up: [card(9, H)] },
      { up: [card(8, D)] },
    ],
  });
  const next = move(s, 't0', 3, 't1');
  assert.deepEqual(next.tableau[1].up, [card(9, H), card(8, S), card(7, H), card(6, C)]);
  assert.deepEqual(next.tableau[0], { down: [card(2, C)], up: [card(9, D)] });
  assert.equal(next.moves, 1);

  assert.equal(move(s, 't0', 2, 't2'), null, '7H on 8D is the same colour');
  assert.ok(!canMove(s, 't0', 4, 't1'), 'face-down cards cannot move');
  assert.ok(!canMove(s, 't0', 1, 't0'), 'same pile');
  assert.ok(!canMove(s, 't0', 3, 't3'), 'non-king to empty column');
  assert.ok(!canMove(s, 't0', 2, 'f0'), 'several cards to a foundation');
  assert.ok(!canMove(s, 't5', 1, 't1'), 'empty source');
});

test('a partial run leaves the face-down cards alone', () => {
  const s = build({
    tableau: [{ down: [1], up: [card(8, S), card(7, H)] }, { up: [card(8, C)] }],
  });
  const next = move(s, 't0', 1, 't1');
  assert.deepEqual(next.tableau[0], { down: [1], up: [card(8, S)] });
});

test('tableau top card to foundation', () => {
  const s = build({ tableau: [{ down: [card(4, C)], up: [card(1, S)] }] });
  const next = move(s, 't0', 1, 'f0');
  assert.deepEqual(next.foundations[0], [card(1, S)]);
  assert.deepEqual(next.tableau[0], { down: [], up: [card(4, C)] });
});

test('canMove tolerates bad input', () => {
  const s = build({ waste: [card(1, S)] });
  for (const [from, count, to] of [
    ['stock', 1, 'f0'], ['waste', 1, 'stock'], ['waste', 1, 'waste'], ['x', 1, 'f0'],
    ['t7', 1, 'f0'], ['waste', 1, 'f4'], ['waste', 0, 'f0'], ['waste', -1, 'f0'],
    ['waste', 1.5, 'f0'], ['waste', '1', 'f0'], [null, 1, 'f0'], ['waste', 1, undefined],
  ]) {
    assert.equal(canMove(s, from, count, to), false, `${from} ${count} ${to}`);
    assert.equal(move(s, from, count, to), null);
  }
});

test('bestMove prefers foundation, then occupied column, then empty column', () => {
  const ace = build({ waste: [card(1, H)], tableau: [{ up: [card(2, S)] }] });
  assert.equal(bestMove(ace, 'waste', 1), 'f0');

  const two = build({
    waste: [card(2, H)],
    foundations: [[], run(H, 1, 1)],
    tableau: [{ up: [card(3, S)] }],
  });
  assert.equal(bestMove(two, 'waste', 1), 'f1');

  const king = build({ waste: [card(13, H)] });
  assert.equal(bestMove(king, 'waste', 1), 't0');

  const queen = build({ waste: [card(12, H)], tableau: [{}, {}, { up: [card(13, S)] }] });
  assert.equal(bestMove(queen, 'waste', 1), 't2');
  assert.equal(bestMove(build({ waste: [card(5, H)] }), 'waste', 1), null);
});

test('bestMove never takes cards off a foundation', () => {
  const s = build({ foundations: [run(H, 1, 5)], tableau: [{ up: [card(6, S)] }] });
  assert.equal(bestMove(s, 'f0', 1), null);
});

test('bestMove skips pointless whole-column moves to an empty column', () => {
  const s = build({ tableau: [{ up: [card(13, S), card(12, H)] }] });
  assert.equal(bestMove(s, 't0', 2), null);
  const covered = build({ tableau: [{ down: [1], up: [card(13, S), card(12, H)] }] });
  assert.equal(bestMove(covered, 't0', 2), 't1');
});

test('bestMove handles bad input', () => {
  assert.equal(bestMove(build(), 'nope', 1), null);
  assert.equal(bestMove(build(), 't0', 1), null);
});

test('isWon', () => {
  const full = [S, H, C, D].map((s) => run(s, 1, 13));
  assert.ok(isWon(build({ foundations: full })));
  assert.ok(!isWon(build({ foundations: [run(S, 1, 12), ...full.slice(1)] })));
});

test('autoStep plays the lowest rank first, then draws, then gives up', () => {
  const s = build({
    stock: [card(9, C)],
    waste: [card(3, H)],
    foundations: [run(H, 1, 2), run(S, 1, 1)],
    tableau: [{ up: [card(2, S)] }],
  });
  const a = autoStep(s);
  assert.deepEqual(a.foundations[1], run(S, 1, 2));
  const b = autoStep(freeze(a));
  assert.deepEqual(b.foundations[0], run(H, 1, 3));
  const c = autoStep(freeze(b));
  assert.deepEqual(c.waste, [card(9, C)]);
  assert.equal(autoStep(build()), null);
});

test('canAutoComplete with draw 1', () => {
  const s = build({
    foundations: [run(S, 1, 10), run(H, 1, 13), run(C, 1, 13), run(D, 1, 13)],
    stock: [card(13, S), card(12, S), card(11, S)].reverse(),
  });
  assert.ok(isValidState(s));
  assert.ok(canAutoComplete(s));
  let current = s;
  while (!isWon(current)) current = freeze(autoStep(current));
  assert.equal(autoStep(current), null);
  assert.ok(!canAutoComplete(current), 'already won');
});

test('canAutoComplete is false with face-down cards', () => {
  const s = build({ tableau: [{ down: [card(2, S)], up: [card(1, S)] }] });
  assert.ok(!canAutoComplete(s));
});

test('canAutoComplete terminates on a stuck draw 3 cycle', () => {
  const rest = [run(H, 1, 13), run(C, 1, 13), run(D, 1, 13)];
  // Drawn three at a time the king always ends up on top of the jack and queen.
  const layout = {
    foundations: [run(S, 1, 10), ...rest],
    stock: [card(13, S), card(12, S), card(11, S)],
  };
  const stuck = build({ ...layout, drawCount: 3 });
  assert.ok(isValidState(stuck));
  assert.ok(!canAutoComplete(stuck));
  assert.ok(canAutoComplete(build(layout)));
});

test('isValidState rejects corrupt input', () => {
  const good = newGame(1, seeded(3));
  const broken = (change) => {
    const copy = structuredClone(good);
    change(copy);
    return copy;
  };
  for (const value of [null, undefined, 0, 'state', [], {}]) {
    assert.equal(isValidState(value), false);
  }
  const cases = {
    drawCount: (s) => { s.drawCount = 2; },
    negativeMoves: (s) => { s.moves = -1; },
    fractionalMoves: (s) => { s.moves = 1.5; },
    stringMoves: (s) => { s.moves = '0'; },
    missingCard: (s) => { s.stock.pop(); },
    duplicateCard: (s) => { s.stock[0] = s.stock[1]; },
    extraCard: (s) => { s.stock.push(s.stock[0]); },
    outOfRange: (s) => { s.stock[0] = 52; },
    stringCard: (s) => { s.stock[0] = String(s.stock[0]); },
    hole: (s) => { delete s.stock[0]; },
    stockType: (s) => { s.stock = {}; },
    noWaste: (s) => { delete s.waste; },
    threeFoundations: (s) => { s.foundations.pop(); },
    foundationType: (s) => { s.foundations[0] = null; },
    sixColumns: (s) => { s.stock.push(...s.tableau.pop().up); },
    nullColumn: (s) => { s.tableau[0] = null; },
    noDown: (s) => { delete s.tableau[0].down; },
    downWithoutUp: (s) => { s.stock.push(s.tableau[1].up.pop()); },
  };
  for (const [name, change] of Object.entries(cases)) {
    assert.equal(isValidState(broken(change)), false, name);
  }
  const hostile = { get drawCount() { throw new Error('boom'); } };
  assert.equal(isValidState(hostile), false);
});

test('isValidState checks foundation and run order', () => {
  const deal = ({ foundation = [], up = [] }) => {
    const used = new Set([...foundation, ...up]);
    const stock = Array.from({ length: 52 }, (_, i) => i).filter((c) => !used.has(c));
    return build({ stock, foundations: [foundation], tableau: [{ up }] });
  };
  assert.ok(isValidState(deal({ foundation: run(H, 1, 3), up: [card(9, S), card(8, H)] })));
  assert.ok(!isValidState(deal({ foundation: [card(2, H)] })), 'not from the ace');
  assert.ok(!isValidState(deal({ foundation: [card(1, H), card(2, S)] })), 'mixed suits');
  assert.ok(!isValidState(deal({ foundation: [card(1, H), card(3, H)] })), 'gap');
  assert.ok(!isValidState(deal({ up: [card(9, S), card(8, C)] })), 'same colour');
  assert.ok(!isValidState(deal({ up: [card(9, S), card(7, H)] })), 'rank gap');
  assert.ok(!isValidState(deal({ up: [card(8, H), card(9, S)] })), 'ascending');
});

test('random legal playthroughs keep the state valid', () => {
  const rng = seeded(2024);
  const pick = (list) => list[Math.floor(rng() * list.length)];
  const piles = ['waste', 'f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6'];
  for (let game = 0; game < 300; game++) {
    let session = newSession(freeze(newGame(game % 2 ? 3 : 1, rng)));
    for (let step = 0; step < 150; step++) {
      const { state } = session;
      const actions = [];
      for (const from of piles) {
        const max = from[0] === 't' ? state.tableau[from[1]].up.length : 1;
        for (let count = 1; count <= max; count++) {
          for (const to of piles) {
            if (canMove(state, from, count, to)) actions.push(() => move(state, from, count, to));
          }
          const best = bestMove(state, from, count);
          if (best) assert.ok(canMove(state, from, count, best));
        }
      }
      if (state.stock.length || state.waste.length) actions.push(() => draw(state));
      if (!actions.length) break;
      if (session.past.length && rng() < 0.05) {
        session = undo(session);
      } else {
        const next = pick(actions)();
        assert.ok(next);
        assert.equal(next.moves, state.moves + 1);
        session = apply(session, freeze(next));
      }
      assert.ok(isValidState(session.state), `game ${game} step ${step}`);
    }
    assert.ok(isValidSession(session));
  }
});
