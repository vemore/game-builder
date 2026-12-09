// The one and only game scene: builds the track, runs the player's kart, the rivals, the coins,
// the obstacles, the boost pads, the finish line and the rules. Parameters come from ctx.settings
// (game.config.json values). Most of them are read every frame, so changing them in the studio
// takes effect immediately; structural ones restart the scene (see STRUCTURAL_KEYS in main.js).
import { ctx, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { buildTrack, SAMPLE } from './track.js';
import { createCar, stepCar, hitsObstacle, rivalPedals } from './car.js';
import { buildTextures, trackColors, RIVAL_COLORS } from './textures.js';
import { hexToInt } from './draw.js';
import { emit } from '/vendor/gb-bridge.js';
import {
  aliasStillPicture,
  fitPickup,
  loadAnimation,
  stillIsFirstPicture,
} from '/vendor/gb-anim.js';
import { heroFrameKey, heroTextures, loadHeroTextures } from '/vendor/gb-hero.js';
import { play, setSoundEnabled } from './sfx.js';
import { t } from './strings.js';
import { applyPhaserStyle, isPreview } from '/vendor/gb-style.js';

/** Art slots holding scenery of the theme (see template.json). */
const DECOR_SLOTS = ['decor', 'decor2', 'decor3'];
/** Size (w x h px) of each obstacle kind, standing on the ground. */
const OBSTACLE_SIZE = { cone: [24, 30], crate: [28, 28], tyres: [30, 28] };
const COUNTDOWN = 2.4; // seconds of "3, 2, 1" before the start
const CRASH_STUN = 0.7; // seconds without engine after hitting an obstacle
const INVULNERABLE_TIME = 1.4;
const BOOST_TIME = 1.4; // seconds of boost given by a pad
const DRIVER_HEIGHT = 30; // px of the hero picture sitting in the kart
const KART_ORIGIN_Y = 0.92; // the kart stands on its wheels

export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  preload() {
    // Optional library art. A failed load is simply ignored (procedural graphics are used).
    for (const [key, url] of Object.entries(ctx.artUrls)) {
      if (!stillIsFirstPicture(ctx.artAnims[key], url)) this.load.image(`art_${key}`, url);
    }
    for (const [key, anim] of Object.entries(ctx.artAnims))
      loadAnimation(this, anim, `anim_${key}`);
    // The hero chosen by the child (every animation frame).
    loadHeroTextures(this, ctx.hero);
  }

  create() {
    ctx.scene = this;
    const s = ctx.settings;
    this.cameras.main.fadeIn(250);
    applyPhaserStyle(this, s.visualStyle);
    buildTextures(this, s);
    for (const [key, anim] of Object.entries(ctx.artAnims)) {
      if (stillIsFirstPicture(anim, ctx.artUrls[key])) aliasStillPicture(this, anim, `art_${key}`);
    }
    setSoundEnabled(s.sound);
    this.track = buildTrack(s);
    const T = this.track;

    // --- run state ---
    this.score = 0;
    this.coinsTaken = 0;
    this.lives = Math.round(s.livesCount);
    this.timeLeft = s.timeLimit;
    this.raceTime = 0;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.countdown = isPreview() ? 0 : COUNTDOWN;
    this.invulnerable = 0;
    this.lastCount = null;
    this.place = 1;

    this.buildBackground();
    this.buildGround();
    this.buildDecor();
    this.buildGates();
    this.buildBoosts();
    this.buildObstacles();
    this.buildCoins();
    this.buildRivals();
    this.buildPlayer();

    const cam = this.cameras.main;
    cam.setBounds(0, 0, T.width, GAME_HEIGHT);
    cam.startFollow(this.player.view, true, 0.15, 0.1);
    // The kart drives in the left third of the screen: the road ahead is what matters.
    cam.setFollowOffset(-GAME_WIDTH * 0.18, 60);

    if (this.scene.isActive('Hud')) ctx.hud?.reset();
    else this.scene.launch('Hud');
    emit('score', { value: 0 });
    if (s.useLives) emit('lives', { value: this.lives });
  }

  // --- world building -------------------------------------------------------------------------

  /** A top-left anchored TileSprite that applyLive() can refresh after its texture was redrawn. */
  addTiled(x, y, w, h, key) {
    const ts = this.add.tileSprite(x, y, w, h, key).setOrigin(0, 0);
    this.tiled.push({ ts, key });
    return ts;
  }

  buildBackground() {
    this.tiled = [];
    this.add.image(0, 0, 'bg_sky').setOrigin(0).setScrollFactor(0).setDepth(-30);
    this.hills = this.addTiled(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg_hills')
      .setScrollFactor(0)
      .setDepth(-20);
    this.clouds = this.addTiled(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg_clouds')
      .setScrollFactor(0)
      .setDepth(-25);
  }

  /** The ground: earth under the profile, a strip of road on top, ramps painted in stripes. */
  buildGround() {
    this.ground = this.add.graphics().setDepth(-5);
    this.drawGround();
  }

  drawGround() {
    const s = ctx.settings;
    const T = this.track;
    const c = trackColors(s);
    const g = this.ground;
    g.clear();
    const h = T.heights;
    const bottom = GAME_HEIGHT + 40;
    const pts = (offset = 0) => {
      const list = [];
      for (let i = 0; i < h.length; i++)
        list.push(new Phaser.Math.Vector2(i * SAMPLE, h[i] + offset));
      return list;
    };
    // Earth.
    g.fillStyle(hexToInt(c.dirt), 1);
    g.fillPoints(
      [new Phaser.Math.Vector2(0, bottom), ...pts(), new Phaser.Math.Vector2(T.length, bottom)],
      true,
    );
    // A darker layer deeper down.
    g.fillStyle(hexToInt(c.dirtDark), 1);
    g.fillPoints(
      [new Phaser.Math.Vector2(0, bottom), ...pts(34), new Phaser.Math.Vector2(T.length, bottom)],
      true,
    );
    // Grass under the road and the road itself (a thick band following the ground).
    g.lineStyle(26, hexToInt(c.grass), 1);
    g.strokePoints(pts(10), false);
    g.lineStyle(12, hexToInt(c.road), 1);
    g.strokePoints(pts(5), false);
    g.lineStyle(2, hexToInt(c.roadLine), 0.8);
    g.strokePoints(pts(5), false);
    // The edge of the ground: a dark outline (thick in cartoon, thin in the other styles).
    const outline = s.visualStyle === 'cartoon' ? 4 : s.visualStyle === 'hand-drawn' ? 2 : 3;
    g.lineStyle(outline, hexToInt(c.outline), 1);
    g.strokePoints(pts(-1), false);
    // Ramps: yellow and black stripes on their slope.
    for (const r of T.ramps) {
      for (let x = r.x0; x < r.x1; x += 20) {
        const x2 = Math.min(r.x1, x + 10);
        g.fillStyle(hexToInt(Math.round((x - r.x0) / 20) % 2 ? c.rampStripe : c.ramp), 1);
        g.fillPoints(
          [
            new Phaser.Math.Vector2(x, T.groundAt(x)),
            new Phaser.Math.Vector2(x2, T.groundAt(x2)),
            new Phaser.Math.Vector2(x2, T.groundAt(x2) + 10),
            new Phaser.Math.Vector2(x, T.groundAt(x) + 10),
          ],
          true,
        );
      }
    }
  }

  /** Art slots of the theme's scenery that loaded (empty when the library art is off). */
  sceneryKeys() {
    const s = ctx.settings;
    return DECOR_SLOTS.filter((k) => s.useLibraryArt && this.textures.exists(`art_${k}`));
  }

  /** Scenery of the theme along the track, standing behind the road. */
  buildDecor() {
    const keys = this.sceneryKeys();
    if (!keys.length) return;
    for (const d of this.track.decor) {
      const slot = keys[d.slot % keys.length];
      const y = this.track.groundAt(d.x) + 4;
      const img = this.anims.exists(`anim_${slot}`)
        ? this.add.sprite(d.x, y, `art_${slot}`).play(`anim_${slot}`)
        : this.add.image(d.x, y, `art_${slot}`);
      img.setOrigin(0.5, 1).setDepth(-6);
      img.setScale(Math.min((40 * d.size) / img.height, (64 * d.size) / img.width));
    }
  }

  buildGates() {
    const T = this.track;
    this.add
      .image(T.startX, T.groundAt(T.startX) + 6, 'gate')
      .setOrigin(0.5, 1)
      .setDepth(-4)
      .setAlpha(0.85);
    this.finishGate = this.add
      .image(T.finishX, T.groundAt(T.finishX) + 6, 'gate')
      .setOrigin(0.5, 1)
      .setDepth(-4);
  }

  buildBoosts() {
    this.boostPads = this.track.boosts.map((b) =>
      this.add
        .image(b.x, this.track.groundAt(b.x) + 2, 'boost')
        .setOrigin(0.5, 1)
        .setRotation(Math.atan(this.track.slopeAt(b.x)))
        .setDepth(-3),
    );
  }

  buildObstacles() {
    this.obstacles = this.track.obstacles.map((o) => {
      const [w, h] = OBSTACLE_SIZE[o.kind];
      const sprite = this.add
        .image(o.x, this.track.groundAt(o.x) + 3, o.kind)
        .setOrigin(0.5, 1)
        .setDepth(3);
      return { x: o.x, w, h, kind: o.kind, sprite, hit: false };
    });
  }

  buildCoins() {
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_coin');
    this.coins = this.track.coins.map((c) => {
      const coin = this.add.sprite(c.x, c.y, useArt ? 'art_coin' : 'coin_0').setDepth(4);
      if (useArt) {
        if (this.anims.exists('anim_coin')) coin.play('anim_coin');
        fitPickup(this, coin, 24, 'anim_coin');
      } else {
        coin.coinFrame = Math.random() * 4;
      }
      return coin;
    });
    this.totalCoins = this.coins.length;
  }

  /**
   * A kart: a container with the wheels, the driver and the body, standing on its wheels at (0, 0).
   * `driverKey` is the picture sitting in it (the hero, a theme enemy, or a drawn helmet).
   */
  makeKart(bodyKey, driverKey, driverHeight, flipDriver = false) {
    const wheels = [this.add.image(-18, -9, 'wheel'), this.add.image(20, -9, 'wheel')];
    const driver = this.add.image(-6, -18, driverKey).setOrigin(0.5, 1);
    driver.setScale(driverHeight / driver.height);
    driver.setFlipX(flipDriver);
    const body = this.add.image(0, -4, bodyKey).setOrigin(0.5, KART_ORIGIN_Y);
    const view = this.add.container(0, 0, [driver, body, ...wheels]);
    return { view, wheels, driver, body };
  }

  buildPlayer() {
    const T = this.track;
    // The chosen hero sits in the kart (it does not depend on the library art switch).
    const heroKey = heroFrameKey('idle', 0);
    this.heroArt = !!ctx.hero && this.textures.exists(heroKey);
    if (this.heroArt && ctx.hero.pixelArt) {
      for (const { key } of heroTextures(ctx.hero))
        this.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
    }
    // A hero drawn from above (a car, a ship) cannot sit in a kart: keep the drawn driver.
    const fromAbove = ctx.hero?.facing === 'rotate' || ctx.hero?.facing === 'rotate-up';
    const useHero = this.heroArt && !fromAbove;
    const kart = this.makeKart('kart', useHero ? heroKey : 'driver', useHero ? DRIVER_HEIGHT : 24);
    kart.view.setDepth(10);
    this.player = { ...kart, car: createCar(T, T.startX - 30), finishedAt: null };
  }

  buildRivals() {
    const s = ctx.settings;
    const T = this.track;
    this.rivals = [];
    if (!s.enemies) return;
    const count = Math.max(0, Math.min(RIVAL_COLORS.length, Math.round(s.enemyCount)));
    const useArt = s.useLibraryArt && this.textures.exists('art_enemy');
    for (let i = 0; i < count; i++) {
      const kart = this.makeKart(
        `kart_r${i}`,
        useArt ? 'art_enemy' : `driver_r${i}`,
        useArt ? 26 : 24,
        useArt, // theme enemies mostly face left: turn them toward the road ahead
      );
      if (useArt && this.anims.exists('anim_enemy')) {
        // An animated enemy (bobbing, flapping) keeps moving while it drives.
        kart.driver.destroy();
        kart.driver = this.add.sprite(-6, -18, 'art_enemy').setOrigin(0.5, 1).play('anim_enemy');
        kart.driver.setScale(26 / kart.driver.height).setFlipX(true);
        kart.view.addAt(kart.driver, 0);
      }
      kart.view.setDepth(9 - i * 0.1);
      // Rivals line up behind the start line; each drives a little differently.
      const car = createCar(T, T.startX - 70 - i * 46);
      this.rivals.push({
        ...kart,
        car,
        pace: 0.9 + ((i * 37) % 13) / 100, // 0.90 .. 1.02 of the rival speed
        skill: 0.7 + ((i * 53) % 30) / 100,
        finishedAt: null,
        hit: new Set(),
      });
    }
  }

  // --- gameplay events ------------------------------------------------------------------------

  addScore(points) {
    this.score += points;
    emit('score', { value: this.score });
  }

  collectCoin(coin) {
    coin.collected = true;
    coin.setVisible(false);
    this.coinsTaken++;
    this.addScore(10);
    play('coin');
    this.burst(coin.x, coin.y, 0xffd23a, 6);
    this.floatText(coin.x, coin.y - 10, '+10', '#ffd23a');
  }

  /** The kart runs into an obstacle: it flies off, the kart stops for a moment. */
  crash(o) {
    o.hit = true;
    const car = this.player.car;
    this.tweens.add({
      targets: o.sprite,
      x: o.x + 120,
      y: o.sprite.y - 90,
      angle: 260,
      alpha: 0,
      duration: 600,
      ease: 'Cubic.easeOut',
    });
    if (this.invulnerable > 0) return;
    play('crash');
    this.cameras.main.shake(180, 0.006);
    car.vx *= 0.25;
    car.stun = CRASH_STUN;
    this.invulnerable = INVULNERABLE_TIME;
    ctx.hud?.toast(t('toast.crash'), 700);
    if (ctx.settings.useLives) {
      this.lives--;
      emit('lives', { value: this.lives });
      if (this.lives <= 0) this.endGame(false, 'end.loseLives');
    }
  }

  /** Place of the player among the karts (1 = first), from how far each has gone. */
  computePlace() {
    const me = this.player;
    let place = 1;
    for (const r of this.rivals) {
      if (r.finishedAt !== null && (me.finishedAt === null || r.finishedAt < me.finishedAt))
        place++;
      else if (r.finishedAt === null && me.finishedAt === null && r.car.x > me.car.x) place++;
    }
    return place;
  }

  finish() {
    const me = this.player;
    me.finishedAt = this.raceTime;
    this.place = this.computePlace();
    if (this.rivals.length && this.place > 1) {
      this.endGame(false, 'end.loseRival');
      return;
    }
    // Finishing gives points; each second left on the clock gives a few more.
    this.addScore(100 + (ctx.settings.useTimer ? Math.ceil(this.timeLeft) * 2 : 0));
    this.endGame(true);
  }

  endGame(won, reasonKey) {
    if (this.status !== 'playing') return;
    this.status = won ? 'won' : 'lost';
    play(won ? 'win' : 'lose');
    emit(won ? 'win' : 'lose');
    ctx.hud?.showEnd(won, reasonKey);
  }

  restart() {
    this.scene.restart();
  }

  // --- effects --------------------------------------------------------------------------------

  burst(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const p = this.add.rectangle(x, y, 5, 5, color).setDepth(20);
      const a = Math.random() * Math.PI * 2;
      const d = 14 + Math.random() * 26;
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d - 8,
        alpha: 0,
        scale: 0.3,
        duration: 320 + Math.random() * 200,
        onComplete: () => p.destroy(),
      });
    }
  }

  floatText(x, y, text, color) {
    if (isPreview()) return; // the preview clips show no text
    const label = this.add
      .text(x, y, text, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color,
        stroke: '#2b2233',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(21);
    this.tweens.add({
      targets: label,
      y: y - 28,
      alpha: 0,
      duration: 650,
      onComplete: () => label.destroy(),
    });
  }

  // --- live parameter changes -----------------------------------------------------------------

  /** Called by main.js after non-structural settings changed (colours, style, sound...). */
  applyLive() {
    const s = ctx.settings;
    buildTextures(this, s);
    setSoundEnabled(s.sound);
    applyPhaserStyle(this, s.visualStyle);
    for (const { ts, key } of this.tiled) {
      ts.setTexture(key);
      ts.updateTileTexture?.();
    }
    this.drawGround();
    this.cameras.main.setBackgroundColor(s.skyColor);
  }

  // --- main loop ------------------------------------------------------------------------------

  /** Physics settings of a kart, read every frame so the sliders act at once. */
  carParams(pace = 1) {
    const s = ctx.settings;
    return {
      topSpeed: s.topSpeed * pace,
      acceleration: s.acceleration,
      gravity: s.gravity,
      jumpPower: s.jumpPower,
    };
  }

  update(_time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const input = ctx.input.poll();
    if (ctx.input.consumeRestart()) return this.restart();

    const cam = this.cameras.main;
    this.hills.tilePositionX = cam.scrollX * 0.25;
    this.clouds.tilePositionX = cam.scrollX * 0.1 + this.time.now * 0.01;
    this.animateCoins();

    if (this.status !== 'playing') {
      this.placeKart(this.player);
      if (input.jumpPressed) this.restart();
      return;
    }

    if (this.countdown > 0) {
      this.countdown -= dt;
      const n = Math.ceil(this.countdown);
      if (n !== this.lastCount) {
        this.lastCount = n;
        if (n > 0) play('beep');
        else play('go');
        ctx.hud?.showCount(n > 0 ? String(n) : t('count.go'));
      }
      this.placeKart(this.player);
      for (const r of this.rivals) this.placeKart(r);
      return;
    }

    this.raceTime += dt;
    this.updatePlayer(dt, input);
    this.updateRivals(dt);
    this.updateRules(dt);
  }

  updatePlayer(dt, input) {
    const s = ctx.settings;
    const me = this.player;
    const car = me.car;
    const pedals = {
      gas: Math.max(0, input.x, s.autoGas ? 1 : 0),
      brake: Math.max(0, -input.x),
      jump: input.jumpPressed,
    };
    if (pedals.brake > 0) pedals.gas = 0;
    const event = stepCar(car, pedals, this.track, this.carParams(), dt);
    if (event === 'jump') play('jump');
    if (event === 'land') this.burst(car.x, car.y, 0xd9c7a0, 5);

    // Boost pads.
    if (car.onGround) {
      for (const b of this.track.boosts) {
        if (Math.abs(car.x - b.x) < 34 && car.boost < BOOST_TIME - 0.3) {
          car.boost = BOOST_TIME;
          play('boost');
          this.burst(car.x, car.y - 10, 0x2fd6ff, 8);
        }
      }
    }
    // Obstacles.
    for (const o of this.obstacles) {
      if (!o.hit && hitsObstacle(car, o.x, o.w, o.h, this.track)) this.crash(o);
    }
    // Coins (in the air above the ramps, and along the road).
    for (const coin of this.coins) {
      if (coin.collected) continue;
      if (Math.abs(coin.x - car.x) < 30 && Math.abs(coin.y - (car.y - 22)) < 34)
        this.collectCoin(coin);
    }

    this.invulnerable = Math.max(0, this.invulnerable - dt);
    me.view.setAlpha(
      this.invulnerable > 0 && Math.floor(this.invulnerable * 12) % 2 === 0 ? 0.4 : 1,
    );
    this.placeKart(me, dt);
    if (car.x >= this.track.finishX && me.finishedAt === null) this.finish();
  }

  updateRivals(dt) {
    const s = ctx.settings;
    for (const r of this.rivals) {
      if (r.finishedAt === null) {
        const ahead = this.obstacles.filter((o) => !r.hit.has(o));
        const pedals = rivalPedals(r.car, ahead, r.skill);
        const params = this.carParams(r.pace);
        params.topSpeed = s.rivalSpeed * r.pace;
        stepCar(r.car, pedals, this.track, params, dt);
        for (const o of ahead) {
          if (hitsObstacle(r.car, o.x, o.w, o.h, this.track)) {
            // A rival that misses its jump bumps the obstacle (it stays for the others).
            r.hit.add(o);
            r.car.vx *= 0.35;
            r.car.stun = CRASH_STUN;
          }
        }
        if (r.car.x >= this.track.finishX) r.finishedAt = this.raceTime;
      } else {
        // Past the line: roll to a stop.
        stepCar(r.car, { gas: 0, brake: 0.5, jump: false }, this.track, this.carParams(), dt);
      }
      this.placeKart(r, dt);
    }
    this.place = this.computePlace();
  }

  /** Put a kart's container where its car is; the wheels turn with the speed. */
  placeKart(k, dt = 0) {
    const car = k.car;
    k.view.setPosition(car.x, car.y);
    k.view.setRotation(car.angle);
    const spin = (car.vx * dt) / 9;
    for (const w of k.wheels) w.rotation += spin;
    // A small bounce of the driver on the bumps.
    k.driver.y = -18 + (car.onGround ? Math.sin(car.x / 23) * 0.8 : -1);
  }

  /** The drawn coins turn (their art plays its own animation). */
  animateCoins() {
    for (const coin of this.coins) {
      if (coin.coinFrame === undefined || coin.collected) continue;
      coin.coinFrame += 0.12;
      const f = Math.floor(coin.coinFrame) % 4;
      coin.setTexture(`coin_${f === 3 ? 1 : f}`);
    }
  }

  updateRules(dt) {
    const s = ctx.settings;
    if (s.useTimer) {
      this.timeLeft -= dt;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this.endGame(false, 'end.loseTime');
        return;
      }
    }
    // A rival crossing the line first ends the race (when the rule asks to come first).
    if (this.rivals.some((r) => r.finishedAt !== null) && this.player.finishedAt === null) {
      this.place = this.computePlace();
      this.endGame(false, 'end.loseRival');
    }
  }
}
