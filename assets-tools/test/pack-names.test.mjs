import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyByNames,
  detectVariants,
  resolutionBucket,
  spriteImages,
  words,
} from '../src/lib/pack-names.mjs';

const img = (rel, size, h = size) => ({ rel, w: size, h });
const many = (dir, n, size, stem = 'tile') =>
  Array.from({ length: n }, (_, i) =>
    img(`${dir}/${stem}_${String(i).padStart(4, '0')}.png`, size),
  );
const features = (over = {}) => ({
  folders: [],
  images: [],
  models: {},
  audio: 0,
  fonts: 0,
  previews: 0,
  atlases: 0,
  ...over,
});

test('words normalises composed words', () => {
  assert.deepEqual(words('Sci-Fi top-down pixel_art'), ['scifi', 'topdown', 'pixelart']);
  assert.deepEqual(words('slimeBlue_walk'), ['slime', 'blue', 'walk']);
});

test('resolution buckets', () => {
  assert.deepEqual([16, 17, 32, 64, 96, 97, 256].map(resolutionBucket), [
    'tiny',
    'small',
    'small',
    'medium',
    'medium',
    'large',
    'large',
  ]);
  assert.equal(resolutionBucket(null), null);
});

test('Platformer Pack Redux: cartoon, side view, grassland, HD', () => {
  const c = classifyByNames(
    {
      id: 'kenney-platformer-pack-redux',
      name: 'Platformer Pack Redux',
      kind: 'sprite',
      tags: ['2d', 'platformer', 'cartoon', 'characters', 'tiles', 'enemies', 'items'],
    },
    features({
      folders: [
        'PNG',
        'PNG/Enemies',
        'PNG/Players',
        'PNG/Tiles',
        'PNG/Ground/Sand',
        'Spritesheets',
      ],
      images: [
        ...many('PNG/Tiles', 20, 128),
        ...many('PNG/Enemies', 10, 128, 'slime'),
        img('Spritesheets/sheet.png', 2048),
        img('PNG/Backgrounds/bg.png', 1024),
      ],
    }),
  );
  assert.equal(c.role, 'theme');
  assert.equal(c.dimension, '2d');
  assert.deepEqual(c.styles, ['cartoon']);
  assert.deepEqual(c.views, ['side']);
  assert.deepEqual(c.themes, ['grassland']);
  assert.equal(c.resolution, 'large');
  assert.equal(c.tileSize, 128);
  assert.ok(['characters', 'enemies', 'tiles', 'items'].every((x) => c.contents.includes(x)));
  assert.equal(c.usable, true);
  assert.equal(c.classification.uncertain, false);
});

test('Tiny Dungeon: pixel-art, top-down, dungeon, tiny 16 px tiles', () => {
  const c = classifyByNames(
    {
      id: 'kenney-tiny-dungeon',
      name: 'Tiny Dungeon',
      kind: 'tileset',
      tags: ['2d', 'topdown', 'dungeon', 'pixel-art', 'rpg'],
    },
    features({
      folders: ['Tiles', 'Tilemap', 'Tiled'],
      images: [...many('Tiles', 120, 16), img('Tilemap/tilemap.png', 192, 176)],
    }),
  );
  assert.deepEqual(c.styles, ['pixel-art']);
  assert.deepEqual(c.views, ['topdown']);
  assert.deepEqual(c.themes, ['dungeon']);
  assert.equal(c.resolution, 'tiny');
  assert.equal(c.tileSize, 16);
  assert.ok(c.contents.includes('tiles'));
});

