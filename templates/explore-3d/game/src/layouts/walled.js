// Walled layout: a yard closed by a ring of border segments (fence, wall...). Landmarks and props
// stand inside. The hero cannot reach the ring (the world keeps it inside).
//
// GB-177: the yard is dressed by hand with merged primitives, in the spirit of its theme:
//   dungeon  flagstone floor with a glowing rune circle, braziers, round towers, a portcullis gate,
//            rubble, bones, broken pillars, slime pools, cracks and candles
//   castle   paved courtyard (plaza, paths, ring road) on a lawn, towers with roofs and flags, a
//            gatehouse, banners, a well, market stalls, haystacks, an archery range, tents, beds
//   spooky   graveyard with fenced plots and rows of gravestones, dead trees, fog banks, pumpkins,
//            lamp posts, stepping stones, standing stones, candles and bats
// Everything is built from the context's random generator only (same seed, same yard). Each kind
// of thing is merged into one mesh (no draw call per gravestone), the tiny ones cast no shadow,
// and the hero's obstacles are registered for everything solid.
import * as THREE from 'three';
import { makeMaterial } from '../materials.js';
import { applyCartoonLook } from '../toon.js';
import { scatterDetails } from '../decor.js';
import { createSpotFinder, placeCollectibles, placeDecor, discSampler } from './spots.js';

/** Most border segments of the ring (cost on weak machines). */
const MAX_SEGMENTS = 120;
/** Half width of the paths from the plaza to the wall. */
const PATH_HALF = 1.35;
/** Every flat decal floats this much above the ground, on top of its own lift (hills, big triangles). */
export const DECAL_BASE = 0.03;
/** The flavours of a walled yard. */
export const WALLED_FLAVORS = ['dungeon', 'castle', 'spooky'];

const TAU = Math.PI * 2;
const clampN = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// --- Pure helpers (tested in Node) ---------------------------------------------------------

/**
 * Which dress the yard gets. The game gives the theme id (`values.theme`) when it can; without it
 * the colours of the theme tell them apart: a dark sky is a dungeon (or the spooky yard when the
 * ground is a saturated purple), a light sky a castle.
 */
export function flavorOf(values) {
  const named = values.theme ?? values.themeId;
  if (WALLED_FLAVORS.includes(named)) return named;
  const hsl = (c, fallback) =>
    new THREE.Color(c ?? fallback).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace);
  const sky = hsl(values.skyColor, '#8fa9d6');
  const ground = hsl(values.groundColor, '#8d8a99');
  if (sky.l >= 0.45) return 'castle';
  return ground.s > 0.19 ? 'spooky' : 'dungeon';
}

/** Distance from (x, z) to the nearest of the rays that leave the origin at `angles`. */
export function pathDistance(x, z, angles) {
  const d = Math.hypot(x, z);
  let best = Infinity;
  for (const a of angles) {
    const along = x * Math.cos(a) + z * Math.sin(a);
    best = Math.min(best, along <= 0 ? d : Math.abs(-x * Math.sin(a) + z * Math.cos(a)));
  }
  return best;
}

/**
 * Flagstones: rows of rectangles of random length laid side by side (a running bond), kept when
 * their four corners are `inside` and `skip` does not drop them. Pure: returns the rectangles.
 * @returns {{x0:number,x1:number,z0:number,z1:number,row:number}[]}
 */
export function flagstones({
  rng,
  extent,
  rowHeight = 1.15,
  minLen = 0.9,
  maxLen = 2.1,
  gap = 0.08,
  inside,
  skip,
}) {
  const tiles = [];
  let row = 0;
  for (let z = -extent; z < extent; z += rowHeight, row++) {
    let x = -extent - rng() * maxLen; // a different phase in every row
    while (x < extent) {
      const len = minLen + rng() * (maxLen - minLen);
      const t = {
        x0: x + gap / 2,
        x1: x + len - gap / 2,
        z0: z + gap / 2,
        z1: z + rowHeight - gap / 2,
        row,
      };
      x += len;
      if (
        !inside(t.x0, t.z0) ||
        !inside(t.x1, t.z0) ||
        !inside(t.x0, t.z1) ||
        !inside(t.x1, t.z1)
      ) {
        continue;
      }
      if (skip && skip((t.x0 + t.x1) / 2, (t.z0 + t.z1) / 2)) continue;
      tiles.push(t);
    }
  }
  return tiles;
}

/** Unit shapes shared by every merged mesh (never freed with a scene). */
const pyramid = new THREE.ConeGeometry(1, 1, 4);
pyramid.rotateY(Math.PI / 4);
const U = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 12),
  cyl6: new THREE.CylinderGeometry(1, 1, 1, 6),
  taper: new THREE.CylinderGeometry(0.8, 1, 1, 10),
  bowl: new THREE.CylinderGeometry(1, 0.55, 1, 10),
  spike: new THREE.CylinderGeometry(0.22, 1, 1, 5),
  cone: new THREE.ConeGeometry(1, 1, 10),
  cone6: new THREE.ConeGeometry(1, 1, 6),
  pyramid,
  ball: new THREE.SphereGeometry(1, 10, 7),
  ball6: new THREE.SphereGeometry(1, 6, 4),
  rock: new THREE.DodecahedronGeometry(1, 0),
  arch: new THREE.TorusGeometry(1, 0.1, 5, 16, Math.PI),
};
for (const g of Object.values(U)) g.userData.shared = true;

const TMP = {
  m: new THREE.Matrix4(),
  n: new THREE.Matrix3(),
  q: new THREE.Quaternion(),
  e: new THREE.Euler(0, 0, 0, 'YXZ'),
  p: new THREE.Vector3(),
  s: new THREE.Vector3(),
  v: new THREE.Vector3(),
  b: new THREE.Matrix4(),
};

/**
 * Collects shapes (transformed copies of unit geometries, each with one colour) into one
 * geometry. `y` is the bottom of a box / cylinder / cone, the centre of a ball. Rotations turn
 * around the base of the shape. `at(x, y, z, yaw, fn)` draws what `fn` adds in a frame placed at
 * that spot (and turned around Y), so a tower can be described around its own origin.
 */
export function createMerger() {
  const positions = [];
  const normals = [];
  const colors = [];
  let base = new THREE.Matrix4();
  const known = new Map();
  const toColor = (c) => {
    if (c.isColor) return c;
    let k = known.get(c);
    if (!k) known.set(c, (k = new THREE.Color(c)));
    return k;
  };

  /** Generic: scale (sx, sy, sz), Euler (rx, ry, rz), pivot `oy` above the position. */
  function add(geo, color, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, oy = 0) {
    TMP.e.set(rx, ry, rz);
    TMP.q.setFromEuler(TMP.e);
    TMP.s.set(sx, sy, sz);
    TMP.p.set(x, y, z);
    TMP.m.compose(TMP.p, TMP.q, TMP.s);
    TMP.v.set(0, oy, 0).applyQuaternion(TMP.q);
    TMP.m.setPosition(x + TMP.v.x, y + TMP.v.y, z + TMP.v.z);
    TMP.m.premultiply(base);
    TMP.n.getNormalMatrix(TMP.m);
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pa = g.attributes.position;
    const na = g.attributes.normal;
    const col = toColor(color);
    for (let i = 0; i < pa.count; i++) {
      TMP.p.fromBufferAttribute(pa, i).applyMatrix4(TMP.m);
      positions.push(TMP.p.x, TMP.p.y, TMP.p.z);
      TMP.v.fromBufferAttribute(na, i).applyMatrix3(TMP.n).normalize();
      normals.push(TMP.v.x, TMP.v.y, TMP.v.z);
      colors.push(col.r, col.g, col.b);
    }
    if (g !== geo) g.dispose();
  }

  return {
    add,
    /** Box with its bottom at y. */
    box: (c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) =>
      add(U.box, c, x, y, z, w, h, d, rx, ry, rz, h / 2),
    /** Cylinder / cone / pyramid with its bottom at y, radius r. */
    cyl: (c, x, y, z, r, h, kind = 'cyl', ry = 0, rx = 0, rz = 0) =>
      add(U[kind], c, x, y, z, r, h, r, rx, ry, rz, h / 2),
    /** Ball (or ellipsoid) centred at y. */
    ball: (c, x, y, z, rx, ry = rx, rz = rx, kind = 'ball') => add(U[kind], c, x, y, z, rx, ry, rz),
    /** Tapering limb from (x, y, z) leaning `tilt` from the vertical towards `yaw`. */
    limb: (c, x, y, z, len, r, yaw, tilt) =>
      add(U.spike, c, x, y, z, r, len, r, tilt, yaw, 0, len / 2),
    /** Draw `fn` in a frame placed at (x, y, z), turned by `yaw` around Y and leaning by `lean`. */
    at(x, y, z, yaw, fn, lean = 0) {
      const saved = base;
      TMP.e.set(0, yaw, lean);
      TMP.q.setFromEuler(TMP.e);
      TMP.b.compose(TMP.p.set(x, y, z), TMP.q, TMP.s.set(1, 1, 1));
      base = new THREE.Matrix4().multiplyMatrices(saved, TMP.b);
      fn();
      base = saved;
    },
    /** Number of vertices collected. */
    get count() {
      return positions.length / 3;
    },
    /** The merged geometry, or null when nothing was added. */
    build() {
      if (!positions.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      return g;
    },
  };
}

/**
 * Flat shapes laid on the ground: every vertex follows the terrain (plus `lift`). `quad`, `fan`
 * (a wobbly disc), `strip` (a line with a width) and `arc` all end as triangles facing up.
 * With `alpha` the colours get a fourth value (soft edges for fog and glows).
 */
export function createDecals(heightAt, { alpha = false } = {}) {
  const positions = [];
  const colors = [];
  const known = new Map();
  const toColor = (c) => {
    if (c.isColor) return c;
    let k = known.get(c);
    if (!k) known.set(c, (k = new THREE.Color(c)));
    return k;
  };
  const vertex = (x, z, lift, c, a) => {
    positions.push(x, heightAt(x, z) + DECAL_BASE + lift, z);
    colors.push(c.r, c.g, c.b);
    if (alpha) colors.push(a);
  };
  /** One triangle, wound so that it faces up. */
  const tri = (c, lift, ax, az, bx, bz, cx, cz, a = [1, 1, 1]) => {
    const cross = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
    // (b - a) x (c - a) has y = (bz - az)(cx - ax) - (bx - ax)(cz - az): up when positive.
    const up = -cross > 0;
    const col = toColor(c);
    vertex(ax, az, lift, col, a[0]);
    if (up) {
      vertex(bx, bz, lift, col, a[1]);
      vertex(cx, cz, lift, col, a[2]);
    } else {
      vertex(cx, cz, lift, col, a[2]);
      vertex(bx, bz, lift, col, a[1]);
    }
  };
  const api = {
    tri,
    /** Rectangle given by its four corners in order. */
    quad(c, lift, p0, p1, p2, p3) {
      tri(c, lift, p0[0], p0[1], p1[0], p1[1], p2[0], p2[1]);
      tri(c, lift, p0[0], p0[1], p2[0], p2[1], p3[0], p3[1]);
    },
    /** Axis aligned rectangle. */
    rect(c, lift, x0, z0, x1, z1) {
      api.quad(c, lift, [x0, z0], [x0, z1], [x1, z1], [x1, z0]);
    },
    /**
     * Disc of radii (rx, rz), turned by `rot`, with a radius that wobbles by `wobble` (0..1).
     * Two rings so a big disc follows the ground; the alpha of the centre / middle / rim comes
     * from `a`.
     */
    fan(c, lift, cx, cz, rx, rz, rot = 0, segs = 14, wobble = 0, phase = 0, a = [1, 1, 1]) {
      const big = Math.max(rx, rz);
      // Rings about 1.6 apart and segments about 2 apart on the rim: a big disc follows the ground.
      const rings = Math.max(2, Math.ceil(big / 1.6));
      const n = Math.max(segs, Math.ceil((TAU * big) / 2));
      const alphaAt = (t) =>
        t < 0.55 ? a[0] + ((a[1] - a[0]) * t) / 0.55 : a[1] + ((a[2] - a[1]) * (t - 0.55)) / 0.45;
      const at = (k, t) => {
        const ang = (k / n) * TAU;
        const w =
          1 +
          wobble * Math.sin(ang * 3 + phase) * 0.6 +
          wobble * Math.sin(ang * 5 + phase * 2) * 0.4;
        const lx = Math.cos(ang) * rx * w * t;
        const lz = Math.sin(ang) * rz * w * t;
        return [
          cx + lx * Math.cos(rot) - lz * Math.sin(rot),
          cz + lx * Math.sin(rot) + lz * Math.cos(rot),
        ];
      };
      for (let k = 0; k < n; k++) {
        const t1 = 1 / rings;
        const p0 = at(k, t1);
        const p1 = at(k + 1, t1);
        tri(c, lift, cx, cz, p0[0], p0[1], p1[0], p1[1], [a[0], alphaAt(t1), alphaAt(t1)]);
        for (let i = 1; i < rings; i++) {
          const ta = i / rings;
          const tb = (i + 1) / rings;
          const q0 = at(k, ta);
          const q1 = at(k + 1, ta);
          const r0 = at(k, tb);
          const r1 = at(k + 1, tb);
          const aa = alphaAt(ta);
          const ab = alphaAt(tb);
          tri(c, lift, q0[0], q0[1], r0[0], r0[1], r1[0], r1[1], [aa, ab, ab]);
          tri(c, lift, q0[0], q0[1], r1[0], r1[1], q1[0], q1[1], [aa, ab, aa]);
        }
      }
    },
    /** A line of `width` through the points [[x, z], ...]. */
    strip(c, lift, points, width) {
      for (let i = 0; i + 1 < points.length; i++) {
        const [px, pz] = points[i];
        const [qx, qz] = points[i + 1];
        const len = Math.hypot(qx - px, qz - pz) || 1;
        const nx = (-(qz - pz) / len) * (width / 2);
        const nz = ((qx - px) / len) * (width / 2);
        api.quad(
          c,
          lift,
          [px + nx, pz + nz],
          [px - nx, pz - nz],
          [qx - nx, qz - nz],
          [qx + nx, qz + nz],
        );
      }
    },
    /** A ring segment around (cx, cz) from radius r0 to r1 and angle a0 to a1. */
    arc(c, lift, cx, cz, r0, r1, a0, a1, segs = 24) {
      for (let k = 0; k < segs; k++) {
        const t0 = a0 + ((a1 - a0) * k) / segs;
        const t1 = a0 + ((a1 - a0) * (k + 1)) / segs;
        api.quad(
          c,
          lift,
          [cx + Math.cos(t0) * r0, cz + Math.sin(t0) * r0],
          [cx + Math.cos(t0) * r1, cz + Math.sin(t0) * r1],
          [cx + Math.cos(t1) * r1, cz + Math.sin(t1) * r1],
          [cx + Math.cos(t1) * r0, cz + Math.sin(t1) * r0],
        );
      }
    },
    get count() {
      return positions.length / 3;
    },
    build() {
      if (!positions.length) return null;
      const g = new THREE.BufferGeometry();
      const n = positions.length / 3;
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, alpha ? 4 : 3));
      const up = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) up[i * 3 + 1] = 1;
      g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
      return g;
    },
  };
  return api;
}

