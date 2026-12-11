// Street dressing, the drawing part (GB-177): turns the items of street-plan.js into instanced
// meshes. Everything small is made of a few unit shapes (box, cylinder, cone, ball, icosahedron)
// placed by matrices and coloured per instance, so the whole street furniture of a world costs a
// handful of draw calls. Local axes of an item: +z points out of the block (towards the road),
// +x runs along the side, y is up from the ground the item stands on.
import * as THREE from 'three';
import { makeMaterial } from '../materials.js';
import { createRng } from '../utils.js';
import { RUN_UNIT } from './street-plan.js';

// --- Part shortcuts: [shape, colour, x, y, z, sx, sy, sz, options] -------------------------
const part = (g, c, x, y, z, sx, sy, sz, o) => ({ g, c, x, y, z, sx, sy, sz, ...o });
/** A box centred at (x, y, z) with sides (w, h, d). */
const B = (c, x, y, z, w, h, d, o) => part('box', c, x, y, z, w, h, d, o);
/** A cylinder (axis up) centred at (x, y, z), radius r, height h. */
const C = (c, x, y, z, r, h, o) => part('cyl', c, x, y, z, r, h, r, o);
/** A cone (axis up) centred at (x, y, z), radius r, height h. */
const K = (c, x, y, z, r, h, o) => part('cone', c, x, y, z, r, h, r, o);
/** An ellipsoid centred at (x, y, z) with radii (rx, ry, rz). */
const E = (c, x, y, z, rx, ry, rz, o) => part('ico', c, x, y, z, rx, ry, rz, o);
/** A small ball, drawn smooth. */
const S = (c, x, y, z, r, o) => part('ball', c, x, y, z, r, r, r, o);
const LIT = { m: 'bulb' };
const HALF_PI = Math.PI / 2;

const TREE_GREENS = {
  town: ['#4f9a4a', '#6bb350', '#3f8a45', '#7cc05a', '#5aa655'],
  city: ['#5fa05a', '#78b062', '#4d8f57', '#6aa86a'],
  industrial: ['#6f9a5a', '#5d8a55', '#7a9f60'],
};
const FLOWERS = ['#ff6f91', '#ffd166', '#ffffff', '#b388ff', '#ff9a3c', '#ff4d6d', '#7ad7f0'];
const CAR_COLORS = [
  '#c0392b',
  '#2e6da4',
  '#e8c547',
  '#f2f2ee',
  '#3f8f5a',
  '#2b2f38',
  '#8e5aa8',
  '#e07b39',
  '#9aa3ad',
];
const CONTAINER_COLORS = ['#c0392b', '#2e6da4', '#e0a030', '#3f8f5a', '#8e5aa8', '#d96a2b'];
const BARREL_COLORS = ['#c0392b', '#2e6da4', '#e0a030', '#4f5560', '#3f8f5a'];

const pick = (list, rnd) => list[Math.floor(rnd() * list.length)];

