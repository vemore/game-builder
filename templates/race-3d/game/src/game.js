// Game orchestration of the race: renderer, countdown, laps, off-track rules, score, best time,
// live config updates.
import * as THREE from 'three';
import { emit } from '/vendor/gb-bridge.js';
import { isPreview } from '/vendor/gb-style.js';
import { createWorld } from './world.js';
import { Hero } from './hero.js';
import { ChaseCamera } from './camera.js';
import { Hud } from './hud.js';
import { loadSkyChoice } from './sky.js';
import { setOutlineViewport } from './toon.js';
import { createRace } from './race.js';
import { nearest } from './track.js';
import { angleDiff, damp } from './utils.js';
import { t, formatTime } from './strings.js';

/**
 * Parameters that change the shape of the level. When one of them changes the level is rebuilt
 * (the studio contract allows a restart when a value cannot be applied live).
 * Every other parameter is read every frame, or applied immediately in applyConfig().
 */
const REBUILD_KEYS = new Set([
  'trackShape',
  'trackLength',
  'trackWidth',
  'trackSeed',
  'decorCount',
  'visualStyle',
]);

const POINTS_PER_CHECKPOINT = 10;
const POINTS_PER_LAP = 50;
const CHECKPOINTS = 8;
/** Seconds of 3, 2, 1, GO (half a second each). */
const COUNTDOWN_STEP = 0.5;
/** Off the track for this long (seconds), or this far (units beyond the edge): back to the last checkpoint. */
const OFF_TRACK_RESPAWN = 2.5;
const OFF_TRACK_FAR = 14;
/** Samples ahead of the car the `steer` of the test hook aims at. */
const STEER_LOOKAHEAD = 12;

