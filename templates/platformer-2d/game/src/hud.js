// Heads-up display drawn inside the Phaser scene (fixed to the camera): score, coins, lives, timer,
// short toasts, a control hint and the win / game over card.
import { ctx, GAME_WIDTH, GAME_HEIGHT } from './context.js';
import { t } from './strings.js';

const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export function createHud(scene) {
  const base = {
    fontFamily: FONT,
    fontSize: '22px',
    fontStyle: 'bold',
    color: '#ffffff',
    stroke: '#2b2233',
    strokeThickness: 5,
  };
  const mk = (x, y, ox = 0, style = {}) =>
    scene.add
      .text(x, y, '', { ...base, ...style })
      .setOrigin(ox, 0)
      .setScrollFactor(0)
      .setDepth(100);

  const left = mk(16, 12);
  const right = mk(GAME_WIDTH - 16, 12, 1);
  const center = mk(GAME_WIDTH / 2, 12, 0.5);
  const toastText = mk(GAME_WIDTH / 2, 90, 0.5, { fontSize: '26px', align: 'center' }).setAlpha(0);
  const hintText = mk(GAME_WIDTH / 2, GAME_HEIGHT - 36, 0.5, {
    fontSize: '16px',
    strokeThickness: 4,
  }).setAlpha(0);

  let toastTween = null;
  const fade = (target, hold) => {
    toastTween?.stop();
    target.setAlpha(1);
    toastTween = scene.tweens.add({ targets: target, alpha: 0, delay: hold, duration: 400 });
  };

  let end = null;

  return {
    /** Refresh the counters (cheap: Phaser only re-renders text when it changes). */
    update(sc) {
      const s = ctx.settings;
      const lines = [];
      if (s.showScore) lines.push(`${t('hud.score')} ${sc.score}`);
      if (s.collectCoins && sc.totalCoins > 0)
        lines.push(`${t('hud.coins')} ${sc.coinsTaken}/${sc.totalCoins}`);
      left.setText(lines.join('\n'));
      right.setText(s.useLives ? `${t('hud.lives')} ${'❤'.repeat(Math.max(0, sc.lives))}` : '');
      center.setText(s.useTimer ? `${t('hud.time')} ${Math.ceil(sc.timeLeft)}` : '');
      center.setColor(s.useTimer && sc.timeLeft < 10 ? '#ff7a7a' : '#ffffff');
    },
    toast(text, hold = 1400) {
      toastText.setText(text);
      fade(toastText, hold);
    },
    hint(text, hold = 5000) {
      hintText.setText(text);
      hintText.setAlpha(1);
      scene.tweens.add({ targets: hintText, alpha: 0, delay: hold, duration: 600 });
    },
    /** Win / game over card with a "play again" button (tap, Space or R also restarts). */
    showEnd(won, reasonKey) {
      const s = ctx.settings;
      const shade = scene.add
        .rectangle(0, 0, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55)
        .setOrigin(0)
        .setScrollFactor(0)
        .setDepth(200);
      const card = scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, 520, 280, 0xffffff)
        .setScrollFactor(0)
        .setDepth(201)
        .setStrokeStyle(5, 0x2b2233);
      const title = scene.add
        .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 86, t(won ? 'end.winTitle' : 'end.loseTitle'), {
          fontFamily: FONT,
          fontSize: '36px',
          fontStyle: 'bold',
          color: won ? '#1f9d55' : '#d64545',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(202);
      const lines = [];
      if (!won && reasonKey) lines.push(t(reasonKey));
      if (s.showScore || won) {
        lines.push(
          s.useTimer && won
            ? t('end.summaryTime', { score: scene.score, time: Math.ceil(scene.timeLeft) })
            : t('end.summary', { score: scene.score }),
        );
      }
      const body = scene.add
        .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 - 24, lines.join('\n'), {
          fontFamily: FONT,
          fontSize: '22px',
          color: '#333333',
          align: 'center',
        })
        .setOrigin(0.5, 0)
        .setScrollFactor(0)
        .setDepth(202);
      const button = scene.add
        .rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 85, 220, 64, 0xff7a3d)
        .setScrollFactor(0)
        .setDepth(202)
        .setStrokeStyle(4, 0x2b2233)
        .setInteractive({ useHandCursor: true });
      const label = scene.add
        .text(GAME_WIDTH / 2, GAME_HEIGHT / 2 + 85, t('end.restart'), {
          fontFamily: FONT,
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5)
        .setScrollFactor(0)
        .setDepth(203);
      button.on('pointerdown', () => scene.restart());
      end = [shade, card, title, body, button, label];
      for (const o of end) o.setAlpha(0);
      scene.tweens.add({ targets: end, alpha: 1, duration: 300 });
    },
  };
}
