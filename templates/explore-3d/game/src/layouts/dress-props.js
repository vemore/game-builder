// Small scenery pieces shared by the island and plain dresses (GB-177): each builder draws one
// object into a merger (see dress-kit.js) and returns the merged geometry, or { lit, glow } for
// objects with a glowing part. Sizes are world units: the hero is about 2 tall and 1 wide.
import * as THREE from 'three';
import { U, createMerger, jitterColor } from './dress-kit.js';

const TAU = Math.PI * 2;

/** Build a geometry with `draw(merger)`. */
export const build = (draw) => {
  const m = createMerger();
  draw(m);
  return m.build();
};
/** Build a lit and a glowing geometry: `draw(lit, glow)`. */
export const buildBoth = (draw) => {
  const lit = createMerger();
  const glow = createMerger();
  draw(lit, glow);
  return { lit: lit.build(), glow: glow.build() };
};

// --- Plants ------------------------------------------------------------------------------------

/** A tuft of grass: thin blades leaning out. */
export function tuft(rng, base = '#4f9d4a', height = 0.7) {
  return build((m) => {
    const n = 6 + Math.floor(rng() * 4);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const d = rng() * 0.1;
      const len = height * (0.55 + rng() * 0.7);
      m.limb(
        jitterColor(base, rng, 0.14),
        Math.cos(a) * d,
        0,
        Math.sin(a) * d,
        len,
        0.065,
        a,
        0.2 + rng() * 0.45,
      );
    }
  });
}

/** A flower: stem, two leaves, five petals around a yellow heart. */
export function flower(rng, bloom, height = 0.6, stem = '#3f8f3f') {
  return build((m) => {
    const h = height * (0.8 + rng() * 0.4);
    m.cyl(stem, 0, 0, 0, 0.022, h);
    m.limb(stem, 0, h * 0.25, 0, 0.28, 0.07, rng() * TAU, 0.9);
    m.limb(stem, 0, h * 0.15, 0, 0.24, 0.06, rng() * TAU, 0.9);
    const petal = jitterColor(bloom, rng, 0.05);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      m.ball(petal, Math.cos(a) * 0.1, h, Math.sin(a) * 0.1, 0.085, 0.045, 0.085, 'ico');
    }
    m.ball('#ffd23f', 0, h + 0.02, 0, 0.07, 0.06, 0.07, 'ico');
  });
}

/** A mushroom (or two): stem, cap, white spots. */
export function mushroom(rng, cap = '#d8382f', spots = true) {
  return build((m) => {
    const count = 1 + Math.floor(rng() * 2.4);
    for (let i = 0; i < count; i++) {
      const x = i === 0 ? 0 : (rng() - 0.5) * 0.4;
      const z = i === 0 ? 0 : (rng() - 0.5) * 0.4;
      const s = i === 0 ? 1 : 0.6;
      m.cyl('#efe6d2', x, 0, z, 0.075 * s, 0.24 * s);
      m.ball(cap, x, 0.25 * s, z, 0.2 * s, 0.13 * s, 0.2 * s, 'ballRound');
      if (spots) {
        for (let k = 0; k < 3; k++) {
          const a = rng() * TAU;
          m.ball(
            '#fff6e0',
            x + Math.cos(a) * 0.1 * s,
            0.31 * s,
            z + Math.sin(a) * 0.1 * s,
            0.035 * s,
            0.02 * s,
            0.035 * s,
            'ico',
          );
        }
      }
    }
  });
}

/** A fern: long flat fronds fanned out. */
export function fern(rng, base = '#2f8a44') {
  return build((m) => {
    const n = 7 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng() * 0.3;
      const len = 0.8 + rng() * 0.5;
      const c = jitterColor(base, rng, 0.12);
      m.at(0, 0.03, 0, a, () =>
        m.add(U.spike, c, 0, 0, 0, 0.2, len, 0.035, 0.85 + rng() * 0.35, 0, 0, len / 2),
      );
    }
  });
}

