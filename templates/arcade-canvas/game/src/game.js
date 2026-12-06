// Game rules and simulation: paddle, ball, bricks, falling hazards, power-ups, score, lives, timer.
// Rendering lives in render.js; this file never touches the canvas.
import { emit } from '/vendor/gb-bridge.js';
import {
  W,
  H,
  PADDLE_Y,
  PADDLE_HEIGHT,
  POINTS_BRICK,
  POINTS_TOUGH_BRICK,
  POINTS_HAZARD,
  PENALTY_HAZARD,
  POWERUP_CHANCE,
  POWERUP_SECONDS,
} from './constants.js';
import { buildBricks, allCleared, circleVsBrick } from './bricks.js';
import { sfx, setSoundEnabled } from './sfx.js';
import { t } from './strings.js';

/** Parameters that change the layout: changing one restarts the game (allowed by the contract). */
const RESTART_KEYS = new Set(['brickRows', 'brickCols', 'toughRows', 'livesCount']);

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Game {
  /** @param {object} values live config values (mutated by applyConfig) @param {object} input */
  constructor(values, input) {
    this.values = values;
    this.input = input;
    this.time = 0; // total running time, used for animations
    this.restart();
  }

  /** Start a fresh game with the current config. */
  restart() {
    const v = this.values;
    setSoundEnabled(v.sound);
    this.state = 'ready'; // ready (ball on paddle) | playing | won | lost
    this.score = 0;
    this.lives = v.livesCount;
    this.timeLeft = v.timeLimit;
    this.bricks = buildBricks(v);
    this.hazards = [];
    this.powerups = [];
    this.particles = [];
    this.trail = [];
    this.floaters = []; // short messages drawn on the playfield
    this.hazardClock = 0;
    this.wideTimer = 0;
    this.shake = 0;
    this.boost = 1; // ball speed multiplier that grows with speedGain
    this.paddle = { x: W / 2, w: v.paddleWidth };
    this.ball = { x: W / 2, y: PADDLE_Y - v.ballSize, vx: 0, vy: 0 };
    this.endText = '';
    emit('score', { value: 0 });
    emit('lives', { value: this.lives });
  }

  /** Apply values coming from the studio. Most are read every frame; some restart the game. */
  applyConfig(incoming) {
    const changed = Object.keys(incoming).filter(
      (k) => k in this.values && this.values[k] !== incoming[k],
    );
    if (changed.length === 0) return;
    const oldLimit = this.values.timeLimit;
    for (const k of changed) this.values[k] = incoming[k];
    if (changed.includes('sound')) setSoundEnabled(this.values.sound);
    if (changed.some((k) => RESTART_KEYS.has(k))) return this.restart();
    if (changed.includes('timeLimit') && this.state !== 'won' && this.state !== 'lost') {
      this.timeLeft = Math.max(1, this.timeLeft + (this.values.timeLimit - oldLimit));
    }
  }

  get ballSpeed() {
    return this.values.ballSpeed * this.boost;
  }

  addScore(points) {
    this.score = Math.max(0, this.score + points);
    emit('score', { value: this.score });
  }

  floater(text, x, y, color = '#ffffff') {
    this.floaters.push({ text, x, y, color, life: 1.2 });
  }

  burst(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = 60 + Math.random() * 180;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        life: 0.5 + Math.random() * 0.4,
        color,
      });
    }
  }

  /** Put the ball back on the paddle, waiting for the player to launch it. */
  resetBall() {
    this.state = 'ready';
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.trail.length = 0;
  }

  launch() {
    const angle = (Math.random() * 0.6 - 0.3) * (Math.PI / 2);
    this.ball.vx = Math.sin(angle) * this.ballSpeed;
    this.ball.vy = -Math.cos(angle) * this.ballSpeed;
    this.state = 'playing';
  }

  loseLife() {
    sfx.lose();
    this.shake = 0.4;
    if (this.values.useLives) {
      this.lives--;
      emit('lives', { value: this.lives });
      if (this.lives <= 0) return this.finish('lost', t('end.loseLives'));
    }
    this.resetBall();
  }

  finish(result, title) {
    this.state = result;
    this.endText = title;
    if (result === 'won') sfx.win();
    emit(result === 'won' ? 'win' : 'lose', { score: this.score });
  }

  /** Advance the whole simulation by dt seconds (dt is already clamped by the caller). */
  update(dt) {
    this.time += dt;
    const input = this.input.poll();
    if (this.input.consumeRestart()) this.restart();
    const launchPressed = this.input.consumeLaunch();
    if (this.state === 'won' || this.state === 'lost') {
      if (launchPressed) this.restart();
      this.updateEffects(dt);
      return;
    }

    this.updatePaddle(dt, input);
    if (this.state === 'ready') {
      this.ball.x = this.paddle.x;
      this.ball.y = PADDLE_Y - this.values.ballSize;
      if (launchPressed) this.launch();
    } else {
      this.updateBall(dt);
    }
    if (this.values.enemies) this.updateHazards(dt);
    this.updatePowerups(dt);
    this.updateTimer(dt);
    this.updateEffects(dt);
  }

  updatePaddle(dt, input) {
    const v = this.values;
    const p = this.paddle;
    this.wideTimer = Math.max(0, this.wideTimer - dt);
    const targetW = v.paddleWidth * (this.wideTimer > 0 ? 1.6 : 1);
    p.w += (targetW - p.w) * Math.min(1, dt * 10);
    if (input.dir !== 0) p.x += input.dir * v.paddleSpeed * dt;
    else if (input.pointerX !== null) p.x += (input.pointerX - p.x) * Math.min(1, dt * 25);
    p.x = clamp(p.x, p.w / 2, W - p.w / 2);
  }

  updateTimer(dt) {
    if (!this.values.useTimer) return;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.finish('lost', t('end.loseTime'));
    }
  }

  updateBall(dt) {
    const b = this.ball;
    const r = this.values.ballSize;
    // Keep the speed equal to the (live) ballSpeed parameter times the boost.
    const speed = this.ballSpeed;
    const cur = Math.hypot(b.vx, b.vy) || 1;
    b.vx = (b.vx / cur) * speed;
    b.vy = (b.vy / cur) * speed;

    // Move in small steps so a fast ball cannot tunnel through a brick.
    const steps = Math.max(1, Math.ceil((speed * dt) / (r * 0.7)));
    const h = dt / steps;
    for (let i = 0; i < steps && this.state === 'playing'; i++) {
      b.x += b.vx * h;
      b.y += b.vy * h;
      this.collideWalls(b, r);
      this.collidePaddle(b, r);
      this.collideBricks(b, r);
      if (b.y - r > H) this.loseLife();
    }
    if (this.values.showTrail && this.state === 'playing') {
      this.trail.push({ x: b.x, y: b.y });
      if (this.trail.length > 14) this.trail.shift();
    }
  }

  collideWalls(b, r) {
    if (b.x < r) {
      b.x = r;
      b.vx = Math.abs(b.vx);
      sfx.wall();
    } else if (b.x > W - r) {
      b.x = W - r;
      b.vx = -Math.abs(b.vx);
      sfx.wall();
    }
    if (b.y < r) {
      b.y = r;
      b.vy = Math.abs(b.vy);
      sfx.wall();
    }
  }

  collidePaddle(b, r) {
    const p = this.paddle;
    if (b.vy <= 0) return;
    if (b.y + r < PADDLE_Y || b.y - r > PADDLE_Y + PADDLE_HEIGHT) return;
    if (b.x < p.x - p.w / 2 - r || b.x > p.x + p.w / 2 + r) return;
    // The bounce angle depends on where the ball hits: edges send it sideways.
    let offset = clamp((b.x - p.x) / (p.w / 2), -1, 1);
    // Never bounce perfectly straight up: the ball could loop in an empty column forever.
    if (Math.abs(offset) < 0.12) offset = (Math.random() < 0.5 ? -1 : 1) * 0.12;
    const angle = offset * (Math.PI / 3);
    const speed = this.ballSpeed;
    b.vx = Math.sin(angle) * speed;
    b.vy = -Math.cos(angle) * speed;
    b.y = PADDLE_Y - r;
    sfx.paddle();
  }

  collideBricks(b, r) {
    for (const brick of this.bricks) {
      if (!brick.alive) continue;
      const hit = circleVsBrick(b.x, b.y, r, brick);
      if (!hit) continue;
      b.x += hit.nx * hit.depth;
      b.y += hit.ny * hit.depth;
      if (Math.abs(hit.nx) > Math.abs(hit.ny)) b.vx = Math.abs(b.vx) * Math.sign(hit.nx);
      else b.vy = Math.abs(b.vy) * Math.sign(hit.ny);
      this.hitBrick(brick);
      return; // one brick per step keeps the bounce clean
    }
  }

  hitBrick(brick) {
    brick.hp--;
    const cx = brick.x + brick.w / 2;
    const cy = brick.y + brick.h / 2;
    if (brick.hp > 0) {
      sfx.hard();
      brick.flash = 0.15;
      return;
    }
    brick.alive = false;
    sfx.brick(brick.row);
    this.burst(cx, cy, '#ffffff');
    this.addScore(brick.maxHp > 1 ? POINTS_TOUGH_BRICK : POINTS_BRICK);
    this.boost = Math.min(2.2, this.boost * (1 + this.values.speedGain / 100));
    if (this.values.powerUps && Math.random() < POWERUP_CHANCE) {
      this.powerups.push({ x: cx, y: cy, vy: 130, type: 'wide' });
    }
    if (allCleared(this.bricks)) this.finish('won', t('end.winTitle'));
  }

  updateHazards(dt) {
    const v = this.values;
    const p = this.paddle;
    this.hazardClock += dt * v.enemyRate;
    while (this.hazardClock >= 1) {
      this.hazardClock -= 1;
      this.hazards.push({ x: 30 + Math.random() * (W - 60), y: -20, r: 14, spin: 0 });
    }
    for (const hz of this.hazards) {
      hz.y += v.enemySpeed * dt;
      hz.spin += dt * 4;
      // Hit by the ball: destroyed, bonus points.
      if (
        this.state === 'playing' &&
        Math.hypot(hz.x - this.ball.x, hz.y - this.ball.y) < hz.r + v.ballSize
      ) {
        hz.dead = true;
        sfx.brick(2);
        this.burst(hz.x, hz.y, '#ff5555');
        this.addScore(POINTS_HAZARD);
        this.floater(`+${POINTS_HAZARD}`, hz.x, hz.y, '#ffd23a');
        continue;
      }
      // Hit the paddle: lose a life (or points when lives are off).
      if (
        hz.y + hz.r >= PADDLE_Y &&
        hz.y - hz.r <= PADDLE_Y + PADDLE_HEIGHT &&
        Math.abs(hz.x - p.x) < p.w / 2 + hz.r
      ) {
        hz.dead = true;
        sfx.hazard();
        this.burst(hz.x, hz.y, '#ff5555', 14);
        this.shake = 0.3;
        if (v.useLives) {
          this.lives--;
          emit('lives', { value: this.lives });
          if (this.lives <= 0) return this.finish('lost', t('end.loseLives'));
        } else {
          this.addScore(-PENALTY_HAZARD);
          this.floater(`-${PENALTY_HAZARD}`, hz.x, hz.y, '#ff5555');
        }
      } else if (hz.y > H + 30) {
        hz.dead = true;
      }
    }
    this.hazards = this.hazards.filter((hz) => !hz.dead);
  }

  updatePowerups(dt) {
    const p = this.paddle;
    for (const up of this.powerups) {
      up.y += up.vy * dt;
      if (
        up.y >= PADDLE_Y &&
        up.y <= PADDLE_Y + PADDLE_HEIGHT + 10 &&
        Math.abs(up.x - p.x) < p.w / 2 + 12
      ) {
        up.dead = true;
        this.wideTimer = POWERUP_SECONDS;
        sfx.power();
        this.floater(t('power.wide'), p.x, PADDLE_Y - 30, '#7dffa8');
      } else if (up.y > H + 20) {
        up.dead = true;
      }
    }
    this.powerups = this.powerups.filter((u) => !u.dead);
  }

  /** Particles, floating text, flashes and screen shake. */
  updateEffects(dt) {
    for (const q of this.particles) {
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.vy += 400 * dt;
      q.life -= dt;
    }
    this.particles = this.particles.filter((q) => q.life > 0);
    for (const f of this.floaters) {
      f.y -= 30 * dt;
      f.life -= dt;
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    for (const brick of this.bricks) if (brick.flash) brick.flash = Math.max(0, brick.flash - dt);
    this.shake = Math.max(0, this.shake - dt);
  }
}