test('Scribble Dungeons: hand-drawn, theme dungeon, Default/Double resolution folders', () => {
  const c = classifyByNames(
    {
      id: 'kenney-scribble-dungeons',
      name: 'Scribble Dungeons',
      kind: 'tileset',
      tags: ['2d', 'dungeon', 'hand-drawn', 'sketch'],
      classify: { views: ['topdown'] },
    },
    features({
      folders: ['PNG', 'PNG/Default (64px)', 'PNG/Double (128px)', 'PNG/Default (64px)/Characters'],
      images: [
        ...many('PNG/Default (64px)/Characters', 10, 64),
        ...many('PNG/Double (128px)/Characters', 10, 128),
      ],
    }),
  );
  assert.deepEqual(c.styles, ['hand-drawn']);
  assert.deepEqual(c.themes, ['dungeon']);
  assert.equal(c.preferredPrefix, 'PNG/Default (64px)');
  assert.equal(c.resolution, 'medium');
  assert.deepEqual(c.views, ['topdown']);
  assert.equal(c.classification.source, 'override');
  assert.equal(c.classification.uncertain, false);
});

test('Pixel Shmup: pixel-art, space', () => {
  const c = classifyByNames(
    {
      id: 'kenney-pixel-shmup',
      name: 'Pixel Shmup',
      kind: 'sprite',
      tags: ['2d', 'shooter', 'space', 'pixel-art', 'shmup'],
    },
    features({ folders: ['Ships', 'Tiles'], images: many('Ships', 30, 16, 'ship') }),
  );
  assert.deepEqual(c.styles, ['pixel-art']);
  assert.deepEqual(c.themes, ['space']);
  assert.deepEqual(c.views, ['topdown']);
  assert.ok(c.contents.includes('vehicles'));
});

test('Emotes pack: support pack with Pixel and Vector variants', () => {
  const c = classifyByNames(
    {
      id: 'kenney-emotes-pack',
      name: 'Emotes Pack',
      kind: 'sprite',
      tags: ['2d', 'emotes', 'icons', 'ui'],
    },
    features({
      folders: ['PNG', 'PNG/Pixel', 'PNG/Vector', 'Vector'],
      images: [...many('PNG/Pixel', 10, 16), ...many('PNG/Vector', 10, 64)],
    }),
  );
  assert.equal(c.role, 'support');
  assert.deepEqual(c.styles.sort(), ['cartoon', 'pixel-art']);
  assert.deepEqual(c.variants, [
    { style: 'pixel-art', pathPrefix: 'PNG/Pixel' },
    { style: 'cartoon', pathPrefix: 'PNG/Vector' },
  ]);
  assert.deepEqual(c.themes, []);
  assert.equal(c.classification.uncertain, false);
});

test('3D kit: glTF available -> cartoon-3d, usable; Quaternius FBX only -> low-poly, unusable', () => {
  const kit = classifyByNames(
    {
      id: 'kenney-castle-kit',
      name: 'Castle Kit',
      kind: 'model',
      tags: ['3d', 'castle', 'medieval'],
    },
    features({ models: { glb: 60, fbx: 60, obj: 60 }, previews: 3 }),
  );
  assert.equal(kit.dimension, '3d');
  assert.deepEqual(kit.styles, ['cartoon-3d']);
  assert.deepEqual(kit.views, ['3d']);
  assert.deepEqual(kit.themes, ['castle']);
  assert.equal(kit.usable, true);
  assert.deepEqual(kit.formats, ['glb', 'fbx', 'obj']);
  assert.equal(kit.resolution, null);

  const q = classifyByNames(
    {
      id: 'quaternius-nature-pack-vol3',
      name: 'Nature Pack Vol 3',
      kind: 'model',
      tags: ['3d', 'nature', 'trees', 'low-poly'],
    },
    features({ models: { fbx: 40 } }),
  );
  assert.deepEqual(q.styles, ['low-poly']);
  assert.equal(q.usable, false);
  assert.ok(q.classification.reasons.includes('not-gltf'));
  assert.deepEqual(q.themes, ['forest']);
});

test('sound and music packs get the audio role and no theme', () => {
  const c = classifyByNames(
    { id: 'kenney-interface-sounds', name: 'Interface Sounds', kind: 'sound', tags: ['sfx', 'ui'] },
    features({ audio: 100 }),
  );
  assert.equal(c.role, 'audio');
  assert.equal(c.dimension, null);
  assert.deepEqual([c.styles, c.themes, c.views], [[], [], []]);
  assert.equal(c.classification.uncertain, false);
});

