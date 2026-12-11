// Scenery pieces of the plain worlds (GB-177): moon base and crystals (space), neon pylons
// (scifi), cacti and pyramids (desert), firs and snowmen (winter), lollipops (candy), giant
// cutlery (food), tyre stacks and a grandstand (racing), colourful shapes (abstract). Each builder
// returns a merged geometry, or { lit, glow } when part of the object glows.
import * as THREE from 'three';
import { U, jitterColor } from './dress-kit.js';
import { build, buildBoth } from './dress-props.js';

const TAU = Math.PI * 2;

// --- Space and sci-fi ------------------------------------------------------------------------

/** A cluster of glowing crystals standing on a few rocks. */
export function crystalCluster(rng, color = '#7fe7ff', height = 2.2) {
  return buildBoth((lit, glow) => {
    lit.add(U.dodeca, '#5a5f80', 0, 0.2, 0, 0.9, 0.35, 0.8, 0, rng() * TAU, 0);
    const n = 4 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng() * 0.5;
      const d = i === 0 ? 0 : 0.35 + rng() * 0.25;
      const h = height * (i === 0 ? 1 : 0.4 + rng() * 0.45);
      const w = 0.2 + rng() * 0.12;
      const c = jitterColor(color, rng, 0.08);
      glow.add(
        U.octa,
        c,
        Math.cos(a) * d,
        h * 0.5 + 0.2,
        Math.sin(a) * d,
        w,
        h * 0.5,
        w,
        (rng() - 0.5) * 0.3,
        rng() * TAU,
        (rng() - 0.5) * 0.3,
      );
    }
  });
}

/** A planted flag: pole and a coloured cloth. */
export function plantedFlag(color = '#ff5a4f') {
  return build((m) => {
    m.cyl('#e8e8f0', 0, 0, 0, 0.05, 3.2);
    m.box(color, 0.55, 2.35, 0, 1.1, 0.75, 0.05);
    m.ball('#e8e8f0', 0, 3.25, 0, 0.09, 0.09, 0.09);
    m.cyl('#8a8fb0', 0, 0, 0, 0.3, 0.12, 'cylRound');
  });
}

/** A moon base: two domes joined by a tube, a door, windows, antenna with a red light. */
export function moonBase() {
  return buildBoth((lit, glow) => {
    lit.cyl('#9aa0bc', 0, 0, 0, 3.3, 0.5, 'cylRound');
    lit.ball('#eef0f8', 0, 0.5, 0, 3.0, 2.6, 3.0, 'dome');
    lit.cyl('#5d6388', 0, 1.15, 0, 3.02, 0.22, 'cylRound');
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      glow.box(
        '#7fd0ff',
        Math.cos(a) * 3.0,
        1.25,
        Math.sin(a) * 3.0,
        0.7,
        0.4,
        0.12,
        -a + Math.PI / 2,
      );
    }
    lit.at(5.0, 0, 0, 0, () => {
      lit.cyl('#9aa0bc', 0, 0, 0, 1.9, 0.4, 'cylRound');
      lit.ball('#dfe3f2', 0, 0.4, 0, 1.7, 1.5, 1.7, 'dome');
      lit.cyl('#5d6388', 0, 0.9, 0, 1.72, 0.14, 'cylRound');
    });
    lit.cyl('#b8bdd6', 3, 0.45, 0, 0.45, 2.1, 'cyl', 0, 0, Math.PI / 2);
    lit.box('#5d6388', 0, 0, 3.0, 1.2, 1.6, 0.9);
    lit.box('#2b2f4a', 0, 0, 3.46, 0.8, 1.35, 0.1);
    lit.cyl('#cfd3e6', -1.6, 2.3, -1.2, 0.05, 2.0);
    lit.ball('#cfd3e6', -1.6, 4.35, -1.2, 0.18, 0.18, 0.18);
    glow.ball('#ff4a4a', -1.6, 4.62, -1.2, 0.12, 0.12, 0.12);
  });
}

/** A radar dish on a mast. */
export function radarDish() {
  return build((m) => {
    m.cyl('#b8bdd6', 0, 0, 0, 0.3, 1.9);
    m.cyl('#8a8fb0', 0, 0, 0, 0.7, 0.25, 'cylRound');
    m.at(
      0,
      1.9,
      0,
      0.6,
      () => {
        m.add(
          new THREE.SphereGeometry(1, 14, 7, 0, TAU, 0, Math.PI / 2.4),
          '#e8ebf8',
          0,
          0.55,
          0,
          1.5,
          1.0,
          1.5,
          0.9,
          0,
          0,
          0.5,
        );
      },
      0.1,
    );
    m.cyl('#8a8fb0', 0, 1.8, 0, 0.1, 0.8);
  });
}

