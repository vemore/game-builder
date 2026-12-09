import {
  themePalette,
  type ThemeChoice,
  type ThemeLayout,
  type ThemePreview,
  type ThemeSprite,
} from '@game-builder/shared';
import { useEffect, useRef, useState } from 'react';
import { cutSheet, type SheetRect } from '../utils/sheet-cut';
import { usePrefersReducedMotion } from './PreviewMedia';

/** Canvas size (16:9, drawn at this size and scaled by CSS). */
export const SCENE_WIDTH = 320;
export const SCENE_HEIGHT = 180;
/** One walk across the scene takes this long, then it starts again. */
export const SCENE_LOOP_MS = 4000;
const TILE = 36;
/** Floor colour of a theme that has no palette. */
const DEFAULT_FLOOR = '#9bd36b';
const ACTOR_H = 58;
const EXTRA_H = 40;
const DECOR_H = 34;
/** Pictures of a 3D theme change this often. */
const PICTURE_MS = 1800;

const urlOf = (path: string) => `/assets/${path.split('/').map(encodeURIComponent).join('/')}`;

/** Every picture a scene needs (loaded once each). */
export function scenePictures(preview: ThemePreview): string[] {
  const paths = new Set<string>();
  if (preview.background) paths.add(preview.background);
  for (const p of preview.ground) paths.add(p);
  for (const sprite of [preview.actor, preview.enemy, ...preview.items, ...preview.decor]) {
    for (const f of sprite?.frames ?? []) paths.add(f);
  }
  for (const p of preview.pictures) paths.add(p);
  return [...paths];
}

/** Frame of a sprite shown `timeMs` after the start (always the first one when `still`). */
export function spriteFrame(sprite: ThemeSprite, timeMs: number, still: boolean): string {
  if (still || sprite.frames.length === 1) return sprite.frames[0]!;
  const index = Math.floor((timeMs / 1000) * sprite.fps) % sprite.frames.length;
  return sprite.frames[index]!;
}

/** What to draw for one frame of a sprite: a picture, or a rectangle of a sheet (GB-064). */
export interface FrameSource {
  path: string;
  rect?: SheetRect | undefined;
  keyColor?: string | undefined;
}

/** The frame of a sprite shown `timeMs` after the start, with its rectangle when it has one. */
export function spriteSource(sprite: ThemeSprite, timeMs: number, still: boolean): FrameSource {
  const index =
    still || sprite.frames.length === 1
      ? 0
      : Math.floor((timeMs / 1000) * sprite.fps) % sprite.frames.length;
  const rect = sprite.rects?.[index];
  return {
    path: sprite.frames[index]!,
    ...(rect ? { rect, keyColor: sprite.keyColor } : {}),
  };
}

type Images = ReadonlyMap<string, HTMLImageElement>;

function drawSprite(
  g: CanvasRenderingContext2D,
  images: Images,
  frame: FrameSource | string,
  cx: number,
  baseline: number,
  height: number,
  flip: boolean,
): void {
  const source = typeof frame === 'string' ? { path: frame } : frame;
  const img = images.get(source.path);
  if (!img || !img.naturalWidth) return;
  // A rectangle of a sheet is cut into a canvas of its own (nothing of the neighbouring tiles).
  const picture: CanvasImageSource | null = source.rect
    ? cutSheet(img, source.rect, source.keyColor)
    : img;
  if (!picture) return;
  const naturalWidth = source.rect ? source.rect.w : img.naturalWidth;
  const naturalHeight = source.rect ? source.rect.h : img.naturalHeight;
  const scale = height / naturalHeight;
  const w = naturalWidth * scale;
  g.save();
  g.translate(cx, baseline);
  if (flip) g.scale(-1, 1);
  g.drawImage(picture, -w / 2, -height, w, height);
  g.restore();
}

/** What the scene shows: the `layout` of the preview, else the views of old (cached) data. */
export function sceneLayout(choice: Pick<ThemeChoice, 'views' | 'preview'>): ThemeLayout {
  return (
    choice.preview.layout ??
    (choice.views.includes('side') || !choice.views.length ? 'side' : 'topdown')
  );
}

const BRICK = 24;
const BRICK_ROWS = 3;
const BRICK_COLORS = ['#e4572e', '#f3a712', '#a8c686', '#669bbc'];
const PADDLE_W = 76;
const PADDLE_H = 9;

/** Triangle wave between 0 and 1: `t` in cycles. */
const wave = (t: number) => Math.abs((((t % 1) + 1) % 1) * 2 - 1);

/**
 * Arcade scene (GB-054): a wall of bricks made of the theme's ground tiles, a ball bouncing about
 * and a paddle under it, with the actor standing on the paddle as in the game itself.
 */
