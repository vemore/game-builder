// Street dressing, the pure part (GB-177): what goes where in the blocks of the streets layout.
// Nothing here touches three.js: the planner decides (with the world rng only) which furniture,
// garden items, fences and parked cars to put, and returns plain objects. `street-draw.js` turns
// them into instanced meshes, `streets.js` wires everything. Units are world units (a block is 14
// wide, a road 6, the hero about 1.7 tall).
import { BLOCK, ROAD_WIDTH, STREET_PITCH } from './street-grid.js';

export const STYLES = ['town', 'city', 'industrial'];

/** Ground colour of each style's theme (theme-palettes.ts), when the game has no theme id. */
const GROUND_OF_STYLE = {
  town: [0xb5, 0x9a, 0x78],
  city: [0x7d, 0x85, 0x94],
  industrial: [0x6b, 0x70, 0x7c],
};

/**
 * Which dressing a streets world gets: the theme id when it is one of the styles, otherwise
 * from its ground colour: the warm sand of the town theme,
 * the blue grey of the city, the dark grey of the industrial zone. The nearest one wins, an
 * unreadable colour gives the city.
 */
export function streetStyleOf(groundColor, themeId) {
  if (STYLES.includes(themeId)) return themeId;
  const m = typeof groundColor === 'string' ? /^#?([0-9a-f]{6})$/i.exec(groundColor.trim()) : null;
  if (!m) return 'city';
  const n = parseInt(m[1], 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  let best = 'city';
  let bestD = Infinity;
  for (const style of STYLES) {
    const d = rgb.reduce((sum, c, i) => sum + (c - GROUND_OF_STYLE[style][i]) ** 2, 0);
    if (d < bestD) {
      bestD = d;
      best = style;
    }
  }
  return best;
}

const HALF = BLOCK / 2;
/** Where the garden / the yard of a block starts (inset from the road edge). */
export const YARD_INSET = 1.5;
const YARD = HALF - YARD_INSET - 0.15; // half side of the free area inside the fences
/** Length of one hedge / fence section. */
export const RUN_UNIT = 2.2;
/** Half length of a road segment between two crossing zones kept free of parked cars. */
export const CROSSING_ZONE = ROAD_WIDTH / 2 + 3;

/** The four sides of a block: outward normal and the direction along the side. */
export const SIDES = [
  { nx: 1, nz: 0, tx: 0, tz: 1 },
  { nx: -1, nz: 0, tx: 0, tz: 1 },
  { nx: 0, nz: 1, tx: 1, tz: 0 },
  { nx: 0, nz: -1, tx: 1, tz: 0 },
].map((s) => ({ ...s, yaw: Math.atan2(s.nx, s.nz) }));

/** A point of a block side: `inset` from the road edge towards the inside, `along` the side. */
export function sidePoint(block, side, inset, along) {
  const d = HALF - inset;
  return {
    x: block.x + side.nx * d + side.tx * along,
    z: block.z + side.nz * d + side.tz * along,
  };
}

/**
 * Footprint { x, z, hw, hd } in the world of a thing with local half sizes `lw` (across, x) and
 * `ld` (deep, z) turned by `yaw`. Only quarter turns are exact: any other angle gets the circle
 * around it.
 */
export function worldRect(x, z, lw, ld, yaw) {
  const q = yaw / (Math.PI / 2);
  if (Math.abs(q - Math.round(q)) < 1e-6) {
    return Math.round(q) % 2 === 0 ? { x, z, hw: lw, hd: ld } : { x, z, hw: ld, hd: lw };
  }
  const r = Math.hypot(lw, ld);
  return { x, z, hw: r, hd: r };
}

/** True when `rect` keeps `margin` from every rectangle of `list`. */
export function rectFree(rect, list, margin = 0.05) {
  for (const o of list) {
    if (
      Math.abs(rect.x - o.x) < rect.hw + o.hw + margin &&
      Math.abs(rect.z - o.z) < rect.hd + o.hd + margin
    )
      return false;
  }
  return true;
}

/**
 * What a thing is: `solid` is the hero's obstacle (a circle `r` or a box `lw` x `ld`, null when
 * the hero steps over it), `foot` the room it takes (nothing else is put there).
 */
export const DEFS = {
  lamp: { solid: { r: 0.2 }, foot: { r: 0.4 } },
  tree: { solid: { r: 0.28 }, foot: { r: 0.55 } },
  bench: { solid: { lw: 0.75, ld: 0.28 }, foot: { lw: 0.85, ld: 0.45 } },
  bin: { solid: { r: 0.28 }, foot: { r: 0.42 } },
  mailbox: { solid: { r: 0.2 }, foot: { r: 0.35 } },
  hydrant: { solid: { r: 0.2 }, foot: { r: 0.35 } },
  planter: { solid: { lw: 0.68, ld: 0.33 }, foot: { lw: 0.8, ld: 0.45 } },
  busStop: { solid: { lw: 1.4, ld: 0.5 }, foot: { lw: 1.6, ld: 0.7 } },
  trafficLight: { solid: { r: 0.12 }, foot: { r: 0.3 } },
  signPole: { solid: { r: 0.1 }, foot: { r: 0.3 } },
  flowerBed: { solid: null, foot: { lw: 0.85, ld: 0.5 } },
  bush: { solid: { r: 0.4 }, foot: { r: 0.65 } },
  well: { solid: { r: 0.65 }, foot: { r: 1.0 } },
  picnic: { solid: { lw: 1.0, ld: 0.9 }, foot: { lw: 1.3, ld: 1.2 } },
  fountain: { solid: { r: 1.4 }, foot: { r: 1.9 } },
  container: { solid: { lw: 1.25, ld: 3.0 }, foot: { lw: 1.55, ld: 3.3 } },
  pallet: { solid: { lw: 0.65, ld: 0.55 }, foot: { lw: 0.9, ld: 0.8 } },
  barrels: { solid: { r: 0.8 }, foot: { r: 1.0 } },
  pipe: { solid: { lw: 2.6, ld: 0.3 }, foot: { lw: 2.9, ld: 0.6 } },
  tank: { solid: { r: 1.45 }, foot: { r: 1.9 } },
  barrier: { solid: { lw: 0.95, ld: 0.15 }, foot: { lw: 1.1, ld: 0.4 } },
  car: { solid: { lw: 0.85, ld: 1.9 }, foot: { lw: 0.95, ld: 2.0 } },
  shed: { solid: { lw: 0.95, ld: 0.8 }, foot: { lw: 1.2, ld: 1.05 } },
  hay: { solid: { r: 0.5 }, foot: { r: 0.75 } },
  newsstand: { solid: { lw: 0.85, ld: 0.6 }, foot: { lw: 1.1, ld: 0.9 } },
  bikeRack: { solid: { lw: 1.0, ld: 0.2 }, foot: { lw: 1.1, ld: 0.5 } },
  forklift: { solid: { lw: 0.6, ld: 1.1 }, foot: { lw: 0.85, ld: 1.4 } },
  dumpster: { solid: { lw: 0.95, ld: 0.6 }, foot: { lw: 1.15, ld: 0.85 } },
};

function footRect(def, x, z, yaw) {
  const f = def.foot;
  return f.r !== undefined ? { x, z, hw: f.r, hd: f.r } : worldRect(x, z, f.lw, f.ld, yaw);
}

/** The obstacle (as the hero's collision reads it) of a placed item, or null. */
export function obstacleOf(type, x, z, yaw) {
  const s = DEFS[type].solid;
  if (!s) return null;
  if (s.r !== undefined) return { x, z, r: s.r };
  const { hw, hd } = worldRect(x, z, s.lw, s.ld, yaw);
  return { x, z, hw, hd, r: Math.max(hw, hd) };
}

/** Is a thing solid with a box shape (so it only stands at quarter turns)? */
const isBoxy = (type) => DEFS[type].foot.r === undefined;

/**
 * The roads between the crossings, where parked cars may stand: { horizontal, k, from, to } with
 * the road at `k * STREET_PITCH` and the stretch from `from` to `to` along it (crossing zones
 * left out).
 */
export function roadSegments(m) {
  const out = [];
  for (let k = -m; k <= m; k++) {
    for (const horizontal of [true, false]) {
      for (let j = -m; j < m; j++) {
        out.push({
          horizontal,
          k,
          from: j * STREET_PITCH + CROSSING_ZONE,
          to: (j + 1) * STREET_PITCH - CROSSING_ZONE,
        });
      }
    }
  }
  return out;
}

/** Zebra crossings: a stripe { x, z, alongX } at every arm of every crossing. */
export function zebraStripes(m) {
  const out = [];
  const count = 6;
  const step = ROAD_WIDTH / count;
  for (let i = -m; i <= m; i++) {
    for (let j = -m; j <= m; j++) {
      const cx = i * STREET_PITCH;
      const cz = j * STREET_PITCH;
      const off = ROAD_WIDTH / 2 + 1.5; // stripes lie from 3.3 to 5.7 along the road
      for (let s = 0; s < count; s++) {
        const across = -ROAD_WIDTH / 2 + step * (s + 0.5);
        for (const sign of [1, -1]) {
          out.push({ x: cx + sign * off, z: cz + across, alongX: true }); // road along x
          out.push({ x: cx + across, z: cz + sign * off, alongX: false }); // road along z
        }
      }
    }
  }
  return out;
}

/** Pick a key of `weights` ({ key: weight }) with `rng`. */
export function pickWeighted(weights, rng) {
  const entries = Object.entries(weights);
  let r = rng() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [key, w] of entries) {
    r -= w;
    if (r < 0) return key;
  }
  return entries[entries.length - 1][0];
}

