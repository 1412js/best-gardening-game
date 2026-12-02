// Sunpatch Garden's rules and state, with no drawing and no browser in it. Twelve raised beds,
// a gardener who walks between them, three crops, soil that dries, weeds that spread, and a
// 28-day calendar. step() advances the simulation by one fixed slice and returns what happened
// as bit flags; interact() works the bed the gardener is standing over. Everything random comes
// from the injected seeded generator, so the same seed always grows the same garden.
//
// Nothing here allocates after createWorld returns: the beds, the player and the per-crop tables
// are built once, and every tick reuses them.
import {
  BED,
  CROPS,
  CROP_ORDER,
  DAY,
  FIELD,
  MOISTURE,
  PLAYER,
  STAGES,
  START_SEEDS,
  WEED,
} from './config.js';

// What step() and interact() report. One flag per thing that happened, so several can arrive
// in the same tick (a new day can also bring a weed, for instance).
export const EVENT_PLANT = 1;
export const EVENT_WATER = 2;
export const EVENT_CLEARED = 4;
export const EVENT_HARVEST = 8;
export const EVENT_NEW_DAY = 16;
export const EVENT_SEASON_END = 32;
export const EVENT_NO_SEEDS = 64;
export const EVENT_WEED = 128;

// A bed kept properly watered rewards a little extra when picked: a harvest taken while the soil
// is still above this moisture pays these extra coins, on top of the crop's own sell price. Both
// the coins and the score receive the same bonus, so the two totals stay in step.
const BONUS_MOISTURE = 60;
const BONUS_COINS = 3;

/** The season a given day belongs to; days past the last season clamp to its final entry. */
function seasonOf(day) {
  const index = Math.min(DAY.seasons.length - 1, Math.floor((day - 1) / DAY.daysPerSeason));
  return DAY.seasons[index];
}

