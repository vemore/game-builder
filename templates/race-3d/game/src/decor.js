// The scenery kit (GB-117): turns the models of the decor slots (or, when a slot is empty, a
// primitive shape that fits the world layout) into placeable objects.
//   spawnLandmark  big things (trees, buildings, towers)     casts shadows, solid
//   spawnProp      small things (rocks, barrels, crates)     no shadow, solid when tall enough
//   spawnDetail    tiny things (flowers, grass, pebbles)     no shadow, never solid, drawn in numbers
//   spawnBorder    one segment of a fence / wall / tyre barrier
// `scatterDetails` (exported below) strews a number of details over the ground.
// Every spawn returns { object, w, d, h, water, model } (size on the ground after scaling) or
// null; the caller places and rotates `object` and decides about the collider (colliderFor).
// Layouts: 'island' | 'streets' | 'plain' | 'walled' (explore-3d) and 'track' (race-3d).
import * as THREE from 'three';
import { makeMaterial } from './materials.js';
import { applyCartoonLook } from './toon.js';

/** Biggest footprint (world units) a landmark / prop may have; bigger models are scaled down. */
const MAX_FOOT = { landmark: 5, landmarkStreets: 12, landmarkWater: 8, prop: 2.5, detail: 1.6 };

const GEO = {
  trunk: new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6),
  crown: new THREE.ConeGeometry(1.1, 2.2, 7),
  rock: new THREE.DodecahedronGeometry(1, 0),
  box: new THREE.BoxGeometry(1, 1, 1),
  cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
  cone: new THREE.ConeGeometry(1, 1, 8),
  crystal: new THREE.OctahedronGeometry(1, 0),
  pole: new THREE.CylinderGeometry(0.08, 0.1, 1, 6),
  ball: new THREE.SphereGeometry(1, 8, 6),
  tyre: new THREE.CylinderGeometry(0.55, 0.55, 0.9, 12),
  blade: new THREE.ConeGeometry(0.06, 0.5, 4),
  stem: new THREE.CylinderGeometry(0.015, 0.02, 1, 4),
  bloom: new THREE.SphereGeometry(1, 6, 4),
};
for (const g of Object.values(GEO)) g.userData.shared = true;

const BUILDING_COLORS = ['#d9d3c7', '#c0cbd8', '#e0b99a', '#a9bcc9', '#d6c2d9', '#bfd3b5'];
const CRYSTAL_COLORS = ['#7fd7ff', '#c18cff', '#ff9ad5'];
const FLOWER_COLORS = ['#ff6f91', '#ffd166', '#ffffff', '#b388ff', '#ff9a3c'];

