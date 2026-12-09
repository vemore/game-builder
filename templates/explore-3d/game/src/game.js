// Game orchestration: renderer, game state (score, lives, timer, win/lose), live config updates.
import * as THREE from 'three';
import { emit } from '/vendor/gb-bridge.js';
import { createWorld } from './world.js';
import { Hero } from './hero.js';
import { Collectibles } from './collectibles.js';
import { ChaseCamera } from './camera.js';
import { Hud } from './hud.js';
import { loadSkyChoice } from './sky.js';
import { setOutlineViewport } from './toon.js';
import { t } from './strings.js';

/**
 * Parameters that change the shape of the level. When one of them changes the level is rebuilt
 * (the studio contract allows a restart when a value cannot be applied live).
 * Every other parameter is read every frame, or applied immediately in applyConfig().
 */
const REBUILD_KEYS = new Set([
  'worldLayout',
  'worldSize',
  'hilliness',
  'decorCount',
  'coinCount',
  'terrainSeed',
  'collectCoins',
  'reachTheEnd',
  'livesCount',
  'heroMode',
  'visualStyle',
]);

const POINTS_PER_COIN = 10;
const GOAL_BONUS = 50;

export class Game {
  /**
   * @param {object} opts
   * @param {HTMLElement} opts.container element holding the canvas
   * @param {HTMLElement} opts.hudRoot element holding the HUD
   * @param {object} opts.values   flat config values; this object is mutated by applyConfig()
   * @param {{hero: THREE.Object3D|null, decor: object}} opts.models optional glTF models (see assets.js)
   * @param {object|null} opts.sky   sky picture of the `sky` slot (sky.js), null for the plain colour
   * @param {string} [opts.slotSkyUrl] URL of the `sky` slot (the `auto` choice of the sky parameter)
   * @param {object} opts.input    result of createInput()
   */
  constructor({ container, hudRoot, values, models, sky = null, slotSkyUrl, input }) {
    this.container = container;
    this.values = values;
    this.models = models;
    this.sky = sky;
    this.slotSkyUrl = slotSkyUrl; // the sky of the theme, what `sky: auto` shows
    this.input = input;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.1, 400);
    this.chase = new ChaseCamera(this.camera, values);
    this.hud = new Hud(hudRoot, () => this.restart());
    this.hero = new Hero(this.scene, values, models.hero);

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();

