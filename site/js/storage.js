import { isValidSession } from './session.js';
import { emptyStats, isValidStats } from './stats.js';

const PREFIX = 'mobile-solitaire:';

const isValidSettings = (x) => Boolean(x) && (x.drawCount === 1 || x.drawCount === 3);

export function createStorage(backend) {
  function load(name, isValid) {
    try {
      const value = JSON.parse(backend.getItem(PREFIX + name));
      return isValid(value) ? value : null;
    } catch {
      return null;
    }
  }

  // False when the write failed (quota, private mode); the game carries on regardless.
  function save(name, value) {
    try {
      backend.setItem(PREFIX + name, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  return {
    loadSession: () => load('session', isValidSession),
    saveSession: (session) => save('session', session),
    loadStats: () => load('stats', isValidStats) ?? emptyStats(),
    saveStats: (stats) => save('stats', stats),
    loadSettings: () => load('settings', isValidSettings) ?? { drawCount: 1 },
    saveSettings: (settings) => save('settings', settings),
  };
}