/** A row of three solar panels on short masts. */
export function solarPanels() {
  return build((m) => {
    for (let i = -1; i <= 1; i++) {
      m.cyl('#8a8fb0', i * 2.0, 0, 0, 0.1, 1.1);
      m.at(i * 2.0, 1.1, 0, 0, () => {
        m.box('#2b4a8a', 0, 0, 0, 1.8, 0.1, 1.2, 0, -0.55);
        for (let k = -1; k <= 1; k++)
          m.box('#6aa0e8', k * 0.58, 0.05, 0, 0.05, 0.06, 1.18, 0, -0.55);
      });
    }
  });
}

/** A small rocket on its landing legs. */
export function rocket() {
  return buildBoth((lit, glow) => {
    lit.cyl('#f4f4fa', 0, 0.7, 0, 0.7, 3.2, 'cylRound');
    lit.cyl('#e8473d', 0, 3.9, 0, 0.7, 1.6, 'cone');
    lit.cyl('#e8473d', 0, 0.7, 0, 0.72, 0.5, 'cylRound');
    glow.ball('#7fd0ff', 0, 2.8, 0.62, 0.28, 0.28, 0.12, 'ballRound');
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      lit.limb(
        '#e8473d',
        Math.cos(a) * 0.62,
        1.1,
        Math.sin(a) * 0.62,
        1.3,
        0.28,
        Math.PI / 2 - a,
        0.5,
        'spike',
      );
      lit.limb(
        '#5d6388',
        Math.cos(a) * 0.5,
        0.9,
        Math.sin(a) * 0.5,
        1.0,
        0.07,
        Math.PI / 2 - a,
        0.55,
        'cyl',
      );
    }
  });
}

/** A neon pylon: dark tower with glowing stripes. */
export function pylon(color = '#2ee6ff') {
  return buildBoth((lit, glow) => {
    lit.box('#2c3340', 0, 0, 0, 1.1, 0.5, 1.1);
    lit.box('#3a4252', 0, 0.5, 0, 0.7, 4.2, 0.7);
    for (const y of [1.0, 2.2, 3.4]) glow.box(color, 0, y, 0, 0.74, 0.14, 0.74);
    glow.box(color, 0, 4.7, 0, 0.5, 0.5, 0.5);
    glow.box(color, 0, 0.5, 0.36, 0.12, 4.2, 0.02);
  });
}

/** An energy core: a glowing column inside a ring of pillars. */
export function energyCore(color = '#2ee6ff') {
  return buildBoth((lit, glow) => {
    lit.cyl('#2c3340', 0, 0, 0, 1.9, 0.5, 'cylRound');
    lit.cyl('#3a4252', 0, 0.5, 0, 1.5, 0.3, 'cylRound');
    glow.cyl(color, 0, 0.8, 0, 0.62, 4.4, 'cylRound');
    glow.cyl('#e9ffff', 0, 0.8, 0, 0.24, 4.4, 'cylRound');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      lit.cyl('#3a4252', Math.cos(a) * 1.35, 0.8, Math.sin(a) * 1.35, 0.16, 4.5);
    }
    lit.add(U.torus, '#2c3340', 0, 5.0, 0, 1.6, 0.45, 1.6, 0, 0, 0);
    glow.add(U.torus, color, 0, 2.6, 0, 1.0, 0.1, 1.0, 0, 0, 0);
  });
}

/** A data tower: stacked boxes with a grid of lit windows. */
export function dataTower(rng, color = '#2ee6ff') {
  return buildBoth((lit, glow) => {
    let y = 0;
    let w = 1.9 + rng() * 0.6;
    const levels = 3 + Math.floor(rng() * 2);
    for (let i = 0; i < levels; i++) {
      const h = 1.3 + rng() * 0.9;
      lit.box(i % 2 ? '#3a4252' : '#2c3340', 0, y, 0, w, h, w);
      for (const side of [0, 1, 2, 3]) {
        const a = side * (Math.PI / 2);
        for (let k = 0; k < 3; k++) {
          if (rng() < 0.35) continue;
          const off = (k - 1) * (w * 0.28);
          const dx = Math.cos(a);
          const dz = Math.sin(a);
          glow.box(
            rng() < 0.15 ? '#ff4fd8' : color,
            dx * (w / 2 + 0.01) - dz * off,
            y + h * 0.5,
            dz * (w / 2 + 0.01) + dx * off,
            dx !== 0 ? 0.04 : 0.28,
            0.22,
            dz !== 0 ? 0.04 : 0.28,
          );
        }
      }
      y += h;
      w *= 0.78;
    }
    lit.cyl('#8a93a6', 0, y, 0, 0.05, 1.4);
    glow.ball('#ff4a4a', 0, y + 1.45, 0, 0.1, 0.1, 0.1);
  });
}

// --- Desert -------------------------------------------------------------------------------------

