import { cleanBack } from './backs.js';
import { isValidSession } from './session.js';
import { emptyStats, isValidStats } from './stats.js';

const PREFIX = 'mobile-solitaire:';

// Checked field by field, so settings saved by an older version keep what they have.
const cleanSettings = (x) => ({
  drawCount: x?.drawCount === 3 ? 3 : 1,
  back: cleanBack(x?.back),
});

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
    loadSettings: () => cleanSettings(load('settings', () => true)),
    saveSettings: (settings) => save('settings', settings),
  };
}
