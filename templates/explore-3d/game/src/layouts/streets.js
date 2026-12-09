// Streets layout: a grid of city blocks and roads on flat ground. A building in every block (the
// blocks around the start first), props (lights, cones, bins...) along the sidewalks and at the
// corners of the start crossing, coins on the roads, the goal at the farthest crossing. The hero starts at the central crossing and is kept inside a square.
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

/** `decorCount` from which every block has a building (below, the far blocks stay empty). */
export const FULL_BLOCKS_AT = 30;
/** Street props per unit of `decorCount` (a street needs more small things than big ones). */
export const PROPS_PER_DECOR = 1.2;
/** Gap kept between a building and the road, and the biggest side of a building. */
export const LOT_MARGIN = 0.6;
export const MAX_BUILDING = BLOCK - 3;

/**
 * Where a building of half sides `hw` x `hd` stands in a block: pushed against one random side
 * (the building line of a street) with a little slide along it, so the other sides keep a wide
 * sidewalk. Pure. The building never leaves the block.
 */
export function lotPosition(block, hw, hd, rng) {
  const side = Math.floor(rng() * 4);
  const roomX = Math.max(0, BLOCK / 2 - LOT_MARGIN - hw);
  const roomZ = Math.max(0, BLOCK / 2 - LOT_MARGIN - hd);
  const slide = (room) => (rng() - 0.5) * Math.min(room * 2, 2);
  if (side < 2) return { x: block.x + (side === 0 ? roomX : -roomX), z: block.z + slide(roomZ) };
  return { x: block.x + slide(roomX), z: block.z + (side === 2 ? roomZ : -roomZ) };
}

/** A spot on the sidewalk of a block, inside it (a prop of side `size` never overhangs a road). */
export function sidewalkSpot(block, size, rng) {
  const side = Math.floor(rng() * 4);
  const edge = BLOCK / 2 - 0.3 - size / 2;
  const along = (rng() - 0.5) * (BLOCK - 1 - size);
  return side < 2
    ? { x: block.x + (side === 0 ? edge : -edge), z: block.z + along }
    : { x: block.x + along, z: block.z + (side === 2 ? edge : -edge) };
}

/** True when a prop of radius `r` at `spot` touches none of the `buildings` { x, z, hw, hd }. */
export function clearOfBuildings(spot, r, buildings) {
  return buildings.every(
    (b) => Math.abs(spot.x - b.x) > b.hw + r + 0.1 || Math.abs(spot.z - b.z) > b.hd + r + 0.1,
  );
}

/** Shrink a spawned building that is wider than a block allows (the kit's cap is a bit larger). */
function fitInBlock(item) {
  const biggest = Math.max(item.w, item.d);
  if (biggest <= MAX_BUILDING) return;
  const k = MAX_BUILDING / biggest;
  item.object.scale.multiplyScalar(k);
  item.w *= k;
  item.d *= k;
  item.h *= k;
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

  // --- Buildings: every block gets one, the blocks around the start first (GB-134) ------------
  // `decorCount` 30 (the default) or more fills all the blocks; fewer leaves the far ones empty.
  const byDistance = blocks
    .map((block) => ({ block, key: Math.hypot(block.x - spawn.x, block.z - spawn.z) + rng() * 8 }))
    .sort((p, q) => p.key - q.key)
    .map((e) => e.block);
  const landmarkCount = Math.round(blocks.length * Math.min(1, values.decorCount / FULL_BLOCKS_AT));
  const buildings = []; // { x, z, hw, hd } of what stands in the blocks
  for (let i = 0; i < landmarkCount; i++) {
    const item = kit.spawnLandmark(rng, { scale: 1 });
    fitInBlock(item);
    const quarterTurns = Math.floor(rng() * 4);
    const quarter = quarterTurns % 2 === 1;
    const hw = (quarter ? item.d : item.w) / 2;
    const hd = (quarter ? item.w : item.d) / 2;
    const at = lotPosition(byDistance[i], hw, hd, rng);
    placeDecor(
      ctx,
      item,
      'landmark',
      { ...at, y: y - 0.02 },
      (quarterTurns * Math.PI) / 2,
      quarter,
    );
    buildings.push({ ...at, hw, hd });
  }

  // --- Street props on the sidewalks: the corners of the start crossing, then everywhere ------
  // (weighted towards the start). Never on a road, never inside a building.
  const placeProp = (item, spot) => {
    if (!clearOfBuildings(spot, Math.max(item.w, item.d) / 2, buildings)) return false;
    placeDecor(ctx, item, 'prop', { x: spot.x, y, z: spot.z }, rng() * Math.PI * 2);
    return true;
  };
  const propCount = Math.round(values.decorCount * PROPS_PER_DECOR);
  let placedProps = 0;
  if (propCount > 0) {
    for (const [sx, sz] of [
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ]) {
      const item = kit.spawnProp(rng, { scale: 1 });
      const near = ROAD_WIDTH / 2 + 0.3 + Math.max(item.w, item.d) / 2;
      if (placeProp(item, { x: sx * near, z: sz * near })) placedProps++;
    }
  }
  for (let attempts = 0; placedProps < propCount && attempts < propCount * 4; attempts++) {
    const block = byDistance[Math.floor(Math.pow(rng(), 1.6) * byDistance.length)];
    const item = kit.spawnProp(rng, { scale: 0.8 + rng() * 0.6 });
    if (placeProp(item, sidewalkSpot(block, Math.max(item.w, item.d), rng))) placedProps++;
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
