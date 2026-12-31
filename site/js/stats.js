const emptyBucket = () => ({
  played: 0, won: 0, streak: 0, bestStreak: 0, bestTime: null, fewestMoves: null,
});

export const emptyStats = () => ({ draw1: emptyBucket(), draw3: emptyBucket() });

const least = (best, value) => (best === null ? value : Math.min(best, value));

export function recordResult(stats, { drawCount, won, elapsed, moves }) {
  const key = drawCount === 3 ? 'draw3' : 'draw1';
  const old = stats[key];
  const bucket = { ...old, played: old.played + 1, streak: won ? old.streak + 1 : 0 };
  if (won) {
    bucket.won = old.won + 1;
    bucket.bestStreak = Math.max(old.bestStreak, bucket.streak);
    bucket.bestTime = least(old.bestTime, elapsed);
    bucket.fewestMoves = least(old.fewestMoves, moves);
  }
  return { ...stats, [key]: bucket };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;

function isValidBucket(b) {
  return Boolean(b)
    && [b.played, b.won, b.streak, b.bestStreak].every(isCount)
    && b.won <= b.played && b.streak <= b.bestStreak
    && (b.bestTime === null || (Number.isFinite(b.bestTime) && b.bestTime >= 0))
    && (b.fewestMoves === null || isCount(b.fewestMoves));
}

export function isValidStats(x) {
  try {
    return Boolean(x) && isValidBucket(x.draw1) && isValidBucket(x.draw3);
  } catch {
    return false;
  }
}