// --- The scene shared by the three dresses -------------------------------------------------

/** Colours of every dress. */
const PAL = {
  dungeon: {
    underlay: '#34324a',
    tiles: ['#4d4a63', '#585471', '#46435a', '#615d7a', '#524f68'],
    moss: '#4b5e48',
    stone: ['#5d5a73', '#6a6684', '#53506a', '#726e8c'],
    rubble: ['#6b6783', '#575470', '#7a768f', '#4a4760'],
    iron: '#2f2f3a',
    wood: '#5a3d2b',
    cloth: ['#7a1f2e', '#4a2a6a', '#2d4a6a'],
    glow: '#a56bff',
    flame: '#ff8a1f',
  },
  castle: {
    tiles: ['#bdb8c6', '#b0abbb', '#c7c2d0', '#a9a4b4', '#b8b2c2'],
    grass: ['#6aa84f', '#5c9a46', '#78b45a'],
    stone: ['#c4bfce', '#b2adbf', '#d0cbd8', '#a8a3b6'],
    iron: '#3a3b48',
    wood: '#8a5a35',
    woodDark: '#5e3c24',
    roofs: ['#b5483a', '#3f6fb5'],
    cloth: ['#c0392b', '#2f6db5', '#e8b923'],
    hay: '#e0b84c',
  },
  spooky: {
    stone: ['#8c8799', '#7d7890', '#9a95a8', '#6f6a82'],
    moss: '#4f6b4a',
    dead: '#3a2c36',
    deadLight: '#4a3a46',
    soil: '#3e2a44',
    soilLight: '#4a3358',
    iron: '#25222e',
    pumpkin: ['#f28a1e', '#e8741a', '#f59a2c'],
    candle: '#f4ecd0',
    green: '#9bff7a',
    amber: '#ffb347',
  },
};

/**
 * Where the pieces go: the angle of the paths, the size of the plaza, the towers on the diagonals
 * and the zones (graveyard plots) the other things keep out of. Pure: only uses `rng`.
 */
export function planYard(ringRadius, rng) {
  const base = rng() * (Math.PI / 2);
  const pathAngles = [0, 1, 2, 3].map((k) => base + (k * Math.PI) / 2);
  return {
    ringRadius,
    pathAngles,
    plazaR: clampN(ringRadius * 0.2, 4.6, 8.5),
    towerAngles: pathAngles.map((a) => a + Math.PI / 4),
    gateAngle: pathAngles[0],
    zones: [],
  };
}

