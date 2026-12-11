// The dress of the plain world (GB-177): ground details that belong to each theme. Craters, moon
// base and glowing crystals (space); a neon grid, pylons and data towers (scifi); dunes, cacti,
// a pyramid and an oasis (desert); snow drifts, an ice pond, snowmen and an igloo (winter);
// lollipops, candy canes and sprinkles (candy); a gingham cloth, giant cutlery and shakers
// (food); a circuit with curbs, tyre stacks and a grandstand (racing); polka dots, a rainbow
// path and bright shapes (abstract). Same two steps as the island: `dressPlain` puts the big solid
// things first, `finish` strews the small ones and adds the decals.
import * as THREE from 'three';
import { scatterDetails } from '../decor.js';
import {
  blockedBy,
  createDecals,
  createDress,
  distanceToPolyline,
  flavorOf,
  jitterColor,
  smoothPoints,
  strew,
  windingPath,
} from './dress-kit.js';
import { discSampler } from './spots.js';
import * as P from './dress-props.js';
import * as X from './plain-props.js';

const TAU = Math.PI * 2;
const WHITE = () => new THREE.Color(1, 1, 1);

/** Points of a polyline moved sideways by `side` (the normal of each point). */
export function offsetLine(points, side) {
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: p.x - ((b.z - a.z) / len) * side, z: p.z + ((b.x - a.x) / len) * side };
  });
}

/** Points every `every` units along a polyline, with the heading (angle of the tangent). */
export function alongLine(points, every) {
  const out = [];
  let carry = every * 0.5;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len === 0) continue;
    let d = carry;
    while (d < len) {
      const t = d / len;
      out.push({
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        heading: Math.atan2(b.z - a.z, b.x - a.x),
      });
      d += every;
    }
    carry = d - len;
  }
  return out;
}

/** Layout of the circuit of the racing world: a ring around the centre, in world units. */
export function circuitOf(radius) {
  const width = Math.min(9, Math.max(5.5, radius * 0.19));
  const mid = radius * 0.6;
  return { mid, width, inner: mid - width / 2, outer: mid + width / 2 };
}

