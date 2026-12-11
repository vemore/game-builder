// The world of the race (GB-118): flat ground, the track ribbon with its kerbs and start line,
// the scenery of the theme along the track, lights and sky. Rebuilt when a "world" parameter
// changes (see REBUILD_KEYS in game.js).
// GB-177: the circuit is dressed: kerbs that turn red and white in the corners, gravel run-offs,
// tyre stacks, barriers and signs on the outside of the bends, grandstands with a crowd and a start
// gantry, flags, floodlights, billboards, vendor marquees, scenery clusters behind the barriers,
// strewn details and a ring of hills. The small things are merged (trackside.js).
import * as THREE from 'three';
import { createRng, disposeTree } from './utils.js';
import { makeMaterial } from './materials.js';
import { applyCartoonLook } from './toon.js';
import { createDecorKit, colliderFor, scatterDetails } from './decor.js';
import {
  buildCenterline,
  curvatures,
  findCorners,
  frameAt,
  maxCurvature,
  startPose,
  stripArrays,
  taper,
  yawOf,
} from './track.js';
import {
  BatchSet,
  barrierSegment,
  billboard,
  chevronSign,
  flagPole,
  grandstand,
  lightTower,
  makePalette,
  marquee,
  timingTower,
  person,
  startGantry,
  trafficCone,
  tyreStack,
} from './trackside.js';

/** Most kerb / border pieces along the track (cost on weak machines). */
const MAX_BORDERS = 120;
const KERB_COLORS = [new THREE.Color('#e23b3b'), new THREE.Color('#f4f4f0')];
const KERB_STRAIGHT = new THREE.Color('#ecece6');
/** Width of the gravel run-off on the outside of a bend, beyond the kerb. */
const RUNOFF = 3.2;
/** Distance (from the edge of the track) of the tyre stacks, the barrier and the signs. */
const TYRE_AT = 4.1;
const BARRIER_AT = 5.5;
const SIGN_AT = 7.2;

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

/** Local (lx, lz) of a frame at (x, z) turned by `yaw` -> world ground point. */
function toWorld(x, z, yaw, lx, lz) {
  return {
    x: x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
    z: z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
  };
}

