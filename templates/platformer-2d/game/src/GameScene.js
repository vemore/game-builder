// The one and only scene: builds the level, runs the hero, enemies, coins, rules and HUD.
// Parameters come from ctx.settings (game.config.json values). Most of them are read every frame,
// so changing them in the studio takes effect immediately; structural ones restart the scene
// (see STRUCTURAL_KEYS in main.js).
import { ctx, GAME_WIDTH, GAME_HEIGHT, TILE } from './context.js';
import { buildLevel } from './level.js';
import { rng } from './draw.js';
import { buildTextures } from './textures.js';
import { emit } from '/vendor/gb-bridge.js';
import {
  aliasStillPicture,
  loadAnimation,
  prefersReducedMotion,
  stillIsFirstPicture,
  wobbleAngle,
} from '/vendor/gb-anim.js';
import { heroFrameKey, heroTextures, loadHeroTextures, pickHeroFrame } from '/vendor/gb-hero.js';
import { play, setSoundEnabled } from './sfx.js';
import { t } from './strings.js';
import { applyPhaserStyle, isPreview } from '/vendor/gb-style.js';

/** Art slots holding scenery of the theme (see template.json). */
const DECOR_SLOTS = ['decor', 'decor2', 'decor3'];
const HERO_W = 24; // hitbox size in px
const HERO_H = 36;
const ENEMY_GRAVITY = 1400;
const COYOTE_TIME = 0.1; // seconds you can still jump after leaving a ledge
const JUMP_BUFFER = 0.12; // seconds a too-early jump press is remembered

export class GameScene extends Phaser.Scene {
  constructor() {
    super('Game');
  }

  preload() {
    // Optional library art. A failed load is simply ignored (procedural graphics are used).
    // A slot whose still picture is the first frame of its animation shares that download.
    for (const [key, url] of Object.entries(ctx.artUrls)) {
      if (!stillIsFirstPicture(ctx.artAnims[key], url)) this.load.image(`art_${key}`, url);
    }
    // Animated art of a theme (enemy walking, coin spinning): played by gb-anim as `anim_<slot>`.
    for (const [key, anim] of Object.entries(ctx.artAnims))
      loadAnimation(this, anim, `anim_${key}`);
    // Squashed picture of an enemy (stomped / hit), when the theme has one.
    for (const [key, url] of Object.entries(ctx.artHurt)) this.load.image(`art_${key}_hurt`, url);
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
    this.level = buildLevel(s);
    const L = this.level;

    // --- run state ---
    this.score = 0;
    this.coinsTaken = 0;
    this.lives = Math.round(s.livesCount);
    this.timeLeft = s.timeLimit;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.invulnerable = 0;
    this.hurtTime = 0;
    this.airTime = 0;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumpsUsed = 0;
    this.walkClock = 0;
    this.wasOnGround = false;
    this.lastSafe = { x: L.spawn.x, y: L.spawn.y };

    this.physics.world.setBounds(0, -600, L.width, GAME_HEIGHT + 1200);
    this.physics.world.setBoundsCollision(true, true, false, false); // left + right walls only
    this.physics.world.gravity.y = 0; // gravity is set per body

    this.buildBackground();
    this.buildSolids();
    this.buildDecor();
    this.buildCoins();
    this.buildFlag();
    this.buildPlayer();
    this.buildEnemies();

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.collider(this.walkers, this.solids);
    this.physics.add.overlap(this.player, this.coinGroup, (_p, coin) => this.collectCoin(coin));
    this.physics.add.overlap(this.player, this.walkers, (_p, e) => this.touchEnemy(e));
    this.physics.add.overlap(this.player, this.bats, (_p, e) => this.touchEnemy(e));

    const cam = this.cameras.main;
    cam.setBounds(0, 0, L.width, GAME_HEIGHT);
    cam.startFollow(this.player, true, 0.12, 0.12);
    cam.setDeadzone(60, 40);

    // The HUD lives in its own scene: the style filters of this camera never touch the text.
    if (this.scene.isActive('Hud')) ctx.hud?.reset();
    else this.scene.launch('Hud');
    emit('score', { value: 0 });
    if (s.useLives) emit('lives', { value: this.lives });
  }

  // --- world building -------------------------------------------------------------------------