/** A round bush: a few overlapping blobs (optionally with berries or blossoms). */
export function bush(rng, base = '#3f9a45', dots = null) {
  return build((m) => {
    const n = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng();
      const d = i === 0 ? 0 : 0.35 + rng() * 0.2;
      const r = 0.38 + rng() * 0.2;
      m.ball(
        jitterColor(base, rng, 0.1),
        Math.cos(a) * d,
        r * 0.75,
        Math.sin(a) * d,
        r,
        r * 0.8,
        r,
        'ico',
      );
    }
    if (dots) {
      for (let i = 0; i < 6; i++) {
        const a = rng() * TAU;
        const d = 0.25 + rng() * 0.45;
        m.ball(
          dots,
          Math.cos(a) * d,
          0.35 + rng() * 0.35,
          Math.sin(a) * d,
          0.07,
          0.07,
          0.07,
          'ico',
        );
      }
    }
  });
}

/** A rock, or a small heap of them. */
export function rock(rng, base = '#8f9096', size = 0.5, heap = 1) {
  return build((m) => {
    for (let i = 0; i < heap; i++) {
      const s = size * (i === 0 ? 1 : 0.45 + rng() * 0.3);
      const a = rng() * TAU;
      const d = i === 0 ? 0 : size * (0.7 + rng() * 0.4);
      m.add(
        U.dodeca,
        jitterColor(base, rng, 0.1),
        Math.cos(a) * d,
        s * 0.35,
        Math.sin(a) * d,
        s * (0.9 + rng() * 0.4),
        s * (0.55 + rng() * 0.3),
        s * (0.9 + rng() * 0.4),
        rng() * 0.3,
        rng() * TAU,
        rng() * 0.3,
      );
    }
  });
}

/** Reeds with brown cattails (for the edge of a pond). */
export function reeds(rng) {
  return build((m) => {
    const n = 5 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const d = rng() * 0.25;
      const h = 1.1 + rng() * 0.7;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      m.limb('#5d9a3f', x, 0, z, h, 0.03, a, 0.08 + rng() * 0.15, 'cyl');
      if (rng() < 0.6)
        m.cyl('#6b4a2c', x + Math.cos(a) * 0.02, h * 0.92, z + Math.sin(a) * 0.02, 0.05, 0.22);
    }
  });
}

/** A lily pad with a pink flower. */
export function lily(rng) {
  return build((m) => {
    m.cyl('#3f9a4a', 0, 0, 0, 0.38 + rng() * 0.12, 0.03, 'cylRound');
    if (rng() < 0.5) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU;
        m.ball('#ffb6d5', Math.cos(a) * 0.07, 0.07, Math.sin(a) * 0.07, 0.05, 0.05, 0.05, 'ico');
      }
    }
  });
}

/** A palm tree: a bent trunk, drooping fronds, coconuts. Stands about `height` tall. */
export function palm(rng, height = 4.6, leaf = '#3fa14a', trunk = '#9a7248') {
  return build((m) => {
    const yaw = rng() * TAU;
    const segments = 5;
    const len = height / segments;
    let x = 0;
    let y = 0;
    let z = 0;
    for (let i = 0; i < segments; i++) {
      const tilt = 0.06 + i * 0.045;
      const r0 = 0.24 - i * 0.025;
      m.at(
        x,
        y,
        z,
        yaw,
        () => m.frustum(i % 2 ? '#8b6a40' : trunk, 0, 0, 0, r0, r0 - 0.025, len * 1.04, 0, 7),
        tilt,
      );
      x -= len * Math.sin(tilt) * Math.cos(yaw);
      z += len * Math.sin(tilt) * Math.sin(yaw);
      y += len * Math.cos(tilt);
    }
    const fronds = 8;
    for (let i = 0; i < fronds; i++) {
      const a = (i / fronds) * TAU + rng() * 0.3;
      const length = 2.1 + rng() * 0.5;
      const c = jitterColor(leaf, rng, 0.1);
      m.at(x, y, z, a, () => {
        m.add(U.spike, c, 0, 0, 0, 0.42, length, 0.05, 1.05 + rng() * 0.25, 0, 0, length / 2);
      });
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      m.ball(
        '#6b4a2c',
        x + Math.cos(a) * 0.2,
        y - 0.2,
        z + Math.sin(a) * 0.2,
        0.15,
        0.15,
        0.15,
        'ico',
      );
    }
  });
}

// --- Fire and camps ---------------------------------------------------------------------------