function createScene(ctx, flavor, plan) {
  const { values, heightAt, rng, obstacles, root } = ctx;
  const style = values.visualStyle;
  const cartoon = style === 'cartoon-3d';
  const R = plan.ringRadius;
  const pal = PAL[flavor];
  const materials = [];
  const hulls = [];
  const track = (m) => {
    materials.push(m);
    return m;
  };

  const lit = (extra = {}) => track(makeMaterial(style, { vertexColors: true, ...extra }));
  const decalLit = () =>
    lit({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const basic = (extra = {}) =>
    track(new THREE.MeshBasicMaterial({ vertexColors: true, ...extra }));

  const S = {
    flavor,
    plan,
    R,
    pal,
    heightAt,
    rng,
    style,
    cartoon,
    solid: createMerger(), // big pieces: shadow and outline
    small: createMerger(), // little pieces: no shadow, no outline
    glow: createMerger(), // flames, lit windows: not lit by the sun
    halo: createMerger(), // soft light around flames (added on the screen)
    floor: createDecals(heightAt), // paving, grass, soil
    floorGlow: createDecals(heightAt), // runes, slime
    fog: createDecals(heightAt, { alpha: true }),
    extras: [], // meshes added by a dress (bats...)
    rr: (a, b) => a + rng() * (b - a),
    pick: (list) => list[Math.floor(rng() * list.length)],
    /** A colour of `hex` a little lighter or darker. */
    jit(hex, amount = 0.08) {
      return new THREE.Color(hex).multiplyScalar(1 + (rng() - 0.5) * 2 * amount);
    },
    ground: (x, z) => heightAt(x, z) - 0.03,
    track,
    obstacles,
    tops: [], // flat tops where a crow can sit: { x, y, z }
    /** The same frame (spot, yaw, lean) for every merger: what `fn` adds goes into the right one. */
    at(x, y, z, yaw, fn, lean = 0) {
      const mergers = [S.solid, S.small, S.glow, S.halo];
      const run = (i) =>
        i < mergers.length ? mergers[i].at(x, y, z, yaw, () => run(i + 1), lean) : fn();
      run(0);
    },
    /** Register something solid: a circle, or a box (half sizes hw, hd). */
    block(x, z, r, hw, hd) {
      obstacles.push(hw === undefined ? { x, z, r } : { x, z, hw, hd, r });
    },
    /** Is the spot free of paths, plaza, zones and obstacles, with `c` to spare? */
    free(x, z, c = 1) {
      const d = Math.hypot(x, z);
      if (d < plan.plazaR + c || d > R - 3.4 - c * 0.3) return false;
      if (pathDistance(x, z, plan.pathAngles) < PATH_HALF + c) return false;
      for (const zone of plan.zones) {
        if (Math.abs(x - zone.x) < zone.hw + c && Math.abs(z - zone.z) < zone.hd + c) return false;
      }
      for (const o of obstacles) if (Math.hypot(o.x - x, o.z - z) < o.r + c) return false;
      return true;
    },
    /** A random free spot between two distances from the centre, or null. */
    spot(c = 1, minD = 0, maxD = R - 4, tries = 60) {
      for (let i = 0; i < tries; i++) {
        const a = rng() * TAU;
        const d = Math.sqrt(minD * minD + rng() * (maxD * maxD - minD * minD));
        const x = Math.cos(a) * d;
        const z = Math.sin(a) * d;
        if (S.free(x, z, c)) return { x, z };
      }
      return null;
    },
  };

  const shared = {
    floor: decalLit(),
    floorGlow: basic({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    solid: lit(),
    small: lit(),
    glow: basic(),
    halo: basic({
      transparent: true,
      opacity: 0.15,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
    fog: basic({ transparent: true, depthWrite: false, side: THREE.DoubleSide }),
  };
  S.materials = shared;

  /** Add the merged meshes to `root` (call once, after the dress is built). */
  S.finish = () => {
    const put = (geo, material, { shadow = false, outline = false, order = 0 } = {}) => {
      if (!geo) return null;
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = shadow;
      mesh.receiveShadow = material !== shared.glow && material !== shared.halo;
      mesh.renderOrder = order;
      if (outline && cartoon) {
        applyCartoonLook(mesh);
        mesh.traverse((o) => o.userData.isOutline && hulls.push(o.geometry));
      } else {
        mesh.userData.noOutline = true;
      }
      root.add(mesh);
      return mesh;
    };
    put(S.floor.build(), shared.floor);
    put(S.floorGlow.build(), shared.floorGlow, { order: 1 });
    put(S.solid.build(), shared.solid, { shadow: true, outline: true });
    put(S.small.build(), shared.small);
    const glow = put(S.glow.build(), shared.glow);
    const halo = put(S.halo.build(), shared.halo, { order: 3 });
    const fog = put(S.fog.build(), shared.fog, { order: 4 });
    if (halo) halo.userData.noOutline = true;
    // The flames flicker: the colour of the shared material is changed when it is drawn.
    if (glow) {
      glow.onBeforeRender = () => {
        const t = performance.now() / 1000;
        shared.glow.color.setScalar(0.88 + 0.07 * Math.sin(t * 9) + 0.05 * Math.sin(t * 23.3));
      };
    }
    // The fog banks breathe and drift slowly around the yard.
    if (fog) {
      fog.onBeforeRender = () => {
        const t = performance.now() / 1000;
        fog.rotation.y = t * 0.01;
        shared.fog.opacity = 0.8 + 0.2 * Math.sin(t * 0.35);
      };
    }
    for (const m of S.extras) root.add(m);
  };

  S.dispose = () => {
    for (const g of hulls) g.dispose();
    for (const m of materials) m.dispose();
  };
  return S;
}

// --- Pieces used by several dresses ---------------------------------------------------------

/** A flame (cone, inner cone and a soft halo) at (x, y, z), `s` times the normal size. */
function flame(S, x, y, z, s = 1, color = '#ff8a1f', core = '#ffe08a', halo = '#ff9a3c') {
  S.glow.add(U.cone6, color, x, y, z, 0.15 * s, 0.5 * s, 0.15 * s, 0, 0, 0, 0.25 * s);
  S.glow.add(U.cone6, core, x, y, z, 0.08 * s, 0.3 * s, 0.08 * s, 0, 0, 0, 0.15 * s);
  S.halo.ball(halo, x, y + 0.25 * s, z, 0.55 * s, 0.7 * s, 0.55 * s, 'ball');
}

/** A standing iron brazier with a fire in it. */
function brazier(S, x, z, tall = 1) {
  const y = S.ground(x, z);
  const { iron } = S.pal;
  S.at(x, y, z, 0, () => {
    const legH = 0.85 * tall;
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.4;
      S.at(0, 0, 0, a, () => {
        S.solid.add(U.box, iron, 0.26, 0, 0, 0.07, legH, 0.07, 0, 0, 0.2, legH / 2);
      });
    }
    S.solid.cyl(iron, 0, legH, 0, 0.42, 0.3, 'bowl');
    S.solid.cyl(iron, 0, legH + 0.28, 0, 0.44, 0.06, 'cyl');
    S.glow.cyl('#ff5a1a', 0, legH + 0.27, 0, 0.36, 0.05);
    flame(S, 0, legH + 0.3, 0, 1.2);
    flame(S, 0.14, legH + 0.3, 0.08, 0.7, '#ffb347');
  });
  S.block(x, z, 0.4);
}

/** A tall pole with a cloth banner, the cloth turned to face the yard (`yaw` as for `at`). */
function banner(S, x, z, yaw, color, trim = '#e8d9a0') {
  const y = S.ground(x, z);
  S.at(x, y, z, yaw, () => {
    S.solid.cyl(S.pal.iron, 0, 0, 0, 0.07, 3.6, 'cyl6');
    S.solid.cyl('#d4b04a', 0, 3.6, 0, 0.1, 0.1, 'ball6');
    S.solid.box(S.pal.iron, 0, 3.15, 0, 1.15, 0.08, 0.08);
    S.solid.box(color, 0, 1.45, 0.02, 0.92, 1.7, 0.05);
    S.solid.box(trim, 0, 2.95, 0.04, 0.92, 0.1, 0.06);
    S.solid.add(U.box, color, 0, 1.45, 0.02, 0.65, 0.65, 0.05, 0, 0, Math.PI / 4);
    S.solid.add(U.ball6, trim, 0, 2.1, 0.06, 0.12, 0.12, 0.05);
  });
  S.block(x, z, 0.25);
}

/** A jagged heap of rocks. */
function rubble(S, x, z, size = 1) {
  const y = S.ground(x, z);
  const n = 4 + Math.floor(S.rng() * 5);
  const palette = S.pal.rubble ?? S.pal.stone;
  for (let i = 0; i < n; i++) {
    const a = S.rng() * TAU;
    const d = S.rng() * 0.55 * size;
    const r = (0.2 + S.rng() * 0.3) * size;
    const stack = d < 0.25 * size ? r * 0.7 : 0;
    S.solid.add(
      U.rock,
      S.jit(S.pick(palette)),
      x + Math.cos(a) * d,
      y + r * 0.35 + stack,
      z + Math.sin(a) * d,
      r * (0.9 + S.rng() * 0.4),
      r * 0.65,
      r * (0.9 + S.rng() * 0.4),
      S.rng() * 3,
      S.rng() * 3,
      S.rng() * 3,
    );
  }
  S.block(x, z, 0.45 * size);
}

/** A skull and a few bones on the floor. */
function bones(S, x, z) {
  const y = S.ground(x, z);
  const bone = '#e8e2d0';
  const m = S.small;
  S.at(x, y, z, S.rng() * TAU, () => {
    if (S.rng() < 0.6) {
      m.ball(bone, 0, 0.12, 0, 0.13, 0.11, 0.14);
      m.box(bone, 0, 0.02, 0.12, 0.13, 0.06, 0.1);
      m.ball('#16141f', -0.05, 0.14, 0.1, 0.035);
      m.ball('#16141f', 0.05, 0.14, 0.1, 0.035);
    }
    const n = 2 + Math.floor(S.rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = S.rng() * Math.PI;
      const ox = (S.rng() - 0.5) * 0.7;
      const oz = 0.25 + S.rng() * 0.35;
      S.at(ox, 0, oz, a, () => {
        m.add(U.cyl6, bone, 0, 0.05, 0, 0.032, 0.5, 0.032, 0, 0, Math.PI / 2, 0);
        m.ball(bone, 0.25, 0.05, 0, 0.055);
        m.ball(bone, -0.25, 0.05, 0, 0.055);
      });
    }
  });
}

/** A round tower on the wall: `local` +z looks into the yard. */
function tower(S, x, z, o) {
  const { r, h, roof, roofColor, flag } = o;
  const { stone } = S.pal;
  const wall = S.pick(stone);
  const band = S.jit(stone[(stone.indexOf(wall) + 2) % stone.length], 0.04);
  const yaw = Math.atan2(-x, -z);
  const m = S.solid;
  S.at(x, S.ground(x, z), z, yaw, () => {
    m.cyl(band, 0, 0, 0, r * 1.22, 0.55, 'taper');
    m.cyl(wall, 0, 0.5, 0, r, h);
    for (const f of [0.34, 0.66]) m.cyl(band, 0, h * f, 0, r * 1.05, 0.2);
    // Stone courses: dark joint lines drawn as thin rings.
    for (let y = 1.4; y < h - 0.5; y += 1.1) m.cyl(S.jit(wall, 0.1), 0, y, 0, r * 1.012, 0.07);
    // Arrow slits and a door on the side of the yard.
    for (const [a, y] of [
      [0, h * 0.5],
      [-0.55, h * 0.78],
      [0.55, h * 0.78],
      [0.9, h * 0.45],
      [-0.9, h * 0.45],
    ]) {
      S.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => {
        m.box('#1c1a26', 0, y, 0, 0.2, 0.75, 0.16);
        S.glow.box(
          S.flavor === 'castle' ? '#ffd27a' : '#ff9a3c',
          0,
          y + 0.1,
          0.02,
          0.1,
          0.45,
          0.02,
        );
      });
    }
    S.at(0, 0, r, 0, () => {
      m.box(S.pal.wood, 0, 0.45, 0.02, 0.95, 1.55, 0.18);
      m.add(U.cyl, S.pal.wood, 0, 2.0, 0.02, 0.475, 0.18, 0.475, Math.PI / 2, 0, 0);
      m.box('#2a2a36', 0, 0.45, 0.12, 1.15, 0.12, 0.08);
      m.box('#2a2a36', 0, 1.3, 0.12, 1.15, 0.12, 0.08);
      m.box(S.pick(stone), 0, 0.3, 0.4, 1.4, 0.2, 0.7);
    });
    // Parapet.
    m.cyl(band, 0, h + 0.45, 0, r * 1.3, 0.3, 'taper');
    if (roof) {
      m.cyl(roofColor, 0, h + 0.7, 0, r * 1.4, r * 2.0, 'cone');
      m.cyl('#d4b04a', 0, h + 0.7 + r * 2.0, 0, 0.1, 0.2, 'ball6');
      if (flag) {
        m.cyl(S.pal.iron, 0, h + 0.7 + r * 2.0, 0, 0.04, 1.6, 'cyl6');
        m.box(flag, 0.45, h + 0.7 + r * 2.0 + 0.8, 0, 0.9, 0.5, 0.04);
      }
    } else {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        m.box(
          S.jit(wall, 0.06),
          Math.cos(a) * r * 1.2,
          h + 0.7,
          Math.sin(a) * r * 1.2,
          0.62,
          0.65,
          0.42,
          -a + Math.PI / 2,
        );
      }
    }
  });
  return roof ? null : { y: S.ground(x, z) + h + 0.75, yaw };
}

/** A gate in the wall: two pillars, an arch and a closed door (portcullis for the dungeon). */
function gate(S, x, z, o = {}) {
  const yaw = Math.atan2(-x, -z);
  const { stone, wood, iron } = S.pal;
  const m = S.solid;
  const rock = S.pick(stone);
  S.at(x, S.ground(x, z), z, yaw, () => {
    for (const sx of [-2.5, 2.5]) {
      m.box(rock, sx, 0, 0, 1.15, 4.4, 1.7);
      m.box(S.pick(stone), sx, 0, 0.1, 1.35, 0.4, 1.9);
      m.box(S.pick(stone), sx, 4.4, 0, 1.4, 0.35, 1.9);
    }
    m.box(rock, 0, 3.75, 0, 4.0, 1.0, 1.7);
    m.box(S.pick(stone), 0, 4.75, 0, 6.1, 0.6, 1.9);
    for (let i = 0; i < 7; i++) m.box(S.jit(rock, 0.05), -2.7 + i * 0.9, 5.3, 0, 0.55, 0.55, 0.5);
    if (o.portcullis) {
      m.box('#15131d', 0, 0, -0.3, 4.0, 3.8, 0.3);
      for (let i = -4; i <= 4; i++) m.box(iron, i * 0.42, 0, 0.05, 0.08, 3.9, 0.08);
      for (const y of [0.7, 1.7, 2.7, 3.5]) m.box(iron, 0, y, 0.05, 3.9, 0.08, 0.08);
      for (let i = -4; i <= 4; i++) m.cyl(iron, i * 0.42, 0, 0.05, 0.05, 0.3, 'cone6', 0, Math.PI);
    } else {
      m.box(wood, 0, 0, -0.3, 4.0, 3.8, 0.35);
      for (let i = -3; i <= 3; i++) m.box(S.pal.woodDark, i * 0.55, 0, -0.1, 0.06, 3.8, 0.1);
      for (const y of [0.6, 1.9, 3.1]) m.box(iron, 0, y, -0.08, 4.0, 0.16, 0.1);
      m.ball('#d4b04a', 0.4, 1.9, 0.0, 0.14);
      m.ball('#d4b04a', -0.4, 1.9, 0.0, 0.14);
    }
  });
  if (o.torches) {
    for (const sx of [-1, 1]) {
      const px = x + Math.cos(yaw) * sx * 4.1 + Math.sin(yaw) * 1.6;
      const pz = z - Math.sin(yaw) * sx * 4.1 + Math.cos(yaw) * 1.6;
      brazier(S, px, pz, 1.2);
    }
  }
}

/** Paving of flagstones: tiles laid on the ground from the region `inside`. */
function pave(S, o) {
  const { extent, inside, palette, skip, tint, lift = 0.07, rowHeight } = o;
  const tiles = flagstones({ rng: S.rng, extent, inside, skip, rowHeight });
  for (const t of tiles) {
    const cx = (t.x0 + t.x1) / 2;
    const cz = (t.z0 + t.z1) / 2;
    const base = tint?.(cx, cz) ?? S.pick(palette);
    const c = S.jit(base, 0.09);
    S.floor.rect(c, lift, t.x0, t.z0, t.x1, t.z1);
  }
  return tiles.length;
}

// --- More pieces: altar, skeletons, statue, bench, campfire, crows, wisps ------------------------

/** A stone altar with candles, a skull and a dark red cloth. */
function altar(S, x, z, yaw) {
  const { stone } = S.pal;
  S.at(x, S.ground(x, z), z, yaw, () => {
    S.solid.box(stone[2], 0, 0, 0, 2.5, 0.85, 1.2);
    S.solid.box(stone[0], 0, 0.85, 0, 2.8, 0.22, 1.5);
    S.solid.box('#6b1f2a', 0, 1.07, 0, 1.6, 0.04, 1.2);
    for (const sx of [-1.15, 1.15]) {
      S.solid.box(stone[3], sx, 0, 0.6, 0.35, 0.2, 0.35);
      S.solid.box(stone[3], sx, 0, -0.6, 0.35, 0.2, 0.35);
    }
    for (const [cx, h] of [
      [-0.8, 0.45],
      [0.8, 0.35],
      [-0.35, 0.25],
      [0.35, 0.5],
    ]) {
      S.small.cyl('#e9dfc4', cx, 1.09, cx > 0 ? 0.3 : -0.3, 0.06, h, 'cyl6');
      flame(S, cx, 1.09 + h, cx > 0 ? 0.3 : -0.3, 0.45, '#ffd27a', '#fff2c4', '#ffcf7a');
    }
    S.small.ball('#e8e2d0', 0, 1.2, 0, 0.17, 0.15, 0.18);
    S.small.box('#e8e2d0', 0, 1.1, 0.13, 0.15, 0.07, 0.1);
  });
  S.block(
    x,
    z,
    1.5,
    yaw === 0 || Math.abs(Math.sin(yaw)) < 0.5 ? 1.45 : 0.85,
    Math.abs(Math.sin(yaw)) < 0.5 ? 0.85 : 1.45,
  );
}

/** A skeleton chained to the wall by its wrists (flat against the wall, facing the yard). */
function shackledSkeleton(S, x, z, yaw) {
  const bone = '#e8e2d0';
  const iron = S.pal.iron;
  S.at(x, S.ground(x, z), z, yaw, () => {
    S.small.box(S.pal.stone[3], 0, 0.3, 0, 1.7, 2.7, 0.14);
    S.small.ball(bone, 0, 2.15, 0.2, 0.16, 0.18, 0.17);
    S.small.box(bone, 0, 1.92, 0.24, 0.12, 0.08, 0.1);
    S.small.ball('#16141f', -0.06, 2.18, 0.35, 0.035);
    S.small.ball('#16141f', 0.06, 2.18, 0.35, 0.035);
    S.small.box(bone, 0, 1.0, 0.18, 0.08, 0.85, 0.08);
    for (const y of [1.55, 1.38, 1.21]) S.small.box(bone, 0, y, 0.2, 0.5, 0.05, 0.1);
    S.small.box(bone, 0, 0.95, 0.2, 0.42, 0.1, 0.12);
    for (const sx of [-1, 1]) {
      S.small.box(bone, sx * 0.3, 1.45, 0.2, 0.05, 0.05, 0.05, 0, 0, sx * 0.5);
      S.small.add(U.box, bone, sx * 0.4, 1.9, 0.2, 0.05, 0.6, 0.05, 0, 0, sx * 0.25, 0.3);
      S.small.add(U.box, bone, sx * 0.55, 2.35, 0.2, 0.05, 0.4, 0.05, 0, 0, sx * -0.1, 0.2);
      S.small.ball(iron, sx * 0.56, 2.58, 0.2, 0.1, 0.06, 0.1, 'ball6');
      S.small.add(U.box, bone, sx * 0.14, 0.9, 0.2, 0.06, 0.8, 0.06, 0, 0, sx * 0.07, -0.4);
      S.small.add(U.box, bone, sx * 0.2, 0.2, 0.22, 0.06, 0.55, 0.06, 0, 0, sx * -0.05, 0);
      S.small.box(bone, sx * 0.2, 0.2, 0.3, 0.1, 0.05, 0.22);
      for (let k = 0; k < 4; k++)
        S.small.box(iron, sx * 0.56, 2.65 + k * 0.1, 0.12, 0.05, 0.07, 0.05);
    }
  });
}

/** A statue of a knight on a pedestal (decoration, solid). */
function statue(S, x, z, yaw) {
  const { stone } = S.pal;
  S.at(x, S.ground(x, z), z, yaw, () => {
    S.solid.box(stone[1], 0, 0, 0, 1.3, 0.5, 1.3);
    S.solid.box(stone[0], 0, 0.5, 0, 1.0, 0.7, 1.0);
    const c = stone[3];
    S.solid.cyl(c, 0, 1.2, 0, 0.26, 0.9, 'taper');
    S.solid.ball(c, 0, 2.35, 0, 0.2);
    S.solid.cyl(c, 0, 2.4, 0, 0.17, 0.28, 'cone');
    S.solid.box(c, 0.38, 1.4, 0.05, 0.1, 0.7, 0.4);
    S.solid.box(c, -0.4, 1.3, 0.2, 0.07, 1.2, 0.07, 0, 0.15, 0);
    S.solid.box(c, -0.4, 1.0, 0.2, 0.3, 0.07, 0.07);
    S.solid.box(c, 0.22, 1.3, 0, 0.12, 0.5, 0.12, 0, 0, 0.3);
  });
  S.block(x, z, 0.85);
}

/** A wooden bench (low: no collider). */
function bench(S, x, z, yaw) {
  S.at(x, S.ground(x, z), z, yaw, () => {
    S.small.box(S.pal.wood, 0, 0.42, 0, 1.7, 0.08, 0.5);
    S.small.box(S.pal.wood, 0, 0.7, -0.22, 1.7, 0.4, 0.06);
    for (const sx of [-0.7, 0.7]) S.small.box(S.pal.woodDark, sx, 0, 0, 0.1, 0.44, 0.45);
  });
}

/** A campfire: a ring of stones, crossed logs and a flame. */
function campfire(S, x, z) {
  const y = S.ground(x, z);
  S.at(x, y, z, 0, () => {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      S.small.ball(
        S.pick(S.pal.stone),
        Math.cos(a) * 0.62,
        0.08,
        Math.sin(a) * 0.62,
        0.16,
        0.12,
        0.16,
        'rock',
      );
    }
    for (let i = 0; i < 3; i++) {
      S.small.add(
        U.cyl6,
        S.pal.woodDark,
        0,
        0.16,
        0,
        0.07,
        0.8,
        0.07,
        0,
        (i / 3) * Math.PI,
        Math.PI / 2 - 0.2,
      );
    }
    S.glow.cyl('#ff5a1a', 0, 0.14, 0, 0.3, 0.03);
  });
  flame(S, x, y + 0.2, z, 1.3);
  flame(S, x + 0.12, y + 0.2, z + 0.1, 0.8, '#ffb347');
  S.block(x, z, 0.5);
}

/** A crow perched at (x, y, z) looking along `yaw`. */
function crow(S, x, y, z, yaw) {
  S.at(x, y, z, yaw, () => {
    S.small.ball('#17141f', 0, 0.16, 0, 0.1, 0.1, 0.17, 'ball6');
    S.small.ball('#17141f', 0, 0.27, 0.12, 0.07, 0.07, 0.07, 'ball6');
    S.small.add(U.cone6, '#e0a030', 0, 0.27, 0.22, 0.025, 0.1, 0.025, Math.PI / 2, 0, 0);
    S.small.box('#17141f', 0, 0.12, -0.22, 0.1, 0.03, 0.2, 0, 0.3);
    S.small.box('#2b2433', 0.1, 0.17, -0.02, 0.03, 0.1, 0.2);
    S.small.box('#2b2433', -0.1, 0.17, -0.02, 0.03, 0.1, 0.2);
  });
}

// --- Dungeon --------------------------------------------------------------------------------

function dressDungeon(S) {
  const { plan, R, pal } = S;
  const { plazaR } = plan;

  // The floor: a dark underlay (the joints) and flagstones, a few of them missing or mossy.
  const cell = 2.4;
  for (let gx = -R; gx < R; gx += cell) {
    for (let gz = -R; gz < R; gz += cell) {
      if (Math.hypot(gx + cell / 2, gz + cell / 2) < R - 0.4) {
        S.floor.rect(pal.underlay, 0.04, gx, gz, gx + cell, gz + cell);
      }
    }
  }
  pave(S, {
    extent: R,
    palette: pal.tiles,
    inside: (x, z) => Math.hypot(x, z) < R - 0.5,
    skip: () => S.rng() < 0.05,
    tint: () => (S.rng() < 0.08 ? pal.moss : null),
  });

  // The rune circle round the spawn: a pentagram in a double ring, with a candle on each point.
  const rr = Math.min(4.3, plazaR - 0.6);
  const glow = pal.glow;
  S.floorGlow.arc(glow, 0.1, 0, 0, rr + 0.35, rr + 0.5, 0, TAU, 48);
  S.floorGlow.arc(glow, 0.1, 0, 0, rr * 0.45, rr * 0.45 + 0.1, 0, TAU, 32);
  const points = [0, 1, 2, 3, 4].map((k) => {
    const a = (k / 5) * TAU + plan.pathAngles[0];
    return [Math.cos(a) * rr, Math.sin(a) * rr];
  });
  for (let k = 0; k < 5; k++) {
    S.floorGlow.strip(glow, 0.1, [points[k], points[(k + 2) % 5]], 0.11);
  }
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * TAU;
    const r0 = rr + 0.65;
    S.floorGlow.strip(
      S.jit(glow, 0.1),
      0.1,
      [
        [Math.cos(a) * r0, Math.sin(a) * r0],
        [Math.cos(a + 0.05) * (r0 + 0.35), Math.sin(a + 0.05) * (r0 + 0.35)],
      ],
      0.09,
    );
  }
  for (const [px, pz] of points) {
    const wx = px * 1.12;
    const wz = pz * 1.12;
    const y = S.ground(wx, wz);
    for (let i = 0; i < 3; i++) {
      const ox = wx + (S.rng() - 0.5) * 0.35;
      const oz = wz + (S.rng() - 0.5) * 0.35;
      const hh = 0.18 + S.rng() * 0.28;
      S.small.cyl('#e9dfc4', ox, y, oz, 0.05, hh, 'cyl6');
      if (i === 0) flame(S, ox, y + hh, oz, 0.35, '#ffd27a', '#fff2c4', '#ffcf7a');
    }
    S.floor.fan('#d9cfae', 0.085, wx, wz, 0.25, 0.25, 0, 7, 0.4, S.rng() * 6);
  }

  // Braziers along the wall, a pair on each side of a path end, and more between.
  const step = 9 / R;
  for (const pa of plan.pathAngles) {
    for (const side of [-1, 1]) {
      for (let j = pa === plan.gateAngle ? 1 : 0; ; j++) {
        const off = (3.4 / R + j * step) * side;
        if (Math.abs(off) > Math.PI / 4 - 4.5 / R) break;
        const a = pa + off;
        brazier(S, Math.cos(a) * (R - 1.7), Math.sin(a) * (R - 1.7), 1);
      }
    }
  }

  // Towers on the diagonals, each with a fire on top; a portcullis gate at the first path.
  const towerR = clampN(R * 0.055, 1.5, 2.3);
  for (const a of plan.towerAngles) {
    const x = Math.cos(a) * (R + 1.1);
    const z = Math.sin(a) * (R + 1.1);
    const top = tower(S, x, z, { r: towerR, h: 6.2 + S.rng() * 1.4, roof: false });
    if (top) {
      S.glow.cyl('#ff5a1a', x, top.y - 0.1, z, 0.5, 0.08);
      flame(S, x, top.y, z, 1.9);
      S.halo.ball('#ff9a3c', x, top.y + 1.0, z, 1.1, 1.4, 1.1, 'ball');
    }
  }
  const ga = plan.gateAngle;
  gate(S, Math.cos(ga) * (R + 0.2), Math.sin(ga) * (R + 0.2), { portcullis: true, torches: true });
  // Tattered banners hang between the braziers.
  for (const pa of plan.pathAngles.slice(1)) {
    for (const side of [-1, 1]) {
      const a = pa + side * (1.7 / R);
      banner(
        S,
        Math.cos(a) * (R - 1.4),
        Math.sin(a) * (R - 1.4),
        Math.atan2(-Math.cos(a), -Math.sin(a)),
        S.pick(pal.cloth),
        '#8a7a5a',
      );
    }
  }

  // A dark red runner with gold edges from the gate to the rune circle, an altar beside it.
  const runnerEnd = plan.plazaR + 0.2;
  const rdir = [Math.cos(ga), Math.sin(ga)];
  const along = (d, lateral = 0) => [
    rdir[0] * d - rdir[1] * lateral,
    rdir[1] * d + rdir[0] * lateral,
  ];
  for (let d = runnerEnd; d < R - 2.2; d += 2) {
    const pts = [along(d), along(Math.min(d + 2.05, R - 1.9))];
    S.floor.strip('#6b1f2a', 0.1, pts, 1.7);
    S.floor.strip(
      '#c9a23a',
      0.105,
      [along(d, 0.78), along(Math.min(d + 2.05, R - 1.9), 0.78)],
      0.08,
    );
    S.floor.strip(
      '#c9a23a',
      0.105,
      [along(d, -0.78), along(Math.min(d + 2.05, R - 1.9), -0.78)],
      0.08,
    );
  }
  const altarSpot = S.spot(2.6, plazaR + 3, R * 0.6);
  if (altarSpot)
    altar(
      S,
      altarSpot.x,
      altarSpot.z,
      Math.round(Math.atan2(-altarSpot.x, -altarSpot.z) / (Math.PI / 2)) * (Math.PI / 2),
    );
  // Skeletons chained to the wall between the braziers.
  for (let i = 0, placed = 0; i < 40 && placed < 4; i++) {
    const a = S.rng() * TAU;
    const nearTower = plan.towerAngles.some(
      (t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 6 / R,
    );
    const nearPath = plan.pathAngles.some(
      (t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 8 / R,
    );
    if (nearTower || nearPath) continue;
    shackledSkeleton(
      S,
      Math.cos(a) * (R - 0.85),
      Math.sin(a) * (R - 0.85),
      Math.atan2(-Math.cos(a), -Math.sin(a)),
    );
    placed++;
  }

  // Cracks, puddles, grates and slime pools.
  const crack = (x, z) => {
    let px = x;
    let pz = z;
    let a = S.rng() * TAU;
    const pts = [[px, pz]];
    for (let i = 0; i < 4 + Math.floor(S.rng() * 3); i++) {
      a += (S.rng() - 0.5) * 1.2;
      px += Math.cos(a) * (0.5 + S.rng() * 0.5);
      pz += Math.sin(a) * (0.5 + S.rng() * 0.5);
      pts.push([px, pz]);
    }
    S.floor.strip('#1d1b2b', 0.09, pts, 0.1);
  };
  for (let i = 0; i < R * 0.9; i++) {
    const p = S.spot(0.2, 0, R - 3, 20);
    if (p) crack(p.x, p.z);
  }
  for (let i = 0; i < 6 + R * 0.12; i++) {
    const p = S.spot(1.5, 0, R - 4, 30);
    if (!p) continue;
    S.floor.fan(
      '#232744',
      0.095,
      p.x,
      p.z,
      0.7 + S.rng() * 1.1,
      0.5 + S.rng() * 0.8,
      S.rng() * 3,
      12,
      0.3,
      S.rng() * 6,
    );
  }
  for (let i = 0; i < 3; i++) {
    const p = S.spot(2.2, plazaR + 2, R - 6, 30);
    if (!p) continue;
    const r = 0.9 + S.rng();
    S.floor.fan('#2c5a3c', 0.095, p.x, p.z, r * 1.25, r * 1.25, 0, 14, 0.3, S.rng() * 6);
    S.floorGlow.fan('#6fe36a', 0.11, p.x, p.z, r, r * 0.9, S.rng() * 3, 14, 0.35, S.rng() * 6);
    for (let b = 0; b < 4; b++) {
      const a = S.rng() * TAU;
      const d = S.rng() * r * 0.7;
      S.glow.ball(
        '#b8ff9a',
        p.x + Math.cos(a) * d,
        S.ground(p.x, p.z) + 0.12,
        p.z + Math.sin(a) * d,
        0.07 + S.rng() * 0.05,
        0.07,
        0.07,
        'ball6',
      );
    }
    S.halo.ball('#6fe36a', p.x, S.ground(p.x, p.z) + 0.2, p.z, r * 1.1, 0.3, r * 1.1, 'ball');
  }
  for (let i = 0; i < 4; i++) {
    const p = S.spot(1.2, plazaR + 1, R - 5, 30);
    if (!p) continue;
    S.floor.fan('#16141f', 0.1, p.x, p.z, 0.6, 0.6, 0, 12);
    for (let k = -2; k <= 2; k++)
      S.floor.strip(
        '#6a6a78',
        0.11,
        [
          [p.x + k * 0.22, p.z - 0.55],
          [p.x + k * 0.22, p.z + 0.55],
        ],
        0.06,
      );
    S.floor.strip(
      '#6a6a78',
      0.11,
      [
        [p.x - 0.55, p.z],
        [p.x + 0.55, p.z],
      ],
      0.06,
    );
  }

  // Rubble, bones, broken pillars, fallen drums.
  const n = Math.round(R * 0.5);
  for (let i = 0; i < n; i++) {
    const p = S.spot(1.2, 0, R - 3.5);
    if (p) rubble(S, p.x, p.z, 0.8 + S.rng() * 0.9);
  }
  for (let i = 0; i < Math.round(R * 0.8); i++) {
    const p = S.spot(0.4, 0, R - 3);
    if (p) bones(S, p.x, p.z);
  }
  for (let i = 0; i < Math.round(R / 5); i++) {
    const p = S.spot(1.4, plazaR, R - 5);
    if (!p) continue;
    const y = S.ground(p.x, p.z);
    const h = 1.0 + S.rng() * 1.5;
    const stone = S.pal.stone;
    S.at(p.x, y, p.z, S.rng() * TAU, () => {
      S.solid.cyl(S.pick(stone), 0, 0, 0, 0.7, 0.35, 'taper');
      S.solid.cyl(S.pick(stone), 0, 0.3, 0, 0.5, h);
      S.solid.ball(S.pick(stone), 0.05, 0.3 + h, 0, 0.5, 0.25, 0.45, 'rock');
      S.solid.add(U.cyl, S.pick(stone), 1.1, 0.5, 0.3, 0.5, 0.9, 0.5, 0, 0, Math.PI / 2, 0.45);
    });
    S.block(p.x, p.z, 0.65);
    S.block(p.x + 1.0, p.z + 0.3, 0.45);
  }
  // Treasure: a few coins' worth of gold in a pile near a wall (just a glint on the floor).
  for (let i = 0; i < 3; i++) {
    const a = S.rng() * TAU;
    const p = { x: Math.cos(a) * (R - 3), z: Math.sin(a) * (R - 3) };
    if (!S.free(p.x, p.z, 0.8)) continue;
    const y = S.ground(p.x, p.z);
    for (let k = 0; k < 14; k++) {
      const ca = S.rng() * TAU;
      const cd = Math.sqrt(S.rng()) * 0.5;
      S.small.cyl(
        S.jit('#f0c43c', 0.1),
        p.x + Math.cos(ca) * cd,
        y + (0.5 - cd) * 0.3,
        p.z + Math.sin(ca) * cd,
        0.09,
        0.04,
      );
    }
    S.small.ball('#f0c43c', p.x, y + 0.1, p.z, 0.3, 0.14, 0.3, 'ball6');
  }
}

// --- Castle ---------------------------------------------------------------------------------

/** A wooden market stall: a counter, two posts and a striped awning, with goods on it. */
function marketStall(S, x, z, yaw, colorA, colorB) {
  const { wood, woodDark } = S.pal;
  const m = S.solid;
  S.at(x, S.ground(x, z), z, yaw, () => {
    m.box(wood, 0, 0, 0.3, 2.3, 0.95, 1.0);
    m.box(woodDark, 0, 0.95, 0.3, 2.4, 0.08, 1.1);
    for (const sx of [-1.1, 1.1]) {
      m.box(woodDark, sx, 0, -0.15, 0.1, 2.5, 0.1);
      m.box(woodDark, sx, 0, 0.75, 0.1, 2.1, 0.1);
    }
    // The awning: stripes sloping from the back posts down to the front.
    for (let i = 0; i < 8; i++) {
      m.add(
        U.box,
        i % 2 ? colorB : colorA,
        -1.0 + i * 0.285,
        2.35,
        0.3,
        0.285,
        0.07,
        1.25,
        0.28,
        0,
        0,
      );
    }
    m.box(colorA, 0, 2.05, 0.9, 2.4, 0.2, 0.05);
    // Goods: crates, baskets of fruit, a sack.
    m.box(S.pal.woodDark, -0.7, 1.03, 0.3, 0.55, 0.3, 0.5);
    for (let i = 0; i < 4; i++) {
      m.ball(
        S.pick(['#d9382c', '#e8b923', '#6aa84f']),
        -0.85 + (i % 2) * 0.28,
        1.4,
        0.2 + Math.floor(i / 2) * 0.22,
        0.12,
      );
    }
    m.cyl('#c9a35a', 0.15, 1.03, 0.3, 0.3, 0.25, 'taper');
    m.cyl('#8c6a3a', 0.15, 1.28, 0.3, 0.22, 0.05, 'cyl6');
    m.ball('#d8c9a0', 0.8, 1.2, 0.3, 0.26, 0.2, 0.22, 'ball6');
  });
  const quarter = Math.abs(Math.sin(yaw)) > 0.7;
  const hw = quarter ? 0.75 : 1.2;
  const hd = quarter ? 1.2 : 0.75;
  S.block(x, z, 1.25, hw, hd);
}

/** A conical haystack on a round base. */
function haystack(S, x, z, scale = 1) {
  const y = S.ground(x, z);
  const hay = S.pal.hay;
  S.at(x, y, z, S.rng() * TAU, () => {
    S.solid.cyl(S.jit(hay, 0.08), 0, 0, 0, 0.95 * scale, 0.75 * scale, 'taper');
    S.solid.cyl(S.jit(hay, 0.1), 0, 0.7 * scale, 0, 0.85 * scale, 1.2 * scale, 'cone');
    S.solid.box('#8a6a2a', 0, 0.3 * scale, 0, 1.95 * scale, 0.08, 0.08);
    for (let i = 0; i < 6; i++) {
      S.solid.add(
        U.cyl6,
        S.jit('#f0d070', 0.08),
        (S.rng() - 0.5) * 1.1,
        0.5 * scale,
        (S.rng() - 0.5) * 1.1,
        0.03,
        0.5,
        0.03,
        S.rng() - 0.5,
        0,
        S.rng() - 0.5,
        0.25,
      );
    }
  });
  S.block(x, z, 0.95 * scale);
}

/** A target on a wooden stand, for archery. */
function archeryTarget(S, x, z, yaw) {
  const m = S.solid;
  S.at(x, S.ground(x, z), z, yaw, () => {
    m.add(U.box, S.pal.woodDark, -0.45, 0, -0.35, 0.09, 1.6, 0.09, 0.25, 0, 0, 0.8);
    m.add(U.box, S.pal.woodDark, 0.45, 0, -0.35, 0.09, 1.6, 0.09, 0.25, 0, 0, 0.8);
    m.add(U.box, S.pal.woodDark, 0, 0, 0.5, 0.09, 1.4, 0.09, -0.35, 0, 0, 0.7);
    const rings = [
      ['#f4f1e8', 0.62],
      ['#222230', 0.5],
      ['#2f6db5', 0.4],
      ['#c0392b', 0.28],
      ['#f0c43c', 0.14],
    ];
    rings.forEach(([c, r], i) => {
      m.add(U.cyl, c, 0, 1.25, 0.06 + i * 0.02, r, 0.05 + i * 0.01, r, Math.PI / 2, 0, 0);
    });
  });
  S.block(x, z, 0.55);
}

/** A small tent: a pyramid of cloth with a pole and a dark entrance. */
function tent(S, x, z, yaw, color) {
  const m = S.solid;
  S.at(x, S.ground(x, z), z, yaw, () => {
    m.add(U.pyramid, color, 0, 0, 0, 1.55, 1.9, 1.35, 0, 0, 0, 0.95);
    m.box('#e8e2d0', 0, 0.2, 0, 2.2, 0.1, 0.06, 0, 0, 0);
    m.add(U.pyramid, '#2a2230', 0, 0.02, 1.03, 0.55, 1.2, 0.2, 0, 0, 0, 0.6);
    m.cyl(S.pal.woodDark, 0, 1.85, 0, 0.04, 0.8, 'cyl6');
    m.box('#c0392b', 0.28, 2.4, 0, 0.55, 0.3, 0.03);
  });
  S.block(x, z, 1.35);
}

/** A well: stone ring, dark water, two posts, a little roof, a rope and a bucket. */
function well(S, x, z) {
  const m = S.solid;
  const stone = S.pal.stone;
  S.at(x, S.ground(x, z), z, S.rng() * TAU, () => {
    m.cyl(S.pick(stone), 0, 0, 0, 1.25, 0.95, 'cyl');
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      m.box(
        S.jit(S.pick(stone), 0.06),
        Math.cos(a) * 1.2,
        0.9,
        Math.sin(a) * 1.2,
        0.5,
        0.18,
        0.4,
        -a + Math.PI / 2,
      );
    }
    m.cyl('#274a73', 0, 0.8, 0, 0.95, 0.04, 'cyl');
    for (const sx of [-1.15, 1.15]) m.box(S.pal.woodDark, sx, 0.9, 0, 0.14, 2.2, 0.14);
    m.box(S.pal.wood, 0, 3.0, 0, 2.6, 0.14, 0.14);
    m.cyl('#8a3a2a', 0, 3.0, 0, 1.0, 0.1, 'cyl6', Math.PI / 2, 0, 0);
    m.add(U.box, '#b5483a', -0.62, 3.0, 0, 1.45, 0.1, 1.8, 0, 0, 0.5, 0);
    m.add(U.box, '#b5483a', 0.62, 3.0, 0, 1.45, 0.1, 1.8, 0, 0, -0.5, 0);
    m.cyl('#d8cfa8', 0, 1.7, 0, 0.025, 1.3, 'cyl6');
    m.cyl(S.pal.wood, 0, 1.35, 0, 0.2, 0.3, 'taper');
  });
  S.block(x, z, 1.35);
}

function dressCastle(S) {
  const { plan, R, pal } = S;
  const { plazaR } = plan;
  const hw = PATH_HALF + 0.35;
  const walkOuter = R - 1.6;
  const walkInner = R - 4.2;

  // A lawn between the stones: soft blobs of two greens everywhere but on the roads.
  const roadPlan = (x, z) => {
    const d = Math.hypot(x, z);
    return (
      d < plazaR + 0.6 ||
      pathDistance(x, z, plan.pathAngles) < hw + 0.8 ||
      (d > walkInner - 0.6 && d < walkOuter + 0.3)
    );
  };
  for (let i = 0; i < R * 2.2; i++) {
    const a = S.rng() * TAU;
    const d = Math.sqrt(S.rng()) * (R - 2);
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (roadPlan(x, z) && S.rng() < 0.85) continue;
    const r = 2.2 + S.rng() * 3.2;
    S.floor.fan(
      S.jit(S.pick(pal.grass), 0.06),
      0.04 + (i % 3) * 0.004,
      x,
      z,
      r,
      r * (0.7 + S.rng() * 0.4),
      S.rng() * 3,
      14,
      0.25,
      S.rng() * 6,
    );
  }

  // Paving: the plaza (with a ring and a gold heart), the four paths and the ring road.
  const onRoad = (x, z) => {
    const d = Math.hypot(x, z);
    if (d < plazaR) return true;
    if (pathDistance(x, z, plan.pathAngles) < hw && d < walkOuter) return true;
    return d > walkInner && d < walkOuter;
  };
  pave(S, {
    extent: R,
    palette: pal.tiles,
    inside: onRoad,
    tint: (x, z) => {
      const d = Math.hypot(x, z);
      if (d < 1.5) return '#d8b24a';
      if (d > plazaR - 1.3 && d < plazaR - 0.6) return '#b5483a';
      if (d > plazaR - 2.6 && d < plazaR - 2.0) return '#3f6fb5';
      return null;
    },
  });

  // Towers on the diagonals (roofs red and blue in turn), a gatehouse at the first path.
  const towerR = clampN(R * 0.055, 1.5, 2.3);
  plan.towerAngles.forEach((a, i) => {
    tower(S, Math.cos(a) * (R + 1.1), Math.sin(a) * (R + 1.1), {
      r: towerR,
      h: 7 + S.rng() * 1.5,
      roof: true,
      roofColor: pal.roofs[i % 2],
      flag: pal.cloth[i % 3],
    });
  });
  const ga = plan.gateAngle;
  const gx = Math.cos(ga) * (R + 0.2);
  const gz = Math.sin(ga) * (R + 0.2);
  gate(S, gx, gz, { torches: false });
  for (const side of [-1, 1]) {
    const a = ga + side * (5.2 / R);
    tower(S, Math.cos(a) * (R + 0.7), Math.sin(a) * (R + 0.7), {
      r: towerR * 0.8,
      h: 6.0,
      roof: true,
      roofColor: pal.roofs[side > 0 ? 0 : 1],
      flag: pal.cloth[2],
    });
  }
  // Banners along the wall.
  const bannerStep = 7.5 / R;
  for (
    let a = plan.towerAngles[0] + 3.2 / R;
    a < plan.towerAngles[0] + TAU - 3 / R;
    a += bannerStep
  ) {
    if (
      plan.towerAngles.some((t) => Math.abs(Math.atan2(Math.sin(a - t), Math.cos(a - t))) < 4.5 / R)
    )
      continue;
    if (Math.abs(Math.atan2(Math.sin(a - ga), Math.cos(a - ga))) < 7.5 / R) continue;
    const idx = Math.round((a - plan.towerAngles[0]) / bannerStep);
    banner(
      S,
      Math.cos(a) * (R - 1.3),
      Math.sin(a) * (R - 1.3),
      Math.atan2(-Math.cos(a), -Math.sin(a)),
      pal.cloth[Math.abs(idx) % 3],
    );
  }

  // The well, off the plaza.
  const wp = S.spot(2.2, plazaR + 1.5, R * 0.6);
  if (wp) well(S, wp.x, wp.z);

  // The market: three stalls side by side in the quarter next to the first path.
  const mq = plan.pathAngles[1] + Math.PI / 4;
  const mx = Math.cos(mq) * R * 0.52;
  const mz = Math.sin(mq) * R * 0.52;
  const faceYaw = Math.round(Math.atan2(-mx, -mz) / (Math.PI / 2)) * (Math.PI / 2);
  const across = [Math.cos(faceYaw), -Math.sin(faceYaw)];
  const stallColors = [
    ['#c0392b', '#f4f1e8'],
    ['#2f6db5', '#f4f1e8'],
    ['#e8b923', '#f4f1e8'],
  ];
  for (let i = -1; i <= 1; i++) {
    const sx = mx + across[0] * i * 3.4;
    const sz = mz + across[1] * i * 3.4;
    if (!S.free(sx, sz, 0.4)) continue;
    marketStall(S, sx, sz, faceYaw, ...stallColors[i + 1]);
  }
  for (let i = 0; i < 5; i++) {
    const p = S.spot(0.6, 0, R - 4, 20);
    if (!p) continue;
    if (Math.hypot(p.x - mx, p.z - mz) > 8) continue;
    const y = S.ground(p.x, p.z);
    S.solid.cyl(S.pal.wood, p.x, y, p.z, 0.4, 0.8, 'taper');
    S.solid.cyl('#3a3b48', p.x, y + 0.18, p.z, 0.42, 0.06);
    S.solid.cyl('#3a3b48', p.x, y + 0.55, p.z, 0.42, 0.06);
    S.block(p.x, p.z, 0.4);
  }

  // A farm corner: haystacks and bales near the opposite quarter.
  const fq = plan.pathAngles[3] + Math.PI / 4;
  const fx = Math.cos(fq) * R * 0.55;
  const fz = Math.sin(fq) * R * 0.55;
  for (let i = 0; i < 4; i++) {
    const a = S.rng() * TAU;
    const d = 1.5 + S.rng() * 4.5;
    const x = fx + Math.cos(a) * d;
    const z = fz + Math.sin(a) * d;
    if (!S.free(x, z, 1.2)) continue;
    haystack(S, x, z, 0.6 + S.rng() * 0.4);
  }
  for (let i = 0; i < 7; i++) {
    const a = S.rng() * TAU;
    const d = 2 + S.rng() * 5;
    const x = fx + Math.cos(a) * d;
    const z = fz + Math.sin(a) * d;
    if (!S.free(x, z, 0.9)) continue;
    const y = S.ground(x, z);
    S.at(x, y, z, S.rng() * TAU, () => {
      S.solid.box(S.jit('#e0b84c', 0.07), 0, 0, 0, 1.1, 0.55, 0.6);
      S.solid.box('#8a6a2a', -0.2, 0, 0, 0.06, 0.57, 0.62);
      S.solid.box('#8a6a2a', 0.2, 0, 0, 0.06, 0.57, 0.62);
      if (i % 3 === 0) S.solid.box(S.jit('#e0b84c', 0.07), 0.1, 0.55, 0, 1.1, 0.55, 0.6);
    });
    S.block(x, z, i % 3 === 0 ? 0.65 : 0.5);
  }

  // The archery range: a row of targets with a bale behind each.
  const aq = plan.pathAngles[2] + Math.PI / 4;
  const ax = Math.cos(aq) * R * 0.5;
  const az = Math.sin(aq) * R * 0.5;
  const ayaw = Math.atan2(-ax, -az);
  const side = [Math.cos(ayaw), -Math.sin(ayaw)];
  for (let i = -1; i <= 1; i++) {
    const x = ax + side[0] * i * 3.2;
    const z = az + side[1] * i * 3.2;
    if (S.free(x, z, 0.3)) archeryTarget(S, x, z, ayaw);
  }

  // Tents of the guard, flower beds.
  for (let i = 0; i < 2; i++) {
    const p = S.spot(2, plazaR + 3, R - 6);
    if (p) tent(S, p.x, p.z, S.rng() * TAU, S.pick(['#b5483a', '#3f6fb5', '#d9b24a']));
  }
  for (let i = 0; i < Math.round(R * 0.2); i++) {
    const p = S.spot(1.4, plazaR + 1, R - 4);
    if (!p) continue;
    const y = S.ground(p.x, p.z);
    const w = 1.1 + S.rng() * 0.6;
    const l = 2 + S.rng() * 1.5;
    S.at(p.x, y, p.z, S.rng() * TAU, () => {
      S.small.box('#5a3e2a', 0, 0, 0, w * 2, 0.16, l * 2);
      for (const sx of [-w, w]) S.small.box('#a8a3b6', sx, 0, 0, 0.18, 0.3, l * 2 + 0.18);
      for (const sz of [-l, l]) S.small.box('#a8a3b6', 0, 0, sz, w * 2 + 0.18, 0.3, 0.18);
      const colors = ['#e8456a', '#f2c230', '#ffffff', '#9a5bd8', '#ff8a3c'];
      for (let k = 0; k < 14; k++) {
        const fx2 = (S.rng() - 0.5) * (w * 2 - 0.3);
        const fz2 = (S.rng() - 0.5) * (l * 2 - 0.3);
        S.small.cyl('#4f9d4a', fx2, 0.1, fz2, 0.018, 0.28, 'cyl6');
        S.small.ball(S.pick(colors), fx2, 0.42, fz2, 0.1, 0.07, 0.1, 'ball6');
      }
    });
  }
  // Lamp posts at the corners of the plaza, a statue, benches on the ring road, a camp fire.
  for (const a of plan.towerAngles) {
    const lx = Math.cos(a) * (plazaR + 0.4);
    const lz = Math.sin(a) * (plazaR + 0.4);
    if (S.free(lx, lz, 0)) lampPost(S, lx, lz, '#ffd27a');
  }
  const stat = plan.pathAngles[2] + Math.PI / 4;
  statue(
    S,
    Math.cos(stat) * (plazaR + 2.4),
    Math.sin(stat) * (plazaR + 2.4),
    Math.atan2(-Math.cos(stat), -Math.sin(stat)),
  );
  for (let i = 0; i < 6; i++) {
    const a = plan.pathAngles[0] + 0.5 + (i * TAU) / 6 + (S.rng() - 0.5) * 0.2;
    const bx = Math.cos(a) * (walkInner + 0.7);
    const bz = Math.sin(a) * (walkInner + 0.7);
    if (pathDistance(bx, bz, plan.pathAngles) < hw + 1.2) continue;
    if (S.free(bx, bz, 0.3)) bench(S, bx, bz, Math.atan2(Math.cos(a), Math.sin(a)));
  }
  const camp = S.spot(2.4, plazaR + 3, R - 7);
  if (camp) {
    campfire(S, camp.x, camp.z);
    for (let i = 0; i < 2; i++) {
      const a = S.rng() * TAU;
      const tx = camp.x + Math.cos(a) * 3.6;
      const tz = camp.z + Math.sin(a) * 3.6;
      if (S.free(tx, tz, 1.5))
        tent(
          S,
          tx,
          tz,
          Math.atan2(camp.x - tx, camp.z - tz),
          S.pick(['#b5483a', '#3f6fb5', '#d9b24a']),
        );
    }
  }
  // Lanterns on posts along the ring road.
  for (let i = 0; i < Math.round(R * 0.5); i++) {
    const a = (i / Math.round(R * 0.5)) * TAU + 0.2;
    if (pathDistance(Math.cos(a) * walkInner, Math.sin(a) * walkInner, plan.pathAngles) < hw + 1.2)
      continue;
    const x = Math.cos(a) * (walkInner - 0.9);
    const z = Math.sin(a) * (walkInner - 0.9);
    if (!S.free(x, z, 0.3)) continue;
    const y = S.ground(x, z);
    S.solid.cyl(S.pal.iron, x, y, z, 0.07, 2.3, 'cyl6');
    S.solid.box(S.pal.iron, x, y + 2.25, z, 0.34, 0.05, 0.34);
    S.glow.box('#ffd27a', x, y + 1.9, z, 0.24, 0.36, 0.24);
    S.solid.cyl(S.pal.iron, x, y + 2.28, z, 0.26, 0.2, 'pyramid');
    S.halo.ball('#ffcf7a', x, y + 2.05, z, 0.7, 0.8, 0.7, 'ball');
    S.block(x, z, 0.2);
  }
}

// --- Spooky ---------------------------------------------------------------------------------

/** Iron fence along a straight line, with optional gaps [[t0, t1]] (in length units). */
function ironFence(S, x0, z0, x1, z1, gaps = []) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const ux = (x1 - x0) / len;
  const uz = (z1 - z0) / len;
  const yaw = Math.atan2(-uz, ux);
  const open = (t) => gaps.some(([a, b]) => t > a - 0.02 && t < b + 0.02);
  const iron = S.pal.iron;
  for (let t = 0.15; t < len; t += 0.3) {
    if (open(t)) continue;
    const x = x0 + ux * t;
    const z = z0 + uz * t;
    const y = S.ground(x, z);
    S.small.box(iron, x, y, z, 0.05, 1.15 + (S.rng() - 0.5) * 0.06, 0.05);
    S.small.cyl(iron, x, y + 1.15, z, 0.055, 0.17, 'pyramid');
  }
  // Rails run over the whole length except at the gaps.
  const cuts = [0, ...gaps.flat(), len];
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const a = cuts[i];
    const b = cuts[i + 1];
    if (b - a < 0.2) continue;
    const mx = x0 + ux * ((a + b) / 2);
    const mz = z0 + uz * ((a + b) / 2);
    const y = S.ground(mx, mz);
    for (const h of [0.25, 0.85]) S.small.box(iron, mx, y + h, mz, b - a, 0.05, 0.05, yaw);
    // Solid: a thin box along the run.
    const quarter = Math.abs(uz) < 0.5;
    S.block(mx, mz, (b - a) / 2, quarter ? (b - a) / 2 : 0.15, quarter ? 0.15 : (b - a) / 2);
  }
}

