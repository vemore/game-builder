// The race track (GB-118): a closed centre line generated from a shape, a length and a seed.
// Pure maths, no three.js: it runs under Node tests.
//
// Conventions (same as hero.js): yaw 0 looks toward +Z, forward = (sin yaw, cos yaw). Every shape
// turns LEFT (the yaw grows along the track), the left side of the track is `+n` of `frameAt`.
import { createRng } from './utils.js';

export const TRACK_SHAPES = ['oval', 'bean', 'twisty', 'random'];

/** The widest track the game allows: the curves are drawn so that this width never folds. */
export const MAX_TRACK_WIDTH = 16;
/** Smallest radius of curvature of the centre line (a ribbon of `MAX_TRACK_WIDTH` still fits). */
export const MIN_CURVE_RADIUS = 0.6 * MAX_TRACK_WIDTH;
/** Two parts of the track farther apart than this along the track keep at least `MIN_GAP` between them. */
export const MIN_GAP = MAX_TRACK_WIDTH + 2;

const TAU = Math.PI * 2;

/** Closed uniform Catmull-Rom spline through `ctrl` ([{x,z}]), `per` samples per segment. */
function catmullRomClosed(ctrl, per) {
  const n = ctrl.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = ctrl[(i + n - 1) % n];
    const p1 = ctrl[i];
    const p2 = ctrl[(i + 1) % n];
    const p3 = ctrl[(i + 2) % n];
    for (let s = 0; s < per; s++) {
      const t = s / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a, b, c, d) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), z: f(p0.z, p1.z, p2.z, p3.z) });
    }
  }
  return out;
}

/** Length of a closed polyline. */
function perimeter(points) {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.z - a.z);
  }
  return total;
}

/** A closed polyline resampled into `count` points, evenly spaced along it. */
function resample(points, count) {
  const n = points.length;
  const step = perimeter(points) / count;
  const dist = (i) => {
    const a = points[i % n];
    const b = points[(i + 1) % n];
    return Math.hypot(b.x - a.x, b.z - a.z);
  };
  const out = [];
  let i = 0;
  let into = 0; // distance walked up to the start of segment i
  let segLen = dist(0);
  for (let k = 0; k < count; k++) {
    const target = k * step;
    while (into + segLen < target && i < n - 1) {
      into += segLen;
      i++;
      segLen = dist(i);
    }
    const t = segLen > 0 ? (target - into) / segLen : 0;
    const a = points[i % n];
    const b = points[(i + 1) % n];
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  }
  return out;
}

/** Smallest radius of curvature of a closed polyline of evenly spaced points (circumscribed circle). */
export function minCurveRadius(points, k = 4) {
  const n = points.length;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    const a = points[(i + n - k) % n];
    const b = points[i];
    const c = points[(i + k) % n];
    const ab = Math.hypot(b.x - a.x, b.z - a.z);
    const bc = Math.hypot(c.x - b.x, c.z - b.z);
    const ca = Math.hypot(a.x - c.x, a.z - c.z);
    const area2 = Math.abs((b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z)); // twice the area
    if (area2 < 1e-9) continue; // straight
    min = Math.min(min, (ab * bc * ca) / (2 * area2));
  }
  return min;
}

/** Smallest distance between two points of the track that are far apart along it. */
export function minSeparation(points, minArc = 40) {
  const n = points.length;
  let min = Infinity;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const arc = Math.min(j - i, n - (j - i));
      if (arc < minArc) continue;
      min = Math.min(min, Math.hypot(points[i].x - points[j].x, points[i].z - points[j].z));
    }
  }
  return min;
}

