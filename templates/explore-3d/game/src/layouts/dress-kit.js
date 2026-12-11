// Tools shared by the dress of the island and plain worlds (GB-177): merge small primitive shapes
// into one geometry with vertex colours, lay coloured decals on the ground (paths, ponds, patches,
// craters), draw hundreds of copies with one InstancedMesh, guess the theme from its colours.
// Nothing here needs WebGL: three builds geometries in plain Node, so the helpers are tested there.
import * as THREE from 'three';
import { makeMaterial } from '../materials.js';
import { applyCartoonLook } from '../toon.js';

const TAU = Math.PI * 2;

// --- Which theme is this world? ---------------------------------------------------------------

/** Palette (sky, ground) of the themes of each layout: what `themePalette` gives the game. */
export const FLAVOR_PALETTES = {
  island: {
    grassland: { sky: '#6fc3f2', ground: '#4fb04a' },
    forest: { sky: '#86c5b0', ground: '#2f8f4e' },
    farm: { sky: '#8fd0ee', ground: '#8fbf4a' },
    ocean: { sky: '#5cc8e6', ground: '#e0c98a' },
    pirates: { sky: '#74bde4', ground: '#c9a15f' },
    animals: { sky: '#8fd1ee', ground: '#7bc05a' },
  },
  plain: {
    space: { sky: '#1d1c44', ground: '#5d6388' },
    desert: { sky: '#f3bf7c', ground: '#dca24c' },
    winter: { sky: '#8fbfe8', ground: '#dcebf5' },
    candy: { sky: '#ffb3dc', ground: '#ff86bd' },
    scifi: { sky: '#2b3d75', ground: '#58626e' },
    food: { sky: '#ffd88c', ground: '#e8a050' },
    racing: { sky: '#82c8f2', ground: '#6aa84f' },
    abstract: { sky: '#b2a8f2', ground: '#7a6be0' },
  },
};

const rgbOf = (hex) => {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
};
const colourDistance = (a, b) => {
  const [r1, g1, b1] = rgbOf(a);
  const [r2, g2, b2] = rgbOf(b);
  return (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
};

/**
 * The theme of a world. The game gives its id (`values.theme`) when it can; without it the theme
 * whose palette is the closest to the sky and ground colours wins (a child who recoloured the
 * ground still lands on the closest theme of the layout).
 * @param {object} values flat config values
 * @param {'island'|'plain'} layout
 * @returns {string}
 */
export function flavorOf(values, layout) {
  const table = FLAVOR_PALETTES[layout];
  const named = values.theme ?? values.themeId;
  if (typeof named === 'string' && Object.hasOwn(table, named)) return named;
  const ids = Object.keys(table);
  const sky = values.skyColor ?? '#8fd3ff';
  const ground = values.groundColor ?? '#6bbf59';
  let best = ids[0];
  let bestScore = Infinity;
  for (const id of ids) {
    const score =
      colourDistance(ground, table[id].ground) + 0.5 * colourDistance(sky, table[id].sky);
    if (score < bestScore) {
      bestScore = score;
      best = id;
    }
  }
  return best;
}

// --- Geometry helpers ---------------------------------------------------------------------------

const u = (geo) => {
  geo.userData.shared = true;
  return geo;
};
/** Unit shapes, centred on the origin (the merger moves the pivot to the bottom). */
export const U = {
  box: u(new THREE.BoxGeometry(1, 1, 1)),
  cyl: u(new THREE.CylinderGeometry(1, 1, 1, 8)),
  cylRound: u(new THREE.CylinderGeometry(1, 1, 1, 14)),
  cone: u(new THREE.ConeGeometry(1, 1, 8)),
  spike: u(new THREE.ConeGeometry(1, 1, 4)),
  pyramid: u(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4)),
  ball: u(new THREE.SphereGeometry(1, 8, 6)),
  ballRound: u(new THREE.SphereGeometry(1, 14, 9)),
  dome: u(new THREE.SphereGeometry(1, 14, 7, 0, TAU, 0, Math.PI / 2)),
  domeLow: u(new THREE.SphereGeometry(1, 8, 4, 0, TAU, 0, Math.PI / 2)),
  ico: u(new THREE.IcosahedronGeometry(1, 0)),
  octa: u(new THREE.OctahedronGeometry(1, 0)),
  dodeca: u(new THREE.DodecahedronGeometry(1, 0)),
  /** A ring lying on the ground (radius 1, tube 0.25). */
  torus: u(new THREE.TorusGeometry(1, 0.25, 6, 16).rotateX(Math.PI / 2)),
  /** A triangular prism lying along x (a gable roof or a tent): 1 long, 1 wide, 1 high, base at y = 0. */
  prism: u(
    new THREE.CylinderGeometry(0.5774, 0.5774, 1, 3)
      .rotateZ(Math.PI / 2)
      .rotateX(-Math.PI / 2)
      .translate(0, 0.2887, 0)
      .scale(1, 1 / 0.866, 1),
  ),
};

