// Optional glTF models. The game works without any asset (primitive shapes are used instead);
// when assets.json fills a slot with a .glb/.gltf URL (for example /assets/quaternius/...),
// the model replaces the primitive shape.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadSkyChoice } from './sky.js';
import { readDecorSlots } from './decor-slots.js';

const loader = new GLTFLoader();
const MODEL_URL = /\.(glb|gltf)(\?.*)?$/i;

/**
 * Some glTF files (Kenney Nature Kit, Quaternius Modular Sci-Fi) declare fully metallic, rough
 * materials. With no environment map in the scene, three.js renders such a surface almost black:
 * trees come out as dark silhouettes. Scenery is diffuse, so the metal is turned down.
 */
function softenMetal(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (!m?.isMeshStandardMaterial || m.envMap) continue;
      if (m.metalness > 0.1) m.metalness = 0.1;
      if (m.roughness < 0.8) m.roughness = 0.8;
    }
  });
}

/** Parsed models by URL, for the pieces of assemblies (one wall block serves many places). */
const pieceCache = new Map();
const loadPiece = (url) => {
  if (!pieceCache.has(url)) pieceCache.set(url, loader.loadAsync(url));
  return pieceCache.get(url);
};

const AXES = ['x', 'y', 'z'];
const num = (v, fallback) => (Number.isFinite(v) ? v : fallback);

/**
 * An assembly of several models in one group, from parts `[{ url, at, rotY, scale, spin }]`:
 * `at` (x, y, z) and `scale` (a number or x, y, z) in the native units of the files, `rotY` in
 * degrees, `spin` = `{ axis, speed }` (radians per second) for a piece that turns around its own
 * origin (the sails of a mill). A piece is a node `{ at, rotY, scale } > { spin } > model`; the
 * spinning node carries `userData.spin`, which the decor kit animates in every clone. A piece
 * that cannot be loaded is left out; null when none loads.
 */
async function buildAssembly(parts) {
  const loaded = await Promise.all(
    parts.map((p) =>
      loadPiece(p.url).then(
        (gltf) => gltf,
        (err) => {
          console.warn('Model piece could not be loaded:', p.url, err);
          return null;
        },
      ),
    ),
  );
  const group = new THREE.Group();
  loaded.forEach((gltf, i) => {
    if (!gltf) return;
    const p = parts[i];
    const model = gltf.scene.clone(true);
    softenMetal(model);
    const spinner = new THREE.Group();
    spinner.add(model);
    if (p.spin && AXES.includes(p.spin.axis)) {
      spinner.userData.spin = { axis: p.spin.axis, speed: num(p.spin.speed, 1) };
    }
    const node = new THREE.Group();
    node.add(spinner);
    const at = Array.isArray(p.at) ? p.at : [0, 0, 0];
    node.position.set(num(at[0], 0), num(at[1], 0), num(at[2], 0));
    node.rotation.y = THREE.MathUtils.degToRad(num(p.rotY, 0));
    if (Array.isArray(p.scale))
      node.scale.set(num(p.scale[0], 1), num(p.scale[1], 1), num(p.scale[2], 1));
    else node.scale.setScalar(num(p.scale, 1));
    group.add(node);
  });
  return group.children.length ? group : null;
}

/**
 * Load one model and scale it so its height is `targetHeight`. With `parts` the model is an
 * assembly (see `buildAssembly`) scaled as a whole. Resolves to null on any failure.
 * The result is a group standing on y = 0, centred on x/z, with `userData.footprint` = { w, d }
 * (size on the ground after scaling) and `userData.height`.
 */
export async function loadModel(url, targetHeight, parts) {
  if (!url || !MODEL_URL.test(url)) return null;
  try {
    let root;
    let animations = [];
    if (parts?.length) {
      root = await buildAssembly(parts);
      if (!root) return null;
    } else {
      const gltf = await loader.loadAsync(url);
      root = gltf.scene;
      animations = gltf.animations ?? [];
      softenMetal(root);
    }
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const scale = size.y > 0 ? targetHeight / size.y : 1;
    root.scale.multiplyScalar(scale);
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
    holder.userData.clips = animations;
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
 * GB-117: { landmark: Object3D[], prop: Object3D[], detail: Object3D[], border: Object3D|null }.
 * A model that cannot be loaded is left out (the world draws a primitive shape in its place).
 * Each decor model carries `userData.water` and `userData.weight`.
 */
export async function loadSlotModels(slots) {
  const wanted = readDecorSlots(slots);
  const load = async (item) => {
    const model = await loadModel(item.url, item.height, item.parts);
    if (model) {
      model.userData.water = item.water;
      model.userData.weight = item.weight ?? 1;
    }
    return model;
  };
  const [hero, landmark, prop, detail, border] = await Promise.all([
    loadModel(slots?.hero?.url, 1.7),
    Promise.all(wanted.landmark.map(load)),
    Promise.all(wanted.prop.map(load)),
    Promise.all(wanted.detail.map(load)),
    wanted.border ? load(wanted.border) : null,
  ]);
  return {
    hero,
    decor: {
      landmark: landmark.filter(Boolean),
      prop: prop.filter(Boolean),
      detail: detail.filter(Boolean),
      border,
    },
  };
}

/**
 * Load the sky: the one the child chose with the `sky` parameter (GB-114), or by default the
 * picture of the `sky` slot (GB-062). Resolves to null when there is none (the plain colour).
 */
export function loadSlotSky(slots, choice) {
  return loadSkyChoice(choice, slots?.sky?.url);
}
