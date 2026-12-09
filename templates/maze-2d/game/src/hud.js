// Heads-up display, drawn in its own scene so camera zoom never scales it: the darkness of the
// maze (the torch light around the hero), score, gems, lives, timer, short toasts, a control hint
// and the win / game over card. It reads the running GameScene through ctx.scene.
import { ctx, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { LIGHT_SIZE } from './maze-textures.js';
import { t } from './strings.js';
import { isPreview, previewLabel } from '/vendor/gb-style.js';

/** Counter label: the word, or a symbol in a preview clip (those show no text). */
const label = (key) => previewLabel(key, t(key));

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export class HudScene extends Phaser.Scene {
  constructor() {
    super('Hud');
  }

  create() {
    ctx.hud = this;
    const base = {
      fontFamily: FONT,
      fontSize: '22px',
      fontStyle: 'bold',
      color: '#ffffff',
      stroke: '#2b2233',
      strokeThickness: 5,
    };
    const mk = (x, y, ox = 0, style = {}) =>
      this.add
        .text(x, y, '', { ...base, ...style })
        .setOrigin(ox, 0)
        .setDepth(100);
    this.left = mk(16, 12);
    this.right = mk(GAME_WIDTH - 16, 12, 1);
    this.center = mk(GAME_WIDTH / 2, 12, 0.5);
    this.toastText = mk(GAME_WIDTH / 2, 90, 0.5, { fontSize: '26px', align: 'center' }).setAlpha(0);
    this.hintText = mk(GAME_WIDTH / 2, GAME_HEIGHT - 36, 0.5, {
      fontSize: '16px',
      strokeThickness: 4,
    }).setAlpha(0);
    this.endObjects = [];
    // Darkness: a black layer under the counters with a hole of light around the hero.
    this.dark = this.add.renderTexture(0, 0, GAME_WIDTH, GAME_HEIGHT).setOrigin(0).setDepth(0);
    this.reset();
  }

  /** Draw the darkness of the maze (`darkness` on): only the torch light shows the corridors. */
  drawDarkness() {
    const g = ctx.scene;
    const s = ctx.settings;
    const on = !!s.darkness && g?.player && g.status === 'playing';
    this.dark.setVisible(!!on);
    if (!on) return;
    const cam = g.cameras.main;
    const view = cam.worldView;
    const x = (g.player.x - view.x) * cam.zoom;
    const y = (g.player.y - 14 - view.y) * cam.zoom;
    const scale = (Math.max(40, Number(s.lightRadius) || 140) * 2 * cam.zoom) / LIGHT_SIZE;
    this.dark.clear();
    this.dark.fill(0x05040a, 0.94);
    if (!this.lightStamp) this.lightStamp = this.make.image({ key: 'light', add: false });
    this.lightStamp.setTexture('light').setScale(scale);
    this.dark.erase(this.lightStamp, x, y);
    this.dark.render(); // Phaser 4 buffers the drawing commands of a render texture
  }

  /** Called whenever the game scene (re)starts. */
  reset() {
    for (const o of this.endObjects) o.destroy();
    this.endObjects = [];
    this.toastText?.setAlpha(0);
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.hint(t(touch ? 'hint.touch' : 'hint.keys'), 6000);
  }

  update() {
    const g = ctx.scene;
    if (!g || !g.level) return;
    const s = ctx.settings;
    this.drawDarkness();
    const lines = [];
    if (s.showScore) lines.push(`${label('hud.score')} ${g.score}`);
    if (s.collectCoins && g.totalGems > 0)
      lines.push(`${label('hud.gems')} ${g.gemsTaken}/${g.totalGems}`);
    this.left.setText(lines.join('\n').trim());
    this.right.setText(
      s.useLives ? `${label('hud.lives')} ${'❤'.repeat(Math.max(0, g.lives))}`.trim() : '',
    );
    this.center.setText(s.useTimer ? `${label('hud.time')} ${Math.ceil(g.timeLeft)}`.trim() : '');
    this.center.setColor(s.useTimer && g.timeLeft < 10 ? '#ff7a7a' : '#ffffff');
  }

  toast(text, hold = 1400) {
    if (isPreview()) return;
    this.toastText.setText(text).setAlpha(1);
    this.tweens.killTweensOf(this.toastText);
    this.tweens.add({ targets: this.toastText, alpha: 0, delay: hold, duration: 400 });
  }

  hint(text, hold = 5000) {
    if (isPreview()) return;
    this.hintText.setText(text).setAlpha(1);
    this.tweens.killTweensOf(this.hintText);
    this.tweens.add({ targets: this.hintText, alpha: 0, delay: hold, duration: 600 });
  }

  /** Win / game over card with a "play again" button (tap, Space or R also restarts). */
  showEnd(won, reasonKey) {
    if (isPreview()) return;
    const g = ctx.scene;
    const s = ctx.settings;
    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;
    const shade = this.add
      .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55)
      .setOrigin(0)
      .setDepth(200);
    const card = this.add
      .rectangle(cx, cy, 520, 280, 0xffffff)
      .setDepth(201)
      .setStrokeStyle(5, 0x2b2233);
    const title = this.add
      .text(cx, cy - 86, t(won ? 'end.winTitle' : 'end.loseTitle'), {
        fontFamily: FONT,
        fontSize: '36px',
        fontStyle: 'bold',
        color: won ? '#1f9d55' : '#d64545',
      })
      .setOrigin(0.5)
      .setDepth(202);
    const lines = [];
    if (!won && reasonKey) lines.push(t(reasonKey));
    if (s.showScore || won) {
      lines.push(
        s.useTimer && won
          ? t('end.summaryTime', { score: g.score, time: Math.ceil(g.timeLeft) })
          : t('end.summary', { score: g.score }),
      );
    }
    const body = this.add
      .text(cx, cy - 24, lines.join('\n'), {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#333333',
        align: 'center',
      })
      .setOrigin(0.5, 0)
      .setDepth(202);
    const button = this.add
      .rectangle(cx, cy + 85, 220, 64, 0xff7a3d)
      .setDepth(202)
      .setStrokeStyle(4, 0x2b2233)
      .setInteractive({ useHandCursor: true });
    const label = this.add
      .text(cx, cy + 85, t('end.restart'), {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(203);
    button.on('pointerdown', () => ctx.scene?.restart());
    this.endObjects = [shade, card, title, body, button, label];
    for (const o of this.endObjects) o.setAlpha(0);
    this.tweens.add({ targets: this.endObjects, alpha: 1, duration: 300 });
  }
}