/** Several strip arrays (see stripArrays) in one. */
function joinStrips(list) {
  const out = { positions: [], normals: [], colors: [], indices: [] };
  for (const s of list) {
    const base = out.positions.length / 3;
    out.positions.push(...s.positions);
    out.normals.push(...s.normals);
    out.colors.push(...s.colors);
    for (const i of s.indices) out.indices.push(base + i);
  }
  return out;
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
  const dress = createRng(values.trackSeed * 131 + 9); // the dressing has its own random stream
  const width = values.trackWidth;
  const edge = width / 2;

  // --- The track ---------------------------------------------------------------------------
  const { points } = buildCenterline({
    shape: values.trackShape,
    length: values.trackLength,
    seed: values.trackSeed,
  });
  const n = points.length;
  const frames = points.map((_, i) => frameAt(points, i));
  const kappa = curvatures(points);
  const corners = findCorners(points);
  /** Per sample: -1 / +1 inside a corner (its turn direction), 0 on a straight; plus a 0..1 weight. */
  const cornerDir = new Int8Array(n);
  const cornerWeight = new Float32Array(n);
  /** Per sample: the side (sign on the left normal) of the gravel run-off, 0 when there is none. */
  const runoffSide = new Int8Array(n);
  for (const c of corners) {
    for (let j = -5; j < c.length + 5; j++) {
      const i = (((c.from + j) % n) + n) % n;
      runoffSide[i] = -c.dir;
      if (j >= 0 && j < c.length) {
        cornerDir[i] = c.dir;
        cornerWeight[i] = Math.max(cornerWeight[i], taper(j, c.length, 6));
      }
    }
  }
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
  const palette = makePalette(values.groundColor);

  // Ground: a flat square around the track.
  const groundMat = makeMaterial(values.visualStyle, { color: values.groundColor });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, half * 2), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  ground.userData.noOutline = true;
  root.add(ground);

  const geometryOf = (arrays, withColors = true) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(arrays.positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(arrays.normals, 3));
    if (withColors)
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(arrays.colors, 3));
    geometry.setIndex(arrays.indices);
    own.push(geometry);
    return geometry;
  };
  /** A flat strip mesh (no outline, receives shadows). */
  const addStrip = (arrays, material, { colors = false, order = 0 } = {}) => {
    const mesh = new THREE.Mesh(geometryOf(arrays, colors), material);
    mesh.userData.noOutline = true;
    mesh.receiveShadow = true;
    mesh.renderOrder = order;
    root.add(mesh);
    return mesh;
  };

  // Mowing stripes: a faint light band every 10 samples on both sides of the track.
  const mowMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.07,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
  });
  own.push(mowMat);
  for (const side of [-1, 1]) {
    const bands = [];
    for (let c = 1; c * 10 < n; c += 2) {
      const count = Math.min(10, n - c * 10);
      const lo = edge + 1.2;
      const hi = edge + 17;
      bands.push(
        stripArrays(
          frames,
          c * 10,
          count,
          () => side * lo,
          () => side * hi,
          0.03,
        ),
      );
    }
    if (bands.length) addStrip(joinStrips(bands), mowMat, { order: -2 });
  }

  // Gravel run-off on the outside of every bend: a tapered sandy strip beyond the kerb.
  const gravelColor = new THREE.Color(values.groundColor).lerp(new THREE.Color('#b9b4a8'), 0.72);
  const gravelMat = makeMaterial(values.visualStyle, { color: gravelColor });
  gravelMat.polygonOffset = true;
  gravelMat.polygonOffsetFactor = 2;
  gravelMat.polygonOffsetUnits = 2;
  gravelMat.side = THREE.DoubleSide;
  own.push(gravelMat);
  const gravel = [];
  for (const c of corners) {
    const side = -c.dir;
    const count = Math.min(n, c.length + 10);
    const from = c.from - 5;
    const reach = (j) => edge + 0.5 + RUNOFF * taper(j, count, 8);
    gravel.push(
      stripArrays(
        frames,
        from,
        count,
        (j) => (side > 0 ? edge + 0.5 : -reach(j)),
        (j) => (side > 0 ? reach(j) : -(edge + 0.5)),
        0.04,
      ),
    );
  }
  if (gravel.length) addStrip(joinStrips(gravel), gravelMat);

  const trackMat = makeMaterial(values.visualStyle, { color: values.trackColor });
  const trackMesh = new THREE.Mesh(
    geometryOf(
      stripArrays(
        frames,
        0,
        n,
        () => -edge,
        () => edge,
        0.06,
      ),
      false,
    ),
    trackMat,
  );
  trackMesh.receiveShadow = true;
  trackMesh.userData.noOutline = true;
  trackMesh.material.side = THREE.DoubleSide;
  // Keep the ribbon behind the kerbs at a distance, where the depth buffer is coarse.
  trackMesh.material.polygonOffset = true;
  trackMesh.material.polygonOffsetFactor = 1;
  trackMesh.material.polygonOffsetUnits = 1;
  root.add(trackMesh);

  // Kerbs: red and white in the bends (wider on the inside), a plain pale edge on the straights.
  const kerbMat = makeMaterial(values.visualStyle, { vertexColors: true });
  kerbMat.side = THREE.DoubleSide;
  const kerbColor = (i) =>
    cornerDir[((i % n) + n) % n] === 0 ? KERB_STRAIGHT : KERB_COLORS[Math.floor(i / 3) % 2];
  for (const side of [-1, 1]) {
    const inner = (j) => (cornerDir[j % n] === side ? 0.25 * cornerWeight[j % n] : 0);
    const mesh = addStrip(
      stripArrays(
        frames,
        0,
        n,
        (j) => side * (edge + 0.05) - (side > 0 ? 0 : 0.6 + inner(j)),
        (j) => side * (edge + 0.05) + (side > 0 ? 0.6 + inner(j) : 0),
        0.08,
        (j) => kerbColor(j),
      ),
      kerbMat,
      { colors: true },
    );
    mesh.userData.noOutline = true;
  }
  // The white line just inside each kerb.
  const lineMat = new THREE.MeshBasicMaterial({ color: '#f4f4f0' });
  own.push(lineMat);
  for (const side of [-1, 1]) {
    addStrip(
      stripArrays(
        frames,
        0,
        n,
        () => side * (edge - 0.35) - 0.08,
        () => side * (edge - 0.35) + 0.08,
        0.09,
      ),
      lineMat,
    );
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
  const lineMat2 = new THREE.MeshBasicMaterial({ map: lineTexture });
  own.push(lineMat2);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.6), lineMat2);
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = start.yaw; // the long side across the track
  line.position.set(startFrame.x, 0.11, startFrame.z);
  own.push(line.geometry);
  root.add(line);

  // Everything solid and small is merged into these batches (cut by map cell).
  const solid = new BatchSet(56);
  const obstacles = [];
  /** Circles kept free of scenery without being solid for the car. */
  const reserved = [];
  const circle = (x, z, r) => obstacles.push({ x, z, r });

  const gantryHalf = edge + 2.3;
  {
    const b = solid.at(startFrame.x, startFrame.z).frame(startFrame.x, 0, startFrame.z, start.yaw);
    for (const c of startGantry(b, { half: gantryHalf, pal: palette })) {
      const p = toWorld(startFrame.x, startFrame.z, start.yaw, c.lx, c.lz);
      circle(p.x, p.z, c.r);
    }
  }
  const bannerTexture = checkerTexture(Math.max(8, Math.round(width * 0.8)), 2);
  own.push(bannerTexture);
  const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTexture, side: THREE.DoubleSide });
  own.push(bannerMat);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(gantryHalf * 2 - 1.1, 1.3), bannerMat);
  banner.position.set(startFrame.x, 5.5, startFrame.z);
  banner.rotation.y = start.yaw; // local X runs across the track
  own.push(banner.geometry);
  root.add(banner);

  // The starting grid: painted boxes behind the line.
  {
    const b = solid
      .at(startFrame.x, startFrame.z)
      .frame(startFrame.x, 0.1, startFrame.z, start.yaw);
    for (let row = 0; row < 4; row++) {
      for (const col of [-1, 1]) {
        const lx = col * width * 0.22 + (row % 2 ? col * 0.9 : 0);
        const lz = -4.5 - row * 4.2;
        b.box(lx - 0.95, 0, lz, 0.14, 0.02, 2.4, palette.white);
        b.box(lx + 0.95, 0, lz, 0.14, 0.02, 2.4, palette.white);
        b.box(lx, 0, lz - 1.2, 1.9, 0.02, 0.14, palette.white);
      }
    }
  }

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
  // Hash grid of the track samples: distance to the track in O(1) for the scenery.
  const CELL = 8;
  const grid = new Map();
  const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  points.forEach((p, i) => {
    const key = cellKey(p.x, p.z);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push({ x: p.x, z: p.z, i });
  });
  /** Closest track sample within `limit`: { d, i } (d is Infinity when none). */
  const nearestSample = (x, z, limit) => {
    const reach = Math.ceil(limit / CELL);
    let best = { d: Infinity, i: -1 };
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        for (const p of grid.get(`${gx + i},${gz + j}`) ?? []) {
          const d = Math.hypot(p.x - x, p.z - z);
          if (d < best.d) best = { d, i: p.i };
        }
      }
    }
    return best;
  };
  const distanceToTrack = (x, z, limit) => nearestSample(x, z, limit).d;
  /** Is (x, z) on the gravel run-off of a bend? */
  const inRunoff = (x, z) => {
    const s = nearestSample(x, z, edge + RUNOFF + 2);
    if (s.i < 0 || runoffSide[s.i] === 0) return false;
    const f = frames[s.i];
    const side = (x - f.x) * f.nx + (z - f.z) * f.nz > 0 ? 1 : -1;
    return side === runoffSide[s.i] && s.d < edge + 0.6 + RUNOFF + 0.8;
  };
  const inGround = (x, z, pad = 3) =>
    Math.abs(x - cx) < half - pad && Math.abs(z - cz) < half - pad;
  /** Nothing solid or reserved within `pad` of (x, z) plus `radius`. */
  const clearOf = (x, z, radius, pad = 0.8) =>
    !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + radius + pad) &&
    !reserved.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + radius);
  const free = (x, z, clearance, radius) =>
    distanceToTrack(x, z, clearance + radius) > clearance + radius &&
    clearOf(x, z, radius) &&
    !inRunoff(x, z) &&
    inGround(x, z);
  /** A ground point `dist` from the centre line at sample `i`, on `side` (+1 left, -1 right). */
  const beside = (i, side, dist) => {
    const f = frames[((i % n) + n) % n];
    return { x: f.x + f.nx * side * dist, z: f.z + f.nz * side * dist, f };
  };
  /** True when (x, z) is not closer to another part of the track than `dist` - 0.8. */
  const awayFromTrack = (x, z, dist) =>
    distanceToTrack(x, z, dist + 1) >= dist - 0.8 && inGround(x, z);

  // Grandstands near the start: on the straight after the line (outside, then inside) and one
  // behind the line. Each needs a straight stretch and free ground all around.
  const stands = [];
  const tryStand = (side, anchors) => {
    for (const anchor of anchors) {
      for (const [tiers, length] of [
        [4, 16],
        [3, 13],
        [2, 10],
      ]) {
        const from = anchor - Math.round(length / 2);
        if (maxCurvature(kappa, from, length) > 1 / 45) continue;
        const front = beside(anchor, side, edge + 5);
        const faceX = -front.f.nx * side;
        const faceZ = -front.f.nz * side;
        const yaw = yawOf(faceX, faceZ);
        const reach = tiers * 1.3 + 2.5;
        let ok = true;
        for (const lz of [0, 1.2, -reach / 2, -reach]) {
          for (const lx of [-length / 2, 0, length / 2]) {
            const p = toWorld(front.x, front.z, yaw, lx, lz);
            if (!awayFromTrack(p.x, p.z, edge + 3.5) || !clearOf(p.x, p.z, 0.5, 1.5)) ok = false;
          }
        }
        if (!ok) continue;
        const b = solid.at(front.x, front.z).frame(front.x, 0, front.z, yaw);
        const built = grandstand(b, { length, tiers, pal: palette, rng: dress });
        for (const c of built.circles) {
          const p = toWorld(front.x, front.z, yaw, c.lx, c.lz);
          circle(p.x, p.z, c.r);
        }
        // Keep the scenery away from the whole stand.
        for (let k = 0; k <= 3; k++) {
          for (const lx of [-length / 2, 0, length / 2]) {
            const p = toWorld(front.x, front.z, yaw, lx, -(built.depth * k) / 3);
            reserved.push({ x: p.x, z: p.z, r: 3.2 });
          }
        }
        stands.push({ front, yaw, side, length, tiers, depth: built.depth });
        return true;
      }
    }
    return false;
  };
  const ahead = [18, 30, 42, 8, 56, 70, 84];
  tryStand(-1, ahead);
  tryStand(1, ahead);
  tryStand(-1, [-24, -38, -52, -12, -66]);
  // The timing tower beside the first stand.
  if (stands.length) {
    const s = stands[0];
    const t = toWorld(s.front.x, s.front.z, s.yaw, -(s.length / 2 + 8.5), -4);
    if (
      awayFromTrack(t.x, t.z, edge + 7) &&
      clearOf(t.x, t.z, 2.6, 0.5) &&
      distanceToTrack(t.x, t.z, edge + 8) > edge + 7
    ) {
      timingTower(solid.at(t.x, t.z).frame(t.x, 0, t.z, s.yaw), { pal: palette });
      circle(t.x, t.z, 2.6);
      reserved.push({ x: t.x, z: t.z, r: 4 });
    }
  }
  // Billboard, marquees and floodlights behind and beside the stands.
  for (const s of stands) {
    const behind = s.depth + 2.5;
    const light = toWorld(s.front.x, s.front.z, s.yaw, s.length / 2 + 2.5, -behind);
    if (inGround(light.x, light.z) && clearOf(light.x, light.z, 0.3, 0)) {
      lightTower(solid.at(light.x, light.z).frame(light.x, 0, light.z, s.yaw), { pal: palette });
      circle(light.x, light.z, 0.3);
    }
    for (const lx of [-s.length / 2 - 4, s.length / 2 + 4.5]) {
      const m = toWorld(s.front.x, s.front.z, s.yaw, lx, -2.5);
      if (
        awayFromTrack(m.x, m.z, edge + 4) &&
        clearOf(m.x, m.z, 1.8, 0.5) &&
        distanceToTrack(m.x, m.z, edge + 6) > edge + 4
      ) {
        const b = solid.at(m.x, m.z).frame(m.x, 0, m.z, s.yaw);
        marquee(b, { pal: palette, size: 3.2 });
        circle(m.x, m.z, 1.5);
      }
    }
  }

  // The corners: tyre stacks at the exit, a barrier before them, signs behind, cones inside, a few
  // fans and a floodlight at the apex.
  let stackCount = 0;
  let barrierCount = 0;
  let signCount = 0;
  const MAX_STACKS = 110;
  const perCorner = Math.max(14, Math.floor(MAX_STACKS / Math.max(1, corners.length)));
  for (const c of corners) {
    const side = -c.dir; // the outer side
    const at = (j) => (c.from + j + n * 4) % n;
    // Barrier from the entry to the apex, alternating red and white. On a tight bend the outer
    // line is longer than the centre line: step and segment length follow the radius.
    let tone = 0;
    const stretch = 1 + (edge + BARRIER_AT) / c.minRadius;
    const step = Math.max(1, Math.min(3, Math.round(3 / stretch)));
    const segLen = Math.max(2.4, Math.min(4.6, step * stretch * 1.08));
    for (let j = Math.round(c.length * 0.1); j < c.length * 0.68; j += step) {
      const p = beside(at(j), side, edge + BARRIER_AT);
      if (!awayFromTrack(p.x, p.z, edge + BARRIER_AT) || !clearOf(p.x, p.z, 0.75, 0.2)) continue;
      const b = solid.at(p.x, p.z).frame(p.x, 0, p.z, yawOf(-p.f.tz, p.f.tx));
      barrierSegment(b, { len: segLen, tone: tone++ % 2, pal: palette });
      // Solid along its whole length (a circle every 1.4 units).
      const pieces = Math.max(1, Math.ceil(segLen / 1.4));
      for (let q = 0; q < pieces; q++) {
        const t = -segLen / 2 + ((q + 0.5) * segLen) / pieces;
        circle(p.x + p.f.tx * t, p.z + p.f.tz * t, 0.75);
      }
      barrierCount++;
    }
    // Tyre stacks along the exit of the bend, a double row at the end.
    const stacksBefore = stackCount;
    for (let j = Math.round(c.length * 0.62); j < c.length + 4; j += 1) {
      if (stackCount - stacksBefore >= perCorner) break;
      for (const row of j > c.length - 6 ? [0, 1] : [0]) {
        const p = beside(at(j), side, edge + TYRE_AT + row * 1.0 + (row ? 0.0 : 0));
        if (!awayFromTrack(p.x, p.z, edge + TYRE_AT) || !clearOf(p.x, p.z, 0.55, 0.05)) continue;
        const b = solid.at(p.x, p.z).frame(p.x, 0, p.z, dress() * 6.28);
        tyreStack(b, { pal: palette, rng: dress });
        circle(p.x, p.z, 0.62);
        stackCount++;
      }
    }
    // Signs behind the barrier.
    for (const share of [0.12, 0.34, 0.56, 0.78]) {
      const j = Math.round(c.length * share);
      const p = beside(at(j), side, edge + SIGN_AT);
      if (!awayFromTrack(p.x, p.z, edge + SIGN_AT) || !clearOf(p.x, p.z, 1.2, 0.3)) continue;
      const b = solid.at(p.x, p.z).frame(p.x, 0, p.z, yawOf(-p.f.nx * side, -p.f.nz * side));
      chevronSign(b, { dir: c.dir, pal: palette });
      circle(p.x, p.z, 0.8);
      signCount++;
    }
    // Cones on the inside of the apex.
    for (let j = -6; j <= 6; j += 3) {
      const p = beside(c.apex + j, c.dir, edge + 1.6);
      if (!awayFromTrack(p.x, p.z, edge + 1.4)) continue;
      trafficCone(solid.at(p.x, p.z).frame(p.x, 0, p.z, 0), { pal: palette });
    }
    // A crowd with flags and a floodlight behind the barrier, around the apex.
    const mid = beside(c.apex, side, edge + 9.5 + dress() * 2);
    if (awayFromTrack(mid.x, mid.z, edge + 8) && clearOf(mid.x, mid.z, 3, 0.5)) {
      const yaw = yawOf(-mid.f.nx * side, -mid.f.nz * side);
      const b = solid.at(mid.x, mid.z).frame(mid.x, 0, mid.z, yaw);
      const fans = 7 + Math.floor(dress() * 6);
      for (let k = 0; k < fans; k++) {
        person(b, (dress() - 0.5) * 6, 0, (dress() - 0.5) * 2.4, palette, dress);
      }
      for (const lx of [-2.6, 2.7]) {
        const p = toWorld(mid.x, mid.z, yaw, lx, 1.4);
        const fb = solid.at(p.x, p.z).frame(p.x, 0, p.z, dress() * 6.28);
        flagPole(fb, { color: palette.crowd[Math.floor(dress() * palette.crowd.length)] });
      }
      reserved.push({ x: mid.x, z: mid.z, r: 3.4 });
      const tower = beside(c.apex + 8, side, edge + 12.5);
      if (awayFromTrack(tower.x, tower.z, edge + 11) && clearOf(tower.x, tower.z, 0.4, 0.8)) {
        lightTower(solid.at(tower.x, tower.z).frame(tower.x, 0, tower.z, 0), {
          pal: palette,
          height: 8 + dress() * 2,
        });
        circle(tower.x, tower.z, 0.35);
      }
    }
  }

  // Flags along the start straight, both sides, and billboards on the straights.
  let flags = 0;
  for (let k = -9; k <= 9; k++) {
    if (k === 0) continue;
    for (const side of [-1, 1]) {
      const i = k * 8;
      const p = beside(i, side, edge + 2.9);
      if (
        !awayFromTrack(p.x, p.z, edge + 2.8) ||
        !clearOf(p.x, p.z, 0.1, 0.1) ||
        inRunoff(p.x, p.z)
      )
        continue;
      const b = solid.at(p.x, p.z).frame(p.x, 0, p.z, 0);
      flagPole(b, {
        color: palette.crowd[Math.floor(dress() * palette.crowd.length)],
        turn: dress() * 6.28,
      });
      flags++;
    }
  }
  let boards = 0;
  for (let attempt = 0; attempt < 90 && boards < 7; attempt++) {
    const i = Math.floor(dress() * n);
    const side = dress() < 0.7 ? -1 : 1;
    const p = beside(i, side, edge + 7.5);
    if (!awayFromTrack(p.x, p.z, edge + 7) || !clearOf(p.x, p.z, 3.2, 0.3) || inRunoff(p.x, p.z)) {
      continue;
    }
    const yaw = yawOf(-p.f.nx * side, -p.f.nz * side);
    billboard(solid.at(p.x, p.z).frame(p.x, 0, p.z, yaw), { pal: palette, rng: dress });
    for (const lx of [-1.9, 1.9]) {
      const q = toWorld(p.x, p.z, yaw, lx, 0);
      circle(q.x, q.z, 0.35);
    }
    reserved.push({ x: p.x, z: p.z, r: 3.4 });
    boards++;
  }

  // The merged dressing goes in the scene.
  const solidMat = makeMaterial(values.visualStyle, { vertexColors: true });
  own.push(solidMat);
  const solidMeshes = solid.meshes(solidMat);
  for (const mesh of solidMeshes) {
    if (cartoon) {
      applyCartoonLook(mesh);
      for (const child of mesh.children) if (child.userData.isOutline) own.push(child.geometry);
    }
    root.add(mesh);
  }

  // Border pieces just outside the kerb, on the outer side of each bend; not solid.
  // A tall border (a castle wall) would hide the grandstands and the tyre walls: keep it low.
  const lowBorder = () => {
    const piece = kit.spawnBorder();
    const s = Math.min(1, 1.1 / Math.max(piece.h, 0.01));
    if (s < 1) piece.object.scale.multiplyScalar(s);
    return { ...piece, w: piece.w * s, d: piece.d * s };
  };
  const borderSample = lowBorder();
  const along = Math.max(borderSample.w, borderSample.d);
  const turned = borderSample.d > borderSample.w;
  const stepSamples = Math.max(Math.ceil(n / MAX_BORDERS), Math.round(Math.max(4, along * 1.1)));
  for (let i = 0; i < n; i += stepSamples) {
    const f = frames[i];
    const x = f.x - f.nx * (width / 2 + 1.5);
    const z = f.z - f.nz * (width / 2 + 1.5);
    if (distanceToTrack(x, z, width / 2 + 1) < width / 2 + 0.8) continue;
    const piece = i === 0 ? borderSample : lowBorder();
    piece.object.position.set(x, 0, z);
    piece.object.rotation.y = -Math.atan2(f.tz, f.tx) + (turned ? Math.PI / 2 : 0);
    root.add(piece.object);
  }

  const hasSpinner = (object) => {
    let found = false;
    object.traverse((o) => {
      if (o.userData.spin) found = true;
    });
    return found;
  };
  const place = (item, role, x, z, faceTo = null) => {
    item.object.position.set(x, 0, z);
    item.object.rotation.y =
      faceTo && hasSpinner(item.object)
        ? Math.atan2(-(faceTo.z - z), faceTo.x - x) // sails and wheels (local +X) toward the road
        : rng() * Math.PI * 2;
    root.add(item.object);
    const collider = colliderFor(item, role, x, z, 'track');
    if (collider) obstacles.push(collider);
  };
  const propCount = Math.round(values.decorCount * 0.8);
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
  // Landmarks in clusters behind the barriers: each cluster has a heart and a few neighbours.
  const hearts = [];
  for (let k = 0; k < values.decorCount; k++) {
    const item = kit.spawnLandmark(rng, { scale: 0.8 + rng() * 0.7 });
    const reach = Math.max(item.w, item.d) / 2;
    for (let attempt = 0; attempt < 24; attempt++) {
      let x;
      let z;
      let toTrack;
      if (hearts.length && (attempt < 14 ? rng() < 0.7 : false)) {
        const heart = hearts[Math.floor(rng() * hearts.length)];
        const a = rng() * Math.PI * 2;
        const r = 3.5 + rng() * 4;
        x = heart.x + Math.cos(a) * r;
        z = heart.z + Math.sin(a) * r;
        toTrack = heart.track;
      } else {
        const i = Math.floor(rng() * n);
        const f = frames[i];
        const side = rng() < 0.5 ? -1 : 1;
        const dist = width / 2 + 10 + rng() * 20;
        x = f.x + f.nx * side * dist;
        z = f.z + f.nz * side * dist;
        toTrack = { x: f.x, z: f.z };
      }
      if (!free(x, z, width / 2 + 2, reach)) continue;
      place(item, 'landmark', x, z, toTrack);
      if (!hearts.some((h) => Math.hypot(h.x - x, h.z - z) < 12))
        hearts.push({ x, z, track: toTrack });
      break;
    }
  }

  // Details strewn near the track: flowers, grass, pebbles, small things of the theme.
  const detailCount = Math.min(300, Math.max(120, Math.round(n * 0.6)));
  const sampleBand = (random) => {
    const f = frames[Math.floor(random() * n)];
    const side = random() < 0.5 ? -1 : 1;
    const dist = edge + 1.8 + Math.pow(random(), 1.6) * (random() < 0.25 ? 40 : 18);
    return { x: f.x + f.nx * side * dist, z: f.z + f.nz * side * dist };
  };
  const acceptDetail = (x, z) =>
    distanceToTrack(x, z, edge + 2) > edge + 1.4 &&
    inGround(x, z) &&
    clearOf(x, z, 0.2, 0.1) &&
    !inRunoff(x, z);
  const details = scatterDetails(kit, root, {
    count: detailCount,
    rng: dress,
    sample: sampleBand,
    accept: acceptDetail,
    scale: [0.8, 1.5],
  });

  // Ground cover: merged tufts and pebbles in tones of the ground, thousands of triangles for
  // a few draw calls. No shadows, no outline.
  const cover = new BatchSet(48);
  const tone = new THREE.Color(values.groundColor);
  const tuftTones = [
    tone.clone().offsetHSL(0, 0.02, -0.09),
    tone.clone().offsetHSL(0.01, 0.04, 0.06),
    tone.clone().offsetHSL(-0.01, 0, -0.16),
  ];
  const pebbleTones = ['#a9a9a2', '#8f8f8a', '#c2b9a2'];
  const tufts = 520;
  for (let k = 0; k < tufts; k++) {
    const p =
      k % 4
        ? sampleBand(dress)
        : { x: cx + (dress() - 0.5) * 2 * (half - 4), z: cz + (dress() - 0.5) * 2 * (half - 4) };
    if (!acceptDetail(p.x, p.z) || !inGround(p.x, p.z, 4)) continue;
    const b = cover.at(p.x, p.z).frame(p.x, 0, p.z, dress() * 6.28);
    if (dress() < 0.15) {
      b.blob(
        0,
        0.04,
        0,
        0.14 + dress() * 0.12,
        0.08,
        0.14 + dress() * 0.12,
        pebbleTones[Math.floor(dress() * pebbleTones.length)],
      );
      continue;
    }
    const c = tuftTones[Math.floor(dress() * tuftTones.length)];
    const blades = 3 + Math.floor(dress() * 3);
    for (let i = 0; i < blades; i++) {
      const a = (i / blades) * Math.PI * 2 + dress();
      b.cone(Math.cos(a) * 0.1, 0, Math.sin(a) * 0.1, 0.05, 0.3 + dress() * 0.3, c, 4);
    }
  }
  const coverMat = makeMaterial(values.visualStyle, { vertexColors: true });
  own.push(coverMat);
  for (const mesh of cover.meshes(coverMat)) {
    mesh.castShadow = false;
    mesh.userData.noOutline = true;
    if (cartoon) applyCartoonLook(mesh);
    root.add(mesh);
  }

  // A ring of hills on the horizon, in a darker tone of the ground (they follow its colour).
  const hillMat = makeMaterial(values.visualStyle, { color: values.groundColor });
  hillMat.color.offsetHSL(0, 0, -0.07);
  own.push(hillMat);
  const hillGeo = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  own.push(hillGeo);
  const hillRadius = half * 1.42 + 24;
  const hillCount = 26;
  for (let k = 0; k < hillCount; k++) {
    const a = (k / hillCount) * Math.PI * 2 + dress() * 0.2;
    const hill = new THREE.Mesh(hillGeo, hillMat);
    const wide = 22 + dress() * 26;
    hill.scale.set(wide, 6 + dress() * 11, wide * (0.7 + dress() * 0.5));
    hill.position.set(cx + Math.cos(a) * hillRadius, -0.5, cz + Math.sin(a) * hillRadius);
    hill.rotation.y = dress() * 3;
    hill.userData.noOutline = true;
    root.add(hill);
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
    /** What the dressing holds (test hook). */
    dressStats: {
      corners: corners.length,
      stands: stands.length,
      stacks: stackCount,
      barriers: barrierCount,
      signs: signCount,
      flags,
      billboards: boards,
      details,
      triangles: solid.triangles + cover.triangles,
    },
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
      hillMat.color.set(v.groundColor).offsetHSL(0, 0, -0.07);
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
