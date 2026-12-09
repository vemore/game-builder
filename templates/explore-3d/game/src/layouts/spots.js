// Shared by the world layouts: find a free spot, place a spawned decor object.
import { colliderFor } from '../decor.js';

/**
 * A function that finds a free spot on the ground.
 * @param {object} o
 * @param {(x:number,z:number)=>number} o.heightAt
 * @param {Array} o.obstacles  circles { x, z, r } and boxes { x, z, hw, hd, r }
 * @param {{x:number,z:number}} o.spawn
 * @param {(random:()=>number)=>{x:number,z:number}} o.sample  random candidate inside the world
 * @param {()=>number} o.rng default random generator
 * @returns {(minHeight:number, clearance:number, spawnClear?:number, random?:()=>number)=>{x:number,z:number,y:number}|null}
 */
export function createSpotFinder({ heightAt, obstacles, spawn, sample, rng }) {
  return (minHeight, clearance, spawnClear = 5, random = rng) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const { x, z } = sample(random);
      const h = heightAt(x, z);
      if (h < minHeight || h > 4.2) continue;
      if (Math.hypot(x - spawn.x, z - spawn.z) < spawnClear) continue;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + clearance)) continue;
      return { x, z, y: h };
    }
    return null;
  };
}

/**
 * Put a spawned decor object in the world and register its collider.
 * @param {object} ctx  { root, obstacles, layout }
 * @param {object} item result of kit.spawnLandmark / spawnProp
 * @param {'landmark'|'prop'} role
 * @param {{x:number,y:number,z:number}} at
 * @param {number} turn rotation around the vertical axis (radians)
 * @param {boolean} [quarter] true when `turn` is an odd multiple of 90 degrees
 */
export function placeDecor(ctx, item, role, at, turn, quarter = false) {
  item.object.position.set(at.x, at.y, at.z);
  item.object.rotation.y = turn;
  ctx.root.add(item.object);
  const collider = colliderFor(item, role, at.x, at.z, ctx.layout, quarter);
  if (collider) ctx.obstacles.push(collider);
  return collider;
}

/** Disc sampler: a uniform random point in a circle of radius `r` around (cx, cz). */
export const discSampler =
  (r, cx = 0, cz = 0) =>
  (random) => {
    const angle = random() * Math.PI * 2;
    const dist = Math.sqrt(random()) * r;
    return { x: cx + Math.cos(angle) * dist, z: cz + Math.sin(angle) * dist };
  };

/** Coins and the goal, the same way for every layout that has open ground. */
export function placeCollectibles(ctx, find, goalFallback, coinHeight = 0.6, goalHeight = 0.8) {
  const { values, obstacles } = ctx;
  const coinSpots = [];
  for (let i = 0; i < values.coinCount; i++) {
    const spot = find(coinHeight, 1.2, 6);
    if (!spot) continue;
    coinSpots.push(spot);
    // Reserve the spot so two coins do not overlap (taken out of the obstacles below).
    obstacles.push({ x: spot.x, z: spot.z, r: 0, coin: true });
  }
  // Coins are not solid: take them out of the obstacle list now that spacing is decided.
  for (let i = obstacles.length - 1; i >= 0; i--) if (obstacles[i].coin) obstacles.splice(i, 1);

  // Goal: the candidate spot farthest from the spawn point.
  let goalSpot = null;
  for (let i = 0; i < 30; i++) {
    const spot = find(goalHeight, 1.5, 12);
    if (spot && (!goalSpot || Math.hypot(spot.x, spot.z) > Math.hypot(goalSpot.x, goalSpot.z)))
      goalSpot = spot;
  }
  return { coinSpots, goalSpot: goalSpot ?? goalFallback };
}
