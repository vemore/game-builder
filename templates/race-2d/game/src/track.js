// Procedural race track seen from the side. Pure data (no Phaser): same seed + parameters -> same
// track. The ground is a height profile sampled every SAMPLE px: rolling hills (`hilliness`),
// kicker ramps the karts fly off (`rampCount`), flat stretches at the start and before the finish.
// Obstacles, boost pads and coins are placed on it, never on a ramp nor near the start.
import { rng } from './random.js';

/** Horizontal distance (px) between two samples of the height profile. */
export const SAMPLE = 16;
/** Height (px, screen y) of the flat ground at the start; hills go up from it. */
export const BASE_Y = 440;
/** Highest point a hill may reach (screen y). */
const TOP_Y = 250;
const START_FLAT = 640; // px of flat ground before the start line... and a bit after it
const END_FLAT = 720; // px of flat ground around the finish line
const RAMP_UP = 150; // px of the slope of a ramp
const RAMP_DROP = 24; // px of its sharp back side
const OBSTACLE_KINDS = ['cone', 'crate', 'tyres'];

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const num = (v, fallback) => (Number.isFinite(Number(v)) ? Number(v) : fallback);

/** Build the track description from the live settings. */
export function buildTrack(s) {
  const rand = rng(Math.round(num(s.trackSeed, 1)) * 7919 + 13);
  const length = Math.round(clamp(num(s.trackLength, 60), 20, 200)) * 100; // px
  const hilliness = clamp(num(s.hilliness, 50), 0, 100) / 100;
  const startX = 240;
  const finishX = length - END_FLAT / 2;
  const count = Math.ceil(length / SAMPLE) + 1;
  const heights = new Float32Array(count);

  // Rolling hills: two waves of random phase, faded out on the flat stretches.
  const p1 = rand() * Math.PI * 2;
  const p2 = rand() * Math.PI * 2;
  const w1 = 900 + rand() * 500;
  const w2 = 380 + rand() * 200;
  const amp = (BASE_Y - TOP_Y) * hilliness;
  for (let i = 0; i < count; i++) {
    const x = i * SAMPLE;
    const fadeIn = clamp((x - START_FLAT) / 500, 0, 1);
    const fadeOut = clamp((length - END_FLAT - x) / 500, 0, 1);
    const k = fadeIn * fadeOut;
    // Hills only rise above the base (never dig below the start level).
    const wave = 0.5 + 0.35 * Math.sin(x / w1 + p1) + 0.15 * Math.sin(x / w2 + p2);
    heights[i] = BASE_Y - amp * clamp(wave, 0, 1) * k;
  }

  // Kicker ramps, evenly spread with some randomness, on the ground of the hills.
  const ramps = [];
  const rampCount = Math.round(clamp(num(s.rampCount, 4), 0, 20));
  const rampHeight = clamp(num(s.rampHeight, 60), 20, 140);
  const playFrom = START_FLAT + 200;
  const playTo = length - END_FLAT - 200;
  const span = Math.max(0, playTo - playFrom);
  for (let i = 0; i < rampCount && span > 0; i++) {
    const x0 = playFrom + (span * (i + 0.2 + rand() * 0.6)) / rampCount;
    ramps.push({ x0, x1: x0 + RAMP_UP, x2: x0 + RAMP_UP + RAMP_DROP, h: rampHeight });
  }
  for (const r of ramps) {
    for (let i = Math.floor(r.x0 / SAMPLE); i <= Math.ceil(r.x2 / SAMPLE) && i < count; i++) {
      const x = i * SAMPLE;
      let lift = 0;
      if (x >= r.x0 && x <= r.x1) lift = (r.h * (x - r.x0)) / RAMP_UP;
      else if (x > r.x1 && x <= r.x2) lift = r.h * (1 - (x - r.x1) / RAMP_DROP);
      heights[i] -= lift;
    }
  }

  const groundAt = (x) => {
    const f = clamp(x, 0, length) / SAMPLE;
    const i = Math.min(count - 2, Math.floor(f));
    const t = f - i;
    return heights[i] + (heights[i + 1] - heights[i]) * t;
  };
  const slopeAt = (x) => (groundAt(x + 6) - groundAt(x - 6)) / 12;
  const onRamp = (x, pad = 0) => ramps.some((r) => x > r.x0 - pad && x < r.x2 + pad);
  // Free spots: not on a ramp, not right after one (where karts land), not near start / finish.
  const spots = [];
  for (let x = playFrom; x < playTo; x += 40) {
    const landing = ramps.some((r) => x > r.x2 && x < r.x2 + 420);
    if (!onRamp(x, 60) && !landing && Math.abs(slopeAt(x)) < 0.45) spots.push(x);
  }
  const used = [];
  // A random free spot at least `gap` px from every one already used (null when the track is full).
  const take = (gap) => {
    const free = spots.filter((x) => used.every((u) => Math.abs(u - x) >= gap));
    if (!free.length) return null;
    const x = free[Math.floor(rand() * free.length)];
    used.push(x);
    return x;
  };

  const obstacles = [];
  const obstacleCount = Math.round(clamp(num(s.obstacleCount, 5), 0, 60));
  for (let i = 0; i < obstacleCount; i++) {
    const x = take(400);
    if (x !== null) obstacles.push({ x, kind: OBSTACLE_KINDS[Math.floor(rand() * 3)] });
  }
  obstacles.sort((a, b) => a.x - b.x);

  const boosts = [];
  const boostCount = Math.round(clamp(num(s.boostCount, 3), 0, 20));
  for (let i = 0; i < boostCount; i++) {
    const x = take(180);
    if (x !== null) boosts.push({ x });
  }
  boosts.sort((a, b) => a.x - b.x);

  // Coins: an arc over the flight of each ramp, and short rows above the ground elsewhere.
  const coins = [];
  if (s.collectCoins) {
    const wanted = Math.round(clamp(num(s.coinCount, 30), 0, 120));
    for (const r of ramps) {
      for (let k = 0; k < 5 && coins.length < wanted; k++) {
        const x = r.x2 + 40 + k * 46;
        const arc = Math.sin(((k + 0.5) / 5) * Math.PI);
        coins.push({ x, y: groundAt(r.x1) - 40 - arc * 70 });
      }
    }
    for (let tries = 0; coins.length < wanted && tries < wanted * 4; tries++) {
      const x = playFrom + rand() * span;
      if (onRamp(x, 40)) continue;
      for (let k = 0; k < 3 && coins.length < wanted; k++) {
        const cx = x + k * 34;
        coins.push({ x: cx, y: groundAt(cx) - 46 });
      }
    }
    coins.sort((a, b) => a.x - b.x);
  }

  // Scenery of the theme along the track (purely visual), behind the road.
  const decor = [];
  for (let x = 120; x < length; x += 140 + rand() * 260) {
    if (!onRamp(x, 30)) decor.push({ x, slot: Math.floor(rand() * 3), size: 0.8 + rand() * 0.5 });
  }

  return {
    length,
    width: length,
    heights,
    ramps,
    obstacles,
    boosts,
    coins,
    decor,
    startX,
    finishX,
    groundAt,
    slopeAt,
  };
}