/** One gravestone of a random kind at the head of a mound. Returns the kind (0..4). */
function gravestone(S, x, z, yaw) {
  const y = S.ground(x, z);
  const { stone } = S.pal;
  const c = S.jit(S.pick(stone), 0.06);
  const kind = Math.floor(S.rng() * 5);
  const lean = (S.rng() - 0.5) * 0.24;
  const m = S.solid;
  S.at(x, y, z, yaw, () => {
    m.add(U.ball, S.pal.soil, 0, 0, 0.8, 0.45, 0.14, 0.95);
    m.add(U.ball6, S.jit(S.pal.moss, 0.1), 0.1, 0.05, 0.6, 0.25, 0.08, 0.3);
    S.at(
      0,
      0,
      0,
      0,
      () => {
        switch (kind) {
          case 0: // arched slab
            m.box(c, 0, 0, 0, 0.62, 0.95, 0.16);
            m.add(U.cyl, c, 0, 0.95, 0, 0.31, 0.16, 0.31, Math.PI / 2, 0, 0);
            break;
          case 1: // cross
            m.box(c, 0, 0, 0, 0.2, 1.25, 0.14);
            m.box(c, 0, 0.78, 0, 0.7, 0.18, 0.14);
            break;
          case 2: // obelisk
            m.box(c, 0, 0, 0, 0.5, 0.2, 0.5);
            m.cyl(c, 0, 0.2, 0, 0.17, 1.2, 'cyl6');
            m.cyl(c, 0, 1.4, 0, 0.2, 0.3, 'pyramid');
            break;
          case 3: // broken slab
            m.box(c, 0, 0, 0, 0.7, 0.75, 0.16);
            m.ball(S.jit(c, 0.1), 0.35, 0.1, 0.3, 0.2, 0.12, 0.17, 'rock');
            m.box(c, -0.12, 0.7, 0, 0.3, 0.2, 0.16, 0, 0, 0.5);
            break;
          default: // wide slab with a rounded top
            m.box(c, 0, 0, 0, 0.9, 0.65, 0.18);
            m.ball(c, 0, 0.65, 0, 0.45, 0.17, 0.09, 'ball6');
        }
      },
      lean,
    );
  });
  if (kind !== 3) S.block(x, z, 0.38);
  const top = [1.27, 1.27, 0, 0, 0.83][kind];
  if (top) S.tops.push({ x, y: y + top, z });
  return kind;
}

