// Trackside dressing of the race (GB-177): grandstands with their crowd, the start gantry, tyre
// stacks, barriers, corner signs, flags, cones, light towers, billboards and marquees.
// Everything here is drawn with a few merged vertex-coloured meshes (a `BatchSet`: one batch per
// map cell, so the camera still culls the far ones), never one mesh per small thing. Builders
// take a `Batch` whose current frame is set with `batch.frame(x, y, z, yaw)`: local +Z is the way
// the frame faces (yaw 0 looks toward +Z, like the hero), local +X is on its left.
import * as THREE from 'three';

const colorCache = new Map();
/** A THREE.Color from a colour or a CSS string (cached, never mutate the result). */
function colorOf(value) {
  if (value?.isColor) return value;
  let c = colorCache.get(value);
  if (!c) colorCache.set(value, (c = new THREE.Color(value)));
  return c;
}

const unit = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphere: new THREE.SphereGeometry(1, 6, 4),
};
const cylinders = new Map();
const cones = new Map();
/** Shared unit cylinder (radius 1, height 1, centred) with `seg` sides. */
function cylinderUnit(seg) {
  if (!cylinders.has(seg)) cylinders.set(seg, new THREE.CylinderGeometry(1, 1, 1, seg));
  return cylinders.get(seg);
}
function coneUnit(seg) {
  if (!cones.has(seg)) cones.set(seg, new THREE.ConeGeometry(1, 1, seg));
  return cones.get(seg);
}

const tmpMatrix = new THREE.Matrix4();
const tmpNormal = new THREE.Matrix3();
const tmpPos = new THREE.Vector3();
const tmpScale = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpVec = new THREE.Vector3();

