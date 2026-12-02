// Keyboard and pointer input. Held keys give the gardener a walking direction; one-shot presses
// (start or restart, work a bed, change seed) are queued as flags and taken once by the loop, so a
// press between two frames is never lost and never counted twice. A click on a bed queues that
// bed, letting the gardener work the garden directly with the mouse as well as the keyboard.
import { BED, FIELD } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_INTERACT = 2;
export const ACTION_SEED_PREV = 4;
export const ACTION_SEED_NEXT = 8;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const INTERACT = new Set(['Space', 'KeyE']);
const CONFIRM = new Set(['Enter']);
const PREV = new Set(['KeyQ']);
const NEXT = new Set(['KeyR']);
const DIGITS = new Map([
  ['Digit1', 0],
  ['Digit2', 1],
  ['Digit3', 2],
  ['Numpad1', 0],
  ['Numpad2', 1],
  ['Numpad3', 2],
]);

/**
 * The bed under a pointer event's client position, or -1. The canvas is letterboxed exactly as the
 * renderer letterboxes it, so the same fraction of the window maps to the same garden tile.
 */
function bedAt(target, clientX, clientY) {
  const rect = target.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return -1;
  const scale = Math.min(rect.width / FIELD.width, rect.height / FIELD.height);
  const originX = rect.left + (rect.width - FIELD.width * scale) / 2;
  const originY = rect.top + (rect.height - FIELD.height * scale) / 2;
  const x = (clientX - originX) / scale;
  const y = (clientY - originY) / scale;

  for (let index = 0; index < BED.count; index += 1) {
    const row = Math.floor(index / BED.columns);
    const column = index % BED.columns;
    const bedX = BED.left + column * (BED.width + BED.gapX);
    const bedY = BED.top + row * (BED.height + BED.gapY);
    if (x >= bedX - 6 && x <= bedX + BED.width + 6 && y >= bedY - 6 && y <= bedY + BED.height + 6) {
      return index;
    }
  }
  return -1;
}

/** Wire keyboard and pointer listeners to `target` (the canvas) and expose the frame-friendly view. */
export function createInput(target) {
  let left = false;
  let right = false;
  let up = false;
  let down = false;
  let actions = 0;
  let seedPick = -1;
  let clicked = false;
  let clickedBed = -1;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) left = true;
    else if (RIGHT.has(event.code)) right = true;
    else if (UP.has(event.code)) up = true;
    else if (DOWN.has(event.code)) down = true;
    else if (INTERACT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_INTERACT;
    } else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PREV.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SEED_PREV;
    } else if (NEXT.has(event.code)) {
      if (!event.repeat) actions |= ACTION_SEED_NEXT;
    } else if (DIGITS.has(event.code)) {
      if (!event.repeat) seedPick = DIGITS.get(event.code);
    } else return;
    event.preventDefault();
  });

  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) left = false;
    else if (RIGHT.has(event.code)) right = false;
    else if (UP.has(event.code)) up = false;
    else if (DOWN.has(event.code)) down = false;
  });

  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    left = false;
    right = false;
    up = false;
    down = false;
  });

  target.addEventListener('pointerdown', (event) => {
    clicked = true;
    clickedBed = bedAt(target, event.clientX, event.clientY);
    event.preventDefault();
  });

  return {
    /** -1 for left, 1 for right, 0 for neither or both. */
    moveX() {
      return (right ? 1 : 0) - (left ? 1 : 0);
    },
    /** -1 for up, 1 for down, 0 for neither or both. */
    moveY() {
      return (down ? 1 : 0) - (up ? 1 : 0);
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** The crop index chosen with 1, 2 or 3 since the last call, or -1. */
    takeSeedPick() {
      const picked = seedPick;
      seedPick = -1;
      return picked;
    },
    /** The click since the last call: whether one happened, and the bed it landed on (-1 for none). */
    takePointer() {
      const result = { any: clicked, bed: clickedBed };
      clicked = false;
      clickedBed = -1;
      return result;
    },
  };
}
