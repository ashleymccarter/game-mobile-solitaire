# Architecture

`site/` is served as-is (no build step, no dependencies). All URLs are relative
because GitHub Pages serves it from `/game-mobile-solitaire/`.

| File | Role | May touch DOM / browser APIs |
| --- | --- | --- |
| `site/js/engine.js` | Klondike rules. Pure functions. | no |
| `site/js/session.js` | Undo history, elapsed time. Pure functions. | no |
| `site/js/stats.js` | Statistics. Pure functions. | no |
| `site/js/storage.js` | Load/save with validation. Takes a Storage-like object. | only via argument |
| `site/js/backs.js` | Card back options. Artwork is in `style.css`. | no |
| `site/js/ui.js` | Rendering, input, dialogs. | yes |
| `site/sw.js` | Offline cache. | yes |

## engine.js

A card is an integer 0..51: `suit = Math.floor(c / 13)`, `rank = c % 13 + 1`.
Suits: 0 spades, 1 hearts, 2 clubs, 3 diamonds (odd = red).

State is plain JSON and is never mutated; functions return a new state, or
`null` when the action is illegal. The top of a pile is the END of its array.

    { drawCount: 1|3, moves: int, stock: int[], waste: int[],
      foundations: int[][4], tableau: { down: int[], up: int[] }[7] }

Pile ids are strings: `'stock'`, `'waste'`, `'f0'..'f3'`, `'t0'..'t6'`.

- `suitOf(c)`, `rankOf(c)`, `isRed(c)`
- `newGame(drawCount, rng = Math.random)`: Fisher-Yates shuffle and deal. `moves` is 0.
- `draw(state)`: turns up to `drawCount` cards from stock to waste, one at a
  time (the last card turned is the top of the waste). With an empty stock it
  recycles the waste so the same order comes round again (unlimited passes).
  Returns `null` if both are empty. Counts as one move.
- `canMove(state, from, count, to)`: boolean. Tolerates bad input (returns false).
  Sources: waste (count 1), foundation (count 1), tableau (the last `count` face-up cards).
  Targets: a foundation (count 1; any empty foundation takes any ace, then same
  suit ascending) or a tableau column (descending, alternating colors; an empty
  column takes only a king). `from === to` is false.
- `move(state, from, count, to)`: new state or `null`. If the source column
  has no face-up cards left, its top face-down card is turned up. Counts as one move.
- `bestMove(state, from, count)`: target pile id for tap-to-move, or `null`.
  Order: foundation; then a non-empty tableau column; then an empty column.
  Never moves cards off a foundation, and never moves an entire column with no
  face-down cards to an empty column (pointless).
- `isWon(state)`: 52 cards on foundations.
- `autoStep(state)`: next state of auto-complete: play a card to a foundation
  if any can go (lowest rank first, from tableau or waste), else `draw`, else `null`.
- `canAutoComplete(state)`: true if not won, no face-down tableau cards remain,
  and repeated `autoStep` reaches a win. Must terminate even when stuck (draw 3
  can cycle through the stock for ever).
- `isValidState(state)`: strict structural check for untrusted input, never
  throws: shape, drawCount, non-negative integer moves, every card 0..51 exactly
  once, foundations are single-suit ascending from the ace, face-up runs descend
  in alternating colors, and no column has face-down cards without a face-up one.

## session.js

A session is plain JSON: `{ state, past: State[], elapsed: ms, recorded: bool }`.
`recorded` means the result has already been added to the statistics.

- `HISTORY_LIMIT = 500`
- `newSession(state)`
- `apply(session, nextState)`: pushes the current state to `past` (dropping the
  oldest beyond the limit). Returns the same session if `nextState` is null.
- `canUndo(session)`: has history and the game is not won.
- `undo(session)`: previous state (its move count comes back too), same
  `elapsed`; returns the same session if it cannot undo.
- `addTime(session, ms)`: ignores non-finite or non-positive values.
- `isValidSession(x)`: never throws; validates every state in `past` too.

## stats.js

    { draw1: Bucket, draw3: Bucket }
    Bucket = { played, won, streak, bestStreak, bestTime: ms|null, fewestMoves: int|null }

- `emptyStats()`
- `recordResult(stats, { drawCount, won, elapsed, moves })`: new stats. A loss resets `streak`.
- `isValidStats(x)`: never throws.

## storage.js

- `createStorage(backend)`: backend is localStorage-like. Every method survives
  a backend that throws or holds corrupt data.
- `.loadSession()` → session or null; `.saveSession(session)`
- `.loadStats()` → stats, or empty stats; `.saveStats(stats)`
- `.loadSettings()` → `{ drawCount: 1|3, back: { pattern, color } }`,
  with a default for each missing or invalid part; `.saveSettings(settings)`

Keys are prefixed `mobile-solitaire:` since every site on a github.io account
shares one origin.