/** A camp fire: ring of stones, crossed logs, flames (glowing part). */
export function campfire(rng) {
  return buildBoth((lit, glow) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      lit.add(
        U.dodeca,
        jitterColor('#8a8a90', rng, 0.1),
        Math.cos(a) * 0.62,
        0.12,
        Math.sin(a) * 0.62,
        0.2,
        0.15,
        0.2,
        0,
        rng() * TAU,
        0,
      );
    }
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI + 0.3;
      lit.at(0, 0.18, 0, a, () => lit.cyl('#6b4528', 0, 0, 0, 0.1, 0.95, 'cyl', 0, 0, Math.PI / 2));
    }
    glow.cyl('#ff9f1c', 0, 0.12, 0, 0.3, 0.55, 'cone');
    glow.cyl('#ffd23f', 0.05, 0.12, 0.03, 0.17, 0.4, 'cone');
    glow.cyl('#ff5b2e', -0.18, 0.12, -0.08, 0.14, 0.32, 'cone');
  });
}

/** A small tent: a gable of coloured cloth with a dark entrance. */
export function tent(color = '#3f7fd0', stripe = '#f2f2f2') {
  return build((m) => {
    m.prism(color, 0, 0, 0, 2.5, 1.7, 2.2);
    m.prism(stripe, 0, 0.0, 0, 0.5, 1.72, 2.22);
    m.prism('#2b2438', 1.28, 0, 0, 0.06, 1.2, 0.9);
    m.cyl('#7a5a36', 1.3, 1.7, 0, 0.04, 0.4);
  });
}

// --- Beach --------------------------------------------------------------------------------------

/** A shell: a small pink fan. */
export function shell(rng) {
  return build((m) => {
    const c = rng() < 0.5 ? '#ffb7c5' : '#fff1e0';
    m.ball(jitterColor(c, rng, 0.04), 0, 0.05, 0, 0.16, 0.07, 0.12, 'ico');
    m.ball('#f08aa8', 0, 0.1, 0, 0.06, 0.04, 0.05, 'ico');
  });
}

/** A starfish lying flat. */
export function starfish(rng) {
  return build((m) => {
    const c = rng() < 0.5 ? '#ff8a4c' : '#ff6f61';
    for (let i = 0; i < 5; i++) {
      m.limb(c, 0, 0.03, 0, 0.42, 0.1, (i / 5) * TAU, Math.PI / 2);
    }
    m.ball('#ffb38a', 0, 0.06, 0, 0.1, 0.05, 0.1, 'ico');
  });
}

/** A piece of driftwood. */
export function driftwood(rng) {
  return build((m) => {
    m.at(0, 0.1, 0, 0, () =>
      m.cyl('#a99274', 0, 0, 0, 0.1, 1.7 + rng() * 0.8, 'cyl', 0, 0, Math.PI / 2),
    );
    m.at(0.2, 0.1, 0.05, 0.7, () =>
      m.cyl('#9b8466', 0, 0, 0, 0.06, 0.7, 'cyl', 0, 0, Math.PI / 2 - 0.4),
    );
  });
}

/** A beach umbrella: pole and a canopy of eight coloured slices. */
export function umbrella(a = '#ef4b4b', b = '#ffffff') {
  return build((m) => {
    m.cyl('#d9d4c8', 0, 0, 0, 0.04, 2.3);
    for (let i = 0; i < 8; i++) {
      const slice = new THREE.ConeGeometry(1, 1, 1, 1, false, (i / 8) * TAU, TAU / 8);
      m.add(slice, i % 2 ? b : a, 0, 2.05, 0, 1.45, 0.55, 1.45, 0, 0, 0, 0.275);
      slice.dispose();
    }
    m.ball('#d9d4c8', 0, 2.62, 0, 0.07, 0.07, 0.07);
  });
}

/** A sand castle: round towers with cone roofs and a flag. */
export function sandcastle() {
  return build((m) => {
    const sand = '#e0bd78';
    const dark = '#c9a35e';
    m.cyl(sand, 0, 0, 0, 0.95, 0.4, 'cylRound');
    m.cyl(dark, 0, 0.4, 0, 0.7, 0.22, 'cylRound');
    m.cyl(sand, 0, 0.62, 0, 0.32, 0.9, 'cylRound');
    m.cyl('#e8564a', 0, 1.52, 0, 0.42, 0.45, 'cone');
    m.cyl('#6b4a2c', 0, 1.95, 0, 0.025, 0.5);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const x = Math.cos(a) * 0.72;
      const z = Math.sin(a) * 0.72;
      m.cyl(dark, x, 0.4, z, 0.18, 0.55, 'cylRound');
      m.cyl('#ff8a65', x, 0.95, z, 0.24, 0.3, 'cone');
    }
    m.box('#8a6a3a', 0, 0.4, 0.9, 0.22, 0.28, 0.16);
  });
}

