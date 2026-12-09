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

test('Desert Shooter critters are heroes: 4 per sheet, walk of two frames, idle shared (GB-027)', () => {
  const lib = 'kenney-desert-shooter-pack';
  const tile = (dir, n) =>
    entry(lib, `PNG/${dir}/Tiles/tile_${String(n).padStart(4, '0')}.png`, {
      width: 24,
      height: 24,
    });
  const entries = [
    ...Array.from({ length: 16 }, (_, n) => tile('Players', n)),
    ...Array.from({ length: 16 }, (_, n) => tile('Enemies', n)),
    entry(lib, 'PNG/Tiles/Tiles/tile_0065.png', { width: 16, height: 16 }),
  ];
  const heroes = buildHeroes(entries);
  assert.equal(heroes.length, 4);
  for (const h of heroes) {
    assert.equal(h.library, lib);
    assert.deepEqual(h.views, ['topdown']);
    assert.equal(h.pixelArt, true);
    assert.equal(h.frames.walk.length, 2);
    assert.equal(h.frames.idle.length, 1);
    assert.equal(h.frames.hurt.length, 1);
    assert.ok(h.image.includes('/Players/'));
  }
  assert.equal(heroes[0].image, `${lib}/PNG/Players/Tiles/tile_0000.png`);
  assert.deepEqual(heroes[1].frames.walk, [
    `${lib}/PNG/Players/Tiles/tile_0004.png`,
    `${lib}/PNG/Players/Tiles/tile_0005.png`,
  ]);
});

const tile = (library, dir, n, extra = {}) =>
  entry(library, `${dir}/tile_${String(n).padStart(4, '0')}.png`, {
    kind: 'tileset',
    width: 16,
    height: 16,
    ...extra,
  });

test('characters of plain tile-sheet packs become heroes (GB-033)', () => {
  const farm = [108, 109, 110, 120].map((n) => tile('kenney-tiny-farm', 'Tiles', n));
  const battle = [105, 106, 107, 108, 124, 125, 160, 161].map((n) =>
    tile('kenney-tiny-battle', 'Tiles', n),
  );
  const pirates = [123, 124, 125, 126, 127, 128].map((n) =>
    tile('kenney-monochrome-pirates', 'Default/Tiles', n),
  );
  // RPG Urban: 27 columns; the first person starts at row 0 (columns 23 to 26), the second at row 3.
  const urban = [23, 24, 25, 51, 78, 105, 132, 159, 24 + 27 * 4].map((n) =>
    tile('kenney-rpg-urban-pack', 'Tiles', n),
  );
  const heroes = buildHeroes([...farm, ...battle, ...pirates, ...urban]);
  const of = (lib) => heroes.filter((h) => h.library === lib);

  assert.deepEqual(
    of('kenney-tiny-farm').map((h) => h.name.en),
    ['Farm girl', 'Farmer with a hat'],
  );
  const green = of('kenney-tiny-battle').find((h) => h.name.en === 'Green soldier');
  assert.deepEqual(green.frames.walk, [
    'kenney-tiny-battle/Tiles/tile_0124.png',
    'kenney-tiny-battle/Tiles/tile_0125.png',
  ]);
  assert.equal(green.pixelArt, true);
  assert.equal(of('kenney-tiny-battle').length, 2, 'only soldiers, not the neighbouring tiles');
  assert.deepEqual(
    of('kenney-monochrome-pirates').map((h) => h.name.en),
    ['Mermaid', 'Pirate', 'Pirate captain', 'Pirate sailor'],
  );
  const people = of('kenney-rpg-urban-pack');
  assert.equal(people.length, 2, 'the front column of two blocks, nothing else');
  const first = people.find((h) => h.name.en === 'Red-haired girl in green');
  assert.equal(first.image, 'kenney-rpg-urban-pack/Tiles/tile_0024.png');
  assert.deepEqual(first.frames.walk, [
    'kenney-rpg-urban-pack/Tiles/tile_0051.png',
    'kenney-rpg-urban-pack/Tiles/tile_0078.png',
  ]);
  for (const h of [...of('kenney-tiny-farm'), ...people]) {
    assert.ok(h.views.length > 0);
    assert.ok(!/[_.]|\d/.test(h.name.fr + h.name.en), 'no file-like name');
  }
});