/** A set of primitives merged into one geometry; positions are in the world, colours per vertex. */
export class Batch {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.indices = [];
    this.origin = new THREE.Matrix4();
  }

  /** Local frame of the next primitives: ground point (x, y, z) facing `yaw`. */
  frame(x, y, z, yaw) {
    this.origin.makeRotationY(yaw).setPosition(x, y, z);
    return this;
  }

  /** Append `geometry` placed by the local transform (pos, euler, scale), painted `color`. */
  add(geometry, px, py, pz, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    tmpPos.set(px, py, pz);
    tmpScale.set(sx, sy, sz);
    tmpQuat.setFromEuler(tmpEuler.set(rx, ry, rz));
    tmpMatrix.compose(tmpPos, tmpQuat, tmpScale).premultiply(this.origin);
    tmpNormal.getNormalMatrix(tmpMatrix);
    const c = colorOf(color);
    const base = this.positions.length / 3;
    const pos = geometry.attributes.position;
    const nor = geometry.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      tmpVec.fromBufferAttribute(pos, i).applyMatrix4(tmpMatrix);
      this.positions.push(tmpVec.x, tmpVec.y, tmpVec.z);
      tmpVec.fromBufferAttribute(nor, i).applyMatrix3(tmpNormal).normalize();
      this.normals.push(tmpVec.x, tmpVec.y, tmpVec.z);
      this.colors.push(c.r, c.g, c.b);
    }
    const index = geometry.index;
    for (let i = 0; i < index.count; i++) this.indices.push(base + index.getX(i));
    return this;
  }

  /** Box standing on the ground of the frame at (x, yBase, z), `ry` turning it about the vertical. */
  box(x, yBase, z, sx, sy, sz, color, ry = 0) {
    return this.add(unit.box, x, yBase + sy / 2, z, sx, sy, sz, color, 0, ry, 0);
  }

  /** Box centred on (x, y, z) with any rotation. */
  boxC(x, y, z, sx, sy, sz, color, rx = 0, ry = 0, rz = 0) {
    return this.add(unit.box, x, y, z, sx, sy, sz, color, rx, ry, rz);
  }

  /** Cylinder of radius `r` and height `h` standing on (x, yBase, z). */
  cyl(x, yBase, z, r, h, color, seg = 8) {
    return this.add(cylinderUnit(seg), x, yBase + h / 2, z, r, h, r, color);
  }

  /** Cone of base radius `r` and height `h` standing on (x, yBase, z). */
  cone(x, yBase, z, r, h, color, seg = 8, ry = 0) {
    return this.add(coneUnit(seg), x, yBase + h / 2, z, r, h, r, color, 0, ry, 0);
  }

  /** Squashed ball (a pebble) centred on (x, y, z) with radii (sx, sy, sz). */
  blob(x, y, z, sx, sy, sz, color) {
    return this.add(unit.sphere, x, y, z, sx, sy, sz, color);
  }

  /** Ball of radius `r` centred on (x, y, z). */
  ball(x, y, z, r, color) {
    return this.add(unit.sphere, x, y, z, r, r, r, color);
  }

  get empty() {
    return this.indices.length === 0;
  }

  get triangles() {
    return this.indices.length / 3;
  }

  /** The merged geometry (null when nothing was added). */
  build() {
    if (this.empty) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

/** Batches by map cell: far cells are culled by the camera instead of one big mesh drawn always. */
export class BatchSet {
  constructor(cell = 56) {
    this.cell = cell;
    this.batches = new Map();
  }

  /** The batch of the cell holding the ground point (x, z). */
  at(x, z) {
    const key = `${Math.floor(x / this.cell)},${Math.floor(z / this.cell)}`;
    let batch = this.batches.get(key);
    if (!batch) this.batches.set(key, (batch = new Batch()));
    return batch;
  }

  get triangles() {
    let total = 0;
    for (const b of this.batches.values()) total += b.triangles;
    return total;
  }

  /** One mesh per non-empty batch, sharing `material`. */
  meshes(material) {
    const out = [];
    for (const batch of this.batches.values()) {
      const geometry = batch.build();
      if (!geometry) continue;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      out.push(mesh);
    }
    return out;
  }
}

/** Colours of the trackside, derived from the ground so each theme looks of one family. */
export function makePalette(groundColor) {
  const hsl = { h: 0, s: 0, l: 0 };
  colorOf(groundColor).getHSL(hsl);
  const accent = new THREE.Color().setHSL((hsl.h + 0.5) % 1, 0.6, 0.55);
  const accent2 = new THREE.Color().setHSL((hsl.h + 0.58) % 1, 0.55, 0.62);
  return {
    red: '#e23b3b',
    white: '#f4f4f0',
    dark: '#2a2a32',
    rubber: '#25252b',
    concrete: '#c4c8d0',
    steel: '#9aa0ac',
    yellow: '#ffd23f',
    orange: '#ff8a1f',
    accent,
    accent2,
    crowd: ['#e23b3b', '#ffd23f', '#3b7be2', '#f4f4f0', '#2fb86a', '#ff8a1f', '#a15be0', accent],
    skin: ['#f1c9a5', '#d9a07a', '#a8704c', '#7a4a2e'],
  };
}

/** One fan standing on (x, y, z) of the frame: legs and body, head, sometimes an arm in the air. */
export function person(b, x, y, z, pal, rng) {
  const body = pal.crowd[Math.floor(rng() * pal.crowd.length)];
  const skin = pal.skin[Math.floor(rng() * pal.skin.length)];
  const h = 0.62 + rng() * 0.2;
  b.cyl(x, y, z, 0.2, h, body, 6);
  b.ball(x, y + h + 0.14, z, 0.16, skin);
  if (rng() < 0.3) {
    const side = rng() < 0.5 ? -1 : 1;
    b.boxC(x + side * 0.22, y + h + 0.05, z, 0.07, 0.42, 0.07, skin, 0, 0, -side * 0.35);
  }
}

/**
 * A grandstand: tiered seats, a roof on posts, a back wall, hoardings in front and a crowd.
 * The frame must be at the middle of the front edge, +Z toward the track (the tiers climb toward
 * -Z). Returns the depth behind the frame and the circles of the front edge for the colliders.
 */
export function grandstand(b, { length, tiers, pal, rng }) {
  const tierDepth = 1.3;
  const riser = 0.85;
  const depth = tiers * tierDepth;
  for (let k = 0; k < tiers; k++) {
    const z = -(k * tierDepth + tierDepth / 2) - 0.6;
    const top = (k + 1) * riser;
    b.box(0, 0, z, length, top, tierDepth, pal.concrete);
    b.boxC(0, top - 0.03, z, length - 0.1, 0.1, tierDepth - 0.05, k % 2 ? pal.accent2 : pal.accent);
    // The crowd of this row.
    const seats = Math.floor(length / 0.85);
    for (let i = 0; i < seats; i++) {
      if (rng() < 0.18) continue;
      const x = -length / 2 + 0.5 + i * ((length - 1) / Math.max(1, seats - 1));
      person(b, x + (rng() - 0.5) * 0.12, top, z + (rng() - 0.5) * 0.25, pal, rng);
    }
  }
  // Side walls, back wall and a banner stripe.
  const wallH = tiers * riser + 2.4;
  const backZ = -depth - 0.75;
  b.box(0, 0, backZ, length + 0.6, wallH, 0.3, pal.dark);
  b.boxC(0, wallH * 0.55, backZ + 0.18, length - 1, 0.7, 0.06, pal.white);
  b.boxC(0, wallH * 0.55, backZ + 0.2, length - 1, 0.28, 0.06, pal.red);
  for (const side of [-1, 1]) {
    b.box(
      side * (length / 2 + 0.15),
      0,
      -depth / 2 - 0.6,
      0.3,
      wallH * 0.7,
      depth + 0.4,
      pal.steel,
    );
  }
  // Roof over the upper tiers: a slab on posts.
  const roofY = tiers * riser + 2.2;
  const roofLen = depth * 0.7;
  const roofZ = -depth - 0.6 + roofLen / 2;
  b.boxC(0, roofY, roofZ, length + 1.2, 0.22, roofLen + 0.6, pal.accent, -0.06);
  b.boxC(0, roofY + 0.13, roofZ - 0.1, length + 1.3, 0.08, roofLen + 0.7, pal.white, -0.06);
  for (const px of [-length / 2 + 0.4, 0, length / 2 - 0.4]) {
    b.cyl(px, 0, roofZ + roofLen / 2 - 0.2, 0.11, roofY, pal.steel, 6);
  }
  // Hoardings in front: alternating colours.
  const boards = Math.max(2, Math.round(length / 2.4));
  for (let i = 0; i < boards; i++) {
    const x = -length / 2 + ((i + 0.5) * length) / boards;
    b.box(x, 0, 0.35, length / boards - 0.06, 0.95, 0.14, i % 2 ? pal.red : pal.white);
    b.boxC(x, 0.55, 0.43, (length / boards) * 0.6, 0.18, 0.04, i % 2 ? pal.white : pal.accent);
  }
  const circles = [];
  const count = Math.max(2, Math.round(length / 1.6));
  for (let i = 0; i < count; i++) {
    circles.push({ lx: -length / 2 + ((i + 0.5) * length) / count, lz: -0.2, r: 0.95 });
  }
  return { depth: depth + 1, circles };
}

/**
 * The start gantry across the track: two striped pillars, a beam with the start lights and two
 * flags. Frame at the start line, +Z along the track, +X to the left. `half` is the distance of
 * a pillar from the middle of the track. Returns the circles of the pillars.
 */
export function startGantry(b, { half, pal }) {
  const height = 6.2;
  for (const side of [-1, 1]) {
    const x = side * half;
    b.box(x, 0, 0, 1.5, 0.35, 1.5, pal.dark);
    for (let k = 0; k < 7; k++) {
      b.box(x, 0.35 + k * 0.84, 0, 0.95, 0.84, 0.95, k % 2 ? pal.white : pal.dark);
    }
    b.cyl(x, height + 0.3, 0, 0.07, 2.2, pal.steel, 6);
    b.box(x + side * 0.0 + 0.55, height + 1.5, 0, 1.1, 0.7, 0.05, side < 0 ? pal.red : pal.yellow);
  }
  const span = half * 2 + 2.4;
  b.box(0, height - 0.1, 0, span, 1.2, 1.1, pal.white);
  b.box(0, height - 0.25, 0, span, 0.18, 1.2, pal.red);
  b.box(0, height + 1.1, 0, span, 0.18, 1.2, pal.red);
  // Five start lights on both faces (a dark housing and a red lens).
  for (const face of [-1, 1]) {
    b.boxC(0, height + 0.5, face * 0.58, 3.4, 0.62, 0.1, pal.dark);
    for (let i = -2; i <= 2; i++) b.ball(i * 0.62, height + 0.5, face * 0.66, 0.24, '#ff3b30');
  }
  return [-half, half].map((lx) => ({ lx, lz: 0, r: 0.85 }));
}

/** A flag on a pole standing at the frame origin. */
export function flagPole(b, { height = 3.6, color, turn = 0 }) {
  b.cyl(0, 0, 0, 0.06, height, '#d9dde6', 5);
  b.boxC(
    0.5 * Math.cos(turn),
    height - 0.4,
    0.5 * Math.sin(turn),
    1.0,
    0.62,
    0.04,
    color,
    0,
    -turn,
  );
}

/**
 * A corner sign (white board with two red chevrons) on two posts; the board faces +Z, and the
 * chevrons point to the viewer's left for a left corner (`dir` +1), to the right otherwise.
 */
export function chevronSign(b, { dir, pal }) {
  b.cyl(-0.8, 0, 0, 0.07, 1.5, pal.steel, 5);
  b.cyl(0.8, 0, 0, 0.07, 1.5, pal.steel, 5);
  b.box(0, 1.25, 0, 2.4, 1.3, 0.12, pal.white);
  for (const shift of [-0.5, 0.5]) {
    // Seen from +Z the viewer's left is local -X: a left corner has its apex there.
    const apex = shift - dir * 0.28;
    for (const s of [-1, 1]) {
      const ax = dir * 0.225;
      const ay = s * 0.19;
      b.boxC(
        apex + ax,
        1.25 + ay,
        0.07,
        0.62,
        0.16,
        0.05,
        pal.red,
        0,
        0,
        Math.atan2(s * 0.38, dir * 0.45),
      );
    }
  }
}

/** A stack of 2 or 3 tyres (a coloured band on one of them sometimes). */
export function tyreStack(b, { pal, rng }) {
  const layers = rng() < 0.5 ? 3 : 2;
  const band = rng() < 0.45 ? (rng() < 0.5 ? pal.white : pal.red) : null;
  for (let k = 0; k < layers; k++) {
    b.cyl(0, k * 0.4, 0, 0.55, 0.4, band && k === 1 ? band : pal.rubber, 10);
  }
  b.cyl(0, layers * 0.4 - 0.02, 0, 0.3, 0.04, '#3a3a42', 8);
}

/** A concrete barrier segment `len` long, lying along local X; `tone` alternates the colours. */
export function barrierSegment(b, { len, tone, pal }) {
  const c = tone ? pal.red : pal.white;
  b.box(0, 0, 0, len, 0.35, 0.8, c);
  b.box(0, 0.35, 0, len, 0.55, 0.42, c);
  b.boxC(0, 0.62, 0.22, len - 0.1, 0.12, 0.02, pal.dark);
}

/** A traffic cone. */
export function trafficCone(b, { pal }) {
  b.box(0, 0, 0, 0.42, 0.05, 0.42, pal.dark);
  b.cone(0, 0.05, 0, 0.19, 0.55, pal.orange, 8);
  b.cyl(0, 0.25, 0, 0.12, 0.08, pal.white, 8);
}

/** A floodlight tower: a tall pole with a head of lamps looking toward +Z. */
export function lightTower(b, { height = 9, pal }) {
  b.cyl(0, 0, 0, 0.17, height, pal.steel, 6);
  b.box(0, 0, 0, 0.9, 0.3, 0.9, pal.dark);
  b.box(0, height, 0, 1.9, 0.18, 0.5, pal.dark);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 2; j++) {
      b.boxC(-0.6 + i * 0.6, height + 0.4 + j * 0.45, 0.2, 0.46, 0.34, 0.1, '#fff6c8', -0.15);
    }
  }
}

