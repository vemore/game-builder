// Third-person camera that follows the hero from behind and smoothly changes direction.
import * as THREE from 'three';
import { angleDiff } from './utils.js';

export class ChaseCamera {
  constructor(camera, values) {
    this.camera = camera;
    this.values = values; // live: cameraDistance / cameraHeight are read every frame
    this.yaw = 0;
    this.target = new THREE.Vector3();
    this.position = new THREE.Vector3();
  }

  /** Snap behind the hero (used at start and after a respawn). */
  snap(hero, heightAt, yaw = hero.yaw) {
    this.yaw = yaw;
    this.place(hero, heightAt, 1);
  }

  /**
   * @param {number} dt
   * @param {object} hero
   * @param {{x:number,y:number}} input used to swing behind the hero when moving forward
   * @param {(x:number,z:number)=>number} heightAt keeps the camera above the ground
   */
  update(dt, hero, input, heightAt) {
    const vehicle = this.values.heroMode === 'vehicle';
    // Vehicle: always chase behind. On foot: swing behind only while running forward,
    // so the player can still strafe around a target.
    const follow = vehicle ? 3.5 : input.y > 0.2 ? 1.6 : 0;
    if (follow > 0) this.yaw += angleDiff(this.yaw, hero.yaw) * Math.min(1, follow * dt);
    // Left/right on foot also nudges the camera around (feels like "steering" the view).
    if (!vehicle) this.yaw -= input.x * 0.9 * dt * (input.y > 0.2 ? 0.5 : 0.35);
    this.place(hero, heightAt, Math.min(1, dt * 8));
  }

  place(hero, heightAt, smoothing) {
    const { cameraDistance: dist, cameraHeight: height } = this.values;
    const wanted = new THREE.Vector3(
      hero.x - Math.sin(this.yaw) * dist,
      hero.y + height,
      hero.z - Math.cos(this.yaw) * dist,
    );
    wanted.y = Math.max(wanted.y, heightAt(wanted.x, wanted.z) + 1.2, 1);
    this.position.lerp(wanted, smoothing);
    this.target.set(hero.x, hero.y + 1.2, hero.z);
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.target);
  }
}
