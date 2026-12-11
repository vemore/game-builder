// The dress of the island world (GB-177): what makes each island theme look alive. A foam line
// along the coast, a trail from the start, patches of darker and lighter ground, thousands of
// grass tufts and flowers (drawn with a few InstancedMesh), and per theme: a pond with reeds
// (grassland, forest, animals), a camp (forest), fields, a barn and fences (farm), a lighthouse,
// a pier, umbrellas and sand castles (ocean), a treasure spot, torches and a pirate flag
// (pirates). Everything is placed with the ctx rng, so the same seed gives the same island.
// Two steps: `begin` puts the big, solid things first (they are obstacles the models of the
// kit avoid), `finish` strews the small ones around what is there.
import * as THREE from 'three';
import { SEA_LEVEL } from '../terrain.js';
import { scatterDetails } from '../decor.js';
import {
  blockedBy,
  createDecals,
  createDress,
  distanceToPolyline,
  flavorOf,
  gaussian,
  strew,
  jitterColor,
  smoothPoints,
  windingPath,
} from './dress-kit.js';
import { discSampler } from './spots.js';
import * as P from './dress-props.js';

const TAU = Math.PI * 2;
const FLAVORS = ['grassland', 'forest', 'farm', 'ocean', 'pirates', 'animals'];

/** What each island theme looks like: colours of the trail, patches and plants, how much grows. */
export const ISLAND_LOOKS = {
  grassland: {
    trail: ['#d2ae72', '#bf9a5e'],
    dark: 1.1,
    flowers: ['#ff6f91', '#ffd23f', '#ffffff', '#b388ff', '#ff9a3c', '#6ec6ff'],
    tufts: 520,
    clumps: 11,
    bushes: 26,
    bushDots: '#ff7aa8',
    mushrooms: 0.3,
    groves: 3,
    treeBoost: 1,
    sand: false,
  },
  forest: {
    trail: ['#a98557', '#8e6d43'],
    dark: 1.25,
    flowers: ['#ffffff', '#b388ff', '#6ec6ff', '#ffd23f'],
    tufts: 520,
    clumps: 5,
    bushes: 36,
    bushDots: '#d8382f',
    mushrooms: 1,
    groves: 5,
    treeBoost: 1.35,
    sand: false,
  },
  farm: {
    trail: ['#c9a572', '#b08f5c'],
    dark: 1.1,
    flowers: ['#ffd23f', '#ffffff', '#ff9a3c'],
    tufts: 420,
    clumps: 6,
    bushes: 14,
    bushDots: null,
    mushrooms: 0.1,
    groves: 2,
    treeBoost: 0.8,
    sand: false,
  },
  animals: {
    trail: ['#cfa970', '#b8925c'],
    dark: 1.1,
    flowers: ['#ff6f91', '#ffd23f', '#ffffff', '#ff9a3c', '#b388ff'],
    tufts: 520,
    clumps: 10,
    bushes: 26,
    bushDots: '#ffd23f',
    mushrooms: 0.2,
    groves: 3,
    treeBoost: 0.9,
    sand: false,
  },
  ocean: {
    trail: ['#d1b676', '#bba060'],
    dark: 1.0,
    flowers: ['#ff9ac2', '#ffffff', '#ffd23f'],
    tufts: 200,
    clumps: 4,
    bushes: 12,
    bushDots: '#ff9ac2',
    mushrooms: 0,
    groves: 2,
    treeBoost: 1,
    sand: true,
  },
  pirates: {
    trail: ['#bf9a58', '#a98448'],
    dark: 1.0,
    flowers: ['#ffd23f', '#ffffff'],
    tufts: 200,
    clumps: 3,
    bushes: 14,
    bushDots: null,
    mushrooms: 0,
    groves: 2,
    treeBoost: 1,
    sand: true,
  },
};

/**
 * The foam line of the coast: the contour of the sea level as a closed polyline (pure given the
 * height function: tested in Node).
 */
export function coastLine(heightAt, radius, count = 90, level = 0.15) {
  const pts = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    const cx = Math.cos(a);
    const cz = Math.sin(a);
    const limit = radius * 1.8;
    let lo;
    let hi;
    // Walk out from the centre to the first point below the level, then bisect.
    let r = radius * 0.3;
    while (r < limit && heightAt(cx * r, cz * r) > level) r += radius * 0.04;
    if (r >= limit) continue;
    lo = r - radius * 0.04;
    hi = r;
    for (let k = 0; k < 8; k++) {
      const mid = (lo + hi) / 2;
      if (heightAt(cx * mid, cz * mid) > level) lo = mid;
      else hi = mid;
    }
    pts.push({ x: cx * hi, z: cz * hi });
  }
  return pts;
}

/**
 * The trail from the start: a winding path to a spot inland. Tries 18 directions and keeps the
 * one that stays on dry land the longest. Returns control points, or [] when there is no land.
 */
export function pickTrail({ rng, heightAt, spawn, radius, minHeight = 0.9, blocked }) {
  let best = null;
  let bestScore = -1;
  for (let k = 0; k < 18; k++) {
    const a = rng() * TAU;
    const dist = radius * (0.5 + rng() * 0.2);
    const to = { x: spawn.x + Math.cos(a) * dist, z: spawn.z + Math.sin(a) * dist };
    const pts = windingPath(rng, spawn, to, 4, 0.16);
    const line = smoothPoints(pts, 36);
    let score = 0;
    let ok = true;
    for (const p of line) {
      if (heightAt(p.x, p.z) < minHeight || Math.hypot(p.x, p.z) > radius * 0.8) {
        ok = false;
        break;
      }
      if (blocked?.(p.x, p.z)) {
        ok = false;
        break;
      }
      score += 1;
    }
    if (ok && score > bestScore) {
      best = pts;
      bestScore = score;
    }
  }
  return best ?? [];
}