/** A billboard on two legs: a coloured board with bold stripes and a disc, no text. */
export function billboard(b, { width = 6, pal, rng }) {
  const board = pal.crowd[Math.floor(rng() * pal.crowd.length)];
  b.cyl(-width * 0.32, 0, 0, 0.1, 2.4, pal.steel, 5);
  b.cyl(width * 0.32, 0, 0, 0.1, 2.4, pal.steel, 5);
  b.box(0, 1.7, 0, width, 2.2, 0.16, board);
  b.boxC(0, 2.8, 0.1, width + 0.2, 0.14, 0.1, pal.white);
  const stripe = pal.crowd[Math.floor(rng() * pal.crowd.length)];
  for (let i = 0; i < 4; i++) {
    b.boxC(-width * 0.2 + i * 0.5, 2.8, 0.1, 0.22, 2.2, 0.04, stripe, 0, 0, 0.5);
  }
  b.add(cylinderUnit(14), width * 0.28, 2.8, 0.1, 0.8, 0.05, 0.8, pal.white, Math.PI / 2, 0, 0);
}

/** A vendor marquee: four posts, a pyramid roof and a back panel. */
export function marquee(b, { pal, size = 3.2 }) {
  const h = 2.2;
  const roof = pal.crowd[Math.floor(Math.abs(size * 7) % pal.crowd.length)];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.cyl((sx * size) / 2, 0, (sz * size) / 2, 0.06, h, pal.white, 5);
  }
  b.cone(0, h, 0, size * 0.78, 1.1, roof, 4, Math.PI / 4);
  b.box(0, 0, -size / 2, size, h * 0.9, 0.08, pal.white);
  b.box(0, 0, 0, size * 0.7, 0.8, 0.7, pal.concrete);
}

