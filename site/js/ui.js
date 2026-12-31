import {
  suitOf, rankOf, isRed, newGame, draw, canMove, move, bestMove, isWon, autoStep, canAutoComplete,
} from './engine.js';
import { PATTERNS, COLORS } from './backs.js';
import { newSession, apply, undo, canUndo, addTime } from './session.js';
import { recordResult } from './stats.js';
import { createStorage } from './storage.js';

const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SUITS = ['spades', 'hearts', 'clubs', 'diamonds'];
const DRAG_THRESHOLD = 8;
const FINISH_STEP_MS = 90;
const LIFTED = 1000; // z-index offset for cards in motion

const $ = (id) => document.getElementById(id);
const board = $('board');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

// Merely reading window.localStorage throws when site data is blocked.
let backend = null;
try { backend = window.localStorage; } catch { /* play without saving */ }
const storage = createStorage(backend);

let settings = storage.loadSettings();
let session = storage.loadSession() ?? newSession(newGame(settings.drawCount));
let geo;             // sizes and slot positions
let places = [];     // card id -> { x, y, z, up, pile, count }
let gesture = null;  // the active touch
let finishing = false;

// ---------- Elements ----------

const cards = Array.from({ length: 52 }, (_, id) => {
  const el = document.createElement('div');
  el.className = `card ${isRed(id) ? 'red' : 'black'}`;
  const icon = `<use href="#s${suitOf(id)}"/>`;
  el.innerHTML = `<span class="rank">${RANKS[rankOf(id) - 1]}</span>`
    + `<svg class="pip">${icon}</svg><svg class="suit">${icon}</svg>`;
  el.setAttribute('role', 'img');
  return el;
});

const slots = {};
for (const pile of ['f0', 'f1', 'f2', 'f3', 'stock', 't0', 't1', 't2', 't3', 't4', 't5', 't6']) {
  const el = document.createElement('div');
  el.className = 'slot';
  if (pile[0] === 'f') el.textContent = 'A';
  slots[pile] = el;
}
board.append(...Object.values(slots), ...cards);

// ---------- Layout and rendering ----------

function measure() {
  const { clientWidth: width, clientHeight: height } = board;
  const gap = 4;
  // The height limit keeps cards sensible on tablets and desktop windows.
  const cw = Math.floor(Math.min((width - 8 - 6 * gap) / 7, height / 7.5));
  const ch = Math.floor(cw * 1.42);
  const left = (width - 7 * cw - 6 * gap) / 2;
  const colX = (i) => left + i * (cw + gap);
  const slotAt = { stock: { x: colX(6), y: 8 } };
  for (let i = 0; i < 4; i++) slotAt[`f${i}`] = { x: colX(i), y: 8 };
  for (let i = 0; i < 7; i++) slotAt[`t${i}`] = { x: colX(i), y: ch + 22 };
  geo = { cw, ch, height, slotAt, wasteX: colX(5), fan: (cw + gap) / 2 };

  board.style.setProperty('--cw', `${cw}px`);
  board.style.setProperty('--ch', `${ch}px`);
  for (const [pile, el] of Object.entries(slots)) {
    el.style.transform = `translate(${slotAt[pile].x}px, ${slotAt[pile].y}px)`;
  }
}

function computePlaces({ stock, waste, foundations, tableau }) {
  const { ch, height, slotAt, wasteX, fan } = geo;
  const out = [];

  stock.forEach((id, z) => { out[id] = { ...slotAt.stock, z, up: false, pile: 'stock', count: 0 }; });
  waste.forEach((id, z) => {
    const depth = waste.length - 1 - z;
    // Only the top waste card is playable; count 0 marks the others as inert.
    out[id] = { x: wasteX - Math.min(depth, 2) * fan, y: 8, z, up: true, pile: 'waste', count: depth ? 0 : 1 };
  });
  foundations.forEach((pile, i) => pile.forEach((id, z) => {
    out[id] = { ...slotAt[`f${i}`], z, up: true, pile: `f${i}`, count: z === pile.length - 1 ? 1 : 0 };
  }));
  tableau.forEach(({ down, up }, i) => {
    const { x, y } = slotAt[`t${i}`];
    let downStep = ch * 0.17;
    let upStep = ch * 0.42;
    const needed = down.length * downStep + Math.max(up.length - 1, 0) * upStep;
    const squeeze = Math.min(1, (height - y - ch - 6) / (needed || 1));
    downStep *= squeeze;
    upStep *= squeeze;
    down.forEach((id, z) => { out[id] = { x, y: y + z * downStep, z, up: false, pile: `t${i}`, count: 0 }; });
    up.forEach((id, k) => {
      out[id] = {
        x, y: y + down.length * downStep + k * upStep, z: down.length + k, up: true, pile: `t${i}`, count: up.length - k,
      };
    });
  });
  return out;
}