/** A cactus: `tall` has two arms, `barrel` is round and squat, `pear` has flat pads. */
export function cactus(rng, kind = 'tall') {
  return build((m) => {
    const green = jitterColor('#4f9a4a', rng, 0.08);
    if (kind === 'barrel') {
      m.ball(green, 0, 0.55, 0, 0.62, 0.55, 0.62, 'ballRound');
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU;
        m.box('#3d7e3d', Math.cos(a) * 0.6, 0.1, Math.sin(a) * 0.6, 0.05, 0.9, 0.05);
      }
      m.ball('#ff6f91', 0, 1.08, 0, 0.16, 0.1, 0.16, 'ico');
      return;
    }
    if (kind === 'pear') {
      m.ball(green, 0, 0.5, 0, 0.55, 0.5, 0.12, 'ballRound');
      m.ball(green, 0.45, 1.05, 0, 0.42, 0.42, 0.11, 'ballRound');
      m.ball(green, -0.4, 1.0, 0, 0.38, 0.4, 0.11, 'ballRound');
      for (const [x, y] of [
        [0.45, 1.5],
        [-0.4, 1.4],
        [0, 0.95],
      ])
        m.ball('#ff5a8a', x, y, 0.1, 0.08, 0.08, 0.06, 'ico');
      return;
    }
    const h = 2.6 + rng() * 0.8;
    m.cyl(green, 0, 0, 0, 0.36, h, 'cylRound');
    m.ball(green, 0, h, 0, 0.36, 0.3, 0.36, 'ballRound');
    for (const side of [-1, 1]) {
      const y = h * (0.35 + rng() * 0.15);
      m.cyl(green, side * 0.55, y, 0, 0.22, 0.4, 'cylRound', 0, 0, (Math.PI / 2) * side * -1);
      m.cyl(green, side * 0.95, y - 0.15, 0, 0.22, 0.9 + rng() * 0.4, 'cylRound');
      m.ball(green, side * 0.95, y + 0.85, 0, 0.22, 0.2, 0.22, 'ballRound');
    }
    m.ball('#ff6f91', 0, h + 0.28, 0, 0.14, 0.1, 0.14, 'ico');
  });
}

/** A mesa: stacked bands of red and orange rock. */
export function mesa(rng) {
  return build((m) => {
    const bands = ['#c9803f', '#d99a52', '#b86f35', '#e0a862', '#c27a3b'];
    let y = 0;
    let r = 2.4 + rng() * 0.8;
    const n = 4 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const h = 0.7 + rng() * 0.5;
      m.frustum(
        bands[i % bands.length],
        0,
        y,
        0,
        r,
        r * (i === n - 1 ? 0.96 : 0.9),
        h,
        rng() * 3,
        9,
      );
      y += h;
      r *= 0.9;
    }
    m.cyl('#d9b076', 0, y, 0, r * 0.98, 0.1, 'cyl', 0, 0, 0);
  });
}

/** A stepped pyramid with a dark doorway. */
export function pyramid() {
  return build((m) => {
    let y = 0;
    let s = 6.4;
    for (let i = 0; i < 5; i++) {
      m.box(i % 2 ? '#e3c183' : '#d9b46f', 0, y, 0, s, 1.3, s);
      y += 1.3;
      s -= 1.2;
    }
    m.box('#e8c98c', 0, y, 0, 0.7, 0.5, 0.7);
    m.box('#3b2c20', 0, 0, 3.2, 1.0, 1.5, 0.12);
    m.box('#cfa65e', -1.2, 0, 3.2, 0.3, 1.7, 0.2);
    m.box('#cfa65e', 1.2, 0, 3.2, 0.3, 1.7, 0.2);
  });
}

/** Ruined columns: some standing, one broken, fallen drums. */
export function ruinColumns(rng) {
  return build((m) => {
    const sand = '#e3cb9a';
    for (let i = 0; i < 4; i++) {
      const h = i === 2 ? 1.6 : 3.2 - rng() * 0.4;
      m.cyl(sand, i * 1.9 - 2.8, 0, 0, 0.38, h, 'cylRound');
      m.box('#d6bc88', i * 1.9 - 2.8, 0, 0, 0.9, 0.22, 0.9);
      if (i !== 2) m.box('#d6bc88', i * 1.9 - 2.8, h, 0, 1.0, 0.25, 1.0);
    }
    m.box('#d6bc88', -0.9, 3.45, 0, 4.2, 0.35, 0.9);
    m.at(2.5, 0.36, 1.3, 0.4, () => m.cyl(sand, 0, 0, 0, 0.36, 1.4, 'cylRound', 0, 0, Math.PI / 2));
    m.box('#d6bc88', -3.4, 0, 1.2, 0.9, 0.5, 0.7, 0.5);
  });
}

/** A bleached cow skull with horns. */
export function skull() {
  return build((m) => {
    m.ball('#f1ead6', 0, 0.2, 0, 0.3, 0.2, 0.36, 'ballRound');
    m.ball('#2b2438', -0.1, 0.27, 0.28, 0.06, 0.06, 0.04, 'ico');
    m.ball('#2b2438', 0.1, 0.27, 0.28, 0.06, 0.06, 0.04, 'ico');
    m.limb('#f1ead6', -0.25, 0.3, 0, 0.6, 0.08, 1.5, 1.2);
    m.limb('#f1ead6', 0.25, 0.3, 0, 0.6, 0.08, -1.5, 1.2);
    m.box('#f1ead6', 0.6, 0.04, 0.1, 0.9, 0.07, 0.07, 0.4);
    m.box('#f1ead6', 0.55, 0.04, -0.2, 0.8, 0.07, 0.07, -0.3);
  });
}

