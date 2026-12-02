// Boot and the one loop. Input is read every frame, the garden advances in fixed STEP slices
// (several in a slow frame, none in a fast one) and the renderer paints what is there. The game
// runs title -> play -> season end, then back to a fresh garden on Enter or a click.
//
// ?seed=N fixes the garden's random stream. ?shot=start|play|end (usually with &seed=N) stages
// that scene instead of running the loop, paints it twice and sets window.__shotReady for the
// screenshot pass.
import { BEST_KEY, CROPS, CROP_ORDER, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  createWorld,
  EVENT_CLEARED,
  EVENT_HARVEST,
  EVENT_NEW_DAY,
  EVENT_NO_SEEDS,
  EVENT_PLANT,
  EVENT_SEASON_END,
  EVENT_WATER,
  EVENT_WEED,
} from './world.js';
import {
  ACTION_CONFIRM,
  ACTION_INTERACT,
  ACTION_SEED_NEXT,
  ACTION_SEED_PREV,
  createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear each screen change and each harvest.
  function announce(message) {
    if (status) status.textContent = message;
  }

  function seedLabel() {
    return CROPS[world.state.selectedSeed].label;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Spring, day 1 of 28. Walk with WASD or the arrows, then press Space to work the nearest bed.');
  }

  function finishSeason() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`The season is over. Score ${world.state.score}. Best ${best}. Press Enter to plant a new garden.`);
  }

  /** Work the bed the gardener is nearest to, and say what happened. */
  function workNearestBed() {
    const events = world.interact();
    if (events & EVENT_PLANT) {
      announce(`${seedLabel()} planted. ${world.state.seeds[world.state.selectedSeed]} seeds left.`);
    } else if (events & EVENT_HARVEST) {
      announce(`Harvested. ${world.state.coins} coins so far.`);
    } else if (events & EVENT_WATER) {
      announce('Watered the bed.');
    } else if (events & EVENT_CLEARED) {
      announce('Pulled a weed.');
    } else if (events & EVENT_NO_SEEDS) {
      announce(`Out of ${seedLabel().toLowerCase()} seeds. Pick another with 1, 2 or 3.`);
    }
  }

  /** A clicked bed: the gardener steps over to it and works it. */
  function workClickedBed(index) {
    const bed = world.state.beds[index];
    if (!bed) return;
    world.state.player.x = bed.cx;
    world.state.player.y = bed.cy;
    world.state.bedIndex = index;
    workNearestBed();
  }

  function chooseSeed(crop) {
    world.state.selectedSeed = crop;
    announce(`Seed: ${seedLabel()}.`);
  }

  function handleActions() {
    const pointer = input.takePointer();
    const actions = input.takeActions();
    const pick = input.takeSeedPick();

    if (screen === SCREEN_TITLE || screen === SCREEN_OVER) {
      if (pointer.any || (actions & ACTION_CONFIRM) !== 0) startGame();
      return;
    }

    if (pointer.any && pointer.bed >= 0) workClickedBed(pointer.bed);
    else if (actions & ACTION_INTERACT) workNearestBed();

    if (actions & ACTION_SEED_PREV) {
      world.cycleSeed(-1);
      announce(`Seed: ${seedLabel()}.`);
    }
    if (actions & ACTION_SEED_NEXT) {
      world.cycleSeed(1);
      announce(`Seed: ${seedLabel()}.`);
    }
    if (pick >= 0) chooseSeed(CROP_ORDER[pick]);
  }

  function stepOnce() {
    const events = world.step(STEP, input.moveX(), input.moveY());
    if (events & EVENT_SEASON_END) {
      finishSeason();
      return;
    }
    if (events & EVENT_NEW_DAY) {
      announce(`${world.state.season}, day ${world.state.day} of 28.`);
    } else if (events & EVENT_WEED) {
      announce('A weed has sprouted in one of the beds.');
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;

    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP) {
        accumulator -= STEP;
        stepOnce();
        if (screen !== SCREEN_PLAY) break;
      }
    } else {
      accumulator = 0;
    }

    renderer.draw(world.state, screen, best);
  }

  announce('Sunpatch Garden. Press Enter or click to begin.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