let settleTimer;
function render() {
  const { state } = session;
  const previous = places;
  places = computePlaces(state);

  places.forEach((p, id) => {
    const el = cards[id];
    const old = previous[id];
    const moved = old && (old.x !== p.x || old.y !== p.y);
    el.classList.toggle('up', p.up);
    el.classList.remove('dragging');
    el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    el.style.zIndex = p.z + (moved ? LIFTED : 0);
    el.setAttribute('aria-label', p.up ? `${RANKS[rankOf(id) - 1]} of ${SUITS[suitOf(id)]}` : 'Face-down card');
  });
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => places.forEach((p, id) => { cards[id].style.zIndex = p.z; }), 200);

  slots.stock.textContent = state.waste.length ? '↻' : '';
  $('mode').textContent = `Draw ${state.drawCount}`;
  $('moves').textContent = `${state.moves} ${state.moves === 1 ? 'move' : 'moves'}`;
  $('undo').disabled = finishing || !canUndo(session);
  for (const id of ['new', 'cards', 'stats']) $(id).disabled = finishing;
  const showFinish = !finishing && canAutoComplete(state);
  if ($('finish').hidden === showFinish) $('finish').hidden = !showFinish; // resizes the board, see observer
  renderTime();
}

function formatTime(ms) {
  const s = Math.floor(ms / 1000);
  const mm = String(Math.floor(s / 60) % 60);
  const ss = String(s % 60).padStart(2, '0');
  return s < 3600 ? `${mm}:${ss}` : `${Math.floor(s / 3600)}:${mm.padStart(2, '0')}:${ss}`;
}

function renderTime() {
  $('time').textContent = formatTime(session.elapsed);
}

// ---------- Playing ----------

/** Shows and saves `nextState`; returns false if it is null (an illegal action). */
function play(nextState) {
  if (!nextState) return false;
  tick();
  session = apply(session, nextState);
  const won = isWon(nextState);
  if (won) recordOutcome(true);
  storage.saveSession(session);
  render();
  if (won) celebrate();
  return true;
}

function recordOutcome(won) {
  if (session.recorded) return;
  const { state: { drawCount, moves }, elapsed } = session;
  storage.saveStats(recordResult(storage.loadStats(), { drawCount, won, elapsed, moves }));
  session = { ...session, recorded: true };
}

function changeSettings(changes) {
  settings = { ...settings, ...changes };
  storage.saveSettings(settings);
}

function startGame(drawCount) {
  if (session.state.moves > 0) recordOutcome(false);
  changeSettings({ drawCount });
  session = newSession(newGame(drawCount));
  storage.saveSession(session);
  render();
}

function finish() {
  if (finishing || !canAutoComplete(session.state)) return;
  finishing = true;
  const step = () => {
    const next = autoStep(session.state);
    finishing = Boolean(next) && !isWon(next);
    play(next);
    if (finishing) setTimeout(step, FINISH_STEP_MS);
  };
  step();
}

function celebrate() {
  if (!reducedMotion.matches) {
    cards.forEach((el, id) => {
      const { x, y } = places[id];
      const drift = (Math.random() - 0.5) * board.clientWidth;
      const from = `translate(${x}px, ${y}px)`;
      el.animate([
        { transform: from, easing: 'ease-out' },
        { transform: `translate(${x + drift / 2}px, ${y + 60}px) rotate(${drift / 2}deg)`, easing: 'ease-in' },
        { transform: `translate(${x + drift}px, ${geo.height + geo.ch}px) rotate(${drift}deg)` },
      ], { duration: 1100, delay: (12 - rankOf(id)) * 60 + 60, fill: 'backwards' });
    });
  }
  setTimeout(showWin, reducedMotion.matches ? 200 : 1300);
}