/** A buoy: red and white bands, a ring float at the water line. */
export function buoy() {
  return build((m) => {
    m.cyl('#e84a3c', 0, -0.15, 0, 0.42, 0.45, 'cylRound');
    m.cyl('#ffffff', 0, 0.3, 0, 0.34, 0.3, 'cylRound');
    m.cyl('#e84a3c', 0, 0.6, 0, 0.26, 0.3, 'cone');
    m.ball('#ffd23f', 0, 0.98, 0, 0.1, 0.1, 0.1);
  });
}

/** A wooden pier along +x: planks, rails and posts down to the sea bed. `length` long. */
export function pier(length = 8, width = 2.4, deck = 0.7) {
  return build((m) => {
    const plank = ['#a47a4b', '#b4885a', '#9a7144'];
    let i = 0;
    for (let x = 0.2; x < length; x += 0.42) {
      m.box(plank[i++ % 3], x, deck - 0.12, 0, 0.36, 0.12, width);
    }
    m.box('#7a5632', length / 2, deck - 0.2, width / 2 - 0.15, length, 0.1, 0.16);
    m.box('#7a5632', length / 2, deck - 0.2, -width / 2 + 0.15, length, 0.1, 0.16);
    for (let x = 0.3; x < length; x += 2) {
      for (const side of [-1, 1]) {
        m.cyl('#6b4a2c', x, deck - 1.9, side * (width / 2 - 0.12), 0.12, 2.6);
        m.cyl('#6b4a2c', x, deck, side * (width / 2 - 0.12), 0.12, 0.55);
        m.ball('#5a3c22', x, deck + 0.58, side * (width / 2 - 0.12), 0.13, 0.08, 0.13);
      }
    }
    // A rope between the last posts and a lantern at the end.
    m.cyl('#d9c9a0', length - 0.3, deck + 0.35, 0, 0.03, width - 0.3, 'cyl', 0, Math.PI / 2, 0);
    m.cyl('#3a3a44', length - 0.3, deck, 0, 0.05, 1.1);
  });
}

/** A lighthouse: white and red bands, a gallery, a glowing lantern and a red roof. */
export function lighthouse() {
  return buildBoth((lit, glow) => {
    lit.cyl('#8a8f99', 0, 0, 0, 2.2, 0.5, 'cylRound');
    const bands = 5;
    const h = 2.1;
    for (let i = 0; i < bands; i++) {
      const r0 = 1.7 - i * 0.14;
      lit.frustum(i % 2 ? '#e8473d' : '#fbf6ea', 0, 0.5 + i * h, 0, r0, r0 - 0.14, h, 0, 14);
    }
    const top = 0.5 + bands * h;
    lit.cyl('#33363f', 0, top, 0, 1.45, 0.25, 'cylRound');
    lit.cyl('#4a4e5a', 0, top + 0.25, 0, 1.4, 0.12, 'cylRound');
    glow.cyl('#fff3a8', 0, top + 0.37, 0, 0.78, 1.2, 'cylRound');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      lit.cyl('#33363f', Math.cos(a) * 0.78, top + 0.37, Math.sin(a) * 0.78, 0.07, 1.2);
    }
    lit.cyl('#33363f', 0, top + 1.57, 0, 0.95, 0.12, 'cylRound');
    lit.cyl('#e8473d', 0, top + 1.69, 0, 0.85, 0.75, 'cone');
    lit.ball('#33363f', 0, top + 2.5, 0, 0.12, 0.12, 0.12);
    lit.box('#6b4a2c', 0, 0.5, 1.62, 0.8, 1.3, 0.12);
    lit.box('#36495e', 0, 4.4, 1.5, 0.45, 0.6, 0.2);
  });
}

// --- Farm ---------------------------------------------------------------------------------------