// --- The parts of every item type ------------------------------------------------------------
const PARTS = {
  lamp(it, st, rnd) {
    if (st === 'town') {
      const iron = '#34302d';
      const basket = rnd() < 0.5;
      return [
        C(iron, 0, 0.15, 0, 0.13, 0.3),
        C(iron, 0, 1.4, 0, 0.05, 2.5),
        B(iron, 0, 2.66, 0, 0.36, 0.06, 0.36),
        B('#ffe3a0', 0, 2.92, 0, 0.3, 0.42, 0.3, LIT),
        K(iron, 0, 3.25, 0, 0.28, 0.24),
        B(iron, 0, 2.92, 0, 0.34, 0.45, 0.04),
        ...(basket
          ? [
              B(iron, 0.12, 2.05, 0, 0.26, 0.03, 0.03),
              C('#7a5230', 0.26, 2.0, 0, 0.12, 0.12),
              S(pick(FLOWERS, rnd), 0.24, 2.12, 0.04, 0.09),
              S(pick(FLOWERS, rnd), 0.3, 2.1, -0.05, 0.08),
              S('#4f9a4a', 0.26, 2.08, 0.0, 0.1),
            ]
          : []),
      ];
    }
    if (st === 'city') {
      return [
        C('#3c4048', 0, 0.12, 0, 0.13, 0.24),
        C('#5b616b', 0, 2.1, 0, 0.06, 4.0),
        B('#5b616b', 0, 4.08, 0.5, 0.07, 0.07, 1.0),
        B('#3c4048', 0, 4.02, 0.98, 0.34, 0.1, 0.62),
        B('#fff1b8', 0, 3.95, 0.98, 0.26, 0.03, 0.5, LIT),
      ];
    }
    return [
      C('#d9a82a', 0, 0.2, 0, 0.14, 0.4),
      C('#4b5059', 0, 3.1, 0, 0.09, 6.0),
      B('#4b5059', 0, 6.05, 0, 1.7, 0.1, 0.1),
      B('#3a3f47', -0.62, 5.88, 0.18, 0.55, 0.34, 0.32, { rx: 0.3 }),
      B('#3a3f47', 0.62, 5.88, 0.18, 0.55, 0.34, 0.32, { rx: 0.3 }),
      B('#fff7d0', -0.62, 5.8, 0.36, 0.45, 0.24, 0.03, { rx: 0.3, ...LIT }),
      B('#fff7d0', 0.62, 5.8, 0.36, 0.45, 0.24, 0.03, { rx: 0.3, ...LIT }),
    ];
  },
  tree(it, st, rnd) {
    const greens = TREE_GREENS[st];
    const h = 1.4 + rnd() * 0.5;
    const out = [C(st === 'city' ? '#5b4636' : '#6b4a32', 0, h / 2, 0, 0.12, h)];
    if (it.lift === 0.14) out.push(B('#4a4038', 0, 0.015, 0, 1.1, 0.03, 1.1)); // tree pit
    const g1 = pick(greens, rnd);
    if (st === 'town' && rnd() < 0.3) {
      const dark = '#2f7d4a';
      out.push(
        K(dark, 0, h + 0.55, 0, 1.0, 1.4),
        K('#38904f', 0, h + 1.3, 0, 0.78, 1.2),
        K(dark, 0, h + 2.0, 0, 0.5, 1.0),
      );
    } else if (rnd() < 0.08) {
      out.push(
        E('#e0a040', 0, h + 0.9, 0, 1.05, 0.95, 1.05),
        E('#d9742f', 0.5, h + 0.5, 0.2, 0.7, 0.65, 0.7),
      );
    } else {
      out.push(
        E(g1, 0, h + 0.95, 0, 1.05, 0.95, 1.05),
        E(pick(greens, rnd), 0.55, h + 0.5, 0.25, 0.7, 0.62, 0.7),
        E(pick(greens, rnd), -0.45, h + 0.7, -0.35, 0.66, 0.6, 0.66),
      );
    }
    return out;
  },
  bench(it, st) {
    const wood = st === 'industrial' ? '#6c7a86' : st === 'city' ? '#4d6f8a' : '#9b6a3f';
    return [
      B(wood, 0, 0.45, 0.02, 1.5, 0.07, 0.26),
      B(wood, 0, 0.5, 0.2, 1.5, 0.07, 0.07), // seat slats
      B(wood, 0, 0.78, -0.2, 1.5, 0.14, 0.05),
      B(wood, 0, 0.98, -0.2, 1.5, 0.14, 0.05),
      B('#33363c', -0.65, 0.22, 0, 0.07, 0.44, 0.5),
      B('#33363c', 0.65, 0.22, 0, 0.07, 0.44, 0.5),
      B('#33363c', -0.65, 0.7, -0.2, 0.07, 0.5, 0.07),
      B('#33363c', 0.65, 0.7, -0.2, 0.07, 0.5, 0.07),
    ];
  },
  bin(it, st, rnd) {
    const c = st === 'town' ? '#7a5230' : pick(['#4a7a52', '#5a5f68', '#35618a'], rnd);
    return [
      C(c, 0, 0.38, 0, 0.26, 0.76),
      C('#2c2f36', 0, 0.79, 0, 0.29, 0.07),
      C('#2c2f36', 0, 0.4, 0, 0.275, 0.08),
    ];
  },
  mailbox(it, st, rnd) {
    const c = pick(['#3a6cc0', '#c0392b', '#e8c547'], rnd);
    return [
      B('#5b4636', 0, 0.55, 0, 0.09, 1.1, 0.09),
      B(c, 0, 1.2, 0, 0.36, 0.26, 0.24),
      C(c, 0, 1.33, 0, 0.12, 0.36, { rz: HALF_PI }),
      B('#f2f2ee', 0.19, 1.2, 0.04, 0.02, 0.12, 0.06),
    ];
  },
  hydrant() {
    return [
      C('#c0392b', 0, 0.28, 0, 0.15, 0.56),
      S('#c0392b', 0, 0.58, 0, 0.17),
      C('#a82f24', 0, 0.5, 0, 0.19, 0.06),
      C('#e8e8e0', 0.2, 0.36, 0, 0.06, 0.1, { rz: HALF_PI }),
      C('#e8e8e0', -0.2, 0.36, 0, 0.06, 0.1, { rz: HALF_PI }),
      C('#e8e8e0', 0, 0.36, 0.2, 0.06, 0.1, { rx: HALF_PI }),
    ];
  },
  planter(it, st, rnd) {
    const out = [
      B(st === 'industrial' ? '#8a8f98' : '#b4a898', 0, 0.22, 0, 1.4, 0.44, 0.66),
      B('#4a3426', 0, 0.45, 0, 1.28, 0.04, 0.54),
    ];
    for (let i = -1; i <= 1; i++)
      out.push(
        E(pick(TREE_GREENS.city, rnd), i * 0.42, 0.68, (rnd() - 0.5) * 0.15, 0.3, 0.26, 0.3),
      );
    for (let i = 0; i < 4; i++)
      out.push(S(pick(FLOWERS, rnd), (rnd() - 0.5) * 1.1, 0.82, (rnd() - 0.5) * 0.4, 0.08));
    return out;
  },
  busStop() {
    return [
      B('#3d6f9e', 0, 2.42, -0.05, 3.0, 0.1, 1.2),
      C('#4b5059', -1.4, 1.2, -0.45, 0.04, 2.4),
      C('#4b5059', 1.4, 1.2, -0.45, 0.04, 2.4),
      B('#a9d3e0', 0, 1.3, -0.5, 2.8, 1.8, 0.04),
      B('#4b5059', 0, 0.46, -0.1, 2.2, 0.07, 0.4),
      B('#33363c', -0.9, 0.22, -0.1, 0.06, 0.44, 0.34),
      B('#33363c', 0.9, 0.22, -0.1, 0.06, 0.44, 0.34),
      C('#4b5059', 1.7, 1.3, 0.3, 0.035, 2.6),
      B('#e8c547', 1.7, 2.45, 0.3, 0.5, 0.36, 0.05),
    ];
  },
  trafficLight() {
    // Two heads, one for each road of the corner (the item faces the corner diagonal).
    const head = (a) => {
      const dx = Math.sin(a);
      const dz = Math.cos(a);
      return [
        B('#2c2f36', dx * 0.2, 3.1, dz * 0.2, 0.34, 0.98, 0.3, { ry: a }),
        S('#ff4a3d', dx * 0.36, 3.4, dz * 0.36, 0.1, LIT),
        S('#6b5a1f', dx * 0.36, 3.1, dz * 0.36, 0.1),
        S('#1f5a33', dx * 0.36, 2.8, dz * 0.36, 0.1),
      ];
    };
    return [C('#4b5059', 0, 1.7, 0, 0.06, 3.4), ...head(-0.78), ...head(0.78)];
  },
  signPole(it, st, rnd) {
    if (st === 'town') {
      return [
        B('#6b4a32', 0, 1.3, 0, 0.12, 2.6, 0.12),
        B('#a37a4c', 0.25, 2.35, 0.08, 0.9, 0.22, 0.05, { rz: 0.04 }),
        B('#8c6a3f', -0.25, 2.0, 0.08, 0.9, 0.22, 0.05, { rz: -0.04 }),
      ];
    }
    const plate = pick(['#2f7d4f', '#2d5fa8'], rnd);
    return [
      C('#5b616b', 0, 1.4, 0, 0.04, 2.8),
      B(plate, 0, 2.75, 0, 0.9, 0.24, 0.05, { ry: 0.5 }),
      B('#f2f2ee', 0, 2.75, 0.01, 0.74, 0.05, 0.05, { ry: 0.5 }),
    ];
  },
  flowerBed(it, st, rnd) {
    const out = [
      B('#6b4a32', 0, 0.09, 0, 1.6, 0.18, 0.9),
      B('#4f3624', 0, 0.185, 0, 1.46, 0.02, 0.76),
    ];
    const c1 = pick(FLOWERS, rnd);
    const c2 = pick(FLOWERS, rnd);
    for (let i = 0; i < 12; i++) {
      out.push(
        S(i % 2 ? c1 : c2, (rnd() - 0.5) * 1.35, 0.3 + rnd() * 0.08, (rnd() - 0.5) * 0.65, 0.1),
      );
      out.push(S('#4f9a4a', (rnd() - 0.5) * 1.35, 0.24, (rnd() - 0.5) * 0.65, 0.08));
    }
    return out;
  },
  bush(it, st, rnd) {
    const g = pick(TREE_GREENS[st], rnd);
    return [
      E(g, 0, 0.35, 0, 0.55, 0.42, 0.55),
      E(pick(TREE_GREENS[st], rnd), 0.3, 0.3, 0.15, 0.38, 0.3, 0.38),
    ];
  },
  well() {
    return [
      C('#a7a39a', 0, 0.35, 0, 0.62, 0.7),
      C('#2f6f8f', 0, 0.62, 0, 0.5, 0.05),
      B('#6b4a32', -0.55, 1.15, 0, 0.1, 1.6, 0.1),
      B('#6b4a32', 0.55, 1.15, 0, 0.1, 1.6, 0.1),
      B('#a8473a', 0, 2.05, 0.28, 1.5, 0.08, 0.7, { rx: -0.5 }),
      B('#a8473a', 0, 2.05, -0.28, 1.5, 0.08, 0.7, { rx: 0.5 }),
      B('#6b4a32', 0, 1.7, 0, 1.2, 0.06, 0.06),
      C('#7a5230', 0.2, 1.4, 0, 0.12, 0.16),
    ];
  },
  picnic() {
    const wood = '#9b6a3f';
    return [
      B(wood, 0, 0.72, 0, 1.8, 0.07, 0.8),
      B(wood, 0, 0.42, 0.62, 1.8, 0.07, 0.28),
      B(wood, 0, 0.42, -0.62, 1.8, 0.07, 0.28),
      B('#6e4a2b', -0.6, 0.36, 0, 0.08, 0.72, 1.2, { rz: 0.2 }),
      B('#6e4a2b', 0.6, 0.36, 0, 0.08, 0.72, 1.2, { rz: -0.2 }),
      B('#f2f2ee', 0.3, 0.77, 0.1, 0.5, 0.02, 0.5),
      S('#d94a3a', -0.3, 0.84, 0, 0.1),
    ];
  },
  fountain(it, st) {
    const stone = st === 'town' ? '#b5ac9a' : '#aeb4bc';
    return [
      C(stone, 0, 0.2, 0, 1.4, 0.4),
      C('#6bb8d8', 0, 0.38, 0, 1.2, 0.06),
      C(stone, 0, 0.7, 0, 0.22, 1.0),
      C(stone, 0, 1.3, 0, 0.55, 0.12),
      C('#6bb8d8', 0, 1.38, 0, 0.45, 0.04),
      S('#d6f1fb', 0, 1.65, 0, 0.14),
    ];
  },
  container(it, st, rnd) {
    const dark = '#2c2f36';
    const one = (y, c) => {
      const out = [B(c, 0, y + 1.3, 0, 2.4, 2.6, 6.0), B(dark, 0, y + 1.3, 3.0, 2.2, 2.4, 0.05)];
      for (let i = -2; i <= 2; i++) out.push(B(shade(c), 0, y + 1.3, i * 1.1, 2.46, 2.3, 0.1));
      out.push(
        B('#d8d8d0', -1.0, y + 1.3, 3.03, 0.05, 2.2, 0.03),
        B('#d8d8d0', 1.0, y + 1.3, 3.03, 0.05, 2.2, 0.03),
      );
      return out;
    };
    const first = pick(CONTAINER_COLORS, rnd);
    return it.stacked
      ? [...one(0, first), ...one(2.6, pick(CONTAINER_COLORS, rnd))]
      : one(0, first);
  },
  shed(it, st, rnd) {
    const wall = pick(['#b98a56', '#a7794a', '#c9a06a'], rnd);
    return [
      B(wall, 0, 0.7, 0, 1.8, 1.4, 1.4),
      B('#8a3f35', 0, 1.62, 0.36, 2.0, 0.08, 0.95, { rx: -0.45 }),
      B('#8a3f35', 0, 1.62, -0.36, 2.0, 0.08, 0.95, { rx: 0.45 }),
      B('#5b3d24', 0, 0.55, 0.71, 0.6, 1.1, 0.04),
      B('#a9d3e0', 0.62, 0.9, 0.71, 0.4, 0.4, 0.04),
      B('#6b4a32', 0.62, 0.9, 0.725, 0.46, 0.05, 0.02),
    ];
  },
  hay() {
    return [
      C('#d9b44a', 0, 0.42, 0, 0.5, 0.84, { rx: HALF_PI }),
      C('#c29a3a', 0, 0.42, 0.2, 0.505, 0.04, { rx: HALF_PI }),
      C('#c29a3a', 0, 0.42, -0.2, 0.505, 0.04, { rx: HALF_PI }),
    ];
  },
  newsstand(it, st, rnd) {
    const c = pick(['#c0392b', '#2e6da4', '#3f8f5a'], rnd);
    return [
      B('#4b5059', 0, 0.55, -0.1, 1.5, 1.1, 0.9),
      B('#d8d8d0', 0, 1.18, -0.1, 1.6, 0.1, 1.0),
      B(c, 0, 1.75, 0.15, 1.7, 0.08, 0.9, { rx: -0.3 }),
      B('#33363c', -0.8, 1.2, 0.5, 0.05, 1.3, 0.05),
      B('#33363c', 0.8, 1.2, 0.5, 0.05, 1.3, 0.05),
      B('#f2f2ee', -0.4, 0.95, 0.38, 0.35, 0.3, 0.03),
      B('#e8c547', 0.1, 0.95, 0.38, 0.35, 0.3, 0.03),
      B('#d94a3a', 0.55, 0.95, 0.38, 0.3, 0.3, 0.03),
    ];
  },
  bikeRack() {
    const out = [];
    for (let i = -2; i <= 2; i++) {
      out.push(
        B('#5b616b', i * 0.4, 0.4, 0, 0.05, 0.8, 0.05),
        B('#5b616b', i * 0.4, 0.8, 0, 0.4, 0.05, 0.05),
      );
    }
    return out;
  },
  forklift(it, st, rnd) {
    const c = pick(['#f2c230', '#e0792b'], rnd);
    return [
      B(c, 0, 0.55, -0.2, 1.0, 0.7, 1.4),
      B('#2c2f36', 0, 1.0, -0.4, 0.95, 0.06, 0.8),
      B('#2c2f36', -0.46, 1.5, -0.4, 0.05, 1.0, 0.05),
      B('#2c2f36', 0.46, 1.5, -0.4, 0.05, 1.0, 0.05),
      B('#2c2f36', 0, 1.1, 0.2, 0.9, 0.05, 0.05),
      B('#5b616b', 0, 0.9, 0.62, 0.12, 1.5, 0.1),
      B('#33363c', -0.3, 0.12, 0.85, 0.1, 0.12, 0.9),
      B('#33363c', 0.3, 0.12, 0.85, 0.1, 0.12, 0.9),
      B('#1c1d22', -0.5, 0.25, -0.5, 0.14, 0.5, 0.5),
      B('#1c1d22', 0.5, 0.25, -0.5, 0.14, 0.5, 0.5),
      B('#1c1d22', -0.5, 0.2, 0.3, 0.14, 0.4, 0.4),
      B('#1c1d22', 0.5, 0.2, 0.3, 0.14, 0.4, 0.4),
    ];
  },
  dumpster(it, st, rnd) {
    const c = pick(['#3f8f5a', '#2e6da4', '#6b7280'], rnd);
    return [
      B(c, 0, 0.55, 0, 1.8, 1.0, 1.1),
      B(shade(c), 0, 1.1, 0, 1.9, 0.1, 1.2, { rx: 0.0 }),
      B('#2c2f36', -0.8, 0.12, 0.45, 0.14, 0.2, 0.14),
      B('#2c2f36', 0.8, 0.12, 0.45, 0.14, 0.2, 0.14),
      B('#2c2f36', 0.8, 0.12, -0.45, 0.14, 0.2, 0.14),
      B('#2c2f36', -0.8, 0.12, -0.45, 0.14, 0.2, 0.14),
    ];
  },
  manhole() {
    return [C('#2c2f36', 0, 0.01, 0, 0.46, 0.03), C('#5a5f68', 0, 0.02, 0, 0.36, 0.02)];
  },
  pallet(it, st, rnd) {
    const out = [
      B('#b98a56', 0, 0.07, 0, 1.2, 0.14, 1.0),
      B('#a37645', 0, 0.15, 0, 1.2, 0.03, 1.0),
    ];
    const crate = pick(['#c8a165', '#b58a52', '#9a8f7a'], rnd);
    const n = 1 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      out.push(
        B(
          i % 2 ? crate : '#d2b07a',
          (i % 2 ? 0.15 : -0.1) * 1,
          0.18 + 0.28 + i * 0.56,
          0,
          0.9,
          0.55,
          0.8,
        ),
      );
    }
    return out;
  },
  barrels(it, st, rnd) {
    const spots = [
      [0, 0],
      [0.55, 0.2],
      [-0.2, 0.58],
    ];
    const out = [];
    for (const [x, z] of spots) {
      const c = pick(BARREL_COLORS, rnd);
      out.push(
        C(c, x, 0.45, z, 0.3, 0.9),
        C(shade(c), x, 0.2, z, 0.31, 0.05),
        C(shade(c), x, 0.7, z, 0.31, 0.05),
        C('#2c2f36', x, 0.91, z, 0.27, 0.03),
      );
    }
    return out;
  },
  pipe(it, st, rnd) {
    const c = rnd() < 0.5 ? '#d6a73a' : '#8c939c';
    return [
      C(c, 0, 0.62, 0, 0.24, 5.2, { rz: HALF_PI }),
      C('#4b5059', -1.6, 0.62, 0, 0.29, 0.14, { rz: HALF_PI }),
      C('#4b5059', 1.6, 0.62, 0, 0.29, 0.14, { rz: HALF_PI }),
      B('#4b5059', -2.0, 0.28, 0, 0.12, 0.56, 0.5),
      B('#4b5059', 2.0, 0.28, 0, 0.12, 0.56, 0.5),
      C(c, 2.6, 0.62, 0, 0.24, 0.5, { rz: HALF_PI }),
      C(c, -2.55, 1.05, 0, 0.2, 0.9),
    ];
  },
  tank() {
    return [
      C('#b9bfc7', 0, 1.35, 0, 1.4, 2.7),
      E('#c6ccd4', 0, 2.7, 0, 1.4, 0.55, 1.4),
      C('#8a8f98', 0, 0.8, 0, 1.43, 0.12),
      C('#8a8f98', 0, 1.9, 0, 1.43, 0.12),
      B('#4b5059', 1.35, 1.4, 0, 0.1, 2.8, 0.35),
      C('#d9a82a', 0, 3.3, 0, 0.1, 0.5),
    ];
  },
  barrier() {
    const out = [
      B('#33363c', -0.8, 0.2, 0, 0.1, 0.4, 0.3),
      B('#33363c', 0.8, 0.2, 0, 0.1, 0.4, 0.3),
    ];
    for (let i = 0; i < 6; i++) {
      out.push(B(i % 2 ? '#2c2f36' : '#f2c230', -0.83 + i * 0.33, 0.62, 0, 0.34, 0.3, 0.1));
      out.push(B(i % 2 ? '#f2c230' : '#2c2f36', -0.83 + i * 0.33, 0.32, 0, 0.34, 0.3, 0.1));
    }
    return out;
  },
  car(it, st, rnd) {
    const c = pick(CAR_COLORS, rnd);
    const glass = '#26303c';
    return [
      B(c, 0, 0.58, 0, 1.7, 0.5, 3.9),
      B(c, 0, 1.05, -0.15, 1.5, 0.46, 2.1),
      B(glass, 0, 1.07, -0.15, 1.54, 0.3, 1.62),
      B(glass, 0, 1.07, -0.15, 1.3, 0.3, 2.14),
      B('#33363c', 0, 0.4, 1.9, 1.7, 0.2, 0.12),
      B('#33363c', 0, 0.4, -1.9, 1.7, 0.2, 0.12),
      B('#fff4c0', 0.6, 0.62, 1.96, 0.3, 0.14, 0.05, LIT),
      B('#fff4c0', -0.6, 0.62, 1.96, 0.3, 0.14, 0.05, LIT),
      B('#d83a2e', 0.6, 0.62, -1.96, 0.3, 0.12, 0.05),
      B('#d83a2e', -0.6, 0.62, -1.96, 0.3, 0.12, 0.05),
      ...[
        [-0.86, 1.2],
        [0.86, 1.2],
        [-0.86, -1.2],
        [0.86, -1.2],
      ].flatMap(([x, z]) => [
        C('#1c1d22', x, 0.32, z, 0.32, 0.24, { rz: HALF_PI }),
        C('#aab0b8', x + Math.sign(x) * 0.05, 0.32, z, 0.17, 0.24, { rz: HALF_PI }),
      ]),
    ];
  },
};

