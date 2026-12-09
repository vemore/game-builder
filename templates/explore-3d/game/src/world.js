// The world: sky, lights, sea, island, trees and rocks. Also decides where coins and the goal go.
// Everything here is rebuilt when a "world" parameter changes (see REBUILD_KEYS in game.js).
import * as THREE from 'three';
import { createRng, disposeTree } from './utils.js';
import { createTerrain, SEA_LEVEL } from './terrain.js';
import { makeMaterial } from './materials.js';
import { applyCartoonLook } from './toon.js';

/** Cheap shared geometries for the primitive trees and rocks. */
const GEO = {
  trunk: new THREE.CylinderGeometry(0.18, 0.26, 1.2, 6),
  crown: new THREE.ConeGeometry(1.1, 2.2, 7),
  rock: new THREE.DodecahedronGeometry(1, 0),
};
for (const g of Object.values(GEO)) g.userData.shared = true;

/**
 * Build the world and add it to `scene`.
 * @param {THREE.Scene} scene
 * @param {object} values   current flat config values
 * @param {{tree: THREE.Object3D|null}} models optional glTF models
 * @param {{texture: THREE.Texture, fogColor: THREE.Color, light: number}|null} [sky] optional sky picture
 */
export function createWorld(scene, values, models, sky = null) {
  const root = new THREE.Group();
  scene.add(root);

  const radius = values.islandSize;
  const rng = createRng(values.terrainSeed * 31 + 5);

  // --- Terrain and sea -----------------------------------------------------------------
  const terrain = createTerrain({
    radius,
    hilliness: values.hilliness,
    seed: values.terrainSeed,
    visualStyle: values.visualStyle,
    groundColor: values.groundColor,
  });
  root.add(terrain.mesh);
  const heightAt = terrain.heightAt;

  // Spawn point: the dry spot closest to the island centre.
  const HERO_SPAWN = { x: 0, z: 0 };
  search: for (let r = 0; r < radius; r += 1) {
    for (let a = 0; a < 12; a++) {
      const x = Math.cos((a / 12) * Math.PI * 2) * r;
      const z = Math.sin((a / 12) * Math.PI * 2) * r;
      if (heightAt(x, z) > 1) {
        HERO_SPAWN.x = x;
        HERO_SPAWN.z = z;
        break search;
      }
    }
  }

  const cartoon = values.visualStyle === 'cartoon-3d';
  const waterMaterial = cartoon
    ? makeMaterial('cartoon-3d', { color: values.waterColor, transparent: true, opacity: 0.85 })
    : new THREE.MeshStandardMaterial({
        color: values.waterColor,
        transparent: true,
        opacity: 0.82,
        roughness: 0.25,
        metalness: 0.1,
      });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(radius * 12, radius * 12), waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = SEA_LEVEL - 0.05;
  root.add(water);

  // --- Lights --------------------------------------------------------------------------
  // Toon bands come from the sun: less flat ambient light lets the bands read on the ground.
  const HEMI_INTENSITY = cartoon ? 0.85 : 1.1;
  const SUN_INTENSITY = cartoon ? 2.6 : 2.2;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x557755, HEMI_INTENSITY);
  const sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
  // A lower sun for the toon look: the ground then sits in the middle of a light band, and
  // the slopes of the hills step to the next band instead of staying in the top one.
  const sunHeight = cartoon ? 28 : 50;
  sun.position.set(30, sunHeight, 20);
  sun.castShadow = values.shadows;
  sun.shadow.mapSize.set(1024, 1024);
  // The low toon sun grazes the surfaces: without a bias the shadow map draws stripes on them.
  if (cartoon) sun.shadow.normalBias = 0.1;
  const cam = sun.shadow.camera;
  cam.left = -35;
  cam.right = 35;
  cam.top = 35;
  cam.bottom = -35;
  cam.near = 1;
  cam.far = 140;
  root.add(hemi, sun, sun.target);

  // --- Obstacles (trees, rocks) --------------------------------------------------------
  /** Circles the hero cannot walk through: { x, z, r }. */
  const obstacles = [];

  /** Random point on land inside the island, away from the spawn point and other obstacles. */
  const findLandSpot = (minHeight, clearance, spawnClear = 5, random = rng) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random()) * radius * 0.86;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;
      const h = heightAt(x, z);
      if (h < minHeight || h > 4.2) continue;
      if (Math.hypot(x - HERO_SPAWN.x, z - HERO_SPAWN.z) < spawnClear) continue;
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + clearance)) continue;
      return { x, z, y: h };
    }
    return null;
  };

  const treeMaterials = [
    makeMaterial(values.visualStyle, { color: '#5b3d2a' }),
    makeMaterial(values.visualStyle, { color: '#2e8b4a' }),
  ];
  // The glTF tree gets its cartoon look once; the clones share the toon materials and outlines.
  const treeModel =
    models.tree && cartoon ? applyCartoonLook(models.tree.clone(), { unlit: true }) : models.tree;
  for (let i = 0; i < values.treeCount; i++) {
    const spot = findLandSpot(0.7, 1.3);
    if (!spot) continue;
    const scale = 0.8 + rng() * 0.7;
    let tree;
    if (treeModel) {
      tree = treeModel.clone();
    } else {
      tree = new THREE.Group();
      const trunk = new THREE.Mesh(GEO.trunk, treeMaterials[0]);
      trunk.position.y = 0.6;
      const crown = new THREE.Mesh(GEO.crown, treeMaterials[1]);
      crown.position.y = 2.2;
      trunk.castShadow = crown.castShadow = true;
      tree.add(trunk, crown);
      if (cartoon) applyCartoonLook(tree);
    }
    tree.position.set(spot.x, spot.y - 0.05, spot.z);
    tree.scale.multiplyScalar(scale);
    tree.rotation.y = rng() * Math.PI * 2;
    root.add(tree);
    obstacles.push({ x: spot.x, z: spot.z, r: 0.55 * scale });
  }

  const rockMaterial = makeMaterial(values.visualStyle, { color: '#8a8f98' });
  const rockCount = Math.round(values.treeCount / 3);
  for (let i = 0; i < rockCount; i++) {
    const spot = findLandSpot(0.5, 1.2);
    if (!spot) continue;
    const scale = 0.6 + rng() * 0.9;
    const rock = new THREE.Mesh(GEO.rock, rockMaterial);
    rock.scale.set(scale, scale * 0.75, scale);
    rock.position.set(spot.x, spot.y + scale * 0.25, spot.z);
    rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    rock.castShadow = rock.receiveShadow = true;
    if (cartoon) applyCartoonLook(rock);
    root.add(rock);
    obstacles.push({ x: spot.x, z: spot.z, r: scale * 0.85 });
  }

  // --- Placement of collectibles and goal ---------------------------------------------
  const coinSpots = [];
  for (let i = 0; i < values.coinCount; i++) {
    const spot = findLandSpot(0.6, 1.2, 6);
    if (!spot) continue;
    coinSpots.push(spot);
    // Reserve the spot so two coins do not overlap (not an obstacle for the hero: r = 0 check only).
    obstacles.push({ x: spot.x, z: spot.z, r: 0, coin: true });
  }
  // Coins are not solid: take them out of the obstacle list now that spacing is decided.
  for (let i = obstacles.length - 1; i >= 0; i--) if (obstacles[i].coin) obstacles.splice(i, 1);

  // Goal: the candidate land spot farthest from the spawn point.
  let goalSpot = null;
  for (let i = 0; i < 30; i++) {
    const spot = findLandSpot(0.8, 1.5, 12);
    if (spot && (!goalSpot || Math.hypot(spot.x, spot.z) > Math.hypot(goalSpot.x, goalSpot.z)))
      goalSpot = spot;
  }
  goalSpot ??= { x: radius * 0.4, z: 0, y: heightAt(radius * 0.4, 0) };

  return {
    root,
    radius,
    heightAt,
    obstacles,
    coinSpots,
    goalSpot,
    spawn: { x: HERO_SPAWN.x, z: HERO_SPAWN.z },
    /** True while the sky picture is the background (test hook). */
    skyPicture: false,
    /** Swap the sky picture (GB-114: the child picked another sky); call applyLook after. */
    setSky(next) {
      sky?.texture?.dispose();
      sky = next;
    },
    /** Apply look parameters without rebuilding anything. */
    applyLook(v) {
      terrain.recolor(v.groundColor);
      waterMaterial.color.set(v.waterColor);
      sun.castShadow = v.shadows;
      // The sky picture (GB-062) replaces the plain colour unless the child turned it off.
      const picture = sky && v.useSkyImage !== false ? sky : null;
      this.skyPicture = Boolean(picture);
      scene.background = picture ? picture.texture : new THREE.Color(v.skyColor);
      // The lights follow the brightness of the picture: a night or space sky is dimmer.
      const light = picture ? picture.light : 1;
      hemi.intensity = HEMI_INTENSITY * light;
      sun.intensity = SUN_INTENSITY * light;
      this.applyFog(v);
    },
    applyFog(v) {
      // fogAmount 0 = no fog, 1 = thick fog. The fog is the colour of the horizon, so the sea
      // melts into the sky.
      const picture = sky && v.useSkyImage !== false ? sky : null;
      const fogColor = picture ? picture.fogColor : new THREE.Color(v.skyColor);
      scene.fog = v.fogAmount > 0 ? new THREE.FogExp2(fogColor, 0.004 + v.fogAmount * 0.03) : null;
    },
    /** Keep the shadow camera centred on the hero. */
    followLight(x, z) {
      sun.position.set(x + 30, sunHeight, z + 20);
      sun.target.position.set(x, 0, z);
    },
    dispose() {
      scene.remove(root);
      disposeTree(root);
      for (const m of treeMaterials) m.dispose();
      rockMaterial.dispose();
    },
  };
}