/** A barn: red walls, white trim, a gable roof, big doors and a hay loft window. */
export function barn() {
  return build((m) => {
    const red = '#b8382f';
    m.box(red, 0, 0, 0, 6, 3.2, 4.4);
    m.prism('#6f6a66', 0, 3.2, 0, 6.5, 2.2, 5.3);
    m.prism('#7f7a76', 0, 3.2, 0, 6.52, 2.15, 5.1);
    // Front (+z): doors with a white X and a loft window.
    m.box('#f1ece0', 0, 0, 2.2, 2.4, 2.5, 0.12);
    m.box('#9a3028', 0, 0.1, 2.24, 2.1, 2.3, 0.12);
    m.box('#f1ece0', 0, 0.1, 2.3, 0.14, 2.3, 0.06);
    m.box('#f1ece0', 0, 1.1, 2.3, 2.1, 0.12, 0.06);
    m.box('#f1ece0', 0, 3.4, 2.2, 1.0, 0.9, 0.12);
    m.box('#3b2c20', 0, 3.5, 2.26, 0.8, 0.7, 0.1);
    m.box('#f1ece0', -2.9, 0, 2.2, 0.2, 3.2, 0.1);
    m.box('#f1ece0', 2.9, 0, 2.2, 0.2, 3.2, 0.1);
  });
}

/** A silo: a ribbed cylinder with a dome. */
export function silo() {
  return build((m) => {
    m.cyl('#cfd3d8', 0, 0, 0, 1.3, 6, 'cylRound');
    for (let y = 0.8; y < 6; y += 1.2) m.cyl('#a9aeb6', 0, y, 0, 1.34, 0.12, 'cylRound');
    m.ball('#8f9ba8', 0, 6, 0, 1.3, 1.1, 1.3, 'dome');
    m.box('#8a6a3a', 0, 0, 1.28, 0.7, 1.4, 0.1);
  });
}

/** A round hay bale lying on its side. */
export function hayBale(rng) {
  return build((m) => {
    const c = jitterColor('#e3c15c', rng, 0.06);
    m.at(0, 0.62, 0, 0, () => m.cyl(c, 0, 0, 0, 0.62, 1.1, 'cylRound', 0, 0, Math.PI / 2));
    m.at(0, 0.62, 0, 0, () => {
      m.cyl('#c9a23d', 0.3, 0, 0, 0.64, 0.1, 'cylRound', 0, 0, Math.PI / 2);
      m.cyl('#c9a23d', -0.3, 0, 0, 0.64, 0.1, 'cylRound', 0, 0, Math.PI / 2);
    });
  });
}

/** A hay stack: a cone on a short cylinder. */
export function hayStack() {
  return build((m) => {
    m.cyl('#d9b44a', 0, 0, 0, 1.15, 0.9, 'cylRound');
    m.cyl('#e3c15c', 0, 0.9, 0, 1.15, 1.5, 'cone');
    m.ball('#c9a23d', 0, 2.4, 0, 0.14, 0.14, 0.14);
  });
}

/** A scarecrow: a post, arms, a straw head with a hat. */
export function scarecrow() {
  return build((m) => {
    m.cyl('#7a5a36', 0, 0, 0, 0.06, 2.3);
    m.box('#7a5a36', 0, 1.55, 0, 1.7, 0.08, 0.08);
    m.box('#3f6fb5', 0, 0.85, 0, 0.55, 0.9, 0.3);
    m.box('#d9b44a', -0.9, 1.5, 0, 0.18, 0.18, 0.18);
    m.box('#d9b44a', 0.9, 1.5, 0, 0.18, 0.18, 0.18);
    m.ball('#e9c98a', 0, 2.0, 0, 0.26, 0.26, 0.26, 'ballRound');
    m.cyl('#5a3c22', 0, 2.2, 0, 0.5, 0.06, 'cylRound');
    m.cyl('#5a3c22', 0, 2.25, 0, 0.27, 0.32, 'cylRound');
    m.ball('#2b2b2b', -0.09, 2.03, 0.22, 0.04, 0.04, 0.04, 'ico');
    m.ball('#2b2b2b', 0.09, 2.03, 0.22, 0.04, 0.04, 0.04, 'ico');
  });
}