const TMP = {
  m: new THREE.Matrix4(),
  n: new THREE.Matrix3(),
  p: new THREE.Vector3(),
  v: new THREE.Vector3(),
  q: new THREE.Quaternion(),
  s: new THREE.Vector3(),
  e: new THREE.Euler(),
  b: new THREE.Matrix4(),
};

/**
 * Collects shapes (boxes, cylinders, balls...) with a colour each and builds ONE geometry with
 * vertex colours: a flower, a cactus or a snowman is a single draw call, and the clones of a
 * placed object share it. All sizes are in world units, shapes stand on `y` (balls are centred).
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

  /** Generic: scale (sx, sy, sz), Euler (rx, ry, rz); the shape centre sits `oy` above the pivot. */
  function add(geo, color, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0, oy = 0) {
    TMP.e.set(rx, ry, rz);
    TMP.q.setFromEuler(TMP.e);
    TMP.m.compose(TMP.p.set(x, y, z), TMP.q, TMP.s.set(sx, sy, sz));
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

  const m = {
    add,
    /** Box w x h x d with its bottom at y. */
    box: (c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) =>
      add(U.box, c, x, y, z, w, h, d, rx, ry, rz, h / 2),
    /** Cylinder / cone / pyramid / prism with its bottom at y, radius r (the others: w x d). */
    cyl: (c, x, y, z, r, h, kind = 'cyl', ry = 0, rx = 0, rz = 0) =>
      add(U[kind], c, x, y, z, r, h, r, rx, ry, rz, h / 2),
    /** Gable roof / tent: a prism `len` long (x), `h` high, `w` wide, its base at y. */
    prism: (c, x, y, z, len, h, w, ry = 0) => add(U.prism, c, x, y, z, len, h, w, 0, ry, 0, 0),
    /** Truncated cone from radius `r0` (bottom, at y) to `r1` (top), `h` high. */
    frustum(c, x, y, z, r0, r1, h, ry = 0, segments = 10) {
      const g = new THREE.CylinderGeometry(r1, r0, h, segments);
      add(g, c, x, y, z, 1, 1, 1, 0, ry, 0, h / 2);
      g.dispose();
    },
    /** Ball (or ellipsoid, or any centred unit shape) centred at y. */
    ball: (c, x, y, z, rx, ry = rx, rz = rx, kind = 'ball') => add(U[kind], c, x, y, z, rx, ry, rz),
    /** Tapering spike from (x, y, z) leaning `tilt` from the vertical towards `yaw`. */
    limb(c, x, y, z, len, r, yaw, tilt, kind = 'spike') {
      m.at(x, y, z, yaw, () => add(U[kind], c, 0, 0, 0, r, len, r, tilt, 0, 0, len / 2));
    },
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
    /** Number of vertices so far. */
    get count() {
      return positions.length / 3;
    },
    /** The merged geometry (null when empty). */
    build() {
      if (!positions.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.computeBoundingSphere();
      g.computeBoundingBox();
      return g;
    },
  };
  return m;
}

/** A colour of `hex` a little lighter or darker (`amount` 0.1 = +-10 %). */
export function jitterColor(hex, rng, amount = 0.08) {
  return new THREE.Color(hex).multiplyScalar(1 + (rng() - 0.5) * 2 * amount);
}

// --- Decals: coloured shapes that lie on the ground -----------------------------------------

/**
 * Collects flat shapes that follow the ground (`heightAt`) a little above it (`lift`). Every
 * triangle faces up. The result is ONE geometry with vertex colours (alpha is kept when `alpha`).
 * Shapes drawn later at the same `lift` may z-fight with the earlier ones: raise `lift` by 0.02.
 */
export function createDecals(heightAt) {
  const positions = [];
  const colors = [];
  const indices = [];
  const toColor = (c) => (c.isColor ? c : new THREE.Color(c));

  function vertex(x, z, lift, color) {
    const i = positions.length / 3;
    positions.push(x, heightAt(x, z) + lift, z);
    colors.push(color.r, color.g, color.b);
    return i;
  }
  function quad(a, b, c, d) {
    // a, b: one edge; c, d: the opposite edge in the same order. Winding that faces up.
    indices.push(a, c, b, b, c, d);
  }

  /** A shape faces up if its normal points to +y: check one triangle and flip when needed. */
  function fixUp(from) {
    for (let t = from; t < indices.length; t += 3) {
      const [a, b, c] = [indices[t], indices[t + 1], indices[t + 2]];
      const ax = positions[a * 3];
      const az = positions[a * 3 + 2];
      const cross =
        (positions[b * 3] - ax) * (positions[c * 3 + 2] - az) -
        (positions[b * 3 + 2] - az) * (positions[c * 3] - ax);
      // The normal y of (a, b, c) is -cross: flip the triangle when it faces down.
      if (cross > 0) {
        indices[t + 1] = c;
        indices[t + 2] = b;
      }
    }
  }

  const api = {
    /**
     * A blob: a fan of `rings` rings of `segments` vertices around (cx, cz), radius `r` (x) and
     * `r * stretch` (z), turned by `rot`. `edge` is the colour of the outer ring (default `color`).
     * `inner` > 0 leaves a hole: a ring. `wobble` makes the outline irregular (rng needed).
     */
    blob(color, lift, cx, cz, r, o = {}) {
      const { stretch = 1, rot = 0, segments = 20, rings = 2, inner = 0, wobble = 0, rng } = o;
      const c0 = toColor(color);
      const c1 = toColor(o.edge ?? color);
      const from = indices.length;
      const phase = rng ? [rng() * TAU, rng() * TAU, rng() * TAU] : [0, 0, 0];
      const radiusAt = (a) =>
        1 +
        wobble *
          (0.5 * Math.sin(a * 2 + phase[0]) +
            0.3 * Math.sin(a * 3 + phase[1]) +
            0.2 * Math.sin(a * 5 + phase[2]));
      const ringIdx = [];
      for (let k = 0; k <= rings; k++) {
        const t = k / rings;
        const row = [];
        for (let s = 0; s < segments; s++) {
          const a = (s / segments) * TAU;
          const rad = (inner + (1 - inner) * t) * r * radiusAt(a);
          const lx = Math.cos(a) * rad;
          const lz = Math.sin(a) * rad * stretch;
          const x = cx + lx * Math.cos(rot) - lz * Math.sin(rot);
          const z = cz + lx * Math.sin(rot) + lz * Math.cos(rot);
          row.push(vertex(x, z, lift, c0.clone().lerp(c1, t)));
        }
        ringIdx.push(row);
      }
      for (let k = 0; k < rings; k++) {
        for (let s = 0; s < segments; s++) {
          const s2 = (s + 1) % segments;
          quad(ringIdx[k][s], ringIdx[k][s2], ringIdx[k + 1][s], ringIdx[k + 1][s2]);
        }
      }
      fixUp(from);
      return api;
    },
    /**
     * A ribbon along a polyline [{x, z}, ...] (smoothed): `width`, colour `color` in the middle
     * and `edge` on the sides. `wobble` (0..1) varies the width along the way.
     */
    ribbon(color, lift, points, width, o = {}) {
      const { edge = color, wobble = 0, rng, step = 0.9, columns = 4 } = o;
      if (points.length < 2) return api;
      const curve = new THREE.CatmullRomCurve3(
        points.map((p) => new THREE.Vector3(p.x, 0, p.z)),
        false,
        'centripetal',
      );
      const n = Math.max(2, Math.ceil(curve.getLength() / step));
      const spaced = curve.getSpacedPoints(n);
      const phase = rng ? rng() * TAU : 0;
      const c0 = toColor(color);
      const c1 = toColor(edge);
      const from = indices.length;
      const rows = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const tan = curve.getTangent(t);
        const nx = -tan.z;
        const nz = tan.x;
        const w = (width / 2) * (1 + wobble * Math.sin(i * 0.7 + phase) * 0.35);
        const row = [];
        for (let j = 0; j <= columns; j++) {
          const f = (j / columns) * 2 - 1; // -1 .. 1 across
          const x = spaced[i].x + nx * f * w;
          const z = spaced[i].z + nz * f * w;
          row.push(vertex(x, z, lift, c0.clone().lerp(c1, Math.abs(f) ** 2)));
        }
        rows.push(row);
      }
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < columns; j++) {
          quad(rows[i][j], rows[i][j + 1], rows[i + 1][j], rows[i + 1][j + 1]);
        }
      }
      fixUp(from);
      return api;
    },
    /** An axis-aligned rectangle, cut in cells so it follows the ground. */
    rect(color, lift, x0, z0, x1, z1, cell = 1.5, edge = color) {
      const nx = Math.max(1, Math.ceil((x1 - x0) / cell));
      const nz = Math.max(1, Math.ceil((z1 - z0) / cell));
      const c0 = toColor(color);
      const c1 = toColor(edge);
      const from = indices.length;
      const grid = [];
      for (let i = 0; i <= nx; i++) {
        const col = [];
        for (let j = 0; j <= nz; j++) {
          const border = i === 0 || j === 0 || i === nx || j === nz;
          col.push(
            vertex(x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz, lift, border ? c1 : c0),
          );
        }
        grid.push(col);
      }
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++)
          quad(grid[i][j], grid[i + 1][j], grid[i][j + 1], grid[i + 1][j + 1]);
      }
      fixUp(from);
      return api;
    },
    /** A rectangle turned by `rot` around its centre: long (x) by wide (z). */
    bar(color, lift, cx, cz, long, wide, rot = 0, cell = 1.2) {
      const nx = Math.max(1, Math.ceil(long / cell));
      const c0 = toColor(color);
      const from = indices.length;
      const row = [];
      for (let i = 0; i <= nx; i++) {
        const lx = (i / nx - 0.5) * long;
        const pair = [];
        for (const lz of [-wide / 2, wide / 2]) {
          const x = cx + lx * Math.cos(rot) - lz * Math.sin(rot);
          const z = cz + lx * Math.sin(rot) + lz * Math.cos(rot);
          pair.push(vertex(x, z, lift, c0));
        }
        row.push(pair);
      }
      for (let i = 0; i < nx; i++) quad(row[i][0], row[i][1], row[i + 1][0], row[i + 1][1]);
      fixUp(from);
      return api;
    },
    /** The geometry (null when empty). */
    build() {
      if (!indices.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      g.setIndex(indices);
      g.computeVertexNormals();
      g.computeBoundingSphere();
      return g;
    },
  };
  return api;
}

