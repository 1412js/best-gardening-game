// Sunpatch Garden: every tuning number and colour in one place. The garden is a fixed
// 1280x720 logical field; the renderer scales that to the window, so no rule below depends
// on the screen size. All times are in seconds and all speeds are in logical pixels per second.

export const FIELD = { width: 1280, height: 720, groundY: 664 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

// ---------------------------------------------------------------------------
// The garden: 4 columns by 3 rows of raised soil beds, centred in the field.
// ---------------------------------------------------------------------------

const BED_COLUMNS = 4;
const BED_ROWS = 3;
const BED_WIDTH = 224;
const BED_HEIGHT = 120;
const BED_GAP_X = 42;
const BED_GAP_Y = 26;
const BED_GRID_WIDTH = BED_COLUMNS * BED_WIDTH + (BED_COLUMNS - 1) * BED_GAP_X;
const BED_GRID_HEIGHT = BED_ROWS * BED_HEIGHT + (BED_ROWS - 1) * BED_GAP_Y;

export const BED = {
  columns: BED_COLUMNS,
  rows: BED_ROWS,
  count: BED_COLUMNS * BED_ROWS,
  width: BED_WIDTH,
  height: BED_HEIGHT,
  gapX: BED_GAP_X,
  gapY: BED_GAP_Y,
  left: Math.round((FIELD.width - BED_GRID_WIDTH) / 2),
  top: Math.round((FIELD.height - BED_GRID_HEIGHT) / 2),
};

/** The gardener is a small top-down figure; the nearest bed centre is the bed they work. */
export const PLAYER = {
  radius: 24,
  speed: 540,
  minY: 96,
  maxY: 640,
};

// ---------------------------------------------------------------------------
// Crops. Stage 0 is a seed, 1 a sprout, 2 a growing plant, 3 a mature crop.
// stageSeconds[n] is how long stage n takes in good soil with no weed.
// ---------------------------------------------------------------------------

export const STAGES = { seed: 0, sprout: 1, growing: 2, mature: 3 };

/** The order the seed satchel cycles through, and the order of every per-crop table. */
export const CROP_ORDER = ['tomato', 'sunflower', 'pumpkin'];

export const CROPS = {
  tomato: { label: 'Tomato', sell: 12, stageSeconds: [4, 5, 6] },
  sunflower: { label: 'Sunflower', sell: 20, stageSeconds: [7, 8, 9] },
  pumpkin: { label: 'Pumpkin', sell: 35, stageSeconds: [10, 12, 14] },
};

/** Seeds in the satchel when a new garden is planted: enough for several full beds of each crop. */
export const START_SEEDS = { tomato: 40, sunflower: 30, pumpkin: 20 };

// ---------------------------------------------------------------------------
// Soil, water and weeds.
// ---------------------------------------------------------------------------

export const MOISTURE = {
  max: 100,
  /** Every bed starts damp enough for a first crop. */
  start: 72,
  /** Below this, growth stops. */
  growthMin: 20,
  /** Interacting with a planted bed at or below this moisture waters it. */
  waterAt: 36,
  waterAmount: 58,
  /** Points lost every second, whether the bed is empty or planted. */
  dryPerSecond: 1.6,
};

export const WEED = {
  /** A weed appears somewhere in the garden every interval..interval+jitter seconds. */
  interval: 9,
  jitter: 8,
  /** Weeds throttle growth to this fraction of normal speed. */
  growthScale: 0.35,
};

// ---------------------------------------------------------------------------
// The calendar: 45-second days, seven days a season, four seasons a run.
// ---------------------------------------------------------------------------

export const DAY = {
  seconds: 45,
  daysPerSeason: 7,
  daysPerYear: 28,
  seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
};

// ---------------------------------------------------------------------------
// Look. Flat, warm colours; the renderer owns every shape.
// ---------------------------------------------------------------------------

export const PALETTE = {
  backdrop: '#18211a',
  grass: '#6fa84e',
  grassDark: '#5d9142',
  path: '#c9aa7e',
  soil: '#7b5638',
  soilDry: '#a98560',
  soilWet: '#4f3623',
  bed: '#8d6340',
  bedEdge: '#5a3c25',
  water: '#63c9ef',
  weed: '#87b23f',
  stem: '#4f8f3e',
  leaf: '#63a94c',
  cropTomato: '#e5533f',
  cropSunflower: '#f2c94c',
  cropPumpkin: '#ee8b2f',
  player: '#f4efe0',
  playerAccent: '#3f7d3a',
  hat: '#d9b26a',
  coin: '#f2c94c',
  panel: '#243020',
  text: '#f7f2e3',
  muted: '#aab79a',
  shadow: 'rgba(20, 30, 18, 0.22)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'sunpatch-garden.best';
