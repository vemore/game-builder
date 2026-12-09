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

const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.mjs');
const PACK = 'fake-city';
const SHEET = 'Spritesheet/sheet.png';
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const SOURCE_SHA = 'ab'.repeat(32);
const CHECKSUM = sha(SOURCE_SHA);

/** A sheet of 5 x 3 tiles (16 px, 1 px margin, magenta background) with a 3 x 2 object at (1, 1). */
function makeSheet() {
  const cols = 5;
  const rows = 3;
  const png = new PNG({ width: cols * 17 - 1, height: rows * 17 - 1 });
  for (let y = 0; y < png.height; y++) {
    for (let x = 0; x < png.width; x++) {
      const col = Math.floor(x / 17);
      const row = Math.floor(y / 17);
      const lx = x % 17;
      const ly = y % 17;
      let rgba = [255, 0, 255, 255];
      if (lx < 16 && ly < 16) {
        const ox = (col - 1) * 16 + lx;
        const oy = (row - 1) * 16 + ly;
        if (ox >= 4 && ox <= 43 && oy >= 6 && oy <= 25) {
          rgba = [(ox * 7 + 30) % 220, (oy * 13 + 40) % 220, 120, 255];
        }
      }
      png.data.set(rgba, (y * png.width + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

/** One part per tile of the 3 x 2 object whose top-left tile is (1, 1). */
const parts = Array.from({ length: 6 }, (_, i) => {
  const c = i % 3;
  const r = Math.floor(i / 3);
  return { x: (1 + c) * 17, y: (1 + r) * 17, w: 16, h: 16, dx: c * 16, dy: r * 16 };
});

const element = (id, over = {}) => ({
  id,
  name: { fr: 'Voiture verte', en: 'Green car' },
  group: 'car-green',
  direction: 'right',
  roles: ['hero', 'decor'],
  tags: ['car', 'vehicle', 'green'],
  origin: 'curated',
  parts,
  ...over,
});

const description = (sheet, elements, over = {}) => ({
  version: 1,
  pack: PACK,
  source: 'curated',
  sheet: { path: SHEET, cell: 16, pitch: 17, keyColor: '#ff00ff', sha256: sha(sheet) },
  at: '2026-12-09T10:00:00.000Z',
  elements,
  ...over,
});

function setup() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-composites-'));
  const root = path.join(data, 'assets');
  const curated = path.join(data, 'curated');
  const sheet = makeSheet();
  fs.mkdirSync(path.join(root, PACK, 'Spritesheet'), { recursive: true });
  fs.writeFileSync(path.join(root, PACK, SHEET), sheet);
  fs.writeFileSync(
    path.join(root, PACK, '_pack.json'),
    JSON.stringify({
      complete: true,
      id: PACK,
      name: 'Fake City',
      kind: 'tileset',
      tags: ['2d', 'topdown', 'city', 'pixel-art'],
      license: 'CC0',
      page: 'https://opengameart.org/content/fake-city',
      author: 'Kenney',
      files: 1,
      sources: [{ url: 'https://opengameart.org/x.zip', sha256: SOURCE_SHA, size: 1 }],
    }),
  );
  fs.mkdirSync(curated, { recursive: true });
  const run = () =>
    spawnSync(
      process.execPath,
      [INDEX, '--no-thumbs', '--sources', fakeSources(data), '--composites', curated],
      { env: { ...process.env, DATA_DIR: data }, encoding: 'utf8' },
    );
  const read = (file) => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  return { data, root, curated, sheet, run, read };
}

test('index assembles the elements, indexes them and makes a hero of the car', () => {
  const t = setup();
  fs.writeFileSync(
    path.join(t.curated, `${PACK}.json`),
    JSON.stringify(
      description(t.sheet, [
        element('car-green-right'),
        element('car-green-front', { direction: 'front', roles: ['decor'] }),
      ]),
    ),
  );
  const r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Composites index validated/);
  assert.match(r.stdout, /Composed 2 elements in 1 packs/);

  const file = path.join(t.root, PACK, '_composed', 'car-green-right.png');
  const png = PNG.sync.read(fs.readFileSync(file));
  assert.deepEqual([png.width, png.height], [40, 20]);
  // The background is transparent, the drawing is whole across the margins.
  assert.equal(png.data[3], 255);

  const manifest = t.read('manifest.json');
  const entry = manifest.entries.find((e) => e.path === `${PACK}/_composed/car-green-right.png`);
  assert.ok(entry.tags.includes('composed'));
  assert.ok(entry.tags.includes('vehicle'));
  assert.equal(entry.kind, 'sprite');
  assert.deepEqual([entry.width, entry.height], [40, 20]);

  const heroes = t.read('heroes.json').heroes;
  assert.equal(heroes.length, 1);
  assert.deepEqual(
    {
      id: heroes[0].id,
      facing: heroes[0].facing,
      views: heroes[0].views,
      composite: heroes[0].composite,
      pixelArt: heroes[0].pixelArt,
      image: heroes[0].image,
    },
    {
      id: `${PACK}/car-green-right`,
      facing: 'side',
      views: ['topdown'],
      composite: `${PACK}/car-green-right`,
      pixelArt: true,
      image: `${PACK}/_composed/car-green-right.png`,
    },
  );
  assert.equal(heroes[0].imageRect, undefined);
  assert.equal(heroes[0].keyColor, undefined);
  assert.equal(heroes[0].source, 'https://opengameart.org/content/fake-city');

  const index = t.read('composites.json');
  assert.equal(index.packs[PACK].source, 'curated');
  assert.deepEqual(
    index.packs[PACK].elements.map((e) => [e.id, e.path, e.parts]),
    [
      ['car-green-right', `${PACK}/_composed/car-green-right.png`, undefined],
      ['car-green-front', `${PACK}/_composed/car-green-front.png`, undefined],
    ],
  );
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('composed pictures change neither the resolution, nor the animations, nor the entry count of the pack', () => {
  const t = setup();
  t.run();
  const before = t.read('packs.json').packs.find((p) => p.id === PACK);
  const animationsBefore = t.read('animations.json').animations.length;
  fs.writeFileSync(
    path.join(t.curated, `${PACK}.json`),
    JSON.stringify(description(t.sheet, [element('car-green-right')])),
  );
  const r = t.run();
  assert.equal(r.status, 0, r.stderr);
  const after = t.read('packs.json').packs.find((p) => p.id === PACK);
  assert.deepEqual(after, before);
  assert.equal(t.read('animations.json').animations.length, animationsBefore);
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('a second run rewrites no picture, and a picture no longer described is deleted', () => {
  const t = setup();
  const file = path.join(t.curated, `${PACK}.json`);
  fs.writeFileSync(
    path.join(t.curated, `${PACK}.json`),
    JSON.stringify(
      description(t.sheet, [
        element('car-green-right'),
        element('car-green-front', { direction: 'front', roles: ['decor'] }),
      ]),
    ),
  );
  t.run();
  const composed = path.join(t.root, PACK, '_composed');
  const old = new Date('2026-01-01T00:00:00Z');
  for (const f of fs.readdirSync(composed)) fs.utimesSync(path.join(composed, f), old, old);
  t.run();
  for (const f of fs.readdirSync(composed)) {
    assert.equal(fs.statSync(path.join(composed, f)).mtimeMs, old.getTime(), f);
  }
  // A leftover file and a removed element.
  fs.writeFileSync(path.join(composed, 'stale.png'), 'x');
  fs.writeFileSync(file, JSON.stringify(description(t.sheet, [element('car-green-right')])));
  t.run();
  assert.deepEqual(fs.readdirSync(composed), ['car-green-right.png']);
  const manifest = t.read('manifest.json');
  assert.equal(manifest.entries.filter((e) => e.path.includes('_composed')).length, 1);
  // No description at all: the folder goes.
  fs.rmSync(file);
  t.run();
  assert.equal(fs.existsSync(composed), false);
  assert.deepEqual(t.read('composites.json').packs, {});
  assert.equal(t.read('heroes.json').heroes.length, 0);
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('an agent description is used only for its confident candidates and for the right pack version', () => {
  const t = setup();
  const agent = (over = {}, elements) =>
    description(
      t.sheet,
      elements ?? [
        element('car-green-right', { origin: 'candidate', confidence: 0.9 }),
        element('car-green-maybe', { origin: 'candidate', confidence: 0.4 }),
        element('car-green-traced', { origin: 'extra', confidence: 0.95 }),
      ],
      { source: 'agent', checksum: CHECKSUM, ...over },
    );
  const target = path.join(t.root, '_composites', `${PACK}.json`);
  fs.mkdirSync(path.dirname(target), { recursive: true });

  // A description made for another version of the pack is ignored.
  fs.writeFileSync(target, JSON.stringify(agent({ checksum: 'wrong' })));
  let r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /another version of the pack/);
  assert.equal(fs.existsSync(path.join(t.root, PACK, '_composed')), false);
  assert.deepEqual(t.read('composites.json').packs, {});

  // The right version: the confident candidate only (not the doubtful one, not the extra block).
  fs.writeFileSync(target, JSON.stringify(agent()));
  r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(fs.readdirSync(path.join(t.root, PACK, '_composed')), ['car-green-right.png']);
  assert.equal(t.read('composites.json').packs[PACK].source, 'agent');

  // A reviewed description wins over the agent's.
  fs.writeFileSync(
    path.join(t.curated, `${PACK}.json`),
    JSON.stringify(description(t.sheet, [element('car-green-front', { roles: ['decor'] })])),
  );
  t.run();
  assert.deepEqual(fs.readdirSync(path.join(t.root, PACK, '_composed')), ['car-green-front.png']);
  assert.equal(t.read('composites.json').packs[PACK].source, 'curated');
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('a reviewed description of another sheet, or an invalid one, is ignored with a warning', () => {
  const t = setup();
  const file = path.join(t.curated, `${PACK}.json`);
  fs.writeFileSync(
    file,
    JSON.stringify(
      description(t.sheet, [element('car-green-right')], {
        sheet: { path: SHEET, cell: 16, pitch: 17, sha256: 'f'.repeat(64) },
      }),
    ),
  );
  let r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /the sheet changed/);
  assert.deepEqual(t.read('composites.json').packs, {});

  fs.writeFileSync(file, '{"version":1,"elements":"no"}');
  r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /invalid composites description/);
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('an element with a rectangle outside the sheet is left out with a warning, the others stay', () => {
  const t = setup();
  const bad = element('car-green-broken', {
    group: 'car-broken',
    parts: [{ x: 9000, y: 0, w: 16, h: 16, dx: 0, dy: 0 }],
  });
  fs.writeFileSync(
    path.join(t.curated, `${PACK}.json`),
    JSON.stringify(description(t.sheet, [element('car-green-right'), bad])),
  );
  const r = t.run();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /car-green-broken: not assembled/);
  assert.deepEqual(fs.readdirSync(path.join(t.root, PACK, '_composed')), ['car-green-right.png']);
  fs.rmSync(t.data, { recursive: true, force: true });
});

test('AGENT_MIN_CONFIDENCE is the same in the indexer and in the agent job', async () => {
  const { readFileSync } = await import('node:fs');
  const { AGENT_MIN_CONFIDENCE } = await import('../src/lib/composites.mjs');
  const src = readFileSync(
    new URL('../../apps/server/src/assets/pack-compose.ts', import.meta.url),
    'utf8',
  );
  const m = /export const AGENT_MIN_CONFIDENCE = ([\d.]+);/.exec(src);
  assert.equal(Number(m?.[1]), AGENT_MIN_CONFIDENCE);
});