// --- Sampling ----------------------------------------------------------------------------------

/** Distance from (x, z) to a polyline [{x, z}, ...] (to its only point when there is one). */
export function distanceToPolyline(x, z, points) {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[i + 1] ?? a;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)));
  }
  return best;
}

/** A point of the normal distribution (Box-Muller), mean 0, deviation 1. */
export function gaussian(rng) {
  return Math.sqrt(-2 * Math.log(Math.max(1e-9, rng()))) * Math.cos(rng() * TAU);
}

/** Is (x, z) inside a solid of the list: a circle { x, z, r } or a box { x, z, hw, hd }? */
export function blockedBy(obstacles, x, z, margin = 0) {
  for (const o of obstacles) {
    if (o.hw !== undefined) {
      if (Math.abs(x - o.x) < o.hw + margin && Math.abs(z - o.z) < o.hd + margin) return true;
    } else if (Math.hypot(x - o.x, z - o.z) < o.r + margin) {
      return true;
    }
  }
  return false;
}

/**
 * Pick up to `count` points: `sample(rng)` gives a candidate, `ok(x, z)` can refuse it.
 * Deterministic with the given rng. Gives up after `count * tries` candidates.
 * @returns {{x:number,z:number}[]}
 */
export function pickPoints({ rng, count, sample, ok, tries = 6 }) {
  const out = [];
  for (let i = 0; i < count * tries && out.length < count; i++) {
    const p = sample(rng);
    if (!ok || ok(p.x, p.z)) out.push(p);
  }
  return out;
}