/** A tumbleweed: a tangle of brown twigs. */
export function tumbleweed(rng) {
  return build((m) => {
    for (let i = 0; i < 5; i++) {
      m.add(
        U.torus,
        jitterColor('#9a7a45', rng, 0.1),
        0,
        0.5,
        0,
        0.5,
        0.5,
        0.5,
        rng() * 3,
        rng() * 3,
        rng() * 3,
      );
    }
  });
}

/** A nomad tent with stripes and a rug in front. */
export function nomadTent() {
  return build((m) => {
    m.prism('#d9533a', 0, 0, 0, 3.2, 2.3, 2.8);
    m.prism('#f2e3c0', 0, 0, 0, 0.8, 2.32, 2.82);
    m.prism('#2b2438', 1.62, 0, 0, 0.06, 1.6, 1.1);
    m.cyl('#7a5a36', 1.6, 2.3, 0, 0.05, 0.6);
    m.box('#b83a2b', 2.8, 0, 0, 1.6, 0.04, 1.4);
    m.box('#f2c34a', 2.8, 0.04, 0, 1.2, 0.02, 1.0);
  });
}

// --- Winter ---------------------------------------------------------------------------------------

/** A snowy fir: dark tiers with a white cap on each. */
export function fir(rng, height = 4.8) {
  return build((m) => {
    m.cyl('#5b3d2a', 0, 0, 0, 0.28, 1.0);
    const tiers = 4;
    let y = 0.7;
    for (let i = 0; i < tiers; i++) {
      const r = 1.65 - i * 0.33;
      const h = height / tiers + 0.4;
      m.cyl(jitterColor('#2f6f4e', rng, 0.06), 0, y, 0, r, h, 'cone');
      m.cyl('#f4f9ff', 0, y + h * 0.42, 0, r * 0.72, h * 0.62, 'cone');
      y += height / tiers - 0.2;
    }
  });
}

/** A snowman: three balls, a scarf, a carrot, a hat and stick arms. */
export function snowman(rng) {
  return build((m) => {
    const snow = '#fbfdff';
    m.ball(snow, 0, 0.7, 0, 0.78, 0.7, 0.78, 'ballRound');
    m.ball(snow, 0, 1.75, 0, 0.58, 0.55, 0.58, 'ballRound');
    m.ball(snow, 0, 2.55, 0, 0.42, 0.42, 0.42, 'ballRound');
    m.add(U.torus, '#d8382f', 0, 2.12, 0, 0.4, 0.4, 0.4, 0.1, 0, 0);
    m.limb('#ff8a1f', 0, 2.55, 0.38, 0.5, 0.07, 0, Math.PI / 2, 'spike');
    m.ball('#2b2b2b', -0.15, 2.65, 0.37, 0.05, 0.05, 0.04, 'ico');
    m.ball('#2b2b2b', 0.15, 2.65, 0.37, 0.05, 0.05, 0.04, 'ico');
    for (let i = 0; i < 3; i++)
      m.ball('#2b2b2b', 0, 1.95 - i * 0.28, 0.52 - i * 0.03, 0.05, 0.05, 0.04, 'ico');
    m.cyl('#2b2b2b', 0, 2.85, 0, 0.5, 0.08, 'cylRound');
    m.cyl('#2b2b2b', 0, 2.9, 0, 0.3, 0.5, 'cylRound');
    m.cyl('#d8382f', 0, 2.92, 0, 0.31, 0.1, 'cylRound');
    const lean = rng() * 0.2;
    m.limb('#6b4a2c', 0.5, 1.8, 0, 1.0, 0.04, -1.57, 1.0 + lean, 'cyl');
    m.limb('#6b4a2c', -0.5, 1.8, 0, 1.0, 0.04, 1.57, 1.0 - lean, 'cyl');
  });
}

/** An igloo: a snow dome with an entrance tunnel. */
export function igloo() {
  return build((m) => {
    m.ball('#f4f9ff', 0, 0, 0, 2.3, 1.9, 2.3, 'dome');
    for (let i = 1; i < 4; i++) {
      m.cyl(
        '#d5e6f4',
        0,
        i * 0.5,
        0,
        2.3 * Math.cos(Math.asin((i * 0.5) / 1.9)) + 0.01,
        0.05,
        'cylRound',
      );
    }
    m.ball('#f4f9ff', 0, 0, 2.2, 1.0, 1.0, 1.0, 'dome');
    m.cyl('#f4f9ff', 0, 0, 2.2, 1.0, 0.1, 'cylRound');
    m.ball('#3b4a60', 0, 0, 3.0, 0.6, 0.75, 0.3, 'dome');
  });
}

