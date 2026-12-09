import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import { fakeSources } from './fake-sources.mjs';

// Recipes (GB-136, GB-137): characters made of loose parts, buildings made of tiles.

const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.mjs');
const PACK = 'fake-parts';
const SHEET = 'Tilemap/tiles.png';
const SOURCE_SHA = 'cd'.repeat(32);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** A solid picture of `w` x `h` pixels. */
function solid(w, h, [r, g, b, a = 255]) {
  const png = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) png.data.set([r, g, b, a], i * 4);
  return PNG.sync.write(png);
}

/** A sheet of 4 x 2 tiles of 8 px (no margin): tile (c, r) is the grey level 20 * (c + 4r) + 20. */
function makeTiles() {
  const png = new PNG({ width: 32, height: 16 });
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 32; x++) {
      const v = 20 * (Math.floor(x / 8) + 4 * Math.floor(y / 8)) + 20;
      png.data.set([v, v, v, 255], (y * 32 + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

const COLORS = { red: [220, 40, 40], blue: [40, 40, 220] };

function setup() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-recipes-'));
  const root = path.join(data, 'assets');
  const recipes = path.join(data, 'recipes');
  const pack = path.join(root, PACK);
  fs.mkdirSync(path.join(pack, 'Parts'), { recursive: true });
  fs.mkdirSync(path.join(pack, 'Tilemap'), { recursive: true });
  for (const [name, rgb] of Object.entries(COLORS)) {
    fs.writeFileSync(path.join(pack, 'Parts', `body_${name}.png`), solid(20, 20, rgb));
    // The arm is 6 x 10, pinned to the right edge of the body.
    fs.writeFileSync(path.join(pack, 'Parts', `arm_${name}.png`), solid(6, 10, rgb));
  }
  fs.writeFileSync(path.join(pack, 'Parts', 'eye.png'), solid(4, 4, [255, 255, 255]));
  const tiles = makeTiles();
  fs.writeFileSync(path.join(pack, SHEET), tiles);
  fs.writeFileSync(
    path.join(pack, '_pack.json'),
    JSON.stringify({
      complete: true,
      id: PACK,
      name: 'Fake Parts',
      kind: 'sprite',
      tags: ['2d', 'characters', 'cartoon'],
      license: 'CC0',
      page: 'https://opengameart.org/content/fake-parts',
      author: 'Kenney',
      files: 7,
      sources: [{ url: 'https://opengameart.org/y.zip', sha256: SOURCE_SHA, size: 1 }],
    }),
  );
  fs.mkdirSync(recipes, { recursive: true });
  const run = () =>
    spawnSync(
      process.execPath,
      [
        INDEX,
        '--no-thumbs',
        '--sources',
        fakeSources(data),
        '--composites',
        path.join(data, 'curated'),
        '--recipes',
        recipes,
      ],
      { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8' },
    );
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  return { data, root, recipes, tiles, run, read };
}

const characterRecipe = (over = {}) => ({
  kind: 'character',
  id: 'blob',
  name: { fr: 'Blob {color}', en: '{color} blob' },
  roles: ['hero', 'enemy'],
  tags: ['character'],
  direction: 'front',
  variants: [
    { id: 'red', color: { fr: 'rouge', en: 'red' }, tokens: { c: 'red' } },
    { id: 'blue', color: { fr: 'bleu', en: 'blue' }, tokens: { c: 'blue' } },
  ],
  layers: [
    { file: 'Parts/arm_{c}.png', pin: [0, 0.5], at: { to: 'body', x: 1, y: 0.5 } },
    { name: 'body', file: 'Parts/body_{c}.png' },
    { file: 'Parts/eye.png', pin: [0.5, 0.5], at: { to: 'body', x: 0.5, y: 0.3 } },
  ],
  ...over,
});

const buildingRecipe = (tiles) => ({
  kind: 'building',
  id: 'hut',
  name: { fr: 'Cabane {style}', en: '{style} hut' },
  roles: ['decor'],
  tags: ['building'],
  direction: 'front',
  sheet: { path: SHEET, cell: 8, pitch: 8, sha256: sha(tiles) },
  styles: [
    {
      id: 'grey',
      name: { fr: 'grise', en: 'grey' },
      roofTop: { left: [0, 0], mid: [1, 0], right: [2, 0] },
      roofBottom: { left: [0, 0], mid: [1, 0], right: [2, 0] },
      wall: { left: [0, 1], mid: [1, 1], right: [2, 1] },
      door: [3, 1],
    },
  ],
  sizes: [{ w: 3, h: 3 }],
});

const write = (t, recipes) =>
  fs.writeFileSync(
    path.join(t.recipes, `${PACK}.json`),
    JSON.stringify({ version: 1, pack: PACK, recipes }),
  );

test('index assembles characters from loose parts and buildings from tiles', () => {
  const t = setup();
  write(t, [characterRecipe(), buildingRecipe(t.tiles)]);
  const r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Composed 3 elements in 1 packs/);
  assert.match(r.stdout, /Composites index validated/);

  // The red blob: arm (6 wide) pinned to the right edge of the 20 x 20 body, a white eye on top.
  const red = PNG.sync.read(fs.readFileSync(path.join(t.root, PACK, '_composed', 'blob-red.png')));
  assert.deepEqual([red.width, red.height], [26, 20]);
  const px = (x, y) =>
    Array.from(red.data.subarray((y * red.width + x) * 4, (y * red.width + x) * 4 + 4));
  assert.deepEqual(px(1, 19), [...COLORS.red, 255]);
  assert.deepEqual(px(23, 10), [...COLORS.red, 255]);
  assert.deepEqual(px(10, 6), [255, 255, 255, 255]);
  assert.equal(px(23, 2)[3], 0, 'the arm is only as high as itself');
  const blue = PNG.sync.read(
    fs.readFileSync(path.join(t.root, PACK, '_composed', 'blob-blue.png')),
  );
  assert.deepEqual(Array.from(blue.data.subarray(0, 4)), [...COLORS.blue, 255]);

  // 3 x 3 tiles of 8 px.
  const hut = PNG.sync.read(
    fs.readFileSync(path.join(t.root, PACK, '_composed', 'hut-grey-3x3.png')),
  );
  assert.deepEqual([hut.width, hut.height], [24, 24]);
  // Top row = tile (0,0) (grey 20), the middle of the ground row is the door (3,1) = grey 140.
  assert.equal(hut.data[0], 20);
  assert.equal(hut.data[(20 * 24 + 12) * 4], 20 * 7 + 20);

  const index = t.read('composites.json');
  assert.equal(index.packs[PACK].source, 'curated');
  assert.deepEqual(
    index.packs[PACK].elements.map((e) => [e.id, e.group, e.name.fr]),
    [
      ['blob-red', undefined, 'Blob rouge'],
      ['blob-blue', undefined, 'Blob bleu'],
      ['hut-grey-3x3', 'hut-grey', 'Cabane grise 3x3'],
    ],
  );
  const heroes = t.read('heroes.json').heroes;
  assert.deepEqual(heroes.map((h) => h.id).sort(), [`${PACK}/blob-blue`, `${PACK}/blob-red`]);
  assert.ok(heroes.every((h) => h.facing === 'front'));
  const manifest = t.read('manifest.json');
  const entry = manifest.entries.find((e) => e.path === `${PACK}/_composed/hut-grey-3x3.png`);
  assert.ok(entry.tags.includes('composed') && entry.tags.includes('building'));
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('a recipe with a missing file leaves that element out with a warning, the others stay', () => {
  const t = setup();
  write(t, [
    characterRecipe({
      variants: [
        { id: 'red', color: { fr: 'rouge', en: 'red' }, tokens: { c: 'red' } },
        { id: 'green', color: { fr: 'vert', en: 'green' }, tokens: { c: 'green' } },
      ],
    }),
  ]);
  const r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr + r.stdout, /blob-green: not assembled/);
  assert.match(r.stdout, /Composed 1 elements/);
  assert.ok(!fs.existsSync(path.join(t.root, PACK, '_composed', 'blob-green.png')));
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('a building recipe made for another sheet is ignored, an invalid file too', () => {
  const t = setup();
  const recipe = buildingRecipe(t.tiles);
  recipe.sheet.sha256 = 'f'.repeat(64);
  write(t, [recipe, characterRecipe()]);
  let r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr + r.stdout, /sheet Tilemap\/tiles.png missing or changed/);
  assert.match(r.stdout, /Composed 2 elements/);
  fs.writeFileSync(path.join(t.recipes, `${PACK}.json`), '{"version":1,"pack":"x","recipes":[]}');
  r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr + r.stdout, /invalid recipes, ignored/);
  assert.ok(!fs.existsSync(path.join(t.root, PACK, '_composed')));
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('a second run rewrites no picture, and removing the recipes deletes the pictures', () => {
  const t = setup();
  write(t, [characterRecipe()]);
  t.run();
  const file = path.join(t.root, PACK, '_composed', 'blob-red.png');
  const first = fs.statSync(file).mtimeMs;
  t.run();
  assert.equal(fs.statSync(file).mtimeMs, first);
  fs.rmSync(path.join(t.recipes, `${PACK}.json`));
  t.run();
  assert.ok(!fs.existsSync(path.join(t.root, PACK, '_composed')));
  assert.deepEqual(t.read('composites.json').packs, {});
  fs.rmSync(t.data, { recursive: true, force: true });
});