/** A darker shade of a '#rrggbb' colour (container ribs, barrel rings). */
function shade(hex) {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = (v) => Math.max(0, Math.round(v * 0.72));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => f(v).toString(16).padStart(2, '0')).join('')}`;
}

/** The parts of a hedge, picket fence or chain link section (along local x). */
const RUN_PARTS = {
  hedge(run, st, rnd) {
    const g = pick(TREE_GREENS[st], rnd);
    return [
      B(g, 0, 0.32, 0, RUN_UNIT - 0.04, 0.64, 0.62),
      C(g, 0, 0.64, 0, 0.31, RUN_UNIT - 0.04, { rz: HALF_PI }),
    ];
  },
  picket() {
    const out = [
      B('#f2eee4', 0, 0.28, 0, RUN_UNIT, 0.06, 0.05),
      B('#f2eee4', 0, 0.62, 0, RUN_UNIT, 0.06, 0.05),
      B('#e6e0d0', -RUN_UNIT / 2, 0.5, 0, 0.1, 1.0, 0.1),
    ];
    for (let i = 0; i < 6; i++)
      out.push(B('#f7f4ec', -0.92 + i * 0.37, 0.42, 0.03, 0.08, 0.84, 0.03));
    return out;
  },
  chain() {
    return [
      C('#7d848c', -RUN_UNIT / 2, 0.85, 0, 0.045, 1.7),
      B('#7d848c', 0, 1.68, 0, RUN_UNIT, 0.05, 0.05),
      B('#7d848c', 0, 0.06, 0, RUN_UNIT, 0.04, 0.04),
    ];
  },
};

// --- Textures of the ground (small canvases, drawn once, tinted by the instance colour) -----
function canvasTexture(size, paint) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  paint(ctx, size, createRng(4711));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

const TEXTURES = {
  /** Cobbles: rows of rounded stones in warm greys and browns, dark joints. */
  cobble: (ctx, size, rnd) => {
    ctx.fillStyle = '#4e4034';
    ctx.fillRect(0, 0, size, size);
    const rows = 34;
    const row = size / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(rnd() * row);
      while (x < size) {
        const w = row * (0.9 + rnd() * 0.55);
        ctx.fillStyle = hsl(26 + rnd() * 22, 12 + rnd() * 16, 46 + rnd() * 26);
        ctx.beginPath();
        ctx.roundRect(x + 2.5, r * row + 2.5, w - 5, row - 5, row * 0.3);
        ctx.fill();
        x += w;
      }
    }
  },
  /** Paving slabs: light squares with dark seams, a few stained. */
  paving: (ctx, size, rnd) => {
    ctx.fillStyle = '#6a7079';
    ctx.fillRect(0, 0, size, size);
    const n = 8;
    const s = size / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = hsl(215, 5 + rnd() * 6, 66 + rnd() * 14);
        ctx.fillRect(i * s + 4, j * s + 4, s - 8, s - 8);
      }
    }
  },
  /** Plaza tiles: a checkerboard of two greys with a dark seam. */
  plaza: (ctx, size) => {
    const n = 10;
    const s = size / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        ctx.fillStyle = (i + j) % 2 ? '#aab0b8' : '#8f969f';
        ctx.fillRect(i * s, j * s, s, s);
      }
    }
    ctx.strokeStyle = '#6a7079';
    ctx.lineWidth = 4;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo(i * s, 0);
      ctx.lineTo(i * s, size);
      ctx.moveTo(0, i * s);
      ctx.lineTo(size, i * s);
      ctx.stroke();
    }
  },
  /** Concrete: grey with big joints, stains and cracks. */
  concrete: (ctx, size, rnd) => {
    ctx.fillStyle = '#8b9098';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '30,34,42' : '215,219,225'},${0.08 + rnd() * 0.12})`;
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, 5 + rnd() * 26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#4d525b';
    ctx.lineWidth = 6;
    const n = 3;
    for (let i = 0; i <= n; i++) {
      ctx.beginPath();
      ctx.moveTo((i * size) / n, 0);
      ctx.lineTo((i * size) / n, size);
      ctx.moveTo(0, (i * size) / n);
      ctx.lineTo(size, (i * size) / n);
      ctx.stroke();
    }
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      let x = rnd() * size;
      let y = rnd() * size;
      ctx.moveTo(x, y);
      for (let k = 0; k < 5; k++) ctx.lineTo((x += (rnd() - 0.5) * 60), (y += (rnd() - 0.5) * 60));
      ctx.stroke();
    }
  },
  /** Grass: two greens in mowing stripes with lighter and darker blades. */
  grass: (ctx, size, rnd) => {
    const n = 6;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = i % 2 ? '#74c05c' : '#5fa84a';
      ctx.fillRect((i * size) / n, 0, size / n, size);
    }
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = rnd() < 0.5 ? 'rgba(30,100,45,0.3)' : 'rgba(190,235,120,0.35)';
      ctx.fillRect(rnd() * size, rnd() * size, 3, 8 + rnd() * 8);
    }
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = rnd() < 0.5 ? '#ffffff' : '#ffe066';
      ctx.beginPath();
      ctx.arc(rnd() * size, rnd() * size, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  },
  /** Chain link: a diamond lattice on a transparent canvas (alpha test). */
  wire: (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(size, size);
    ctx.moveTo(size, 0);
    ctx.lineTo(0, size);
    ctx.stroke();
  },
};