/**
 * A sampler of points in clumps: each call picks one of `centers` (weighted by index order when
 * `bias` > 0) and returns a gaussian point around it. `spread` is the deviation (a number or a
 * function of the center).
 */
export function clumpSampler(centers, spread) {
  return (random) => {
    const c = centers[Math.floor(random() * centers.length)];
    const s = typeof spread === 'function' ? spread(c) : spread;
    return { x: c.x + gaussian(random) * s, z: c.z + gaussian(random) * s };
  };
}

/** A smooth winding path of control points from `from` toward `to`, bending at random. */
export function windingPath(rng, from, to, bends = 3, sway = 0.18) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const pts = [{ x: from.x, z: from.z }];
  for (let i = 1; i <= bends; i++) {
    const t = i / (bends + 1);
    const off = (rng() - 0.5) * 2 * sway * len * Math.sin(Math.PI * t) * 1.4;
    pts.push({ x: from.x + dx * t + nx * off, z: from.z + dz * t + nz * off });
  }
  pts.push({ x: to.x, z: to.z });
  return pts;
}

/** `n` points of a smoothed polyline (Catmull-Rom), evenly spaced. */
export function smoothPoints(points, n) {
  if (points.length < 2) return points.slice();
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p.x, 0, p.z)),
    false,
    'centripetal',
  );
  return curve.getSpacedPoints(n).map((p) => ({ x: p.x, z: p.z }));
}

