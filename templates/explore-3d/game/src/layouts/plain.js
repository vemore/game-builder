// Plain layout: a wide, gently rolling field without sea. Landmarks stand in groves, props are
// scattered. The hero is kept inside a circle.
import { createSpotFinder, placeCollectibles, placeDecor, discSampler } from './spots.js';
import { dressPlain } from './plain-dress.js';

export function buildPlain(ctx) {
  const { values, radius, heightAt, rng, kit, obstacles } = ctx;
  const spawn = { x: 0, z: 0 };
  const limit = radius * 0.95;

  // The dress of the theme (GB-177): ground details, big solid pieces. The racing world also moves
  // the start onto its circuit.
  const dressing = dressPlain(ctx, spawn);

  // 3 to 5 groves: landmarks are drawn around their centres.
  const groves = [];
  const groveCount = 3 + Math.floor(rng() * 3);
  for (let i = 0; i < groveCount; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = (0.25 + rng() * 0.55) * radius;
    groves.push({ x: Math.cos(angle) * dist, z: Math.sin(angle) * dist });
  }
  const inGrove = (random) => {
    const g = groves[Math.floor(random() * groves.length)];
    return discSampler(7, g.x, g.z)(random);
  };
  const inside = discSampler(radius * 0.88);
  const near = (sample) => (random) => {
    for (let i = 0; i < 8; i++) {
      const p = sample(random);
      if (Math.hypot(p.x, p.z) < radius * 0.9 && !dressing.blocked(p.x, p.z, 2.2)) return p;
    }
    return inside(random);
  };

  const findGrove = createSpotFinder({ heightAt, obstacles, spawn, sample: near(inGrove), rng });
  const find = createSpotFinder({ heightAt, obstacles, spawn, sample: inside, rng });

  for (let i = 0; i < values.decorCount; i++) {
    const item = kit.spawnLandmark(rng, { scale: 0.8 + rng() * 0.7 });
    const spot = findGrove(0.5, Math.max(1.3, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'landmark', { ...spot, y: spot.y - 0.05 }, rng() * Math.PI * 2);
  }
  const propCount = Math.round(values.decorCount / 2);
  for (let i = 0; i < propCount; i++) {
    const item = kit.spawnProp(rng, { scale: 0.6 + rng() * 0.9 });
    const spot = find(0.5, Math.max(1.2, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'prop', spot, rng() * Math.PI * 2);
  }

  dressing.finish();

  const { coinSpots, goalSpot } = placeCollectibles(
    ctx,
    find,
    { x: radius * 0.5, z: 0, y: heightAt(radius * 0.5, 0) },
    0.5,
    0.5,
  );
  return {
    spawn,
    coinSpots,
    goalSpot,
    bounds: { kind: 'circle', r: limit },
    waterLevel: null,
  };
}
