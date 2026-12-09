// Streets layout: a grid of city blocks and roads on flat ground. One landmark (a building) per
// block, props (lamps, bins...) along the sidewalks, coins on the roads, the goal at the farthest
// crossing. The hero starts at the central crossing and is kept inside a square.
import * as THREE from 'three';
import { FLAT_GROUND } from '../terrain.js';
import { createSpotFinder, placeCollectibles, placeDecor } from './spots.js';

/** Distance between two road centre lines, width of a road, side of a block. */
export const STREET_PITCH = 20;
export const ROAD_WIDTH = 6;
export const BLOCK = 14;

/**
 * The grid of the streets for a world of size `size` (the `worldSize` parameter).
 * Pure: `m` blocks on each side of the central crossing, the half size of the world and the
 * block centres. Roads run along x = k * pitch and z = k * pitch for k in [-m, m].
 */
export function streetGrid(size) {
  const m = Math.max(1, Math.round((size * 1.4) / STREET_PITCH));
  const half = m * STREET_PITCH + ROAD_WIDTH / 2;
  const blocks = [];
  for (let i = -m; i < m; i++) {
    for (let j = -m; j < m; j++) {
      blocks.push({ x: (i + 0.5) * STREET_PITCH, z: (j + 0.5) * STREET_PITCH });
    }
  }
  return { m, half, blocks };
}

export function buildStreets(ctx) {
  const { values, radius, heightAt, rng, kit, obstacles, root } = ctx;
  const { m, half, blocks } = streetGrid(radius);
  const spawn = { x: 0, z: 0 };
  const y = FLAT_GROUND;
  const own = []; // geometries and materials made here

  // --- Roads and their dashes ---------------------------------------------------------
  const roadMat = new THREE.MeshLambertMaterial({ color: values.trackColor ?? '#4a4d55' });
  const dashMat = new THREE.MeshBasicMaterial({ color: '#f4f4f0' });
  const roadGeo = new THREE.BoxGeometry(1, 0.08, 1);
  own.push(roadMat, dashMat, roadGeo);
  for (let k = -m; k <= m; k++) {
    for (const horizontal of [true, false]) {
      const road = new THREE.Mesh(roadGeo, roadMat);
      road.scale.set(horizontal ? half * 2 : ROAD_WIDTH, 1, horizontal ? ROAD_WIDTH : half * 2);
      road.position.set(
        horizontal ? 0 : k * STREET_PITCH,
        y + 0.03,
        horizontal ? k * STREET_PITCH : 0,
      );
      road.receiveShadow = true;
      root.add(road);
    }
  }
  const dashes = [];
  for (let k = -m; k <= m; k++) {
    for (let t = -half + 2; t < half - 1; t += 4) {
      // No dash inside a crossing.
      const toCrossing = Math.abs(
        ((t + STREET_PITCH / 2 + STREET_PITCH * 100) % STREET_PITCH) - STREET_PITCH / 2,
      );
      if (toCrossing < ROAD_WIDTH / 2 + 0.8) continue;
      dashes.push({ x: t, z: k * STREET_PITCH, turn: false });
      dashes.push({ x: k * STREET_PITCH, z: t, turn: true });
    }
  }
  const dashMesh = new THREE.InstancedMesh(roadGeo, dashMat, dashes.length);
  const dummy = new THREE.Object3D();
  dashes.forEach((d, i) => {
    dummy.position.set(d.x, y + 0.09, d.z);
    dummy.scale.set(d.turn ? 0.2 : 1.8, 0.5, d.turn ? 1.8 : 0.2);
    dummy.updateMatrix();
    dashMesh.setMatrixAt(i, dummy.matrix);
  });
  root.add(dashMesh);

  // --- Buildings: one landmark per block (up to half the decor budget) -------------------
  const order = blocks.slice().sort(() => rng() - 0.5);
  const landmarkCount = Math.min(order.length, Math.round(values.decorCount * 0.5));
  for (let i = 0; i < landmarkCount; i++) {
    const block = order[i];
    const item = kit.spawnLandmark(rng, { scale: 1 });
    const quarterTurns = Math.floor(rng() * 4);
    placeDecor(
      ctx,
      item,
      'landmark',
      { x: block.x, y: y - 0.02, z: block.z },
      (quarterTurns * Math.PI) / 2,
      quarterTurns % 2 === 1,
    );
  }

  // --- Props along the sidewalks ---------------------------------------------------------
  const propCount = Math.max(0, values.decorCount - landmarkCount);
  for (let i = 0; i < propCount; i++) {
    const block = blocks[Math.floor(rng() * blocks.length)];
    const item = kit.spawnProp(rng, { scale: 0.8 + rng() * 0.6 });
    const side = Math.floor(rng() * 4);
    const along = (rng() - 0.5) * 11;
    const edge = BLOCK / 2 - 0.4;
    const x = block.x + (side < 2 ? (side === 0 ? edge : -edge) : along);
    const z = block.z + (side < 2 ? along : side === 2 ? edge : -edge);
    placeDecor(ctx, item, 'prop', { x, y, z }, rng() * Math.PI * 2);
  }

  // --- Coins on the roads, the goal at the farthest crossing -------------------------------
  const onRoad = (random) => {
    const k = Math.floor(random() * (2 * m + 1)) - m;
    const t = (random() * 2 - 1) * (half - 2);
    return random() < 0.5 ? { x: t, z: k * STREET_PITCH } : { x: k * STREET_PITCH, z: t };
  };
  const find = createSpotFinder({ heightAt, obstacles, spawn, sample: onRoad, rng });
  const { coinSpots } = placeCollectibles(ctx, find, null, 0.5, 0.5);
  const far = m * STREET_PITCH;
  const goalSpot = { x: rng() < 0.5 ? far : -far, z: rng() < 0.5 ? far : -far, y };

  return {
    spawn,
    coinSpots,
    goalSpot,
    bounds: { kind: 'square', half: half - 0.6 },
    waterLevel: null,
    dispose() {
      for (const o of own) o.dispose();
      dashMesh.dispose();
    },
  };
}