    this.buildLevel();
    this.restart();
    // Timer (Clock is deprecated): update() once per frame, then getDelta(). Connected to the page
    // visibility so a hidden tab gives a zero delta and resumes without a jump.
    this.timer = new THREE.Timer();
    this.timer.connect(document);
    this.renderer.setAnimationLoop((time) => this.frame(time));
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    setOutlineViewport(h, this.camera.fov); // cartoon outline: same width in pixels at any size
  }

  /** (Re)create world, collectibles and hero mesh from the current values. */
  buildLevel() {
    this.collectibles?.dispose();
    this.world?.dispose();
    this.world = createWorld(this.scene, this.values, this.models, this.sky);
    this.world.applyLook(this.values);
    this.collectibles = new Collectibles(this.scene, this.world, this.values);
    this.hero.buildVisual();
  }

  /** Reset score, lives, timer and hero position; the level stays the same. */
  restart() {
    const v = this.values;
    this.state = 'playing'; // playing | won | lost
    this.score = 0;
    this.lives = v.livesCount;
    this.timeLeft = v.timeLimit;
    this.elapsed = 0;
    this.lockedToastAt = -10;
    for (const c of this.collectibles.coins) {
      c.taken = false;
      c.mesh.visible = true;
    }
    this.collectibles.collected = 0;
    this.collectibles.setGoalOpen(!v.collectCoins || this.collectibles.total === 0);
    this.respawn();
    this.hud.hideEnd();
    this.hud.hint(this.touchLikely() ? t('hint.touch') : t(`hint.${v.heroMode}`));
    if (this.collectibles.goal && !v.collectCoins) this.hud.toast(t('toast.goalReach'));
    emit('score', { value: 0 });
    emit('lives', { value: this.lives });
  }

  touchLikely() {
    return matchMedia('(pointer: coarse)').matches;
  }

  /** Put the hero (and the camera) back at the spawn point. */
  respawn() {
    const { spawn, heightAt } = this.world;
    this.hero.reset(spawn, heightAt(spawn.x, spawn.z));
    this.chase.snap(this.hero, heightAt);
  }

  /**
   * Apply changed config values coming from the studio. Returns nothing.
   * @param {object} incoming flat map of values (may contain unchanged ones)
   */
  applyConfig(incoming) {
    const changed = [];
    for (const [key, value] of Object.entries(incoming)) {
      if (key in this.values && this.values[key] !== value) changed.push(key);
    }
    if (changed.length === 0) return;
    const oldTimeLimit = this.values.timeLimit;
    for (const key of changed) this.values[key] = incoming[key];

    if (changed.some((k) => REBUILD_KEYS.has(k))) {
      this.buildLevel();
      this.restart();
      return;
    }
    // Live updates, no restart.
    if (changed.includes('sky')) this.changeSky();
    this.world.applyLook(this.values);
    if (changed.includes('heroColor')) this.hero.setColor(this.values.heroColor);
    if (changed.includes('timeLimit') && this.state === 'playing') {
      // Give or take the difference so a slider drag does not reset the countdown.
      this.timeLeft = Math.max(1, this.timeLeft + (this.values.timeLimit - oldTimeLimit));
    }
  }

  /** The child picked another sky (GB-114): load it, the last pick wins, the look follows. */
  changeSky() {
    const pick = this.values.sky;
    const token = (this.skyToken = (this.skyToken ?? 0) + 1);
    loadSkyChoice(pick, this.slotSkyUrl).then((next) => {
      if (token !== this.skyToken) {
        next?.texture.dispose();
        return;
      }
      this.sky = next;
      this.world.setSky(next);
      this.world.applyLook(this.values);
    });
  }

  addScore(points) {
    this.score += points;
    emit('score', { value: this.score });
  }

  finish(result, title, text) {
    this.state = result;
    this.hud.showEnd(title, text);
    emit(result === 'won' ? 'win' : 'lose', { score: this.score });
  }

  summary() {
    return this.values.useTimer
      ? t('end.summaryTime', { score: this.score, time: Math.round(this.elapsed) })
      : t('end.summary', { score: this.score });
  }

  frame(time) {
    this.timer.update(time);
    // The first frame timestamp can be older than the timer: never go back in time.
    const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.05);
    if (this.input.consumeRestart()) this.restart();
    const input = this.input.poll();
    const v = this.values;

    if (this.state === 'playing') {
      this.elapsed += dt;
      this.stepPlaying(dt, input, v);
    } else {
      // Keep the scene alive (spinning coins, waving flag) behind the end panel.
      this.collectibles.update(dt, { x: 1e6, z: 1e6, y: 0 });
    }

    this.world.followLight(this.hero.x, this.hero.z);
    this.chase.update(
      dt,
      this.hero,
      this.state === 'playing' ? input : { x: 0, y: 0 },
      this.world.heightAt,
    );
    this.hud.update({
      values: v,
      score: this.score,
      coins: this.collectibles.collected,
      totalCoins: this.collectibles.total,
      timeLeft: this.timeLeft,
      lives: this.lives,
    });
    this.renderer.render(this.scene, this.camera);
  }

  stepPlaying(dt, input, v) {
    const world = this.world;
    this.hero.update(dt, input, this.chase.yaw, world);

    // Falling into the sea: back to the start (and a life lost when lives are on).
    if (
      world.waterLevel !== null &&
      this.hero.y < -0.3 &&
      world.heightAt(this.hero.x, this.hero.z) < -0.3
    ) {
      this.hud.toast(t('toast.fell'));
      this.respawn();
      if (v.useLives) {
        this.lives--;
        emit('lives', { value: this.lives });
        if (this.lives <= 0) return this.finish('lost', t('end.loseLives'), this.summary());
      }
    }

    const found = this.collectibles.update(dt, this.hero);
    if (found.coinsPicked > 0) {
      this.addScore(found.coinsPicked * POINTS_PER_COIN);
      const col = this.collectibles;
      if (col.allCollected && col.total > 0) {
        if (col.goal) {
          col.setGoalOpen(true);
          this.hud.toast(t('toast.goalOpen'));
        } else {
          return this.finish('won', t('end.winTitle'), this.summary());
        }
      }
    }
    if (found.goalTouchedLocked && this.elapsed - this.lockedToastAt > 3) {
      this.lockedToastAt = this.elapsed;
      this.hud.toast(t('toast.goalLocked'));
    }
    if (found.goalReached) {
      this.addScore(GOAL_BONUS + (v.useTimer ? Math.ceil(this.timeLeft) : 0));
      return this.finish('won', t('end.winTitle'), this.summary());
    }

    if (v.useTimer) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        const hasGoal = this.collectibles.total > 0 || this.collectibles.goal;
        // Without any goal the timer simply ends a score-attack round.
        if (!hasGoal) return this.finish('won', t('end.scoreTitle'), this.summary());
        return this.finish('lost', t('end.loseTime'), this.summary());
      }
    }
  }
}
