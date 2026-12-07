import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHeroes, uniqueNames } from '../src/lib/heroes.mjs';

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

test('hero names are unique within a dimension, in both languages (GB-020)', () => {
  const m = (lib, key) => entry(lib, `Models/GLB format/character-${key}.glb`, { kind: 'model' });
  const blocky = 'abcdefghijklmnopqr'.split('').map((k) => m('kenney-blocky-characters', k));
  const mini = ['male-c', 'male-d', 'male-f', 'robot', 'alien', 'knight', 'zombie'].map((k) =>
    m('kenney-mini-characters', k),
  );
  const heroes = buildHeroes([...blocky, ...mini], () => true);
  assert.ok(heroes.length > 20);
  for (const lng of ['fr', 'en']) {
    const names = heroes.map((h) => h.name[lng]);
    assert.equal(new Set(names).size, names.length);
  }
});

test('uniqueNames numbers the later duplicates of the same dimension only', () => {
  const h = (id, dimension, name) => ({ id, dimension, name: { fr: name, en: name } });
  const out = uniqueNames([h('a', '2d', 'Zombie'), h('b', '3d', 'Zombie'), h('c', '2d', 'Zombie')]);
  assert.deepEqual(
    out.map((x) => x.name.en),
    ['Zombie', 'Zombie', 'Zombie 2'],
  );
});