/** Stadium: two straights of 0.25 L and two half circles. Starts in the middle of a straight. */
function stadium(length) {
  const straight = 0.25 * length;
  const r = (0.5 * length) / TAU;
  const pts = [];
  const steps = Math.max(400, Math.round(length * 2));
  const half = straight / 2;
  for (let k = 0; k < steps; k++) {
    const u = (k / steps) * length;
    const bottom = straight / 2; // from the middle of the first straight to its end
    const arc = Math.PI * r;
    if (u < bottom) pts.push({ x: u, z: r });
    else if (u < bottom + arc) {
      const phi = (u - bottom) / r;
      pts.push({ x: half + r * Math.sin(phi), z: r * Math.cos(phi) });
    } else if (u < bottom + arc + straight) {
      pts.push({ x: half - (u - bottom - arc), z: -r });
    } else if (u < bottom + 2 * arc + straight) {
      const phi = (u - bottom - arc - straight) / r;
      pts.push({ x: -half - r * Math.sin(phi), z: -r * Math.cos(phi) });
    } else pts.push({ x: -half + (u - bottom - 2 * arc - straight), z: r });
  }
  return pts;
}

/** Control points of a star-shaped curve r(theta) (1 = the base radius), turning left. */
function polar(radiusAt, aspect, count) {
  const ctrl = [];
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * TAU;
    const r = radiusAt(theta);
    ctrl.push({ x: aspect * r * Math.sin(theta), z: r * Math.cos(theta) });
  }
  return ctrl;
}

/** Radius function of a shape; `amp` (1 = full) scales how far it strays from a circle. */
function shapeRadius(shape, seed, amp) {
  const soften = (r) => 1 + (r - 1) * amp;
  if (shape === 'bean') {
    return { f: (th) => soften(1 - 0.3 * Math.max(0, Math.cos(th)) ** 2), aspect: 1.4, count: 40 };
  }
  if (shape === 'twisty') {
    const phase = seed * 0.61;
    return { f: (th) => soften(1 + 0.22 * Math.sin(3 * th + phase)), aspect: 1, count: 48 };
  }
  // random: 14 radii in [0.75, 1.2], smoothed with their neighbours.
  const rng = createRng(seed * 7919 + 13);
  const raw = Array.from({ length: 14 }, () => 0.75 + rng() * 0.45);
  const radii = raw.map((r, i) => 0.5 * r + 0.25 * (raw[(i + 13) % 14] + raw[(i + 1) % 14]));
  return {
    f: (th) => soften(radii[Math.round((th / TAU) * 14) % 14]),
    aspect: 1,
    count: 14,
  };
}

/** One attempt at a centre line, scaled to `length`. */
function attempt(shape, length, seed, amp) {
  if (shape === 'oval') return resample(stadium(length), Math.round(length));
  const { f, aspect, count } = shapeRadius(shape, seed, amp);
  const dense = catmullRomClosed(polar(f, aspect, count), 12);
  const scale = length / perimeter(dense);
  const scaled = dense.map((p) => ({ x: p.x * scale, z: p.z * scale }));
  return resample(scaled, Math.round(length));
}

/**
 * Build the centre line of a track.
 * @param {{shape: string, length: number, seed: number}} opts
 * @returns {{ points: {x:number,z:number}[], length: number }} closed loop, one point per world
 *   unit (the last point joins the first). The first point is the start line, the track starts
 *   heading along `startPose`. The curves are softened until every bend is wide enough for the
 *   widest track and no two far parts of the track come closer than `MIN_GAP`.
 */
export function buildCenterline({ shape, length, seed }) {
  const kind = TRACK_SHAPES.includes(shape) ? shape : 'twisty';
  const len = Math.max(100, length);
  let amp = 1;
  let points = attempt(kind, len, seed, amp);
  // Ovals are exact; the other shapes lose amplitude until they are wide and clear enough.
  for (let tries = 0; kind !== 'oval' && tries < 12; tries++) {
    if (minCurveRadius(points) >= MIN_CURVE_RADIUS && minSeparation(points) >= MIN_GAP) break;
    amp *= 0.8;
    points = attempt(kind, len, seed, tries === 11 ? 0 : amp);
  }
  return { points, length: points.length };
}

