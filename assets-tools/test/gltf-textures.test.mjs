import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { relinkGltfTextures } from '../src/lib/gltf-textures.mjs';

function pack(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gb-gltf-'));
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
  return dir;
}
const gltf = (...uris) => JSON.stringify({ images: uris.map((uri) => ({ uri })) });
const uris = (dir, rel) =>
  JSON.parse(fs.readFileSync(path.join(dir, rel), 'utf8')).images.map((i) => i.uri);

test('textures kept in a shared Textures folder are linked by a relative path (GB-129)', () => {
  const dir = pack({
    'Exports/glTF/Anvil.gltf': gltf('T_Metal_ORM.png', 'T_Metal_BaseColor.png'),
    'glTF/Columns/Column.gltf': gltf('T_Metal_ORM.png'),
    'Textures/T_Metal_ORM.png': 'x',
    'Textures/T_Metal_BaseColor.png': 'x',
  });
  const r = relinkGltfTextures(dir);
  assert.deepEqual(r, { gltf: 2, rewritten: 2, unresolved: 0 });
  assert.deepEqual(uris(dir, 'Exports/glTF/Anvil.gltf'), [
    '../../Textures/T_Metal_ORM.png',
    '../../Textures/T_Metal_BaseColor.png',
  ]);
  assert.deepEqual(uris(dir, 'glTF/Columns/Column.gltf'), ['../../Textures/T_Metal_ORM.png']);
  // Every rewritten URI resolves to an existing file.
  for (const rel of ['Exports/glTF/Anvil.gltf', 'glTF/Columns/Column.gltf'])
    for (const u of uris(dir, rel))
      assert.ok(fs.existsSync(path.join(dir, path.dirname(rel), u)), u);
  // Second run: nothing left to do.
  assert.deepEqual(relinkGltfTextures(dir), { gltf: 2, rewritten: 0, unresolved: 0 });
});

test('resolvable, data, absolute and missing URIs are left alone', () => {
  const dir = pack({
    'Models/a.gltf': gltf(
      'colormap.png',
      'data:image/png;base64,AAAA',
      'https://x/y.png',
      'gone.png',
    ),
    'Models/colormap.png': 'x',
  });
  const before = fs.readFileSync(path.join(dir, 'Models/a.gltf'), 'utf8');
  assert.deepEqual(relinkGltfTextures(dir), { gltf: 1, rewritten: 0, unresolved: 1 });
  assert.equal(fs.readFileSync(path.join(dir, 'Models/a.gltf'), 'utf8'), before);
});

test('a glb, a broken gltf and a gltf without images do not stop the run', () => {
  const dir = pack({
    'a.glb': 'x',
    'b.gltf': '{not json',
    'c.gltf': '{"asset":{}}',
    'Textures/t.png': 'x',
    'd.gltf': gltf('t.png'),
  });
  assert.deepEqual(relinkGltfTextures(dir), { gltf: 3, rewritten: 1, unresolved: 0 });
  assert.deepEqual(uris(dir, 'd.gltf'), ['Textures/t.png']);
});
