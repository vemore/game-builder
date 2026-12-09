// The world of the race (GB-118): flat ground, the track ribbon with its kerbs and start line,
// the scenery of the theme along the track, lights and sky. Rebuilt when a "world" parameter
// changes (see REBUILD_KEYS in game.js).
import * as THREE from 'three';
import { createRng, disposeTree } from './utils.js';
import { makeMaterial } from './materials.js';
import { applyCartoonLook } from './toon.js';
import { createDecorKit, colliderFor } from './decor.js';
import { buildCenterline, frameAt, startPose } from './track.js';

/** Most kerb / border pieces along the track (cost on weak machines). */
const MAX_BORDERS = 120;
const KERB_COLORS = [new THREE.Color('#e23b3b'), new THREE.Color('#f4f4f0')];

/** A black and white checkerboard texture for the start line and the banner. */
function checkerTexture(cols, rows) {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = cols * size;
  canvas.height = rows * size;
  const ctx = canvas.getContext('2d');
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#1a1a22';
      ctx.fillRect(c * size, r * size, size, size);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Build the world and add it to `scene`.
 * @param {THREE.Scene} scene
 * @param {object} values   current flat config values
 * @param {{decor: object}} models optional glTF models (see assets.js)
 * @param {{texture: THREE.Texture, fogColor: THREE.Color, light: number}|null} [sky] optional sky picture
 */
export function createWorld(scene, values, models, sky = null) {
  const root = new THREE.Group();
  scene.add(root);
  const own = []; // textures and materials made here
  const cartoon = values.visualStyle === 'cartoon-3d';
  const rng = createRng(values.trackSeed * 31 + 5);
  const width = values.trackWidth;

  // --- The track ---------------------------------------------------------------------------
  const { points } = buildCenterline({
    shape: values.trackShape,
    length: values.trackLength,
    seed: values.trackSeed,
  });
  const n = points.length;
  const frames = points.map((_, i) => frameAt(points, i));
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const margin = 40;
  const half = Math.max(maxX - minX, maxZ - minZ) / 2 + margin;
  const cx = (minX + maxX) / 2;
  const cz = (minZ + maxZ) / 2;

  // Ground: a flat square around the track.
  const groundMat = makeMaterial(values.visualStyle, { color: values.groundColor });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  ground.userData.noOutline = true;
  root.add(ground);

  // A ribbon along the centre line: one quad per sample (so a colour changes sharply), from
  // `offset - halfWidth` to `offset + halfWidth` on the left normal. Faces up (normals forced).
  const ribbon = (halfWidth, offset, y, colorOf) => {
    const positions = [];
    const colors = [];
    const indices = [];
    for (let i = 0; i < n; i++) {
      const a = frames[i];
      const b = frames[(i + 1) % n];
      const lo = offset - halfWidth;
      const hi = offset + halfWidth;
      const base = positions.length / 3;
      positions.push(
        a.x + a.nx * lo,
        y,
        a.z + a.nz * lo,
        a.x + a.nx * hi,
        y,
        a.z + a.nz * hi,
        b.x + b.nx * lo,
        y,
        b.z + b.nz * lo,
        b.x + b.nx * hi,
        y,
        b.z + b.nz * hi,
      );
      if (colorOf) {
        const c = colorOf(i);
        for (let k = 0; k < 4; k++) colors.push(c.r, c.g, c.b);
      }
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (colorOf) geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        Array.from({ length: positions.length }, (_, k) => (k % 3 === 1 ? 1 : 0)),
        3,
      ),
    );
    geometry.setIndex(indices);
    own.push(geometry);
    return geometry;
  };

  const trackMat = makeMaterial(values.visualStyle, { color: values.trackColor });
  const trackMesh = new THREE.Mesh(ribbon(width / 2, 0, 0.06), trackMat);
  trackMesh.receiveShadow = true;
  trackMesh.userData.noOutline = true;
  trackMesh.material.side = THREE.DoubleSide;
  // Keep the ribbon behind the kerbs at a distance, where the depth buffer is coarse.
  trackMesh.material.polygonOffset = true;
  trackMesh.material.polygonOffsetFactor = 1;
  trackMesh.material.polygonOffsetUnits = 1;
  root.add(trackMesh);

  // Kerbs: red and white pieces on both edges, three samples long each.
  const kerbMat = makeMaterial(values.visualStyle, { vertexColors: true });
  kerbMat.side = THREE.DoubleSide;
  const kerbColor = (i) => KERB_COLORS[Math.floor(i / 3) % 2];
  for (const side of [-1, 1]) {
    const mesh = new THREE.Mesh(ribbon(0.3, side * (width / 2 + 0.3), 0.08, kerbColor), kerbMat);
    mesh.userData.noOutline = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // Dashes along the centre of the track.
  const dashMat = new THREE.MeshBasicMaterial({ color: '#f4f4f0' });
  const dashGeo = new THREE.BoxGeometry(0.25, 0.04, 1.6);
  own.push(dashMat, dashGeo);
  const dashIndices = [];
  for (let i = 8; i < n - 8; i += 6) dashIndices.push(i);
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashIndices.length);
  const dummy = new THREE.Object3D();
  dashIndices.forEach((i, k) => {
    const f = frames[i];
    dummy.position.set(f.x, 0.1, f.z);
    dummy.rotation.set(0, Math.atan2(f.tx, f.tz), 0);
    dummy.updateMatrix();
    dashes.setMatrixAt(k, dummy.matrix);
  });
  root.add(dashes);

  // --- Start line and gantry -----------------------------------------------------------------
  const start = startPose(points);
  const startFrame = frames[0];
  const lineTexture = checkerTexture(Math.max(4, Math.round(width / 1.2)), 2);
  own.push(lineTexture);
  const lineMat = new THREE.MeshBasicMaterial({ map: lineTexture });
  own.push(lineMat);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.6), lineMat);
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = start.yaw; // the long side across the track
  line.position.set(startFrame.x, 0.11, startFrame.z);
  own.push(line.geometry);
  root.add(line);

  const gantry = new THREE.Group();
  const poleMat = makeMaterial(values.visualStyle, { color: '#d9dde6' });
  const poleGeo = new THREE.CylinderGeometry(0.25, 0.3, 6, 8);
  own.push(poleMat, poleGeo);
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(side * (width / 2 + 0.9), 3, 0);
    pole.castShadow = true;
    gantry.add(pole);
  }
  const bannerTexture = checkerTexture(Math.max(8, Math.round(width * 0.8)), 2);
  own.push(bannerTexture);
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTexture, side: THREE.DoubleSide });
  own.push(bannerMat);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(width + 1.8, 1.4), bannerMat);
  banner.position.set(0, 5.6, 0);
  own.push(banner.geometry);
  gantry.add(banner);
  if (cartoon) applyCartoonLook(gantry);
  gantry.position.set(startFrame.x, 0, startFrame.z);
  gantry.rotation.y = start.yaw; // local X runs across the track
  root.add(gantry);

  // --- Lights (same as the exploration world) --------------------------------------------------
  const HEMI_INTENSITY = cartoon ? 0.85 : 1.1;
  const SUN_INTENSITY = cartoon ? 2.6 : 2.2;
  const hemi = new THREE.HemisphereLight(0xffffff, 0x557755, HEMI_INTENSITY);
  const sun = new THREE.DirectionalLight(0xffffff, SUN_INTENSITY);
  const sunHeight = cartoon ? 28 : 50;
  sun.position.set(30, sunHeight, 20);
  sun.castShadow = values.shadows;
  sun.shadow.mapSize.set(1024, 1024);
  if (cartoon) sun.shadow.normalBias = 0.1;
  const cam = sun.shadow.camera;
  cam.left = -35;
  cam.right = 35;
  cam.top = 35;
  cam.bottom = -35;
  cam.near = 1;
  cam.far = 140;
  root.add(hemi, sun, sun.target);

  // --- Scenery along the track -----------------------------------------------------------------
  const kit = createDecorKit(values, models.decor, 'track');
  const obstacles = [];
  // Hash grid of the track samples: distance to the track in O(1) for the scenery.
  const CELL = 8;
  const grid = new Map();
  const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const p of points) {
    const key = cellKey(p.x, p.z);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(p);
  }
  const distanceToTrack = (x, z, limit) => {
    const reach = Math.ceil(limit / CELL);
    let best = Infinity;
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        for (const p of grid.get(`${gx + i},${gz + j}`) ?? []) {
          best = Math.min(best, Math.hypot(p.x - x, p.z - z));
        }
      }
    }
    return best;
  };
  const free = (x, z, clearance, radius) =>
    distanceToTrack(x, z, clearance + radius) > clearance + radius &&
    !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + radius + 0.8) &&
    Math.abs(x - cx) < half - 3 &&
    Math.abs(z - cz) < half - 3;

  // Border pieces just outside the kerb, on the outer side of each bend; not solid.
  const borderSample = kit.spawnBorder();
  const along = Math.max(borderSample.w, borderSample.d);
  const turned = borderSample.d > borderSample.w;
  const stepSamples = Math.max(Math.ceil(n / MAX_BORDERS), Math.round(Math.max(4, along * 1.1)));
  for (let i = 0; i < n; i += stepSamples) {
    const f = frames[i];
    const x = f.x - f.nx * (width / 2 + 1.5);
    const z = f.z - f.nz * (width / 2 + 1.5);
    if (distanceToTrack(x, z, width / 2 + 1) < width / 2 + 0.8) continue;
    const piece = i === 0 ? borderSample : kit.spawnBorder();
    piece.object.position.set(x, 0, z);
    piece.object.rotation.y = -Math.atan2(f.tz, f.tx) + (turned ? Math.PI / 2 : 0);
    root.add(piece.object);
  }

  const place = (item, role, x, z) => {
    item.object.position.set(x, 0, z);
    item.object.rotation.y = rng() * Math.PI * 2;
    root.add(item.object);
    const collider = colliderFor(item, role, x, z, 'track');
    if (collider) obstacles.push(collider);
  };
  const propCount = Math.round(values.decorCount * 0.6);
  for (let k = 0; k < propCount; k++) {
    const item = kit.spawnProp(rng, { scale: 0.7 + rng() * 0.8 });
    for (let attempt = 0; attempt < 12; attempt++) {
      const f = frames[Math.floor(rng() * n)];
      const side = rng() < 0.5 ? -1 : 1;
      const dist = width / 2 + 3 + rng() * 3;
      const x = f.x + f.nx * side * dist;
      const z = f.z + f.nz * side * dist;
      if (!free(x, z, width / 2 + 2, Math.max(item.w, item.d) / 2)) continue;
      place(item, 'prop', x, z);
      break;
    }
  }
  for (let k = 0; k < values.decorCount; k++) {
    const item = kit.spawnLandmark(rng, { scale: 0.8 + rng() * 0.7 });
    for (let attempt = 0; attempt < 16; attempt++) {
      const f = frames[Math.floor(rng() * n)];
      const side = rng() < 0.5 ? -1 : 1;
      const dist = width / 2 + 8 + rng() * 22;
      const x = f.x + f.nx * side * dist;
      const z = f.z + f.nz * side * dist;
      if (!free(x, z, width / 2 + 2, Math.max(item.w, item.d) / 2)) continue;
      place(item, 'landmark', x, z);
      break;
    }
  }

  return {
    root,
    layout: 'track',
    radius: half,
    heightAt: () => 0,
    obstacles,
    /** Closed centre line of the track and its width (the game reads them every frame). */
    track: { points, frames, width, start },
    waterLevel: null,
    spawn: { x: start.x, z: start.z },
    decorStats: { ...kit.stats },
    /** True while the sky picture is the background (test hook). */
    skyPicture: false,
    /** Keep the car on the ground square. */
    contain(hero) {
      const h = half - 1;
      const x = Math.max(cx - h, Math.min(cx + h, hero.x));
      const z = Math.max(cz - h, Math.min(cz + h, hero.z));
      if (x !== hero.x || z !== hero.z) {
        hero.x = x;
        hero.z = z;
        hero.speed *= 0.8;
      }
    },
    /** Swap the sky picture (GB-114: the child picked another sky); call applyLook after. */
    setSky(next) {
      sky?.texture?.dispose();
      sky = next;
    },
    /** Apply look parameters without rebuilding anything. */
    applyLook(v) {
      groundMat.color.set(v.groundColor);
      trackMat.color.set(v.trackColor);
      sun.castShadow = v.shadows;
      const picture = sky && v.useSkyImage !== false ? sky : null;
      this.skyPicture = Boolean(picture);
      scene.background = picture ? picture.texture : new THREE.Color(v.skyColor);
      const light = picture ? picture.light : 1;
      hemi.intensity = HEMI_INTENSITY * light;
      sun.intensity = SUN_INTENSITY * light;
      this.applyFog(v);
    },
    applyFog(v) {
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
      for (const o of own) o.dispose();
    },
  };
}