test('UI packs have the ui role and view', () => {
  const c = classifyByNames(
    { id: 'kenney-ui-pack', name: 'UI Pack', kind: 'ui', tags: ['ui', 'buttons', 'cartoon'] },
    features({ images: many('PNG/Grey', 20, 49, 'button') }),
  );
  assert.equal(c.role, 'ui');
  assert.deepEqual(c.views, ['ui']);
  assert.deepEqual(c.themes, []);
});

test('an ambiguous pack is flagged uncertain with reasons, an override clears it', () => {
  const src = { id: 'mystery-pack', name: 'Mystery Pack', kind: 'sprite', tags: ['2d'] };
  const f = features({ images: many('img', 12, 64, 'thing') });
  const c = classifyByNames(src, f);
  assert.equal(c.classification.uncertain, true);
  assert.ok(c.classification.reasons.includes('no-style') || c.styles.length === 0);
  assert.ok(c.classification.reasons.includes('no-theme'));
  assert.ok(c.classification.confidence < 0.5);

  const fixed = classifyByNames(
    { ...src, classify: { styles: ['cartoon'], themes: ['candy'], views: ['side'] } },
    f,
  );
  assert.equal(fixed.classification.uncertain, false);
  assert.equal(fixed.classification.source, 'override');
  assert.deepEqual([fixed.styles, fixed.themes, fixed.views], [['cartoon'], ['candy'], ['side']]);
});

test('contradictory style words without variant folders are uncertain', () => {
  const c = classifyByNames(
    {
      id: 'odd-pack',
      name: 'Odd Pack',
      kind: 'sprite',
      tags: ['2d', 'platformer', 'pixel-art', 'cartoon', 'grass'],
    },
    features({ images: many('a', 20, 32) }),
  );
  assert.equal(c.classification.uncertain, true);
  assert.ok(c.classification.reasons.includes('style-contradiction'));
});

test('a 3D kit declared as sprites in sources.json is seen as 3D from its files', () => {
  const c = classifyByNames(
    {
      id: 'kenney-mini-arcade',
      name: 'Mini Arcade',
      kind: 'sprite',
      tags: ['2d', 'arcade', 'pixel-art'],
    },
    features({ models: { glb: 30, fbx: 30 }, images: [img('Models/Textures/colormap.png', 16)] }),
  );
  assert.equal(c.dimension, '3d');
  assert.deepEqual(c.styles, ['cartoon-3d']);
});

test('variant folder detection', () => {
  const v = detectVariants([
    'PNG',
    'PNG/Default',
    'PNG/Retina',
    'PNG/Pixel',
    'PNG/Vector',
    'Vector',
  ]);
  assert.equal(v.preferredPrefix, 'PNG/Default');
  assert.equal(v.styleVariants?.[0].pathPrefix, 'PNG/Pixel');
  // Default folders spread over several categories give no single prefix.
  assert.equal(
    detectVariants(['S/A/Default', 'S/A/Double', 'S/B/Default', 'S/B/Double']).preferredPrefix,
    undefined,
  );
  assert.equal(detectVariants(['Default', 'Tiles']).preferredPrefix, undefined);
});

test('spriteImages ignores sheets, double-size copies and huge backgrounds', () => {
  const images = [
    img('PNG/Default/a.png', 64),
    img('PNG/Retina/a.png', 128),
    img('Spritesheets/s.png', 2048),
    img('PNG/Default/bg.png', 1024),
  ];
  assert.deepEqual(
    spriteImages(images, 'PNG/Default').map((i) => i.rel),
    ['PNG/Default/a.png'],
  );
  assert.deepEqual(
    spriteImages(images).map((i) => i.rel),
    ['PNG/Default/a.png'],
  );
});