/**
 * The timing tower: three floors with glass bands, a roof deck with a rail, a mast and a
 * little flag. Standing on (0, 0, 0) of the frame, the glass faces +Z.
 */
export function timingTower(b, { pal }) {
  const glass = '#4f7fa8';
  b.box(0, 0, 0, 4.6, 0.4, 4.6, pal.dark);
  for (let k = 0; k < 3; k++) {
    const y = 0.4 + k * 2.5;
    b.box(0, y, 0, 4.2 - k * 0.25, 2.5, 4.2 - k * 0.25, k % 2 ? pal.white : pal.concrete);
    // A band of windows on the front and the sides.
    const w = 4.2 - k * 0.25;
    b.box(0, y + 0.8, w / 2 - 0.02, w - 0.5, 0.95, 0.08, glass);
    for (const side of [-1, 1])
      b.box(side * (w / 2 - 0.02), y + 0.8, 0, 0.08, 0.95, w - 0.5, glass);
  }
  const top = 0.4 + 3 * 2.5;
  b.box(0, top, 0, 4.8, 0.25, 4.8, pal.accent);
  for (const [x, z, sx, sz] of [
    [0, 2.3, 4.8, 0.08],
    [0, -2.3, 4.8, 0.08],
    [2.3, 0, 0.08, 4.8],
    [-2.3, 0, 0.08, 4.8],
  ]) {
    b.box(x, top + 0.25, z, sx, 0.7, sz, pal.steel);
  }
  b.cyl(1.4, top + 0.25, -1.4, 0.07, 3.4, pal.steel, 5);
  b.box(1.4 + 0.45, top + 3.0, -1.4, 0.9, 0.5, 0.04, pal.red);
  b.box(-1.2, top + 0.25, 0.6, 1.4, 0.7, 0.9, pal.dark);
}