/** A small stand of candles that burn on the ground. */
function candles(S, x, z, n = 3) {
  const y = S.ground(x, z);
  for (let i = 0; i < n; i++) {
    const cx = x + (S.rng() - 0.5) * 0.4;
    const cz = z + (S.rng() - 0.5) * 0.4;
    const hh = 0.12 + S.rng() * 0.25;
    S.small.cyl(S.pal.candle, cx, y, cz, 0.045, hh, 'cyl6');
    flame(S, cx, y + hh, cz, 0.3, '#ffd27a', '#fff2c4', '#ffcf7a');
  }
}

/** A dead tree: a leaning trunk and crooked bare branches (all merged). */
function deadTree(S, x, z, scale = 1) {
  const y = S.ground(x, z);
  const { dead, deadLight } = S.pal;
  const lean = (S.rng() - 0.5) * 0.35;
  const yaw = S.rng() * TAU;
  const h = (3.2 + S.rng() * 2.2) * scale;
  const r = (0.28 + S.rng() * 0.1) * scale;
  const m = S.solid;
  m.limb(dead, x, y, z, h, r, yaw, lean);
  // The foot is wider: roots.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + S.rng();
    m.limb(dead, x, y + 0.1, z, 0.9 * scale, r * 0.6, a, 1.15);
  }
  const top = (f) => ({
    x: x + Math.sin(yaw) * Math.sin(lean) * h * f,
    y: y + Math.cos(lean) * h * f,
    z: z + Math.cos(yaw) * Math.sin(lean) * h * f,
  });
  const n = 4 + Math.floor(S.rng() * 4);
  for (let i = 0; i < n; i++) {
    const f = 0.45 + (i / n) * 0.55;
    const p = top(f);
    const a = S.rng() * TAU;
    const tilt = 0.7 + S.rng() * 0.6;
    const len = (1.3 + S.rng() * 1.2) * scale * (1.1 - f * 0.5);
    const rb = r * 0.4 * (1.1 - f * 0.5);
    S.solid.limb(i % 2 ? deadLight : dead, p.x, p.y, p.z, len, rb, a, tilt);
    // A twig forking off the end of the branch.
    const ex = p.x + Math.sin(a) * Math.sin(tilt) * len;
    const ey = p.y + Math.cos(tilt) * len;
    const ez = p.z + Math.cos(a) * Math.sin(tilt) * len;
    S.solid.limb(dead, ex, ey, ez, len * 0.6, rb * 0.55, a + 0.7 * (S.rng() - 0.3), tilt + 0.5);
  }
  const tp = top(1);
  S.solid.limb(deadLight, tp.x, tp.y, tp.z, 1.0 * scale, r * 0.4, S.rng() * TAU, 0.35);
  S.block(x, z, 0.5 * scale);
}

