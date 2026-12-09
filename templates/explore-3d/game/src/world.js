// The world: sky, lights, terrain and the scenery of the theme (GB-117). Its shape follows the
// `worldLayout` parameter: island (sea, beaches), streets (city blocks), plain, walled yard.
// Also decides where coins and the goal go. Everything here is rebuilt when a "world" parameter
// changes (see REBUILD_KEYS in game.js).
import * as THREE from 'three';
import { createRng, disposeTree } from './utils.js';
import { createTerrain, SEA_LEVEL } from './terrain.js';
import { makeMaterial } from './materials.js';
import { createDecorKit } from './decor.js';
import { buildIsland } from './layouts/island.js';
import { buildStreets } from './layouts/streets.js';
import { buildPlain } from './layouts/plain.js';
import { buildWalled } from './layouts/walled.js';

const BUILDERS = {
  island: buildIsland,
  streets: buildStreets,
  plain: buildPlain,
  walled: buildWalled,
};

/**
 * Build the world and add it to `scene`.
 * @param {THREE.Scene} scene
 * @param {object} values   current flat config values
 * @param {{decor: {landmark: THREE.Object3D[], prop: THREE.Object3D[], border: THREE.Object3D|null}}} models optional glTF models
 * @param {{texture: THREE.Texture, fogColor: THREE.Color, light: number}|null} [sky] optional sky picture
 */
export function createWorld(scene, values, models, sky = null) {
  const root = new THREE.Group();
  scene.add(root);

  const layout = Object.hasOwn(BUILDERS, values.worldLayout) ? values.worldLayout : 'island';
  const radius = values.worldSize;
  const rng = createRng(values.terrainSeed * 31 + 5);

  // --- Terrain and sea -----------------------------------------------------------------
  const terrain = createTerrain({
    layout,
    radius,
    hilliness: values.hilliness,
    seed: values.terrainSeed,
    visualStyle: values.visualStyle,
    groundColor: values.groundColor,
  });
  root.add(terrain.mesh);
  const heightAt = terrain.heightAt;

  const cartoon = values.visualStyle === 'cartoon-3d';
  let waterMaterial = null;
  if (layout === 'island') {
    waterMaterial = cartoon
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
  }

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

  // --- Scenery, collectibles and goal -------------------------------------------------
  /** Things the hero cannot walk through: circles { x, z, r } and boxes { x, z, hw, hd, r }. */
  const obstacles = [];
  const kit = createDecorKit(values, models.decor, layout);
  const placed = BUILDERS[layout]({ root, values, radius, rng, heightAt, kit, obstacles, layout });
  const { spawn, coinSpots, goalSpot, bounds } = placed;

  return {
    root,
    radius,
    layout,
    heightAt,
    obstacles,
    coinSpots,
    goalSpot,
    spawn: { x: spawn.x, z: spawn.z },
    /** Height of the sea, or null when the world has none (nothing to fall into). */
    waterLevel: placed.waterLevel,
    /** What the scenery is made of (test hook): glTF models and primitive shapes. */
    decorStats: { ...kit.stats },
    /** Keep a hero inside the walls / limits of the world (a circle or a square), if any. */
    contain(hero) {
      if (!bounds) return;
      if (bounds.kind === 'circle') {
        const d = Math.hypot(hero.x, hero.z);
        if (d <= bounds.r) return;
        const nx = hero.x / d;
        const nz = hero.z / d;
        hero.x = nx * bounds.r;
        hero.z = nz * bounds.r;
        const out = hero.vx * nx + hero.vz * nz;
        if (out > 0) {
          hero.vx -= out * nx;
          hero.vz -= out * nz;
        }
        hero.speed *= 0.9;
        return;
      }
      const h = bounds.half;
      const cx = Math.max(-h, Math.min(h, hero.x));
      const cz = Math.max(-h, Math.min(h, hero.z));
      if (cx !== hero.x || cz !== hero.z) {
        hero.x = cx;
        hero.z = cz;
        hero.vx = hero.vz = 0;
        hero.speed *= 0.9;
      }
    },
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
      waterMaterial?.color.set(v.waterColor);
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
      kit.dispose();
      placed.dispose?.();
    },
  };
}
