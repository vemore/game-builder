// GB-037: the cartoon-3d look of explore-3d (toon bands + inverted-hull outline), tested in plain
// Node with three (no WebGL: only scene-graph work is checked).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import * as THREE from 'three';
import { REPO_ROOT } from '../src/lib/paths.mjs';

const src = (file) => path.join(REPO_ROOT, 'templates/explore-3d/game/src', file);
const { smoothNormals } = await import(src('outline-normals.js'));
const { applyCartoonLook, getOutlineMaterial, hullGeometryOf, toonMaterialOf, outlinePixels } =
  await import(src('toon.js'));
const { TOON_BANDS, HERO_BANDS, getHeroGradient, getToonGradient, makeMaterial } = await import(
  src('materials.js')
);

const outlinesOf = (root) => {
  const found = [];
  root.traverse((o) => o.userData.isOutline && found.push(o));
  return found;
};

test('smoothNormals averages the normals of vertices at the same position', () => {
  // Two triangles sharing the edge x=0 with normals +Y and +X: the shared vertices get the mean.
  const positions = [0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1];
  const normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0];
  const out = smoothNormals(positions, normals);
  const k = Math.SQRT1_2;
  assert.ok(Math.abs(out[0] - k) < 1e-6 && Math.abs(out[1] - k) < 1e-6, 'shared vertex 0');
  assert.deepEqual(
    [...out.slice(3, 6)].map((v) => Math.round(v * 1e6)),
    [Math.round(k * 1e6), Math.round(k * 1e6), 0],
  );
  // Vertices 0 and 3 sit at the same position: same normal.
  assert.deepEqual([...out.slice(0, 3)], [...out.slice(9, 12)]);
  // Every result is a unit vector.
  for (let i = 0; i < out.length; i += 3) {
    assert.ok(Math.abs(Math.hypot(out[i], out[i + 1], out[i + 2]) - 1) < 1e-5);
  }
});

test('smoothNormals keeps the own normal when the average cancels out', () => {
  const out = smoothNormals([0, 0, 0, 0, 0, 0], [0, 1, 0, 0, -1, 0]);
  assert.deepEqual([...out], [0, 1, 0, 0, -1, 0]);
});

test('toon bands: a dark shade then four flat, increasing steps', () => {
  assert.equal(TOON_BANDS.length, 16);
  const steps = [...new Set(TOON_BANDS)];
  assert.ok(steps.length >= 4, 'at least four distinct bands');
  assert.deepEqual(
    [...TOON_BANDS].sort((a, b) => a - b),
    [...TOON_BANDS],
    'never gets darker',
  );
  assert.equal(TOON_BANDS.at(-1), 1);
});

test('PBR materials become shared toon materials, other materials are kept', () => {
  const pbr = new THREE.MeshStandardMaterial({ color: '#336699', transparent: false });
  const toon = toonMaterialOf(pbr);
  assert.ok(toon.isMeshToonMaterial);
  assert.equal(toon.color.getHexString(), '336699');
  assert.equal(toon.userData.shared, true);
  assert.equal(toonMaterialOf(pbr), toon, 'cached per source material');
  assert.equal(toonMaterialOf(toon), toon);
  const basic = new THREE.MeshBasicMaterial();
  assert.equal(toonMaterialOf(basic), basic);
});

test('applyCartoonLook outlines solid meshes with one shared material and cached hulls', () => {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const root = new THREE.Group();
  const a = new THREE.Mesh(box, makeMaterial('cartoon-3d', { color: '#ff0000' }));
  const b = new THREE.Mesh(box, new THREE.MeshStandardMaterial({ color: '#00ff00' }));
  root.add(a, b);
  applyCartoonLook(root);
  const hulls = outlinesOf(root);
  assert.equal(hulls.length, 2);
  for (const hull of hulls) {
    assert.equal(hull.material, getOutlineMaterial());
    assert.equal(hull.material.side, THREE.BackSide);
    assert.equal(hull.castShadow, false);
    assert.equal(hull.geometry.userData.shared, true);
  }
  assert.equal(hulls[0].geometry, hulls[1].geometry, 'hull geometry is cached per geometry');
  assert.equal(hulls[0].geometry, hullGeometryOf(box));
  assert.ok(b.material.isMeshToonMaterial, 'glTF-style PBR material converted');
  // The hull shares the buffers of the mesh: only the normals differ.
  assert.equal(hulls[0].geometry.attributes.position, box.attributes.position);
  assert.notEqual(hulls[0].geometry.attributes.normal, box.attributes.normal);
  // Calling it on a clone does not outline the outlines again.
  applyCartoonLook(root);
  assert.equal(outlinesOf(root).length, 2);
  assert.equal(outlinePixels(10), 2.5);
  assert.equal(outlinePixels(5000), 6);
  assert.ok(outlinePixels(560) > 2.5 && outlinePixels(560) < 6);
});