/** A pumpkin, sometimes carved with a glowing face. */
function pumpkin(S, x, z, size, carved = false) {
  const y = S.ground(x, z);
  const c = S.pick(S.pal.pumpkin);
  S.at(x, y, z, S.rng() * TAU, () => {
    S.small.ball(c, 0, size * 0.62, 0, size * 1.1, size * 0.85, size * 1.05);
    for (const k of [-0.5, 0.5])
      S.small.ball(
        S.jit(c, 0.07),
        k * size * 0.65,
        size * 0.62,
        0.1 * size,
        size * 0.5,
        size * 0.82,
        size * 0.95,
        'ball6',
      );
    S.small.cyl('#4a6a2a', 0, size * 1.35, 0, size * 0.13, size * 0.35, 'cyl6', 0, 0.2);
    if (carved) {
      S.glow.add(
        U.pyramid,
        '#ffd24a',
        -size * 0.38,
        size * 0.78,
        size * 0.97,
        size * 0.17,
        size * 0.2,
        size * 0.04,
        0,
        0,
        Math.PI,
        0.1,
      );
      S.glow.add(
        U.pyramid,
        '#ffd24a',
        size * 0.38,
        size * 0.78,
        size * 0.97,
        size * 0.17,
        size * 0.2,
        size * 0.04,
        0,
        0,
        Math.PI,
        0.1,
      );
      S.glow.box(
        '#ffd24a',
        -size * 0.45,
        size * 0.33,
        size * 0.93,
        size * 0.9,
        size * 0.16,
        size * 0.08,
      );
      S.halo.ball(
        '#ff9a3c',
        0,
        size * 0.7,
        size * 0.4,
        size * 0.95,
        size * 0.8,
        size * 0.8,
        'ball',
      );
    }
  });
}

