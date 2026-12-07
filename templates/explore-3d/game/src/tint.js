// Tint the main material of a glTF model. Pure helpers (no three import) so they can be
// unit-tested in plain Node. The "main" material is the one covering the most triangles
// (usually the clothes); skin, eyes and accessories keep their own look.

/** Triangle count of a geometry (indexed or not). */
function triangleCount(geometry) {
  if (!geometry) return 0;
  if (geometry.index) return Math.floor(geometry.index.count / 3);
  const pos = geometry.attributes?.position;
  return pos ? Math.floor(pos.count / 3) : 0;
}

/**
 * Triangles per material over a list of meshes.
 * @param {{ geometry: any, material: any }[]} meshes
 * @returns {Map<any, number>}
 */
export function materialWeights(meshes) {
  const weights = new Map();
  for (const mesh of meshes) {
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const geo = mesh.geometry;
    const groups = Array.isArray(mesh.material) ? (geo?.groups ?? []) : [];
    if (groups.length) {
      for (const g of groups) {
        const m = mats[g.materialIndex];
        if (m) weights.set(m, (weights.get(m) ?? 0) + Math.floor(g.count / 3));
      }
    } else if (mats[0]) {
      weights.set(mats[0], (weights.get(mats[0]) ?? 0) + triangleCount(geo));
    }
  }
  return weights;
}

/** The material covering the most triangles, or null. Ties go to the first met. */
export function pickMainMaterial(meshes) {
  let best = null;
  let bestWeight = 0;
  for (const [mat, w] of materialWeights(meshes)) {
    if (w > bestWeight) {
      best = mat;
      bestWeight = w;
    }
  }
  return best;
}

/**
 * Give each mesh using the main material its own copy (the cloned hero shares materials
 * with the loaded model, which must stay untouched) and return the copies to recolour.
 * Materials with a `clone` method only; returns [] when nothing can be tinted.
 */
export function isolateMainMaterial(root) {
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.material) meshes.push(o);
  });
  const main = pickMainMaterial(meshes);
  if (!main || typeof main.clone !== 'function' || !main.color) return [];
  const copy = main.clone();
  copy.userData = { ...copy.userData, shared: false };
  for (const mesh of meshes) {
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => (m === main ? copy : m));
    } else if (mesh.material === main) {
      mesh.material = copy;
    }
  }
  return [copy];
}
