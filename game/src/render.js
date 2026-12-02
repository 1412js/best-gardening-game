// Drawing only: the world's state and the current screen in, pixels out. The 1280x720 garden is
// scaled to fit the window and centred, the margin filled with the backdrop colour. Everything
// here is built from flat shapes and canvas text: soil beds whose colour darkens with moisture,
// crops drawn at each of their four stages, weeds, a gardener with a watering can, and a top HUD
// with the calendar, coins, the seed satchel and the harvest tally.
//
// The renderer reads the world and never writes it. Nothing here uses a clock or a random number,
// so the same state always paints the same frame; that is what keeps the screenshot scenes stable.
import {
  BED,
  CROPS,
  CROP_ORDER,
  DAY,
  FIELD,
  FONT,
  MOISTURE,
  PALETTE,
  STAGES,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_OVER = 'over';

const TAU = Math.PI * 2;
const HUD_HEIGHT = 104;

/** The four seasons, tinted with colours already in the palette. */
const SEASON_COLOURS = [PALETTE.leaf, PALETTE.coin, PALETTE.cropPumpkin, PALETTE.water];

/** Where the little daisies sit in the grass, clear of the beds and the HUD. */
const FLOWERS = [
  [52, 130], [1226, 122], [42, 620], [1244, 566],
  [88, 702], [1188, 700], [1092, 124], [176, 704],
];

const PANEL_BG = 'rgba(24, 33, 22, 0.93)';
const PANEL_EDGE = 'rgba(242, 201, 76, 0.42)';
const TRACK = 'rgba(255, 255, 255, 0.10)';

// ---------------------------------------------------------------------------
// Colour helpers: the palette holds the base colours, and these derive the few
// shades the shapes need without inventing a second palette.
// ---------------------------------------------------------------------------

function channels(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function clampByte(value) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function shade(hex, factor) {
  const [r, g, b] = channels(hex);
  return `rgb(${clampByte(r * factor)}, ${clampByte(g * factor)}, ${clampByte(b * factor)})`;
}

function mix(from, to, t) {
  return `rgb(${clampByte(from[0] + (to[0] - from[0]) * t)}, ${clampByte(from[1] + (to[1] - from[1]) * t)}, ${clampByte(from[2] + (to[2] - from[2]) * t)})`;
}

const SOIL_DRY = channels(PALETTE.soilDry);
const SOIL_WET = channels(PALETTE.soilWet);

const PLOT = shade(PALETTE.grass, 0.88);
const GRASS_STRIPE = 'rgba(93, 145, 66, 0.34)';
const SOIL_MOUND = shade(PALETTE.soil, 0.72);
const SEED_BROWN = '#3b2717';
const STEM_DARK = shade(PALETTE.stem, 0.78);
const TOMATO_DARK = shade(PALETTE.cropTomato, 0.74);
const SUNFLOWER_DARK = shade(PALETTE.cropSunflower, 0.72);
const PUMPKIN_DARK = shade(PALETTE.cropPumpkin, 0.7);
const HAT_DARK = shade(PALETTE.hat, 0.82);
const WATER_DARK = shade(PALETTE.water, 0.74);
const EYE = '#3a2c1d';

/**
 * Build the renderer for `canvas`. One instance owns the drawing context, the letterbox transform
 * and the small font cache; `draw(state, screen, best)` paints a complete frame.
 */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const fonts = new Map();

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(window.innerWidth * ratio));
    const height = Math.max(1, Math.round(window.innerHeight * ratio));
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function setFont(size, weight) {
    const key = `${weight}|${size}`;
    let font = fonts.get(key);
    if (font === undefined) {
      font = `${weight} ${size}px ${FONT}`;
      fonts.set(key, font);
    }
    ctx.font = font;
  }

  function text(value, x, y, size, colour, align = 'left', weight = 'normal') {
    setFont(size, weight);
    ctx.fillStyle = colour;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(value, x, y);
  }

  function roundRect(x, y, width, height, radius) {
    const r = Math.max(0, Math.min(radius, width / 2, height / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + width - r, y);
    ctx.arcTo(x + width, y, x + width, y + r, r);
    ctx.lineTo(x + width, y + height - r);
    ctx.arcTo(x + width, y + height, x + width - r, y + height, r);
    ctx.lineTo(x + r, y + height);
    ctx.arcTo(x, y + height, x, y + height - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();
  }

  function fillEllipse(x, y, rx, ry, rotation = 0) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rotation, 0, TAU);
    ctx.fill();
  }

  function strokeEllipse(x, y, rx, ry) {
    ctx.beginPath();
    ctx.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, 0, TAU);
    ctx.stroke();
  }

  function strokeLine(x1, y1, x2, y2, width, colour) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // -------------------------------------------------------------------------
  // The field, the plot and the beds.
  // -------------------------------------------------------------------------

  function drawDaisy(x, y) {
    ctx.fillStyle = 'rgba(247, 242, 227, 0.9)';
    for (let petal = 0; petal < 5; petal += 1) {
      const angle = (petal / 5) * TAU;
      fillEllipse(x + Math.cos(angle) * 5, y + Math.sin(angle) * 5, 3.4, 3.4);
    }
    ctx.fillStyle = PALETTE.coin;
    fillEllipse(x, y, 2.8, 2.8);
  }

  function drawField() {
    ctx.fillStyle = PALETTE.grass;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    ctx.fillStyle = GRASS_STRIPE;
    for (let x = 0; x < FIELD.width; x += 96) ctx.fillRect(x, 0, 44, FIELD.height);

    const gridWidth = BED.columns * BED.width + (BED.columns - 1) * BED.gapX;
    const gridHeight = BED.rows * BED.height + (BED.rows - 1) * BED.gapY;
    ctx.fillStyle = PLOT;
    roundRect(BED.left - 26, BED.top - 26, gridWidth + 52, gridHeight + 52, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90, 60, 37, 0.32)';
    ctx.lineWidth = 4;
    ctx.stroke();

    for (let index = 0; index < FLOWERS.length; index += 1) {
      drawDaisy(FLOWERS[index][0], FLOWERS[index][1]);
    }
  }

  function drawBed(bed, active, pulse) {
    const x = bed.x;
    const y = bed.y;
    const width = bed.width;
    const height = bed.height;

    ctx.fillStyle = PALETTE.shadow;
    roundRect(x + 5, y + 9, width, height, 16);
    ctx.fill();

    ctx.fillStyle = PALETTE.bedEdge;
    roundRect(x, y, width, height, 16);
    ctx.fill();

    ctx.fillStyle = PALETTE.bed;
    roundRect(x + 3, y + 3, width - 6, height - 6, 13);
    ctx.fill();

    const insetX = x + 12;
    const insetY = y + 12;
    const insetWidth = width - 24;
    const insetHeight = height - 24;
    const damp = Math.max(0, Math.min(1, bed.moisture / MOISTURE.max));
    ctx.fillStyle = mix(SOIL_DRY, SOIL_WET, damp);
    roundRect(insetX, insetY, insetWidth, insetHeight, 9);
    ctx.fill();

    // Furrows: three faint ridges so the soil reads as turned earth.
    ctx.strokeStyle = 'rgba(30, 18, 10, 0.11)';
    ctx.lineWidth = 2;
    for (let row = 1; row <= 3; row += 1) {
      const fy = insetY + (row * insetHeight) / 4;
      ctx.beginPath();
      ctx.moveTo(insetX + 16, fy);
      ctx.lineTo(insetX + insetWidth - 16, fy);
      ctx.stroke();
    }

    // Moisture bar along the bottom of the soil: blue when damp, orange when too dry to grow.
    const barWidth = insetWidth - 32;
    const barX = insetX + 16;
    const barY = insetY + insetHeight - 11;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
    roundRect(barX, barY, barWidth, 7, 3.5);
    ctx.fill();
    if (damp > 0) {
      ctx.fillStyle = bed.moisture < MOISTURE.growthMin ? PALETTE.cropPumpkin : PALETTE.water;
      roundRect(barX, barY, Math.max(7, barWidth * damp), 7, 3.5);
      ctx.fill();
    }

    if (bed.crop !== null && bed.stage >= STAGES.mature) drawRipeGlow(bed, pulse);
    if (bed.crop !== null) drawCrop(bed);
    if (bed.weed) drawWeeds(bed);

    if (active) {
      ctx.strokeStyle = PALETTE.coin;
      ctx.lineWidth = 3;
      roundRect(x - 3, y - 3, width + 6, height + 6, 18);
      ctx.stroke();
      // A small marker over the bed the gardener is working.
      ctx.fillStyle = PALETTE.coin;
      ctx.beginPath();
      ctx.moveTo(bed.cx - 7, y - 14);
      ctx.lineTo(bed.cx + 7, y - 14);
      ctx.lineTo(bed.cx, y - 5);
      ctx.closePath();
      ctx.fill();
    }
  }

  // -------------------------------------------------------------------------
  // Crops: seed, sprout, growing and mature, with a distinct shape per crop.
  // -------------------------------------------------------------------------

  /**
   * A gentle golden halo behind a ripe crop, so a bed that is ready to pick catches the eye.
   * `pulse` is the world's day clock, which ticks down every frame without a wall clock or a
   * random number, so the same state still paints the same frame.
   */
  function drawRipeGlow(bed, pulse) {
    const cx = bed.cx;
    const cy = bed.y + bed.height - 26 - 20;
    const wave = 0.5 + 0.5 * Math.sin(pulse * 2.4);
    const radius = 42 + wave * 8;
    const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, radius);
    glow.addColorStop(0, `rgba(255, 226, 122, ${0.30 + wave * 0.16})`);
    glow.addColorStop(0.55, `rgba(242, 201, 76, ${0.13 + wave * 0.10})`);
    glow.addColorStop(1, 'rgba(242, 201, 76, 0)');
    ctx.fillStyle = glow;
    fillEllipse(cx, cy, radius, radius * 0.92);

    ctx.strokeStyle = `rgba(255, 226, 122, ${0.10 + wave * 0.14})`;
    ctx.lineWidth = 2;
    strokeEllipse(cx, cy, radius * 0.72, radius * 0.64);
  }

  function drawCrop(bed) {
    const baseY = bed.y + bed.height - 26;
    const cx = bed.cx;

    if (bed.stage > STAGES.seed) {
      ctx.fillStyle = 'rgba(25, 15, 8, 0.16)';
      fillEllipse(cx, baseY + 3, bed.stage === STAGES.sprout ? 13 : 26, 5);
    }

    switch (bed.stage) {
      case STAGES.seed:
        drawSeed(cx, baseY);
        break;
      case STAGES.sprout:
        drawSprout(cx, baseY);
        break;
      case STAGES.growing:
        drawGrowing(bed.crop, cx, baseY);
        break;
      default:
        drawMature(bed.crop, cx, baseY);
        break;
    }
  }

  function drawSeed(cx, baseY) {
    ctx.fillStyle = SOIL_MOUND;
    fillEllipse(cx, baseY + 1, 20, 6.5);
    ctx.fillStyle = SEED_BROWN;
    fillEllipse(cx - 10, baseY - 1, 3, 3.8);
    fillEllipse(cx, baseY - 2, 3, 3.8);
    fillEllipse(cx + 10, baseY - 1, 3, 3.8);
  }

  function drawSprout(cx, baseY) {
    ctx.strokeStyle = PALETTE.stem;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.quadraticCurveTo(cx + 2, baseY - 8, cx, baseY - 15);
    ctx.stroke();

    ctx.fillStyle = PALETTE.leaf;
    fillEllipse(cx - 7, baseY - 12, 8, 4.4, -0.55);
    fillEllipse(cx + 7, baseY - 15, 8, 4.4, 0.55);
  }

  function drawGrowing(crop, cx, baseY) {
    ctx.strokeStyle = PALETTE.stem;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.quadraticCurveTo(cx - 3, baseY - 18, cx + 1, baseY - 34);
    ctx.stroke();

    ctx.fillStyle = PALETTE.leaf;
    fillEllipse(cx - 11, baseY - 16, 10, 5, -0.5);
    fillEllipse(cx + 11, baseY - 24, 10, 5, 0.5);
    fillEllipse(cx - 9, baseY - 31, 8, 4, -0.6);

    if (crop === 'tomato') {
      ctx.fillStyle = PALETTE.cropTomato;
      fillEllipse(cx + 1, baseY - 34, 6, 6);
      fillEllipse(cx - 6, baseY - 29, 3.4, 3.4);
      ctx.fillStyle = PALETTE.leaf;
      fillEllipse(cx + 1, baseY - 38, 4, 2, 0.2);
    } else if (crop === 'sunflower') {
      ctx.fillStyle = STEM_DARK;
      fillEllipse(cx + 1, baseY - 35, 5, 7);
      ctx.fillStyle = PALETTE.cropSunflower;
      fillEllipse(cx + 1, baseY - 40, 4.5, 4);
      ctx.fillStyle = PALETTE.leaf;
      fillEllipse(cx + 1, baseY - 32, 4, 2.2);
    } else {
      ctx.strokeStyle = PALETTE.stem;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx + 4, baseY - 6);
      ctx.quadraticCurveTo(cx + 16, baseY - 14, cx + 24, baseY - 6);
      ctx.stroke();
      ctx.fillStyle = PALETTE.cropPumpkin;
      fillEllipse(cx + 16, baseY - 7, 10, 7);
      ctx.strokeStyle = PUMPKIN_DARK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + 16, baseY - 13);
      ctx.quadraticCurveTo(cx + 13, baseY - 7, cx + 16, baseY - 1);
      ctx.stroke();
    }
  }

  function drawMature(crop, cx, baseY) {
    if (crop === 'tomato') {
      ctx.strokeStyle = PALETTE.stem;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.quadraticCurveTo(cx - 4, baseY - 24, cx, baseY - 44);
      ctx.stroke();

      ctx.fillStyle = PALETTE.leaf;
      fillEllipse(cx - 17, baseY - 24, 14, 9, -0.45);
      fillEllipse(cx + 17, baseY - 30, 14, 9, 0.45);
      fillEllipse(cx - 2, baseY - 46, 13, 8, 0.05);

      const fruit = [
        [-12, -22, 9],
        [12, -34, 8],
        [-1, -48, 7],
      ];
      for (let index = 0; index < fruit.length; index += 1) {
        const dx = fruit[index][0];
        const dy = fruit[index][1];
        const r = fruit[index][2];
        ctx.fillStyle = TOMATO_DARK;
        fillEllipse(cx + dx, baseY + dy + 1.5, r, r);
        ctx.fillStyle = PALETTE.cropTomato;
        fillEllipse(cx + dx, baseY + dy - 0.8, r * 0.92, r * 0.92);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
        fillEllipse(cx + dx - r * 0.32, baseY + dy - r * 0.42, r * 0.22, r * 0.22);
        ctx.fillStyle = PALETTE.leaf;
        fillEllipse(cx + dx, baseY + dy - r * 0.92, r * 0.52, r * 0.22);
        fillEllipse(cx + dx - r * 0.4, baseY + dy - r * 0.78, r * 0.3, r * 0.15, -0.6);
        fillEllipse(cx + dx + r * 0.4, baseY + dy - r * 0.78, r * 0.3, r * 0.15, 0.6);
      }
      return;
    }

    if (crop === 'sunflower') {
      ctx.strokeStyle = PALETTE.stem;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.quadraticCurveTo(cx + 3, baseY - 30, cx, baseY - 54);
      ctx.stroke();

      ctx.fillStyle = PALETTE.leaf;
      fillEllipse(cx - 15, baseY - 26, 14, 7, -0.5);
      fillEllipse(cx + 15, baseY - 38, 14, 7, 0.5);

      const headY = baseY - 60;
      for (let petal = 0; petal < 12; petal += 1) {
        const angle = (petal / 12) * TAU;
        ctx.fillStyle = petal % 2 === 0 ? PALETTE.cropSunflower : SUNFLOWER_DARK;
        fillEllipse(cx + Math.cos(angle) * 13, headY + Math.sin(angle) * 13, 10, 5, angle);
      }
      ctx.fillStyle = PALETTE.bedEdge;
      fillEllipse(cx, headY, 11.5, 11.5);
      ctx.fillStyle = shade(PALETTE.bedEdge, 1.25);
      fillEllipse(cx, headY, 8, 8);
      ctx.fillStyle = PALETTE.bedEdge;
      for (let dot = 0; dot < 6; dot += 1) {
        const angle = (dot / 6) * TAU + 0.3;
        fillEllipse(cx + Math.cos(angle) * 4, headY + Math.sin(angle) * 4, 1.3, 1.3);
      }
      return;
    }

    ctx.strokeStyle = PALETTE.stem;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 32, baseY - 2);
    ctx.quadraticCurveTo(cx - 16, baseY - 12, cx, baseY - 8);
    ctx.moveTo(cx + 32, baseY - 3);
    ctx.quadraticCurveTo(cx + 18, baseY - 13, cx + 4, baseY - 9);
    ctx.stroke();

    ctx.fillStyle = PALETTE.leaf;
    fillEllipse(cx - 31, baseY - 14, 13, 8, -0.42);
    fillEllipse(cx + 31, baseY - 16, 13, 8, 0.42);

    ctx.fillStyle = PUMPKIN_DARK;
    fillEllipse(cx, baseY - 18, 27, 19);
    ctx.fillStyle = PALETTE.cropPumpkin;
    fillEllipse(cx, baseY - 21, 26, 18);

    ctx.strokeStyle = PUMPKIN_DARK;
    ctx.lineWidth = 2;
    for (let rib = -1; rib <= 1; rib += 1) {
      const dx = rib * 12;
      ctx.beginPath();
      ctx.moveTo(cx + dx, baseY - 37);
      ctx.quadraticCurveTo(cx + dx + rib * 4, baseY - 21, cx + dx, baseY - 5);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
    fillEllipse(cx - 10, baseY - 29, 8, 5, -0.35);

    ctx.fillStyle = STEM_DARK;
    roundRect(cx - 3.5, baseY - 46, 8, 11, 3);
    ctx.fill();
    ctx.strokeStyle = STEM_DARK;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + 4, baseY - 45);
    ctx.quadraticCurveTo(cx + 12, baseY - 52, cx + 7, baseY - 57);
    ctx.stroke();
  }

  function drawWeedTuft(x, y, scale) {
    ctx.fillStyle = PALETTE.weed;
    for (let blade = 0; blade < 3; blade += 1) {
      const spread = (blade - 1) * 5 * scale;
      ctx.beginPath();
      ctx.moveTo(x + spread - 3 * scale, y);
      ctx.quadraticCurveTo(x + spread - 8 * scale, y - 12 * scale, x + spread + scale, y - 20 * scale);
      ctx.quadraticCurveTo(x + spread + 3 * scale, y - 10 * scale, x + spread + 4 * scale, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawWeeds(bed) {
    const y = bed.y + bed.height - 27;
    drawWeedTuft(bed.cx - 62, y, 1);
    drawWeedTuft(bed.cx + 56, y - 1, 1.15);
    drawWeedTuft(bed.cx + 88, y, 0.8);

    ctx.fillStyle = PALETTE.cropSunflower;
    fillEllipse(bed.cx + 59, y - 25, 3.6, 3.6);
    ctx.fillStyle = shade(PALETTE.cropSunflower, 0.78);
    fillEllipse(bed.cx + 59, y - 25, 1.5, 1.5);
  }

  // -------------------------------------------------------------------------
  // The gardener and the watering can.
  // -------------------------------------------------------------------------

  function drawPlayer(player) {
    const x = player.x;
    const y = player.y;
    const s = player.radius / 24;

    ctx.fillStyle = PALETTE.shadow;
    fillEllipse(x, y + 20 * s, 24 * s, 9 * s);

    // Watering can, held out to the gardener's right.
    ctx.fillStyle = PALETTE.water;
    roundRect(x + 14 * s, y - 2 * s, 19 * s, 16 * s, 4 * s);
    ctx.fill();
    ctx.fillStyle = WATER_DARK;
    roundRect(x + 16 * s, y - 4 * s, 15 * s, 4 * s, 2 * s);
    ctx.fill();
    strokeLine(x + 31 * s, y + 2 * s, x + 44 * s, y - 9 * s, 4 * s, PALETTE.water);
    ctx.fillStyle = WATER_DARK;
    fillEllipse(x + 45 * s, y - 10 * s, 3.6 * s, 3.6 * s);
    ctx.strokeStyle = WATER_DARK;
    ctx.lineWidth = 2.5 * s;
    ctx.beginPath();
    ctx.arc(x + 23 * s, y - 2 * s, 6.5 * s, Math.PI, 0, false);
    ctx.stroke();
    ctx.fillStyle = 'rgba(99, 201, 239, 0.85)';
    fillEllipse(x + 47 * s, y - 5 * s, 1.7 * s, 1.7 * s);
    fillEllipse(x + 50 * s, y, 1.2 * s, 1.2 * s);

    // Torso in green overalls with a pale apron.
    ctx.fillStyle = PALETTE.playerAccent;
    fillEllipse(x, y + 3 * s, 16 * s, 19 * s);
    ctx.fillStyle = PALETTE.player;
    roundRect(x - 8 * s, y - 3 * s, 16 * s, 18 * s, 6 * s);
    ctx.fill();

    // Arms.
    ctx.fillStyle = PALETTE.player;
    fillEllipse(x - 15 * s, y + 1 * s, 5 * s, 5 * s);
    fillEllipse(x + 15 * s, y + 1 * s, 5 * s, 5 * s);

    // Head, then the straw hat.
    ctx.fillStyle = PALETTE.player;
    fillEllipse(x, y - 18 * s, 10.5 * s, 10.5 * s);
    ctx.fillStyle = EYE;
    fillEllipse(x - 4 * s, y - 17 * s, 1.4 * s, 1.4 * s);
    fillEllipse(x + 4 * s, y - 17 * s, 1.4 * s, 1.4 * s);

    ctx.fillStyle = PALETTE.hat;
    fillEllipse(x, y - 25 * s, 17 * s, 6 * s);
    fillEllipse(x, y - 29 * s, 10.5 * s, 7.5 * s);
    ctx.fillStyle = HAT_DARK;
    fillEllipse(x, y - 26 * s, 9.5 * s, 2.6 * s);
  }

  // -------------------------------------------------------------------------
  // HUD: the calendar, coins, the seed satchel and the harvest tally.
  // -------------------------------------------------------------------------

  function drawSeasonBlock(state) {
    const x = 26;
    text(state.season, x, 46, 30, PALETTE.text, 'left', 'bold');
    text(`Day ${state.day} of ${DAY.daysPerYear}`, x, 70, 16, PALETTE.muted);

    const stripX = x;
    const stripY = 79;
    const stripWidth = 214;
    const stripHeight = 9;
    const gap = 5;
    const segment = (stripWidth - gap * 3) / 4;
    const seasonIndex = Math.max(0, Math.min(3, Math.floor((state.day - 1) / DAY.daysPerSeason)));
    const dayInSeason = (state.day - 1) % DAY.daysPerSeason;
    const dayLeft = Math.max(0, Math.min(1, state.dayTimer / DAY.seconds));
    const fill = (dayInSeason + 1 - dayLeft) / DAY.daysPerSeason;

    for (let index = 0; index < 4; index += 1) {
      const sx = stripX + index * (segment + gap);
      ctx.fillStyle = TRACK;
      roundRect(sx, stripY, segment, stripHeight, 4.5);
      ctx.fill();

      if (index < seasonIndex) {
        ctx.fillStyle = SEASON_COLOURS[index];
        roundRect(sx, stripY, segment, stripHeight, 4.5);
        ctx.fill();
      } else if (index === seasonIndex) {
        ctx.fillStyle = SEASON_COLOURS[index];
        roundRect(sx, stripY, Math.max(4, segment * fill), stripHeight, 4.5);
        ctx.fill();
      }
    }
  }

  function drawCoins(state) {
    const cx = 272;
    const cy = 42;
    ctx.fillStyle = PALETTE.coin;
    fillEllipse(cx, cy, 12, 12);
    ctx.strokeStyle = shade(PALETTE.coin, 0.7);
    ctx.lineWidth = 2;
    strokeEllipse(cx, cy, 12, 12);
    ctx.strokeStyle = shade(PALETTE.coin, 0.7);
    ctx.lineWidth = 1.5;
    strokeEllipse(cx, cy, 7.5, 7.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    fillEllipse(cx - 4, cy - 4, 2.4, 2.4);

    text(String(state.coins), cx + 20, cy + 9, 26, PALETTE.text, 'left', 'bold');
  }

  function drawCropIcon(crop, x, y, r) {
    if (crop === 'tomato') {
      ctx.fillStyle = PALETTE.cropTomato;
      fillEllipse(x, y + 1, r * 0.82, r * 0.78);
      ctx.fillStyle = TOMATO_DARK;
      fillEllipse(x, y + r * 0.5, r * 0.68, r * 0.28);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
      fillEllipse(x - r * 0.26, y - r * 0.24, r * 0.16, r * 0.16);
      ctx.fillStyle = PALETTE.leaf;
      fillEllipse(x, y - r * 0.7, r * 0.42, r * 0.18);
      fillEllipse(x - r * 0.3, y - r * 0.6, r * 0.24, r * 0.12, -0.7);
      fillEllipse(x + r * 0.3, y - r * 0.6, r * 0.24, r * 0.12, 0.7);
      return;
    }

    if (crop === 'sunflower') {
      for (let petal = 0; petal < 8; petal += 1) {
        const angle = (petal / 8) * TAU;
        ctx.fillStyle = petal % 2 === 0 ? PALETTE.cropSunflower : SUNFLOWER_DARK;
        fillEllipse(x + Math.cos(angle) * r * 0.6, y + Math.sin(angle) * r * 0.6, r * 0.42, r * 0.24, angle);
      }
      ctx.fillStyle = PALETTE.bedEdge;
      fillEllipse(x, y, r * 0.42, r * 0.42);
      ctx.fillStyle = shade(PALETTE.bedEdge, 1.3);
      fillEllipse(x, y, r * 0.26, r * 0.26);
      return;
    }

    ctx.fillStyle = PUMPKIN_DARK;
    fillEllipse(x, y + r * 0.14, r * 0.92, r * 0.72);
    ctx.fillStyle = PALETTE.cropPumpkin;
    fillEllipse(x, y, r * 0.9, r * 0.7);
    ctx.strokeStyle = PUMPKIN_DARK;
    ctx.lineWidth = 1.4;
    for (let rib = -1; rib <= 1; rib += 1) {
      ctx.beginPath();
      ctx.moveTo(x + rib * r * 0.42, y - r * 0.6);
      ctx.quadraticCurveTo(x + rib * r * 0.55, y, x + rib * r * 0.42, y + r * 0.6);
      ctx.stroke();
    }
    ctx.fillStyle = STEM_DARK;
    roundRect(x - r * 0.12, y - r * 0.9, r * 0.26, r * 0.38, r * 0.12);
    ctx.fill();
  }

  function drawSeeds(state) {
    for (let index = 0; index < CROP_ORDER.length; index += 1) {
      const crop = CROP_ORDER[index];
      const x = 372 + index * 160;
      const y = 20;
      const width = 150;
      const height = 64;
      const selected = state.selectedSeed === crop;

      ctx.fillStyle = selected ? 'rgba(242, 201, 76, 0.16)' : 'rgba(255, 255, 255, 0.055)';
      roundRect(x, y, width, height, 12);
      ctx.fill();
      ctx.strokeStyle = selected ? PALETTE.coin : 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = selected ? 2.5 : 1;
      roundRect(x, y, width, height, 12);
      ctx.stroke();

      drawCropIcon(crop, x + 27, y + 34, 15);
      text(CROPS[crop].label, x + 49, y + 29, 14, selected ? PALETTE.text : PALETTE.muted);
      const count = state.seeds[crop];
      text(String(count), x + 49, y + 56, 23, count > 0 ? PALETTE.text : PALETTE.cropTomato, 'left', 'bold');
      text(String(index + 1), x + width - 12, y + 21, 12, selected ? PALETTE.coin : PALETTE.muted, 'right');
    }
  }

  function drawHarvest(state) {
    text('PICKED', 860, 22, 11, PALETTE.muted, 'left', 'bold');
    for (let index = 0; index < CROP_ORDER.length; index += 1) {
      const crop = CROP_ORDER[index];
      const x = 858 + index * 132;
      drawCropIcon(crop, x + 12, 52, 10);
      text(String(state.harvested[crop]), x + 28, 59, 20, PALETTE.text, 'left', 'bold');
      text(CROPS[crop].label.toLowerCase(), x + 28, 79, 10, PALETTE.muted);
    }
  }

  function drawHud(state) {
    ctx.fillStyle = 'rgba(24, 33, 22, 0.93)';
    ctx.fillRect(0, 0, FIELD.width, HUD_HEIGHT);
    ctx.fillStyle = 'rgba(242, 201, 76, 0.32)';
    ctx.fillRect(0, HUD_HEIGHT - 2, FIELD.width, 2);

    drawSeasonBlock(state);
    drawCoins(state);
    drawSeeds(state);
    drawHarvest(state);
  }

  function drawHintLine() {
    const hint = 'WASD / arrows walk   ·   Space or E work a bed   ·   Q R or 1 2 3 pick a seed   ·   click a bed to work it';
    setFont(15, 'normal');
    const width = ctx.measureText(hint).width + 44;
    const x = (FIELD.width - width) / 2;
    const y = FIELD.height - 46;
    ctx.fillStyle = 'rgba(24, 33, 22, 0.72)';
    roundRect(x, y, width, 32, 16);
    ctx.fill();
    text(hint, FIELD.width / 2, y + 21, 15, PALETTE.text, 'center');
  }

  // -------------------------------------------------------------------------
  // Screens.
  // -------------------------------------------------------------------------

  function drawPanel(x, y, width, height) {
    ctx.fillStyle = PANEL_BG;
    roundRect(x, y, width, height, 20);
    ctx.fill();
    ctx.strokeStyle = PANEL_EDGE;
    ctx.lineWidth = 2;
    roundRect(x, y, width, height, 20);
    ctx.stroke();
  }

  const HOW_TO = [
    'Walk the beds with WASD or the arrow keys.',
    'Press Space or E to plant, water, pull weeds and harvest.',
    'Choose a seed with Q / R or the 1 2 3 keys.',
    'Bring in as many harvests as you can before winter.',
  ];

  function drawTitle(best) {
    ctx.fillStyle = 'rgba(10, 16, 9, 0.26)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    const width = 690;
    const height = 452;
    const x = (FIELD.width - width) / 2;
    const y = 118;
    drawPanel(x, y, width, height);

    text('Sunpatch Garden', FIELD.width / 2, y + 92, 62, PALETTE.text, 'center', 'bold');
    text('Twelve beds, three crops, four seasons.', FIELD.width / 2, y + 132, 22, PALETTE.muted, 'center');

    ctx.strokeStyle = 'rgba(242, 201, 76, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2 - 90, y + 156);
    ctx.lineTo(FIELD.width / 2 + 90, y + 156);
    ctx.stroke();

    for (let index = 0; index < HOW_TO.length; index += 1) {
      text(HOW_TO[index], FIELD.width / 2, y + 202 + index * 32, 20, PALETTE.text, 'center');
    }

    drawCropIcon('tomato', FIELD.width / 2 - 70, y + 346, 18);
    drawCropIcon('sunflower', FIELD.width / 2, y + 346, 18);
    drawCropIcon('pumpkin', FIELD.width / 2 + 70, y + 346, 18);

    text('Press Enter or click to plant the first seed', FIELD.width / 2, y + 404, 22, PALETTE.coin, 'center', 'bold');
    if (best > 0) text(`Best harvest ${best}`, FIELD.width / 2, y + 432, 15, PALETTE.muted, 'center');
  }

  function drawHarvestRow(y, crop, count) {
    const x = (FIELD.width - 360) / 2;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    roundRect(x, y, 360, 36, 9);
    ctx.fill();
    drawCropIcon(crop, x + 22, y + 18, 11);
    text(CROPS[crop].label, x + 44, y + 24, 17, PALETTE.text);
    text(String(count), x + 344, y + 24, 20, PALETTE.coin, 'right', 'bold');
  }

  function drawSeasonEnd(state, best) {
    ctx.fillStyle = 'rgba(10, 16, 9, 0.42)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    const width = 740;
    const height = 500;
    const x = (FIELD.width - width) / 2;
    const y = 110;
    drawPanel(x, y, width, height);

    text('The season closes', FIELD.width / 2, y + 72, 44, PALETTE.text, 'center', 'bold');
    text('Winter settles over Sunpatch Garden.', FIELD.width / 2, y + 106, 19, PALETTE.muted, 'center');

    text('FINAL SCORE', FIELD.width / 2, y + 164, 13, PALETTE.muted, 'center', 'bold');
    text(String(state.score), FIELD.width / 2, y + 212, 58, PALETTE.coin, 'center', 'bold');
    text(`${state.coins} coins earned`, FIELD.width / 2, y + 242, 19, PALETTE.text, 'center');

    drawHarvestRow(y + 276, 'tomato', state.harvested.tomato);
    drawHarvestRow(y + 322, 'sunflower', state.harvested.sunflower);
    drawHarvestRow(y + 368, 'pumpkin', state.harvested.pumpkin);

    if (best > 0) text(`Best harvest ${best}`, FIELD.width / 2, y + 440, 15, PALETTE.muted, 'center');

    text('Press Enter or click to plant a new garden', FIELD.width / 2, y + 476, 21, PALETTE.coin, 'center', 'bold');
  }

  // -------------------------------------------------------------------------
  // One frame.
  // -------------------------------------------------------------------------

  function drawGarden(state, showActive) {
    // The day clock is a small, per-frame-varying number already in the state, so it drives the
    // ripe-crop glow without needing a wall clock (and without breaking deterministic frames).
    const pulse = state.dayTimer;
    for (let index = 0; index < state.beds.length; index += 1) {
      drawBed(state.beds[index], showActive && index === state.bedIndex, pulse);
    }
  }

  /** Paint one frame: the garden, the gardener, then the HUD or a screen panel. */
  function draw(state, screen, best) {
    const bestScore = Number.isFinite(best) ? best : 0;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);

    drawField();
    drawGarden(state, screen === SCREEN_PLAY);
    drawPlayer(state.player);

    if (screen === SCREEN_TITLE) {
      drawTitle(bestScore);
      return;
    }

    if (screen === SCREEN_PLAY) {
      drawHud(state);
      drawHintLine();
      return;
    }

    if (screen === SCREEN_OVER) {
      drawSeasonEnd(state, bestScore);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
