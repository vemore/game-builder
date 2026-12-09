// Walled layout: a yard closed by a ring of border segments (fence, wall...). Landmarks and props
// stand inside. The hero cannot reach the ring (the world keeps it inside).
import { createSpotFinder, placeCollectibles, placeDecor, discSampler } from './spots.js';

/** Most border segments of the ring (cost on weak machines). */
const MAX_SEGMENTS = 120;

export function buildWalled(ctx) {
  const { values, radius, heightAt, rng, kit, obstacles, root } = ctx;
  const spawn = { x: 0, z: 0 };
  const ringRadius = radius * 0.9;

  // The ring: segments along the tangent, side by side.
  const sample = kit.spawnBorder();
  const along = Math.max(sample.w, sample.d);
  const turned = sample.d > sample.w; // the long side of the model is its depth
  const circumference = Math.PI * 2 * ringRadius;
  const count = Math.min(
    MAX_SEGMENTS,
    Math.max(8, Math.ceil(circumference / Math.max(0.5, along))),
  );
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const seg = i === 0 ? sample : kit.spawnBorder();
    const x = Math.cos(angle) * ringRadius;
    const z = Math.sin(angle) * ringRadius;
    seg.object.position.set(x, heightAt(x, z) - 0.02, z);
    seg.object.rotation.y = -angle - Math.PI / 2 + (turned ? Math.PI / 2 : 0);
    root.add(seg.object);
  }

  const find = createSpotFinder({
    heightAt,
    obstacles,
    spawn,
    sample: discSampler(ringRadius - 3),
    rng,
  });
  for (let i = 0; i < values.decorCount; i++) {
    const item = kit.spawnLandmark(rng, { scale: 0.8 + rng() * 0.5 });
    const spot = find(0.5, Math.max(1.5, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'landmark', { ...spot, y: spot.y - 0.05 }, rng() * Math.PI * 2);
  }
  const propCount = Math.round(values.decorCount / 2);
  for (let i = 0; i < propCount; i++) {
    const item = kit.spawnProp(rng, { scale: 0.7 + rng() * 0.7 });
    const spot = find(0.5, Math.max(1.2, 0.5 * Math.max(item.w, item.d)));
    if (!spot) continue;
    placeDecor(ctx, item, 'prop', spot, rng() * Math.PI * 2);
  }

  const { coinSpots, goalSpot } = placeCollectibles(
    ctx,
    find,
    { x: ringRadius * 0.5, z: 0, y: heightAt(ringRadius * 0.5, 0) },
    0.5,
    0.5,
  );
  return {
    spawn,
    coinSpots,
    goalSpot,
    bounds: { kind: 'circle', r: ringRadius - 0.9 },
    waterLevel: null,
  };
}