test('hand-drawn characters of the scribble packs become heroes (GB-038)', () => {
  const dungeons = 'kenney-scribble-dungeons/PNG/Default (64px)/Characters';
  const expansion = 'kenney-scribble-platformer-expansion/PNG/Default';
  const entries = [
    entry('kenney-scribble-dungeons', 'PNG/Default (64px)/Characters/green_character.png'),
    entry('kenney-scribble-dungeons', 'PNG/Default (64px)/Characters/green_hand.png'),
    entry('kenney-scribble-dungeons', 'PNG/Default (64px)/dragon.png'),
    entry('kenney-scribble-platformer-expansion', 'PNG/Default/character_round_red.png'),
    entry('kenney-scribble-platformer-expansion', 'PNG/Default/character_rectangle_yellow.png'),
    entry('kenney-scribble-platformer-expansion', 'PNG/Default/star.png'),
    entry('kenney-scribble-platformer-expansion', 'PNG/Large (2)/character_round_red.png'),
  ].map((e) => ({ ...e, kind: e.library === 'kenney-scribble-dungeons' ? 'tileset' : 'sprite' }));
  const heroes = buildHeroes(entries);
  assert.deepEqual(heroes.map((h) => h.name.en).sort(), [
    'Green pawn',
    'Red round buddy',
    'Yellow block buddy',
  ]);
  const pawn = heroes.find((h) => h.name.en === 'Green pawn');
  assert.equal(pawn.image, `${dungeons}/green_character.png`);
  assert.deepEqual(pawn.views, ['topdown']);
  assert.ok(pawn.tags.includes('hand-drawn'));
  const round = heroes.find((h) => h.name.en === 'Red round buddy');
  assert.equal(round.image, `${expansion}/character_round_red.png`);
  assert.ok(round.views.includes('side'));
});

test('the base Pixel Platformer pack gives five little astronauts with a two-picture walk (GB-052)', () => {
  const lib = 'kenney-pixel-platformer';
  const entries = [
    // Characters sheet (24 px): walkers 0-7, spiky ball 8, beige walker 9-10, enemies 11 and more.
    ...Array.from({ length: 27 }, (_, n) =>
      tile(lib, 'Tiles/Characters', n, { width: 24, height: 24 }),
    ),
    // Plain tiles of the same pack are not characters.
    tile(lib, 'Tiles', 4, { width: 18, height: 18 }),
  ];
  const heroes = buildHeroes(entries).filter((h) => h.library === lib);
  assert.equal(heroes.length, 5);
  for (const h of heroes) {
    assert.deepEqual(h.views, ['side']);
    assert.equal(h.pixelArt, true);
    assert.equal(h.frames.walk.length, 2);
    assert.equal(h.frames.idle.length, 1);
    assert.ok(h.image.includes('/Tiles/Characters/'));
  }
  assert.deepEqual(heroes.map((h) => h.name.en).slice(0, 2), [
    'Little green astronaut',
    'Little blue astronaut',
  ]);
  assert.deepEqual(heroes.at(-1).frames.walk, [
    `${lib}/Tiles/Characters/tile_0009.png`,
    `${lib}/Tiles/Characters/tile_0010.png`,
  ]);
});

test('heroes of sheet-only packs are rectangles of the sheet (GB-064)', async () => {
  const shared = await import('../../packages/shared/src/heroes.ts');
  const roles = await import('../../packages/shared/src/pack-roles.ts');
  const sheet = (id) => `${roles.SHEETS[id].pack}/${roles.SHEETS[id].path}`;
  const entries = ['redux', 'oneBit'].map((id) =>
    entry(roles.SHEETS[id].pack, roles.SHEETS[id].path, {
      kind: 'tileset',
      width: 692,
      height: 692,
    }),
  );
  const heroes = buildHeroes(entries);
  assert.equal(heroes.length, 13);
  const redux = heroes.filter((h) => h.library === 'kenney-platformer-art-pixel-redux');
  assert.equal(redux.length, 5);
  for (const h of redux) {
    assert.equal(h.image, sheet('redux'));
    assert.equal(h.keyColor, '#5e81a2');
    assert.deepEqual(h.views, ['side']);
    assert.equal(h.frames.walk.length, 2);
    assert.equal(h.frameRects.walk.length, 2);
    assert.deepEqual(h.imageRect, h.frameRects.idle[0]);
    assert.deepEqual([h.width, h.height], [h.imageRect.w, h.imageRect.h]);
  }
  const bit = heroes.filter((h) => h.library === 'kenney-1-bit-pack');
  assert.equal(bit.length, 8);
  for (const h of bit) {
    assert.equal(h.keyColor, undefined); // transparent sheet
    assert.equal(h.imageRect.w, 16);
    assert.equal(h.imageRect.x % 16, 0);
    assert.equal(h.imageRect.y % 16, 0);
  }
  // The index is valid and a hero never shares a name with another one.
  const index = { version: 1, generatedAt: new Date().toISOString(), heroes };
  assert.ok(shared.HeroIndexSchema.safeParse(index).success);
  assert.equal(new Set(heroes.map((h) => h.name.fr)).size, heroes.length);
  // Without the sheet in the manifest there is no hero.
  assert.equal(buildHeroes([entry('kenney-1-bit-pack', 'Sample.png')]).length, 0);
});

test('a hero whose frame rectangles do not match its frames is refused (GB-064)', async () => {
  const shared = await import('../../packages/shared/src/heroes.ts');
  const entries = [
    entry('kenney-platformer-art-pixel-redux', 'spritesheet.png', { kind: 'sprite' }),
  ];
  const [hero] = buildHeroes(entries);
  assert.ok(shared.HeroEntrySchema.safeParse(hero).success);
  const broken = { ...hero, frameRects: { ...hero.frameRects, walk: [hero.frameRects.walk[0]] } };
  assert.equal(shared.HeroEntrySchema.safeParse(broken).success, false);
});