/** One fence section along x, `length` long: two posts and two rails. */
export function fenceSection(length = 1.6, color = '#a8794a') {
  return build((m) => {
    m.cyl('#8a5f36', -length / 2, 0, 0, 0.09, 0.95);
    m.cyl('#8a5f36', length / 2, 0, 0, 0.09, 0.95);
    m.box(color, 0, 0.62, 0, length, 0.13, 0.08);
    m.box(color, 0, 0.3, 0, length, 0.13, 0.08);
  });
}

/** A crop: wheat, pumpkin, cabbage, carrot tops or corn. */
export function crop(rng, kind) {
  return build((m) => {
    if (kind === 'wheat') {
      for (let i = 0; i < 7; i++) {
        const a = rng() * TAU;
        const d = rng() * 0.22;
        m.limb(
          jitterColor('#e6c04e', rng, 0.08),
          Math.cos(a) * d,
          0,
          Math.sin(a) * d,
          0.95,
          0.045,
          a,
          0.08 + rng() * 0.12,
          'cyl',
        );
        m.ball('#d9a93a', Math.cos(a) * d, 0.95, Math.sin(a) * d, 0.05, 0.16, 0.05, 'ico');
      }
    } else if (kind === 'pumpkin') {
      m.ball('#f08a24', 0, 0.28, 0, 0.42, 0.3, 0.42, 'ballRound');
      m.cyl('#5a7a2e', 0, 0.52, 0, 0.06, 0.15);
      m.limb('#4f9a3c', 0.3, 0.1, 0.2, 0.5, 0.2, 1, 1.3);
    } else if (kind === 'cabbage') {
      m.ball('#7fbf5a', 0, 0.28, 0, 0.36, 0.3, 0.36, 'ballRound');
      m.ball('#a6d97f', 0, 0.36, 0, 0.24, 0.2, 0.24, 'ballRound');
    } else if (kind === 'carrot') {
      for (let i = 0; i < 5; i++) m.limb('#4fa63c', 0, 0, 0, 0.5, 0.06, (i / 5) * TAU, 0.45);
      m.ball('#ff8a1f', 0, 0.04, 0, 0.1, 0.06, 0.1, 'ico');
    } else {
      m.cyl('#4f9a3c', 0, 0, 0, 0.07, 1.5);
      m.limb('#5fae48', 0, 0.5, 0, 0.7, 0.1, 0.2, 1.0);
      m.limb('#5fae48', 0, 0.8, 0, 0.7, 0.1, 3.4, 1.0);
      m.cyl('#f2d04a', 0.1, 0.95, 0, 0.1, 0.4);
    }
  });
}

/** A dog house with a red roof. */
export function dogHouse() {
  return build((m) => {
    m.box('#c58a50', 0, 0, 0, 1.5, 1.0, 1.3);
    m.prism('#b8382f', 0, 1.0, 0, 1.7, 0.75, 1.55, Math.PI / 2);
    m.box('#2b2438', 0, 0, 0.62, 0.55, 0.7, 0.1);
    m.ball('#2b2438', 0, 0.7, 0.62, 0.28, 0.1, 0.1, 'ballRound');
  });
}

// --- Misc ---------------------------------------------------------------------------------------

/** A signpost with two boards. */
export function signpost(rng) {
  return build((m) => {
    m.cyl('#7a5a36', 0, 0, 0, 0.07, 1.9);
    m.box('#c99a5b', 0.35, 1.4, 0, 0.85, 0.3, 0.06, 0.05);
    m.box('#c99a5b', -0.3, 1.0, 0, 0.75, 0.28, 0.06, -0.08 + rng() * 0.1);
    m.limb('#c99a5b', 0.78, 1.4, 0, 0.18, 0.15, 1.5, 1.57, 'spike');
  });
}

/** A picnic: a basket and a bottle on a blanket-sized base (the blanket itself is a decal). */
export function picnicBasket() {
  return build((m) => {
    m.box('#b5793f', 0, 0.02, 0, 0.7, 0.4, 0.5);
    m.box('#d9a45e', 0, 0.42, 0, 0.74, 0.08, 0.54);
    m.add(U.torus, '#8f5d2e', 0, 0.42, 0, 0.3, 0.3, 0.3, Math.PI / 2, 0, 0);
    m.cyl('#3f8f4a', 0.55, 0.02, 0.2, 0.09, 0.5, 'cylRound');
    m.ball('#b8382f', -0.55, 0.12, 0.25, 0.14, 0.12, 0.14, 'ico');
  });
}