// ---------- Touch input ----------

// Hit-testing uses the logical layout, not DOM targets: on a quick second tap
// the card still flying off the stock would otherwise receive the tap.
function hitTest(x, y) {
  const inside = (p) => x >= p.x && x < p.x + geo.cw && y >= p.y && y < p.y + geo.ch;
  if (inside(geo.slotAt.stock)) return { pile: 'stock' };
  let best = null;
  places.forEach((p, id) => {
    if (inside(p) && (!best || p.z > best.z)) best = { ...p, id };
  });
  return best;
}

function boardPoint(event) {
  const rect = board.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

function cardsFrom({ pile, count }) {
  return places.flatMap((p, id) => (p.pile === pile && p.count > 0 && p.count <= count ? [id] : []));
}

board.addEventListener('pointerdown', (event) => {
  if (gesture || finishing || event.button !== 0 || isWon(session.state)) return;
  const point = boardPoint(event);
  const hit = hitTest(point.x, point.y);
  if (!hit || (hit.pile !== 'stock' && !hit.count)) return;
  board.setPointerCapture(event.pointerId);
  gesture = { pointerId: event.pointerId, start: point, hit, ids: null };
});

board.addEventListener('pointermove', (event) => {
  if (event.pointerId !== gesture?.pointerId || gesture.hit.pile === 'stock') return;
  const point = boardPoint(event);
  const dx = point.x - gesture.start.x;
  const dy = point.y - gesture.start.y;
  if (!gesture.ids) {
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    gesture.ids = cardsFrom(gesture.hit);
    gesture.ids.forEach((id) => cards[id].classList.add('dragging'));
  }
  for (const id of gesture.ids) {
    const p = places[id];
    cards[id].style.transform = `translate(${p.x + dx}px, ${p.y + dy}px)`;
    cards[id].style.zIndex = p.z + 2 * LIFTED;
  }
});

board.addEventListener('pointerup', (event) => {
  if (event.pointerId !== gesture?.pointerId) return;
  const { hit, ids, start } = gesture;
  gesture = null;
  const point = boardPoint(event);
  if (ids) {
    const to = dropTarget(hit, hit.x + point.x - start.x, hit.y + point.y - start.y);
    if (!to || !play(move(session.state, hit.pile, hit.count, to))) snapBack(ids);
  } else if (hit.pile === 'stock') {
    play(draw(session.state));
  } else {
    const to = bestMove(session.state, hit.pile, hit.count);
    if (!to || !play(move(session.state, hit.pile, hit.count, to))) refuse(hit);
  }
});

function cancelGesture() {
  if (gesture?.ids) snapBack(gesture.ids);
  gesture = null;
}
board.addEventListener('pointercancel', (event) => {
  if (event.pointerId === gesture?.pointerId) cancelGesture();
});

/** The legal pile that the dragged card, now at (x, y), overlaps most. */
function dropTarget({ pile, count }, x, y) {
  const { cw, ch, height, slotAt } = geo;
  let best = null;
  let bestArea = 0;
  for (const [to, slot] of Object.entries(slotAt)) {
    // A column accepts drops anywhere down to the bottom of the board.
    const slotHeight = to[0] === 't' ? height - slot.y : ch;
    const w = Math.min(x, slot.x) + cw - Math.max(x, slot.x);
    const h = Math.min(y + ch, slot.y + slotHeight) - Math.max(y, slot.y);
    const area = w > 0 && h > 0 ? w * h : 0;
    if (area > bestArea && canMove(session.state, pile, count, to)) {
      best = to;
      bestArea = area;
    }
  }
  return best;
}

function snapBack(ids) {
  render();
  ids.forEach((id) => { cards[id].style.zIndex = places[id].z + LIFTED; });
}

function refuse(hit) {
  for (const id of cardsFrom(hit)) {
    cards[id].classList.add('nope');
    cards[id].addEventListener('animationend', () => cards[id].classList.remove('nope'), { once: true });
  }
}

// ---------- Buttons and dialogs ----------

function openDialog(dialog, onClose) {
  if (document.querySelector('dialog[open]')) return;
  tick(); // time in dialogs is not counted
  dialog.returnValue = '';
  dialog.addEventListener('close', () => {
    lastTick = performance.now();
    onClose?.(dialog.returnValue);
  }, { once: true });
  dialog.showModal();
}

function showNewGame() {
  $('loss-note').hidden = session.state.moves === 0 || session.recorded;
  openDialog($('new-dialog'), (choice) => { if (choice) startGame(Number(choice)); });
}

function showStats() {
  const { draw1, draw3 } = storage.loadStats();
  const rows = [
    ['Games played', (b) => b.played],
    ['Games won', (b) => b.won],
    ['Win rate', (b) => (b.played ? `${Math.round((b.won / b.played) * 100)}%` : '–')],
    ['Current streak', (b) => b.streak],
    ['Best streak', (b) => b.bestStreak],
    ['Best time', (b) => (b.bestTime === null ? '–' : formatTime(b.bestTime))],
    ['Fewest moves', (b) => b.fewestMoves ?? '–'],
  ];
  $('stats-body').replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    for (const bucket of [draw1, draw3]) row.insertCell().textContent = value(bucket);
    return row;
  }));
  openDialog($('stats-dialog'));
}

