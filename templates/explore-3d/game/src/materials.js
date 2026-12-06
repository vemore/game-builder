// Material factory: the `visualStyle` parameter switches the whole look of the game.
//   low-poly   -> flat shaded facets
//   cartoon-3d -> smooth toon shading with a few bands of light
import * as THREE from 'three';

let toonGradient = null;

/** 3-band gradient texture used by MeshToonMaterial (created once). */
function getToonGradient() {
  if (!toonGradient) {
    const data = new Uint8Array([90, 170, 255]);
    toonGradient = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
    toonGradient.minFilter = THREE.NearestFilter;
    toonGradient.magFilter = THREE.NearestFilter;
    toonGradient.needsUpdate = true;
    toonGradient.userData.shared = true;
  }
  return toonGradient;
}

/**
 * Build a material for the given visual style.
 * `options` may contain: color, vertexColors, emissive, side.
 */
export function makeMaterial(style, options = {}) {
  if (style === 'cartoon-3d') {
    return new THREE.MeshToonMaterial({ gradientMap: getToonGradient(), ...options });
  }
  return new THREE.MeshStandardMaterial({
    flatShading: true,
    roughness: 0.85,
    metalness: 0,
    ...options,
  });
}