/** A lamp post with a green or amber flame in a cage. */
function lampPost(S, x, z, color) {
  const y = S.ground(x, z);
  S.solid.cyl(S.pal.iron, x, y, z, 0.08, 2.5, 'cyl6');
  S.solid.cyl(S.pal.iron, x, y, z, 0.2, 0.3, 'taper');
  S.solid.box(S.pal.iron, x, y + 2.3, z, 0.4, 0.06, 0.4);
  for (const [dx, dz] of [
    [-0.17, -0.17],
    [0.17, -0.17],
    [-0.17, 0.17],
    [0.17, 0.17],
  ]) {
    S.solid.box(S.pal.iron, x + dx, y + 2.34, z + dz, 0.04, 0.5, 0.04);
  }
  S.glow.ball(color, x, y + 2.6, z, 0.12, 0.2, 0.12, 'ball6');
  S.solid.cyl(S.pal.iron, x, y + 2.86, z, 0.3, 0.26, 'pyramid');
  S.halo.ball(color, x, y + 2.6, z, 0.6, 0.7, 0.6, 'ball');
  S.block(x, z, 0.2);
}

/** A standing stone: tall, a little crooked, with moss at the foot. */
function menhir(S, x, z, h) {
  const y = S.ground(x, z);
  const c = S.pick(S.pal.stone);
  S.at(x, y, z, S.rng() * TAU, () => {
    S.solid.add(U.box, c, 0, 0, 0, 0.7, h, 0.45, 0, 0, (S.rng() - 0.5) * 0.15, h / 2);
    S.solid.add(U.rock, S.jit(c, 0.05), 0, h - 0.05, 0, 0.42, 0.28, 0.3);
    S.solid.ball(S.pal.moss, 0.05, 0.12, 0.2, 0.45, 0.2, 0.3, 'ball6');
    // A rune cut in the stone.
    S.glow.box('#7dff9a', 0, h * 0.55, 0.24, 0.06, 0.4, 0.02);
    S.glow.box('#7dff9a', 0, h * 0.65, 0.24, 0.3, 0.05, 0.02);
  });
  S.block(x, z, 0.5);
}