/** A wooden sled. */
export function sled() {
  return build((m) => {
    m.box('#b5793f', 0, 0.25, 0, 1.9, 0.12, 0.8);
    m.box('#8a5a2e', 0, 0.37, 0, 1.7, 0.06, 0.6);
    for (const z of [-0.32, 0.32]) {
      m.box('#6b6f78', 0, 0.05, z, 2.1, 0.07, 0.06);
      m.limb('#6b6f78', 1.0, 0.08, z, 0.45, 0.04, Math.PI / 2, 0.9, 'cyl');
      m.box('#6b6f78', 0.6, 0.1, z, 0.06, 0.18, 0.06);
      m.box('#6b6f78', -0.6, 0.1, z, 0.06, 0.18, 0.06);
    }
  });
}

/** A present: a box with a ribbon and a bow. */
export function present(rng, color) {
  return build((m) => {
    const w = 0.5 + rng() * 0.3;
    const h = 0.4 + rng() * 0.3;
    m.box(color, 0, 0, 0, w, h, w);
    m.box('#fff4c4', 0, 0, 0, w + 0.02, h + 0.02, 0.1);
    m.box('#fff4c4', 0, 0, 0, 0.1, h + 0.02, w + 0.02);
    m.ball('#fff4c4', 0.07, h + 0.05, 0, 0.1, 0.07, 0.07, 'ico');
    m.ball('#fff4c4', -0.07, h + 0.05, 0, 0.1, 0.07, 0.07, 'ico');
  });
}

/** A lamp post with a warm glowing lantern. */
export function lampPost() {
  return buildBoth((lit, glow) => {
    lit.cyl('#33363f', 0, 0, 0, 0.14, 3.4);
    lit.cyl('#33363f', 0, 0, 0, 0.3, 0.3, 'cylRound');
    lit.box('#33363f', 0, 3.4, 0, 0.5, 0.08, 0.5);
    glow.box('#ffd98a', 0, 3.48, 0, 0.36, 0.5, 0.36);
    lit.cyl('#33363f', 0, 3.98, 0, 0.36, 0.25, 'pyramid');
    glow.ball('#fff2c0', 0, 3.7, 0, 0.1, 0.1, 0.1);
  });
}

/** A cluster of ice shards. */
export function iceShards(rng) {
  return build((m) => {
    const n = 3 + Math.floor(rng() * 3);
    for (let i = 0; i < n; i++) {
      const a = rng() * TAU;
      const d = rng() * 0.3;
      m.limb(
        jitterColor(i % 2 ? '#bfe9ff' : '#d8f3ff', rng, 0.04),
        Math.cos(a) * d,
        0,
        Math.sin(a) * d,
        0.5 + rng() * 0.8,
        0.14,
        a,
        0.2 + rng() * 0.3,
      );
    }
  });
}

// --- Candy ----------------------------------------------------------------------------------------

/** A lollipop: a stick and a swirled disc. */
export function lollipop(rng, c1, c2) {
  return build((m) => {
    const h = 2.2 + rng() * 0.8;
    m.cyl('#f4f1ea', 0, 0, 0, 0.09, h);
    m.at(0, h + 0.7, 0, 0, () => {
      m.cyl(c1, 0, 0, 0, 0.9, 0.3, 'cylRound', 0, Math.PI / 2, 0);
      m.cyl(c2, 0, 0, 0.01, 0.66, 0.34, 'cylRound', 0, Math.PI / 2, 0);
      m.cyl(c1, 0, 0, 0.02, 0.42, 0.38, 'cylRound', 0, Math.PI / 2, 0);
      m.cyl(c2, 0, 0, 0.03, 0.2, 0.42, 'cylRound', 0, Math.PI / 2, 0);
    });
  });
}

/** A candy cane: red and white bands, a hook on top. */
export function candyCane(rng, height = 2.8) {
  return build((m) => {
    const bands = 8;
    const h = height / bands;
    for (let i = 0; i < bands; i++)
      m.cyl(i % 2 ? '#ffffff' : '#e8383d', 0, i * h, 0, 0.17, h + 0.01, 'cylRound');
    const lean = rng() * TAU;
    m.at(0, height, 0, lean, () => {
      for (let i = 0; i < 6; i++) {
        const start = Math.PI - ((i + 1) * Math.PI) / 6;
        const geo = new THREE.TorusGeometry(0.45, 0.17, 6, 4, Math.PI / 6);
        m.add(geo, i % 2 ? '#ffffff' : '#e8383d', 0.45, 0, 0, 1, 1, 1, 0, 0, start);
        geo.dispose();
      }
    });
  });
}

