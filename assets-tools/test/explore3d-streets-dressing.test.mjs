// GB-177: the dressing of the streets layout. Only the pure planner is tested here (what goes where
// in the blocks); how it looks is checked with the 3D theme captures (npm run smoke:3d-themes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const plan = await import(src('layouts/street-plan.js'));
const { streetGrid, STREET_PITCH, ROAD_WIDTH, BLOCK } = await import(src('layouts/streets.js'));
const { createRng } = await import(src('utils.js'));

const inside = (b, o) =>
  Math.abs(o.x - b.x) + (o.hw ?? o.r ?? 0) <= BLOCK / 2 + 1e-9 &&
  Math.abs(o.z - b.z) + (o.hd ?? o.r ?? 0) <= BLOCK / 2 + 1e-9;

test('the style of the dressing follows the ground colour of the theme', () => {
  assert.equal(plan.streetStyleOf('#b59a78'), 'town');
  assert.equal(plan.streetStyleOf('#7d8594'), 'city');
  assert.equal(plan.streetStyleOf('#6b707c'), 'industrial');
  assert.equal(plan.streetStyleOf('#B09070'), 'town'); // near enough, any case
  assert.equal(plan.streetStyleOf('hotpink'), 'city');
  assert.equal(plan.streetStyleOf(undefined), 'city');
  assert.equal(plan.streetStyleOf('#7d8594', 'town'), 'town'); // the theme id wins
  assert.equal(plan.streetStyleOf('#7d8594', 'forest'), 'city');
});

test('worldRect swaps the sides on a quarter turn and takes the circle on any other angle', () => {
  assert.deepEqual(plan.worldRect(1, 2, 3, 4, 0), { x: 1, z: 2, hw: 3, hd: 4 });
  assert.deepEqual(plan.worldRect(1, 2, 3, 4, Math.PI / 2), { x: 1, z: 2, hw: 4, hd: 3 });
  assert.deepEqual(plan.worldRect(1, 2, 3, 4, Math.PI), { x: 1, z: 2, hw: 3, hd: 4 });
  const odd = plan.worldRect(0, 0, 3, 4, 0.3);
  assert.equal(odd.hw, 5);
  assert.equal(odd.hd, 5);
});

test('rectFree keeps a margin from every rectangle', () => {
  const list = [{ x: 0, z: 0, hw: 1, hd: 1 }];
  assert.equal(plan.rectFree({ x: 2.5, z: 0, hw: 1, hd: 1 }, list, 0.1), true);
  assert.equal(plan.rectFree({ x: 2.05, z: 0, hw: 1, hd: 1 }, list, 0.1), false);
  assert.equal(plan.rectFree({ x: 0, z: 1.9, hw: 1, hd: 1 }, list, 0), false);
});

test('a side point sits on the block side, pushed in by the inset', () => {
  const block = { x: 10, z: -30 };
  for (const side of plan.SIDES) {
    const p = plan.sidePoint(block, side, 1, 2);
    const out = (p.x - block.x) * side.nx + (p.z - block.z) * side.nz;
    const along = (p.x - block.x) * side.tx + (p.z - block.z) * side.tz;
    assert.ok(Math.abs(out - (BLOCK / 2 - 1)) < 1e-9);
    assert.ok(Math.abs(along - 2) < 1e-9);
    // +z of an item turned by `yaw` points out of the block.
    assert.ok(Math.abs(Math.sin(side.yaw) - side.nx) < 1e-9);
    assert.ok(Math.abs(Math.cos(side.yaw) - side.nz) < 1e-9);
  }
});

test('zebra crossings lie across the roads of every crossing and never touch the centre line', () => {
  const m = 2;
  const stripes = plan.zebraStripes(m);
  assert.equal(stripes.length, 6 * 4 * (2 * m + 1) ** 2);
  for (const s of stripes) {
    // Distance from the crossing centre along the road, and across it.
    const along = Math.abs(
      (s.alongX ? s.x : s.z) - STREET_PITCH * Math.round((s.alongX ? s.x : s.z) / STREET_PITCH),
    );
    const across = Math.abs(
      (s.alongX ? s.z : s.x) - STREET_PITCH * Math.round((s.alongX ? s.z : s.x) / STREET_PITCH),
    );
    assert.ok(Math.abs(along - (ROAD_WIDTH / 2 + 1.5)) < 1e-9, 'beside the crossing, on the road');
    assert.ok(across > 0.2 && across < ROAD_WIDTH / 2, `across ${across}`);
  }
});

test('road segments leave the crossings free and cars park on the kerb side, clear of the centre line', () => {
  const m = 3;
  for (const seg of plan.roadSegments(m)) {
    assert.ok(
      seg.from >= Math.floor(seg.from / STREET_PITCH) * STREET_PITCH + plan.CROSSING_ZONE - 1e-9,
    );
    assert.ok(seg.to - seg.from > 0);
  }
  const cars = plan.planCars({ m, rng: createRng(7), chance: 0.5 });
  assert.ok(cars.length > 20);
  for (const car of cars) {
    const ob = car.obstacle;
    assert.ok(ob.hw !== undefined && ob.hd !== undefined);
    // The long side of the car runs along its road.
    const alongX = ob.hw > ob.hd;
    const [along, across] = alongX ? [car.x, car.z] : [car.z, car.x];
    const lane = across - STREET_PITCH * Math.round(across / STREET_PITCH);
    const sideHalf = alongX ? ob.hd : ob.hw;
    // On the road, not over its centre line (where the coins are), not past the kerb.
    assert.ok(Math.abs(lane) - sideHalf > 0.8, `lane ${lane}`);
    assert.ok(Math.abs(lane) + sideHalf <= ROAD_WIDTH / 2 + 1e-9, `kerb ${lane}`);
    // Not inside a crossing.
    const toCrossing = Math.abs(along - STREET_PITCH * Math.round(along / STREET_PITCH));
    assert.ok(toCrossing - (alongX ? ob.hw : ob.hd) >= ROAD_WIDTH / 2, `crossing ${toCrossing}`);
  }
});