function showBack() {
  // The dialog gets the current back too, so each pattern previews in the chosen color.
  for (const el of [board, $('cards-dialog')]) Object.assign(el.dataset, settings.back);
}

function buildBackPicker(fieldset, part, options) {
  for (const option of options) {
    const label = document.createElement('label');
    label.className = 'choice';
    label.dataset[part] = option;
    const input = document.createElement('input');
    Object.assign(input, { type: 'radio', name: part, value: option, ariaLabel: option });
    input.checked = settings.back[part] === option;
    input.addEventListener('change', () => {
      changeSettings({ back: { ...settings.back, [part]: option } });
      showBack();
    });
    label.append(input, document.createElement('span'));
    fieldset.append(label);
  }
}

function showWin() {
  if (!isWon(session.state)) return;
  $('win-text').textContent = `${formatTime(session.elapsed)}, ${session.state.moves} moves.`;
  openDialog($('win-dialog'), (choice) => { if (choice === 'new') startGame(session.state.drawCount); });
}

$('new').addEventListener('click', showNewGame);
$('stats').addEventListener('click', showStats);
$('cards').addEventListener('click', () => openDialog($('cards-dialog')));
$('finish').addEventListener('click', finish);
$('undo').addEventListener('click', () => {
  if (finishing) return;
  cancelGesture();
  session = undo(session);
  storage.saveSession(session);
  render();
});

// ---------- Clock ----------

let lastTick = performance.now();
let wasHidden = document.hidden;

/** Adds the time since the last tick, if the game was running meanwhile. */
function tick() {
  const now = performance.now();
  const running = session.past.length > 0 && !wasHidden && !isWon(session.state)
    && !document.querySelector('dialog[open]');
  if (running) session = addTime(session, now - lastTick);
  lastTick = now;
  renderTime();
}
setInterval(tick, 1000);

document.addEventListener('visibilitychange', () => {
  tick();
  wasHidden = document.hidden;
  if (document.hidden) {
    cancelGesture();
    storage.saveSession(session);
  }
});

// ---------- Start ----------

buildBackPicker($('patterns'), 'pattern', PATTERNS);
buildBackPicker($('colors'), 'color', COLORS);
showBack();

// Also fires once on observe(), which does the first render.
new ResizeObserver(() => {
  cancelGesture();
  measure();
  render();
}).observe(board);

storage.saveSession(session);
if (isWon(session.state)) showWin();

// Ask Chrome not to evict the saved game when the phone runs low on space.
navigator.storage?.persist?.().catch(() => {});
navigator.serviceWorker?.register('sw.js').catch((error) => console.warn('Offline mode unavailable:', error));