export function createWorld(random) {
  // -------------------------------------------------------------------------
  // The beds, laid out once in row-major order, and the gardener.
  // -------------------------------------------------------------------------

  const beds = [];
  for (let row = 0; row < BED.rows; row += 1) {
    for (let column = 0; column < BED.columns; column += 1) {
      const x = BED.left + column * (BED.width + BED.gapX);
      const y = BED.top + row * (BED.height + BED.gapY);
      beds.push({
        index: beds.length,
        x,
        y,
        width: BED.width,
        height: BED.height,
        cx: x + BED.width / 2,
        cy: y + BED.height / 2,
        crop: null,
        stage: STAGES.seed,
        progress: 0,
        moisture: MOISTURE.start,
        weed: false,
      });
    }
  }

  const player = { x: beds[0].cx, y: beds[0].cy, radius: PLAYER.radius };

  const seeds = { tomato: 0, sunflower: 0, pumpkin: 0 };
  const harvested = { tomato: 0, sunflower: 0, pumpkin: 0 };

  const state = {
    beds,
    player,
    /** Index into `beds` of the bed the gardener is nearest to. */
    bedIndex: 0,
    /** Which crop the next planting will sow. */
    selectedSeed: CROP_ORDER[0],
    /** Seeds left in the satchel, per crop. */
    seeds,
    /** Crops picked so far, per crop. */
    harvested,
    coins: 0,
    score: 0,
    /** Harvests picked while the soil was still wet enough to earn the quality bonus. */
    bonusHarvests: 0,
    /** Coins earned from those quality bonuses, so the bonus is visible on its own. */
    bonusCoins: 0,
    day: 1,
    /** Seconds left in the current day. */
    dayTimer: DAY.seconds,
    season: DAY.seasons[0],
    /** True once the last day has ended: the run is over and the garden waits for reset(). */
    seasonEnded: false,
    /** The gardener carries a can; watering is always possible. */
    wateringCan: true,
    /** Seconds until the next weed tries to appear. */
    weedTimer: WEED.interval,
  };

  function reset() {
    for (let index = 0; index < CROP_ORDER.length; index += 1) {
      const crop = CROP_ORDER[index];
      seeds[crop] = START_SEEDS[crop];
      harvested[crop] = 0;
    }

    for (let index = 0; index < beds.length; index += 1) {
      const bed = beds[index];
      bed.crop = null;
      bed.stage = STAGES.seed;
      bed.progress = 0;
      bed.moisture = MOISTURE.start;
      bed.weed = false;
    }

    state.bedIndex = 0;
    state.selectedSeed = CROP_ORDER[0];
    state.coins = 0;
    state.score = 0;
    state.bonusHarvests = 0;
    state.bonusCoins = 0;
    state.day = 1;
    state.dayTimer = DAY.seconds;
    state.season = DAY.seasons[0];
    state.seasonEnded = false;
    state.wateringCan = true;
    state.weedTimer = WEED.interval;

    player.x = beds[0].cx;
    player.y = beds[0].cy;
  }

  // -------------------------------------------------------------------------
  // Helpers.
  // -------------------------------------------------------------------------

  /** The bed whose centre is closest to (x, y); ties go to the lower index. */
  function nearestBedIndex(x, y) {
    let bestIndex = 0;
    let bestDistance = Infinity;
    for (let index = 0; index < beds.length; index += 1) {
      const bed = beds[index];
      const dx = x - bed.cx;
      const dy = y - bed.cy;
      const distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    }
    return bestIndex;
  }

  /**
   * Give one random planted, weed-free bed a weed. Returns false when there is no such bed.
   * The choice is made by counting the candidates first, so no list is allocated.
   */
  function spawnWeed() {
    let candidates = 0;
    for (let index = 0; index < beds.length; index += 1) {
      if (beds[index].crop !== null && !beds[index].weed) candidates += 1;
    }
    if (candidates === 0) return false;

    let pick = Math.floor(random() * candidates);
    for (let index = 0; index < beds.length; index += 1) {
      const bed = beds[index];
      if (bed.crop === null || bed.weed) continue;
      if (pick === 0) {
        bed.weed = true;
        return true;
      }
      pick -= 1;
    }
    return false;
  }

  /** Gather a mature crop, or return false if the bed is not ready. */
  function harvest(bed) {
    if (bed.crop === null || bed.stage < STAGES.mature) return false;
    const crop = CROPS[bed.crop];
    // Well-watered soil earns a small quality bonus on top of the crop's sell price. The same
    // amount is added to coins and to score, so the HUD total and the final score never disagree.
    const bonus = bed.moisture > BONUS_MOISTURE ? BONUS_COINS : 0;
    state.coins += crop.sell + bonus;
    state.score += crop.sell + bonus;
    if (bonus > 0) {
      state.bonusHarvests += 1;
      state.bonusCoins += bonus;
    }
    state.harvested[bed.crop] += 1;
    bed.crop = null;
    bed.stage = STAGES.seed;
    bed.progress = 0;
    return true;
  }

  // -------------------------------------------------------------------------
  // One fixed step.
  // -------------------------------------------------------------------------

  /**
   * Advance the garden by `dt` seconds. `moveX` and `moveY` are -1, 0 or 1, the gardener's
   * walking direction; both are clamped, and diagonal walking is normalised so it is not faster.
   * The day clock, drying, growth and weeds all run on the same deterministic `dt`.
   */
  function step(dt, moveX = 0, moveY = 0) {
    if (!(dt > 0) || state.seasonEnded) return 0;

    let events = 0;

    // Walking. The gardener can roam the whole garden, not only the beds' centres.
    let dx = Number.isFinite(moveX) ? Math.max(-1, Math.min(1, moveX)) : 0;
    let dy = Number.isFinite(moveY) ? Math.max(-1, Math.min(1, moveY)) : 0;
    if (dx !== 0 && dy !== 0) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    player.x = Math.max(PLAYER.radius, Math.min(FIELD.width - PLAYER.radius, player.x + dx * PLAYER.speed * dt));
    player.y = Math.max(PLAYER.minY, Math.min(PLAYER.maxY, player.y + dy * PLAYER.speed * dt));
    state.bedIndex = nearestBedIndex(player.x, player.y);

    // The day clock. One rollover per step is plenty at a 1/60 s step.
    state.dayTimer -= dt;
    if (state.dayTimer <= 0) {
      if (state.day < DAY.daysPerYear) {
        state.day += 1;
        state.dayTimer += DAY.seconds;
        state.season = seasonOf(state.day);
        events |= EVENT_NEW_DAY;
      } else {
        state.dayTimer = 0;
        state.seasonEnded = true;
        return events | EVENT_SEASON_END;
      }
    }

    // Soil dries a little every second, planted or not.
    for (let index = 0; index < beds.length; index += 1) {
      const bed = beds[index];
      if (bed.moisture > 0) bed.moisture = Math.max(0, bed.moisture - MOISTURE.dryPerSecond * dt);
    }

    // Growth only while the soil is damp enough; a weed slows it down. A crop stops at maturity.
    for (let index = 0; index < beds.length; index += 1) {
      const bed = beds[index];
      if (bed.crop === null || bed.stage >= STAGES.mature) continue;
      if (bed.moisture <= MOISTURE.growthMin) continue;

      const crop = CROPS[bed.crop];
      bed.progress += dt * (bed.weed ? WEED.growthScale : 1);
      while (bed.stage < STAGES.mature && bed.progress >= crop.stageSeconds[bed.stage]) {
        bed.progress -= crop.stageSeconds[bed.stage];
        bed.stage += 1;
      }
      if (bed.stage >= STAGES.mature) bed.progress = 0;
    }

    // Weeds. The timer fires first, then a random planted bed is chosen.
    state.weedTimer -= dt;
    if (state.weedTimer <= 0) {
      state.weedTimer += WEED.interval + random() * WEED.jitter;
      if (spawnWeed()) events |= EVENT_WEED;
    }

    return events;
  }

  // -------------------------------------------------------------------------
  // Context action on the bed the gardener is standing over.
  // -------------------------------------------------------------------------

  /**
   * Work the current bed. Priority follows what a gardener sees: a weed is pulled first, a ripe
   * crop is picked, an empty bed is sown, and a thirsty planted bed is watered. Returns one
   * EVENT_* flag, or 0 when there is nothing to do.
   */
  function interact() {
    if (state.seasonEnded) return 0;
    const bed = beds[state.bedIndex];

    if (bed.weed) {
      bed.weed = false;
      return EVENT_CLEARED;
    }

    if (harvest(bed)) return EVENT_HARVEST;

    if (bed.crop === null) {
      const crop = state.selectedSeed;
      if (state.seeds[crop] <= 0) return EVENT_NO_SEEDS;
      state.seeds[crop] -= 1;
      bed.crop = crop;
      bed.stage = STAGES.seed;
      bed.progress = 0;
      return EVENT_PLANT;
    }

    if (bed.moisture <= MOISTURE.waterAt && state.wateringCan) {
      bed.moisture = Math.min(MOISTURE.max, bed.moisture + MOISTURE.waterAmount);
      return EVENT_WATER;
    }

    return 0;
  }

  /** Move the seed selection one crop forward (direction >= 0) or back. Returns the new crop. */
  function cycleSeed(direction = 1) {
    const delta = direction < 0 ? -1 : 1;
    let index = CROP_ORDER.indexOf(state.selectedSeed);
    if (index < 0) index = 0;
    index = (index + delta + CROP_ORDER.length) % CROP_ORDER.length;
    state.selectedSeed = CROP_ORDER[index];
    return state.selectedSeed;
  }

  reset();
  return { state, reset, step, interact, cycleSeed };
}