export function dressPlain(ctx, spawn) {
  const { values, radius, heightAt, rng, obstacles, kit } = ctx;
  const flavor = flavorOf(values, 'plain');
  const dress = createDress(ctx);
  const decals = createDecals(heightAt);
  const glowDecals = createDecals(heightAt);
  const rr = dress.rr;
  const limit = radius * 0.9;
  const inDisc = discSampler(limit);
  const ground = new THREE.Color(values.groundColor ?? '#6bbf59');
  const pf = (g) => (g && g.lit !== undefined ? dress.prefab(g.lit, g.glow) : dress.prefab(g));

  // Extra rules a theme adds to "is this spot free": the circuit, the trail.
  const avoid = [];
  const circuit = flavor === 'racing' ? circuitOf(radius) : null;
  if (circuit) {
    // The hero starts on the start line of the circuit (west side).
    spawn.x = -circuit.mid;
    spawn.z = 0;
    avoid.push((x, z, m) => {
      const d = Math.hypot(x, z);
      return d > circuit.inner - m - 0.5 && d < circuit.outer + m + 0.5;
    });
  }

  // --- The trail -----------------------------------------------------------------------------
  let trail = [];
  let trailLine = [];
  if (flavor !== 'racing') {
    const a = rng() * TAU;
    const to = {
      x: spawn.x + Math.cos(a) * radius * 0.62,
      z: spawn.z + Math.sin(a) * radius * 0.62,
    };
    trail = windingPath(rng, spawn, to, 4, 0.14);
    trailLine = smoothPoints(trail, 64);
    avoid.push((x, z, m) => distanceToPolyline(x, z, trailLine) < 1.4 + m * 0.5);
  }
  const onTrail = (x, z, m = 1.2) =>
    trailLine.length > 1 && distanceToPolyline(x, z, trailLine) < m;
  const avoids = (x, z, m = 0) => avoid.some((f) => f(x, z, m));

  const free = (x, z, margin = 0.6) =>
    Math.hypot(x - spawn.x, z - spawn.z) > 3 + margin &&
    Math.hypot(x, z) < limit &&
    !blockedBy(obstacles, x, z, margin) &&
    !avoids(x, z, margin);

  /** A free spot at least `minD` from the start, or null. */
  const spot = (clear = 1.5, minD = 5, sample = inDisc) => {
    for (let i = 0; i < 50; i++) {
      const p = sample(rng);
      if (Math.hypot(p.x - spawn.x, p.z - spawn.z) < minD) continue;
      if (free(p.x, p.z, clear)) return p;
    }
    return null;
  };

  /** Put `count` solid prefabs (random pick) on free spots. */
  const solids = (
    prefabs,
    count,
    { clear = 1.6, minD = 6, r = 0.8, scale = [0.9, 1.25], sample } = {},
  ) => {
    let placed = 0;
    for (let i = 0; i < count * 6 && placed < count; i++) {
      const p = spot(clear, minD, sample);
      if (!p) continue;
      const s = scale[0] + rng() * (scale[1] - scale[0]);
      dress.place(prefabs[Math.floor(rng() * prefabs.length)], p.x, p.z, {
        ry: rng() * TAU,
        s,
        collide: r ? { r: r * s } : null,
      });
      placed++;
    }
    return placed;
  };

  /** Blobs of ground in other tones. */
  const patches = (tones, count, [r0, r1], { lift = 0.03, stretch = [0.5, 1] } = {}) => {
    for (let i = 0; i < count; i++) {
      const p = inDisc(rng);
      decals.blob(
        jitterColor(tones[i % tones.length], rng, 0.025),
        lift + (i % 3) * 0.008,
        p.x,
        p.z,
        rr(r0, r1),
        {
          stretch: rr(stretch[0], stretch[1]),
          rot: rng() * Math.PI,
          wobble: 0.25,
          rng,
          segments: 18,
          rings: 1,
        },
      );
    }
  };
  /** Decorative stripes across the trail: a bar every `every` units. */
  const crossBars = (line, every, colors, width, lift) => {
    alongLine(line, every).forEach((q, i) => {
      decals.bar(
        colors[i % colors.length],
        lift,
        q.x,
        q.z,
        width,
        every * 0.5,
        q.heading + Math.PI / 2,
      );
    });
  };
  const specials = []; // run in finish, after the models of the kit

  // --- Theme by theme --------------------------------------------------------------------------
  const SPECIAL = {
    space() {
      patches(['#555b7e', '#656b90', '#4b5073'], 18, [3, 7]);
      // Rover tracks: two parallel lines, dark.
      for (const side of [-0.9, 0.9]) {
        decals.ribbon('#43486a', 0.05, offsetLine(trailLine, side), 0.4, { columns: 2, step: 1.2 });
      }
      // Craters: a pale rim, a dark floor.
      const rims = [];
      for (let i = 0; i < 16; i++) {
        const p = spot(1, 8);
        if (!p) continue;
        const r = rr(1.6, 4.8);
        decals.blob('#a3a9cf', 0.04, p.x, p.z, r, {
          inner: 0.7,
          rings: 1,
          wobble: 0.14,
          rng,
          segments: 22,
        });
        decals.blob('#3a3f5e', 0.05, p.x, p.z, r * 0.78, {
          rings: 1,
          wobble: 0.1,
          rng,
          segments: 20,
          edge: '#454a6e',
        });
        for (let k = 0; k < 4; k++) {
          const a = rng() * TAU;
          rims.push({ x: p.x + Math.cos(a) * r * 0.95, z: p.z + Math.sin(a) * r * 0.95 });
        }
      }
      // The moon base: two domes joined by a tube.
      const base = spot(7, 14);
      if (base) {
        const ry = rr(0, TAU);
        dress.place(pf(X.moonBase()), base.x, base.z, { ry });
        dress.block(base.x, base.z, 3.6);
        dress.block(base.x + Math.cos(ry) * 5, base.z - Math.sin(ry) * 5, 2.2);
        dress.block(base.x + Math.cos(ry) * 2.8, base.z - Math.sin(ry) * 2.8, 0.7);
        decals.blob(
          '#868cab',
          0.04,
          base.x + Math.sin(ry) * 4.6,
          base.z + Math.cos(ry) * 4.6,
          2.6,
          { stretch: 0.6, rot: -ry, rings: 1, segments: 12 },
        );
      }
      // A landing pad with a rocket and six beacons.
      const pad = spot(6, 12);
      if (pad) {
        decals.blob('#3d4160', 0.05, pad.x, pad.z, 5.2, {
          rings: 1,
          segments: 28,
          edge: '#4a4f72',
        });
        glowDecals.blob('#ffd23f', 0.08, pad.x, pad.z, 4.7, { inner: 0.9, rings: 1, segments: 28 });
        glowDecals.blob('#ffd23f', 0.08, pad.x, pad.z, 1.2, { inner: 0.8, rings: 1, segments: 16 });
        dress.place(pf(X.rocket()), pad.x, pad.z, { collide: { r: 1.5 } });
        const beacon = pf(
          P.buildBoth((lit, glow) => {
            lit.cyl('#b8bdd6', 0, 0, 0, 0.07, 0.8);
            glow.ball('#7fe7ff', 0, 0.9, 0, 0.16, 0.16, 0.16);
          }),
        );
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          dress.place(beacon, pad.x + Math.cos(a) * 4.9, pad.z + Math.sin(a) * 4.9);
        }
      }
      const colors = ['#7fe7ff', '#c18cff', '#ff9ad5', '#9dffb0'];
      solids(
        colors.map((c) => pf(X.crystalCluster(rng, c, rr(1.8, 3)))),
        12,
        { r: 0.9, minD: 7 },
      );
      solids([pf(X.radarDish())], 2, { r: 0.8, minD: 12, scale: [1, 1.2] });
      // Solar panels in a row along x (a box for the hero).
      for (let i = 0; i < 2; i++) {
        const p = spot(4, 10);
        if (p) {
          dress.place(pf(X.solarPanels()), p.x, p.z, { ry: 0 });
          dress.block(p.x, p.z, 3, 3.1, 0.7);
        }
      }
      const flag = spot(1, 6);
      if (flag) dress.place(pf(X.plantedFlag('#ff5a4f')), flag.x, flag.z, { collide: { r: 0.25 } });
      specials.push(() => {
        const rocks = ['#6d7391', '#7a809e', '#5d6388'].map((c) => P.rock(rng, c, 0.55, 2));
        const pts = [...rims];
        for (let i = 0; i < 60; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) pts.push(p);
        }
        strew(dress, rocks, pts, { sizes: [0.7, 1.7], tint: WHITE });
        // Small crystals scattered about.
        const shards = colors.map((c) => X.crystalCluster(rng, c, 0.9).glow);
        const sp = [];
        for (let i = 0; i < 40; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.6)) sp.push(p);
        }
        strew(dress, shards, sp, { glow: true, sizes: [0.6, 1.1], tint: WHITE });
        // Boot prints along the trail.
        footprints(trailLine, '#464b6c');
      });
    },
    scifi() {
      patches(['#4b545f', '#626d7a', '#545d69'], 22, [2.5, 6], { stretch: [0.9, 1] });
      // A neon grid on the floor.
      const step = 6;
      const lines = Math.floor(limit / step);
      for (let k = -lines; k <= lines; k++) {
        const c = k * step;
        const half = Math.sqrt(Math.max(0, limit * limit - c * c));
        const color = k % 4 === 0 ? '#ff4fd8' : '#2ee6ff';
        glowDecals.bar(color, 0.04, 0, c, half * 2, 0.14, 0, 2);
        glowDecals.bar(color, 0.04, c, 0, half * 2, 0.14, Math.PI / 2, 2);
      }
      // The lane: a dark road with glowing edges.
      decals.ribbon('#2a2f38', 0.06, trail, 3.2, { edge: '#343b46', step: 1.0 });
      for (const side of [-1.5, 1.5])
        glowDecals.ribbon('#2ee6ff', 0.08, offsetLine(trailLine, side), 0.18, {
          columns: 1,
          step: 1.2,
        });
      // Hexagonal pads that glow.
      for (let i = 0; i < 12; i++) {
        const p = spot(1, 5);
        if (!p) continue;
        const r = rr(1.2, 2.4);
        glowDecals.blob(i % 3 ? '#1b8aa3' : '#a3237f', 0.05, p.x, p.z, r, {
          segments: 6,
          rings: 1,
          rot: rng(),
        });
        decals.blob('#2a2f38', 0.065, p.x, p.z, r * 0.8, { segments: 6, rings: 1, rot: 0 });
      }
      alongLine(trailLine, 11).forEach((q, i) => {
        const side = i % 2 ? 2.6 : -2.6;
        const x = q.x - Math.sin(q.heading) * side;
        const z = q.z + Math.cos(q.heading) * side;
        if (free(x, z, 0.5))
          dress.place(pf(X.pylon(i % 3 === 2 ? '#ff4fd8' : '#2ee6ff')), x, z, {
            collide: { r: 0.6 },
          });
      });
      solids([pf(X.energyCore('#2ee6ff')), pf(X.energyCore('#ff4fd8'))], 2, {
        r: 1.9,
        minD: 10,
        clear: 3,
      });
      solids(
        [0, 1, 2, 3, 4].map(() => pf(X.dataTower(rng, rng() < 0.3 ? '#ff4fd8' : '#2ee6ff'))),
        6,
        { r: 1.5, minD: 9, clear: 2.5 },
      );
      specials.push(() => {
        const colors = ['#2ee6ff', '#ff4fd8', '#9dff6a'];
        const shards = colors.map((c) => X.crystalCluster(rng, c, 0.8).glow);
        const sp = [];
        for (let i = 0; i < 45; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.6)) sp.push(p);
        }
        strew(dress, shards, sp, { glow: true, sizes: [0.6, 1.2], tint: WHITE });
        // A lit node where the grid lines cross, and floor vents with glowing slits.
        const nodes = [];
        for (let i = -lines; i <= lines; i++) {
          for (let j = -lines; j <= lines; j++) {
            const x = i * step;
            const z = j * step;
            if (Math.hypot(x, z) < limit - 1 && free(x, z, 0.2))
              nodes.push({ x, z, ry: Math.PI / 4 });
          }
        }
        const node = P.build((m) => m.box('#2ee6ff', 0, 0, 0, 0.5, 0.06, 0.5));
        strew(dress, [node], nodes, { glow: true, sizes: [1, 1], tint: WHITE });
        const vent = P.buildBoth((lit, glow) => {
          lit.box('#232830', 0, 0, 0, 1.4, 0.1, 1.0);
          for (let i = 0; i < 4; i++) glow.box('#2ee6ff', (i - 1.5) * 0.3, 0.1, 0, 0.1, 0.02, 0.8);
        });
        const vp = [];
        for (let i = 0; i < 40; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.6))
            vp.push({ ...p, ry: Math.floor(rng() * 4) * (Math.PI / 2), s: rr(0.9, 1.5) });
        }
        strew(dress, [vent.lit], vp, { tint: WHITE });
        strew(dress, [vent.glow], vp, { glow: true, tint: WHITE });
      });
    },
    desert() {
      // Dunes: big pale and dark blobs; wind ripples: thin curved lines.
      patches(['#e9b967', '#c98f3d', '#efc77c', '#d19a4a'], 26, [4, 10], { stretch: [0.35, 0.7] });
      for (let i = 0; i < 90; i++) {
        const p = inDisc(rng);
        const a = rng() * Math.PI;
        const len = rr(2.5, 5.5);
        const bend = rr(-0.8, 0.8);
        const pts = [-1, -0.33, 0.33, 1].map((t) => ({
          x: p.x + Math.cos(a) * len * t * 0.5 - Math.sin(a) * bend * (1 - t * t) * 0.5,
          z: p.z + Math.sin(a) * len * t * 0.5 + Math.cos(a) * bend * (1 - t * t) * 0.5,
        }));
        decals.ribbon(i % 2 ? '#c58b3a' : '#f0cd88', 0.05, pts, 0.16, { columns: 1, step: 1.0 });
      }
      decals.ribbon('#ecc27d', 0.06, trail, 2.1, { edge: '#d9a85e', wobble: 1, rng });
      // An oasis.
      const oasis = spot(5, 12);
      if (oasis) {
        decals.blob('#c9a25a', 0.05, oasis.x, oasis.z, 5, {
          wobble: 0.15,
          rng,
          segments: 22,
          rings: 1,
        });
        decals.blob('#4fa86a', 0.06, oasis.x, oasis.z, 4.3, {
          wobble: 0.15,
          rng,
          segments: 22,
          rings: 1,
          inner: 0.55,
          edge: '#7fbf5a',
        });
        decals.blob('#3fb3c9', 0.08, oasis.x, oasis.z, 3.1, {
          wobble: 0.12,
          rng,
          segments: 22,
          rings: 2,
          edge: '#5fcbd9',
        });
        decals.blob('#a6ecf2', 0.1, oasis.x - 0.7, oasis.z - 0.5, 0.9, {
          stretch: 0.5,
          segments: 10,
          rings: 1,
        });
        dress.block(oasis.x, oasis.z, 2.8);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + 0.5;
          const px = oasis.x + Math.cos(a) * 3.9;
          const pz = oasis.z + Math.sin(a) * 3.9;
          dress.place(pf(P.palm(rng, rr(4.2, 5.2))), px, pz, { collide: { r: 0.4 } });
        }
        specials.push(() => {
          const reeds = [P.reeds(rng), P.reeds(rng)];
          const pts = [];
          for (let i = 0; i < 8; i++) {
            const a = (i / 8) * TAU + rng() * 0.4;
            pts.push({ x: oasis.x + Math.cos(a) * 3.3, z: oasis.z + Math.sin(a) * 3.3 });
          }
          strew(dress, reeds, pts);
        });
      }
      // A pyramid, a ruin, a nomad camp.
      const pyr = spot(8, 16);
      if (pyr) {
        dress.place(pf(X.pyramid()), pyr.x, pyr.z, { collide: { r: 4.2 } });
        decals.blob('#d4aa66', 0.05, pyr.x, pyr.z + 4.4, 3.4, {
          stretch: 0.6,
          segments: 14,
          rings: 1,
        });
      }
      const ruin = spot(4, 12);
      if (ruin) {
        dress.place(pf(X.ruinColumns(rng)), ruin.x, ruin.z, { ry: 0 });
        dress.block(ruin.x - 0.9, ruin.z, 3, 3.6, 0.8);
      }
      const camp = spot(5, 10);
      if (camp) {
        dress.place(pf(X.nomadTent()), camp.x, camp.z, { ry: rr(0, TAU) });
        dress.block(camp.x, camp.z, 2);
        const fire = P.campfire(rng);
        const fx = camp.x - 3.6;
        const fz = camp.z + 1.4;
        dress.place(pf(fire), fx, fz, { collide: { r: 0.9 } });
        decals.blob('#b8914f', 0.05, camp.x - 1, camp.z + 0.5, 5, {
          stretch: 0.7,
          segments: 16,
          rings: 1,
          wobble: 0.15,
          rng,
        });
      }
      const cacti = [
        X.cactus(rng, 'tall'),
        X.cactus(rng, 'tall'),
        X.cactus(rng, 'barrel'),
        X.cactus(rng, 'pear'),
        X.cactus(rng, 'barrel'),
      ];
      solids(
        cacti.map((c) => dress.prefab(c)),
        16,
        { r: 0.55, minD: 6 },
      );
      solids(
        [0, 1, 2].map(() => pf(X.mesa(rng))),
        4,
        { r: 2.6, minD: 14, clear: 3 },
      );
      specials.push(() => {
        const bleached = ['#eadcb8', '#dccaa0', '#f0e6c8'].map((c) => P.rock(rng, c, 0.5, 2));
        const pts = [];
        for (let i = 0; i < 80; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) pts.push(p);
        }
        strew(dress, bleached, pts, { sizes: [0.7, 1.6], tint: WHITE });
        const weeds = [X.tumbleweed(rng), X.tumbleweed(rng)];
        const wp = [];
        for (let i = 0; i < 22; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.5)) wp.push(p);
        }
        strew(dress, weeds, wp, { sizes: [0.6, 1.3], tint: WHITE });
        const dry = ['#b6a05a', '#a89048', '#c4ad68'].map((c) => P.tuft(rng, c, 0.55));
        const dp = [];
        for (let i = 0; i < 200; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) dp.push(p);
        }
        strew(dress, dry, dp, { sizes: [0.8, 1.4] });
        const skulls = [X.skull()];
        const sk = [];
        for (let i = 0; i < 6; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.5)) sk.push(p);
        }
        strew(dress, skulls, sk, { sizes: [1, 1.5], tint: WHITE });
        const smallCacti = [X.cactus(rng, 'barrel'), X.cactus(rng, 'pear')];
        const cp = [];
        for (let i = 0; i < 28; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.8)) cp.push(p);
        }
        strew(dress, smallCacti, cp, { sizes: [0.45, 0.8], tint: WHITE });
      });
    },
    winter() {
      patches(['#c6dcee', '#f7fbff', '#d3e6f4', '#ffffff'], 26, [3, 8], { stretch: [0.5, 1] });
      decals.ribbon('#c3d9ec', 0.06, trail, 2.2, { edge: '#d2e4f2', wobble: 1, rng });
      // A frozen pond: pale blue ice with cracks and a snowy rim (walkable).
      const pond = spot(4, 10);
      if (pond) {
        decals.blob('#ffffff', 0.05, pond.x, pond.z, 5.6, {
          stretch: 0.8,
          rot: 0.5,
          wobble: 0.16,
          rng,
          segments: 24,
          rings: 1,
        });
        decals.blob('#a9d9f0', 0.08, pond.x, pond.z, 4.8, {
          stretch: 0.8,
          rot: 0.5,
          wobble: 0.16,
          rng,
          segments: 24,
          rings: 2,
          edge: '#c4e8f8',
        });
        for (let i = 0; i < 4; i++) {
          const a = rng() * TAU;
          const len = rr(2, 3.4);
          decals.ribbon(
            '#7fb6d6',
            0.1,
            [
              { x: pond.x + Math.cos(a) * 0.3, z: pond.z + Math.sin(a) * 0.3 },
              {
                x: pond.x + Math.cos(a + 0.3) * len * 0.5,
                z: pond.z + Math.sin(a + 0.3) * len * 0.5,
              },
              { x: pond.x + Math.cos(a - 0.1) * len, z: pond.z + Math.sin(a - 0.1) * len },
            ],
            0.1,
            { columns: 1, step: 0.8 },
          );
        }
        decals.blob('#e6f7ff', 0.11, pond.x - 1.2, pond.z - 1, 1.2, {
          stretch: 0.4,
          rot: 0.6,
          segments: 10,
          rings: 1,
        });
        specials.push(() => {
          const shards = [X.iceShards(rng), X.iceShards(rng)];
          const pts = [];
          for (let i = 0; i < 12; i++) {
            const a = (i / 12) * TAU;
            pts.push({ x: pond.x + Math.cos(a) * 5.7, z: pond.z + Math.sin(a) * 4.6 });
          }
          strew(dress, shards, pts, { sizes: [0.9, 1.6], tint: WHITE });
        });
      }
      const firs = [X.fir(rng, 4.4), X.fir(rng, 5.4), X.fir(rng, 6.2)].map((g) => dress.prefab(g));
      solids(firs, 14, { r: 0.7, minD: 7, scale: [0.9, 1.3] });
      solids([dress.prefab(X.snowman(rng)), dress.prefab(X.snowman(rng))], 3, { r: 0.85, minD: 7 });
      const ig = spot(5, 12);
      if (ig) {
        dress.place(dress.prefab(X.igloo()), ig.x, ig.z, { ry: 0, collide: { r: 2.5 } });
      }
      solids([dress.prefab(X.sled())], 2, { r: 0.7, minD: 7, scale: [0.9, 1.1] });
      alongLine(trailLine, 13).forEach((q, i) => {
        const side = i % 2 ? 2.4 : -2.4;
        const x = q.x - Math.sin(q.heading) * side;
        const z = q.z + Math.cos(q.heading) * side;
        if (free(x, z, 0.5)) dress.place(pf(X.lampPost()), x, z, { collide: { r: 0.3 } });
      });
      specials.push(() => {
        // Snow piles, many.
        const pile = P.build((m) => {
          m.ball('#fbfdff', 0, 0, 0, 1.0, 0.5, 0.9, 'ball');
          m.ball('#f0f6fc', 0.6, 0, 0.2, 0.55, 0.3, 0.5, 'ball');
          m.ball('#e8f1f9', -0.5, 0, -0.3, 0.45, 0.25, 0.4, 'ball');
        });
        const pp = [];
        for (let i = 0; i < 130; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) pp.push(p);
        }
        strew(dress, [pile], pp, { sizes: [0.5, 1.5], tint: WHITE });
        const bush = P.bush(rng, '#3f7f5a', '#e8383d');
        const bp = [];
        for (let i = 0; i < 22; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.8)) bp.push(p);
        }
        strew(dress, [bush], bp, { sizes: [0.8, 1.3], tint: WHITE });
        const colors = ['#e8383d', '#2f8fd8', '#3ab36a', '#ffd23f', '#8a5aff'];
        const gifts = colors.map((c) => X.present(rng, c));
        const gp = [];
        for (let i = 0; i < 22; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.6)) gp.push(p);
        }
        strew(dress, gifts, gp, { sizes: [0.9, 1.4], tint: WHITE });
        const stalks = ['#d8e8f4', '#c3d9ec'].map((c) => P.tuft(rng, c, 0.6));
        const sp = [];
        for (let i = 0; i < 120; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) sp.push(p);
        }
        strew(dress, stalks, sp);
        footprints(trailLine, '#a9c4da');
      });
    },
    candy() {
      // Peppermint swirls on the floor, frosting and chocolate pools.
      for (let i = 0; i < 7; i++) {
        const p = spot(1, 6);
        if (!p) continue;
        const r = rr(2.2, 4);
        decals.blob('#ffffff', 0.04, p.x, p.z, r, { segments: 24, rings: 1 });
        decals.blob('#ff3b6b', 0.05, p.x, p.z, r * 0.82, { segments: 24, rings: 1, inner: 0.66 });
        decals.blob('#ff3b6b', 0.05, p.x, p.z, r * 0.4, { segments: 24, rings: 1, inner: 0.0 });
      }
      patches(['#ff9ccb', '#ffc3e0', '#ff74b2'], 20, [3, 7]);
      for (let i = 0; i < 6; i++) {
        const p = spot(1, 8);
        if (!p) continue;
        const r = rr(1.6, 3);
        decals.blob(i % 2 ? '#fff4f9' : '#a8ead2', 0.05, p.x, p.z, r, {
          wobble: 0.3,
          rng,
          segments: 18,
          rings: 1,
        });
        decals.blob(i % 2 ? '#ffffff' : '#c9f5e3', 0.06, p.x - r * 0.15, p.z - r * 0.1, r * 0.5, {
          wobble: 0.2,
          rng,
          segments: 14,
          rings: 1,
        });
      }
      for (let i = 0; i < 3; i++) {
        const p = spot(2, 10);
        if (!p) continue;
        const r = rr(2, 3.2);
        decals.blob('#5d3220', 0.05, p.x, p.z, r, {
          wobble: 0.2,
          rng,
          segments: 20,
          rings: 2,
          edge: '#6f3e28',
        });
        decals.blob('#8a5136', 0.07, p.x - r * 0.25, p.z - r * 0.2, r * 0.35, {
          stretch: 0.5,
          rot: 0.5,
          segments: 10,
          rings: 1,
        });
        dress.block(p.x, p.z, r * 0.9);
      }
      // The stripe path.
      decals.ribbon('#fff4f9', 0.06, trail, 2.6, { edge: '#ffd0e6', step: 0.9 });
      crossBars(trailLine, 1.5, ['#ff3b6b', '#7be0b8'], 2.4, 0.08);
      const pairs = [
        ['#ff3b6b', '#ffffff'],
        ['#ffd23f', '#ff9a3c'],
        ['#6ec6ff', '#ffffff'],
        ['#b388ff', '#ffe0f4'],
        ['#5cc86a', '#d6ffd0'],
        ['#ff9ac2', '#ffffff'],
      ];
      solids(
        pairs.map(([a, b]) => dress.prefab(X.lollipop(rng, a, b))),
        16,
        { r: 0.4, minD: 6, scale: [0.9, 1.4] },
      );
      solids(
        [0, 1, 2].map(() => dress.prefab(X.candyCane(rng, 2.6 + rng()))),
        10,
        { r: 0.35, minD: 6 },
      );
      solids(
        [0, 1, 2].map(() => dress.prefab(X.cottonTree(rng))),
        8,
        { r: 0.4, minD: 8, scale: [0.9, 1.4] },
      );
      solids(
        [0, 1, 2].map(() => dress.prefab(X.iceCream(rng))),
        5,
        { r: 0.8, minD: 8 },
      );
      const arch = spot(3, 12);
      if (arch) {
        const ry = Math.PI / 2 + rr(-0.4, 0.4);
        dress.place(dress.prefab(X.rainbowArch(3.2)), arch.x, arch.z, {
          ry,
          y: heightAt(arch.x, arch.z) - 0.1,
        });
        for (const side of [-1, 1])
          dress.block(arch.x + Math.cos(ry) * 3.2 * side, arch.z - Math.sin(ry) * 3.2 * side, 0.6);
      }
      specials.push(() => {
        const dropColors = ['#ff4f7a', '#ffd23f', '#5cc86a', '#4fb3f2', '#b388ff', '#ff9a3c'];
        const drops = dropColors.map((c) => X.gumdrop(c));
        const dp = [];
        for (let i = 0; i < 120; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.4)) dp.push(p);
        }
        strew(dress, drops, dp, { sizes: [0.6, 1.5], tint: WHITE });
        const sprinkles = ['#ff3b6b', '#ffd23f', '#4fb3f2', '#5cc86a', '#ffffff', '#8a5aff'].map(
          (c) => X.sprinkle(c),
        );
        const sp = [];
        for (let i = 0; i < 700; i++) {
          const p = inDisc(rng);
          if (!onTrail(p.x, p.z, 1.0)) sp.push(p);
        }
        strew(dress, sprinkles, sp, { sizes: [0.9, 1.5], tint: WHITE });
      });
    },
    food() {
      patches(['#f0b060', '#e09a48', '#f4bd72'], 20, [3, 7]);
      // A big gingham cloth under the start and a smaller one.
      const cloth = (cx, cz, nx, nz, cell) => {
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < nz; j++) {
            const x0 = cx + (i - nx / 2) * cell;
            const z0 = cz + (j - nz / 2) * cell;
            decals.rect(
              (i + j) % 2 ? '#fff6ea' : '#e0463c',
              0.05,
              x0,
              z0,
              x0 + cell,
              z0 + cell,
              cell / 2.2,
            );
          }
        }
        decals.rect(
          '#c93a31',
          0.045,
          cx - (nx / 2) * cell - 0.15,
          cz - (nz / 2) * cell - 0.15,
          cx + (nx / 2) * cell + 0.15,
          cz + (nz / 2) * cell + 0.15,
          1.5,
        );
      };
      cloth(spawn.x, spawn.z, 10, 8, 1.3);
      const second = spot(6, 14);
      if (second) cloth(second.x, second.z, 7, 6, 1.3);
      // A napkin path, sauces and eggs.
      decals.ribbon('#fff6ea', 0.06, trail, 2.4, { edge: '#f2dcc0', step: 0.9 });
      crossBars(trailLine, 1.6, ['#e0463c', '#fff6ea'], 2.2, 0.08);
      for (let i = 0; i < 12; i++) {
        const p = spot(0.8, 6);
        if (!p) continue;
        const col = ['#d9382c', '#f2c530', '#8a5a2c'][i % 3];
        decals.blob(col, 0.06, p.x, p.z, rr(0.8, 1.8), {
          wobble: 0.35,
          rng,
          segments: 16,
          rings: 1,
        });
        decals.blob(jitterColor(col, rng, 0.1), 0.07, p.x - 0.3, p.z - 0.2, rr(0.3, 0.6), {
          wobble: 0.3,
          rng,
          segments: 10,
          rings: 1,
        });
      }
      for (let i = 0; i < 4; i++) {
        const p = spot(1.2, 7);
        if (!p) continue;
        decals.blob('#ffffff', 0.05, p.x, p.z, 1.6, { wobble: 0.25, rng, segments: 16, rings: 1 });
        decals.blob('#ffc42e', 0.07, p.x + 0.1, p.z, 0.65, { segments: 14, rings: 1 });
        decals.blob('#ffe27a', 0.08, p.x - 0.1, p.z - 0.1, 0.22, { segments: 8, rings: 1 });
      }
      // Plates.
      for (let i = 0; i < 5; i++) {
        const p = spot(1.8, 8);
        if (!p) continue;
        decals.blob('#f6f6f2', 0.05, p.x, p.z, 2.1, { segments: 24, rings: 1 });
        decals.blob('#dedfe6', 0.06, p.x, p.z, 1.6, { segments: 24, rings: 1, inner: 0.9 });
        decals.blob('#ffffff', 0.065, p.x, p.z, 1.5, { segments: 24, rings: 1 });
      }
      const metal = [dress.prefab(X.fork()), dress.prefab(X.knife()), dress.prefab(X.spoon())];
      let placed = 0;
      for (let i = 0; i < 60 && placed < 8; i++) {
        const p = spot(1, 7);
        if (!p) continue;
        const s = rr(0.9, 1.3);
        const obj = dress.place(metal[placed % 3], p.x, p.z, {
          ry: rng() * TAU,
          s,
          collide: { r: 0.35 * s },
        });
        obj.rotation.x = rr(-0.1, 0.1);
        obj.rotation.z = rr(-0.12, 0.12);
        placed++;
      }
      solids([dress.prefab(X.shaker(true)), dress.prefab(X.shaker(false))], 4, { r: 0.8, minD: 8 });
      solids(
        ['#2f8fd8', '#e8383d', '#ffffff', '#ffb400'].map((c) => dress.prefab(X.mug(c))),
        5,
        { r: 0.85, minD: 8 },
      );
      solids([dress.prefab(X.baguette())], 4, { r: 1.0, minD: 8, scale: [1, 1.4] });
      solids([dress.prefab(X.cheese())], 3, { r: 1.0, minD: 8 });
      solids([dress.prefab(X.tomato())], 6, { r: 0.7, minD: 7 });
      specials.push(() => {
        const crumbs = P.build((m) => {
          for (let i = 0; i < 4; i++)
            m.box(
              ['#c98f3d', '#e0b06a', '#a8742d'][i % 3],
              (rng() - 0.5) * 0.4,
              0,
              (rng() - 0.5) * 0.4,
              0.08 + rng() * 0.1,
              0.06,
              0.08 + rng() * 0.1,
              rng() * 3,
            );
        });
        const cp = [];
        for (let i = 0; i < 160; i++) {
          const p = inDisc(rng);
          if (!onTrail(p.x, p.z, 1)) cp.push(p);
        }
        strew(dress, [crumbs], cp, { sizes: [0.8, 1.6], tint: WHITE });
        const peas = P.build((m) => {
          for (let i = 0; i < 3; i++)
            m.ball('#6cc24a', (i - 1) * 0.2, 0.15, (rng() - 0.5) * 0.25, 0.14, 0.14, 0.14, 'ico');
        });
        const pp = [];
        for (let i = 0; i < 60; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.4)) pp.push(p);
        }
        strew(dress, [peas], pp, { sizes: [0.8, 1.4], tint: WHITE });
      });
    },
    racing() {
      const c = circuit;
      // Mowing stripes across the field.
      const tones = [ground.clone().multiplyScalar(1.1), ground.clone().multiplyScalar(0.88)];
      let k = 0;
      for (let z = -limit; z < limit; z += 3.6) {
        const zc = z + 1.8;
        const half = Math.sqrt(Math.max(0, limit * limit - zc * zc));
        if (half > 1) decals.bar(tones[k % 2], 0.03, 0, zc, half * 2, 3.6, 0, 3);
        k++;
      }
      // The circuit: a ring of asphalt, a dashed line, a start line.
      decals.blob('#4a4d55', 0.09, 0, 0, c.outer, {
        inner: c.inner / c.outer,
        segments: 96,
        rings: 5,
        edge: '#4a4d55',
      });
      const steps = Math.floor((TAU * c.mid) / 3);
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * TAU;
        decals.bar(
          '#f4f4f0',
          0.1,
          Math.cos(a) * c.mid,
          Math.sin(a) * c.mid,
          1.5,
          0.2,
          a + Math.PI / 2,
          1,
        );
      }
      const cells = Math.round(c.width / 0.9);
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i < cells; i++) {
          const x0 = -c.outer + i * (c.width / cells);
          const z0 = -0.9 + row * 0.9;
          decals.rect(
            (i + row) % 2 ? '#f6f6f2' : '#1c1c24',
            0.14,
            x0,
            z0,
            x0 + c.width / cells,
            z0 + 0.9,
            1,
          );
        }
      }
      // Curbs, red and white, along both edges.
      const red = P.build((m) => m.box('#e8383d', 0, 0, 0, 0.9, 0.14, 0.6));
      const white = P.build((m) => m.box('#f6f6f2', 0, 0, 0, 0.9, 0.14, 0.6));
      for (const [edge, side] of [
        [c.inner - 0.3, -1],
        [c.outer + 0.3, 1],
      ]) {
        const n = Math.floor((TAU * edge) / 0.9);
        const redPts = [];
        const whitePts = [];
        for (let i = 0; i < n; i++) {
          const a = (i / n) * TAU;
          const pt = { x: Math.cos(a) * edge, z: Math.sin(a) * edge, ry: -(a + Math.PI / 2), s: 1 };
          pt.y = heightAt(pt.x, pt.z) + 0.04;
          if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.1) continue;
          (i % 2 ? redPts : whitePts).push(pt);
        }
        void side;
        specials.push(() => {
          dress.instanced(
            red,
            redPts.map((q) => ({ ...q, tint: WHITE() })),
          );
          dress.instanced(
            white,
            whitePts.map((q) => ({ ...q, tint: WHITE() })),
          );
        });
      }
      // Tyre stacks on the outside of the bends, flags, billboards, a grandstand, cones.
      const tyre = [0, 1, 2].map(() => dress.prefab(X.tyreStack(rng)));
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * TAU + 0.08;
        if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.3) continue;
        const d = c.outer + 1.3;
        dress.place(tyre[i % 3], Math.cos(a) * d, Math.sin(a) * d, {
          ry: rng() * TAU,
          collide: { r: 0.75 },
        });
      }
      const flags = [0, 1, 2, 3].map(() =>
        dress.prefab(X.flagPole(rng, ['#e8383d', '#2f8fd8', '#ffd23f'][Math.floor(rng() * 3)])),
      );
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * TAU;
        const d = c.inner - 1.4;
        dress.place(flags[i % 4], Math.cos(a) * d, Math.sin(a) * d, {
          ry: -a + Math.PI / 2,
          collide: { r: 0.2 },
        });
      }
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + i * 1.3 + 0.2;
        const d = c.outer + 3.5;
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        const ry = Math.atan2(-x, -z);
        dress.place(dress.prefab(X.billboard(rng)), x, z, { ry });
        for (const side of [-1.4, 1.4])
          dress.block(x + Math.cos(ry) * side, z - Math.sin(ry) * side, 0.5);
      }
      const gs = Math.PI / 2 - 0.4;
      const gd = c.outer + 3.8;
      const gx = Math.cos(gs) * gd;
      const gz = Math.sin(gs) * gd;
      if (Math.hypot(gx, gz) + 3.6 < radius * 0.95) {
        const ry = Math.atan2(-gx, -gz);
        dress.place(dress.prefab(X.grandstand(rng)), gx, gz, { ry });
        for (const off of [-3.4, 0, 3.4])
          dress.block(gx + Math.cos(ry) * off, gz - Math.sin(ry) * off, 2.3);
      }
      specials.push(() => {
        const cone = X.trafficCone();
        const pts = [];
        for (let i = 0; i < 9; i++)
          pts.push({ x: -c.mid * 0.45 + i * 2.6 * 0.5 - 2, z: (i % 2 ? 1.8 : -1.8) + 2 });
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * TAU;
          if (i % 5) continue;
          pts.push({ x: Math.cos(a) * (c.inner - 0.9), z: Math.sin(a) * (c.inner - 0.9) });
        }
        strew(
          dress,
          [cone],
          pts.filter((p) => !blockedBy(obstacles, p.x, p.z, 0.3)),
          { sizes: [0.9, 1.1], tint: WHITE },
        );
        const tufts = ['#4f8f3a', '#5fa34a'].map((col) => P.tuft(rng, col, 0.55));
        const tp = [];
        for (let i = 0; i < 260; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) tp.push(p);
        }
        strew(dress, tufts, tp, { sizes: [0.8, 1.3] });
        const flowersG = ['#ffffff', '#ffd23f', '#ff6f91'].map((col) => P.flower(rng, col, 0.45));
        const fp = flowersG.map(() => []);
        for (let i = 0; i < 70; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.3)) fp[i % 3].push(p);
        }
        flowersG.forEach((g, i) => strew(dress, [g], fp[i], { sizes: [0.9, 1.4], tint: WHITE }));
      });
    },
    abstract() {
      // Polka dots in bright colours, rings and a rainbow path.
      const dots = ['#ffd166', '#ff7ab8', '#4cc9f0', '#06d6a0', '#ffffff'];
      for (let i = 0; i < 80; i++) {
        const p = inDisc(rng);
        decals.blob(dots[i % 5], 0.03 + (i % 4) * 0.008, p.x, p.z, rr(0.5, 1.8), {
          segments: 14,
          rings: 1,
        });
      }
      for (let i = 0; i < 5; i++) {
        const p = spot(2, 8);
        if (!p) continue;
        const r = rr(2.4, 4);
        glowDecals.blob(dots[i % 4], 0.05, p.x, p.z, r, { inner: 0.86, segments: 28, rings: 1 });
        glowDecals.blob(dots[(i + 2) % 4], 0.05, p.x, p.z, r * 0.55, {
          inner: 0.82,
          segments: 24,
          rings: 1,
        });
      }
      const bands = ['#e8383d', '#ff9a3c', '#ffd23f', '#5cc86a', '#4fb3f2', '#8a5aff'];
      bands.forEach((col, i) => {
        decals.ribbon(col, 0.06 + i * 0.002, offsetLine(trailLine, (i - 2.5) * 0.5), 0.55, {
          columns: 1,
          step: 0.9,
        });
      });
      const names = ['cube', 'cone', 'sphere', 'cylinder', 'pyramid', 'octa', 'ring', 'blocks'];
      const pool = [];
      for (let i = 0; i < 16; i++)
        pool.push(
          dress.prefab(X.shape(rng, names[i % names.length], X.ABSTRACT_COLORS[(i * 3) % 8])),
        );
      solids(pool, 22, { r: 1.4, minD: 7, scale: [0.8, 1.3] });
      solids(
        [0, 1, 2].map(() => dress.prefab(X.helixPole(rng))),
        4,
        { r: 0.4, minD: 8 },
      );
      const arch = spot(3, 12);
      if (arch) {
        const ry = rr(0, TAU);
        dress.place(dress.prefab(X.rainbowArch(3.4)), arch.x, arch.z, {
          ry,
          y: heightAt(arch.x, arch.z) - 0.1,
        });
        for (const side of [-1, 1])
          dress.block(arch.x + Math.cos(ry) * 3.4 * side, arch.z - Math.sin(ry) * 3.4 * side, 0.7);
      }
      specials.push(() => {
        const cs = X.ABSTRACT_COLORS.map((col) => X.confetti(col));
        const pts = [];
        for (let i = 0; i < 480; i++) pts.push(inDisc(rng));
        strew(dress, cs, pts, { sizes: [0.9, 1.6], tint: WHITE });
        const gems = X.ABSTRACT_COLORS.slice(0, 5).map((col) =>
          P.build((m) => m.ball(col, 0, 0.2, 0, 0.2, 0.28, 0.2, 'octa')),
        );
        const gp = [];
        for (let i = 0; i < 50; i++) {
          const p = inDisc(rng);
          if (free(p.x, p.z, 0.4)) gp.push(p);
        }
        strew(dress, gems, gp, { sizes: [0.8, 1.6], tint: WHITE });
      });
    },
  };

  /** Pairs of boot prints along a polyline, dark on the ground. */
  function footprints(line, color) {
    if (line.length < 5) return;
    const print = P.build((m) => {
      m.ball(color, 0, 0.02, -0.14, 0.15, 0.03, 0.24, 'ico');
      m.ball(color, 0, 0.02, 0.22, 0.12, 0.03, 0.14, 'ico');
    });
    const pts = alongLine(line, 1.1).map((q, i) => {
      const side = i % 2 ? 0.4 : -0.4;
      return {
        x: q.x - Math.sin(q.heading) * side,
        z: q.z + Math.cos(q.heading) * side,
        ry: -q.heading + Math.PI / 2,
        s: 1,
      };
    });
    strew(dress, [print], pts, { tint: WHITE });
  }

  SPECIAL[flavor]?.();

  return {
    flavor,
    circuit,
    spawn,
    /** Is (x, z) a place for a model of the kit (not on the trail or the circuit)? */
    blocked: (x, z, m = 1.5) => onTrail(x, z, m) || avoids(x, z, m),
    finish() {
      for (const fn of specials) fn();
      dress.decal(decals.build());
      dress.decal(glowDecals.build(), { glow: true });
      if (kit.hasModel('detail')) {
        scatterDetails(kit, dress.group, {
          count: 100,
          rng,
          sample: inDisc,
          heightAt,
          minHeight: 0.45,
          accept: (x, z) => free(x, z, 0.5),
        });
      }
      return dress;
    },
    dress,
  };
}