/** What the centre of a side holds, per style (weights; `none` leaves it bare). */
const CENTER = {
  town: { tree: 30, bench: 20, mailbox: 12, planter: 14, bin: 8, none: 16 },
  city: {
    tree: 26,
    bench: 14,
    planter: 14,
    busStop: 7,
    bin: 9,
    hydrant: 4,
    bikeRack: 8,
    newsstand: 4,
    none: 14,
  },
  industrial: { bin: 12, barrels: 16, hydrant: 9, barrier: 14, dumpster: 8, tree: 4, none: 37 },
};
/** What a corner of the block holds, per style. */
const CORNER = {
  town: { signPole: 30, bin: 15, mailbox: 15, hydrant: 8, none: 32 },
  city: { trafficLight: 60, signPole: 15, bin: 12, hydrant: 5, none: 8 },
  industrial: { hydrant: 25, bin: 15, signPole: 15, barrier: 15, none: 30 },
};
/** Chance of a street lamp in each of the two side slots of a side. */
const LAMP_CHANCE = { town: 0.75, city: 0.85, industrial: 0.6 };
/** Chance of a tree where there is no lamp. */
const TREE_CHANCE = { town: 0.55, city: 0.7, industrial: 0.08 };

/**
 * The dressing of one block. `block` { x, z } centre, `building` { x, z, hw, hd } or null, `taken`
 * the footprints already in the world (only the ones near the block are read; the new ones are
 * appended).
 * Returns { surface, items, runs, obstacles, yard } where
 *  - `surface` is 'lawn' | 'plaza' | 'park' | 'pad' (the ground of the inside of the block),
 *  - `items` are { type, x, z, yaw, lift, v, ...} (v: a random number for the variants),
 *  - `runs` are hedge / picket fence / chain link sections { kind, x, z, alongX, v },
 *  - `stones` are the flat stepping stones [x, z, w, d] of a garden path,
 *  - `obstacles` are the hero's colliders of the items and runs.
 */
