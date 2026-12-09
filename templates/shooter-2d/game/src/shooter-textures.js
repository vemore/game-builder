// Graphics of the shooter only (the others are those of the top-down adventure, textures.js and
// map-textures.js, kept identical): the shot of the hero, a glowing bolt in the hero's colour.
import { clear, mix, shade } from './draw.js';

/** A bolt pointing right (the scene turns it toward where it flies). */
function drawBullet(ctx, s, w, h) {
  const color = mix(s.heroColor, '#fff27a', 0.55);
  const pixel = s.visualStyle === 'pixel-art';
  if (pixel) {
    ctx.fillStyle = shade(color, -0.3);
    ctx.fillRect(2, h / 2 - 4, w - 6, 8);
    ctx.fillStyle = color;
    ctx.fillRect(6, h / 2 - 3, w - 10, 6);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(w - 10, h / 2 - 2, 4, 4);
    return;
  }
  // Soft glow, then the bolt with a white core.
  const glow = ctx.createRadialGradient(w - 8, h / 2, 1, w - 8, h / 2, h / 2);
  glow.addColorStop(0, 'rgba(255,255,255,0.9)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(w / 2 + 2, h / 2, w / 2 - 4, h / 4, 0, 0, Math.PI * 2);
  ctx.fill();
  if (s.visualStyle !== 'hand-drawn') {
    ctx.strokeStyle = shade(color, -0.45);
    ctx.lineWidth = s.visualStyle === 'cartoon' ? 2.5 : 1.5;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(w / 2 + 5, h / 2, w / 4, h / 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Create (first call) or redraw (later calls) the shooter textures, like buildTextures. */
export function buildShooterTextures(scene, s) {
  const add = (key, w, h, draw) => {
    const tex = scene.textures.exists(key)
      ? scene.textures.get(key)
      : scene.textures.createCanvas(key, w, h);
    clear(tex.context);
    draw(tex.context, w, h);
    tex.refresh();
    tex.setFilter(
      s.visualStyle === 'pixel-art'
        ? Phaser.Textures.FilterMode.NEAREST
        : Phaser.Textures.FilterMode.LINEAR,
    );
  };
  add('bullet', 26, 16, (c, w, h) => drawBullet(c, s, w, h));
}