/** Scatter: distribute `points` over the geometries and draw them (one InstancedMesh each). */
export function strew(
  dress,
  geometries,
  points,
  { tint = null, sizes = [0.8, 1.3], glow = false } = {},
) {
  const { rng } = dress;
  const buckets = geometries.map(() => []);
  points.forEach((p, i) => {
    const t = tint ? tint(rng) : new THREE.Color().setScalar(0.88 + rng() * 0.24);
    buckets[i % geometries.length].push({
      x: p.x,
      z: p.z,
      y: p.y,
      ry: p.ry ?? rng() * TAU,
      s: p.s ?? sizes[0] + rng() * (sizes[1] - sizes[0]),
      tint: t,
    });
  });
  geometries.forEach((g, i) => dress.instanced(g, buckets[i], { glow }));
}

// --- The dress: materials, instancing, solid objects -------------------------------------------

/**
 * Everything a dress needs to put things in the world: lit and glowing materials, instanced
 * scatter, decals, solid objects with a collider. One per world (materials are freed with it by
 * `disposeTree`, the unit shapes are shared and never freed).
 */
export function createDress(ctx) {
  const { root, values, heightAt, rng, obstacles } = ctx;
  const style = values.visualStyle;
  const cartoon = style === 'cartoon-3d';
  const group = new THREE.Group();
  group.name = 'dress';
  root.add(group);

  const litMaterial = makeMaterial(style, { vertexColors: true });
  // Glowing things (crystals, flames, neon): flat colour, not lit by the sun.
  const glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  const decalMaterial = makeMaterial(style, {
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const decalGlowMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const stats = { instances: 0, objects: 0, decals: 0 };

  const dress = {
    group,
    style,
    cartoon,
    stats,
    heightAt,
    rng,
    obstacles,
    /** Random number between a and b. */
    rr: (a, b) => a + rng() * (b - a),
    pick: (list) => list[Math.floor(rng() * list.length)],
    /** Add a decal geometry (see createDecals) to the world. */
    decal(geometry, { glow = false } = {}) {
      if (!geometry) return null;
      const mesh = new THREE.Mesh(geometry, glow ? decalGlowMaterial : decalMaterial);
      mesh.receiveShadow = !glow;
      mesh.userData.noOutline = true;
      group.add(mesh);
      stats.decals++;
      return mesh;
    },
    /**
     * Draw many copies of a geometry with one draw call. `spots`: { x, z, y?, ry?, s?, sy?, tint? }
     * (`y` defaults to the ground height, `s` is the uniform scale, `tint` a THREE.Color).
     */
    instanced(geometry, spots, { glow = false, shadow = false } = {}) {
      if (!geometry || !spots.length) return null;
      const mesh = new THREE.InstancedMesh(
        geometry,
        glow ? glowMaterial : litMaterial,
        spots.length,
      );
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const e = new THREE.Euler();
      const white = new THREE.Color(1, 1, 1);
      spots.forEach((p, i) => {
        const s = p.s ?? 1;
        e.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
        q.setFromEuler(e);
        m.compose(
          TMP.p.set(p.x, p.y ?? heightAt(p.x, p.z) - 0.02, p.z),
          q,
          TMP.s.set(s, s * (p.sy ?? 1), s),
        );
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, p.tint ?? white);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      mesh.castShadow = shadow;
      mesh.receiveShadow = !glow;
      mesh.userData.noOutline = true;
      group.add(mesh);
      stats.instances += spots.length;
      return mesh;
    },
    /**
     * A placeable object made of a lit geometry and (optionally) a glowing one: a Group that
     * `place` clones. In the cartoon style the lit part gets its outline once, here.
     */
    prefab(litGeometry, glowGeometry = null, { shadow = true } = {}) {
      const g = new THREE.Group();
      if (litGeometry) {
        const mesh = new THREE.Mesh(litGeometry, litMaterial);
        mesh.castShadow = shadow;
        mesh.receiveShadow = true;
        g.add(mesh);
      }
      if (glowGeometry) {
        const mesh = new THREE.Mesh(glowGeometry, glowMaterial);
        mesh.userData.noOutline = true;
        g.add(mesh);
      }
      if (cartoon) applyCartoonLook(g);
      return g;
    },
    /**
     * Put a clone of a prefab on the ground. `collide`: { r } a circle or { hw, hd } a box (in
     * the world axes, so the object should be turned by multiples of a quarter turn).
     */
    place(prefab, x, z, { ry = 0, s = 1, y, collide = null, lift = -0.03 } = {}) {
      const object = prefab.clone();
      object.position.set(x, y ?? heightAt(x, z) + lift, z);
      object.rotation.y = ry;
      object.scale.setScalar(s);
      group.add(object);
      stats.objects++;
      if (collide) {
        obstacles.push(
          collide.hw !== undefined
            ? { x, z, hw: collide.hw, hd: collide.hd, r: Math.max(collide.hw, collide.hd) }
            : { x, z, r: collide.r },
        );
      }
      return object;
    },
    /** Register something solid without drawing it (a part of a bigger scene). */
    block(x, z, r, hw, hd) {
      obstacles.push(hw === undefined ? { x, z, r } : { x, z, hw, hd, r });
    },
  };
  return dress;
}
