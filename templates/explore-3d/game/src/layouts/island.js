// Island layout: a hilly island in the sea. Landmarks (trees...) and props (rocks...) stand on
// the land; boats and buoys of the theme float on the sea near the coast.
import { SEA_LEVEL } from '../terrain.js';
import { createSpotFinder, placeCollectibles, placeDecor, discSampler } from './spots.js';
import { dressIsland } from './island-dress.js';
import { gaussian } from './dress-kit.js';

export function buildIsland(ctx) {
  const { values, radius, heightAt, rng, kit, obstacles, root } = ctx;

  // Spawn point: the dry spot closest to the island centre.
  const spawn = { x: 0, z: 0 };
  search: for (let r = 0; r < radius; r += 1) {
    for (let a = 0; a < 12; a++) {
      const x = Math.cos((a / 12) * Math.PI * 2) * r;
      const z = Math.sin((a / 12) * Math.PI * 2) * r;
      if (heightAt(x, z) > 1) {
        spawn.x = x;
        spawn.z = z;
        break search;
      }
    }
  }

  // The dress of the theme (GB-177): coast foam, trail, pond, camp, fields, pier... The big solid
  // things are placed first so the models of the kit keep away from them.
  const dressing = dressIsland(ctx, spawn);

  // Trees come in groves (clumps around a few centres) with some alone in between; nothing stands
  // on the trail.
  const uniform = discSampler(radius * 0.86);
  const centres = [];
  for (let i = 0; i < dressing.groves; i++) {
    const p = uniform(rng);
    centres.push({ ...p, spread: 3 + rng() * 3 });
  }
  const sample = (random) => {
    for (let k = 0; k < 8; k++) {
      let p;
      if (random() < 0.7) {
        const c = centres[Math.floor(random() * centres.length)];
        p = { x: c.x + gaussian(random) * c.spread, z: c.z + gaussian(random) * c.spread };
        if (Math.hypot(p.x, p.z) > radius * 0.88) continue;
      } else {
        p = uniform(random);
      }
      if (!dressing.onTrail(p.x, p.z, 1.8)) return p;
    }
    return uniform(random);
  };
  const find = createSpotFinder({ heightAt, obstacles, spawn, sample, rng });

  const landmarkCount = Math.round(values.decorCount * dressing.treeBoost);
  for (let i = 0; i < landmarkCount; i++) {
    const item = kit.spawnLandmark(rng, { scale: 0.8 + rng() * 0.7 });
    const spot = find(0.7, Math.max(1.3, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'landmark', { ...spot, y: spot.y - 0.05 }, rng() * Math.PI * 2);
  }
  const propCount = Math.round(values.decorCount / 3);
  for (let i = 0; i < propCount; i++) {
    const scale = 0.6 + rng() * 0.9;
    const item = kit.spawnProp(rng, { scale });
    const spot = find(0.5, Math.max(1.2, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'prop', spot, rng() * Math.PI * 2);
  }

  // Boats and buoys on the sea, just beyond the coast (models flagged `water` by the theme).
  const seaCount = Math.min(6, Math.ceil(values.decorCount / 8));
  for (const role of ['landmark', 'prop']) {
    for (let i = 0; i < seaCount; i++) {
      const spawnWater = role === 'landmark' ? kit.spawnLandmark : kit.spawnProp;
      const item = spawnWater(rng, { water: true });
      if (!item) break; // the theme has no floating model for this role
      for (let attempt = 0; attempt < 40; attempt++) {
        const angle = rng() * Math.PI * 2;
        const dist = radius * (1.05 + rng() * 0.35);
        const x = Math.cos(angle) * dist;
        const z = Math.sin(angle) * dist;
        if (heightAt(x, z) > SEA_LEVEL - 0.5) continue;
        if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 2)) continue;
        placeDecor(ctx, item, role, { x, y: SEA_LEVEL - 0.05, z }, rng() * Math.PI * 2);
        break;
      }
    }
  }

  dressing.finish();

  const { coinSpots, goalSpot } = placeCollectibles(ctx, find, {
    x: radius * 0.4,
    z: 0,
    y: heightAt(radius * 0.4, 0),
  });
  void root;
  return { spawn, coinSpots, goalSpot, bounds: null, waterLevel: SEA_LEVEL };
}
