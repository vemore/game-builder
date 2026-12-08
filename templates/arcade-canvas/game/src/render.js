// All canvas drawing. The `theme` parameter picks the look of bricks and background.
// Drawing happens in logical 800 x 600 units; main.js sets the scale transform.
import { W, H, PADDLE_Y, PADDLE_HEIGHT } from './constants.js';
import { t } from './strings.js';
import { heroImageFor } from '/vendor/gb-hero.js';
import { isPreview, previewLabel } from '/vendor/gb-style.js';

const CARTOON_OUTLINE = '#2b2233';

/** "Label : value", or "symbol value" in a preview clip (those show no words). */
const counter = (key, value) =>
  isPreview() ? `${previewLabel(key, '')} ${value}`.trim() : `${t(key)} : ${value}`;

/** Brick colours per row, for each theme. */
const PALETTES = {
  neon: ['#ff3b6b', '#ff9f1c', '#ffe14d', '#4dff88', '#3bc9ff', '#a45bff'],
  candy: ['#ff8fab', '#ffb870', '#ffe08a', '#a6e3a1', '#8fd3ff', '#c9a7ff'],
  retro: ['#d9382c', '#e8892b', '#e6d12a', '#3aa845', '#2a7fd1', '#7a45c2'],
  sketch: ['#e57373', '#ffb74d', '#fff176', '#81c784', '#64b5f6', '#ba68c8'],
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c + amount * 255)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function drawBackground(ctx, game) {
  const v = game.values;
  ctx.fillStyle = v.backgroundColor;
  ctx.fillRect(0, 0, W, H);
  if (game.images?.background) {
    ctx.globalAlpha = 0.5;
    ctx.drawImage(game.images.background, 0, 0, W, H);
    ctx.globalAlpha = 1;
  }
  ctx.save();
  if (v.theme === 'neon') {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  } else if (v.theme === 'candy') {
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    for (let x = 20; x < W; x += 60)
      for (let y = 20 + ((x / 60) % 2) * 30; y < H; y += 60) {
        ctx.beginPath();
        ctx.arc(x, y, 8, 0, Math.PI * 2);
        ctx.fill();
      }
  } else if (v.theme === 'retro') {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2); // scanlines
  } else {
    ctx.strokeStyle = 'rgba(70,100,160,0.22)'; // notebook paper lines
    for (let y = 30; y < H; y += 30) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBrick(ctx, brick, theme) {
  const palette = PALETTES[theme] ?? PALETTES.neon;
  const color = palette[brick.row % palette.length];
  const damaged = brick.hp < brick.maxHp;
  const { x, y, w, h } = brick;
  ctx.save();
  if (theme === 'neon') {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
    ctx.fillStyle = brick.flash ? '#ffffff' : color;
    roundRect(ctx, x, y, w, h, 4);
    ctx.fill();
  } else if (theme === 'candy') {
    ctx.fillStyle = brick.flash ? '#ffffff' : color;
    roundRect(ctx, x, y, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = CARTOON_OUTLINE;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    roundRect(ctx, x + 6, y + 3, w - 12, 5, 3);
    ctx.fill();
  } else if (theme === 'retro') {
    ctx.fillStyle = brick.flash ? '#ffffff' : color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), h);
    ctx.fillStyle = shade(color, 0.2);
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), 4);
    ctx.fillStyle = shade(color, -0.25);
    ctx.fillRect(Math.round(x), Math.round(y + h - 4), Math.round(w), 4);
  } else {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(brick.jitter * 0.01);
    ctx.fillStyle = brick.flash ? '#ffffff' : color;
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.rect(-w / 2 + brick.jitter * 0.4, -h / 2, w, h);
    ctx.fill();
    ctx.stroke();
  }
  // Tough bricks get a double outline, and a crack once hit.
  if (brick.maxHp > 1) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    const inset = theme === 'sketch' ? 0 : 3;
    if (theme === 'sketch') ctx.strokeRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
    else ctx.strokeRect(x + inset, y + inset, w - inset * 2, h - inset * 2);
  }
  if (damaged) {
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    const ox = theme === 'sketch' ? -w / 2 : x;
    const oy = theme === 'sketch' ? -h / 2 : y;
    ctx.moveTo(ox + w * 0.3, oy);
    ctx.lineTo(ox + w * 0.45, oy + h * 0.5);
    ctx.lineTo(ox + w * 0.38, oy + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPaddle(ctx, game) {
  const { x, w } = game.paddle;
  const color = game.values.paddleColor;
  ctx.save();
  if (game.values.theme === 'neon') {
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
  }
  ctx.fillStyle = color;
  const radius = game.values.theme === 'retro' ? 0 : PADDLE_HEIGHT / 2;
  roundRect(ctx, x - w / 2, PADDLE_Y, w, PADDLE_HEIGHT, radius);
  ctx.fill();
  if (game.values.theme === 'sketch') {
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  } else if (game.values.theme === 'candy') {
    ctx.strokeStyle = CARTOON_OUTLINE;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  if (game.wideTimer > 0) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(125,255,168,0.9)';
    ctx.fillRect(x - w / 2, PADDLE_Y + PADDLE_HEIGHT + 3, w * Math.min(1, game.wideTimer / 8), 3);
  }
  ctx.restore();
}

/** The hero chosen by the child stands on the paddle and walks with it. */
function drawHero(ctx, game) {
  const hero = game.hero;
  const images = game.images?.heroImages;
  if (!hero || !images) return;
  const view = (game.heroView ??= { lastX: game.paddle.x, clock: 0, dir: 1 });
  const dx = game.paddle.x - view.lastX;
  view.lastX = game.paddle.x;
  const moving = Math.abs(dx) > 0.3;
  if (moving) {
    view.dir = dx < 0 ? -1 : 1;
    view.clock += 0.2;
  }
  const img = heroImageFor(images, hero, { moving, clock: view.clock });
  if (!img) return;
  const height = 58;
  const width = (img.width / img.height) * height;
  const bounce = moving && !hero.frames.walk ? Math.sin(view.clock * 2.2) * 3 : 0;
  ctx.save();
  ctx.imageSmoothingEnabled = !hero.pixelArt;
  ctx.translate(game.paddle.x, PADDLE_Y + 2 - Math.abs(bounce));
  if (hero.facing === 'rotate' || hero.facing === 'rotate-up') {
    // A figure seen from above faces the bricks (a `rotate-up` ship already points up).
    ctx.translate(0, -height / 2);
    if (hero.facing === 'rotate') ctx.rotate(-Math.PI / 2);
    ctx.drawImage(img, -width / 2, -height / 2, width, height);
  } else {
    if (view.dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -width / 2, -height, width, height);
  }
  ctx.restore();
}

function drawBall(ctx, game) {
  const { x, y } = game.ball;
  const r = game.values.ballSize;
  const color = game.values.ballColor;
  game.trail.forEach((p, i) => {
    ctx.globalAlpha = (i / game.trail.length) * 0.35;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r * (i / game.trail.length), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.save();
  if (game.values.theme === 'neon') {
    ctx.shadowColor = color;
    ctx.shadowBlur = 14;
  }
  ctx.fillStyle = color;
  ctx.beginPath();
  if (game.values.theme === 'retro') ctx.rect(x - r, y - r, r * 2, r * 2);
  else ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (game.values.theme === 'sketch') {
    ctx.strokeStyle = '#2b2b2b';
    ctx.lineWidth = 2;
    ctx.stroke();
  } else if (game.values.theme === 'candy') {
    ctx.strokeStyle = CARTOON_OUTLINE;
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.restore();
}

function drawHazards(ctx, game) {
  for (const hz of game.hazards) {
    ctx.save();
    ctx.translate(hz.x, hz.y);
    ctx.rotate(hz.spin);
    ctx.fillStyle = '#ff4d4d';
    ctx.strokeStyle = '#7a0000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      // spiky ball
      const a = (i / 16) * Math.PI * 2;
      const rr = i % 2 === 0 ? hz.r + 6 : hz.r - 2;
      ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawPowerups(ctx, game) {
  for (const up of game.powerups) {
    ctx.save();
    ctx.fillStyle = '#7dffa8';
    ctx.strokeStyle = '#1b7a3d';
    ctx.lineWidth = 2;
    roundRect(ctx, up.x - 18, up.y - 9, 36, 18, 9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1b7a3d';
    ctx.fillRect(up.x - 9, up.y - 2, 18, 4);
    ctx.restore();
  }
}

function drawHud(ctx, game) {
  const v = game.values;
  ctx.save();
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  ctx.textAlign = 'left';
  if (v.showScore) ctx.fillText(counter('hud.score', game.score), 16, 28);
  ctx.textAlign = 'center';
  if (v.useTimer) {
    ctx.fillStyle = game.timeLeft <= 10 ? '#ff6b6b' : '#ffffff';
    ctx.fillText(counter('hud.time', Math.ceil(game.timeLeft)), W / 2, 28);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffffff';
  if (v.useLives)
    ctx.fillText(counter('hud.lives', '❤'.repeat(Math.max(0, game.lives))), W - 16, 28);
  ctx.restore();
}

function drawOverlay(ctx, game) {
  if (isPreview()) return; // the preview clips show no text
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (game.state === 'ready') {
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(t('hint.launch'), W / 2, PADDLE_Y - 60);
  } else if (game.state === 'won' || game.state === 'lost') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.fillText(game.endText, W / 2, H / 2 - 40);
    ctx.font = '26px system-ui, sans-serif';
    ctx.fillText(t('end.summary', { score: game.score }), W / 2, H / 2 + 10);
    ctx.fillStyle = '#ffd23a';
    ctx.fillText(t('end.restart'), W / 2, H / 2 + 60);
  }
  ctx.restore();
}

/** Draw one frame. */
export function render(ctx, game) {
  ctx.save();
  if (game.shake > 0 && game.values.screenShake) {
    ctx.translate(
      (Math.random() - 0.5) * 10 * game.shake * 2,
      (Math.random() - 0.5) * 10 * game.shake * 2,
    );
  }
  drawBackground(ctx, game);
  for (const b of game.bricks) if (b.alive) drawBrick(ctx, b, game.values.theme);
  drawHazards(ctx, game);
  drawPowerups(ctx, game);
  drawPaddle(ctx, game);
  drawHero(ctx, game);
  drawBall(ctx, game);
  for (const q of game.particles) {
    ctx.globalAlpha = Math.max(0, q.life * 1.5);
    ctx.fillStyle = q.color;
    ctx.fillRect(q.x - 2, q.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const f of isPreview() ? [] : game.floaters) {
    ctx.globalAlpha = Math.min(1, f.life);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawHud(ctx, game);
  drawOverlay(ctx, game);
}