function dressSpooky(S) {
  const { plan, R, pal, heightAt } = S;
  const { plazaR } = plan;

  // Soil patches and dead grass over the purple ground.
  for (let i = 0; i < R * 2; i++) {
    const a = S.rng() * TAU;
    const d = Math.sqrt(S.rng()) * (R - 2);
    const r = 1.2 + S.rng() * 3;
    S.floor.fan(
      S.jit(S.rng() < 0.7 ? pal.soil : pal.soilLight, 0.1),
      0.04 + (i % 3) * 0.004,
      Math.cos(a) * d,
      Math.sin(a) * d,
      r,
      r * (0.6 + S.rng() * 0.5),
      S.rng() * 3,
      12,
      0.3,
      S.rng() * 6,
    );
  }
  for (let i = 0; i < R * 5; i++) {
    const p = S.spot(0.1, 0, R - 2.5, 6);
    if (!p) continue;
    const y = S.ground(p.x, p.z);
    const dry = S.pick(['#8a7a4a', '#6f6a3a', '#9a8a5a']);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU;
      S.small.limb(
        dry,
        p.x + Math.cos(a) * 0.05,
        y,
        p.z + Math.sin(a) * 0.05,
        0.35 + S.rng() * 0.25,
        0.03,
        a,
        0.3 + S.rng() * 0.3,
      );
    }
  }

  // Stepping stones along the paths and the standing stones round the spawn.
  for (const pa of plan.pathAngles) {
    for (let d = plazaR * 0.5; d < R - 2.5; d += 1.15) {
      const lateral = (S.rng() - 0.5) * 0.9;
      const x = Math.cos(pa) * d - Math.sin(pa) * lateral;
      const z = Math.sin(pa) * d + Math.cos(pa) * lateral;
      const r = 0.34 + S.rng() * 0.22;
      S.floor.fan(
        S.jit(S.pick(pal.stone), 0.1),
        0.07,
        x,
        z,
        r,
        r * (0.8 + S.rng() * 0.3),
        S.rng() * 3,
        8,
        0.2,
        S.rng() * 6,
      );
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = plan.pathAngles[0] + Math.PI / 4 + (k * Math.PI) / 2;
    const rr = Math.min(3.9, plazaR - 0.8);
    menhir(S, Math.cos(a) * rr, Math.sin(a) * rr, 1.9 + S.rng() * 0.9);
    candles(S, Math.cos(a) * (rr - 0.8), Math.sin(a) * (rr - 0.8), 3);
  }
  // A faint green circle of light under the standing stones.
  S.floorGlow.arc(
    '#3d7a55',
    0.1,
    0,
    0,
    Math.min(3.9, plazaR - 0.8) - 0.55,
    Math.min(3.9, plazaR - 0.8) - 0.45,
    0,
    TAU,
    40,
  );

  // Two fenced graveyard plots in the diagonals, each with rows of gravestones.
  const plots = [plan.pathAngles[0] + Math.PI / 4, plan.pathAngles[2] + Math.PI / 4];
  const stats = { graves: 0 };
  for (const a of plots) {
    const hw = clampN(R * 0.17, 3.4, 6.5);
    const hd = clampN(R * 0.13, 2.8, 5);
    const d = Math.min(R * 0.55, R - 4.5 - Math.hypot(hw, hd));
    const cx = Math.round(Math.cos(a) * d);
    const cz = Math.round(Math.sin(a) * d);
    plan.zones.push({ x: cx, z: cz, hw: hw + 0.4, hd: hd + 0.4 });
    // The side that looks at the plaza gets a gap for a gate.
    const facesX = Math.abs(cx) > Math.abs(cz);
    const gap = (len) => [[len / 2 - 1.1, len / 2 + 1.1]];
    const sx = -Math.sign(cx || 1);
    const sz = -Math.sign(cz || 1);
    ironFence(S, cx - hw, cz - hd, cx + hw, cz - hd, !facesX && sz < 0 ? gap(hw * 2) : []);
    ironFence(S, cx - hw, cz + hd, cx + hw, cz + hd, !facesX && sz > 0 ? gap(hw * 2) : []);
    ironFence(S, cx - hw, cz - hd, cx - hw, cz + hd, facesX && sx < 0 ? gap(hd * 2) : []);
    ironFence(S, cx + hw, cz - hd, cx + hw, cz + hd, facesX && sx > 0 ? gap(hd * 2) : []);
    for (const [px, pz] of [
      [-hw, -hd],
      [hw, -hd],
      [-hw, hd],
      [hw, hd],
    ]) {
      const y = S.ground(cx + px, cz + pz);
      S.solid.box(S.pick(pal.stone), cx + px, y, cz + pz, 0.5, 1.5, 0.5);
      S.solid.cyl(S.pick(pal.stone), cx + px, y + 1.5, cz + pz, 0.4, 0.25, 'pyramid');
      S.solid.ball('#d9d2c0', cx + px, y + 1.9, cz + pz, 0.16);
      S.block(cx + px, cz + pz, 0.3);
    }
    // Inside: a grid of graves, a few missing, a pumpkin or two between them.
    const cols = Math.max(2, Math.floor((hw * 2 - 1.6) / 1.9));
    const rows = Math.max(2, Math.floor((hd * 2 - 1.2) / 2.5));
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (S.rng() < 0.12) continue;
        const gx = cx - hw + 1.0 + ((i + 0.5) * (hw * 2 - 2)) / cols + (S.rng() - 0.5) * 0.2;
        const gz = cz - hd + 0.8 + ((j + 0.3) * (hd * 2 - 1.6)) / rows;
        gravestone(S, gx, gz, (S.rng() - 0.5) * 0.3);
        stats.graves++;
        if (S.rng() < 0.3) candles(S, gx + 0.5, gz + 0.9, 2);
        if (S.rng() < 0.18) pumpkin(S, gx - 0.6, gz + 0.8, 0.28 + S.rng() * 0.12, S.rng() < 0.5);
      }
    }
  }

  // Lone graves, dead trees, pumpkin patches.
  for (let i = 0; i < Math.round(R * 0.5); i++) {
    const p = S.spot(1.0, plazaR, R - 3.5);
    if (!p) continue;
    gravestone(S, p.x, p.z, S.rng() * TAU);
    if (S.rng() < 0.4) candles(S, p.x + 0.4, p.z + 0.8, 2);
  }
  // Crows perched on the stones nearest the paths, and on the corner pillars of the plots.
  for (const t of S.tops) if (S.rng() < 0.14) crow(S, t.x, t.y, t.z, S.rng() * TAU);
  for (let i = 0; i < Math.round(R * 0.4); i++) {
    const p = S.spot(1.5, plazaR + 1, R - 3);
    if (p) deadTree(S, p.x, p.z, 0.8 + S.rng() * 0.6);
  }
  for (let i = 0; i < 4; i++) {
    const p = S.spot(1.4, plazaR + 2, R - 5);
    if (!p) continue;
    for (let k = 0; k < 4 + Math.floor(S.rng() * 4); k++) {
      const a = S.rng() * TAU;
      const d = S.rng() * 1.6;
      pumpkin(
        S,
        p.x + Math.cos(a) * d,
        p.z + Math.sin(a) * d,
        0.25 + S.rng() * 0.28,
        S.rng() < 0.3,
      );
    }
  }
  // Lamp posts along the paths, amber and green.
  let lamp = 0;
  for (const pa of plan.pathAngles) {
    for (let d = plazaR + 2; d < R - 4; d += 7.5) {
      const side = lamp++ % 2 ? 1 : -1;
      const x = Math.cos(pa) * d - Math.sin(pa) * side * 1.9;
      const z = Math.sin(pa) * d + Math.cos(pa) * side * 1.9;
      if (S.free(x, z, 0.1)) lampPost(S, x, z, lamp % 3 ? pal.green : pal.amber);
    }
  }
  // A gate of iron at the end of the first path, between two stone pillars with lanterns.
  const ga = plan.gateAngle;
  const gx = Math.cos(ga) * (R + 0.3);
  const gz = Math.sin(ga) * (R + 0.3);
  S.at(gx, S.ground(gx, gz), gz, Math.atan2(-gx, -gz), () => {
    for (const sx of [-2.1, 2.1]) {
      S.solid.box(pal.stone[0], sx, 0, 0, 0.9, 3.2, 0.9);
      S.solid.box(pal.stone[2], sx, 3.2, 0, 1.1, 0.25, 1.1);
      S.solid.cyl(pal.stone[1], sx, 3.45, 0, 0.5, 0.6, 'pyramid');
      S.glow.ball(pal.green, sx, 2.2, 0.5, 0.12, 0.18, 0.12, 'ball6');
      S.halo.ball(pal.green, sx, 2.2, 0.5, 0.8, 0.9, 0.8, 'ball');
    }
    S.solid.add(U.arch, pal.iron, 0, 2.8, 0, 2.1, 2.1, 0.5, 0, 0, 0);
    for (let i = -4; i <= 4; i++) {
      S.solid.box(
        pal.iron,
        i * 0.4,
        0,
        0,
        0.06,
        2.8 + Math.sqrt(Math.max(0, 4.4 - i * i * 0.16)) * 0.5,
        0.06,
      );
    }
  });
  for (const a of plan.towerAngles) {
    const x = Math.cos(a) * (R + 0.4);
    const z = Math.sin(a) * (R + 0.4);
    S.at(x, S.ground(x, z), z, Math.atan2(-x, -z), () => {
      S.solid.box(pal.stone[0], 0, 0, 0, 1.2, 3.6, 1.2);
      S.solid.box(pal.stone[2], 0, 3.6, 0, 1.5, 0.3, 1.5);
      S.solid.cyl(pal.stone[1], 0, 3.9, 0, 0.7, 0.9, 'pyramid');
      S.glow.ball(pal.green, 0, 2.6, 0.65, 0.14, 0.2, 0.14, 'ball6');
      S.halo.ball(pal.green, 0, 2.6, 0.7, 0.9, 1.0, 0.9, 'ball');
    });
  }

  // Fog banks: soft pale discs drifting just above the ground.
  for (let i = 0; i < R * 1.2; i++) {
    const a = S.rng() * TAU;
    const d = Math.sqrt(S.rng()) * (R - 3);
    const r = 3 + S.rng() * 5;
    S.fog.fan(
      '#cdbfe6',
      0.3 + S.rng() * 0.45,
      Math.cos(a) * d,
      Math.sin(a) * d,
      r,
      r * 0.8,
      S.rng() * 3,
      12,
      0.3,
      S.rng() * 6,
      [0.34, 0.22, 0],
    );
  }

  // Bats circle over the yard.
  const batGeo = new THREE.BufferGeometry();
  batGeo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.5,
        0.08,
        0,
        -0.06,
        0.16,
        0,
        -0.1,
        -0.1,
        0, //
        0.5,
        0.08,
        0,
        0.1,
        -0.1,
        0,
        0.06,
        0.16,
        0, //
        -0.06,
        0.16,
        0,
        0.06,
        0.16,
        0,
        0,
        -0.16,
        0.0,
      ],
      3,
    ),
  );
  const batMat = new THREE.MeshBasicMaterial({ color: '#120c1c', side: THREE.DoubleSide });
  S.track(batMat);
  for (let i = 0; i < 7; i++) {
    const bat = new THREE.Mesh(batGeo, batMat);
    bat.userData.noOutline = true;
    bat.frustumCulled = false;
    const cx = (S.rng() - 0.5) * R * 0.8;
    const cz = (S.rng() - 0.5) * R * 0.8;
    const rad = 3 + S.rng() * 6;
    const speed = (0.5 + S.rng() * 0.5) * (S.rng() < 0.5 ? -1 : 1);
    const phase = S.rng() * TAU;
    const hgt = 5 + S.rng() * 4;
    bat.onBeforeRender = () => {
      const t = performance.now() / 1000;
      const th = phase + t * speed;
      bat.position.set(
        cx + Math.cos(th) * rad,
        hgt + Math.sin(t * 1.7 + phase) * 0.6,
        cz + Math.sin(th) * rad,
      );
      bat.rotation.set(0, -th + (speed < 0 ? Math.PI : 0), 0.3 * Math.sign(speed));
      bat.scale.set(0.75 + 0.25 * Math.sin(t * 16 + phase), 1, 1);
    };
    S.extras.push(bat);
  }
  // Wisps: pale lights that float low over the graves, bobbing as they drift.
  const wispGeo = new THREE.SphereGeometry(1, 8, 6);
  const wispMat = S.track(new THREE.MeshBasicMaterial({ color: '#c8f6ff' }));
  const wispHaloMat = S.track(
    new THREE.MeshBasicMaterial({
      color: '#7fd8ff',
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  for (let i = 0; i < 9; i++) {
    const wisp = new THREE.Mesh(wispGeo, wispMat);
    wisp.scale.setScalar(0.12);
    wisp.userData.noOutline = true;
    wisp.frustumCulled = false;
    const halo = new THREE.Mesh(wispGeo, wispHaloMat);
    halo.scale.setScalar(3);
    halo.userData.noOutline = true;
    wisp.add(halo);
    const cx = (S.rng() - 0.5) * R * 1.3;
    const cz = (S.rng() - 0.5) * R * 1.3;
    const rad = 1.5 + S.rng() * 4;
    const speed = (0.15 + S.rng() * 0.25) * (S.rng() < 0.5 ? -1 : 1);
    const phase = S.rng() * TAU;
    const base = 0.9 + S.rng() * 1.1;
    wisp.onBeforeRender = () => {
      const t = performance.now() / 1000;
      const th = phase + t * speed;
      const x = cx + Math.cos(th) * rad;
      const z = cz + Math.sin(th * 1.3) * rad;
      wisp.position.set(x, heightAt(x, z) + base + Math.sin(t * 1.4 + phase) * 0.25, z);
    };
    S.extras.push(wisp);
  }
  return stats;
}

const DRESSERS = { dungeon: dressDungeon, castle: dressCastle, spooky: dressSpooky };

// --- The layout -----------------------------------------------------------------------------

export function buildWalled(ctx) {
  const { values, radius, heightAt, rng, kit, obstacles, root } = ctx;
  const spawn = { x: 0, z: 0 };
  const ringRadius = radius * 0.9;

  // The ring: segments along the tangent, side by side.
  const sample = kit.spawnBorder();
  const along = Math.max(sample.w, sample.d);
  const turned = sample.d > sample.w; // the long side of the model is its depth
  const circumference = Math.PI * 2 * ringRadius;
  const count = Math.min(
    MAX_SEGMENTS,
    Math.max(8, Math.ceil(circumference / Math.max(0.5, along))),
  );
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const seg = i === 0 ? sample : kit.spawnBorder();
    const x = Math.cos(angle) * ringRadius;
    const z = Math.sin(angle) * ringRadius;
    seg.object.position.set(x, heightAt(x, z) - 0.02, z);
    seg.object.rotation.y = -angle - Math.PI / 2 + (turned ? Math.PI / 2 : 0);
    root.add(seg.object);
  }

  // The dress of the yard: paving, towers, braziers, graves... (all merged, see the top).
  const flavor = flavorOf(values);
  const plan = planYard(ringRadius, rng);
  const scene = createScene(ctx, flavor, plan);
  DRESSERS[flavor](scene);
  scene.finish();

  // Spots the landmarks, props and coins keep off: the paths, the plaza, the graveyard plots.
  const discSample = discSampler(ringRadius - 3);
  const yardSample = (random) => {
    for (let i = 0; i < 8; i++) {
      const p = discSample(random);
      const d = Math.hypot(p.x, p.z);
      if (d < plan.plazaR + 0.5) continue;
      if (pathDistance(p.x, p.z, plan.pathAngles) < PATH_HALF + 0.8) continue;
      if (
        plan.zones.some((z) => Math.abs(p.x - z.x) < z.hw + 0.8 && Math.abs(p.z - z.z) < z.hd + 0.8)
      )
        continue;
      return p;
    }
    return discSample(random);
  };
  const find = createSpotFinder({ heightAt, obstacles, spawn, sample: yardSample, rng });

  // Landmarks: a model is drawn among a few candidates, the one seen least so far (and not
  // already near this spot) wins, so the same one is not repeated side by side.
  const seen = new Map();
  const near = [];
  const idOf = (item) => {
    let id = 'primitive';
    item.object.traverse((o) => {
      if (id === 'primitive' && o.isMesh && o.geometry && !o.userData.isOutline)
        id = o.geometry.uuid;
    });
    return id;
  };
  for (let i = 0; i < values.decorCount; i++) {
    const scale = 0.8 + rng() * 0.5;
    let best = null;
    for (let tryNo = 0; tryNo < 4; tryNo++) {
      const item = kit.spawnLandmark(rng, { scale });
      const spot = find(0.5, Math.max(1.5, 0.5 * Math.max(item.w, item.d)));
      if (!spot) continue;
      const id = idOf(item);
      const close = near.some((n) => n.id === id && Math.hypot(n.x - spot.x, n.z - spot.z) < 16);
      const score = (seen.get(id) ?? 0) * 10 + (close ? 100 : 0);
      if (!best || score < best.score) best = { item, spot, id, score };
      if (score === 0) break;
    }
    if (!best) continue;
    const { item, spot, id } = best;
    seen.set(id, (seen.get(id) ?? 0) + 1);
    near.push({ id, x: spot.x, z: spot.z });
    placeDecor(ctx, item, 'landmark', { ...spot, y: spot.y - 0.05 }, rng() * Math.PI * 2);
  }
  const propCount = Math.round(values.decorCount / 2);
  for (let i = 0; i < propCount; i++) {
    const item = kit.spawnProp(rng, { scale: 0.7 + rng() * 0.7 });
    const spot = find(0.5, Math.max(1.2, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'prop', spot, rng() * Math.PI * 2);
  }

  // Details: flowers, pebbles, small things from the theme's models, never solid.
  const hasDetails = kit.hasModel('detail');
  const area = Math.PI * ringRadius * ringRadius;
  const detailCount = Math.round(
    clampN(hasDetails ? area / 9 : flavor === 'castle' ? area / 14 : 0, 0, 320),
  );
  const paved = (x, z) =>
    flavor === 'castle' &&
    (Math.hypot(x, z) < plan.plazaR + 0.6 || pathDistance(x, z, plan.pathAngles) < PATH_HALF + 0.4);
  scatterDetails(kit, root, {
    count: detailCount,
    rng,
    sample: discSampler(ringRadius - 2.5),
    heightAt,
    accept: (x, z) =>
      Math.hypot(x, z) > plan.plazaR * 0.6 &&
      !paved(x, z) &&
      !plan.zones.some((zn) => Math.abs(x - zn.x) < zn.hw && Math.abs(z - zn.z) < zn.hd) &&
      !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.3),
  });

  // If no spot is found for the goal (a small, crowded yard), the clearest place round the ring.
  let goalFallback = { x: ringRadius * 0.5, z: 0, y: heightAt(ringRadius * 0.5, 0) };
  let roomiest = -Infinity;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    const x = Math.cos(a) * ringRadius * 0.55;
    const z = Math.sin(a) * ringRadius * 0.55;
    const room = Math.min(...obstacles.map((o) => Math.hypot(o.x - x, o.z - z) - o.r), Infinity);
    if (room > roomiest) {
      roomiest = room;
      goalFallback = { x, z, y: heightAt(x, z) };
    }
  }
  const { coinSpots, goalSpot } = placeCollectibles(ctx, find, goalFallback, 0.5, 0.5);
  return {
    spawn,
    coinSpots,
    goalSpot,
    bounds: { kind: 'circle', r: ringRadius - 0.9 },
    waterLevel: null,
    dispose: () => scene.dispose(),
  };
}
