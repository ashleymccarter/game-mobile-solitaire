import { isValidState, isWon } from './engine.js';

export const HISTORY_LIMIT = 500;

export const newSession = (state) => ({ state, past: [], elapsed: 0, recorded: false });

export function apply(session, nextState) {
  if (!nextState) return session;
  const past = [...session.past, session.state].slice(-HISTORY_LIMIT);
  return { ...session, state: nextState, past };
}

export const canUndo = (session) => session.past.length > 0 && !isWon(session.state);

export function undo(session) {
  if (!canUndo(session)) return session;
  return { ...session, state: session.past.at(-1), past: session.past.slice(0, -1) };
}

export function addTime(session, ms) {
  if (!Number.isFinite(ms) || ms <= 0) return session;
  return { ...session, elapsed: session.elapsed + ms };
}

export function isValidSession(x) {
  try {
    return Boolean(x)
      && isValidState(x.state)
      && Array.isArray(x.past) && Array.from(x.past).every(isValidState)
      && Number.isFinite(x.elapsed) && x.elapsed >= 0
      && typeof x.recorded === 'boolean';
  } catch {
    return false;
  }
}
