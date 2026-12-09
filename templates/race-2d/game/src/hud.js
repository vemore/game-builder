// Heads-up display, drawn in its own scene so the style filters never touch it: score, coins,
// lives, timer, the place in the race, a bar showing how far each kart has gone, the countdown,
// short toasts, a control hint and the win / game over card. It reads the running GameScene
// through ctx.scene.
import { ctx, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { t } from './strings.js';
import { RIVAL_COLORS } from './textures.js';
import { hexToInt } from './draw.js';
import { isPreview, previewLabel } from '/vendor/gb-style.js';

/** Counter label: the word, or a symbol in a preview clip (those show no text). */
const label = (key) => previewLabel(key, t(key));

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
const BAR_W = 360;
const BAR_Y = 56;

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
    this.countText = mk(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 60, 0.5, {
      fontSize: '72px',
      strokeThickness: 8,
    }).setAlpha(0);
    this.toastText = mk(GAME_WIDTH / 2, 100, 0.5, { fontSize: '26px', align: 'center' }).setAlpha(
      0,
    );
    this.hintText = mk(GAME_WIDTH / 2, GAME_HEIGHT - 36, 0.5, {
      fontSize: '16px',
      strokeThickness: 4,
    }).setAlpha(0);
    this.bar = this.add.graphics().setDepth(99);
    this.endObjects = [];
    this.reset();
  }

  /** Called whenever the game scene (re)starts. */
  reset() {
    for (const o of this.endObjects) o.destroy();
    this.endObjects = [];
    this.toastText?.setAlpha(0);
    this.countText?.setAlpha(0);
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    this.hint(t(touch ? 'hint.touch' : 'hint.keys'), 6000);
  }

  update() {
    const g = ctx.scene;
    if (!g || !g.track) return;
    const s = ctx.settings;
    const lines = [];
    if (s.showScore) lines.push(`${label('hud.score')} ${g.score}`);
    if (s.collectCoins && g.totalCoins > 0)
      lines.push(`${label('hud.coins')} ${g.coinsTaken}/${g.totalCoins}`);
    this.left.setText(lines.join('\n').trim());
    const right = [];
    if (s.useLives) right.push(`${label('hud.lives')} ${'❤'.repeat(Math.max(0, g.lives))}`.trim());
    if (g.rivals.length)
      right.push(
        `${previewLabel('hud.place', t('hud.place'))} ${g.place}/${g.rivals.length + 1}`.trim(),
      );
    this.right.setText(right.join('\n'));
    this.center.setText(s.useTimer ? `${label('hud.time')} ${Math.ceil(g.timeLeft)}`.trim() : '');
    this.center.setColor(s.useTimer && g.timeLeft < 10 ? '#ff7a7a' : '#ffffff');
    this.drawBar(g);
  }

  /** The race seen as a line: the start, the finish flag, a dot for each kart. */
  drawBar(g) {
    const T = g.track;
    const x0 = GAME_WIDTH / 2 - BAR_W / 2;
    const at = (x) =>
      x0 + (BAR_W * Math.min(1, Math.max(0, x - T.startX))) / (T.finishX - T.startX);
    const b = this.bar;
    b.clear();
    b.fillStyle(0x2b2233, 0.55);
    b.fillRoundedRect(x0 - 8, BAR_Y - 7, BAR_W + 16, 14, 7);
    b.fillStyle(0xffffff, 0.9);
    b.fillRect(x0, BAR_Y - 2, BAR_W, 4);
    // Checkered finish.
    for (let i = 0; i < 4; i++) {
      b.fillStyle(i % 2 ? 0x2b2233 : 0xffffff, 1);
      b.fillRect(x0 + BAR_W - 2, BAR_Y - 8 + i * 4, 4, 4);
    }
    g.rivals.forEach((r, i) => {
      b.fillStyle(hexToInt(RIVAL_COLORS[i % RIVAL_COLORS.length]), 1);
      b.fillCircle(at(r.car.x), BAR_Y, 6);
    });
    b.lineStyle(3, 0x2b2233, 1);
    b.fillStyle(hexToInt(ctx.settings.heroColor), 1);
    b.fillCircle(at(g.player.car.x), BAR_Y, 8);
    b.strokeCircle(at(g.player.car.x), BAR_Y, 8);
  }

  /** "3", "2", "1", "Go!" in the middle of the screen. */
  showCount(text) {
    if (isPreview()) return;
    this.countText.setText(text).setAlpha(1).setScale(1.3);
    this.tweens.killTweensOf(this.countText);
    this.tweens.add({ targets: this.countText, scale: 1, duration: 250, ease: 'Back.easeOut' });
    this.tweens.add({ targets: this.countText, alpha: 0, delay: 600, duration: 300 });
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
      .rectangle(cx, cy, 540, 290, 0xffffff)
      .setDepth(201)
      .setStrokeStyle(5, 0x2b2233);
    const title = this.add
      .text(cx, cy - 92, t(won ? 'end.winTitle' : 'end.loseTitle'), {
        fontFamily: FONT,
        fontSize: '32px',
        fontStyle: 'bold',
        color: won ? '#1f9d55' : '#d64545',
      })
      .setOrigin(0.5)
      .setDepth(202);
    const lines = [];
    if (!won && reasonKey) lines.push(t(reasonKey));
    if (won) lines.push(t('end.raceTime', { time: g.raceTime.toFixed(1) }));
    if (s.showScore || won) {
      lines.push(
        s.useTimer && won
          ? t('end.summaryTime', { score: g.score, time: Math.ceil(g.timeLeft) })
          : t('end.summary', { score: g.score }),
      );
    }
    const body = this.add
      .text(cx, cy - 40, lines.join('\n'), {
        fontFamily: FONT,
        fontSize: '22px',
        color: '#333333',
        align: 'center',
      })
      .setOrigin(0.5, 0)
      .setDepth(202);
    const button = this.add
      .rectangle(cx, cy + 92, 220, 64, 0xff7a3d)
      .setDepth(202)
      .setStrokeStyle(4, 0x2b2233)
      .setInteractive({ useHandCursor: true });
    const buttonLabel = this.add
      .text(cx, cy + 92, t('end.restart'), {
        fontFamily: FONT,
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5)
      .setDepth(203);
    button.on('pointerdown', () => ctx.scene?.restart());
    this.endObjects = [shade, card, title, body, button, buttonLabel];
    for (const o of this.endObjects) o.setAlpha(0);
    this.tweens.add({ targets: this.endObjects, alpha: 1, duration: 300 });
  }
}
