import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeSources } from './fake-sources.mjs';
import { PNG } from 'pngjs';
import { decodeText, readAtlases } from '../src/lib/atlas.mjs';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'index.mjs');

/** A temporary folder removed when the test ends, so /tmp does not fill up (GB-161). */
function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A real PNG; `paint(x, y)` returns [r, g, b, a]. */
function png(w, h, paint = () => [60, 120, 200, 255]) {
  const p = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set(paint(x, y), (y * w + x) * 4);
  return PNG.sync.write(p);
}

/** A strip of 4 identical 16 x 16 poses (bodies with a darker head) on a transparent background. */
const strip = () =>
  png(4 * 24, 24, (x, y) => {
    const lx = (x % 24) - 4;
    const ly = y - 4;
    if (lx < 0 || lx >= 16 || ly < 0 || ly >= 16) return [0, 0, 0, 0];
    return ly < 5 ? [30, 30, 50, 255] : [220, 90, 60, 255];
  });

function writePack(root, id, meta, files) {
  const dir = path.join(root, id);
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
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

const ATLAS_XML = `<TextureAtlas imagePath="sheet.png">
  <SubTexture name="wasp_a" x="0" y="0" width="32" height="32"/>
  <SubTexture name="wasp_b" x="32" y="0" width="32" height="32"/>
</TextureAtlas>`;

test('index writes a valid animations.json from loose files, an atlas and a sheet', (t) => {
  const data = tempDir(t, 'gb-anim-');
  const root = path.join(data, 'assets');
  const utf16 = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(
      JSON.stringify({
        frames: {
          ant_walk1: { frame: { x: 0, y: 0, w: 20, h: 20 } },
          ant_walk2: { frame: { x: 20, y: 0, w: 20, h: 20 } },
        },
        meta: { image: 'ants.png' },
      }),
      'utf16le',
    ),
  ]);
  writePack(
    root,
    'fake-critters',
    { name: 'Fake Critters', kind: 'sprite', tags: ['2d', 'platformer', 'cartoon'] },
    {
      'Enemies/bee.png': png(64, 64),
      'Enemies/bee_move.png': png(64, 64),
      'Enemies/bee_dead.png': png(64, 64),
      'Items/cloud1.png': png(90, 40),
      'Items/cloud2.png': png(120, 60),
      'Atlas/sheet.png': png(64, 32),
      'Atlas/sheet.xml': ATLAS_XML,
      'Atlas/ants.png': png(40, 20),
      'Atlas/ants.json': utf16,
      'Atlas/Tilesheet.txt': 'Tile size  16px\nTotal tiles 12\n',
      'Hero/runner_strip.png': strip(),
    },
  );
  execFileSync(process.execPath, [INDEX, '--no-thumbs', '--sources', fakeSources(data)], {
    env: { ...process.env, DATA_DIR: data },
    stdio: 'pipe',
  });
  const index = JSON.parse(fs.readFileSync(path.join(root, 'animations.json'), 'utf8'));
  assert.equal(index.version, 1);
  const byId = new Map(index.animations.map((a) => [a.id.replace('fake-critters/anim/', ''), a]));
  assert.deepEqual(
    [...byId.keys()].sort(),
    ['ant-walk', 'bee-dead', 'bee-move', 'runner-loop', 'wasp-move'].sort(),
  );
  assert.equal(byId.get('bee-move').origin, 'pair');
  assert.equal(byId.get('wasp-move').origin, 'atlas');
  assert.equal(byId.get('wasp-move').image, 'fake-critters/Atlas/sheet.png');
  assert.deepEqual(byId.get('wasp-move').frames[1], {
    path: 'fake-critters/Atlas/sheet.png',
    x: 32,
    y: 0,
    w: 32,
    h: 32,
  });
  // UTF-16 TexturePacker JSON, image named in meta.
  assert.equal(byId.get('ant-walk').frames.length, 2);
  // Sheet without atlas, cut by the server's sprite-sheet code.
  const runner = byId.get('runner-loop');
  assert.equal(runner.origin, 'sheet');
  assert.equal(runner.frames.length, 4);
  assert.equal(runner.frames[0].w, 16);
  // Variants are not animations.
  assert.ok(![...byId.keys()].some((k) => k.startsWith('cloud')));
  // packs.json carries the count.
  const packs = JSON.parse(fs.readFileSync(path.join(root, 'packs.json'), 'utf8'));
  assert.equal(packs.packs[0].animations, 5);
});

test('index without any animation writes an empty but valid animations.json', (t) => {
  const data = tempDir(t, 'gb-anim-');
  const root = path.join(data, 'assets');
  writePack(
    root,
    'fake-plain',
    { name: 'Fake Plain', kind: 'sprite', tags: ['2d'] },
    {
      'a/one.png': png(16, 16),
    },
  );
  execFileSync(process.execPath, [INDEX, '--no-thumbs', '--sources', fakeSources(data)], {
    env: { ...process.env, DATA_DIR: data },
    stdio: 'pipe',
  });
  const index = JSON.parse(fs.readFileSync(path.join(root, 'animations.json'), 'utf8'));
  assert.deepEqual(index.animations, []);
});

test('decodeText reads UTF-8, UTF-8 with BOM and UTF-16 (LE and BE)', () => {
  assert.equal(decodeText(Buffer.from('héllo')), 'héllo');
  assert.equal(
    decodeText(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('abc')])),
    'abc',
  );
  assert.equal(
    decodeText(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('abc', 'utf16le')])),
    'abc',
  );
  const be = Buffer.from('abc', 'utf16le').swap16();
  assert.equal(decodeText(Buffer.concat([Buffer.from([0xfe, 0xff]), be])), 'abc');
});

test('readAtlases ignores licences, prose and atlases without a picture', async (t) => {
  const anim = await import(path.join(REPO_ROOT, 'packages/shared/src/animations.ts'));
  const root = tempDir(t, 'gb-atlas-');
  const dir = path.join(root, 'p');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'License.txt'), 'Creative Commons Zero\nhttp://example.org');
  fs.writeFileSync(path.join(dir, 'a.xml'), ATLAS_XML.replace('sheet.png', 'missing.png'));
  fs.writeFileSync(path.join(dir, 'b.txt'), 'bee_a = 0 0 8 8\nbee_b = 8 0 8 8\n');
  fs.writeFileSync(path.join(dir, 'b.png'), png(16, 8));
  fs.writeFileSync(path.join(dir, 'package.json'), '{"name":"x"}');
  const r = readAtlases(root, 'p', ['License.txt', 'a.xml', 'b.txt', 'package.json'], anim);
  assert.deepEqual(
    r.atlases.map((a) => [a.path, a.image, a.frames.length]),
    [['p/b.txt', 'p/b.png', 2]],
  );
});
