// Island terrain: a height function plus a mesh built from it.
// The same function drives physics (hero height) and rendering, so they always agree.
import * as THREE from 'three';
import { clamp, smoothstep, createRng } from './utils.js';
import { makeMaterial } from './materials.js';

/** Height of the sea surface. Anything lower than SEA_LEVEL is water. */
export const SEA_LEVEL = 0;

const SAND = new THREE.Color('#e8d9a0');
const ROCK = new THREE.Color('#9a8f86');

/**
 * Build the height function for an island.
 * @param {number} radius   island radius in world units
 * @param {number} hilliness amplitude of the hills (0 = flat island)
 * @param {number} seed     any number: changes the shape of the hills and coast
 */
export function createHeightFunction(radius, hilliness, seed) {
  const rng = createRng(seed);
  const p1 = rng() * 6.28,
    p2 = rng() * 6.28,
    p3 = rng() * 6.28,
    p4 = rng() * 6.28;
  const noise = (x, z) =>
    0.5 * Math.sin(x * 0.11 + p1) * Math.cos(z * 0.13 + p2) +
    0.3 * Math.sin(x * 0.23 + z * 0.19 + p3) +
    0.2 * Math.sin(z * 0.37 - x * 0.29 + p4);

  return (x, z) => {
    const d = Math.hypot(x, z) / radius; // 0 at the centre, 1 at the nominal coast
    const base = 3.0 * (0.75 - d * d); // dome that goes below the sea around d = 0.87
    // Hills mostly lift the island (0.5 * noise + 0.1), so the inside never turns into a lake.
    const hills = hilliness * (0.5 * noise(x, z) + 0.1) * smoothstep(1.0, 0.2, d);
    return Math.max(-4, base + hills);
  };
}

/** Colour of one terrain vertex according to its height (sand, grass, rock). */
function colorAt(height, grass, out) {
  if (height < 0.55) return out.copy(SAND);
  if (height > 4.2) return out.copy(ROCK);
  // Blend sand -> grass over a short band, grass -> rock near the summit.
  const toGrass = smoothstep(0.55, 1.0, height);
  const toRock = smoothstep(3.4, 4.2, height);
  return out.copy(SAND).lerp(grass, toGrass).lerp(ROCK, toRock);
}

/**
 * Create the terrain mesh.
 * @returns {{ mesh: THREE.Mesh, heightAt: (x:number,z:number)=>number, recolor: (hex:string)=>void }}
 */
export function createTerrain({ radius, hilliness, seed, visualStyle, groundColor }) {
  const heightAt = createHeightFunction(radius, hilliness, seed);
  const extent = radius * 2.8;
  const segments = clamp(Math.round(extent), 64, 160);

  const geometry = new THREE.PlaneGeometry(extent, extent, segments, segments);
  geometry.rotateX(-Math.PI / 2); // lie flat: y is up
  const pos = geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(pos.count * 3), 3));
  geometry.computeVertexNormals();

  const material = makeMaterial(visualStyle, { vertexColors: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.userData.noOutline = true; // a heightfield has no silhouette worth outlining

  const tmp = new THREE.Color();
  const grass = new THREE.Color();
  const recolor = (hex) => {
    grass.set(hex);
    const colors = geometry.attributes.color;
    for (let i = 0; i < pos.count; i++) {
      colorAt(pos.getY(i), grass, tmp);
      colors.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    colors.needsUpdate = true;
  };
  recolor(groundColor);

  return { mesh, heightAt, recolor };
}
