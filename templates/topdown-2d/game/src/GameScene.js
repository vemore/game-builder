// The main scene: builds the map, runs the hero (move + sword), enemies, gems, exit and rules.
// Parameters come from ctx.settings (game.config.json values). Most of them are read every frame,
// so changing them in the studio takes effect immediately; structural ones restart the scene
// (see STRUCTURAL_KEYS in main.js).
import { ctx, TILE } from './context.js';
import { buildLevel } from './level.js';
import { buildTextures } from './textures.js';
import { averageColor } from './palette.js';
import { shade } from './draw.js';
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
/** Size limits of a scenery picture, in map cells (longest side, GB-162). */
const MIN_SCENERY_CELLS = 0.75;
const MAX_SCENERY_CELLS = 2.5;
const ATTACK_COOLDOWN = 0.32; // seconds between two sword swings
const HURT_TIME = 0.25; // seconds the hero is knocked back (no control)
const INVULNERABLE_TIME = 1.3; // seconds of blinking protection after a hit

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
    buildTextures(this, s, this.groundColor());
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
    this.attackCooldown = 0;
    this.walkClock = 0;
    this.facing = new Phaser.Math.Vector2(0, 1);
    this.exitOpen = null;

    // The hero is stopped by the border ring: bounds are one tile inside the map.
    this.physics.world.setBounds(TILE, TILE, L.width - TILE * 2, L.height - TILE * 2);

    this.buildGround();
    this.buildProps();
    this.buildGems();
    this.buildExit();
    this.buildPlayer();
    this.buildEnemies();

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.collider(this.enemies, this.solids);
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

  // --- world building -------------------------------------------------------------------------

  /** A top-left anchored TileSprite that applyLive() can refresh after its texture was redrawn. */
  addTiled(x, y, w, h, key) {
    const ts = this.add.tileSprite(x, y, w, h, key).setOrigin(0, 0);
    this.tiled.push({ ts, key });
    return ts;
  }

  /**
   * Colour of the ground: the average of the theme's ground tile when the game walks on one, else
   * the grass colour parameter. The bars around the map, the camera background and the foliage of
   * the border bushes take it, so nothing clashes with the ground.
   */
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

  /**
   * Colour around the map: the sea for islands, the dark sky of the drawn space floor, else the
   * ground (GB-145).
   */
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
    this.tiled = []; // every TileSprite with its texture key (they keep a private copy, refreshed in applyLive)
    this.waters = [];
    this.solids = this.physics.add.staticGroup();
    this.paintBackdrop();
    // The ground tile of the theme (sand for a desert), else the drawn floor in the colour of the theme.
    const tile = s.useLibraryArt && this.textures.exists('art_ground');
    const floorKey = tile ? 'art_ground' : 'grass';
    const floorScale = (ts) => {
      if (!tile) return ts;
      const side = this.textures.get('art_ground').getSourceImage().width || TILE;
      return ts.setTileScale(TILE / side, TILE / side); // one picture = one map cell
    };
    if (L.layout === 'islands') {
      // The sea under everything; the land of the islands is laid on it by buildTerrain.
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
      // Every fourth flower spot shows scenery of the theme instead (when the theme has some).
      if (scenery.length && i % 4 === 0) {
        const slot = scenery[(i / 4) % scenery.length];
        const img = this.sceneryPicture(d.x, d.y, slot);
        img.setOrigin(0.5, 1).setDepth(d.y);
        img.setScale(this.sceneryScale(img, Math.min(30 / img.height, 36 / img.width)));
      } else {
        this.add.image(d.x, d.y, `deco_${d.kind}`).setDepth(-90);
      }
    });

    // Ponds: a sand border, the water itself and a physics zone covering the whole pond.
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
    // Solid terrain (the sea of the islands, walls): one zone per run of a row.
    for (const run of L.solid) {
      this.solids.add(
        this.add.zone(run.c * TILE, run.r * TILE, run.w * TILE, run.h * TILE).setOrigin(0, 0),
      );
    }
  }

  /** Art slots of the theme's scenery that loaded (empty when the library art is off). */
  sceneryKeys() {
    const s = ctx.settings;
    return DECOR_SLOTS.filter((k) => s.useLibraryArt && this.textures.exists(`art_${k}`));
  }

  /**
   * Scale of a scenery picture (GB-162). The ground tile of the theme tells how many pixels a map
   * cell has in the pack, so a picture of several tiles (a 3 x 3 tile house) keeps its size
   * against the others: `cells` of `TILE` pixels on its longest side, never more than
   * `MAX_SCENERY_CELLS` (it would hide the map) nor less than `MIN_SCENERY_CELLS`. Without a
   * ground tile, `fit` (the picture fitted into about one cell) is used.
   */
  sceneryScale(img, fit) {
    const s = ctx.settings;
    if (!s.useLibraryArt || !this.textures.exists('art_ground')) return fit;
    const side = this.textures.get('art_ground').getSourceImage().width;
    const longest = Math.max(img.width, img.height);
    if (!side || !longest) return fit;
    const cells = Math.min(MAX_SCENERY_CELLS, Math.max(MIN_SCENERY_CELLS, longest / side));
    return (cells * TILE) / longest;
  }

  /** A scenery picture of the theme (animated when the slot has an animation). */
  sceneryPicture(x, y, slot) {
    return this.anims.exists(`anim_${slot}`)
      ? this.add.sprite(x, y, `art_${slot}`).play(`anim_${slot}`)
      : this.add.image(x, y, `art_${slot}`);
  }

  /**
   * Terrain other than the floor (GB-145): roads, pontoons, walls, buildings along the edge and the
   * land of the islands, drawn as one tiled strip per run of a row. A wall shows its bricks when the
   * floor is below it; walls and roofs are sorted with the characters by their bottom edge.
   */
  buildTerrain(floorKey, floorScale) {
    const L = this.level;
    const keyOf = (c, r) => {
      const t = L.terrain[r][c];
      if (t === 'ground') return L.layout === 'islands' ? floorKey : null;
      if (t === 'water') return null; // the sea layer (islands) is already there
      if (t === 'wall') {
        const below = L.terrain[r + 1]?.[c];
        return below && below !== 'wall' ? 'wallface' : 'wall';
      }
      return TERRAIN_TEXTURES[t] ?? null;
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
    // Ring along the edge (visual only: the world bounds stop the hero): bushes in a meadow,
    // boulders in the desert, asteroids in space, blocks on open ground (GB-145).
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
    // Props: a solid zone covers their foot only, so the hero can walk "behind" the leaves.
    // Some show a scenery picture of the theme (barrels, chests, cacti...) when it has one.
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
      let shown = null;
      if (art) {
        shown = this.sceneryPicture(x, y, art).setOrigin(0.5, 1).setDepth(y);
        shown.setScale(this.sceneryScale(shown, Math.min(34 / shown.height, 34 / shown.width)));
      } else {
        this.add.image(x, y, p.kind).setOrigin(0.5, 1).setDepth(y);
      }
      let [w, h] = PROP_FEET[art ? 'art' : p.kind] ?? PROP_FEET.art;
      // A big picture (a house of several tiles) blocks more than its middle: most of its width, a low foot.
      if (shown) {
        w = Math.max(w, Math.round(shown.displayWidth * 0.8));
        h = Math.max(h, Math.min(30, Math.round(shown.displayHeight * 0.25)));
      }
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
    const scenery = this.sceneryKeys();
    return {
      layout: L.layout,
      border: L.border,
      terrain: count(L.terrain.flat(), (t) => t),
      props: count(L.props, (p) => (p.art !== undefined && scenery.length ? 'art' : p.kind)),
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

  buildExit() {
    const e = this.level.exit;
    this.exitSprite = this.add
      .image(e.x, e.y + 14, 'exit_closed')
      .setOrigin(0.5, 1)
      .setDepth(e.y);
  }

  /** Fit a dynamic body to a hitbox of bw x bh px (screen px) at the feet of an origin (0.5, 1) sprite. */
  fitBody(sprite, bw, bh) {
    const sx = sprite.scaleX || 1;
    const sy = sprite.scaleY || 1;
    sprite.body.setSize(bw / sx, bh / sy);
    sprite.body.setOffset((sprite.width - bw / sx) / 2, sprite.height - bh / sy);
  }

  buildPlayer() {
    const L = this.level;
    // The chosen hero is always used (it does not depend on the library art switch).
    const first = heroFrameKey('idle', 0);
    this.heroArt = !!ctx.hero && this.textures.exists(first);
    // A figure seen from above turns around its centre; the others stand on their feet.
    this.heroRotates =
      this.heroArt && (ctx.hero.facing === 'rotate' || ctx.hero.facing === 'rotate-up');
    // A `rotate-up` picture points up: its nose is a quarter turn behind the walking angle.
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

  buildEnemies() {
    this.enemies = this.physics.add.group();
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_enemy');
    for (const e of this.level.enemies) {
      const sprite = this.physics.add
        .sprite(e.x, e.y + 12, useArt ? 'art_enemy' : 'enemy_0')
        .setOrigin(0.5, 1);
      this.enemies.add(sprite);
      if (useArt) sprite.setScale(32 / Math.max(sprite.width, sprite.height));
      const animated = useArt && this.anims.exists('anim_enemy');
      if (animated) sprite.play('anim_enemy');
      this.fitBody(sprite, 18, 12);
      sprite.setCollideWorldBounds(true);
      sprite.enemy = {
        alive: true,
        art: useArt,
        // A lone picture rocks on its feet while it walks, so it does not slide like a sticker (GB-053).
        wobble: useArt && !animated && !prefersReducedMotion(),
        phase: Math.random() * 6,
        wander: new Phaser.Math.Vector2(0, 0),
        wanderTimer: Math.random() * 2,
        stun: 0,
        chasing: false,
      };
      sprite.shadow = this.add.image(0, 0, 'shadow').setDepth(-60);
    }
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
    if (ctx.settings.reachTheEnd && this.gemsTaken === this.totalGems && this.totalGems > 0)
      ctx.hud?.toast(t('toast.goalOpen'));
    this.checkWin(false);
  }

  touchEnemy(sprite) {
    if (this.status !== 'playing' || !sprite.enemy?.alive || this.invulnerable > 0) return;
    play('hurt');
    const away = new Phaser.Math.Vector2(this.player.x - sprite.x, this.player.y - sprite.y);
    if (away.lengthSq() < 0.01) away.set(0, 1);
    away.normalize().scale(300);
    this.player.setVelocity(away.x, away.y);
    sprite.enemy.stun = 0.5;
    this.hurtTime = HURT_TIME;
    this.invulnerable = INVULNERABLE_TIME;
    ctx.hud?.toast(t('toast.hurt'), 600);
    if (ctx.settings.useLives) {
      this.lives--;
      emit('lives', { value: this.lives });
      if (this.lives <= 0) this.endGame(false, 'end.loseLives');
    }
  }

  /** Swing the sword: hits every enemy in front of the hero, within `swordRange`. */
  attack() {
    const s = ctx.settings;
    this.attackCooldown = ATTACK_COOLDOWN;
    play('swing');
    const cx = this.player.x;
    const cy = this.player.y - 14;
    const angle = Math.atan2(this.facing.y, this.facing.x);
    const arc = this.add.graphics().setDepth(100000);
    arc.lineStyle(7, 0xffffff, 0.9);
    arc.beginPath();
    arc.arc(cx, cy, s.swordRange, angle - 0.9, angle + 0.9, false);
    arc.strokePath();
    this.tweens.add({ targets: arc, alpha: 0, duration: 160, onComplete: () => arc.destroy() });

    for (const sprite of this.enemies.getChildren()) {
      if (!sprite.enemy?.alive) continue;
      const dx = sprite.x - cx;
      const dy = sprite.y - 10 - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > s.swordRange + 14) continue;
      const dot = dist < 18 ? 1 : (dx * this.facing.x + dy * this.facing.y) / dist; // very close = always hit
      if (dot < 0.3) continue;
      this.killEnemy(sprite);
    }
  }

  killEnemy(sprite) {
    sprite.enemy.alive = false;
    sprite.body.enable = false;
    this.addScore(25);
    play('stomp');
    this.burst(sprite.x, sprite.y - 12, 0xc05cff, 10);
    this.floatText(sprite.x, sprite.y - 24, '+25', '#e9a6ff');
    sprite.shadow.destroy();
    // The squashed picture of the theme when there is one (GB-068), else the enemy shrinks.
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

  /** Swap an enemy to its squashed picture (`art_enemy_hurt`); false when the theme has none. */
  showSquashed(sprite) {
    if (!sprite.enemy?.art || !this.textures.exists('art_enemy_hurt')) return false;
    sprite.anims.stop();
    sprite.setTexture('art_enemy_hurt');
    sprite.setAngle(0);
    return true;
  }

  checkWin(atExit) {
    if (this.status !== 'playing') return;
    const s = ctx.settings;
    const needGems = s.collectCoins && this.totalGems > 0;
    const gemsOk = !needGems || this.gemsTaken >= this.totalGems;
    const needExit = s.reachTheEnd || !needGems;
    if (needExit) {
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
    ctx.hud?.showEnd(won, reasonKey);
  }

  restart() {
    this.scene.restart();
  }

  // --- effects --------------------------------------------------------------------------------

  /** Small particle burst made of tweened squares (no particle-system dependency). */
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

  /** Called by main.js after non-structural settings changed (colours, style, sound...). */
  applyLive() {
    const s = ctx.settings;
    buildTextures(this, s, this.groundColor()); // redraws the same texture keys: sprites update in place
    setSoundEnabled(s.sound);
    applyPhaserStyle(this, s.visualStyle);
    for (const { ts, key } of this.tiled) {
      ts.setTexture(key);
      ts.updateTileTexture?.(); // Canvas renderer keeps a private copy of the tile
    }
    this.paintBackdrop();
  }

  // --- main loop ------------------------------------------------------------------------------

  update(_time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    const input = ctx.input.poll();
    if (ctx.input.consumeRestart()) return this.restart();

    const s = ctx.settings;
    this.cameras.main.setZoom(s.cameraZoom); // live "zoom" slider
    for (const w of this.waters) w.tilePositionX += dt * 12; // gentle water flow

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

    // Movement: accelerate toward the wanted velocity (low acceleration = slippery, like ice).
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
      const nx = vx + Phaser.Math.Clamp(want.x - vx, -friction, friction);
      const ny = vy + Phaser.Math.Clamp(want.y - vy, -friction, friction);
      p.setVelocity(nx, ny);
      if (!stopping) {
        this.facing.set(want.x, want.y).normalize();
      }
    }

    // Sword.
    this.attackCooldown -= dt;
    if (
      (input.jumpPressed || input.actionPressed) &&
      this.attackCooldown <= 0 &&
      this.hurtTime <= 0
    )
      this.attack();

    // Sprite frame: direction + walk cycle.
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

    // Y-sort so the hero walks in front of or behind trees; blink while invulnerable.
    p.setDepth(p.y);
    this.playerShadow.setPosition(p.x, p.y + (this.heroRotates ? 14 : -3));
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    p.setAlpha(this.invulnerable > 0 && Math.floor(this.invulnerable * 12) % 2 === 0 ? 0.35 : 1);
  }

  updateEnemies(dt) {
    const s = ctx.settings;
    const frame = Math.floor(this.time.now / 250) % 2;
    for (const sprite of this.enemies.getChildren()) {
      const e = sprite.enemy;
      if (!e?.alive) continue;
      const toPlayer = new Phaser.Math.Vector2(this.player.x - sprite.x, this.player.y - sprite.y);
      const dist = toPlayer.length();
      e.chasing = s.chaseRange > 0 && dist < s.chaseRange && this.status === 'playing';
      if (e.stun > 0) {
        e.stun -= dt;
        sprite.setVelocity(sprite.body.velocity.x * 0.9, sprite.body.velocity.y * 0.9);
      } else if (e.chasing) {
        toPlayer.normalize().scale(s.enemySpeed);
        sprite.setVelocity(toPlayer.x, toPlayer.y);
      } else {
        // Wander: pick a new random direction (or a pause) every 1 to 2.5 seconds.
        e.wanderTimer -= dt;
        if (e.wanderTimer <= 0) {
          e.wanderTimer = 1 + Math.random() * 1.5;
          if (Math.random() < 0.25) e.wander.set(0, 0);
          else e.wander.setToPolar(Math.random() * Math.PI * 2, s.enemySpeed * 0.5);
        }
        sprite.setVelocity(e.wander.x, e.wander.y);
      }
      sprite.setDepth(sprite.y);
      sprite.shadow.setPosition(sprite.x, sprite.y - 3);
      if (!e.art) {
        sprite.setTexture(`enemy_${frame}`);
        sprite.setTint(e.chasing ? 0xff9a9a : 0xffffff);
      }
      if (Math.abs(sprite.body.velocity.x) > 5) sprite.setFlipX(sprite.body.velocity.x < 0);
      if (e.wobble) {
        const moving = sprite.body.velocity.lengthSq() > 64;
        sprite.setAngle(moving ? wobbleAngle(this.time.now, e.phase) : sprite.angle * 0.8);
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
    // The portal opens once every gem is collected (or right away when gems are not required).
    const open = !(s.collectCoins && this.totalGems > 0 && this.gemsTaken < this.totalGems);
    if (open !== this.exitOpen) {
      this.exitOpen = open;
      this.exitSprite.setTexture(open ? 'exit_open' : 'exit_closed');
    }
    const e = this.level.exit;
    if (Math.hypot(this.player.x - e.x, this.player.y - 14 - e.y) < 24) this.checkWin(true);
  }
}