/** A cotton-candy tree: a striped trunk and fluffy pink and blue puffs. */
export function cottonTree(rng) {
  return build((m) => {
    m.cyl('#f2e3d0', 0, 0, 0, 0.26, 1.7);
    m.cyl('#e8738f', 0, 0.3, 0, 0.275, 0.25);
    m.cyl('#e8738f', 0, 0.9, 0, 0.255, 0.25);
    const puffs = ['#ffb3d9', '#b8e6ff', '#ffd1ec', '#c9b6ff'];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const d = i === 0 ? 0 : 0.75 + rng() * 0.2;
      const r = 0.8 + rng() * 0.25;
      m.ball(
        puffs[i % puffs.length],
        Math.cos(a) * d,
        2.2 + (i % 2) * 0.35,
        Math.sin(a) * d,
        r,
        r * 0.85,
        r,
        'ballRound',
      );
    }
  });
}

/** An ice-cream cone, scoops on top. */
export function iceCream(rng) {
  return build((m) => {
    m.add(U.cone, '#e0a85a', 0, 0, 0, 0.75, 2.2, 0.75, Math.PI, 0, 0, -1.1);
    const flav = ['#ff9ac2', '#fff4e0', '#9be0c9', '#8a5a3c'];
    m.ball(flav[Math.floor(rng() * 4)], 0, 2.4, 0, 0.82, 0.7, 0.82, 'ballRound');
    m.ball(flav[Math.floor(rng() * 4)], 0, 3.1, 0, 0.66, 0.6, 0.66, 'ballRound');
    m.ball('#e8383d', 0, 3.8, 0, 0.2, 0.2, 0.2, 'ico');
    for (let i = 0; i < 8; i++) {
      const a = rng() * TAU;
      m.ball(
        ['#ffd23f', '#6ec6ff', '#ffffff', '#8a5aff'][i % 4],
        Math.cos(a) * 0.7,
        2.5 + rng() * 0.2,
        Math.sin(a) * 0.7,
        0.07,
        0.04,
        0.07,
        'ico',
      );
    }
  });
}

/** A gumdrop: a sugared dome. */
export function gumdrop(color) {
  return build((m) => {
    m.ball(color, 0, 0, 0, 0.5, 0.6, 0.5, 'domeLow');
    m.ball('#ffffff', 0, 0.45, 0.1, 0.06, 0.03, 0.06, 'ico');
    m.ball('#ffffff', 0.2, 0.3, -0.15, 0.05, 0.03, 0.05, 'ico');
    m.ball('#ffffff', -0.22, 0.28, 0.12, 0.05, 0.03, 0.05, 'ico');
  });
}

/** A sprinkle lying on the ground. */
export function sprinkle(color) {
  return build((m) => {
    m.box(color, 0, 0, 0, 0.4, 0.07, 0.07, 0.4);
  });
}

/** A rainbow arch: bands of colour standing in two feet. `radius` of the middle band. */
export function rainbowArch(radius = 3) {
  return build((m) => {
    const bands = ['#e8383d', '#ff9a3c', '#ffd23f', '#5cc86a', '#4fb3f2', '#8a5aff'];
    bands.forEach((c, i) => {
      const r = radius + (i - 2.5) * 0.42;
      const geo = new THREE.TorusGeometry(r, 0.24, 6, 22, Math.PI);
      m.add(geo, c, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0);
      geo.dispose();
    });
  });
}

// --- Food -----------------------------------------------------------------------------------------

/** A giant fork stuck in the ground, leaning. */
export function fork() {
  return build((m) => {
    const steel = '#d3d9e2';
    m.cyl(steel, 0, 0, 0, 0.14, 3.6);
    m.cyl(steel, 0, 3.4, 0, 0.17, 0.2);
    m.box(steel, 0, 3.55, 0, 1.0, 0.18, 0.12);
    for (const x of [-0.42, -0.14, 0.14, 0.42]) m.box(steel, x, 3.7, 0, 0.12, 1.5, 0.1);
  });
}

/** A giant knife stuck in the ground. */
export function knife() {
  return build((m) => {
    m.cyl('#3a2c22', 0, 0, 0, 0.16, 1.7);
    m.box('#9aa1ad', 0, 1.7, 0, 0.5, 0.12, 0.2);
    m.box('#d3d9e2', 0, 1.82, 0, 0.42, 2.8, 0.08);
    m.box('#eef2f7', 0.15, 1.9, 0.0, 0.07, 2.5, 0.1);
  });
}

/** A giant spoon. */
export function spoon() {
  return build((m) => {
    m.cyl('#d3d9e2', 0, 0, 0, 0.12, 2.6);
    m.add(U.ballRound, '#d3d9e2', 0, 3.1, 0, 0.55, 0.8, 0.17, 0, 0, 0);
    m.add(U.ballRound, '#eef2f7', 0, 3.1, 0.1, 0.42, 0.62, 0.1, 0, 0, 0);
  });
}

