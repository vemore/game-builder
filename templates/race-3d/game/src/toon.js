// The "cartoon-3d" look on top of the toon materials of materials.js:
//   - glTF models get toon materials (flat bands of light) instead of their smooth PBR ones;
//   - every solid object gets a dark outline drawn as an inverted hull: a copy of the mesh with
//     back faces only, pushed outwards along smoothed normals, so only a rim around the shape
//     shows. The rim keeps the same width on screen at any distance (see setOutlineViewport).
// Cost: one extra draw call per outlined mesh, no post-processing pass, no extra render target.
// Nothing here runs for the other styles (low-poly keeps its flat facets, no outline).
import * as THREE from 'three';
import { getToonGradient } from './materials.js';
import { smoothNormals } from './outline-normals.js';

const OUTLINE_COLOR = '#1d1b2c';

/** Width of the outline on screen, in CSS pixels: 0.8 % of the view height, between 2.5 and 6. */
export function outlinePixels(heightPx) {
  return Math.min(6, Math.max(2.5, heightPx * 0.008));
}

/** Shared uniform: view-space push per unit of depth (set by setOutlineViewport). */
const outlinePush = { value: 0.004 };

/** Keep the outline `outlinePixels(heightPx)` wide at any distance (call on every resize). */
export function setOutlineViewport(heightPx, fovDegrees) {
  const h = Math.max(1, heightPx);
  outlinePush.value = (outlinePixels(h) * 2 * Math.tan((fovDegrees * Math.PI) / 360)) / h;
}

let outlineMaterial = null;

/** The one material of all the outlines (flat dark colour, back faces, pushed along the normal). */
export function getOutlineMaterial() {
  if (!outlineMaterial) {
    outlineMaterial = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
    outlineMaterial.userData.shared = true;
    outlineMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.uOutlinePush = outlinePush;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uOutlinePush;')
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          {
            // Push the hull outwards by a fixed fraction of the depth = a fixed width in pixels.
            vec3 hullNormal = normalize(normalMatrix * normal);
            vec4 hullPosition = mvPosition;
            hullPosition.xyz += hullNormal * uOutlinePush * max(-mvPosition.z, 0.1);
            gl_Position = projectionMatrix * hullPosition;
          }`,
        );
    };
    outlineMaterial.customProgramCacheKey = () => 'gb-outline';
  }
  return outlineMaterial;
}

const hullGeometries = new WeakMap();

/** Geometry of the hull: the same buffers as `geometry`, with smoothed normals (cached). */
export function hullGeometryOf(geometry) {
  let hull = hullGeometries.get(geometry);
  if (!hull) {
    hull = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      hull.setAttribute(name, attribute);
    }
    const { position, normal } = geometry.attributes;
    hull.setAttribute(
      'normal',
      new THREE.BufferAttribute(smoothNormals(position.array, normal.array), 3),
    );
    hull.setIndex(geometry.index);
    for (const g of geometry.groups) hull.addGroup(g.start, g.count, g.materialIndex);
    hull.userData.shared = true;
    hullGeometries.set(geometry, hull);
  }
  return hull;
}

const toonMaterials = new WeakMap(); // source material -> Map(gradient -> toon copy)

/**
 * Toon copy of a lit (PBR / Phong / Lambert) material, cached per source material. With `unlit`,
 * plain `MeshBasicMaterial`s are converted too: glTF models exported "unlit" (the Kenney
 * characters) would otherwise stay flat next to the lit world. Other materials come back as is.
 * `gradient`: band texture of the copy (default: the world bands); an own (not shared) toon
 * material gets it too.
 */
export function toonMaterialOf(material, unlit = false, gradient = getToonGradient()) {
  if (material.isMeshToonMaterial) {
    if (!material.userData.shared) material.gradientMap = gradient;
    return material;
  }
  const lit =
    material.isMeshStandardMaterial ||
    material.isMeshPhongMaterial ||
    material.isMeshLambertMaterial;
  if (!lit && !(unlit && material.isMeshBasicMaterial)) return material;
  let byGradient = toonMaterials.get(material);
  if (!byGradient) toonMaterials.set(material, (byGradient = new Map()));
  let toon = byGradient.get(gradient);
  if (!toon) {
    toon = new THREE.MeshToonMaterial({
      name: material.name,
      color: material.color,
      map: material.map,
      alphaMap: material.alphaMap,
      alphaTest: material.alphaTest,
      transparent: material.transparent,
      opacity: material.opacity,
      side: material.side,
      vertexColors: material.vertexColors,
      emissive: material.emissive,
      emissiveMap: material.emissiveMap,
      emissiveIntensity: material.emissiveIntensity,
      gradientMap: gradient,
    });
    toon.userData.shared = true;
    byGradient.set(gradient, toon);
  }
  return toon;
}

/** True when a mesh with this material gets an outline: solid, one-sided, lit, with normals. */
function wantsOutline(mesh) {
  if (mesh.userData.noOutline || mesh.userData.isOutline) return false;
  if (mesh.children.some((c) => c.userData.isOutline)) return false; // already outlined
  if (
    !mesh.geometry?.attributes?.normal ||
    mesh.geometry.attributes.normal.isInterleavedBufferAttribute
  ) {
    return false;
  }
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.every(
    (m) => m.isMeshToonMaterial && m.side !== THREE.DoubleSide && !m.transparent && !m.alphaTest,
  );
}

/** Add the outline hull as a child of `mesh` (same transform, same skeleton when skinned). */
export function addOutline(mesh) {
  const geometry = hullGeometryOf(mesh.geometry);
  let hull;
  if (mesh.isSkinnedMesh) {
    hull = new THREE.SkinnedMesh(geometry, getOutlineMaterial());
    hull.bindMode = mesh.bindMode;
    hull.bind(mesh.skeleton, mesh.bindMatrix);
  } else {
    hull = new THREE.Mesh(geometry, getOutlineMaterial());
  }
  hull.userData.isOutline = true;
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.frustumCulled = mesh.frustumCulled;
  hull.renderOrder = mesh.renderOrder;
  mesh.add(hull);
  return hull;
}

/**
 * Give an object tree the cartoon look: toon materials and an outline on the solid meshes.
 * Call it on a clone that will not be cloned again as a skinned model (skeletons are bound
 * here). Calling it twice on a tree changes nothing the second time. Returns `root`.
 * `unlit`: also convert unlit glTF materials (for loaded models, not for our own primitives,
 * whose `MeshBasicMaterial` eyes must stay flat).
 * Meshes flagged `userData.noOutline` (terrain, waving flag) keep no outline.
 * `gradient`: band texture of the toon materials (the hero uses softer bands).
 */
export function applyCartoonLook(root, { unlit = false, gradient } = {}) {
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && !o.userData.isOutline) meshes.push(o);
  });
  for (const mesh of meshes) {
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map((m) => toonMaterialOf(m, unlit, gradient))
      : toonMaterialOf(mesh.material, unlit, gradient);
    if (wantsOutline(mesh)) addOutline(mesh);
  }
  return root;
}