/** Best times kept in memory when the browser refuses localStorage (isolated iframe). */
const memoryBest = new Map();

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
    this.slotSkyUrl = slotSkyUrl;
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
    setOutlineViewport(h, this.camera.fov);
  }

  /** (Re)create the world and the hero mesh from the current values. */
  buildLevel() {
    this.world?.dispose();
    this.world = createWorld(this.scene, this.values, this.models, this.sky);
    this.world.applyLook(this.values);
    this.hero.buildVisual();
  }

  /** Key of the best time of this exact track and number of laps. */
  recordKey() {
    const v = this.values;
    return `gb-race3d:${location.pathname}:${v.trackShape}|${v.trackLength}|${v.trackWidth}|${v.trackSeed}|${v.laps}`;
  }

  readRecord() {
    const key = this.recordKey();
    try {
      const raw = localStorage.getItem(key);
      const value = raw === null ? NaN : Number(raw);
      if (Number.isFinite(value)) return value;
    } catch {
      // storage refused (isolated iframe): the memory copy below is used
    }
    return memoryBest.get(key) ?? null;
  }

  writeRecord(seconds) {
    if (isPreview()) return;
    const key = this.recordKey();
    memoryBest.set(key, seconds);
    try {
      localStorage.setItem(key, String(seconds));
    } catch {
      // kept in memory only
    }
  }

  /** Restart the race: new countdown, lap 1, the car on the start line. The level stays the same. */
  restart() {
    const v = this.values;
    const track = this.world.track;
    this.race = createRace({
      samples: track.points.length,
      checkpoints: CHECKPOINTS,
      laps: v.laps,
    });
    // No countdown in the preview clips: the recording starts on the road.
    this.state = isPreview() ? 'playing' : 'countdown'; // countdown | playing | won | lost
    this.countdown = 4 * COUNTDOWN_STEP;
    this.score = 0;
    this.timeLeft = v.timeLimit;
    this.offTime = 0;
    this.onTrack = true;
    this.trackHint = 0;
    this.record = this.readRecord();
    this.hero.reset(track.start, 0, track.start.yaw);
    this.chase.snap(this.hero, this.world.heightAt, track.start.yaw);
    this.race.relocate(0);
    this.hud.hideEnd();
    this.hud.countdown('');
    this.hud.hint(this.touchLikely() ? t('hint.touch') : t('hint.vehicle'));
    emit('score', { value: 0 });
  }

  touchLikely() {
    return matchMedia('(pointer: coarse)').matches;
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
    if (changed.includes('laps')) {
      // The race is told again: no need to rebuild the track.
      this.restart();
      return;
    }
    if (changed.includes('sky')) this.changeSky();
    this.world.applyLook(this.values);
    if (changed.includes('heroColor')) this.hero.setColor(this.values.heroColor);
    if (changed.includes('timeLimit') && this.state === 'countdown') {
      this.timeLeft = this.values.timeLimit;
    } else if (changed.includes('timeLimit') && this.state === 'playing') {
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
    if (!this.values.showScore) return;
    this.score += points;
    emit('score', { value: this.score });
  }

  finish(result, title, text, record = '') {
    this.state = result;
    this.hud.showEnd(title, text, record);
    emit(result === 'won' ? 'win' : 'lose', { score: this.score });
  }

  /** Put the car back on the track at the last checkpoint passed, stopped, looking ahead. */
  backOnTrack() {
    const { frames } = this.world.track;
    const index = this.race.lastCheckpointIndex;
    const f = frames[index];
    this.hero.reset({ x: f.x, z: f.z }, 0, Math.atan2(f.tx, f.tz));
    this.chase.snap(this.hero, this.world.heightAt, this.hero.yaw);
    this.race.relocate(index);
    this.trackHint = index;
    this.offTime = 0;
    this.hud.toast(t('toast.backOnTrack'));
  }

  frame(time) {
    this.timer.update(time);
    const dt = Math.min(Math.max(this.timer.getDelta(), 0), 0.05);
    if (this.input.consumeRestart()) this.restart();
    const input = this.input.poll();

    if (this.state === 'countdown') {
      // The car waits on the line: the inputs are ignored until GO.
      this.countdown -= dt;
      const step = Math.ceil(this.countdown / COUNTDOWN_STEP);
      this.hud.countdown(step >= 2 ? String(step - 1) : step === 1 ? t('countdown.go') : '');
      this.hero.update(dt, { x: 0, y: 0, jump: false }, this.chase.yaw, this.world);
      if (this.countdown <= 0) {
        this.state = 'playing';
        this.hud.countdown('');
      }
    } else if (this.state === 'playing') {
      this.stepPlaying(dt, input);
    }

    this.world.followLight(this.hero.x, this.hero.z);
    this.chase.update(
      dt,
      this.hero,
      this.state === 'playing' ? input : { x: 0, y: 0 },
      this.world.heightAt,
    );
    this.hud.update({
      values: this.values,
      race: this.race,
      score: this.score,
      timeLeft: this.timeLeft,
    });
    this.renderer.render(this.scene, this.camera);
  }

  stepPlaying(dt, input) {
    const v = this.values;
    const { points, width } = this.world.track;
    this.hero.update(dt, input, this.chase.yaw, this.world);

    const hit = nearest(points, this.hero.x, this.hero.z, this.trackHint, width);
    this.trackHint = hit.index;
    this.dist = hit.dist;
    this.onTrack = hit.dist <= width / 2 + 0.5;
    if (!this.onTrack) {
      // Grass slows the car down to half speed.
      const cap = v.moveSpeed * 0.5;
      if (this.hero.speed > cap) this.hero.speed = damp(this.hero.speed, cap, 3, dt);
      this.offTime += dt;
      if (this.offTime > OFF_TRACK_RESPAWN || hit.dist > width / 2 + OFF_TRACK_FAR) {
        this.backOnTrack();
        return;
      }
    } else {
      this.offTime = 0;
    }

    const events = this.race.update(hit.index, dt);
    if (events.checkpoint) this.addScore(POINTS_PER_CHECKPOINT);
    if (events.wrongWay) this.hud.toast(t('toast.wrongWay'));
    if (events.lap) {
      this.addScore(POINTS_PER_LAP);
      if (!events.finished) {
        const last = events.lap === v.laps - 1;
        this.hud.toast(last ? t('toast.lastLap') : t('toast.lap', { n: events.lap + 1 }));
      }
    }
    if (events.finished) {
      if (v.useTimer) this.addScore(Math.ceil(this.timeLeft));
      const time = this.race.totalTime;
      const fresh = this.record === null || time < this.record;
      if (fresh) this.writeRecord(time);
      const params = {
        time: formatTime(time),
        best: formatTime(this.race.bestLap),
        score: this.score,
      };
      return this.finish(
        'won',
        t('end.winTitle'),
        t(v.showScore ? 'end.summaryScore' : 'end.summary', params),
        fresh ? t('end.newRecord') : '',
      );
    }

    if (v.useTimer) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        return this.finish(
          'lost',
          t('end.loseTime'),
          t('end.summary', {
            time: formatTime(this.race.totalTime),
            best: formatTime(this.race.bestLap),
          }),
        );
      }
    }
  }

  /** What the test hook (?gbtest=1) reports about the race. */
  testRace() {
    const { points } = this.world.track;
    const race = this.race;
    const ahead = points[(this.trackHint + STEER_LOOKAHEAD) % points.length];
    const wanted = Math.atan2(ahead.x - this.hero.x, ahead.z - this.hero.z);
    // Positive: the target is to the left (hold `left`); negative: hold `right`.
    const steer = Math.max(-1, Math.min(1, angleDiff(this.hero.yaw, wanted)));
    return {
      lap: race.lap,
      laps: race.laps,
      lapsDone: race.lapsDone,
      checkpoint: race.nextCheckpoint,
      checkpoints: race.K,
      progress: Math.round(race.progress * 1000) / 1000,
      onTrack: this.onTrack,
      steer: Math.round(steer * 1000) / 1000,
      totalTime: Math.round(race.totalTime * 10) / 10,
      bestLap: race.bestLap === null ? null : Math.round(race.bestLap * 10) / 10,
    };
  }
}