export function planBlock({ block, building, style, rng, taken }) {
  const near = taken.filter((o) => Math.abs(o.x - block.x) < 14 && Math.abs(o.z - block.z) < 14);
  const items = [];
  const runs = [];
  const obstacles = [];
  const stones = []; // flat stepping stones [x, z, w, d] from the garden gate

  const surface = (() => {
    if (style === 'town') return 'lawn';
    if (style === 'industrial') return 'pad';
    if (!building) return 'park';
    return rng() < 0.3 ? 'lawn' : 'plaza';
  })();
  const lawnLike = surface === 'lawn' || surface === 'park';
  const liftYard = lawnLike ? 0.17 : 0.145;
  const insideBlock = (r, edge) =>
    Math.abs(r.x - block.x) + r.hw <= edge && Math.abs(r.z - block.z) + r.hd <= edge;

  /** Place a thing when its footprint is free (and inside `edge` of the block centre). */
  const put = (type, x, z, yaw, lift, edge, extra = {}) => {
    const def = DEFS[type];
    const foot = footRect(def, x, z, yaw);
    if (!insideBlock(foot, edge) || !rectFree(foot, near)) return null;
    near.push(foot);
    taken.push(foot);
    const item = { type, x, z, yaw, lift, v: Math.floor(rng() * 1e6), ...extra };
    items.push(item);
    const ob = obstacleOf(type, x, z, yaw);
    if (ob) obstacles.push(ob);
    return item;
  };

  /** A random free spot of the yard. */
  const inYard = (type, tries = 14, extra = {}) => {
    for (let i = 0; i < tries; i++) {
      const x = block.x + (rng() * 2 - 1) * YARD;
      const z = block.z + (rng() * 2 - 1) * YARD;
      const yaw = isBoxy(type) ? Math.floor(rng() * 4) * (Math.PI / 2) : rng() * Math.PI * 2;
      const item = put(type, x, z, yaw, liftYard, YARD + 0.15, extra);
      if (item) return item;
    }
    return null;
  };

  // --- Hedges / fences around the yard (lawns and pads), a gate in the line ----------------
  if (surface === 'lawn' || surface === 'pad') {
    const kind =
      surface === 'pad' ? 'chain' : style === 'town' ? (rng() < 0.5 ? 'picket' : 'hedge') : 'hedge';
    const gateSide = Math.floor(rng() * 4);
    const gateUnit = Math.floor(rng() * 5);
    const series = []; // runs of sections in a row: one box of collision each
    SIDES.forEach((side, si) => {
      let current = null;
      for (let u = 0; u < 5; u++) {
        const along = (u - 2) * RUN_UNIT;
        const p = sidePoint(block, side, YARD_INSET, along);
        const rect = {
          x: p.x,
          z: p.z,
          hw: side.nx ? 0.2 : RUN_UNIT / 2,
          hd: side.nx ? RUN_UNIT / 2 : 0.2,
        };
        const nearBuilding =
          building &&
          !rectFree(rect, [{ ...building, hw: building.hw + 0.3, hd: building.hd + 0.3 }], 0);
        const gate = si === gateSide && u === gateUnit;
        if (nearBuilding || gate || !rectFree(rect, near, 0)) {
          current = null;
          if (gate && !nearBuilding && surface === 'lawn') {
            // A path of stepping stones from the gate inwards.
            for (let k = 0; k < 5; k++) {
              const q = sidePoint(block, side, YARD_INSET + 0.2 + k * 0.85, along);
              stones.push([q.x, q.z, side.nx ? 0.5 : 0.65, side.nx ? 0.65 : 0.5]);
            }
            const mid = sidePoint(block, side, YARD_INSET + 2.1, along);
            near.push({ x: mid.x, z: mid.z, hw: side.nx ? 2.4 : 0.6, hd: side.nx ? 0.6 : 2.4 });
          }
          continue;
        }
        runs.push({ kind, x: p.x, z: p.z, alongX: !side.nx, v: Math.floor(rng() * 1e6) });
        if (current) current.a1 = along;
        else series.push((current = { side, a0: along, a1: along }));
      }
    });
    for (const s of series) {
      const p = sidePoint(block, s.side, YARD_INSET, (s.a0 + s.a1) / 2);
      const half = (s.a1 - s.a0 + RUN_UNIT) / 2;
      const hw = s.side.nx ? 0.15 : half;
      const hd = s.side.nx ? half : 0.15;
      obstacles.push({ x: p.x, z: p.z, hw, hd, r: Math.max(hw, hd) });
      near.push({ x: p.x, z: p.z, hw: s.side.nx ? 0.1 : half, hd: s.side.nx ? half : 0.1 });
    }
  }

  // --- Furniture along the four sides: lamps, trees, benches, bins ---------------------------
  const centreWeights = CENTER[style];
  for (const side of SIDES) {
    const slot = (inset, along, type, extra) => {
      const p = sidePoint(block, side, inset, along);
      return put(type, p.x, p.z, side.yaw, 0.14, HALF, extra);
    };
    for (const along of [-4.2, 4.2]) {
      const roll = rng();
      if (roll < LAMP_CHANCE[style]) slot(0.75, along, 'lamp');
      else if (rng() < TREE_CHANCE[style]) slot(0.8, along, 'tree');
      else if (rng() < 0.5) slot(0.75, along, 'bin');
    }
    const centre = pickWeighted(centreWeights, rng);
    if (centre === 'barrels') {
      slot(1.0, (rng() - 0.5) * 3, 'barrels');
    } else if (centre === 'tree') {
      slot(0.8, (rng() - 0.5) * 2, 'tree');
    } else if (centre !== 'none') {
      slot(centre === 'bench' ? 0.9 : centre === 'busStop' ? 1.0 : 0.8, (rng() - 0.5) * 2, centre);
    }
  }
  // Corners: the corner of a crossing (a signal, a sign, a bin).
  for (const [sx, sz] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    const type = pickWeighted(CORNER[style], rng);
    if (type === 'none') continue;
    const x = block.x + sx * (HALF - 0.75);
    const z = block.z + sz * (HALF - 0.75);
    const yaw = Math.atan2(sx, sz);
    put(type, x, z, type === 'barrier' ? (rng() < 0.5 ? 0 : Math.PI / 2) : yaw, 0.14, HALF);
  }

  // --- The yard: what the inside of the block holds ------------------------------------------
  const scaleSet = (item, s) => item && (item.s = s);
  if (surface === 'lawn' || surface === 'park') {
    const big = surface === 'park';
    const trees = big
      ? 5 + Math.floor(rng() * 4)
      : style === 'town'
        ? 2 + Math.floor(rng() * 2)
        : Math.floor(rng() * 2);
    for (let i = 0; i < trees; i++) scaleSet(inYard('tree', 16), 1.25 + rng() * 0.6);
    const beds = big ? 3 : 2 + Math.floor(rng() * 3);
    for (let i = 0; i < beds; i++) inYard('flowerBed');
    const bushes = 3 + Math.floor(rng() * 4);
    for (let i = 0; i < bushes; i++) scaleSet(inYard('bush'), 0.8 + rng() * 0.7);
    if (big && rng() < 0.6) inYard('fountain', 20);
    if (style === 'town' && rng() < 0.3) inYard('well', 20);
    if (style === 'town' && rng() < 0.4) inYard('shed', 20);
    if (style === 'town' && rng() < 0.35) {
      for (let i = 0; i < 1 + Math.floor(rng() * 3); i++) inYard('hay');
    }
    if (rng() < (big ? 0.7 : 0.3)) inYard('picnic');
    if (rng() < 0.5) inYard('bench');
    if (big) {
      inYard('bench');
      inYard('bin');
    }
  } else if (surface === 'plaza') {
    const trees = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < trees; i++) scaleSet(inYard('tree', 16), 1.1 + rng() * 0.4);
    for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) inYard('bench');
    for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) inYard('planter');
    if (rng() < 0.25) inYard('fountain', 20);
    for (let i = 0; i < 2; i++) inYard('bin');
    if (rng() < 0.5) inYard('bikeRack');
  } else {
    // Industrial yard.
    const containers = 1 + Math.floor(rng() * 3);
    for (let i = 0; i < containers; i++) {
      const c = inYard('container', 16);
      if (c && rng() < 0.35) c.stacked = true;
    }
    for (let i = 0; i < 2 + Math.floor(rng() * 3); i++) inYard('pallet');
    for (let i = 0; i < 1 + Math.floor(rng() * 2); i++) inYard('barrels');
    for (let i = 0; i < 1 + Math.floor(rng() * 2); i++) inYard('pipe', 16);
    if (rng() < 0.5) inYard('tank', 20);
    for (let i = 0; i < 1 + Math.floor(rng() * 3); i++) inYard('barrier');
    if (rng() < 0.6) inYard('forklift', 16);
    if (rng() < 0.5) inYard('dumpster', 16);
  }

  return { surface, items, runs, stones, obstacles, yard: { half: YARD, lift: liftYard } };
}

