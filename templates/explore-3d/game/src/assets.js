// Optional glTF models. The game works without any asset (primitive shapes are used instead);
// when assets.json fills a slot with a .glb/.gltf URL (for example /assets/quaternius/...),
// the model replaces the primitive shape.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSkyChoice } from './sky.js';
import { readDecorSlots } from './decor-slots.js';

/**
 * Two Quaternius megakits ship their glTF files with textures named relative to the model but
 * stored in the `Textures/` folder of the pack: the browser asks for a file that is not there
 * (404 without CORS headers, a console error, an untextured model). Ask for the right one.
 */
const TEXTURE_PACKS = ['quaternius-fantasy-props-megakit', 'quaternius-modular-scifi-megakit'];
export function fixTextureUrl(url) {
  const m = /^(.*\/assets\/([^/]+))\/(?:[^?#]*\/)?([^/?#]+\.(?:png|jpe?g))(\?.*)?$/i.exec(url);
  if (!m || !TEXTURE_PACKS.includes(m[2]) || /\/Textures\//.test(url)) return url;
  return `${m[1]}/Textures/${m[3]}`;
}

const manager = new THREE.LoadingManager();
manager.setURLModifier(fixTextureUrl);
const loader = new GLTFLoader(manager);

/**
 * Load one model and scale it so its height is `targetHeight`. Resolves to null on any failure.
 * The result is a group standing on y = 0, centred on x/z, with `userData.footprint` = { w, d }
 * (size on the ground after scaling) and `userData.height`.
 */
export async function loadModel(url, targetHeight) {
  if (!url || !/\.(glb|gltf)(\?.*)?$/i.test(url)) return null;
  try {
    const gltf = await loader.loadAsync(url);
    const root = gltf.scene;
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0 ? targetHeight / size.y : 1;
    root.scale.setScalar(scale);
    // Stand the model on y = 0 and centre it horizontally.
    box.setFromObject(root);
    const center = box.getCenter(new THREE.Vector3());
    root.position.set(-center.x, -box.min.y, -center.z);
    const holder = new THREE.Group();
    holder.add(root);
    const fit = box.getSize(new THREE.Vector3());
    holder.userData.footprint = { w: fit.x, d: fit.z };
    holder.userData.height = fit.y;
    // Animation clips of the model (idle, walk...), played by the Hero.
    holder.userData.clips = gltf.animations ?? [];
    holder.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    return holder;
  } catch (err) {
    console.warn('Model could not be loaded, using the primitive shape instead:', url, err);
    return null;
  }
}

/**
 * Load the models named by the asset slots. `hero` is the character; `decor` the scenery of
 * GB-117: { landmark: Object3D[], prop: Object3D[], border: Object3D|null }. A model that cannot
 * be loaded is left out (the world draws a primitive shape in its place).
 */
export async function loadSlotModels(slots) {
  const wanted = readDecorSlots(slots);
  const load = async (item) => {
    const model = await loadModel(item.url, item.height);
    if (model) model.userData.water = item.water;
    return model;
  };
  const [hero, landmark, prop, border] = await Promise.all([
    loadModel(slots?.hero?.url, 1.7),
    Promise.all(wanted.landmark.map(load)),
    Promise.all(wanted.prop.map(load)),
    wanted.border ? load(wanted.border) : null,
  ]);
  return {
    hero,
    decor: { landmark: landmark.filter(Boolean), prop: prop.filter(Boolean), border },
  };
}

/**
 * Load the sky: the one the child chose with the `sky` parameter (GB-114), or by default the
 * picture of the `sky` slot (GB-062). Resolves to null when there is none (the plain colour).
 */
export function loadSlotSky(slots, choice) {
  return loadSkyChoice(choice, slots?.sky?.url);
}
