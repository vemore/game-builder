import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { fakeSources } from './fake-sources.mjs';
import { loadSources } from '../src/lib/sources.mjs';

const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.mjs');

/** PNG signature + IHDR: enough for the header-only size reader. */
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

function writePack(root, id, meta, files) {
  const dir = path.join(root, id);
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, '_pack.json'),
    JSON.stringify({
      complete: true,
      id,
      license: 'CC0',
      page: 'https://opengameart.org/content/x',
      files: Object.keys(files).length,
      sources: [{ url: 'https://opengameart.org/x.zip', sha256: id.padEnd(64, '0'), size: 1 }],
      ...meta,
    }),
  );
}

test('index writes a valid packs.json v2 and a gzipped manifest', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-index-'));
  const root = path.join(data, 'assets');
  const tiles = {};
  for (let i = 0; i < 12; i++) tiles[`Tiles/tile_${String(i).padStart(4, '0')}.png`] = png(16, 16);
  writePack(
    root,
    'fake-tiny-dungeon',
    { name: 'Fake Tiny Dungeon', kind: 'tileset', tags: ['2d', 'topdown', 'dungeon', 'pixel-art'] },
    tiles,
  );
  writePack(
    root,
    'fake-tiny-town',
    { name: 'Fake Tiny Town', kind: 'tileset', tags: ['2d', 'topdown', 'town', 'pixel-art'] },
    tiles,
  );
  writePack(
    root,
    'fake-sounds',
    { name: 'Fake Sounds', kind: 'sound', tags: ['sfx'] },
    { 'Audio/a.ogg': Buffer.from('OggS') },
  );

  const out = execFileSync(
    process.execPath,
    [INDEX, '--no-thumbs', '--sources', fakeSources(data)],
    {
      env: { ...process.env, DATA_DIR: data },
      encoding: 'utf8',
    },
  );
  assert.match(out, /Pack index validated/);

  const packs = JSON.parse(fs.readFileSync(path.join(root, 'packs.json'), 'utf8'));
  assert.equal(packs.version, 2);
  const byId = Object.fromEntries(packs.packs.map((p) => [p.id, p]));
  assert.deepEqual(byId['fake-tiny-dungeon'].styles, ['pixel-art']);
  assert.deepEqual(byId['fake-tiny-dungeon'].themes, ['dungeon']);
  assert.equal(byId['fake-tiny-dungeon'].entries, 12);
  assert.equal(byId['fake-tiny-dungeon'].checksum.length, 64);
  assert.deepEqual(byId['fake-tiny-dungeon'].compatible, ['fake-tiny-town']);
  assert.equal(byId['fake-sounds'].role, 'audio');
  assert.deepEqual(packs.themes.map((t) => t.id).sort(), ['dungeon', 'town']);

  const json = fs.readFileSync(path.join(root, 'manifest.json'), 'utf8');
  const gz = zlib.gunzipSync(fs.readFileSync(path.join(root, 'manifest.json.gz'))).toString();
  assert.equal(gz, json);
  fs.rmSync(data, { recursive: true, force: true });
});

test('sources.json classify overrides are validated', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gb-src-')), 'sources.json');
  const pack = (classify) => ({
    id: 'x',
    name: 'X',
    page: 'https://opengameart.org/content/x',
    license: 'CC0',
    kind: 'sprite',
    tags: [],
    approxSizeMB: 1,
    profile: 'starter',
    classify,
  });
  const load = (classify) => {
    fs.writeFileSync(file, JSON.stringify({ packs: [pack(classify)] }));
    return loadSources(file);
  };
  assert.equal(load({ styles: ['pixel-art'], themes: ['dungeon'], views: ['side'] }).length, 1);
  assert.throws(() => load({ themes: ['nope'] }), /bad classify/);
  assert.throws(() => load({ styles: ['watercolor'] }), /bad classify/);
  assert.throws(() => load({ colour: 'red' }), /bad classify/);
  assert.equal(load({ groundTiles: ['PNG/Tiles/Tiles/tile_0065.png'] }).length, 1);
  assert.equal(load({ groundTiles: [] }).length, 1);
  assert.throws(() => load({ groundTiles: ['../x.png'] }), /bad classify/);
  assert.throws(() => load({ groundTiles: 'a.png' }), /bad classify/);
});

test('index skips packs absent from sources.json with a warning and purges them on request', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-orphan-'));
  const root = path.join(data, 'assets');
  const meta = { kind: 'tileset', tags: ['2d', 'topdown', 'town', 'pixel-art'] };
  const tiles = {};
  for (let i = 0; i < 12; i++) tiles[`Tiles/tile_${String(i).padStart(4, '0')}.png`] = png(16, 16);
  writePack(root, 'fake-kept', { name: 'Fake Kept', ...meta }, tiles);
  const sources = fakeSources(data);
  writePack(root, 'fake-orphan', { name: 'Fake Orphan', ...meta }, tiles);
  const run = (...args) =>
    spawnSync(process.execPath, [INDEX, '--no-thumbs', '--sources', sources, ...args], {
      env: { ...process.env, DATA_DIR: data },
      encoding: 'utf8',
    });
  const ids = () =>
    JSON.parse(fs.readFileSync(path.join(root, 'packs.json'), 'utf8')).packs.map((p) => p.id);

  const warned = run();
  assert.equal(warned.status, 0, warned.stderr);
  assert.match(warned.stderr, /Orphan pack fake-orphan/);
  assert.deepEqual(ids(), ['fake-kept']);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  assert.ok(manifest.entries.every((e) => e.library === 'fake-kept'));
  assert.ok(fs.existsSync(path.join(root, 'fake-orphan', '_pack.json')), 'nothing deleted');

  const purged = run('--purge-orphans');
  assert.equal(purged.status, 0, purged.stderr);
  assert.match(purged.stdout, /Purged orphan pack fake-orphan/);
  assert.ok(!fs.existsSync(path.join(root, 'fake-orphan')));
  assert.ok(fs.existsSync(path.join(root, 'fake-kept', '_pack.json')));
  assert.deepEqual(ids(), ['fake-kept']);
  fs.rmSync(data, { recursive: true, force: true });
});
