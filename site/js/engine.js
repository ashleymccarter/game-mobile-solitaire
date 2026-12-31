export const suitOf = (c) => Math.floor(c / 13);
export const rankOf = (c) => (c % 13) + 1;
export const isRed = (c) => suitOf(c) % 2 === 1;

const top = (pile) => pile[pile.length - 1];

export function newGame(drawCount, rng = Math.random) {
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const tableau = Array.from({ length: 7 }, (_, i) => ({
    down: deck.splice(0, i),
    up: deck.splice(0, 1),
  }));
  return { drawCount, moves: 0, stock: deck, waste: [], foundations: [[], [], [], []], tableau };
}

export function draw(state) {
  const stock = state.stock.slice();
  const waste = state.waste.slice();
  if (stock.length) {
    for (let i = 0; i < state.drawCount && stock.length; i++) waste.push(stock.pop());
  } else if (waste.length) {
    stock.push(...waste.reverse());
    waste.length = 0;
  } else {
    return null;
  }
  return { ...state, stock, waste, moves: state.moves + 1 };
}

function parsePile(id) {
  if (id === 'waste') return { type: 'waste' };
  const match = typeof id === 'string' && /^(?:f[0-3]|t[0-6])$/.exec(id);
  return match ? { type: id[0], index: Number(id[1]) } : null;
}

// The cards that would be lifted, bottom first, or null if they cannot be.
function liftable(state, from, count) {
  const source = parsePile(from);
  if (!source || !Number.isInteger(count) || count < 1) return null;
  if (source.type !== 't' && count !== 1) return null;
  const pile = source.type === 'waste' ? state.waste
    : source.type === 'f' ? state.foundations[source.index]
    : state.tableau[source.index].up;
  return count <= pile.length ? pile.slice(-count) : null;
}

export function canMove(state, from, count, to) {
  const cards = liftable(state, from, count);
  const target = parsePile(to);
  if (!cards || !target || from === to) return false;
  const card = cards[0];
  if (target.type === 'f') {
    if (count !== 1) return false;
    const under = top(state.foundations[target.index]);
    if (under === undefined) return rankOf(card) === 1;
    return suitOf(card) === suitOf(under) && rankOf(card) === rankOf(under) + 1;
  }
  if (target.type === 't') {
    const { down, up } = state.tableau[target.index];
    if (!up.length) return !down.length && rankOf(card) === 13;
    return isRed(card) !== isRed(top(up)) && rankOf(card) === rankOf(top(up)) - 1;
  }
  return false;
}

export function move(state, from, count, to) {
  if (!canMove(state, from, count, to)) return null;
  const next = {
    ...state,
    moves: state.moves + 1,
    waste: state.waste.slice(),
    foundations: state.foundations.map((pile) => pile.slice()),
    tableau: state.tableau.map(({ down, up }) => ({ down: down.slice(), up: up.slice() })),
  };
  const pileOf = (id) => {
    const { type, index } = parsePile(id);
    if (type === 'waste') return next.waste;
    return type === 'f' ? next.foundations[index] : next.tableau[index].up;
  };
  pileOf(to).push(...pileOf(from).splice(-count));
  for (const { down, up } of next.tableau) {
    if (!up.length && down.length) up.push(down.pop());
  }
  return next;
}

export function bestMove(state, from, count) {
  const source = parsePile(from);
  if (!source || source.type === 'f') return null;
  const legal = (to) => canMove(state, from, count, to);
  const foundation = ['f0', 'f1', 'f2', 'f3'].find(legal);
  if (foundation) return foundation;

  const columns = state.tableau.map((column, i) => ({ id: `t${i}`, empty: !column.up.length }));
  const occupied = columns.find(({ id, empty }) => !empty && legal(id));
  if (occupied) return occupied.id;

  const column = source.type === 't' ? state.tableau[source.index] : null;
  if (column && !column.down.length && count === column.up.length) return null;
  return columns.find(({ id, empty }) => empty && legal(id))?.id ?? null;
}

export const isWon = (state) => state.foundations.reduce((n, pile) => n + pile.length, 0) === 52;

export function autoStep(state) {
  const sources = ['waste', 't0', 't1', 't2', 't3', 't4', 't5', 't6']
    .map((from) => ({ from, card: liftable(state, from, 1)?.[0] }))
    .filter(({ card }) => card !== undefined)
    .sort((a, b) => rankOf(a.card) - rankOf(b.card));
  for (const { from } of sources) {
    for (const to of ['f0', 'f1', 'f2', 'f3']) {
      const next = move(state, from, 1, to);
      if (next) return next;
    }
  }
  return draw(state);
}

export function canAutoComplete(state) {
  if (isWon(state) || state.tableau.some((column) => column.down.length)) return false;
  // Stock/waste positions seen since the last card was played; a repeat means stuck.
  const seen = new Set();
  let current = state;
  while (current && !isWon(current)) {
    const next = autoStep(current);
    if (!next) return false;
    if (next.foundations === current.foundations) {
      const key = `${next.stock}|${next.waste}`;
      if (seen.has(key)) return false;
      seen.add(key);
    } else {
      seen.clear();
    }
    current = next;
  }
  return true;
}

export function isValidState(state) {
  try {
    if (!state || typeof state !== 'object') return false;
    const { drawCount, moves, stock, waste, foundations, tableau } = state;
    if (drawCount !== 1 && drawCount !== 3) return false;
    if (!Number.isInteger(moves) || moves < 0) return false;

    const seen = new Set();
    let total = 0;
    const isPile = (pile) => {
      if (!Array.isArray(pile)) return false;
      // Indexed loop so that holes in sparse arrays are rejected.
      for (let i = 0; i < pile.length; i++) {
        const card = pile[i];
        if (!Number.isInteger(card) || card < 0 || card > 51) return false;
        seen.add(card);
        total++;
      }
      return true;
    };

    if (!isPile(stock) || !isPile(waste)) return false;
    if (!Array.isArray(foundations) || foundations.length !== 4) return false;
    for (const pile of foundations) {
      if (!isPile(pile)) return false;
      if (pile.some((c, i) => rankOf(c) !== i + 1 || suitOf(c) !== suitOf(pile[0]))) return false;
    }
    if (!Array.isArray(tableau) || tableau.length !== 7) return false;
    for (const column of tableau) {
      if (!column || !isPile(column.down) || !isPile(column.up)) return false;
      const { down, up } = column;
      if (down.length && !up.length) return false;
      for (let i = 1; i < up.length; i++) {
        if (isRed(up[i]) === isRed(up[i - 1]) || rankOf(up[i]) !== rankOf(up[i - 1]) - 1) return false;
      }
    }
    return total === 52 && seen.size === 52;
  } catch {
    return false;
  }
}
