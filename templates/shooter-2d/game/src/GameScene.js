// The main scene: builds the map (the same maps as the top-down adventure, shaped by the theme),
// runs the hero (move + shoot), the waves of monsters, the gems, the portal and the rules.
// Parameters come from ctx.settings (game.config.json values). Most of them are read every frame,
// so changing them in the studio takes effect immediately; structural ones restart the scene
// (see STRUCTURAL_KEYS in main.js).
import { ctx, TILE } from './context.js';
import { buildLevel } from './level.js';
import { buildTextures } from './textures.js';
import { buildShooterTextures } from './shooter-textures.js';
import { averageColor } from './palette.js';
import { shade } from './draw.js';
import { distanceField, stepToward } from './paths.js';
import { waveSize, pickSpawnTiles } from './waves.js';
import { emit } from '/vendor/gb-bridge.js';
import {
  aliasStillPicture,
  fitPickup,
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
/** Texture of each drawn terrain kind (GB-145); `ground` is the floor layer itself. */
const TERRAIN_TEXTURES = { road: 'road', water: 'water', deck: 'deck', wall: 'wall', roof: 'roof' };
/** Solid part (w x h px, at the feet) of each prop kind; theme pictures use `art`. */
const PROP_FEET = {
  tree: [18, 14],
  rock: [26, 18],
  palm: [16, 14],
  cactus: [18, 14],
  boulder: [26, 18],
  asteroid: [26, 18],
  crate: [26, 18],
  block: [28, 20],
  pillar: [22, 16],
  lamp: [12, 10],
  art: [22, 14],
};
/** Picture of the ring along the edge of the map, by `level.border`. */
const BORDER_SCALE = { tree: 0.8, boulder: 1, asteroid: 1, block: 0.95 };
const HURT_TIME = 0.25; // seconds the hero is knocked back (no control)
const INVULNERABLE_TIME = 1.3; // seconds of blinking protection after a hit
const AIM_RANGE = 380; // px: the auto aim picks the nearest monster closer than this
const BULLET_LIFE = 1.1; // seconds a shot flies before it fades
const WAVE_PAUSE = 1.6; // seconds between two waves
const SPAWN_TIME = 0.7; // seconds a monster takes to appear (it cannot hurt meanwhile)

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
    // Animated art of a theme (monster walking, gem spinning): played by gb-anim as `anim_<slot>`.
    for (const [key, anim] of Object.entries(ctx.artAnims))
      loadAnimation(this, anim, `anim_${key}`);
    // Squashed picture of a monster (hit), when the theme has one.
    for (const [key, url] of Object.entries(ctx.artHurt)) this.load.image(`art_${key}_hurt`, url);
    // The hero chosen by the child (every animation frame).
    loadHeroTextures(this, ctx.hero);
  }

  create() {
    ctx.scene = this;
    const s = ctx.settings;
    this.cameras.main.fadeIn(250);
    applyPhaserStyle(this, s.visualStyle);
    buildTextures(this, s, this.groundColor());
    buildShooterTextures(this, s);
    for (const [key, anim] of Object.entries(ctx.artAnims)) {
      if (stillIsFirstPicture(anim, ctx.artUrls[key])) aliasStillPicture(this, anim, `art_${key}`);
    }
    setSoundEnabled(s.sound);
    this.level = buildLevel(s);
    const L = this.level;

    // --- run state ---
    this.score = 0;
    this.gemsTaken = 0;
    this.lives = Math.round(s.livesCount);
    this.timeLeft = s.timeLimit;
    this.status = 'playing'; // 'playing' | 'won' | 'lost'
    this.invulnerable = 0;
    this.hurtTime = 0;
    this.fireCooldown = 0;
    this.walkClock = 0;
    this.facing = new Phaser.Math.Vector2(1, 0);
    this.exitOpen = null;
    this.wave = 0; // number of the current wave (1-based), 0 before the first one
    this.totalWaves = Math.max(1, Math.round(s.waveCount));
    this.wavePause = 0.8; // the first wave comes shortly after the start
    this.wavesDone = false;
    this.kills = 0;
    this.shots = 0;
    this.heroTile = null;
    this.heroDist = null;

    // The hero is stopped by the border ring: bounds are one tile inside the map.
    this.physics.world.setBounds(TILE, TILE, L.width - TILE * 2, L.height - TILE * 2);

    this.buildGround();
    this.buildProps();
    this.buildGems();
    this.buildExit();
    this.buildPlayer();
    this.enemies = this.physics.add.group();
    this.bullets = this.physics.add.group({ allowGravity: false });

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.collider(this.enemies, this.solids);
    this.physics.add.collider(this.bullets, this.solids, (b) => this.bulletHitsWall(b));
    this.physics.add.overlap(this.bullets, this.enemies, (b, e) => this.bulletHitsEnemy(b, e));
    this.physics.add.overlap(this.player, this.gemGroup, (_p, gem) => this.collectGem(gem));
    this.physics.add.overlap(this.player, this.enemies, (_p, e) => this.touchEnemy(e));

    const cam = this.cameras.main;
    cam.setBounds(0, 0, L.width, L.height);
    cam.setZoom(s.cameraZoom);
    cam.startFollow(this.player, true, 0.1, 0.1);

    if (this.scene.isActive('Hud')) ctx.hud?.reset();
    else this.scene.launch('Hud');
    emit('score', { value: 0 });
    if (s.useLives) emit('lives', { value: this.lives });
  }

  // --- world building (the map of the top-down adventure) -------------------------------------

  /** A top-left anchored TileSprite that applyLive() can refresh after its texture was redrawn. */
  addTiled(x, y, w, h, key) {
    const ts = this.add.tileSprite(x, y, w, h, key).setOrigin(0, 0);
    this.tiled.push({ ts, key });
    return ts;
  }

  /** Colour of the ground: the average of the theme's ground tile, else the ground parameter. */
  groundColor() {
    const s = ctx.settings;
    if (!(s.useLibraryArt && this.textures.exists('art_ground'))) return s.grassColor;
    try {
      const img = this.textures.get('art_ground').getSourceImage();
      const probe = document.createElement('canvas');
      probe.width = probe.height = 8;
      const c = probe.getContext('2d', { willReadFrequently: true });
      c.drawImage(img, 0, 0, 8, 8);
      return averageColor(c.getImageData(0, 0, 8, 8).data) ?? s.grassColor;
    } catch {
      return s.grassColor; // tainted or unreadable picture: keep the parameter colour
    }
  }

  /** Colour around the map: the sea for islands, the dark sky of space, else the ground. */
  backdropColor() {
    const s = ctx.settings;
    const layout = this.level?.layout;
    if (layout === 'islands') return s.waterColor;
    const tile = s.useLibraryArt && this.textures.exists('art_ground');
    if (layout === 'space' && !tile) return shade(s.grassColor, -0.55);
    return this.groundColor();
  }

  /** Camera background and the page bars (letterbox) in the colour of the ground. */
  paintBackdrop() {
    const ground = this.backdropColor();
    this.cameras.main.setBackgroundColor(ground);
    this.game.canvas.parentElement.style.background = ground;
  }

  buildGround() {
    const L = this.level;
    const s = ctx.settings;
    this.tiled = [];
    this.waters = [];
    this.solids = this.physics.add.staticGroup();
    this.paintBackdrop();
    const tile = s.useLibraryArt && this.textures.exists('art_ground');
    const floorKey = tile ? 'art_ground' : 'grass';
    const floorScale = (ts) => {
      if (!tile) return ts;
      const side = this.textures.get('art_ground').getSourceImage().width || TILE;
      return ts.setTileScale(TILE / side, TILE / side); // one picture = one map cell
    };
    if (L.layout === 'islands') {
      this.waters.push(this.addTiled(0, 0, L.width, L.height, 'water').setDepth(-100));
    } else {
      floorScale(this.addTiled(0, 0, L.width, L.height, floorKey)).setDepth(-100);
    }
    this.buildTerrain(floorKey, floorScale);
    this.buildBlocks();
    for (const d of L.dunes) {
      this.add
        .image(d.x, d.y, 'dune')
        .setOrigin(0, 1)
        .setScale((d.w * TILE) / 96, 1)
        .setDepth(-94);
    }
    const scenery = this.sceneryKeys();
    L.decor.forEach((d, i) => {
      if (scenery.length && i % 4 === 0) {
        const slot = scenery[(i / 4) % scenery.length];
        const img = this.sceneryPicture(d.x, d.y, slot);
        img.setOrigin(0.5, 1).setDepth(d.y);
        img.setScale(Math.min(30 / img.height, 36 / img.width));
      } else {
        this.add.image(d.x, d.y, `deco_${d.kind}`).setDepth(-90);
      }
    });
    for (const p of L.ponds) {
      const x = p.c * TILE;
      const y = p.r * TILE;
      this.addTiled(x - 6, y - 6, p.w * TILE + 12, p.h * TILE + 12, 'sand').setDepth(-80);
      this.waters.push(this.addTiled(x, y, p.w * TILE, p.h * TILE, 'water').setDepth(-79));
      this.add
        .rectangle(x, y, p.w * TILE, p.h * TILE)
        .setOrigin(0)
        .setStrokeStyle(3, 0x2b2233, 0.6)
        .setDepth(-78);
      this.solids.add(this.add.zone(x, y, p.w * TILE, p.h * TILE).setOrigin(0, 0));
    }
    for (const run of L.solid) {
      this.solids.add(
        this.add.zone(run.c * TILE, run.r * TILE, run.w * TILE, run.h * TILE).setOrigin(0, 0),
      );
    }
  }

  sceneryKeys() {
    const s = ctx.settings;
    return DECOR_SLOTS.filter((k) => s.useLibraryArt && this.textures.exists(`art_${k}`));
  }

  sceneryPicture(x, y, slot) {
    return this.anims.exists(`anim_${slot}`)
      ? this.add.sprite(x, y, `art_${slot}`).play(`anim_${slot}`)
      : this.add.image(x, y, `art_${slot}`);
  }

  /** Terrain other than the floor (GB-145), one tiled strip per run of a row. */
  buildTerrain(floorKey, floorScale) {
    const L = this.level;
    const keyOf = (c, r) => {
      const kind = L.terrain[r][c];
      if (kind === 'ground') return L.layout === 'islands' ? floorKey : null;
      if (kind === 'water') return null;
      if (kind === 'wall') {
        const below = L.terrain[r + 1]?.[c];
        return below && below !== 'wall' ? 'wallface' : 'wall';
      }
      return TERRAIN_TEXTURES[kind] ?? null;
    };
    for (let r = 0; r < L.rows; r++) {
      let start = 0;
      let key = keyOf(0, r);
      for (let c = 1; c <= L.cols; c++) {
        const next = c < L.cols ? keyOf(c, r) : undefined;
        if (next === key) continue;
        if (key) {
          const ts = this.addTiled(start * TILE, r * TILE, (c - start) * TILE, TILE, key);
          if (key === floorKey) floorScale(ts);
          const raised = key === 'wall' || key === 'wallface' || key === 'roof';
          ts.setDepth(raised ? (r + 1) * TILE - 1 : key === floorKey ? -99 : -96);
        }
        start = c;
        key = next;
      }
    }
  }

  /** Buildings of a city and space stations: a roof (or panels) and a front, solid. */
  buildBlocks() {
    for (const b of this.level.blocks) {
      const x = b.c * TILE;
      const y = b.r * TILE;
      const w = b.w * TILE;
      const h = b.h * TILE;
      const bottom = y + h;
      const top = this.addTiled(x, y, w, h, b.kind === 'station' ? 'station' : 'roof');
      top.setDepth(bottom - 1);
      if (b.kind === 'building') {
        this.addTiled(x, bottom - 14, w, 14, 'facade').setDepth(bottom - 1);
      }
      this.add
        .rectangle(x, y, w, h)
        .setOrigin(0)
        .setStrokeStyle(3, 0x2b2233, 0.7)
        .setDepth(bottom - 1);
      this.solids.add(this.add.zone(x, y, w, h).setOrigin(0, 0));
    }
  }

  buildProps() {
    const L = this.level;
    const ringKey = BORDER_SCALE[L.border] ? L.border : null;
    const edge = (c, r) => {
      const x = c * TILE + TILE / 2;
      const y = (r + 1) * TILE;
      this.add.image(x, y, ringKey).setOrigin(0.5, 1).setScale(BORDER_SCALE[ringKey]).setDepth(y);
    };
    if (ringKey) {
      for (let c = 0; c < L.cols; c++) {
        edge(c, 0);
        edge(c, L.rows - 1);
      }
      for (let r = 1; r < L.rows - 1; r++) {
        edge(0, r);
        edge(L.cols - 1, r);
      }
    }
    const scenery = this.sceneryKeys();
    for (const p of L.props) {
      const x = p.c * TILE + TILE / 2;
      const y = (p.r + 1) * TILE - 2;
      const art = p.art !== undefined && scenery.length ? scenery[p.art % scenery.length] : null;
      this.add
        .image(x, y - 1, 'shadow')
        .setScale(p.kind === 'tree' ? 1.1 : 1)
        .setAlpha(0.8)
        .setDepth(-70);
      if (art) {
        const img = this.sceneryPicture(x, y, art).setOrigin(0.5, 1).setDepth(y);
        img.setScale(Math.min(34 / img.height, 34 / img.width));
      } else {
        this.add.image(x, y, p.kind).setOrigin(0.5, 1).setDepth(y);
      }
      const [w, h] = PROP_FEET[art ? 'art' : p.kind] ?? PROP_FEET.art;
      this.solids.add(this.add.zone(x - w / 2, y - h, w, h).setOrigin(0, 0));
    }
  }

  /** What the map is made of, for the test hook (GB-145). */
  mapSummary() {
    const L = this.level;
    const count = (list, keyOf) => {
      const out = {};
      for (const item of list) out[keyOf(item)] = (out[keyOf(item)] ?? 0) + 1;
      return out;
    };
    return {
      layout: L.layout,
      border: L.border,
      terrain: count(L.terrain.flat(), (kind) => kind),
      blocks: count(L.blocks, (b) => b.kind),
      ponds: L.ponds.length,
    };
  }

  buildGems() {
    this.gemGroup = this.physics.add.group({ allowGravity: false, immovable: true });
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_gem');
    for (const g of this.level.gems) {
      const gem = this.physics.add.sprite(g.x, g.y, useArt ? 'art_gem' : 'gem').setDepth(g.y);
      if (useArt && this.anims.exists('anim_gem')) gem.play('anim_gem');
      if (useArt) fitPickup(this, gem, 22, 'anim_gem');
      this.gemGroup.add(gem);
      this.tweens.add({
        targets: gem,
        scale: gem.scale * 1.15,
        duration: 600 + Math.random() * 300,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
    }
    this.totalGems = this.level.gems.length;
  }

  /** The portal only shows up once the waves are beaten, when the rules ask to reach it. */
  buildExit() {
    const e = this.level.exit;
    this.exitSprite = this.add
      .image(e.x, e.y + 14, 'exit_closed')
      .setOrigin(0.5, 1)
      .setDepth(e.y)
      .setVisible(false);
  }

  fitBody(sprite, bw, bh) {
    const sx = sprite.scaleX || 1;
    const sy = sprite.scaleY || 1;
    sprite.body.setSize(bw / sx, bh / sy);
    sprite.body.setOffset((sprite.width - bw / sx) / 2, sprite.height - bh / sy);
  }

  buildPlayer() {
    const L = this.level;
    const first = heroFrameKey('idle', 0);
    this.heroArt = !!ctx.hero && this.textures.exists(first);
    this.heroRotates =
      this.heroArt && (ctx.hero.facing === 'rotate' || ctx.hero.facing === 'rotate-up');
    this.heroAngleOffset = ctx.hero?.facing === 'rotate-up' ? Math.PI / 2 : 0;
    this.player = this.physics.add
      .sprite(
        L.spawn.x,
        L.spawn.y + (this.heroRotates ? 4 : 14),
        this.heroArt ? first : 'hero_down_0',
      )
      .setOrigin(0.5, this.heroRotates ? 0.5 : 1);
    if (this.heroArt) {
      if (ctx.hero.pixelArt) {
        for (const { key } of heroTextures(ctx.hero)) {
          this.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
        }
      }
      this.heroScale = this.heroRotates
        ? 40 / Math.max(this.player.width, this.player.height)
        : 40 / this.player.height;
      this.player.setScale(this.heroScale);
    }
    this.fitBody(this.player, 16, 12);
    if (this.heroRotates) {
      const sx = this.player.scaleX;
      const sy = this.player.scaleY;
      this.player.body.setOffset(
        (this.player.width - 16 / sx) / 2,
        (this.player.height - 12 / sy) / 2,
      );
    }
    this.player.setCollideWorldBounds(true);
    this.playerShadow = this.add.image(0, 0, 'shadow').setDepth(-60);
  }

  // --- waves of monsters ----------------------------------------------------------------------

  /** Tile under a point. */
  tileAt(x, y) {
    return { c: Math.floor(x / TILE), r: Math.floor(y / TILE) };
  }

  startWave() {
    const s = ctx.settings;
    this.wave++;
    const count = waveSize(s.enemyCount, this.wave);
    const from = this.tileAt(this.player.body.center.x, this.player.body.center.y);
    const tiles = pickSpawnTiles(
      this.level.blocked,
      from,
      count,
      Math.random,
      Math.max(5, Math.round(6 / Math.max(0.5, s.cameraZoom) + 3)),
    );
    for (const tile of tiles) this.spawnEnemy(tile.c * TILE + TILE / 2, tile.r * TILE + TILE / 2);
    if (this.totalWaves > 1) {
      ctx.hud?.toast(t('toast.wave', { wave: this.wave, total: this.totalWaves }), 1200);
    }
    emit('wave', { value: this.wave });
  }

  spawnEnemy(x, y) {
    const s = ctx.settings;
    const useArt = s.useLibraryArt && this.textures.exists('art_enemy');
    const sprite = this.physics.add
      .sprite(x, y + 12, useArt ? 'art_enemy' : 'enemy_0')
      .setOrigin(0.5, 1);
    this.enemies.add(sprite);
    const size = useArt ? 32 / Math.max(sprite.width, sprite.height) : 1;
    sprite.setScale(size);
    const animated = useArt && this.anims.exists('anim_enemy');
    if (animated) sprite.play('anim_enemy');
    this.fitBody(sprite, 20, 16);
    sprite.setCollideWorldBounds(true);
    sprite.enemy = {
      alive: true,
      art: useArt,
      wobble: useArt && !animated && !prefersReducedMotion(),
      phase: Math.random() * 6,
      hp: Math.max(1, Math.round(s.enemyHealth)),
      spawning: SPAWN_TIME,
      stun: 0,
      scale: size,
    };
    sprite.shadow = this.add.image(0, 0, 'shadow').setDepth(-60);
    // Appear with a puff: grow from nothing.
    sprite.setScale(size * 0.1).setAlpha(0.4);
    this.tweens.add({ targets: sprite, scale: size, alpha: 1, duration: SPAWN_TIME * 1000 });
    this.burst(x, y, 0xffffff, 6);
  }

  enemiesAlive() {
    return this.enemies.getChildren().filter((e) => e.enemy?.alive).length;
  }

  // --- gameplay events ------------------------------------------------------------------------

  addScore(points) {
    this.score += points;
    emit('score', { value: this.score });
  }

  collectGem(gem) {
    if (!gem.active) return;
    gem.destroy();
    this.gemsTaken++;
    this.addScore(10);
    play('coin');
    this.burst(gem.x, gem.y, 0x4fe3ff, 8);
    this.floatText(gem.x, gem.y - 10, '+10', '#4fe3ff');
    this.checkWin(false);
  }

  touchEnemy(sprite) {
    const e = sprite.enemy;
    if (this.status !== 'playing' || !e?.alive || e.spawning > 0 || this.invulnerable > 0) return;
    // Targets (monsters switched off) never hurt.
    if (!ctx.settings.enemies) return;
    play('hurt');
    const away = new Phaser.Math.Vector2(this.player.x - sprite.x, this.player.y - sprite.y);
    if (away.lengthSq() < 0.01) away.set(0, 1);
    away.normalize().scale(300);
    this.player.setVelocity(away.x, away.y);
    e.stun = 0.6;
    this.hurtTime = HURT_TIME;
    this.invulnerable = INVULNERABLE_TIME;
    ctx.hud?.toast(t('toast.hurt'), 600);
    if (ctx.settings.useLives) {
      this.lives--;
      emit('lives', { value: this.lives });
      if (this.lives <= 0) this.endGame(false, 'end.loseLives');
    }
  }

  /** The nearest living monster within reach, for the auto aim. */
  nearestEnemy() {
    let best = null;
    let bestD = AIM_RANGE;
    for (const sprite of this.enemies.getChildren()) {
      if (!sprite.enemy?.alive || sprite.enemy.spawning > 0) continue;
      const d = Phaser.Math.Distance.Between(this.player.x, this.player.y, sprite.x, sprite.y);
      if (d < bestD) {
        best = sprite;
        bestD = d;
      }
    }
    return best;
  }

  /** Fire one shot: toward the nearest monster (auto aim) or where the hero looks. */
  shoot() {
    const s = ctx.settings;
    this.fireCooldown = 1 / Math.max(0.5, s.fireRate);
    const from = { x: this.player.x, y: this.player.y - (this.heroRotates ? 0 : 16) };
    const dir = new Phaser.Math.Vector2(this.facing.x, this.facing.y);
    const target = s.autoAim ? this.nearestEnemy() : null;
    if (target) {
      dir.set(target.x - from.x, target.y - 12 - from.y).normalize();
      this.facing.copy(dir);
    }
    const bullet = this.physics.add.image(from.x, from.y, 'bullet');
    this.bullets.add(bullet);
    bullet.setDepth(100000);
    bullet.body.setAllowGravity(false);
    bullet.body.setCircle(5, bullet.width / 2 - 5, bullet.height / 2 - 5);
    bullet.setRotation(Math.atan2(dir.y, dir.x));
    bullet.setVelocity(dir.x * s.bulletSpeed, dir.y * s.bulletSpeed);
    bullet.life = BULLET_LIFE;
    this.shots++;
    play('shoot');
  }

  bulletHitsWall(bullet) {
    if (!bullet.active) return;
    this.burst(bullet.x, bullet.y, 0xfff2a8, 3);
    bullet.destroy();
  }

  bulletHitsEnemy(bullet, sprite) {
    const e = sprite.enemy;
    if (!bullet.active || !e?.alive || e.spawning > 0) return;
    const push = new Phaser.Math.Vector2(bullet.body.velocity.x, bullet.body.velocity.y);
    bullet.destroy();
    e.hp--;
    if (e.hp <= 0) {
      this.killEnemy(sprite);
      return;
    }
    // Still standing: a flash and a little push back.
    play('hit');
    sprite.setTintFill(0xffffff);
    this.time.delayedCall(80, () => sprite.active && sprite.clearTint());
    if (push.lengthSq() > 0) push.normalize().scale(160);
    sprite.setVelocity(push.x, push.y);
    e.stun = 0.25;
  }

  killEnemy(sprite) {
    sprite.enemy.alive = false;
    sprite.body.enable = false;
    this.kills++;
    this.addScore(25);
    play('stomp');
    this.burst(sprite.x, sprite.y - 12, 0xc05cff, 10);
    this.floatText(sprite.x, sprite.y - 24, '+25', '#e9a6ff');
    sprite.shadow.destroy();
    const squashed = this.showSquashed(sprite);
    this.tweens.add({
      targets: sprite,
      ...(squashed ? {} : { scale: 0.1 }),
      alpha: 0,
      delay: squashed ? 150 : 0,
      duration: 180,
      onComplete: () => sprite.destroy(),
    });
  }

  showSquashed(sprite) {
    if (!sprite.enemy?.art || !this.textures.exists('art_enemy_hurt')) return false;
    sprite.anims.stop();
    sprite.setTexture('art_enemy_hurt');
    sprite.setAngle(0);
    return true;
  }

  /** The portal is the goal when the rule asks for it. */
  checkWin(atExit) {
    if (this.status !== 'playing' || !this.wavesDone) return;
    const s = ctx.settings;
    const needGems = s.collectCoins && this.totalGems > 0;
    const gemsOk = !needGems || this.gemsTaken >= this.totalGems;
    if (s.reachTheEnd) {
      if (atExit && gemsOk) this.endGame(true);
      else if (atExit && !gemsOk && this.time.now - (this.lastLockedToast ?? -9999) > 1500) {
        this.lastLockedToast = this.time.now;
        ctx.hud?.toast(t('toast.goalLocked'), 900);
      }
    } else if (gemsOk) {
      this.endGame(true);
    }
  }

  endGame(won, reasonKey) {
    if (this.status !== 'playing') return;
    this.status = won ? 'won' : 'lost';
    play(won ? 'win' : 'lose');
    emit(won ? 'win' : 'lose');
    this.player.setVelocity(0, 0);
    for (const e of this.enemies.getChildren()) e.body?.setVelocity(0, 0);
    ctx.hud?.showEnd(won, reasonKey);
  }

  restart() {
    this.scene.restart();
  }

  // --- effects --------------------------------------------------------------------------------

  burst(x, y, color, count = 6) {
    for (let i = 0; i < count; i++) {
      const p = this.add.rectangle(x, y, 5, 5, color).setDepth(100000);
      const a = Math.random() * Math.PI * 2;
      const d = 14 + Math.random() * 26;
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d - 6,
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
      .setDepth(100001);
    this.tweens.add({
      targets: label,
      y: y - 28,
      alpha: 0,
      duration: 650,
      onComplete: () => label.destroy(),
    });
  }

  // --- live parameter changes -----------------------------------------------------------------

  applyLive() {
    const s = ctx.settings;
    buildTextures(this, s, this.groundColor());
    buildShooterTextures(this, s);
    setSoundEnabled(s.sound);
    applyPhaserStyle(this, s.visualStyle);
    for (const { ts, key } of this.tiled) {
      ts.setTexture(key);
      ts.updateTileTexture?.();
    }
    this.paintBackdrop();
  }

  // --- main loop ------------------------------------------------------------------------------

  update(_time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const input = ctx.input.poll();
    if (ctx.input.consumeRestart()) return this.restart();

    const s = ctx.settings;
    this.cameras.main.setZoom(s.cameraZoom);
    for (const w of this.waters) w.tilePositionX += dt * 12;

    if (this.status !== 'playing') {
      if (input.jumpPressed && this.time.now - (this.endedAt ?? 0) > 400) this.restart();
      return;
    }

    this.updatePlayer(dt, input);
    this.updateBullets(dt);
    this.updateEnemies(dt);
    this.updateWaves(dt);
    this.updateRules(dt);
    if (this.status !== 'playing') this.endedAt = this.time.now;
  }

  updatePlayer(dt, input) {
    const s = ctx.settings;
    const p = this.player;

    if (this.hurtTime > 0) {
      this.hurtTime -= dt;
    } else {
      const want = new Phaser.Math.Vector2(input.x, input.y);
      if (want.lengthSq() > 1) want.normalize();
      want.scale(s.playerSpeed);
      const step = s.acceleration * dt;
      const vx = p.body.velocity.x;
      const vy = p.body.velocity.y;
      const stopping = want.lengthSq() < 1;
      const friction = stopping ? step * 1.4 : step;
      p.setVelocity(
        vx + Phaser.Math.Clamp(want.x - vx, -friction, friction),
        vy + Phaser.Math.Clamp(want.y - vy, -friction, friction),
      );
      if (!stopping) this.facing.set(want.x, want.y).normalize();
    }

    // Shoot while the button is held, at the rate of `fireRate`.
    this.fireCooldown -= dt;
    if ((input.jumpHeld || input.actionHeld) && this.fireCooldown <= 0 && this.hurtTime <= 0)
      this.shoot();

    const moving = p.body.velocity.lengthSq() > 400;
    this.walkClock += moving ? dt * 9 : 0;
    if (this.heroArt) {
      const { anim, index } = pickHeroFrame(ctx.hero, { moving, clock: this.walkClock });
      const frame = heroFrameKey(anim, index);
      if (p.texture.key !== frame && this.textures.exists(frame)) p.setTexture(frame);
      if (this.heroRotates) {
        p.setFlipX(false);
        p.setRotation(Math.atan2(this.facing.y, this.facing.x) + this.heroAngleOffset);
      } else {
        p.setFlipX(this.facing.x < -0.3);
        const bounce = moving && anim !== 'walk' ? 1 + Math.sin(this.walkClock * 1.3) * 0.06 : 1;
        p.setScale(this.heroScale, this.heroScale * bounce);
      }
    } else {
      const dir =
        Math.abs(this.facing.x) > Math.abs(this.facing.y)
          ? 'side'
          : this.facing.y < 0
            ? 'up'
            : 'down';
      const frame = `hero_${dir}_${moving ? Math.floor(this.walkClock) % 2 : 0}`;
      if (p.texture.key !== frame) p.setTexture(frame);
      p.setFlipX(dir === 'side' && this.facing.x < 0);
    }

    p.setDepth(p.y);
    this.playerShadow.setPosition(p.x, p.y + (this.heroRotates ? 14 : -3));
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    p.setAlpha(this.invulnerable > 0 && Math.floor(this.invulnerable * 12) % 2 === 0 ? 0.35 : 1);

    // The monsters find their way with the distance to the hero's tile (recomputed on a new tile).
    const tile = this.tileAt(p.body.center.x, p.body.center.y);
    if (!this.heroTile || tile.c !== this.heroTile.c || tile.r !== this.heroTile.r) {
      this.heroTile = tile;
      this.heroDist = distanceField(this.level.blocked, tile.c, tile.r);
    }
  }

  updateBullets(dt) {
    for (const b of this.bullets.getChildren()) {
      b.life -= dt;
      if (b.life <= 0) b.destroy();
      else if (b.life < 0.2) b.setAlpha(b.life / 0.2);
    }
  }

  updateEnemies(dt) {
    const s = ctx.settings;
    const frame = Math.floor(this.time.now / 250) % 2;
    for (const sprite of this.enemies.getChildren()) {
      const e = sprite.enemy;
      if (!e?.alive) continue;
      if (e.spawning > 0) {
        e.spawning -= dt;
        sprite.setVelocity(0, 0);
      } else if (e.stun > 0) {
        e.stun -= dt;
        sprite.setVelocity(sprite.body.velocity.x * 0.9, sprite.body.velocity.y * 0.9);
      } else if (!s.enemies) {
        // Targets stand still.
        sprite.setVelocity(0, 0);
      } else {
        // Follow the way to the hero, tile by tile (never stuck behind a wall); straight at
        // the hero when it stands close.
        const toHero = new Phaser.Math.Vector2(this.player.x - sprite.x, this.player.y - sprite.y);
        let goal = null;
        if (toHero.length() > TILE * 1.5 && this.heroDist) {
          const here = this.tileAt(sprite.body.center.x, sprite.body.center.y);
          const next = stepToward(this.heroDist, this.level.blocked, here.c, here.r);
          if (next) goal = { x: next.c * TILE + TILE / 2, y: next.r * TILE + TILE / 2 };
        }
        const dir = goal
          ? new Phaser.Math.Vector2(goal.x - sprite.body.center.x, goal.y - sprite.body.center.y)
          : toHero;
        if (dir.lengthSq() > 1) dir.normalize().scale(s.enemySpeed);
        sprite.setVelocity(dir.x, dir.y);
      }
      sprite.setDepth(sprite.y);
      sprite.shadow.setPosition(sprite.x, sprite.y - 3);
      if (!e.art) sprite.setTexture(`enemy_${s.enemies ? frame : 0}`);
      if (Math.abs(sprite.body.velocity.x) > 5) sprite.setFlipX(sprite.body.velocity.x < 0);
      if (e.wobble) {
        const moving = sprite.body.velocity.lengthSq() > 64;
        sprite.setAngle(moving ? wobbleAngle(this.time.now, e.phase) : sprite.angle * 0.8);
      }
    }
  }

  /** Next wave once the current one is beaten; after the last one, the goal of the rules. */
  updateWaves(dt) {
    if (this.wavesDone || this.enemiesAlive() > 0) return;
    if (this.wave >= this.totalWaves) {
      this.wavesDone = true;
      const s = ctx.settings;
      if (s.reachTheEnd) ctx.hud?.toast(t('toast.portal'), 1600);
      else if (s.collectCoins && this.gemsTaken < this.totalGems)
        ctx.hud?.toast(t('toast.goalLocked'), 1600);
      this.checkWin(false);
      return;
    }
    this.wavePause -= dt;
    if (this.wavePause <= 0) {
      this.wavePause = WAVE_PAUSE;
      this.startWave();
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
    if (!s.reachTheEnd || !this.wavesDone) return;
    // The portal shows up after the last wave and opens once every gem is collected.
    const open = !(s.collectCoins && this.totalGems > 0 && this.gemsTaken < this.totalGems);
    this.exitSprite.setVisible(true);
    if (open !== this.exitOpen) {
      this.exitOpen = open;
      this.exitSprite.setTexture(open ? 'exit_open' : 'exit_closed');
    }
    const e = this.level.exit;
    if (Math.hypot(this.player.x - e.x, this.player.y - 14 - e.y) < 24) this.checkWin(true);
  }
}
