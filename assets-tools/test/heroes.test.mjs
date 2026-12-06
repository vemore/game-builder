import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHeroes } from '../src/lib/heroes.mjs';

const entry = (library, path, extra = {}) => ({
  library,
  path: `${library}/${path}`,
  kind: 'sprite',
  source: 'https://opengameart.org/content/x',
  author: 'Kenney',
  width: 64,
  height: 64,
  ...extra,
});

test('frames of a character are grouped into one hero with animations', () => {
  const lib = 'kenney-platformer-pack-redux';
  const base = 'PNG/Players/128x256/Green/alienGreen_';
  const entries = ['stand', 'walk1', 'walk2', 'jump', 'hit', 'front', 'duck', 'climb1'].map((p) =>
    entry(lib, `${base}${p}.png`),
  );
  const heroes = buildHeroes(entries);
  assert.equal(heroes.length, 1);
  const [h] = heroes;
  assert.equal(h.name.fr, 'Alien vert');
  assert.equal(h.name.en, 'Green alien');
  assert.deepEqual(h.views, ['side']);
  assert.equal(h.frames.walk.length, 2);
  assert.equal(h.frames.jump.length, 1);
  assert.equal(h.image, `${lib}/${base}stand.png`);
  assert.equal(h.license, 'CC0');
});

test('names are never raw file names and every hero has a view', () => {
  const entries = [
    entry('kenney-topdown-shooter', 'PNG/Robot 1/robot1_stand.png'),
    entry('kenney-topdown-shooter', 'PNG/Robot 1/robot1_gun.png'),
    entry('kenney-topdown-shooter', 'PNG/Tiles/tile_01.png'),
    entry('kenney-animal-pack-redux', 'PNG/Round/panda.png'),
    entry('kenney-animal-pack-redux', 'PNG/Round/unknownbeast.png'),
  ];
  const heroes = buildHeroes(entries);
  assert.deepEqual(heroes.map((h) => h.name.en).sort(), ['Panda', 'Robot']);
  for (const h of heroes) {
    assert.ok(h.views.length > 0);
    assert.ok(!/[_.]|\d/.test(h.name.fr + h.name.en), 'no file-like name');
  }
  const robot = heroes.find((h) => h.name.en === 'Robot');
  assert.deepEqual(robot.views, ['topdown']);
  assert.equal(robot.facing, 'rotate');
});

test('3D heroes need their glTF model and a preview picture', () => {
  const model = entry('kenney-cube-pets', 'Models/GLB format/animal-cat.glb', { kind: 'model' });
  assert.equal(buildHeroes([model], () => false).length, 0);
  const [cat] = buildHeroes([model], () => true);
  assert.equal(cat.dimension, '3d');
  assert.deepEqual(cat.views, ['3d']);
  assert.equal(cat.model, model.path);
  assert.ok(cat.tags.includes('cat'));
  assert.equal(cat.image, 'kenney-cube-pets/Previews/animal-cat.png');
});