export function createDecorKit(values, decor, layout) {
  const style = values.visualStyle;
  const cartoon = style === 'cartoon-3d';
  const allowWater = layout === 'island';
  const rawLandmarks = decor?.landmark ?? [];
  const rawProps = decor?.prop ?? [];
  // A model gets its cartoon look once; the clones share the toon materials and the outlines.
  const prep = (m) => (cartoon ? applyCartoonLook(m.clone(), { unlit: true }) : m);
  const sources = {
    landmark: rawLandmarks.map(prep),
    prop: rawProps.map(prep),
    // Details are drawn in the hundreds: toon shading but no outline (it would double the draws).
    detail: (decor?.detail ?? []).map((m) => {
      m.traverse((o) => {
        if (o.isMesh) o.userData.noOutline = true;
      });
      return prep(m);
    }),
    border: decor?.border ? prep(decor.border) : null,
  };
  const materials = [];
  const mat = (color, options = {}) => {
    const m = makeMaterial(style, { color, ...options });
    materials.push(m);
    return m;
  };
  const stats = { models: 0, primitives: 0 };

  /** A model of the list, drawn by weight (`userData.weight`, default 1); null when none fits. */
  const pick = (list, rng, water) => {
    const fit = list.filter(
      (m) => (m.userData.water === true) === water && (water ? allowWater : true),
    );
    if (!fit.length) return null;
    const weightOf = (m) => m.userData.weight ?? 1;
    let r = rng() * fit.reduce((sum, m) => sum + weightOf(m), 0);
    for (const m of fit) {
      r -= weightOf(m);
      if (r < 0) return m;
    }
    return fit[fit.length - 1];
  };

  /** Make the pieces of a clone that carry `userData.spin` (sails, wheels) turn by themselves. */
  const animateSpinners = (object, rng) => {
    object.traverse((node) => {
      const spin = node.userData.spin;
      if (!spin || !['x', 'y', 'z'].includes(spin.axis)) return;
      const phase = rng() * Math.PI * 2;
      const turn = () => {
        node.rotation[spin.axis] = phase + (performance.now() / 1000) * spin.speed;
      };
      // Updated when a mesh of the piece is drawn: no loop to run, nothing to dispose.
      node.traverse((o) => {
        if (o.isMesh) o.onBeforeRender = turn;
      });
    });
  };

  /** Clone of a model source, scaled by `scale`, shrunk to the footprint cap of its role. */
  const fromModel = (src, role, rng, scale, cap) => {
    const object = src.clone();
    const fp = src.userData.footprint ?? { w: 1, d: 1 };
    let s = scale;
    const biggest = Math.max(fp.w, fp.d) * s;
    if (biggest > cap) s *= cap / biggest;
    object.scale.multiplyScalar(s);
    object.traverse((o) => {
      if (o.isMesh) o.castShadow = role === 'landmark';
    });
    animateSpinners(object, rng);
    stats.models++;
    return {
      object,
      w: fp.w * s,
      d: fp.d * s,
      h: (src.userData.height ?? 1) * s,
      water: src.userData.water === true,
      model: true,
    };
  };

  const meshOf = (
    geo,
    material,
    { x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, shadow = true },
  ) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  };

  const primitive = (object, w, d, h) => {
    if (cartoon) applyCartoonLook(object);
    stats.primitives++;
    return { object, w, d, h, water: false, model: false };
  };

  // --- Primitive landmarks, one per layout -----------------------------------------------
  const trunkMat = mat('#5b3d2a');
  const leafMat = mat('#2e8b4a');
  const stoneMat = mat('#9a9aa6');
  const roofMat = mat('#a8473a');
  const rockMat = mat('#8a8f98');
  const darkMat = mat('#2b2e38');
  const buildingMats = BUILDING_COLORS.map((c) => mat(c));
  const windowMat = mat('#4f6b8a');
  const crystalMats = CRYSTAL_COLORS.map((c) => mat(c));

  const primitiveLandmark = (rng, scale) => {
    const g = new THREE.Group();
    if (layout === 'streets') {
      const w = (7 + rng() * 3.5) * Math.min(1, scale);
      const d = (7 + rng() * 3.5) * Math.min(1, scale);
      const h = 6 + rng() * 9;
      g.add(
        meshOf(GEO.box, buildingMats[Math.floor(rng() * buildingMats.length)], {
          y: h / 2,
          sx: w,
          sy: h,
          sz: d,
        }),
      );
      // Window bands: slightly wider dark boxes.
      for (let y = 2; y < h - 1; y += 2.6) {
        g.add(
          meshOf(GEO.box, windowMat, { y, sx: w + 0.08, sy: 0.9, sz: d + 0.08, shadow: false }),
        );
      }
      return primitive(g, w, d, h);
    }
    if (layout === 'walled') {
      const r = 1.6 * scale;
      const h = 5 * scale;
      g.add(meshOf(GEO.cylinder, stoneMat, { y: h / 2, sx: r, sy: h, sz: r }));
      g.add(meshOf(GEO.cone, roofMat, { y: h + r * 0.7, sx: r * 1.25, sy: r * 1.4, sz: r * 1.25 }));
      return primitive(g, r * 2, r * 2, h + r * 1.4);
    }
    if (layout === 'plain') {
      const mats = crystalMats[Math.floor(rng() * crystalMats.length)];
      const h = (2.4 + rng() * 1.6) * scale;
      g.add(meshOf(GEO.crystal, mats, { y: h * 0.6, sx: h * 0.32, sy: h * 0.6, sz: h * 0.32 }));
      g.add(
        meshOf(GEO.crystal, mats, {
          x: h * 0.3,
          y: h * 0.35,
          sx: h * 0.2,
          sy: h * 0.35,
          sz: h * 0.2,
        }),
      );
      return primitive(g, h * 0.8, h * 0.8, h * 1.2);
    }
    // island and track: the classic tree.
    const trunk = new THREE.Mesh(GEO.trunk, trunkMat);
    trunk.position.y = 0.6;
    const crown = new THREE.Mesh(GEO.crown, leafMat);
    crown.position.y = 2.2;
    trunk.castShadow = crown.castShadow = true;
    g.add(trunk, crown);
    g.scale.setScalar(scale);
    return primitive(g, 2.2 * scale, 2.2 * scale, 3.3 * scale);
  };

  const primitiveProp = (rng, scale) => {
    const g = new THREE.Group();
    if (layout === 'streets') {
      // A street lamp.
      g.add(meshOf(GEO.pole, darkMat, { y: 1.6, sy: 3.2 }));
      g.add(meshOf(GEO.ball, windowMat, { y: 3.3, sx: 0.28, sy: 0.28, sz: 0.28, shadow: false }));
      return primitive(g, 0.3, 0.3, 3.4);
    }
    if (layout === 'walled') {
      const r = 0.5 * scale;
      g.add(
        meshOf(GEO.cylinder, trunkMat, { y: r * 0.9, sx: r, sy: r * 1.8, sz: r, shadow: false }),
      );
      return primitive(g, r * 2, r * 2, r * 1.8);
    }
    const rock = meshOf(GEO.rock, rockMat, {
      y: scale * 0.25,
      sx: scale,
      sy: scale * 0.75,
      sz: scale,
      shadow: false,
    });
    rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    g.add(rock);
    return primitive(g, scale * 1.6, scale * 1.6, scale);
  };

  const primitiveBorder = () => {
    const g = new THREE.Group();
    if (layout === 'track') {
      g.add(meshOf(GEO.tyre, darkMat, { y: 0.45, shadow: false }));
      return primitive(g, 1.1, 1.1, 0.9);
    }
    g.add(meshOf(GEO.box, stoneMat, { y: 1.1, sx: 3, sy: 2.2, sz: 0.8, shadow: false }));
    return primitive(g, 3, 0.8, 2.2);
  };

  const flowerMats = FLOWER_COLORS.map((c) => mat(c));
  const grassMats = [mat('#4f9d4a'), mat('#6bb350'), mat('#3f8a45')];
  const pebbleMat = mat('#a3a39a');
  const boneMat = mat('#e8e2d0');

  /** A tuft of grass (a few thin blades), a flower on its stem or a pebble, by layout. */
  const primitiveDetail = (rng, scale) => {
    const small = (object, w, d, h) => {
      stats.primitives++; // no outline for these: they are many and tiny
      return { object, w, d, h, water: false, model: false };
    };
    const g = new THREE.Group();
    const dry = layout === 'walled' || layout === 'streets';
    const roll = rng();
    if (roll < (dry ? 0.5 : 0.4)) {
      // A pebble (or a bone shard in a dungeon).
      const bone = layout === 'walled' && rng() < 0.25;
      const r = (0.1 + rng() * 0.12) * scale;
      const stone = meshOf(bone ? GEO.cylinder : GEO.rock, bone ? boneMat : pebbleMat, {
        y: r * 0.5,
        sx: bone ? r * 0.25 : r,
        sy: bone ? r * 1.8 : r * 0.6,
        sz: bone ? r * 0.25 : r,
        shadow: false,
      });
      stone.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      if (bone) stone.rotation.z = Math.PI / 2;
      g.add(stone);
      return small(g, r * 2, r * 2, r);
    }
    if (roll < 0.75 || layout === 'streets') {
      // A tuft: five blades fanned out.
      const m = grassMats[Math.floor(rng() * grassMats.length)];
      for (let i = 0; i < 5; i++) {
        const blade = meshOf(GEO.blade, m, {
          y: 0.22 * scale,
          sx: scale,
          sy: scale * (0.8 + rng() * 0.8),
          sz: scale,
          shadow: false,
        });
        const a = (i / 5) * Math.PI * 2;
        blade.position.x = Math.cos(a) * 0.07 * scale;
        blade.position.z = Math.sin(a) * 0.07 * scale;
        blade.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
        g.add(blade);
      }
      return small(g, 0.3 * scale, 0.3 * scale, 0.5 * scale);
    }
    // A flower: stem and bloom.
    const h = (0.25 + rng() * 0.2) * scale;
    g.add(meshOf(GEO.stem, grassMats[0], { y: h / 2, sy: h, shadow: false }));
    const bloom = flowerMats[Math.floor(rng() * flowerMats.length)];
    const r = 0.07 * scale;
    g.add(meshOf(GEO.bloom, bloom, { y: h, sx: r, sy: r * 0.7, sz: r, shadow: false }));
    return small(g, 0.2 * scale, 0.2 * scale, h + r);
  };

  return {
    stats,
    /** Is a real model available for the role (landmark / prop / detail / border)? */
    hasModel: (role) => (role === 'border' ? !!sources.border : sources[role].length > 0),
    /** { water: true } takes the models made for the sea (boats); the default takes the others. */
    spawnLandmark(rng, { scale = 1, water = false } = {}) {
      const src = pick(sources.landmark, rng, water);
      if (src) {
        const cap = water
          ? MAX_FOOT.landmarkWater
          : layout === 'streets'
            ? MAX_FOOT.landmarkStreets
            : MAX_FOOT.landmark;
        return fromModel(src, 'landmark', rng, scale, cap);
      }
      return water ? null : primitiveLandmark(rng, scale);
    },
    spawnProp(rng, { scale = 1, water = false } = {}) {
      const src = pick(sources.prop, rng, water);
      if (src) return fromModel(src, 'prop', rng, scale, MAX_FOOT.prop);
      return water ? null : primitiveProp(rng, scale);
    },
    /** A tiny thing for the ground (never solid: `colliderFor` gives null for 'detail'). */
    spawnDetail(rng, { scale = 1 } = {}) {
      const src = pick(sources.detail, rng, false);
      if (src) return fromModel(src, 'detail', rng, scale, MAX_FOOT.detail);
      return primitiveDetail(rng, scale);
    },
    spawnBorder() {
      if (sources.border) return fromModel(sources.border, 'border', Math.random, 1, 8);
      return primitiveBorder();
    },
    dispose() {
      for (const m of materials) m.dispose();
    },
  };
}