  buildBackground() {
    this.tiled = []; // every TileSprite with its texture key (they keep a private copy, refreshed in applyLive)
    this.add.image(0, 0, 'bg_sky').setOrigin(0).setScrollFactor(0).setDepth(-30);
    this.hills = this.addTiled(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg_hills')
      .setScrollFactor(0)
      .setDepth(-20);
    this.clouds = this.addTiled(0, 0, GAME_WIDTH, GAME_HEIGHT, 'bg_clouds')
      .setScrollFactor(0)
      .setDepth(-25);
  }

  /** A top-left anchored TileSprite that applyLive() can refresh after its texture was redrawn. */
  addTiled(x, y, w, h, key) {
    const ts = this.add.tileSprite(x, y, w, h, key).setOrigin(0, 0);
    this.tiled.push({ ts, key });
    return ts;
  }

  buildSolids() {
    this.solids = this.physics.add.staticGroup();
    for (const r of this.level.solids) {
      // Physics body: an invisible zone. Visuals: tiled sprites on top.
      const zone = this.add.zone(r.x, r.y, r.w, r.h).setOrigin(0, 0);
      this.solids.add(zone);
      if (r.kind === 'platform') {
        this.addTiled(r.x, r.y, r.w, r.h, 'tile_plat').setDepth(-5);
      } else {
        if (r.h > TILE) this.addTiled(r.x, r.y, r.w, r.h, 'tile_dirt').setDepth(-6);
        this.addTiled(r.x, r.y, r.w, TILE, 'tile_top').setDepth(-5);
      }
    }
  }

  /** Scenery of the theme (art slots decor, decor2, decor3) standing on the ground: purely visual. */
  buildDecor() {
    const keys = DECOR_SLOTS.filter(
      (k) => ctx.settings.useLibraryArt && this.textures.exists(`art_${k}`),
    );
    if (!keys.length) return;
    const rand = rng(Math.round(ctx.settings.levelSeed) * 31 + 5);
    for (const r of this.level.solids) {
      if (r.kind !== 'ground') continue;
      for (let x = r.x + TILE; x < r.x + r.w - TILE; x += TILE * rand.int(2, 4)) {
        const slot = keys[rand.int(0, keys.length - 1)];
        const img = this.anims.exists(`anim_${slot}`)
          ? this.add.sprite(x, r.y + 2, `art_${slot}`).play(`anim_${slot}`)
          : this.add.image(x, r.y + 2, `art_${slot}`);
        img.setOrigin(0.5, 1).setDepth(-4);
        img.setScale(Math.min((34 + rand() * 14) / img.height, 56 / img.width));
      }
    }
  }

  buildCoins() {
    this.coinGroup = this.physics.add.group({ allowGravity: false, immovable: true });
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_coin');
    for (const c of this.level.coins) {
      const coin = this.physics.add.sprite(c.x, c.y, useArt ? 'art_coin' : 'coin_0');
      this.coinGroup.add(coin);
      coin.body.setAllowGravity(false);
      if (useArt) {
        coin.setScale(24 / Math.max(coin.width, coin.height));
        if (this.anims.exists('anim_coin')) coin.play('anim_coin');
      } else {
        coin.coinFrame = Math.random() * 4;
      }
      this.tweens.add({
        targets: coin,
        y: c.y - 5,
        duration: 700 + Math.random() * 300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      coin.setDepth(2);
    }
    this.totalCoins = this.level.coins.length;
  }

  buildFlag() {
    const f = this.level.flag;
    this.flag = this.add
      .image(f.x + 8, f.y, 'flag')
      .setOrigin(0.5, 1)
      .setDepth(1);
    this.flagZone = this.add.zone(f.x + 8, f.y - 48, 40, 96);
    this.physics.add.existing(this.flagZone, true);
  }

  /** Fit a dynamic body to a hitbox of bw x bh px (in screen px), feet-aligned, for any sprite scale. */
  fitBody(sprite, bw, bh) {
    const sx = sprite.scaleX || 1;
    const sy = sprite.scaleY || 1;
    sprite.body.setSize(bw / sx, bh / sy);
    sprite.body.setOffset((sprite.width - bw / sx) / 2, sprite.height - bh / sy);
  }

  /** Scale a small pixel-art picture without smoothing. */
  crisp(key) {
    this.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
  }

  buildPlayer() {
    const L = this.level;
    // The chosen hero is always used (it does not depend on the library art switch).
    this.heroArt = !!ctx.hero && this.textures.exists(heroFrameKey('idle', 0));
    this.player = this.physics.add.sprite(
      L.spawn.x,
      L.spawn.y,
      this.heroArt ? heroFrameKey('idle', 0) : 'hero_idle',
    );
    if (this.heroArt) {
      if (ctx.hero.pixelArt) this.crisp(heroFrameKey('idle', 0));
      for (const { key } of heroTextures(ctx.hero)) if (ctx.hero.pixelArt) this.crisp(key);
      this.heroScale = 44 / this.player.height;
      this.player.setScale(this.heroScale);
    }
    this.player.setOrigin(0.5, 1);
    this.fitBody(this.player, HERO_W, HERO_H);
    this.player.setCollideWorldBounds(true);
    this.player.setDepth(5);
    this.player.body.setMaxVelocity(900, 1400);
    this.player.y = L.spawn.y; // origin changed: keep the feet at spawn height
  }

  buildEnemies() {
    this.walkers = this.physics.add.group();
    this.bats = this.physics.add.group({ allowGravity: false });
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_enemy');
    for (const e of this.level.enemies) {
      const bat = e.type === 'bat';
      const key = useArt ? 'art_enemy' : bat ? 'bat_a' : 'walker_a';
      const sprite = this.physics.add.sprite(e.x, e.y, key).setOrigin(0.5, 1).setDepth(4);
      (bat ? this.bats : this.walkers).add(sprite);
      if (useArt) sprite.setScale(34 / Math.max(sprite.width, sprite.height));
      const animated = useArt && this.anims.exists('anim_enemy');
      if (animated) sprite.play('anim_enemy');
      sprite.enemy = {
        ...e,
        dir: Math.random() < 0.5 ? -1 : 1,
        phase: Math.random() * 6,
        art: useArt,
        // A lone picture rocks on its feet so the enemy does not slide like a sticker (GB-053).
        wobble: useArt && !animated && !prefersReducedMotion(),
        alive: true,
      };
      this.fitBody(sprite, bat ? 28 : 30, bat ? 20 : 22);
      if (bat) {
        sprite.body.setAllowGravity(false);
      } else {
        sprite.body.setGravityY(ENEMY_GRAVITY);
        sprite.setCollideWorldBounds(true);
      }
    }
  }

  // --- gameplay events ------------------------------------------------------------------------

  addScore(points) {
    this.score += points;
    emit('score', { value: this.score });
  }

  collectCoin(coin) {
    if (!coin.active) return;
    coin.destroy();
    this.coinsTaken++;
    this.addScore(10);
    play('coin');
    this.burst(coin.x, coin.y, 0xffd23a, 6);
    this.floatText(coin.x, coin.y - 10, '+10', '#ffd23a');
    if (ctx.settings.reachTheEnd && this.coinsTaken === this.totalCoins && this.totalCoins > 0)
      ctx.hud?.toast(t('toast.goalOpen'));
    this.checkWin(false);
  }

  touchEnemy(sprite) {
    if (this.status !== 'playing' || !sprite.enemy?.alive) return;
    const p = this.player.body;
    const e = sprite.body;
    const stomping = p.velocity.y > 40 && p.bottom - e.top < 22;
    if (stomping) {
      sprite.enemy.alive = false;
      sprite.body.enable = false;
      this.player.setVelocityY(
        -Math.sqrt(2 * ctx.settings.gravity * ctx.settings.jumpHeight) * 0.7,
      );
      this.jumpsUsed = 0;
      this.addScore(50);
      play('stomp');
      this.burst(sprite.x, sprite.y - 10, 0x7bd957, 8);
      // The squashed picture of the theme when there is one (GB-068), else the enemy shrinks.
      const squashed = this.showSquashed(sprite);
      this.tweens.add({
        targets: sprite,
        ...(squashed ? {} : { scaleY: 0.1 }),
        alpha: 0,
        delay: squashed ? 150 : 0,
        duration: squashed ? 180 : 160,
        onComplete: () => sprite.destroy(),
      });
    } else {
      this.hurt(Math.sign(this.player.x - sprite.x) || 1);
    }
  }

  /** Swap an enemy to its squashed picture (`art_enemy_hurt`); false when the theme has none. */
  showSquashed(sprite) {
    if (!sprite.enemy?.art || !this.textures.exists('art_enemy_hurt')) return false;
    sprite.anims.stop();
    sprite.setTexture('art_enemy_hurt');
    sprite.setAngle(0);
    return true;
  }

  /** The hero touches an enemy from the side or below. */
  hurt(dirX) {
    if (this.invulnerable > 0 || this.status !== 'playing') return;
    play('hurt');
    this.player.setVelocity(dirX * 260, -300);
    this.hurtTime = 0.3;
    this.invulnerable = 1.4;
    ctx.hud?.toast(t('toast.hurt'), 600);
    if (ctx.settings.useLives) this.loseLife('lives');
  }

  loseLife(reason) {
    this.lives--;
    emit('lives', { value: this.lives });
    if (this.lives <= 0) this.endGame(false, reason === 'time' ? 'end.loseTime' : 'end.loseLives');
  }

  /** Fell into a pit: back to the last safe spot (costs a life when lives are on). */
  fellInPit() {
    play('hurt');
    ctx.hud?.toast(t('toast.fell'), 900);
    if (ctx.settings.useLives) {
      this.loseLife('lives');
      if (this.status !== 'playing') return;
    }
    this.player.setPosition(this.lastSafe.x, this.lastSafe.y);
    this.player.setVelocity(0, 0);
    this.invulnerable = 1.2;
  }

  checkWin(atFlag) {
    if (this.status !== 'playing') return;
    const s = ctx.settings;
    const needCoins = s.collectCoins && this.totalCoins > 0;
    const coinsOk = !needCoins || this.coinsTaken >= this.totalCoins;
    const needFlag = s.reachTheEnd || !needCoins;
    if (needFlag) {
      if (atFlag && coinsOk) this.endGame(true);
      else if (atFlag && !coinsOk) ctx.hud?.toast(t('toast.goalLocked'), 900);
    } else if (coinsOk) {
      this.endGame(true);
    }
  }

  endGame(won, reasonKey) {
    if (this.status !== 'playing') return;
    this.status = won ? 'won' : 'lost';
    play(won ? 'win' : 'lose');
    emit(won ? 'win' : 'lose');
    this.player.setVelocityX(0);
    ctx.hud?.showEnd(won, reasonKey);
  }

  restart() {
    this.scene.restart();
  }

  // --- effects --------------------------------------------------------------------------------

  /** Small particle burst made of tweened squares (no particle-system dependency). */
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
    buildTextures(this, s); // redraws the same texture keys: sprites update in place
    setSoundEnabled(s.sound);
    applyPhaserStyle(this, s.visualStyle);
    for (const { ts, key } of this.tiled) {
      ts.setTexture(key);
      ts.updateTileTexture?.(); // Canvas renderer keeps a private copy of the tile
    }
    this.cameras.main.setBackgroundColor(s.skyColor);
  }

  // --- main loop ------------------------------------------------------------------------------

  update(_time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const input = ctx.input.poll();
    if (ctx.input.consumeRestart()) return this.restart();

    // Parallax follows the camera.
    const cam = this.cameras.main;
    this.hills.tilePositionX = cam.scrollX * 0.25;
    this.clouds.tilePositionX = cam.scrollX * 0.1 + this.time.now * 0.01;

    if (this.status !== 'playing') {
      if (input.jumpPressed) this.restart();
      return;
    }

    this.updatePlayer(dt, input);
    this.updateEnemies(dt);
    this.updateRules(dt);
  }

  updatePlayer(dt, input) {
    const s = ctx.settings;
    const p = this.player;
    const body = p.body;
    const onGround = body.blocked.down || body.touching.down;

    // Gravity is set per frame so the "gravity" slider is instant. Falling is a little heavier: snappier jumps.
    const falling = body.velocity.y > 0;
    body.setGravityY(s.gravity * (falling ? 1.25 : 1));

    // Horizontal movement with acceleration (less control in the air).
    if (this.hurtTime > 0) {
      this.hurtTime -= dt;
    } else {
      const target = input.x * s.playerSpeed;
      const accel = (onGround ? 2600 : 1500) * dt;
      const vx = body.velocity.x;
      const next = vx < target ? Math.min(target, vx + accel) : Math.max(target, vx - accel);
      p.setVelocityX(Math.abs(input.x) < 0.01 ? vx * (onGround ? 0.82 : 0.97) : next);
    }
    if (input.x < -0.1) p.setFlipX(true);
    else if (input.x > 0.1) p.setFlipX(false);

    // Jump: coyote time + jump buffer + optional double jump. Height is exactly `jumpHeight` px.
    this.coyote = onGround ? COYOTE_TIME : this.coyote - dt;
    this.jumpBuffer = input.jumpPressed ? JUMP_BUFFER : this.jumpBuffer - dt;
    if (onGround) this.jumpsUsed = 0;
    const jumpSpeed = Math.sqrt(2 * s.gravity * s.jumpHeight);
    if (this.jumpBuffer > 0) {
      if (this.coyote > 0) {
        p.setVelocityY(-jumpSpeed);
        this.coyote = 0;
        this.jumpBuffer = 0;
        this.jumpsUsed = 1;
        play('jump');
        this.burst(p.x, p.y, 0xffffff, 3);
      } else if (s.doubleJump && this.jumpsUsed < 2) {
        p.setVelocityY(-jumpSpeed * 0.92);
        this.jumpBuffer = 0;
        this.jumpsUsed = 2;
        play('jump');
        this.burst(p.x, p.y - 8, 0xbfe9ff, 6);
      }
    }
    // Releasing the button early cuts the jump short (small hop vs. big jump).
    if (!input.jumpHeld && body.velocity.y < -jumpSpeed * 0.35)
      p.setVelocityY(body.velocity.y * 0.6);

    // Landing dust.
    if (onGround && !this.wasOnGround) this.burst(p.x, p.y - 2, 0xd9c7a0, 4);
    this.wasOnGround = onGround;

    // Remember the last safe ground (solid under both feet) as the respawn point.
    if (
      onGround &&
      this.level.groundBelow(p.x - 40, p.y, 6) &&
      this.level.groundBelow(p.x + 40, p.y, 6)
    ) {
      this.lastSafe = { x: p.x, y: p.y - 4 };
    }

    // The chosen hero: walk / jump frames when it has them, a little bounce otherwise.
    if (this.heroArt) {
      this.airTime = onGround ? 0 : this.airTime + dt;
      const moving = onGround && Math.abs(body.velocity.x) > 30;
      if (moving) this.walkClock += dt * (Math.abs(body.velocity.x) / 25);
      const { anim, index } = pickHeroFrame(ctx.hero, {
        moving,
        airborne: !onGround,
        vy: body.velocity.y,
        jumpSpeed: Math.sqrt(2 * s.gravity * s.jumpHeight),
        airTime: this.airTime,
        hurt: this.hurtTime > 0,
        hurtProgress: 1 - this.hurtTime / 0.3,
        clock: this.walkClock,
      });
      const frame = heroFrameKey(anim, index);
      if (p.texture.key !== frame && this.textures.exists(frame)) p.setTexture(frame);
      const bounce = moving && anim !== 'walk' ? 1 + Math.sin(this.walkClock * 2.4) * 0.05 : 1;
      p.setScale(this.heroScale, this.heroScale * bounce);
    }

    // Animation by swapping procedural frames.
    if (!this.heroArt) {
      let frame = 'hero_idle';
      if (!onGround) frame = 'hero_jump';
      else if (Math.abs(body.velocity.x) > 30) {
        this.walkClock += dt * (Math.abs(body.velocity.x) / 25);
        frame = Math.floor(this.walkClock) % 2 === 0 ? 'hero_walk1' : 'hero_walk2';
      }
      if (p.texture.key !== frame) p.setTexture(frame);
    }

    // Blink while invulnerable.
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    p.setAlpha(this.invulnerable > 0 && Math.floor(this.invulnerable * 12) % 2 === 0 ? 0.35 : 1);

    // Fell off the world.
    if (p.y > GAME_HEIGHT + 60) this.fellInPit();
  }

  updateEnemies(dt) {
    const s = ctx.settings;
    const frameIndex = Math.floor(this.time.now / 220) % 2;
    for (const group of [this.walkers, this.bats]) {
      for (const sprite of group.getChildren()) {
        const e = sprite.enemy;
        if (!e || !e.alive) continue;
        const body = sprite.body;
        if (e.type === 'bat') {
          e.phase += dt * 3;
          if (sprite.x < e.minX) e.dir = 1;
          if (sprite.x > e.maxX) e.dir = -1;
          sprite.setVelocity(e.dir * s.enemySpeed * 0.9, Math.cos(e.phase) * 50);
        } else {
          // Turn around at walls and at the edge of the platform they walk on.
          const ahead = sprite.x + e.dir * 22;
          const edge = !this.level.groundBelow(ahead, sprite.y, 14) && body.blocked.down;
          if (body.blocked.left) e.dir = 1;
          else if (body.blocked.right) e.dir = -1;
          else if (edge) e.dir = -e.dir;
          sprite.setVelocityX(e.dir * s.enemySpeed);
        }
        sprite.setFlipX(e.dir > 0);
        if (e.wobble)
          sprite.setAngle(wobbleAngle(this.time.now, e.phase, e.type === 'bat' ? 0.7 : 1));
        if (!e.art)
          sprite.setTexture(
            `${e.type === 'bat' ? 'bat' : 'walker'}_${frameIndex === 0 ? 'a' : 'b'}`,
          );
      }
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
    // Flag overlap (the flag is a static zone checked by hand, simpler than a second overlap callback).
    const pb = this.player.body;
    const fb = this.flagZone.body;
    const atFlag =
      pb.right > fb.left && pb.left < fb.right && pb.bottom > fb.top && pb.top < fb.bottom;
    if (atFlag) this.checkWin(true);
  }
}
