// The screenshot scenes behind ?shot=start|play|end, staged on the real world rather than painted
// as a mock-up. Each scene sets the state the garden would have at that moment, then lets the
// simulation run a short while, so the frame is one the game itself could produce and the same seed
// always gives the same picture.
//
//   start  a fresh garden behind the title screen
//   play   mid-summer: twelve beds in mixed stages, one weedy, varied moisture, some takings
//   end    the run's last day, with the season closed and the final totals on the panel
import { CROPS, CROP_ORDER, DAY, STEP, STAGES } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Day 11 is the middle of Summer (days 8 to 14). */
const PLAY_DAY = 11;
const PLAY_STEPS = 90;

/**
 * The play scene's beds, one entry per bed in row-major order. `null` is bare soil; `progress` is
 * kept clear of the next stage so the short run below cannot promote a crop by accident.
 */
const PLAY_BEDS = [
  { crop: 'tomato', stage: STAGES.mature, moisture: 84 },
  { crop: 'sunflower', stage: STAGES.growing, progress: 3, moisture: 58 },
  { crop: 'pumpkin', stage: STAGES.sprout, moisture: 76 },
  { crop: 'tomato', stage: STAGES.seed, moisture: 92 },
  { crop: null, stage: STAGES.seed, moisture: 9 },
  { crop: 'sunflower', stage: STAGES.mature, moisture: 78 },
  { crop: 'pumpkin', stage: STAGES.growing, progress: 5, weed: true, moisture: 44 },
  { crop: 'tomato', stage: STAGES.growing, progress: 1.2, moisture: 27 },
  { crop: 'sunflower', stage: STAGES.seed, moisture: 64 },
  { crop: 'pumpkin', stage: STAGES.mature, moisture: 88 },
  { crop: 'tomato', stage: STAGES.sprout, moisture: 51 },
  { crop: null, stage: STAGES.seed, moisture: 22 },
];

const PLAY_SEEDS = { tomato: 12, sunflower: 8, pumpkin: 5 };
const PLAY_PICKED = { tomato: 14, sunflower: 7, pumpkin: 3 };

const END_BEDS = [
  { crop: 'pumpkin', stage: STAGES.mature, moisture: 70 },
  { crop: null, stage: STAGES.seed, moisture: 18 },
  { crop: 'sunflower', stage: STAGES.mature, moisture: 58 },
  { crop: null, stage: STAGES.seed, moisture: 34 },
  { crop: 'tomato', stage: STAGES.mature, moisture: 72 },
  { crop: null, stage: STAGES.seed, moisture: 12 },
  { crop: 'pumpkin', stage: STAGES.mature, moisture: 64 },
  { crop: null, stage: STAGES.seed, moisture: 41 },
  { crop: null, stage: STAGES.seed, moisture: 26 },
  { crop: 'sunflower', stage: STAGES.mature, moisture: 80 },
  { crop: null, stage: STAGES.seed, moisture: 22 },
  { crop: 'tomato', stage: STAGES.mature, moisture: 55 },
];

const END_PICKED = { tomato: 22, sunflower: 15, pumpkin: 9 };

/** Lay the plan over the world's beds, leaving any bed past the plan's end untouched. */
function plantBeds(state, plan) {
  for (let index = 0; index < plan.length && index < state.beds.length; index += 1) {
    const bed = state.beds[index];
    const spec = plan[index];
    bed.crop = spec.crop;
    bed.stage = spec.stage;
    bed.progress = spec.progress ?? 0;
    bed.moisture = spec.moisture;
    bed.weed = spec.weed === true;
  }
}

/** Set the per-crop harvest tally and the coins and score that follow from it; returns the coins. */
function setTakings(state, picked) {
  let coins = 0;
  for (let index = 0; index < CROP_ORDER.length; index += 1) {
    const crop = CROP_ORDER[index];
    const count = picked[crop] ?? 0;
    state.harvested[crop] = count;
    coins += count * CROPS[crop].sell;
  }
  state.coins = coins;
  state.score = coins;
  return coins;
}

function stageStart(world) {
  // A reset garden is exactly what the title should look out over. The gardener waits on the
  // grass below the plot, clear of the title panel.
  const state = world.state;
  state.player.x = 110;
  state.player.y = 620;
  state.bedIndex = -1;
  return { screen: SCREEN_TITLE, best: 0 };
}

function stagePlay(world) {
  const state = world.state;
  plantBeds(state, PLAY_BEDS);

  state.day = PLAY_DAY;
  state.dayTimer = 18;
  state.season = DAY.seasons[Math.floor((PLAY_DAY - 1) / DAY.daysPerSeason)];
  state.seasonEnded = false;
  state.selectedSeed = 'sunflower';

  for (let index = 0; index < CROP_ORDER.length; index += 1) {
    const crop = CROP_ORDER[index];
    state.seeds[crop] = PLAY_SEEDS[crop];
  }
  setTakings(state, PLAY_PICKED);

  // Stand on the grass below the last row, nearest to the sunflower seed bed.
  state.player.x = state.beds[8].cx;
  state.player.y = 616;
  state.bedIndex = 8;

  // Let a moment of real time pass: soil dries, crops grow a little, the day clock ticks.
  for (let step = 0; step < PLAY_STEPS; step += 1) {
    world.step(STEP, 0, 0);
  }

  return { screen: SCREEN_PLAY, best: 620 };
}

function stageEnd(world) {
  const state = world.state;
  plantBeds(state, END_BEDS);

  const coins = setTakings(state, END_PICKED);
  state.day = DAY.daysPerYear;
  state.dayTimer = 0;
  state.season = DAY.seasons[DAY.seasons.length - 1];
  state.seasonEnded = true;

  state.player.x = 110;
  state.player.y = 620;
  state.bedIndex = -1;

  return { screen: SCREEN_OVER, best: coins };
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return the
 * screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  if (name === 'play') return stagePlay(world);
  if (name === 'end') return stageEnd(world);
  return stageStart(world);
}
