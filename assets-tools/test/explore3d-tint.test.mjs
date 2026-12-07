import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const { pickMainMaterial, isolateMainMaterial } = await import(
  path.join(REPO_ROOT, 'templates/explore-3d/game/src/tint.js')
);

const mat = (name) => ({
  name,
  color: {
    v: '#fff',
    set(h) {
      this.v = h;
    },
  },
  userData: {},
  clone() {
    return { ...mat(name), cloned: true };
  },
});
const geo = (tris) => ({ index: { count: tris * 3 }, attributes: {} });
const mesh = (material, tris) => ({ isMesh: true, material, geometry: geo(tris) });
const root = (meshes) => ({ traverse: (fn) => meshes.forEach(fn) });

test('picks the material with the most triangles across meshes', () => {
  const cloth = mat('cloth');
  const skin = mat('skin');
  const eyes = mat('eyes');
  const meshes = [mesh(skin, 100), mesh(cloth, 80), mesh(cloth, 90), mesh(eyes, 10)];
  assert.equal(pickMainMaterial(meshes), cloth);
});

test('uses geometry groups for multi-material meshes', () => {
  const a = mat('a');
  const b = mat('b');
  const m = {
    isMesh: true,
    material: [a, b],
    geometry: {
      groups: [
        { materialIndex: 0, count: 30 },
        { materialIndex: 1, count: 300 },
      ],
    },
  };
  assert.equal(pickMainMaterial([m]), b);
});

test('isolateMainMaterial copies only the main material and leaves the others', () => {
  const cloth = mat('cloth');
  const skin = mat('skin');
  const m1 = mesh(cloth, 50);
  const m2 = mesh(skin, 20);
  const copies = isolateMainMaterial(root([m1, m2]));
  assert.equal(copies.length, 1);
  assert.notEqual(m1.material, cloth);
  assert.equal(m1.material, copies[0]);
  assert.equal(m2.material, skin);
  copies[0].color.set('#ff0000');
  assert.equal(cloth.color.v, '#fff');
});

test('no mesh -> nothing to tint', () => {
  assert.deepEqual(isolateMainMaterial(root([])), []);
});
