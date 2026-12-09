// The main scene: builds the maze, runs the hero, the monsters (they walk the corridors from tile
// to tile), the gems, the exit and the rules. Parameters come from ctx.settings (game.config.json
// values). Most of them are read every frame, so changing them in the studio takes effect
// immediately; structural ones restart the scene (see STRUCTURAL_KEYS in main.js).
import { ctx, TILE } from './context.js';
import { buildLevel } from './level.js';
import { distanceField, openNeighbours } from './paths.js';
import { buildTextures } from './textures.js';
import { buildMazeTextures } from './maze-textures.js';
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
/** Texture of each terrain kind; the floor (`ground`) is the floor layer itself. */
const TERRAIN_TEXTURES = {
  road: 'road',
  water: 'water',
  wall: 'wall',
  roof: 'roof',
  hedge: 'hedge',
  station: 'station',
};
/** Raised walls show their side when the floor is below them. */
const WALL_FACES = { wall: 'wallface', hedge: 'hedgeface' };
const HURT_TIME = 0.25; // seconds the hero is knocked back (no control)
const INVULNERABLE_TIME = 1.5; // seconds of blinking protection after a hit
const TOUCH_DIST = 20; // px between the hero and a monster that counts as a touch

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
    // Squashed picture of a monster, when the theme has one (unused here, kept for the AI).
    for (const [key, url] of Object.entries(ctx.artHurt)) this.load.image(`art_${key}_hurt`, url);
    // The hero chosen by the child (every animation frame).
    loadHeroTextures(this, ctx.hero);
  }

  create() {
    ctx.scene = this;
    const s = ctx.settings;
    this.cameras.main.fadeIn(250);
    applyPhaserStyle(this, s.visualStyle);
    const ground = this.groundColor();
    buildTextures(this, s, ground);
    buildMazeTextures(this, s, ground);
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
    this.walkClock = 0;
    this.facing = new Phaser.Math.Vector2(0, 1);
    this.exitOpen = null;
    this.heroTile = null;
    this.heroDist = null;

    // The outer ring of walls stops the hero: bounds are one tile inside the map.
    this.physics.world.setBounds(TILE, TILE, L.width - TILE * 2, L.height - TILE * 2);

    this.buildGround();
    this.buildGems();
    this.buildExit();
    this.buildPlayer();
    this.buildEnemies();

    this.physics.add.collider(this.player, this.solids);
    this.physics.add.overlap(this.player, this.gemGroup, (_p, gem) => this.collectGem(gem));

    const cam = this.cameras.main;
    cam.setBounds(0, 0, L.width, L.height);
    cam.setZoom(s.cameraZoom);
    cam.startFollow(this.player, true, 0.12, 0.12);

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
   * the ground colour parameter.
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

  /** Colour around the maze: the sea for islands, the dark sky in space, else the ground. */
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
    this.tiled = []; // every TileSprite with its texture key (refreshed in applyLive)
    this.waters = [];
    this.solids = this.physics.add.staticGroup();
    this.paintBackdrop();
    // The ground tile of the theme (sand for a desert), else the drawn floor of the layout.
    const tile = s.useLibraryArt && this.textures.exists('art_ground');
    const floorKey = tile ? 'art_ground' : 'grass';
    const floorScale = (ts) => {
      if (!tile) return ts;
      const side = this.textures.get('art_ground').getSourceImage().width || TILE;
      return ts.setTileScale(TILE / side, TILE / side); // one picture = one map cell
    };
    if (L.layout === 'islands') {
      // The sea under everything: the paths of the maze are laid on it by buildTerrain.
      this.waters.push(this.addTiled(0, 0, L.width, L.height, 'water').setDepth(-100));
    } else {
      floorScale(this.addTiled(0, 0, L.width, L.height, floorKey)).setDepth(-100);
    }
    this.buildTerrain(floorKey, floorScale);

    // Small decorations; every fourth one shows scenery of the theme (when it has some).
    const scenery = this.sceneryKeys();
    L.decor.forEach((d, i) => {
      if (scenery.length && i % 4 === 0) {
        const slot = scenery[(i / 4) % scenery.length];
        const img = this.anims.exists(`anim_${slot}`)
          ? this.add.sprite(d.x, d.y, `art_${slot}`).play(`anim_${slot}`)
          : this.add.image(d.x, d.y, `art_${slot}`);
        img.setOrigin(0.5, 1).setDepth(d.y);
        img.setScale(Math.min(26 / img.height, 30 / img.width));
      } else {
        this.add.image(d.x, d.y, `deco_${d.kind}`).setDepth(-90);
      }
    });

    // The walls: one solid zone per run of a row.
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
   * The walls and the floor of the paths, drawn as one tiled strip per run of a row. A wall shows
   * its side when the floor is below it; walls are sorted with the characters by their bottom edge.
   */
  buildTerrain(floorKey, floorScale) {
    const L = this.level;
    const keyOf = (c, r) => {
      const kind = L.terrain[r][c];
      if (kind === 'ground') return L.layout === 'islands' ? floorKey : null;
      if (kind === 'water') return null; // the sea layer (islands) is already there
      const face = WALL_FACES[kind];
      if (face) {
        const below = L.terrain[r + 1]?.[c];
        return below && below !== kind ? face : TERRAIN_TEXTURES[kind];
      }
      return TERRAIN_TEXTURES[kind] ?? null;
    };
    const raised = new Set(['wall', 'wallface', 'hedge', 'hedgeface', 'roof', 'station']);
    for (let r = 0; r < L.rows; r++) {
      let start = 0;
      let key = keyOf(0, r);
      for (let c = 1; c <= L.cols; c++) {
        const next = c < L.cols ? keyOf(c, r) : undefined;
        if (next === key) continue;
        if (key) {
          const ts = this.addTiled(start * TILE, r * TILE, (c - start) * TILE, TILE, key);
          if (key === floorKey) floorScale(ts);
          ts.setDepth(raised.has(key) ? (r + 1) * TILE - 1 : key === floorKey ? -99 : -96);
        }
        start = c;
        key = next;
      }
    }
  }

  /** What the maze is made of, for the test hook. */
  mapSummary() {
    const L = this.level;
    const count = {};
    for (const kind of L.terrain.flat()) count[kind] = (count[kind] ?? 0) + 1;
    return {
      layout: L.layout,
      wall: L.wallKind,
      cols: L.cols,
      rows: L.rows,
      cells: L.cellsX * L.cellsY,
      pathLength: L.pathLength,
      terrain: count,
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
    this.heroAngleOffset = ctx.hero?.facing === 'rotate-up' ? Math.PI / 2 : 0;
    this.player = this.physics.add
      .sprite(
        L.spawn.x,
        L.spawn.y + (this.heroRotates ? 0 : 10),
        this.heroArt ? first : 'hero_down_0',
      )
      .setOrigin(0.5, this.heroRotates ? 0.5 : 1);
    // The hero is a little smaller than in the adventure: the corridors are one tile wide.
    const size = 30;
    if (this.heroArt) {
      if (ctx.hero.pixelArt) {
        for (const { key } of heroTextures(ctx.hero)) {
          this.textures.get(key)?.setFilter?.(Phaser.Textures.FilterMode.NEAREST);
        }
      }
      this.heroScale = this.heroRotates
        ? size / Math.max(this.player.width, this.player.height)
        : size / this.player.height;
    } else {
      this.heroScale = size / this.player.height;
    }
    this.player.setScale(this.heroScale);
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
    this.playerShadow = this.add.image(0, 0, 'shadow').setDepth(-60).setScale(0.8);
  }

  /** Tile under a point. */
  tileAt(x, y) {
    return { c: Math.floor(x / TILE), r: Math.floor(y / TILE) };
  }

  /** The point at the centre of a tile. */
  tileCentre(c, r) {
    return { x: c * TILE + TILE / 2, y: r * TILE + TILE / 2 };
  }

  /** Monsters walk the corridors from tile to tile (no physics: they never get stuck in a wall). */
  buildEnemies() {
    this.enemies = [];
    const useArt = ctx.settings.useLibraryArt && this.textures.exists('art_enemy');
    for (const e of this.level.enemies) {
      const tile = this.tileAt(e.x, e.y);
      const centre = this.tileCentre(tile.c, tile.r);
      const sprite = this.add
        .sprite(centre.x, centre.y + 12, useArt ? 'art_enemy' : 'enemy_0')
        .setOrigin(0.5, 1);
      if (useArt) sprite.setScale(26 / Math.max(sprite.width, sprite.height));
      else sprite.setScale(0.85);
      const animated = useArt && this.anims.exists('anim_enemy');
      if (animated) sprite.play('anim_enemy');
      sprite.enemy = {
        art: useArt,
        // A lone picture rocks on its feet while it walks, so it does not slide like a sticker.
        wobble: useArt && !animated && !prefersReducedMotion(),
        phase: Math.random() * 6,
        c: tile.c,
        r: tile.r,
        target: { c: tile.c, r: tile.r },
        dir: { dc: 0, dr: 0 },
        chasing: false,
        x: centre.x,
        y: centre.y,
      };
      sprite.shadow = this.add.image(0, 0, 'shadow').setDepth(-60).setScale(0.8);
      this.enemies.push(sprite);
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
    if (this.gemsTaken === this.totalGems && this.totalGems > 0 && this.exitNeeded())
      ctx.hud?.toast(t('toast.goalOpen'));
    this.checkWin(false);
  }

  touchEnemy(sprite) {
    if (this.status !== 'playing' || this.invulnerable > 0) return;
    play('hurt');
    const away = new Phaser.Math.Vector2(this.player.x - sprite.x, this.player.y - sprite.y);
    if (away.lengthSq() < 0.01) away.set(0, 1);
    away.normalize().scale(240);
    this.player.setVelocity(away.x, away.y);
    this.hurtTime = HURT_TIME;
    this.invulnerable = INVULNERABLE_TIME;
    ctx.hud?.toast(t('toast.hurt'), 600);
    if (ctx.settings.useLives) {
      this.lives--;
      emit('lives', { value: this.lives });
      if (this.lives <= 0) this.endGame(false, 'end.loseLives');
    }
  }

  /** The exit is the goal when the rule asks for it, or when there are no gems to find. */
  exitNeeded() {
    const s = ctx.settings;
    return s.reachTheEnd || !(s.collectCoins && this.totalGems > 0);
  }

  checkWin(atExit) {
    if (this.status !== 'playing') return;
    const s = ctx.settings;
    const needGems = s.collectCoins && this.totalGems > 0;
    const gemsOk = !needGems || this.gemsTaken >= this.totalGems;
    if (this.exitNeeded()) {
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
    const ground = this.groundColor();
    buildTextures(this, s, ground); // redraws the same texture keys: sprites update in place
    buildMazeTextures(this, s, ground);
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

    // Movement: accelerate toward the wanted velocity.
    if (this.hurtTime > 0) {
      this.hurtTime -= dt;
    } else {
      const want = new Phaser.Math.Vector2(input.x, input.y);
      if (want.lengthSq() > 1) want.normalize();
      want.scale(s.playerSpeed);
      const step = 2400 * dt;
      const vx = p.body.velocity.x;
      const vy = p.body.velocity.y;
      const stopping = want.lengthSq() < 1;
      const friction = stopping ? step * 1.4 : step;
      let nx = vx + Phaser.Math.Clamp(want.x - vx, -friction, friction);
      let ny = vy + Phaser.Math.Clamp(want.y - vy, -friction, friction);
      // Corner help: pushing against a wall slides the hero toward the middle of the corridor,
      // so a turn into a narrow corridor never catches on its corner.
      const assist = this.cornerAssist(want);
      if (assist) {
        nx = assist.x;
        ny = assist.y;
      }
      p.setVelocity(nx, ny);
      if (!stopping) this.facing.set(want.x, want.y).normalize();
    }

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

    // Y-sort so the hero walks in front of or behind the walls; blink while invulnerable.
    p.setDepth(p.y);
    this.playerShadow.setPosition(p.x, p.y + (this.heroRotates ? 12 : -3));
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    p.setAlpha(this.invulnerable > 0 && Math.floor(this.invulnerable * 12) % 2 === 0 ? 0.35 : 1);

    // The monsters find their way with the distance to the hero's tile (recomputed on a new tile).
    const body = p.body;
    const tile = this.tileAt(body.center.x, body.center.y);
    if (!this.heroTile || tile.c !== this.heroTile.c || tile.r !== this.heroTile.r) {
      this.heroTile = tile;
      this.heroDist = distanceField(this.level.blocked, tile.c, tile.r);
    }
  }

  /**
   * When the hero pushes straight into a wall but a free corridor opens a little to one side,
   * slide toward that corridor: returns the velocity to use, or null.
   */
  cornerAssist(want) {
    const s = ctx.settings;
    if (want.lengthSq() < 1) return null;
    const horizontal = Math.abs(want.x) > Math.abs(want.y) * 2;
    const vertical = Math.abs(want.y) > Math.abs(want.x) * 2;
    if (!horizontal && !vertical) return null;
    const body = this.player.body;
    const blocked = this.level.blocked;
    const cx = body.center.x;
    const cy = body.center.y;
    const ahead = horizontal
      ? this.tileAt(cx + Math.sign(want.x) * (body.halfWidth + 4), cy)
      : this.tileAt(cx, cy + Math.sign(want.y) * (body.halfHeight + 4));
    const here = this.tileAt(cx, cy);
    // Only when the tile straight ahead of the hero's own tile is free but the body overlaps a wall.
    const straight = horizontal
      ? { c: here.c + Math.sign(want.x), r: here.r }
      : { c: here.c, r: here.r + Math.sign(want.y) };
    if (blocked[straight.r]?.[straight.c] !== false) return null;
    const edgeBlocked = horizontal
      ? [body.top + 1, body.bottom - 1].some(
          (y) => blocked[Math.floor(y / TILE)]?.[ahead.c] !== false,
        )
      : [body.left + 1, body.right - 1].some(
          (x) => blocked[ahead.r]?.[Math.floor(x / TILE)] !== false,
        );
    if (!edgeBlocked) return null;
    const centre = this.tileCentre(here.c, here.r);
    const speed = s.playerSpeed;
    if (horizontal) {
      const off = centre.y - cy;
      return {
        x: Math.sign(want.x) * speed * 0.5,
        y: Math.sign(off) * Math.min(speed, (600 * Math.abs(off)) / TILE + 60),
      };
    }
    const off = centre.x - cx;
    return {
      x: Math.sign(off) * Math.min(speed, (600 * Math.abs(off)) / TILE + 60),
      y: Math.sign(want.y) * speed * 0.5,
    };
  }

  /** Next tile of a monster: toward the hero when it is close enough, else on along its corridor. */
  nextTile(e) {
    const s = ctx.settings;
    const blocked = this.level.blocked;
    const options = openNeighbours(blocked, e.c, e.r);
    if (!options.length) return { c: e.c, r: e.r, dc: 0, dr: 0 };
    const dist = this.heroDist;
    const here = dist?.[e.r]?.[e.c] ?? -1;
    e.chasing = s.chaseRange > 0 && here >= 0 && here <= s.chaseRange;
    if (e.chasing) {
      let best = null;
      for (const n of options) {
        const d = dist[n.r][n.c];
        if (d >= 0 && (best === null || d < dist[best.r][best.c])) best = n;
      }
      if (best) return best;
    }
    // Wander: keep going straight, never turn back unless it is a dead end.
    const back = options.filter((n) => n.dc === -e.dir.dc && n.dr === -e.dir.dr);
    const forward = options.filter((n) => !(n.dc === -e.dir.dc && n.dr === -e.dir.dr));
    const straight = forward.find((n) => n.dc === e.dir.dc && n.dr === e.dir.dr);
    if (straight && Math.random() < 0.7) return straight;
    if (forward.length) return forward[Math.floor(Math.random() * forward.length)];
    return back[0] ?? options[0];
  }

  updateEnemies(dt) {
    const s = ctx.settings;
    const frame = Math.floor(this.time.now / 250) % 2;
    for (const sprite of this.enemies) {
      const e = sprite.enemy;
      const goal = this.tileCentre(e.target.c, e.target.r);
      const dx = goal.x - e.x;
      const dy = goal.y - e.y;
      const len = Math.hypot(dx, dy);
      const stepLen = s.enemySpeed * (e.chasing ? 1.15 : 0.8) * dt;
      if (len <= stepLen) {
        e.x = goal.x;
        e.y = goal.y;
        e.c = e.target.c;
        e.r = e.target.r;
        const next = this.nextTile(e);
        e.target = { c: next.c, r: next.r };
        e.dir = { dc: next.dc, dr: next.dr };
      } else {
        e.x += (dx / len) * stepLen;
        e.y += (dy / len) * stepLen;
      }
      sprite.setPosition(e.x, e.y + 12);
      sprite.setDepth(sprite.y);
      sprite.shadow.setPosition(sprite.x, sprite.y - 3);
      if (!e.art) {
        sprite.setTexture(`enemy_${frame}`);
        sprite.setTint(e.chasing ? 0xff9a9a : 0xffffff);
      }
      if (e.dir.dc) sprite.setFlipX(e.dir.dc < 0);
      if (e.wobble) sprite.setAngle(wobbleAngle(this.time.now, e.phase));
      const hx = this.player.body.center.x;
      const hy = this.player.body.center.y;
      if (Math.hypot(hx - e.x, hy - e.y) < TOUCH_DIST) this.touchEnemy(sprite);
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
    // The exit opens once every gem is collected (or right away when gems are not required).
    const open = !(s.collectCoins && this.totalGems > 0 && this.gemsTaken < this.totalGems);
    if (open !== this.exitOpen) {
      this.exitOpen = open;
      this.exitSprite.setTexture(open ? 'exit_open' : 'exit_closed');
    }
    const e = this.level.exit;
    const body = this.player.body;
    if (Math.hypot(body.center.x - e.x, body.center.y - e.y) < 22) this.checkWin(true);
  }
}