test('no outline for flagged, double-sided, transparent or unlit meshes', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const root = new THREE.Group();
  const terrain = new THREE.Mesh(geo, makeMaterial('cartoon-3d', {}));
  terrain.userData.noOutline = true;
  const leaf = new THREE.Mesh(geo, makeMaterial('cartoon-3d', { side: THREE.DoubleSide }));
  const glass = new THREE.Mesh(
    geo,
    makeMaterial('cartoon-3d', { transparent: true, opacity: 0.5 }),
  );
  const eye = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#000' }));
  root.add(terrain, leaf, glass, eye);
  applyCartoonLook(root);
  assert.equal(outlinesOf(root).length, 0);
});

test('a skinned mesh gets a skinned outline bound to the same skeleton', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const count = geo.attributes.position.count;
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) weights[i * 4] = 1;
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  const bone = new THREE.Bone();
  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshStandardMaterial());
  skinned.add(bone);
  skinned.bind(new THREE.Skeleton([bone]));
  const root = new THREE.Group();
  root.add(skinned);
  applyCartoonLook(root);
  const [hull] = outlinesOf(root);
  assert.ok(hull.isSkinnedMesh);
  assert.equal(hull.skeleton, skinned.skeleton);
  assert.equal(hull.geometry.attributes.skinWeight, geo.attributes.skinWeight);
});

test('unlit glTF materials become toon only for loaded models (unlit option)', () => {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const unlit = new THREE.MeshBasicMaterial({ color: '#ff0000' });
  assert.equal(toonMaterialOf(unlit), unlit, 'own primitives (eyes) stay flat');
  const model = new THREE.Group();
  model.add(new THREE.Mesh(geo, unlit));
  applyCartoonLook(model, { unlit: true });
  assert.equal(outlinesOf(model).length, 1);
  assert.ok(model.children[0].material.isMeshToonMaterial);
  const eyes = new THREE.Group();
  eyes.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  applyCartoonLook(eyes);
  assert.equal(outlinesOf(eyes).length, 0);
});

test('hero bands: a higher shade floor than the world, still stepped and increasing', () => {
  assert.equal(HERO_BANDS.length, 16);
  assert.ok(HERO_BANDS[0] > TOON_BANDS[0] + 0.15, 'back of the hero is lit enough');
  assert.ok(new Set(HERO_BANDS).size >= 4, 'bands stay visible');
  assert.deepEqual(
    [...HERO_BANDS].sort((a, b) => a - b),
    [...HERO_BANDS],
  );
  assert.equal(HERO_BANDS.at(-1), 1);
  assert.notEqual(getHeroGradient(), getToonGradient());
});

test('the gradient option gives toon copies (cached per gradient) and own toon materials the hero bands', () => {
  const hero = getHeroGradient();
  const pbr = new THREE.MeshStandardMaterial({ color: '#336699' });
  const world = toonMaterialOf(pbr);
  const soft = toonMaterialOf(pbr, false, hero);
  assert.notEqual(soft, world);
  assert.equal(soft.gradientMap, hero);
  assert.equal(world.gradientMap, getToonGradient());
  assert.equal(toonMaterialOf(pbr, false, hero), soft);
  const own = makeMaterial('cartoon-3d', { color: '#ff7a3d' });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), own));
  applyCartoonLook(group, { gradient: hero });
  assert.equal(own.gradientMap, hero);
  const shared = toonMaterialOf(new THREE.MeshStandardMaterial());
  toonMaterialOf(shared, false, hero);
  assert.equal(shared.gradientMap, getToonGradient(), 'shared toon materials are left alone');
});