/** Position, unit tangent (t) and unit normal pointing to the LEFT (n) at sample `i`. */
export function frameAt(points, i) {
  const n = points.length;
  const index = ((i % n) + n) % n;
  const a = points[(index + n - 1) % n];
  const b = points[(index + 1) % n];
  const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const tx = (b.x - a.x) / len;
  const tz = (b.z - a.z) / len;
  const p = points[index];
  return { x: p.x, z: p.z, tx, tz, nx: tz, nz: -tx };
}

/** Where the car starts: on the first sample, looking along the track. */
export function startPose(points) {
  const f = frameAt(points, 0);
  return { x: f.x, z: f.z, yaw: Math.atan2(f.tx, f.tz) };
}

/**
 * Closest sample of the track to (x, z). With a `hint` (the previous answer) only a window of
 * +-40 samples around it is searched; when the car is farther than `width` from that window it
 * may have been moved, so the whole track is searched.
 * @returns {{ index: number, dist: number }}
 */
export function nearest(points, x, z, hint, width = 10) {
  const n = points.length;
  const search = (from, to) => {
    let best = -1;
    let bestD = Infinity;
    for (let k = from; k <= to; k++) {
      const i = ((k % n) + n) % n;
      const d = Math.hypot(points[i].x - x, points[i].z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist: bestD };
  };
  if (hint !== undefined && hint !== null) {
    const near = search(hint - 40, hint + 40);
    if (near.dist <= width) return near;
  }
  return search(0, n - 1);
}

/**
 * Signed curvature (1 / radius, in 1 / world units) of the centre line at sample `i`, from the
 * circle through the samples `k` before and `k` after. Positive when the track turns toward its
 * left normal (the `+n` of `frameAt`), negative toward the right, 0 on a straight.
 */
export function curvatureAt(points, i, k = 4) {
  const n = points.length;
  const a = points[(((i - k) % n) + n) % n];
  const b = points[((i % n) + n) % n];
  const c = points[(i + k) % n];
  const ab = Math.hypot(b.x - a.x, b.z - a.z);
  const bc = Math.hypot(c.x - b.x, c.z - b.z);
  const ca = Math.hypot(a.x - c.x, a.z - c.z);
  const cross = (b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x);
  const denom = ab * bc * ca;
  if (denom < 1e-9) return 0;
  // With n = (tz, -tx) a turn toward n has a negative cross product.
  return (-2 * cross) / denom;
}

/** The curvature of every sample (see `curvatureAt`). */
export function curvatures(points, k = 4) {
  return points.map((_, i) => curvatureAt(points, i, k));
}

/**
 * The corners of the track: runs of samples whose radius of curvature is below `maxRadius`.
 * Short gaps (`mergeGap` samples or fewer) between two runs of the same direction are closed and
 * runs shorter than `minLength` are dropped.
 * @returns {{from:number,length:number,apex:number,dir:number,minRadius:number}[]} `from` is the
 *   first sample (0..n-1, the run may wrap past the end: sample `j` of the run is
 *   `(from + j) % n`), `apex` the sample of the tightest curvature, `dir` +1 when the corner
 *   turns left (toward `+n`), -1 when it turns right.
 */
export function findCorners(points, { maxRadius = 70, minLength = 10, mergeGap = 8, k = 4 } = {}) {
  const n = points.length;
  const kappa = curvatures(points, k);
  const sharp = kappa.map((v) => Math.abs(v) * maxRadius > 1);
  const dirOf = (v) => (v >= 0 ? 1 : -1);
  const start = sharp.indexOf(false);
  if (start < 0) {
    // Corners all the way round (a tiny circle): one corner for the whole loop.
    let apex = 0;
    for (let i = 1; i < n; i++) if (Math.abs(kappa[i]) > Math.abs(kappa[apex])) apex = i;
    return [
      { from: 0, length: n, apex, dir: dirOf(kappa[apex]), minRadius: 1 / Math.abs(kappa[apex]) },
    ];
  }
  // Raw runs, walking from a straight sample so that no run wraps over the start of the walk.
  const runs = [];
  let current = null;
  for (let j = 1; j <= n; j++) {
    const i = (start + j) % n;
    if (sharp[i] && (!current || dirOf(kappa[i]) === current.dir)) {
      if (!current) current = { first: j, last: j, dir: dirOf(kappa[i]) };
      else current.last = j;
    } else {
      if (current) runs.push(current);
      current = sharp[i] ? { first: j, last: j, dir: dirOf(kappa[i]) } : null;
    }
  }
  if (current) runs.push(current);
  // Close the short gaps between neighbouring runs of the same direction.
  const merged = [];
  for (const r of runs) {
    const prev = merged[merged.length - 1];
    if (prev && prev.dir === r.dir && r.first - prev.last - 1 <= mergeGap) prev.last = r.last;
    else merged.push({ ...r });
  }
  return merged
    .filter((r) => r.last - r.first + 1 >= minLength)
    .map((r) => {
      let apex = r.first;
      for (let j = r.first; j <= r.last; j++) {
        if (Math.abs(kappa[(start + j) % n]) > Math.abs(kappa[(start + apex) % n])) apex = j;
      }
      return {
        from: (start + r.first) % n,
        length: r.last - r.first + 1,
        apex: (start + apex) % n,
        dir: r.dir,
        minRadius: 1 / Math.max(1e-9, Math.abs(kappa[(start + apex) % n])),
      };
    });
}

/** Largest |curvature| over the samples `from .. from + count - 1` (wraps around the loop). */
export function maxCurvature(kappa, from, count) {
  const n = kappa.length;
  let max = 0;
  for (let j = 0; j < count; j++) max = Math.max(max, Math.abs(kappa[(((from + j) % n) + n) % n]));
  return max;
}

/** 0 -> 1 -> 0 hump over `j` in [0, count]: ramps up over `ramp` samples, stays 1, ramps down. */
export function taper(j, count, ramp) {
  const r = Math.max(1, Math.min(ramp, count / 2));
  const t = Math.min(j, count - j) / r;
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Flat strip along the track (pure arrays for a BufferGeometry): one quad per sample from
 * `frames[from]`, `count` samples long, between the offsets `lo(j)` and `hi(j)` on the LEFT normal
 * (the offsets may be negative, `j` runs 0..count - 1), at height `y`, with an optional colour per
 * quad. Normals all point up. Indices wind so the quad faces up.
 * @returns {{positions:number[], normals:number[], colors:number[], indices:number[]}}
 */
export function stripArrays(frames, from, count, lo, hi, y, colorOf = null) {
  const n = frames.length;
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let j = 0; j < count; j++) {
    const a = frames[(((from + j) % n) + n) % n];
    const b = frames[(((from + j + 1) % n) + n) % n];
    const aLo = lo(j);
    const aHi = hi(j);
    const bLo = lo(j + 1);
    const bHi = hi(j + 1);
    const base = positions.length / 3;
    positions.push(
      a.x + a.nx * aLo,
      y,
      a.z + a.nz * aLo,
      a.x + a.nx * aHi,
      y,
      a.z + a.nz * aHi,
      b.x + b.nx * bLo,
      y,
      b.z + b.nz * bLo,
      b.x + b.nx * bHi,
      y,
      b.z + b.nz * bHi,
    );
    for (let k = 0; k < 4; k++) normals.push(0, 1, 0);
    if (colorOf) {
      const c = colorOf(j);
      for (let k = 0; k < 4; k++) colors.push(c.r, c.g, c.b);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }
  return { positions, normals, colors, indices };
}

/** Yaw (rotation about Y) whose local +Z axis points along the ground vector (fx, fz). */
export function yawOf(fx, fz) {
  return Math.atan2(fx, fz);
}