/** A salt or pepper shaker: glass body, metal cap with holes. */
export function shaker(salt = true) {
  return build((m) => {
    m.cyl(salt ? '#f4f6fa' : '#4a3f3a', 0, 0, 0, 0.7, 1.9, 'cylRound');
    m.cyl('#dfe3ea', 0, 1.9, 0, 0.72, 0.3, 'cylRound');
    m.ball('#c8ced8', 0, 2.2, 0, 0.7, 0.35, 0.7, 'dome');
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      m.ball('#5a5f6a', Math.cos(a) * 0.22, 2.5, Math.sin(a) * 0.22, 0.05, 0.03, 0.05, 'ico');
    }
    m.ball('#5a5f6a', 0, 2.55, 0, 0.05, 0.03, 0.05, 'ico');
  });
}

/** A mug of coffee with a handle. */
export function mug(color) {
  return build((m) => {
    m.cyl(color, 0, 0, 0, 0.8, 1.4, 'cylRound');
    m.cyl('#5a3a26', 0, 1.3, 0, 0.7, 0.12, 'cylRound');
    m.add(U.torus, color, 0.9, 0.7, 0, 0.42, 0.9, 0.42, Math.PI / 2, Math.PI / 2, 0);
  });
}

/** A baguette lying on the ground. */
export function baguette() {
  return build((m) => {
    m.at(0, 0.3, 0, 0, () => {
      m.add(U.ballRound, '#d9a24f', 0, 0, 0, 1.9, 0.38, 0.38, 0, 0, 0);
      for (let i = -3; i <= 3; i++)
        m.add(U.ballRound, '#f0c878', i * 0.42, 0.22, 0, 0.14, 0.06, 0.3, 0, 0, 0.4);
    });
  });
}

/** A wedge of cheese with holes. */
export function cheese() {
  return build((m) => {
    m.prism('#f6c445', 0, 0, 0, 1.8, 1.1, 1.4);
    for (const [x, y, z] of [
      [-0.4, 0.4, 0.71],
      [0.3, 0.25, 0.71],
      [0.55, 0.6, -0.71],
      [-0.2, 0.7, -0.71],
    ])
      m.ball('#c99a2a', x, y, z, 0.15, 0.15, 0.04, 'ico');
  });
}

/** A tomato: red ball, green star. */
export function tomato() {
  return build((m) => {
    m.ball('#e8362a', 0, 0.55, 0, 0.7, 0.58, 0.7, 'ballRound');
    for (let i = 0; i < 5; i++) m.limb('#3f9a3a', 0, 1.08, 0, 0.3, 0.1, (i / 5) * TAU, 1.2);
  });
}

// --- Racing ---------------------------------------------------------------------------------------

/** A stack of tyres painted red and white. */
export function tyreStack(rng) {
  return build((m) => {
    const layers = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < layers; i++) {
      const bands = i % 2 ? ['#e8383d', '#ffffff'] : ['#ffffff', '#e8383d'];
      const n = i === 0 ? 3 : 2;
      for (let k = 0; k < n; k++) {
        const a = k * (TAU / n) + i * 0.8;
        const d = n === 3 ? 0.62 : 0.4;
        m.add(
          U.torus,
          k % 2 ? bands[0] : bands[1],
          Math.cos(a) * d,
          0.28 + i * 0.5,
          Math.sin(a) * d,
          0.55,
          1.1,
          0.55,
          0,
          0,
          0,
        );
        m.cyl('#2b2b30', Math.cos(a) * d, i * 0.5, Math.sin(a) * d, 0.3, 0.1, 'cylRound');
      }
    }
  });
}

/** A traffic cone. */
export function trafficCone() {
  return build((m) => {
    m.box('#2b2b30', 0, 0, 0, 0.55, 0.06, 0.55);
    m.cyl('#ff7a1a', 0, 0.06, 0, 0.22, 0.72, 'cone');
    m.cyl('#ffffff', 0, 0.3, 0, 0.14, 0.12, 'cylRound');
  });
}

/** A pole with a waving flag (checkered or plain). */
export function flagPole(rng, color = '#e8383d') {
  return build((m) => {
    m.cyl('#e8e8ee', 0, 0, 0, 0.07, 4.4);
    const checkered = rng() < 0.5;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 3; j++) {
        const c = checkered ? ((i + j) % 2 ? '#1c1c24' : '#ffffff') : color;
        m.box(c, 0.25 + i * 0.3, 3.2 + j * 0.3, Math.sin(i * 0.8) * 0.08, 0.3, 0.3, 0.04);
      }
    }
    m.ball('#ffd23f', 0, 4.45, 0, 0.1, 0.1, 0.1);
  });
}

/** A billboard on two posts, with coloured stripes. */
export function billboard(rng) {
  return build((m) => {
    const c1 = ['#e8383d', '#2f8fd8', '#ffb400', '#3ab36a'][Math.floor(rng() * 4)];
    m.cyl('#4a4d55', -1.4, 0, 0, 0.1, 3.0);
    m.cyl('#4a4d55', 1.4, 0, 0, 0.1, 3.0);
    m.box('#2b2b30', 0, 2.0, 0, 3.8, 1.9, 0.14);
    m.box(c1, 0, 2.1, 0.08, 3.5, 1.6, 0.04);
    m.box('#ffffff', -0.8, 2.5, 0.11, 1.4, 0.3, 0.02);
    m.box('#ffffff', 0.3, 2.9, 0.11, 2.4, 0.18, 0.02);
    m.box('#1c1c24', 0.7, 2.25, 0.11, 0.5, 0.5, 0.02);
    m.box('#ffffff', 1.2, 2.25, 0.11, 0.5, 0.5, 0.02);
  });
}

