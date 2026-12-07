// Coins to collect and the goal flag. Both are simple spinning / waving primitives.
import * as THREE from 'three';
import { disposeTree } from './utils.js';
import { makeMaterial } from './materials.js';
import { applyCartoonLook } from './toon.js';

const COIN_GEO = new THREE.CylinderGeometry(0.45, 0.45, 0.12, 16);
COIN_GEO.rotateX(Math.PI / 2); // face toward +Z so the spin looks like a coin
COIN_GEO.userData.shared = true;

export class Collectibles {
  /**
   * @param {THREE.Scene} scene
   * @param {object} world   result of createWorld()
   * @param {object} values  config values (visualStyle, collectCoins, reachTheEnd)
   */
  constructor(scene, world, values) {
    this.group = new THREE.Group();
    scene.add(this.group);
    this.scene = scene;
    this.coins = [];
    this.total = 0;
    this.collected = 0;
    this.time = 0;

    if (values.collectCoins) {
      const coinMat = makeMaterial(values.visualStyle, { color: '#ffd23a', emissive: '#7a5a00' });
      for (const spot of world.coinSpots) {
        const mesh = new THREE.Mesh(COIN_GEO, coinMat);
        mesh.position.set(spot.x, spot.y + 1.1, spot.z);
        mesh.castShadow = true;
        if (values.visualStyle === 'cartoon-3d') applyCartoonLook(mesh);
        this.group.add(mesh);
        this.coins.push({ mesh, baseY: spot.y + 1.1, phase: spot.x, taken: false });
      }
      this.total = this.coins.length;
    }

    this.goal = null;
    if (values.reachTheEnd) {
      this.goal = this.buildGoal(world.goalSpot, values.visualStyle);
      this.group.add(this.goal.group);
    }
    this.setGoalOpen(false);
  }

  buildGoal(spot, style) {
    const group = new THREE.Group();
    group.position.set(spot.x, spot.y, spot.z);
    const poleMat = makeMaterial(style, { color: '#eeeeee' });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 8), poleMat);
    pole.position.y = 1.6;
    const flagMat = makeMaterial(style, { color: '#888888', side: THREE.DoubleSide });
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.9, 6, 1), flagMat);
    flag.position.set(0.7, 2.7, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 40, 16, 1, true), beamMat);
    beam.position.y = 20;
    group.add(pole, flag, beam);
    pole.castShadow = flag.castShadow = true;
    // The pole gets the cartoon outline; the waving flag keeps a clean edge.
    if (style === 'cartoon-3d') applyCartoonLook(pole);
    return { group, flag, flagMat, beamMat, x: spot.x, z: spot.z, y: spot.y, open: false };
  }

  /** Green flag + light beam when the goal can be reached, grey otherwise. */
  setGoalOpen(open) {
    if (!this.goal) return;
    this.goal.open = open;
    this.goal.flagMat.color.set(open ? '#38d46a' : '#888888');
    this.goal.beamMat.color.set(open ? '#7dffa8' : '#aaaaaa');
    this.goal.beamMat.opacity = open ? 0.35 : 0.12;
  }

  /** True when every coin is collected (or when coins are disabled). */
  get allCollected() {
    return this.collected >= this.total;
  }

  /**
   * Animate and test pickups.
   * @returns {{ coinsPicked: number, goalReached: boolean, goalTouchedLocked: boolean }}
   */
  update(dt, hero) {
    this.time += dt;
    let coinsPicked = 0;
    for (const c of this.coins) {
      if (c.taken) continue;
      c.mesh.rotation.y += dt * 3;
      c.mesh.position.y = c.baseY + Math.sin(this.time * 2.5 + c.phase) * 0.15;
      const dx = hero.x - c.mesh.position.x;
      const dz = hero.z - c.mesh.position.z;
      const dy = hero.y + 0.9 - c.mesh.position.y;
      if (dx * dx + dz * dz + dy * dy < 1.5 * 1.5) {
        c.taken = true;
        c.mesh.visible = false;
        this.collected++;
        coinsPicked++;
      }
    }
    let goalReached = false;
    let goalTouchedLocked = false;
    if (this.goal) {
      const wave = this.goal.flag.geometry.attributes.position;
      for (let i = 0; i < wave.count; i++) {
        const x = wave.getX(i);
        wave.setZ(i, Math.sin(this.time * 5 + x * 3) * 0.08 * (x + 0.7));
      }
      wave.needsUpdate = true;
      const near =
        Math.hypot(hero.x - this.goal.x, hero.z - this.goal.z) < 1.8 && hero.y - this.goal.y < 3;
      if (near) {
        if (this.goal.open) goalReached = true;
        else goalTouchedLocked = true;
      }
    }
    return { coinsPicked, goalReached, goalTouchedLocked };
  }

  dispose() {
    this.scene.remove(this.group);
    disposeTree(this.group);
  }
}