/**
 * The obstacle a spawned landmark / prop leaves for the hero, or null when the hero walks through
 * it. `quarter` is true when the object was turned by an odd multiple of 90 degrees (a box swaps
 * its sides). A circle is { x, z, r }, a box { x, z, hw, hd, r } (r is the radius around it that
 * keeps other objects away).
 */
export function colliderFor(item, role, x, z, layout, quarter = false) {
  if (role === 'detail') return null;
  if (role === 'prop') {
    if (item.h <= 0.6) return null;
    return { x, z, r: Math.max(0.3, 0.3 * Math.max(item.w, item.d)) };
  }
  if (role === 'landmark') {
    if (layout === 'streets') {
      const hw = (quarter ? item.d : item.w) / 2;
      const hd = (quarter ? item.w : item.d) / 2;
      return { x, z, hw, hd, r: Math.max(hw, hd) };
    }
    return { x, z, r: Math.max(0.5, 0.35 * Math.max(item.w, item.d)) };
  }
  return null;
}

/**
 * Strew `count` details over the ground (GB-177): flowers, grass tufts, pebbles. Each one is a
 * cheap clone (geometry and materials are shared) turned at random, without shadow and without
 * collider. `sample(random)` gives a candidate { x, z }; `accept(x, z, item)` (optional) vetoes a
 * spot (near the start, on a road, inside a building...). A spot lower than `minHeight` (under
 * the sea) is skipped. Returns the number of details placed.
 * @param {object} kit the result of createDecorKit
 * @param {THREE.Object3D} root where the details are added
 * @param {object} o
 * @param {number} o.count how many to place (tries 3 times as many spots)
 * @param {()=>number} o.rng random generator
 * @param {(random:()=>number)=>{x:number,z:number}} o.sample
 * @param {(x:number,z:number)=>number} [o.heightAt] ground height (default flat 0)
 * @param {number} [o.minHeight] default 0.45 with a `heightAt`, none without
 * @param {[number, number]} [o.scale] range of the random scale, default [0.7, 1.4]
 * @param {(x:number,z:number,item:object)=>boolean} [o.accept]
 */
export function scatterDetails(kit, root, o) {
  const { count, rng, sample, accept } = o;
  const heightAt = o.heightAt ?? (() => 0);
  const minHeight = o.minHeight ?? (o.heightAt ? 0.45 : -Infinity);
  const [lo, hi] = o.scale ?? [0.7, 1.4];
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 3; tries++) {
    const { x, z } = sample(rng);
    const y = heightAt(x, z);
    if (y < minHeight) continue;
    const item = kit.spawnDetail(rng, { scale: lo + rng() * (hi - lo) });
    if (accept && !accept(x, z, item)) continue; // never added to the scene: nothing to free
    item.object.position.set(x, y - 0.02, z);
    item.object.rotation.y = rng() * Math.PI * 2;
    root.add(item.object);
    placed++;
  }
  return placed;
}