test('Pixel Shmup ships become top-view heroes whose nose points up (GB-065)', () => {
  const entries = ['0000', '0003', '0007'].map((n) =>
    entry('kenney-pixel-shmup', `Ships/ship_${n}.png`, { width: 32, height: 32 }),
  );
  entries.push(entry('kenney-pixel-shmup', 'Tiles/tile_0000.png'));
  const heroes = buildHeroes(entries);
  assert.equal(heroes.length, 3);
  for (const h of heroes) {
    assert.equal(h.facing, 'rotate-up');
    assert.deepEqual(h.views, ['topdown']);
    assert.equal(h.pixelArt, true);
    assert.ok(!/[_.]|\d/.test(h.name.fr + h.name.en));
  }
});

test('composed elements become heroes: right-facing, one per group, best variant (GB-100)', () => {
  const lib = 'fake-city';
  const made = (id, element, size = [36, 24]) => ({
    element: {
      id,
      name: { fr: 'Voiture', en: 'Car' },
      tags: ['car', 'vehicle'],
      roles: ['hero', 'decor'],
      origin: 'curated',
      ...element,
    },
    path: `${lib}/_composed/${id}.png`,
    width: size[0],
    height: size[1],
  });
  const elements = [
    made('car-left', { group: 'car', direction: 'left' }),
    made('car-front', { group: 'car', direction: 'front' }),
    made('car-right', { group: 'car', direction: 'right' }),
    made('plane-top', { group: 'plane', direction: 'top', name: { fr: 'Avion', en: 'Plane' } }),
    made('bus-left', { group: 'bus', direction: 'left', name: { fr: 'Bus', en: 'Bus' } }),
    made('bus-flipped', {
      group: 'bus2',
      direction: 'left',
      flipX: true,
      name: { fr: 'Bus 2', en: 'Bus 2' },
    }),
    made('tree', { roles: ['decor'], name: { fr: 'Arbre', en: 'Tree' } }),
  ];
  const entries = elements.map((m) =>
    entry(lib, `_composed/${m.element.id}.png`, { width: 36, height: 24 }),
  );
  const heroes = buildHeroes(entries, () => false, [{ pack: lib, pixelArt: true, elements }]);
  assert.deepEqual(
    heroes.map((h) => [h.id, h.facing]),
    [
      ['fake-city/bus-flipped', 'side'],
      ['fake-city/car-right', 'side'],
      ['fake-city/plane-top', 'rotate'],
    ],
  );
  const car = heroes.find((h) => h.id === 'fake-city/car-right');
  assert.equal(car.pixelArt, true);
  assert.equal(car.composite, 'fake-city/car-right');
  assert.deepEqual(car.views, ['topdown']);
  assert.deepEqual(car.frames, { idle: ['fake-city/_composed/car-right.png'] });
  assert.equal(car.image, 'fake-city/_composed/car-right.png');
  assert.equal(car.imageRect, undefined);
  assert.equal(car.keyColor, undefined);
  assert.equal(car.source, 'https://opengameart.org/content/x');
  assert.equal(car.author, 'Kenney');
  assert.deepEqual([car.width, car.height], [36, 24]);
  assert.ok(car.tags.includes('2d') && car.tags.includes('vehicle'));
  // Not pixel art: the flag is left out.
  const plain = buildHeroes(entries, () => false, [{ pack: lib, pixelArt: false, elements }]);
  assert.equal(plain[0].pixelArt, undefined);

  // Views (GB-139): the element's own, else the play views of the pack (not `ui` / `3d`), else topdown.
  const viewsOf = (pack, el) =>
    buildHeroes(entries, () => false, [
      {
        pack: lib,
        pixelArt: true,
        ...pack,
        elements: elements.map((m) => ({ ...m, element: { ...m.element, ...el } })),
      },
    ]).find((h) => h.id === 'fake-city/car-right').views;
  assert.deepEqual(viewsOf({ views: ['side', 'topdown', 'ui'] }, {}), ['side', 'topdown']);
  assert.deepEqual(viewsOf({ views: ['3d'] }, {}), ['topdown']);
  assert.deepEqual(viewsOf({ views: ['topdown'] }, { views: ['side'] }), ['side']);
});

test('two composed heroes with the same name are numbered (GB-100)', () => {
  const lib = 'fake-city';
  const made = (id) => ({
    element: {
      id,
      name: { fr: 'Voiture', en: 'Car' },
      tags: [],
      roles: ['hero'],
      direction: 'right',
      group: id,
      origin: 'curated',
    },
    path: `${lib}/_composed/${id}.png`,
    width: 36,
    height: 24,
  });
  const elements = [made('a'), made('b')];
  const entries = elements.map((m) => entry(lib, `_composed/${m.element.id}.png`));
  const heroes = buildHeroes(entries, () => false, [{ pack: lib, pixelArt: true, elements }]);
  assert.deepEqual(
    heroes.map((h) => h.name.en),
    ['Car', 'Car 2'],
  );
});