export function dressIsland(ctx, spawn) {
  const { values, radius, heightAt, rng, obstacles, kit } = ctx;
  const flavor = flavorOf(values, 'island');
  const look = ISLAND_LOOKS[flavor] ?? ISLAND_LOOKS.grassland;
  const dress = createDress(ctx);
  const decals = createDecals(heightAt);
  const rr = dress.rr;
  const ground = new THREE.Color(values.groundColor ?? '#6bbf59');
  const landMin = look.sand ? 0.5 : 0.95;
  const landAt = (x, z, lo = landMin, hi = 4.0) => {
    const h = heightAt(x, z);
    return h >= lo && h <= hi;
  };
  const free = (x, z, margin = 0.6) =>
    Math.hypot(x - spawn.x, z - spawn.z) > 3 + margin && !blockedBy(obstacles, x, z, margin);
  const onTrail = (x, z, m = 1.2) => trail.length > 1 && distanceToPolyline(x, z, trailLine) < m;
  const inDisc = discSampler(radius * 0.86);

  /** The flattest free spot of a w x d footprint on dry land, or null. */
  const flatSpot = (w, d, { minD = 8, maxR = 0.62, lo = 1.0, hi = 3.0, tries = 60 } = {}) => {
    let best = null;
    let bestRange = Infinity;
    for (let i = 0; i < tries; i++) {
      const a = rng() * TAU;
      const dist = Math.sqrt(rng()) * radius * maxR;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      if (Math.hypot(x - spawn.x, z - spawn.z) < minD) continue;
      let min = Infinity;
      let max = -Infinity;
      let bad = false;
      for (const fx of [-0.5, 0, 0.5]) {
        for (const fz of [-0.5, 0, 0.5]) {
          const px = x + fx * w;
          const pz = z + fz * d;
          const h = heightAt(px, pz);
          min = Math.min(min, h);
          max = Math.max(max, h);
          if (h < lo || h > hi || blockedBy(obstacles, px, pz, 1.2)) bad = true;
        }
      }
      if (
        bad ||
        (trail.length > 1 && distanceToPolyline(x, z, trailLine) < Math.max(w, d) / 2 + 1.5)
      )
        continue;
      if (max - min < bestRange) {
        bestRange = max - min;
        best = { x, z, range: bestRange };
      }
    }
    return best;
  };

  // --- Coast foam (flat on the sea) ---------------------------------------------------------
  const foam = createDecals(() => SEA_LEVEL);
  const coast = coastLine(heightAt, radius);
  if (coast.length > 8) {
    const loop = [...coast, coast[0], coast[1]];
    foam.ribbon('#c8edf3', 0.045, loop, 2.6, { step: 1.2, columns: 2, edge: '#a9e0ea' });
    foam.ribbon('#ffffff', 0.07, loop, 0.9, {
      step: 1.2,
      columns: 2,
      wobble: 1,
      rng,
      edge: '#eefbfd',
    });
  }

  // --- The trail ----------------------------------------------------------------------------
  const trail = pickTrail({ rng, heightAt, spawn, radius, minHeight: landMin + 0.1 });
  const trailLine = trail.length ? smoothPoints(trail, 60) : [];
  if (trail.length) {
    decals.ribbon(look.trail[0], 0.06, trail, 2.3, {
      edge: look.trail[1],
      wobble: 1,
      rng,
      step: 0.8,
    });
    // A round start so the trail does not begin with a point behind the hero.
    decals.blob(look.trail[0], 0.06, spawn.x, spawn.z, 2.0, {
      segments: 16,
      rings: 1,
      edge: look.trail[1],
    });
  }

  // --- Patches of ground: darker and lighter blobs break the flat colour --------------------
  const patchTones = [
    ground.clone().multiplyScalar(0.86),
    ground.clone().lerp(new THREE.Color('#ffffff'), 0.07),
    ground.clone().lerp(new THREE.Color('#f2e07a'), 0.12),
  ];
  const patchCount = look.sand ? 14 : 22;
  for (let i = 0; i < patchCount; i++) {
    const p = inDisc(rng);
    if (!landAt(p.x, p.z, look.sand ? 0.6 : 1.1, 3.4)) continue;
    const tone = look.sand
      ? jitterColor(i % 2 ? '#e8d6a0' : '#cfb272', rng, 0.04)
      : jitterColor(patchTones[i % 3], rng, 0.03);
    decals.blob(tone, 0.03 + (i % 3) * 0.01, p.x, p.z, rr(2.2, 5), {
      stretch: rr(0.6, 1),
      rot: rng() * Math.PI,
      wobble: 0.25,
      rng,
      segments: 14,
      rings: 1,
    });
  }

  const specials = [];

  // --- Pond with reeds and lilies (grassland, forest, animals, farm) ------------------------
  if (flavor !== 'ocean' && flavor !== 'pirates') {
    const waterhole = flavor === 'animals';
    const size = waterhole ? rr(4.2, 5.2) : rr(3, 4);
    const spot = flatSpot(size * 2.2, size * 2.2, { minD: 10, maxR: 0.6, lo: 1.2, hi: 2.6 });
    if (spot) {
      const rim = waterhole ? '#8a6b42' : '#a39060';
      decals.blob(rim, 0.05, spot.x, spot.z, size + 0.9, {
        stretch: 0.85,
        rot: 0.4,
        wobble: 0.18,
        rng,
        segments: 24,
        rings: 1,
      });
      decals.blob('#3fa7d6', 0.09, spot.x, spot.z, size, {
        stretch: 0.85,
        rot: 0.4,
        wobble: 0.18,
        rng,
        segments: 24,
        rings: 2,
        edge: '#5fc0e8',
      });
      decals.blob('#9be0f2', 0.12, spot.x - size * 0.25, spot.z - size * 0.2, size * 0.28, {
        stretch: 0.5,
        rot: 0.4,
        segments: 10,
        rings: 1,
      });
      dress.block(spot.x, spot.z, size * 0.9);
      specials.push(() => {
        const reeds = [P.reeds(rng), P.reeds(rng), P.reeds(rng)];
        const stones = [P.rock(rng, '#8d8f94', 0.4, 2), P.rock(rng, '#7d8086', 0.34, 1)];
        const lilies = [P.lily(rng), P.lily(rng)];
        const around = [];
        const stonePts = [];
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * TAU + rng() * 0.3;
          const d = size * (1.02 + rng() * 0.25);
          const x = spot.x + Math.cos(a) * d;
          const z = spot.z + Math.sin(a) * d * 0.85;
          if (i % 2 === 0) around.push({ x, z, s: rr(0.9, 1.4) });
          else stonePts.push({ x, z, s: rr(0.8, 1.4) });
        }
        strew(dress, reeds, around);
        strew(dress, stones, stonePts, { tint: () => new THREE.Color(1, 1, 1) });
        const pads = [];
        for (let i = 0; i < 6; i++) {
          const a = rng() * TAU;
          const d = Math.sqrt(rng()) * size * 0.7;
          pads.push({
            x: spot.x + Math.cos(a) * d,
            z: spot.z + Math.sin(a) * d * 0.85,
            y: heightAt(spot.x, spot.z) + 0.13,
            s: rr(0.9, 1.5),
          });
        }
        strew(dress, lilies, pads, { tint: () => new THREE.Color(1, 1, 1) });
      });
    }
  }

  // --- Theme by theme ----------------------------------------------------------------------
  const SPECIAL = {
    grassland() {
      // A picnic blanket with a basket, and a signpost at the start of the trail.
      const spot = flatSpot(5, 5, { minD: 7, maxR: 0.5 });
      if (spot) {
        decals.rect(
          '#ffffff',
          0.06,
          spot.x - 1.6,
          spot.z - 1.2,
          spot.x + 1.6,
          spot.z + 1.2,
          0.8,
          '#ffffff',
        );
        for (let i = 0; i < 4; i++) {
          decals.bar('#e8514f', 0.09, spot.x, spot.z - 0.9 + i * 0.6, 3.2, 0.3, 0);
        }
        for (let i = 0; i < 5; i++) {
          decals.bar('#e8514f', 0.1, spot.x - 1.2 + i * 0.6, spot.z, 0.3, 2.4, 0);
        }
        const basket = dress.prefab(P.picnicBasket());
        dress.place(basket, spot.x + 0.3, spot.z - 0.1, { ry: rr(0, TAU) });
      }
    },
    forest() {
      const spot = flatSpot(7, 7, { minD: 9, maxR: 0.55 });
      if (!spot) return;
      decals.blob('#8c6a3f', 0.05, spot.x, spot.z, 3.6, {
        wobble: 0.15,
        rng,
        segments: 18,
        rings: 1,
        edge: '#7a5c34',
      });
      decals.blob('#4a3b2a', 0.08, spot.x, spot.z, 1.1, { segments: 12, rings: 1 });
      const fire = P.campfire(rng);
      dress.place(dress.prefab(fire.lit, fire.glow), spot.x, spot.z, { collide: { r: 0.9 } });
      const tent = dress.prefab(P.tent('#3f7fd0', '#f2f2f2'));
      const ta = rr(0, TAU);
      dress.place(tent, spot.x + Math.cos(ta) * 3.6, spot.z + Math.sin(ta) * 3.6, {
        ry: -ta + Math.PI / 2 + Math.PI,
        collide: { r: 1.5 },
      });
      const log = dress.prefab(
        P.build((m) =>
          m.at(0, 0.28, 0, 0, () => m.cyl('#7a5230', 0, 0, 0, 0.28, 2.2, 'cyl', 0, 0, Math.PI / 2)),
        ),
      );
      for (const k of [1, 2]) {
        const a = ta + (k === 1 ? 1.5 : -1.5) + Math.PI;
        dress.place(log, spot.x + Math.cos(a) * 2.2, spot.z + Math.sin(a) * 2.2, {
          ry: -a + Math.PI / 2,
          collide: { r: 0.9 },
        });
      }
    },
    farm() {
      const barn = flatSpot(11, 9, { minD: 14, maxR: 0.55, lo: 1.1, hi: 2.6 });
      if (barn) {
        dress.place(dress.prefab(P.barn()), barn.x, barn.z, {
          ry: 0,
          collide: { hw: 3.1, hd: 2.35 },
        });
        dress.place(dress.prefab(P.silo()), barn.x + 5.2, barn.z - 0.5, { collide: { r: 1.4 } });
        decals.rect(
          '#a9885b',
          0.05,
          barn.x - 4,
          barn.z + 2.3,
          barn.x + 4,
          barn.z + 6,
          1.5,
          '#9a7a4f',
        );
        const bale = dress.prefab(P.hayBale(rng));
        const stack = dress.prefab(P.hayStack());
        dress.place(bale, barn.x - 4.2, barn.z + 3.6, { ry: rr(0, 0.5), collide: { r: 0.75 } });
        dress.place(bale, barn.x - 4.3, barn.z + 5, { ry: rr(0, 0.5), collide: { r: 0.75 } });
        dress.place(stack, barn.x + 4.2, barn.z + 4.4, { collide: { r: 1.1 } });
      }
      // Two fenced fields, rows of soil with crops.
      const kinds = [
        ['wheat', 'wheat'],
        ['pumpkin', 'cabbage', 'carrot'],
      ];
      const fieldGeoms = [];
      for (let f = 0; f < 2; f++) {
        const w = f === 0 ? 14 : 10;
        const d = f === 0 ? 9 : 8;
        const spot = flatSpot(w + 3, d + 3, { minD: 10, maxR: 0.6, lo: 1.1, hi: 2.6 });
        if (!spot) continue;
        const x0 = Math.round(spot.x - w / 2);
        const z0 = Math.round(spot.z - d / 2);
        const x1 = x0 + w;
        const z1 = z0 + d;
        decals.rect('#7a5732', 0.05, x0, z0, x1, z1, 1.5, '#6b4a2a');
        const rows = Math.floor((d - 1.4) / 1.1);
        const pts = [];
        const row = f === 0 ? 'wheat' : null;
        for (let r = 0; r < rows; r++) {
          const z = z0 + 1 + r * 1.1;
          decals.bar(r % 2 ? '#8a6338' : '#6e4a28', 0.08, (x0 + x1) / 2, z, w - 1, 0.7, 0);
          const kind = row ?? kinds[1][r % kinds[1].length];
          const spacing = kind === 'wheat' ? 0.55 : 1.15;
          for (let x = x0 + 0.9; x < x1 - 0.6; x += spacing)
            pts.push({ x: x + rr(-0.06, 0.06), z: z + rr(-0.06, 0.06), kind });
        }
        fieldGeoms.push(pts);
        // Fence: sections along the four sides, a gap in the middle of the south side.
        const sections = [];
        const wallBoxes = [];
        const sideLine = (ax, az, bx, bz, skip) => {
          const len = Math.hypot(bx - ax, bz - az);
          const n = Math.round(len / 1.6);
          for (let i = 0; i < n; i++) {
            const t0 = i / n;
            const t1 = (i + 1) / n;
            const mx = ax + (bx - ax) * ((t0 + t1) / 2);
            const mz = az + (bz - az) * ((t0 + t1) / 2);
            if (skip?.(mx, mz)) continue;
            sections.push({
              x: mx,
              z: mz,
              ry: Math.abs(bx - ax) > 0.1 ? 0 : Math.PI / 2,
              s: len / n / 1.6,
            });
          }
          const horizontal = Math.abs(bx - ax) > 0.1;
          const cx = (ax + bx) / 2;
          const cz = (az + bz) / 2;
          if (!skip)
            wallBoxes.push(
              horizontal
                ? { x: cx, z: cz, hw: len / 2, hd: 0.2 }
                : { x: cx, z: cz, hw: 0.2, hd: len / 2 },
            );
          else {
            // A side with a gap: two boxes either side of the gap (3 wide).
            const gapC = (ax + bx) / 2;
            const half = (len - 3) / 4;
            if (horizontal) {
              wallBoxes.push(
                { x: ax + half, z: cz, hw: half, hd: 0.2 },
                { x: bx - half, z: cz, hw: half, hd: 0.2 },
              );
            } else {
              void gapC;
              wallBoxes.push(
                { x: cx, z: az + half, hw: 0.2, hd: half },
                { x: cx, z: bz - half, hw: 0.2, hd: half },
              );
            }
          }
        };
        const mid = (x0 + x1) / 2;
        sideLine(x0, z0, x1, z0);
        sideLine(x0, z1, x1, z1, (x) => Math.abs(x - mid) < 1.5);
        sideLine(x0, z0, x0, z1);
        sideLine(x1, z0, x1, z1);
        for (const b of wallBoxes) dress.block(b.x, b.z, Math.max(b.hw, b.hd), b.hw, b.hd);
        const sec = P.fenceSection(1.6);
        dress.instanced(
          sec,
          sections.map((s) => ({ ...s, tint: new THREE.Color(1, 1, 1) })),
          { shadow: false },
        );
        if (f === 0) {
          dress.place(dress.prefab(P.scarecrow()), (x0 + x1) / 2, z0 + 2.4, {
            collide: { r: 0.35 },
          });
        }
      }
      specials.push(() => {
        const kindsAll = ['wheat', 'pumpkin', 'cabbage', 'carrot'];
        const geoms = Object.fromEntries(
          kindsAll.map((k) => [k, [P.crop(rng, k), P.crop(rng, k)]]),
        );
        for (const pts of fieldGeoms) {
          for (const kind of kindsAll) {
            const sel = pts.filter((p) => p.kind === kind);
            if (sel.length) strew(dress, geoms[kind], sel, { sizes: [0.85, 1.15] });
          }
        }
      });
    },
    animals() {
      const house = flatSpot(4, 4, { minD: 8, maxR: 0.5 });
      if (house) {
        dress.place(dress.prefab(P.dogHouse()), house.x, house.z, {
          ry: rr(0, TAU),
          collide: { r: 1.0 },
        });
        const ball = dress.prefab(
          P.build((m) => {
            m.ball('#e8514f', 0, 0.4, 0, 0.4, 0.4, 0.4, 'ballRound');
            m.ball('#ffffff', 0, 0.4, 0, 0.405, 0.12, 0.405, 'ballRound');
          }),
        );
        dress.place(ball, house.x + 2.4, house.z + 1.2, { collide: { r: 0.4 } });
      }
      const stack = flatSpot(3, 3, { minD: 8, maxR: 0.55 });
      if (stack) dress.place(dress.prefab(P.hayStack()), stack.x, stack.z, { collide: { r: 1.1 } });
    },
    ocean() {
      // A lighthouse on high ground near the coast.
      let best = null;
      for (let i = 0; i < 80; i++) {
        const a = rng() * TAU;
        const d = radius * rr(0.5, 0.72);
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const h = heightAt(x, z);
        if (h < 1.3 || h > 3.4 || !free(x, z, 4) || onTrail(x, z, 4)) continue;
        if (!best || h > best.h) best = { x, z, h };
      }
      if (best) {
        const lh = P.lighthouse();
        dress.place(dress.prefab(lh.lit, lh.glow), best.x, best.z, {
          s: 0.85,
          collide: { r: 2.1 },
        });
        decals.blob('#bfae82', 0.05, best.x, best.z, 4.2, {
          wobble: 0.12,
          rng,
          segments: 16,
          rings: 1,
        });
      }
      // Beach umbrellas with towels, sand castles.
      for (let i = 0; i < 3; i++) {
        const spot = flatSpot(5, 5, { minD: 7, maxR: 0.72, lo: 0.7, hi: 1.8 });
        if (!spot) continue;
        const umb = P.umbrella(['#ef4b4b', '#2f8fd8', '#ffb400'][i], '#ffffff');
        dress.place(dress.prefab(umb), spot.x, spot.z, { ry: rr(0, TAU), collide: { r: 0.3 } });
        const a = rr(0, Math.PI);
        decals.bar(
          ['#ff6f91', '#4fc3f7', '#ffd23f'][i],
          0.07,
          spot.x + 1.1,
          spot.z + 0.2,
          1.9,
          0.75,
          a,
        );
        decals.bar('#ffffff', 0.09, spot.x + 1.1, spot.z + 0.2, 1.9, 0.18, a);
      }
      for (let i = 0; i < 2; i++) {
        const spot = flatSpot(3, 3, { minD: 6, maxR: 0.72, lo: 0.7, hi: 1.8 });
        if (spot)
          dress.place(dress.prefab(P.sandcastle()), spot.x, spot.z, {
            s: rr(0.9, 1.2),
            collide: { r: 1.0 },
          });
      }
    },
    pirates() {
      // Treasure spot: a red X, a dug mound, an open chest, a shovel; a skull flag; torches.
      const spot = flatSpot(7, 7, { minD: 12, maxR: 0.6, lo: 0.8, hi: 2.4 });
      if (spot) {
        decals.blob('#b5934e', 0.05, spot.x, spot.z, 3.2, {
          wobble: 0.15,
          rng,
          segments: 16,
          rings: 1,
        });
        decals.bar('#c0352b', 0.1, spot.x, spot.z, 2.6, 0.38, Math.PI / 4);
        decals.bar('#c0352b', 0.1, spot.x, spot.z, 2.6, 0.38, -Math.PI / 4);
        const chest = dress.prefab(
          P.build((m) => {
            m.box('#8a5a2e', 0, 0, 0, 1.3, 0.7, 0.85);
            m.box('#d4a62a', -0.45, 0, 0, 0.12, 0.72, 0.87);
            m.box('#d4a62a', 0.45, 0, 0, 0.12, 0.72, 0.87);
            m.at(0, 0.7, -0.42, 0, () => m.box('#9a6634', 0, 0, 0, 1.3, 0.35, 0.85, 0, -1.1));
            m.ball('#ffd23f', -0.2, 0.7, 0, 0.3, 0.14, 0.28, 'ico');
            m.ball('#ffe27a', 0.2, 0.74, 0.05, 0.26, 0.12, 0.24, 'ico');
          }),
        );
        dress.place(chest, spot.x + 1.9, spot.z - 0.3, { ry: 0.3, collide: { r: 0.8 } });
        dress.place(
          dress.prefab(P.build((m) => m.ball('#8a6a3a', 0, 0, 0, 1.0, 0.45, 0.8, 'ico'))),
          spot.x - 1.6,
          spot.z + 1.2,
          { collide: { r: 0.9 } },
        );
        const shovel = dress.prefab(
          P.build((m) => {
            m.limb('#7a5a36', 0, 0, 0, 1.6, 0.05, 0, 0.35, 'cyl');
            m.box('#8f969e', 0, 1.45, 0.17, 0.3, 0.38, 0.05);
          }),
        );
        dress.place(shovel, spot.x - 2.3, spot.z + 0.6, { ry: 0.5 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * TAU + Math.PI / 4;
          const torch = P.buildBoth((lit, glow) => {
            lit.cyl('#6b4a2c', 0, 0, 0, 0.07, 1.6);
            lit.cyl('#33363f', 0, 1.5, 0, 0.14, 0.2);
            glow.cyl('#ff9f1c', 0, 1.7, 0, 0.14, 0.4, 'cone');
            glow.cyl('#ffd23f', 0, 1.7, 0, 0.08, 0.28, 'cone');
          });
          dress.place(
            dress.prefab(torch.lit, torch.glow),
            spot.x + Math.cos(a) * 3.7,
            spot.z + Math.sin(a) * 3.7,
            { collide: { r: 0.2 } },
          );
        }
        // The trail of footprints ends at the X.
        trailEnd = { x: spot.x, z: spot.z };
      }
      const flagSpot = flatSpot(3, 3, { minD: 8, maxR: 0.6, lo: 0.8, hi: 2.4 });
      if (flagSpot) {
        const flag = dress.prefab(
          P.build((m) => {
            m.cyl('#6b4a2c', 0, 0, 0, 0.1, 5);
            m.box('#1c1c24', 0.85, 3.6, 0, 1.7, 1.1, 0.06);
            m.ball('#f4f1e6', 0.85, 4.15, 0.05, 0.22, 0.22, 0.08, 'ballRound');
            m.limb('#f4f1e6', 0.85, 4.0, 0.05, 0.9, 0.05, 0, Math.PI / 2 - 0.5, 'cyl');
            m.ball('#1c1c24', 0.78, 4.18, 0.1, 0.05, 0.05, 0.05, 'ico');
            m.ball('#1c1c24', 0.92, 4.18, 0.1, 0.05, 0.05, 0.05, 'ico');
            m.box('#f4f1e6', 0.85, 3.73, 0.04, 0.5, 0.06, 0.04, 0.5);
            m.box('#f4f1e6', 0.85, 3.73, 0.04, 0.5, 0.06, 0.04, -0.5);
          }),
        );
        dress.place(flag, flagSpot.x, flagSpot.z, { ry: rr(0, TAU), collide: { r: 0.25 } });
      }
      const balls = flatSpot(3, 3, { minD: 8, maxR: 0.7, lo: 0.7, hi: 2.0 });
      if (balls) {
        const pile = dress.prefab(
          P.build((m) => {
            let y = 0.22;
            for (let layer = 3; layer >= 1; layer--) {
              for (let i = 0; i < layer; i++) {
                for (let j = 0; j < layer; j++) {
                  m.ball(
                    '#2e3036',
                    (i - (layer - 1) / 2) * 0.5,
                    y,
                    (j - (layer - 1) / 2) * 0.5,
                    0.23,
                    0.23,
                    0.23,
                    'ico',
                  );
                }
              }
              y += 0.4;
            }
          }),
        );
        dress.place(pile, balls.x, balls.z, { collide: { r: 0.9 } });
      }
      for (let i = 0; i < 2; i++) {
        const barrels = flatSpot(3, 3, { minD: 8, maxR: 0.7, lo: 0.7, hi: 2.0 });
        if (!barrels) continue;
        const group = dress.prefab(
          P.build((m) => {
            for (const [x, z] of [
              [0, 0],
              [0.9, 0.2],
              [0.4, -0.85],
            ]) {
              m.cyl('#8a5a2e', x, 0, z, 0.42, 0.95, 'cylRound');
              m.cyl('#3a3a44', x, 0.2, z, 0.435, 0.08, 'cylRound');
              m.cyl('#3a3a44', x, 0.7, z, 0.435, 0.08, 'cylRound');
            }
          }),
        );
        dress.place(group, barrels.x, barrels.z, { ry: rr(0, TAU), collide: { r: 1.3 } });
      }
    },
  };
  let trailEnd = null;
  SPECIAL[flavor]?.();

  // --- Pier (ocean, pirates): along an axis, from the beach out to sea ------------------------
  if (flavor === 'ocean' || flavor === 'pirates') {
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    const start = Math.floor(rng() * 4);
    for (let k = 0; k < 4; k++) {
      const [dx, dz] = dirs[(start + k) % 4];
      let t = radius * 0.3;
      while (t < radius * 1.6 && heightAt(dx * t, dz * t) > 0.45) t += 0.4;
      if (t >= radius * 1.6) continue;
      const length = 8.5;
      const x0 = dx * (t - 1.4);
      const z0 = dz * (t - 1.4);
      const cx = dx * (t - 1.4 + length / 2);
      const cz = dz * (t - 1.4 + length / 2);
      if (blockedBy(obstacles, cx, cz, 2) || Math.hypot(x0 - spawn.x, z0 - spawn.z) < 8) continue;
      const pier = dress.prefab(P.pier(length, 2.4, 0.75));
      const ry = dx === 1 ? 0 : dx === -1 ? Math.PI : dz === 1 ? -Math.PI / 2 : Math.PI / 2;
      dress.place(pier, x0, z0, { ry, y: 0 });
      const box = dx !== 0 ? { hw: length / 2, hd: 1.3 } : { hw: 1.3, hd: length / 2 };
      dress.block(cx, cz, Math.max(box.hw, box.hd), box.hw, box.hd);
      // A boat moored beside it.
      const boat = dress.prefab(
        P.build((m) => {
          m.box('#a0522d', 0, 0, 0, 3, 0.5, 1.2);
          m.box('#c9824a', 0, 0.5, 0, 2.8, 0.16, 1.0);
          m.box('#ffffff', 0, 0.2, 0.61, 3.02, 0.1, 0.02);
        }),
        null,
      );
      dress.place(boat, cx + dz * 2.3 - dx * 0.5, cz + dx * 2.3 - dz * 0.5, {
        ry: dx !== 0 ? 0.08 : Math.PI / 2,
        y: SEA_LEVEL - 0.15,
      });
      break;
    }
  }

  return {
    flavor,
    trail,
    /** Is (x, z) on the trail (a model should not stand there)? */
    onTrail,
    run() {
      // Build the geometries of the instanced pieces and strew them.
      const { rng: r } = dress;
      const lookFlavor = look;
      const small = (x, z, extra = 0.4) => free(x, z, extra) && !onTrail(x, z, 1.1);

      // Footprints along the trail (pirates) and paw prints (animals).
      if ((flavor === 'pirates' || flavor === 'animals') && trailLine.length > 4) {
        const line = trailEnd ? [...trailLine.slice(0, trailLine.length - 6), trailEnd] : trailLine;
        const pts = smoothPoints(line, Math.floor(line.length * 2.2));
        const prints = [];
        for (let i = 2; i < pts.length - 1; i += 2) {
          const a = pts[i];
          const b = pts[i + 1];
          const ang = Math.atan2(b.x - a.x, b.z - a.z);
          const side = (i / 2) % 2 ? 1 : -1;
          prints.push({
            x: a.x + Math.cos(ang) * 0.45 * side,
            z: a.z - Math.sin(ang) * 0.45 * side,
            ry: ang,
            s: 1,
          });
        }
        const print =
          flavor === 'pirates'
            ? P.build((m) => {
                m.ball('#9a7c42', 0, 0.02, -0.15, 0.17, 0.03, 0.26, 'ico');
                m.ball('#9a7c42', 0, 0.02, 0.22, 0.14, 0.03, 0.16, 'ico');
              })
            : P.build((m) => {
                m.ball('#6e5a38', 0, 0.02, 0, 0.2, 0.03, 0.17, 'ico');
                for (let i = 0; i < 4; i++)
                  m.ball(
                    '#6e5a38',
                    (i - 1.5) * 0.14,
                    0.02,
                    0.24 - Math.abs(i - 1.5) * 0.06,
                    0.06,
                    0.03,
                    0.07,
                    'ico',
                  );
              });
        strew(dress, [print], prints, { tint: () => new THREE.Color(1, 1, 1) });
      }

      // Tufts of grass, three shapes.
      const tuftColors = lookFlavor.sand
        ? ['#a8b862', '#8fae55', '#c2c46f']
        : ['#4f9d4a', '#69b552', '#3f8a45'];
      const tufts = tuftColors.map((c) => P.tuft(r, c, lookFlavor.sand ? 0.8 : 0.7));
      const tuftPts = [];
      for (let i = 0; i < lookFlavor.tufts * 3 && tuftPts.length < lookFlavor.tufts; i++) {
        const p = inDisc(r);
        if (!landAt(p.x, p.z, lookFlavor.sand ? 0.55 : 0.8, 3.6) || !small(p.x, p.z, 0.2)) continue;
        tuftPts.push(p);
      }
      strew(dress, tufts, tuftPts, { sizes: [0.8, 1.4] });

      // Clumps of flowers, one colour each.
      const flowerGeoms = lookFlavor.flowers.map((c) => P.flower(r, c, 0.55));
      const flowerPts = flowerGeoms.map(() => []);
      for (let c = 0; c < lookFlavor.clumps; c++) {
        const centre = inDisc(r);
        if (!landAt(centre.x, centre.z, 1.0, 3.2)) continue;
        const colour = Math.floor(r() * flowerGeoms.length);
        const count = 12 + Math.floor(r() * 14);
        for (let i = 0; i < count; i++) {
          const x = centre.x + gaussian(r) * 1.4;
          const z = centre.z + gaussian(r) * 1.4;
          if (!landAt(x, z, 0.9, 3.4) || !small(x, z, 0.15)) continue;
          // Mostly the clump colour, a few others.
          flowerPts[r() < 0.8 ? colour : Math.floor(r() * flowerGeoms.length)].push({ x, z });
        }
      }
      flowerGeoms.forEach((g, i) =>
        strew(dress, [g], flowerPts[i], {
          sizes: [0.9, 1.5],
          tint: () => new THREE.Color(1, 1, 1),
        }),
      );

      // Bushes (low, not solid).
      const bushGeoms = [0, 1, 2].map((i) =>
        P.bush(r, ['#3f9a45', '#4fae52', '#2f8a46'][i], lookFlavor.bushDots),
      );
      const bushPts = [];
      for (let i = 0; i < lookFlavor.bushes * 4 && bushPts.length < lookFlavor.bushes; i++) {
        const p = inDisc(r);
        if (!landAt(p.x, p.z, lookFlavor.sand ? 0.8 : 1.1, 3.4) || !small(p.x, p.z, 0.9)) continue;
        bushPts.push(p);
      }
      strew(dress, bushGeoms, bushPts, { sizes: [0.8, 1.5] });

      // Rocks: on the beach and a few inland.
      const rockGeoms = [
        P.rock(r, '#8f9096', 0.5, 2),
        P.rock(r, '#a0a1a6', 0.4, 1),
        P.rock(r, '#7d7f86', 0.6, 3),
      ];
      const sandRocks = [P.rock(r, '#b8a98a', 0.45, 2), P.rock(r, '#a79a7e', 0.35, 1)];
      const rockPts = [];
      const beachPts = [];
      for (let i = 0; i < 600 && (rockPts.length < 26 || beachPts.length < 46); i++) {
        const p = discSampler(radius * 1.0)(r);
        const h = heightAt(p.x, p.z);
        if (!small(p.x, p.z, 0.5)) continue;
        if (h > 0.25 && h < 0.8 && beachPts.length < 46) beachPts.push(p);
        else if (h > 1.4 && h < 3.4 && rockPts.length < 26) rockPts.push(p);
      }
      strew(dress, rockGeoms, rockPts, { sizes: [0.8, 1.5], tint: () => new THREE.Color(1, 1, 1) });
      strew(
        dress,
        lookFlavor.sand ? [...sandRocks, ...rockGeoms.slice(0, 1)] : sandRocks,
        beachPts,
        { sizes: [0.7, 1.4], tint: () => new THREE.Color(1, 1, 1) },
      );

      // Mushrooms and ferns around the trees (the obstacles the kit placed).
      const trees = obstacles.filter(
        (o) => o.hw === undefined && o.r >= 0.6 && landAt(o.x, o.z, 1.0, 3.6),
      );
      if (lookFlavor.mushrooms > 0 && trees.length) {
        const caps = ['#c22a22', '#e8873a', '#b57edc', '#e8d6a0'];
        const mush = caps.map((c, i) => P.mushroom(r, c, i !== 3));
        const mpts = [];
        const count = Math.round(trees.length * 2.2 * lookFlavor.mushrooms);
        for (let i = 0; i < count; i++) {
          const t = trees[Math.floor(r() * trees.length)];
          const a = r() * TAU;
          const d = t.r + 0.4 + r() * 1.2;
          const x = t.x + Math.cos(a) * d;
          const z = t.z + Math.sin(a) * d;
          if (landAt(x, z, 1.0, 3.6) && small(x, z, 0.15)) mpts.push({ x, z });
        }
        strew(dress, mush, mpts, { sizes: [0.8, 1.6], tint: () => new THREE.Color(1, 1, 1) });
      }
      if (flavor === 'forest' && trees.length) {
        const ferns = [P.fern(r, '#2f8a44'), P.fern(r, '#3f9a4e'), P.fern(r, '#287a3c')];
        const fpts = [];
        for (let i = 0; i < trees.length * 3; i++) {
          const t = trees[Math.floor(r() * trees.length)];
          const a = r() * TAU;
          const d = t.r + 0.5 + r() * 2.2;
          const x = t.x + Math.cos(a) * d;
          const z = t.z + Math.sin(a) * d;
          if (landAt(x, z, 1.0, 3.6) && small(x, z, 0.2)) fpts.push({ x, z });
        }
        strew(dress, ferns, fpts, { sizes: [0.9, 1.6] });
      }

      // Beach life: shells, starfish, driftwood, buoys, rocks in the sea, palms.
      if (lookFlavor.sand) {
        const shells = [P.shell(r), P.shell(r), P.shell(r)];
        const stars = [P.starfish(r), P.starfish(r)];
        const wood = [P.driftwood(r), P.driftwood(r)];
        const sp = [];
        const st = [];
        const wd = [];
        for (let i = 0; i < 700 && (sp.length < 60 || st.length < 18 || wd.length < 10); i++) {
          const p = discSampler(radius * 1.0)(r);
          const h = heightAt(p.x, p.z);
          if (h < 0.15 || h > 1.0 || !small(p.x, p.z, 0.4)) continue;
          if (sp.length < 60 && r() < 0.5) sp.push(p);
          else if (st.length < 18 && r() < 0.4) st.push(p);
          else if (wd.length < 10) wd.push(p);
        }
        strew(dress, shells, sp, { sizes: [0.9, 1.6], tint: () => new THREE.Color(1, 1, 1) });
        strew(dress, stars, st, { sizes: [0.9, 1.5], tint: () => new THREE.Color(1, 1, 1) });
        strew(dress, wood, wd, { sizes: [0.9, 1.4], tint: () => new THREE.Color(1, 1, 1) });

        const palms = [P.palm(r, 4.6), P.palm(r, 5.4), P.palm(r, 4.0)];
        const pp = [];
        for (let i = 0; i < 400 && pp.length < (flavor === 'ocean' ? 7 : 10); i++) {
          const p = discSampler(radius * 0.95)(r);
          const h = heightAt(p.x, p.z);
          if (h < 0.6 || h > 1.8 || !small(p.x, p.z, 1.6)) continue;
          pp.push(p);
          dress.block(p.x, p.z, 0.4);
        }
        strew(dress, palms, pp, { sizes: [0.9, 1.3], tint: () => new THREE.Color(1, 1, 1) });
        const shadows = dress; // palms cast shadows through their own meshes? (instanced: none)
        void shadows;
      }
      if (flavor === 'ocean') {
        const buoy = P.buoy();
        const bp = [];
        const seaRocks = [P.rock(r, '#6f747c', 1.0, 3), P.rock(r, '#7d8289', 0.8, 2)];
        const rp = [];
        for (let i = 0; i < 300 && (bp.length < 9 || rp.length < 10); i++) {
          const a = r() * TAU;
          const d = radius * (1.05 + r() * 0.5);
          const x = Math.cos(a) * d;
          const z = Math.sin(a) * d;
          const h = heightAt(x, z);
          if (h > SEA_LEVEL - 0.7 || blockedBy(obstacles, x, z, 3)) continue;
          if (bp.length < 9 && r() < 0.55) bp.push({ x, z, y: SEA_LEVEL - 0.06 });
          else if (rp.length < 10) rp.push({ x, z, y: SEA_LEVEL - 0.35 });
        }
        strew(dress, [buoy], bp, { sizes: [1.0, 1.4], tint: () => new THREE.Color(1, 1, 1) });
        strew(dress, seaRocks, rp, { sizes: [0.9, 1.8], tint: () => new THREE.Color(1, 1, 1) });
      }
      if (flavor === 'pirates') {
        // Bones and skulls, an old rope.
        const bones = P.build((m) => {
          m.box('#efe8d4', 0, 0, 0, 0.7, 0.07, 0.07, 0.3);
          m.box('#efe8d4', 0.1, 0, 0.05, 0.6, 0.07, 0.07, -0.5);
          m.ball('#efe8d4', 0.3, 0.1, 0.1, 0.17, 0.14, 0.15, 'ballRound');
        });
        const bp = [];
        for (let i = 0; i < 200 && bp.length < 7; i++) {
          const p = inDisc(r);
          if (landAt(p.x, p.z, 0.8, 2.6) && small(p.x, p.z, 0.5)) bp.push(p);
        }
        strew(dress, [bones], bp, { sizes: [1, 1.4], tint: () => new THREE.Color(1, 1, 1) });
      }

      // Details from the models of the theme (flowers, mushrooms, signs...), when it has some.
      if (kit.hasModel('detail')) {
        scatterDetails(kit, dress.group, {
          count: 110,
          rng: r,
          sample: discSampler(radius * 0.88),
          heightAt,
          minHeight: 0.9,
          accept: (x, z) => small(x, z, 0.4),
        });
      }
    },
    finish() {
      this.run();
      // The decals go in last: they are built from everything the specials drew.
      dress.decal(decals.build());
      dress.decal(foam.build());
      for (const fn of specials) fn();
      return dress;
    },
    dress,
    treeBoost: look.treeBoost,
    groves: look.groves,
    flatSpot,
    free,
  };
}

export { FLAVORS };