function drawArcadeScene(
  g: CanvasRenderingContext2D,
  images: Images,
  preview: ThemePreview,
  ground: readonly HTMLImageElement[],
  timeMs: number,
  still: boolean,
): void {
  const cols = Math.ceil(SCENE_WIDTH / BRICK);
  const left = (SCENE_WIDTH - cols * BRICK) / 2;
  for (let row = 0; row < BRICK_ROWS; row++) {
    for (let col = 0; col < cols; col++) {
      const x = left + col * BRICK;
      const y = 10 + row * BRICK;
      if (ground.length) {
        g.drawImage(ground[(row + col) % ground.length]!, x, y, BRICK, BRICK);
      } else {
        g.fillStyle = BRICK_COLORS[row % BRICK_COLORS.length]!;
        g.fillRect(x + 1, y + 1, BRICK - 2, BRICK - 2);
      }
    }
  }
  const phase = still ? 0.35 : (timeMs % SCENE_LOOP_MS) / SCENE_LOOP_MS;
  const ballR = 7;
  const paddleY = SCENE_HEIGHT - 12;
  const top = 10 + BRICK_ROWS * BRICK + ballR + 4;
  const bx = ballR + wave(phase * 2) * (SCENE_WIDTH - ballR * 2);
  const by = top + wave(phase * 3 + 0.2) * (paddleY - top - ballR - 2);
  const px = Math.min(Math.max(bx, PADDLE_W / 2), SCENE_WIDTH - PADDLE_W / 2);
  g.fillStyle = '#3bc9ff';
  g.fillRect(px - PADDLE_W / 2, paddleY, PADDLE_W, PADDLE_H);
  if (preview.actor) {
    drawSprite(
      g,
      images,
      spriteSource(preview.actor, timeMs, still),
      px,
      paddleY,
      ACTOR_H * 0.75,
      false,
    );
  }
  const ball = preview.items[0];
  if (ball) {
    drawSprite(g, images, spriteSource(ball, timeMs, still), bx, by + ballR, ballR * 2.6, false);
  } else {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(bx, by, ballR, 0, Math.PI * 2);
    g.fill();
  }
}

/**
 * Paints the scene of a 2D theme at `timeMs` (pure drawing, no timers): background, ground (a
 * strip for side views, the whole floor for top-down views, a wall of bricks for arcade), scenery standing on the ground, the
 * actor walking across, an enemy coming the other way and items bobbing in the air. With `still`
 * everything stands at the same place on its first frame (reduced motion).
 */
export function drawThemeScene(
  g: CanvasRenderingContext2D,
  images: Images,
  choice: Pick<ThemeChoice, 'views' | 'preview'> & Partial<Pick<ThemeChoice, 'id'>>,
  timeMs: number,
  still: boolean,
): void {
  const { preview } = choice;
  // A theme without ground tile is drawn in its own colour, as the game does (GB-092, GB-107).
  const floorColor = themePalette(choice.id)?.ground ?? DEFAULT_FLOOR;
  const layout = sceneLayout(choice);
  const side = layout === 'side';
  g.imageSmoothingEnabled = !preview.pixelated;
  const sky = g.createLinearGradient(0, 0, 0, SCENE_HEIGHT);
  sky.addColorStop(0, '#bfe3ff');
  sky.addColorStop(1, '#f0f9ff');
  g.fillStyle = sky;
  g.fillRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
  const bg = preview.background ? images.get(preview.background) : undefined;
  if (bg && bg.naturalWidth) {
    const scale = Math.max(SCENE_WIDTH / bg.naturalWidth, SCENE_HEIGHT / bg.naturalHeight);
    const w = bg.naturalWidth * scale;
    const h = bg.naturalHeight * scale;
    g.drawImage(bg, (SCENE_WIDTH - w) / 2, SCENE_HEIGHT - h, w, h);
  }
  const ground = preview.ground.map((p) => images.get(p)).filter((i): i is HTMLImageElement => !!i);
  if (layout === 'arcade') {
    drawArcadeScene(g, images, preview, ground, timeMs, still);
    return;
  }
  let baseline = SCENE_HEIGHT - TILE;
  if (side) {
    if (ground.length) {
      for (let x = 0, i = 0; x < SCENE_WIDTH; x += TILE, i++) {
        g.drawImage(ground[i % ground.length]!, x, SCENE_HEIGHT - TILE, TILE, TILE);
      }
    } else {
      g.fillStyle = floorColor;
      g.fillRect(0, SCENE_HEIGHT - TILE, SCENE_WIDTH, TILE);
    }
  } else {
    if (ground.length) {
      for (let y = 0, row = 0; y < SCENE_HEIGHT; y += TILE, row++) {
        for (let x = 0, col = 0; x < SCENE_WIDTH; x += TILE, col++) {
          g.drawImage(ground[(row * 3 + col * 7) % ground.length]!, x, y, TILE, TILE);
        }
      }
    } else {
      g.fillStyle = floorColor;
      g.fillRect(0, 0, SCENE_WIDTH, SCENE_HEIGHT);
    }
    baseline = SCENE_HEIGHT / 2 + ACTOR_H / 2;
  }
  const phase = still ? 0.35 : (timeMs % SCENE_LOOP_MS) / SCENE_LOOP_MS;
  // Scenery on the ground, items bobbing in the air, enemy coming the other way, then the actor.
  preview.decor.forEach((sprite, i) => {
    const x = SCENE_WIDTH * (0.18 + i * 0.3);
    drawSprite(
      g,
      images,
      spriteSource(sprite, timeMs, still),
      x,
      baseline + (side ? 2 : 6),
      DECOR_H,
      false,
    );
  });
  preview.items.forEach((sprite, i) => {
    const bob = still ? 0 : Math.sin((timeMs / 1000) * 4 + i * 2) * 4;
    drawSprite(
      g,
      images,
      spriteSource(sprite, timeMs, still),
      SCENE_WIDTH * (0.5 + i * 0.2),
      baseline - ACTOR_H - 6 + bob,
      EXTRA_H * 0.7,
      false,
    );
  });
  if (preview.enemy) {
    const x = SCENE_WIDTH + EXTRA_H - ((phase * 0.8 + 0.1) % 1) * (SCENE_WIDTH + EXTRA_H * 2);
    drawSprite(g, images, spriteSource(preview.enemy, timeMs, still), x, baseline, EXTRA_H, true);
  }
  if (preview.actor) {
    const x = -ACTOR_H / 2 + phase * (SCENE_WIDTH + ACTOR_H);
    drawSprite(g, images, spriteSource(preview.actor, timeMs, still), x, baseline, ACTOR_H, false);
  }
}

