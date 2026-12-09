// The hero: a character on foot or a vehicle. Handles meshes, movement and simple physics.
// Convention: yaw 0 looks toward +Z. forward = (sin yaw, 0, cos yaw).
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { clamp, damp, angleDiff } from './utils.js';
import { getHeroGradient, makeMaterial } from './materials.js';
import { isolateMainMaterial } from './tint.js';
import { applyCartoonLook } from './toon.js';

const HERO_RADIUS = 0.5;

/** Build the primitive character: a capsule body, a head, two feet. */
function buildCharacter(style, color, tinted) {
  const g = new THREE.Group();
  const bodyMat = makeMaterial(style, { color });
  const skinMat = makeMaterial(style, { color: '#ffd6a8' });
  tinted.push(bodyMat);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.4, 0.7, 4, 10), bodyMat);
  body.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 10), skinMat);
  head.position.y = 1.62;
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#222222' });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), eyeMat);
    eye.position.set(side * 0.12, 1.68, 0.3);
    g.add(eye);
  }
  const feet = [];
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.16, 0.38),
      makeMaterial(style, { color: '#333344' }),
    );
    foot.position.set(side * 0.2, 0.08, 0.05);
    feet.push(foot);
    g.add(foot);
  }
  g.add(body, head);
  g.userData.feet = feet;
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

/** Build the primitive vehicle: a box body, a cabin and four wheels. */
function buildVehicle(style, color, tinted) {
  const g = new THREE.Group();
  const bodyMat = makeMaterial(style, { color });
  tinted.push(bodyMat);
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.5, 2.4), bodyMat);
  body.position.y = 0.55;
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.45, 1.1),
    makeMaterial(style, { color: '#cfe8ff' }),
  );
  cabin.position.set(0, 1.0, -0.15);
  g.add(body, cabin);
  const wheelGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.25, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = makeMaterial(style, { color: '#222222' });
  const wheels = [];
  for (const sx of [-0.7, 0.7]) {
    for (const sz of [-0.8, 0.8]) {
      const w = new THREE.Mesh(wheelGeo, wheelMat);
      w.position.set(sx, 0.3, sz);
      wheels.push(w);
      g.add(w);
    }
  }
  g.userData.wheels = wheels;
  g.traverse((o) => {
    if (o.isMesh) o.castShadow = true;
  });
  return g;
}

export class Hero {
  /**
   * @param {THREE.Scene} scene
   * @param {object} values   live config values (read every frame)
   * @param {THREE.Object3D|null} model optional glTF replacing the primitive shape
   */
  constructor(scene, values, model) {
    this.scene = scene;
    this.values = values;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.tinted = []; // materials recoloured by the heroColor parameter
    this.visual = null;
    this.model = model;
    this.radius = HERO_RADIUS;
    scene.add(this.group);
    this.buildVisual();
    this.reset({ x: 0, z: 0 }, 0);
  }

  /** (Re)build the mesh. Called at start and when heroMode / visualStyle change. */
  buildVisual() {
    if (this.visual) {
      this.group.remove(this.visual);
      this.visual.traverse((o) => {
        if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        if (o.material && !o.material.userData.shared) o.material.dispose();
      });
    }
    this.tinted = [];
    this.mixer = null;
    this.actions = null;
    const { heroMode, visualStyle, heroColor } = this.values;
    const cartoon = visualStyle === 'cartoon-3d';
    const gradient = cartoon ? getHeroGradient() : undefined;
    if (this.model && heroMode !== 'vehicle') {
      // The character chosen by the child (skinned models need SkeletonUtils to be cloned).
      this.visual = cloneSkinned(this.model);
      if (cartoon) applyCartoonLook(this.visual, { unlit: true, gradient });
      this.tintMainMaterial(this.visual, heroColor);
      this.setupAnimations(this.visual, this.model.userData.clips ?? []);
    } else if (heroMode === 'vehicle') {
      this.visual = buildVehicle(visualStyle, heroColor, this.tinted);
      if (cartoon) applyCartoonLook(this.visual, { gradient });
      if (this.model) {
        // The chosen character drives the vehicle.
        const driver = cloneSkinned(this.model);
        driver.scale.setScalar(0.5);
        driver.position.set(0, 0.55, -0.1);
        if (cartoon) applyCartoonLook(driver, { unlit: true, gradient });
        this.visual.add(driver);
        this.setupAnimations(driver, this.model.userData.clips ?? [], 'idle');
      }
    } else {
      this.visual = buildCharacter(visualStyle, heroColor, this.tinted);
      if (cartoon) applyCartoonLook(this.visual, { gradient });
    }
    this.group.add(this.visual);
  }