test('a planned block stays inside itself, keeps off the building and never overlaps its own things', () => {
  for (const style of plan.STYLES) {
    const rng = createRng(21);
    const { blocks } = streetGrid(36);
    const taken = [];
    for (const block of blocks.slice(0, 12)) {
      const building = { x: block.x + 1.5, z: block.z - 1, hw: 4.5, hd: 4 };
      taken.push(building);
      const out = plan.planBlock({ block, building, style, rng, taken });
      assert.ok(['lawn', 'plaza', 'park', 'pad'].includes(out.surface));
      assert.ok(out.items.length > 6, `${style}: a dressed block`);
      for (const item of out.items) {
        const def = plan.DEFS[item.type];
        assert.ok(def, `known type ${item.type}`);
        const foot =
          def.foot.r !== undefined
            ? { x: item.x, z: item.z, hw: def.foot.r, hd: def.foot.r }
            : plan.worldRect(item.x, item.z, def.foot.lw, def.foot.ld, item.yaw);
        assert.ok(inside(block, foot), `${style} ${item.type} stays in the block`);
        const clear = plan.rectFree(foot, [building], 0);
        assert.ok(clear, `${style} ${item.type} stands outside the building`);
        assert.ok(Number.isInteger(item.v));
      }
      // Every collider is a circle or a box inside the block's surroundings.
      for (const o of out.obstacles) {
        assert.ok(Number.isFinite(o.x) && Number.isFinite(o.z));
        assert.ok(o.r !== undefined);
        if (o.hw !== undefined) assert.ok(o.hw > 0 && o.hd > 0);
        assert.ok(Math.abs(o.x - block.x) < BLOCK && Math.abs(o.z - block.z) < BLOCK);
      }
      // Hedges and fences stay off the building too.
      for (const run of out.runs) {
        const half = plan.RUN_UNIT / 2;
        const rect = {
          x: run.x,
          z: run.z,
          hw: run.alongX ? half : 0.1,
          hd: run.alongX ? 0.1 : half,
        };
        assert.ok(plan.rectFree(rect, [building], 0), `${style} ${run.kind} off the building`);
      }
    }
  }
});

test('the dressing is deterministic and differs between the styles', () => {
  const run = (style, seed) => {
    const rng = createRng(seed);
    const block = { x: 10, z: 10 };
    return plan.planBlock({ block, building: null, style, rng, taken: [] });
  };
  assert.deepEqual(run('city', 5), run('city', 5));
  assert.notDeepEqual(run('city', 5).items, run('city', 6).items);
  assert.equal(run('industrial', 1).surface, 'pad');
  assert.equal(run('town', 1).surface, 'lawn');
  assert.equal(run('city', 1).surface, 'park'); // no building: a park
  const types = (style) =>
    new Set(Array.from({ length: 20 }, (_, i) => run(style, i).items.map((it) => it.type)).flat());
  assert.ok(types('industrial').has('container'));
  assert.ok(!types('town').has('container'));
  assert.ok(types('town').has('flowerBed'));
});

test('a block with a lawn has hedge, picket or chain sections with a gate left in the line', () => {
  const rng = createRng(2);
  let withGate = 0;
  for (let i = 0; i < 20; i++) {
    const out = plan.planBlock({
      block: { x: 10, z: 10 },
      building: null,
      style: 'town',
      rng,
      taken: [],
    });
    assert.ok(
      out.runs.length > 0 && out.runs.length < 20,
      'a gate leaves less than the four full sides',
    );
    assert.ok(out.runs.every((r) => ['hedge', 'picket'].includes(r.kind)));
    if (out.runs.length < 20) withGate++;
  }
  assert.equal(withGate, 20);
  const pad = plan.planBlock({
    block: { x: 10, z: 10 },
    building: null,
    style: 'industrial',
    rng,
    taken: [],
  });
  assert.ok(pad.runs.every((r) => r.kind === 'chain'));
});

test('the manholes are in the lanes, never on the centre line', () => {
  const holes = plan.planManholes({ m: 3, rng: createRng(4), count: 30 });
  assert.equal(holes.length, 30);
  for (const h of holes) {
    const lanes = [h.x, h.z].map((c) => Math.abs(c - STREET_PITCH * Math.round(c / STREET_PITCH)));
    assert.ok(Math.min(...lanes) > 0.5 && Math.min(...lanes) < ROAD_WIDTH / 2, `lane ${lanes}`);
  }
});

test('streets.js still exports the grid and lot helpers the older code uses', async () => {
  const mod = await import(src('layouts/streets.js'));
  for (const name of [
    'streetGrid',
    'lotPosition',
    'sidewalkSpot',
    'clearOfBuildings',
    'buildStreets',
  ]) {
    assert.equal(typeof mod[name], 'function', name);
  }
  assert.equal(mod.STREET_PITCH, 20);
  assert.equal(mod.ROAD_WIDTH, 6);
  assert.equal(mod.BLOCK, 14);
});