/** Loads the pictures of a scene; `onLoad` runs after each one arrives. Returns the live map. */
function loadPictures(paths: readonly string[], onLoad: () => void): Map<string, HTMLImageElement> {
  const images = new Map<string, HTMLImageElement>();
  for (const path of paths) {
    const img = new Image();
    img.onload = () => {
      images.set(path, img);
      onLoad();
    };
    img.src = urlOf(path);
  }
  return images;
}

/** True while the element is on screen (always true without IntersectionObserver). */
function useVisible(ref: React.RefObject<Element | null>): boolean {
  const [visible, setVisible] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries.some((e) => e.isIntersecting)),
      { rootMargin: '80px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}

interface ThemeSceneProps {
  choice: Pick<ThemeChoice, 'views' | 'preview'> & Partial<Pick<ThemeChoice, 'id'>>;
  className?: string;
}

/**
 * Small live scene of a theme (GB-022 step E), drawn from pictures of the theme's own packs:
 * a canvas for 2D, a cross-fade of the pack's preview pictures for 3D. Pictures load only while
 * the card is on screen; animation stops off-screen and with `prefers-reduced-motion` (a still
 * picture). Purely decorative, so hidden from screen readers.
 */
export function ThemeScene({ choice, className }: ThemeSceneProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const visible = useVisible(rootRef);
  const reduced = usePrefersReducedMotion();
  const { preview } = choice;
  const cls =
    `theme-scene${preview.pixelated ? ' theme-scene--pixel' : ''} ${className ?? ''}`.trim();

  return (
    <div ref={rootRef} className={cls} aria-hidden="true" data-reduced-motion={reduced}>
      {preview.kind === '3d' ? (
        <ThemePictures pictures={preview.pictures} active={visible} reduced={reduced} />
      ) : (
        <ThemeCanvas choice={choice} active={visible} reduced={reduced} />
      )}
    </div>
  );
}

function ThemeCanvas({
  choice,
  active,
  reduced,
}: {
  choice: Pick<ThemeChoice, 'views' | 'preview'> & Partial<Pick<ThemeChoice, 'id'>>;
  active: boolean;
  reduced: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !active) return;
    const g = canvas.getContext('2d');
    if (!g) return;
    let raf = 0;
    let stopped = false;
    const start = performance.now();
    const paint = (now: number) => drawThemeScene(g, images, choice, now - start, reduced);
    const images = loadPictures(scenePictures(choice.preview), () => {
      if (reduced) paint(performance.now());
    });
    if (reduced) {
      paint(start);
      return () => {
        stopped = true;
      };
    }
    const loop = (now: number) => {
      if (stopped) return;
      paint(now);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
    };
  }, [choice, active, reduced]);
  return (
    <canvas ref={ref} className="theme-scene__canvas" width={SCENE_WIDTH} height={SCENE_HEIGHT} />
  );
}

function ThemePictures({
  pictures,
  active,
  reduced,
}: {
  pictures: readonly string[];
  active: boolean;
  reduced: boolean;
}) {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!active || reduced || pictures.length < 2) return;
    const timer = window.setInterval(() => setIndex((i) => (i + 1) % pictures.length), PICTURE_MS);
    return () => window.clearInterval(timer);
  }, [active, reduced, pictures.length]);
  if (!pictures.length) return <span className="theme-scene__emoji">🧊</span>;
  return (
    <>
      {pictures.map((path, i) => (
        <img
          key={path}
          className={`theme-scene__picture${i === (reduced ? 0 : index) ? ' is-active' : ''}`}
          src={active ? urlOf(path) : undefined}
          alt=""
          loading="lazy"
          draggable={false}
        />
      ))}
    </>
  );
}