  /** Recolour only the biggest material of a glTF model (clothes); skin and eyes stay intact. */
  tintMainMaterial(root, color) {
    const mats = isolateMainMaterial(root);
    for (const m of mats) {
      m.color.set(color);
      this.tinted.push(m);
    }
  }

  /** Idle / walk / run actions of a model, when it has animation clips. */
  setupAnimations(root, clips, only) {
    if (!clips.length) return;
    const find = (...names) => clips.find((c) => names.includes(c.name.toLowerCase()));
    const idle = find('idle', 'static') ?? clips[0];
    const walk = find('walk');
    const run = find('sprint', 'run');
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const [name, clip] of [
      ['idle', idle],
      ['walk', walk],
      ['run', run],
    ]) {
      if (clip && (!only || name === only)) this.actions[name] = this.mixer.clipAction(clip);
    }
    this.current = null;
    this.playAction('idle');
  }

  /** Cross-fade to an action ("idle" | "walk" | "run"); missing ones fall back to the next best. */
  playAction(name) {
    if (!this.actions) return;
    const next = this.actions[name] ?? this.actions.walk ?? this.actions.idle;
    if (!next || next === this.current) return;
    next.reset().fadeIn(0.2).play();
    this.current?.fadeOut(0.2);
    this.current = next;
  }

  setColor(hex) {
    for (const m of this.tinted) m.color.set(hex);
  }

  /** Put the hero back at a spawn point, standing still and looking toward +Z (or `yaw`). */
  reset(spawn, groundY, yaw = 0) {
    this.x = spawn.x;
    this.z = spawn.z;
    this.y = groundY;
    this.vx = 0;
    this.vz = 0;
    this.vy = 0;
    this.speed = 0; // vehicle forward speed
    this.yaw = yaw;
    this.grounded = true;
    this.time = 0;
    this.apply();
  }

  get isVehicle() {
    return this.values.heroMode === 'vehicle';
  }

  get forward() {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  /**
   * Advance the simulation by dt seconds.
   * @param {number} dt
   * @param {{x:number,y:number,jump:boolean}} input x: right(+)/left(-), y: forward(+)/back(-)
   * @param {number} camYaw yaw of the camera (the on-foot hero moves relative to it)
   * @param {{heightAt:Function, obstacles:Array}} world
   * @returns {{ jumped: boolean, hitObstacle: boolean }}
   */
  update(dt, input, camYaw, world) {
    const v = this.values;
    const events = { jumped: false, hitObstacle: false };
    this.time += dt;

    if (this.isVehicle) this.updateVehicle(dt, input, v);
    else this.updateCharacter(dt, input, camYaw, v);

    // Vertical physics: gravity, jump, landing on the terrain.
    const ground = world.heightAt(this.x, this.z);
    if (input.jump && this.grounded && v.jumpPower > 0) {
      this.vy = v.jumpPower;
      this.grounded = false;
      events.jumped = true;
    }
    this.vy -= v.gravity * dt;
    this.y += this.vy * dt;
    if (this.y <= ground) {
      this.y = ground;
      this.vy = 0;
      this.grounded = true;
    } else if (this.y - ground > 0.15) {
      this.grounded = false;
    }

    // Push the hero out of trees, rocks and buildings (boxes have a half width `hw` and depth `hd`).
    for (const o of world.obstacles) {
      if (o.hw !== undefined) {
        const bx = this.x - o.x;
        const bz = this.z - o.z;
        const px = o.hw + this.radius - Math.abs(bx);
        const pz = o.hd + this.radius - Math.abs(bz);
        if (px > 0 && pz > 0) {
          if (px < pz) this.x += (bx < 0 ? -1 : 1) * px;
          else this.z += (bz < 0 ? -1 : 1) * pz;
          this.speed *= 0.6;
          events.hitObstacle = true;
        }
        continue;
      }
      const dx = this.x - o.x;
      const dz = this.z - o.z;
      const min = o.r + this.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        this.x = o.x + (dx / d) * min;
        this.z = o.z + (dz / d) * min;
        this.speed *= 0.6;
        events.hitObstacle = true;
      }
    }

    world.contain?.(this); // walls and limits of the world

    this.animate(dt, world);
    this.apply();
    return events;
  }

  /** On foot: camera-relative movement with smooth acceleration. */
  updateCharacter(dt, input, camYaw, v) {
    const fx = Math.sin(camYaw),
      fz = Math.cos(camYaw);
    const rx = -Math.cos(camYaw),
      rz = Math.sin(camYaw);
    let dx = fx * input.y + rx * input.x;
    let dz = fz * input.y + rz * input.x;
    const len = Math.hypot(dx, dz);
    if (len > 1) {
      dx /= len;
      dz /= len;
    }
    const airControl = this.grounded ? 1 : 0.5;
    const rate = v.acceleration * airControl * 0.5;
    this.vx = damp(this.vx, dx * v.moveSpeed, rate, dt);
    this.vz = damp(this.vz, dz * v.moveSpeed, rate, dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.4) {
      const target = Math.atan2(this.vx, this.vz);
      this.yaw += angleDiff(this.yaw, target) * Math.min(1, dt * 12);
    }
  }

  /** Vehicle: throttle, brake, steering that depends on speed. */
  updateVehicle(dt, input, v) {
    const max = v.moveSpeed;
    if (input.y > 0.1) this.speed += v.acceleration * 0.6 * dt * input.y;
    else if (input.y < -0.1)
      this.speed += v.acceleration * 0.9 * dt * input.y; // brakes, then reverses
    else this.speed = damp(this.speed, 0, 1.2, dt); // engine brake
    this.speed = clamp(this.speed, -max * 0.4, max);
    const grip = clamp(Math.abs(this.speed) / (max * 0.35), 0, 1);
    this.yaw -= input.x * (v.turnRate ?? 2.0) * grip * Math.sign(this.speed || 1) * dt;
    const f = this.forward;
    this.vx = f.x * this.speed;
    this.vz = f.z * this.speed;
    this.x += this.vx * dt;
    this.z += this.vz * dt;
  }

  /** Little animations: running feet, spinning wheels, slope tilt for the vehicle. */
  animate(dt, world) {
    if (this.mixer) {
      const moving = this.speed > 0.4;
      this.playAction(
        !moving || this.isVehicle
          ? 'idle'
          : this.speed > this.values.moveSpeed * 0.7
            ? 'run'
            : 'walk',
      );
      this.mixer.update(dt);
    }
    const ud = this.visual.userData;
    if (ud.feet) {
      const swing = Math.sin(this.time * 14) * clamp(this.speed / 6, 0, 1) * 0.3;
      ud.feet[0].position.z = 0.05 + swing;
      ud.feet[1].position.z = 0.05 - swing;
    }
    if (ud.wheels) for (const w of ud.wheels) w.rotation.x += (this.speed * dt) / 0.3;
    if (this.isVehicle) {
      const f = this.forward;
      const slope =
        world.heightAt(this.x + f.x, this.z + f.z) - world.heightAt(this.x - f.x, this.z - f.z);
      this.group.rotation.x = damp(this.group.rotation.x, -Math.atan(slope / 2), 8, dt);
    } else {
      this.group.rotation.x = 0;
    }
  }

  apply() {
    this.group.position.set(this.x, this.y, this.z);
    this.group.rotation.y = this.yaw;
  }
}