const PAVEMENT_OF_STYLE = { town: 'cobble', city: 'paving', industrial: 'concrete' };
const YARD_TEXTURE_OF_SURFACE = { lawn: 'grass', park: 'grass', plaza: 'plaza', pad: 'concrete' };
const CURB_COLOR = { town: '#d9cdb8', city: '#d4d8de', industrial: '#a9afb8' };

/**
 * A drawer for one world. `add(item)`, `addRun(run)`, `addBlock(block, surface)` and `addCar(car)`
 * collect; `finish()` builds the meshes into `root`; `dispose()` frees what was made here.
 */
export function createStreetDrawer({ style, visualStyle, root, y }) {
  const own = [];
  const mine = (o) => (own.push(o), o);
  const geos = {
    box: mine(new THREE.BoxGeometry(1, 1, 1)),
    cyl: mine(new THREE.CylinderGeometry(1, 1, 1, 10)),
    cone: mine(new THREE.ConeGeometry(1, 1, 8)),
    ball: mine(new THREE.SphereGeometry(1, 8, 6)),
    ico: mine(new THREE.IcosahedronGeometry(1, 0)),
  };
  const mats = {
    tint: mine(makeMaterial(visualStyle, { color: '#ffffff' })),
    bulb: mine(new THREE.MeshBasicMaterial({ color: '#ffffff' })),
  };
  const buckets = new Map(); // 'shape|material' -> { matrices: [], colors: [] }
  const tmp = new THREE.Object3D();
  const base = new THREE.Matrix4();
  const colour = new THREE.Color();

  const bucketOf = (g, m) => {
    const key = `${g}|${m}`;
    if (!buckets.has(key)) buckets.set(key, { g, m, matrices: [], colors: [] });
    return buckets.get(key);
  };
  const addParts = (basis, parts) => {
    for (const p of parts) {
      const b = bucketOf(p.g, p.m ?? 'tint');
      tmp.position.set(p.x, p.y, p.z);
      tmp.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
      tmp.scale.set(p.sx, p.sy, p.sz);
      tmp.updateMatrix();
      b.matrices.push(new THREE.Matrix4().multiplyMatrices(basis, tmp.matrix));
      b.colors.push(p.c);
    }
  };
  const basisOf = (x, yy, z, yaw, s = 1) => {
    tmp.position.set(x, yy, z);
    tmp.rotation.set(0, yaw, 0);
    tmp.scale.setScalar(s);
    tmp.updateMatrix();
    return base.copy(tmp.matrix).clone();
  };

  // Flat surfaces (pavement, lawn, plaza, pad): one textured plane per block.
  const planeGeo = mine(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const planes = new Map(); // texture name -> { matrices, colors }
  const planeList = (name) => {
    if (!planes.has(name)) planes.set(name, { matrices: [], colors: [] });
    return planes.get(name);
  };
  const curbs = { matrices: [] };
  const wires = [];

  return {
    /** The ground of a block: curb, pavement, and the surface of its inside. */
    addBlock(block, surface, rnd) {
      // The curb: a raised strip along the four sides of the block.
      for (const [dx, dz, w, d] of [
        [0, 6.775, 14, 0.45],
        [0, -6.775, 14, 0.45],
        [6.775, 0, 0.45, 13.1],
        [-6.775, 0, 0.45, 13.1],
      ]) {
        tmp.position.set(block.x + dx, y + 0.06, block.z + dz);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.set(w, 0.2, d);
        tmp.updateMatrix();
        curbs.matrices.push(tmp.matrix.clone());
      }
      const tint = 0.94 + rnd() * 0.1;
      const lay = (name, size, lift) => {
        tmp.position.set(block.x, y + lift, block.z);
        tmp.scale.set(size, 1, size);
        tmp.updateMatrix();
        const list = planeList(name);
        list.matrices.push(tmp.matrix.clone());
        list.colors.push(colour.setRGB(tint, tint, tint).clone());
      };
      lay(PAVEMENT_OF_STYLE[style], 14, 0.14);
      lay(
        YARD_TEXTURE_OF_SURFACE[surface],
        11,
        surface === 'lawn' || surface === 'park' ? 0.17 : 0.145,
      );
    },
    add(item) {
      const rnd = createRng(item.v);
      const make = PARTS[item.type];
      addParts(
        basisOf(item.x, y + item.lift, item.z, item.yaw, item.s ?? 1),
        make(item, style, rnd),
      );
    },
    addRun(run) {
      const rnd = createRng(run.v);
      const yaw = run.alongX ? 0 : HALF_PI;
      const lift = run.kind === 'chain' ? 0.145 : 0.17;
      addParts(basisOf(run.x, y + lift, run.z, yaw), RUN_PARTS[run.kind](run, style, rnd));
      if (run.kind === 'chain') {
        tmp.position.set(run.x, y + lift + 0.88, run.z);
        tmp.rotation.set(0, yaw, 0);
        tmp.scale.set(1, 1, 1);
        tmp.updateMatrix();
        wires.push(tmp.matrix.clone());
      }
    },
    /** Road markings and other flat things in plain white or colour: [x, z, w, d, colour]. */
    addFlat(list, lift = 0.085, thick = 0.04) {
      for (const [x, z, w, d, c] of list) {
        const b = bucketOf('box', 'tint');
        tmp.position.set(x, y + lift, z);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.set(w, thick, d);
        tmp.updateMatrix();
        b.matrices.push(tmp.matrix.clone());
        b.colors.push(c);
      }
    },
    finish() {
      for (const b of buckets.values()) {
        const mesh = mine(new THREE.InstancedMesh(geos[b.g], mats[b.m], b.matrices.length));
        b.matrices.forEach((mx, i) => {
          mesh.setMatrixAt(i, mx);
          mesh.setColorAt(i, colour.set(b.colors[i]));
        });
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.castShadow = b.g === 'ico' && b.m === 'tint';
        mesh.receiveShadow = b.m === 'tint';
        mesh.computeBoundingSphere();
        mesh.userData.noOutline = true;
        root.add(mesh);
      }
      // Curbs, one colour for the whole world.
      if (curbs.matrices.length) {
        const mat = mine(makeMaterial(visualStyle, { color: CURB_COLOR[style] }));
        const mesh = mine(new THREE.InstancedMesh(geos.box, mat, curbs.matrices.length));
        curbs.matrices.forEach((mx, i) => mesh.setMatrixAt(i, mx));
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        root.add(mesh);
      }
      for (const [name, list] of planes) {
        const texture = mine(canvasTexture(1024, TEXTURES[name]) ?? new THREE.Texture());
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        const mat = mine(
          makeMaterial(visualStyle, { color: '#ffffff', map: texture.image ? texture : null }),
        );
        if (!texture.image)
          mat.color.set(name === 'grass' || name === 'lawn' ? '#69b552' : '#9aa0a8');
        const mesh = mine(new THREE.InstancedMesh(planeGeo, mat, list.matrices.length));
        list.matrices.forEach((mx, i) => {
          mesh.setMatrixAt(i, mx);
          mesh.setColorAt(i, list.colors[i]);
        });
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        root.add(mesh);
      }
      if (wires.length) {
        const wire = canvasTexture(64, TEXTURES.wire);
        const mat = mine(
          new THREE.MeshBasicMaterial({
            color: '#b9c1c9',
            map: wire,
            alphaTest: 0.5,
            side: THREE.DoubleSide,
          }),
        );
        if (wire) {
          mine(wire);
          wire.wrapS = wire.wrapT = THREE.RepeatWrapping;
          wire.repeat.set(RUN_UNIT / 0.22, 1.4 / 0.22);
        }
        const geo = mine(new THREE.PlaneGeometry(RUN_UNIT - 0.06, 1.4));
        const mesh = mine(new THREE.InstancedMesh(geo, mat, wires.length));
        wires.forEach((mx, i) => mesh.setMatrixAt(i, mx));
        mesh.computeBoundingSphere();
        root.add(mesh);
      }
    },
    dispose() {
      for (const o of own) o.dispose?.();
    },
  };
}

/** Textures names, for the tests. */
export const SURFACES = Object.keys(YARD_TEXTURE_OF_SURFACE);