/** A grandstand: three tiers of benches, a roof and a crowd of small coloured spectators. */
export function grandstand(rng) {
  return build((m) => {
    const colours = ['#e8383d', '#ffd23f', '#2f8fd8', '#3ab36a', '#ff9ac2', '#ffffff', '#8a5aff'];
    for (let t = 0; t < 3; t++) {
      m.box(t % 2 ? '#aeb4c0' : '#c4c9d2', 0, 0, -t * 1.1, 9, 0.7 + t * 0.7, 1.1);
      for (let i = -4; i <= 4; i++) {
        if (rng() < 0.12) continue;
        const c = colours[Math.floor(rng() * colours.length)];
        const x = i + (rng() - 0.5) * 0.3;
        const y = 0.7 + t * 0.7;
        m.cyl(c, x, y, -t * 1.1, 0.2, 0.42, 'cylRound');
        m.ball('#f2c9a0', x, y + 0.58, -t * 1.1, 0.14, 0.14, 0.14, 'ico');
      }
    }
    for (const x of [-4.4, 4.4]) m.cyl('#4a4d55', x, 0, -2.6, 0.1, 4.2);
    m.box('#e8383d', 0, 4.2, -1.5, 9.6, 0.18, 3.6, 0, -0.1);
    m.box('#ffffff', 0, 4.21, -0.2, 9.6, 0.19, 0.5, 0, -0.1);
  });
}

// --- Abstract -------------------------------------------------------------------------------------

const BRIGHT = [
  '#ff4d6d',
  '#ffd166',
  '#06d6a0',
  '#4cc9f0',
  '#f72585',
  '#ff9a3c',
  '#ffffff',
  '#8338ec',
];
export const ABSTRACT_COLORS = BRIGHT;

/** A big simple shape in a bright colour, sitting on the ground. */
export function shape(rng, kind, color) {
  return build((m) => {
    const dark = new THREE.Color(color).multiplyScalar(0.7);
    switch (kind) {
      case 'cube':
        m.box(color, 0, 0, 0, 2.2, 2.2, 2.2, rng() * 1.5);
        m.box(dark, 0, 0, 0, 2.3, 0.2, 2.3, 0);
        break;
      case 'cone':
        m.cyl(color, 0, 0, 0, 1.3, 3.2, 'cone');
        break;
      case 'sphere':
        m.ball(color, 0, 1.3, 0, 1.3, 1.3, 1.3, 'ballRound');
        break;
      case 'cylinder':
        m.cyl(color, 0, 0, 0, 1.1, 2.6, 'cylRound');
        m.cyl(dark, 0, 2.6, 0, 1.1, 0.22, 'cylRound');
        break;
      case 'pyramid':
        m.cyl(color, 0, 0, 0, 1.7, 2.6, 'pyramid');
        break;
      case 'octa':
        m.ball(color, 0, 1.6, 0, 1.3, 1.6, 1.3, 'octa');
        break;
      case 'ring':
        m.add(U.torus, color, 0, 1.3, 0, 1.5, 1.5, 1.5, Math.PI / 2, 0, 0);
        m.cyl(dark, 0, 0, 0, 0.9, 0.15, 'cylRound');
        break;
      default: {
        // Stacked blocks, each turned a little.
        for (let i = 0; i < 4; i++) {
          m.box(
            BRIGHT[(i + Math.floor(rng() * 8)) % 8],
            0,
            i * 0.8,
            0,
            1.8 - i * 0.25,
            0.8,
            1.8 - i * 0.25,
            i * 0.5,
          );
        }
      }
    }
  });
}

/** A pole with coloured balls spiralling around it. */
export function helixPole(rng) {
  return build((m) => {
    m.cyl('#f4f1ea', 0, 0, 0, 0.14, 5.4);
    const n = 28;
    for (let i = 0; i < n; i++) {
      const a = i * 0.7;
      m.ball(
        BRIGHT[i % BRIGHT.length],
        Math.cos(a) * 0.9,
        0.3 + (i / n) * 4.8,
        Math.sin(a) * 0.9,
        0.24,
        0.24,
        0.24,
        'ico',
      );
    }
    m.ball('#ffd166', 0, 5.6, 0, 0.3, 0.3, 0.3, 'ico');
    void rng;
  });
}

/** A tiny confetti square lying on the ground. */
export function confetti(color) {
  return build((m) => {
    m.box(color, 0, 0, 0, 0.32, 0.03, 0.2);
  });
}