/**
 * Parked cars along the roads: a { x, z, yaw, v } on the kerb side of a road segment, at most one
 * per side of a segment. Returns the cars and their obstacles; none on a road in `blocked`.
 */
export function planCars({ m, rng, chance = 0.45 }) {
  const cars = [];
  for (const seg of roadSegments(m)) {
    if (seg.to - seg.from < 4.5) continue;
    for (const side of [1, -1]) {
      if (rng() >= chance) continue;
      const along = seg.from + 2.3 + rng() * (seg.to - seg.from - 4.6);
      const across = seg.k * STREET_PITCH + side * (ROAD_WIDTH / 2 - 0.2 - 0.85);
      const x = seg.horizontal ? along : across;
      const z = seg.horizontal ? across : along;
      const yaw = (seg.horizontal ? Math.PI / 2 : 0) + (rng() < 0.5 ? 0 : Math.PI);
      const ob = obstacleOf('car', x, z, yaw);
      cars.push({ type: 'car', x, z, yaw, lift: 0.07, v: Math.floor(rng() * 1e6), obstacle: ob });
    }
  }
  return cars;
}

/** Manhole covers on the roads: { x, z, v }, in the lanes (never on the centre line, where coins lie). */
export function planManholes({ m, rng, count }) {
  const segments = roadSegments(m);
  const out = [];
  for (let i = 0; i < count; i++) {
    const seg = segments[Math.floor(rng() * segments.length)];
    const along = seg.from + 1 + rng() * (seg.to - seg.from - 2);
    const across = seg.k * STREET_PITCH + (rng() < 0.5 ? -1 : 1) * (0.9 + rng() * 0.6);
    out.push({
      x: seg.horizontal ? along : across,
      z: seg.horizontal ? across : along,
      v: Math.floor(rng() * 1e6),
    });
  }
  return out;
}
