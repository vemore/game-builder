import { describe, expect, it } from 'vitest';
import { findHeroFrames, type FrameFile } from '../src/assets/hero-frames';

const files = (names: string[], width = 300, height = 400): FrameFile[] =>
  names.map((path) => ({ path, width, height }));
const numbered = (pattern: (n: number) => string, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, i) => pattern(from + i));

describe('findHeroFrames', () => {
  it('reads a "Run__000.png" archive (GameArt2D style) and keeps the whole jump and death animations', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `png/Idle__${String(n).padStart(3, '0')}.png`, 0, 9),
        ...numbered((n) => `png/Run__${String(n).padStart(3, '0')}.png`, 0, 9),
        ...numbered((n) => `png/Jump__${String(n).padStart(3, '0')}.png`, 0, 9),
        ...numbered((n) => `png/Dead__${String(n).padStart(3, '0')}.png`, 0, 9),
        ...numbered((n) => `png/Attack__${String(n).padStart(3, '0')}.png`, 0, 9),
        ...numbered((n) => `png/Jump_Attack__${String(n).padStart(3, '0')}.png`, 0, 9),
        'png/Kunai.png',
      ]),
    );
    expect(result).not.toBeNull();
    expect(result!.walk).toEqual(
      numbered((n) => `png/Run__${String(n).padStart(3, '0')}.png`, 0, 9),
    );
    expect(result!.idle).toHaveLength(10);
    expect(result!.jump).toEqual(
      numbered((n) => `png/Jump__${String(n).padStart(3, '0')}.png`, 0, 9),
    );
    expect(result!.hurt).toEqual(
      numbered((n) => `png/Dead__${String(n).padStart(3, '0')}.png`, 0, 9),
    );
  });

  it('reads "Walk (1).png" names and spreads long walks to 12 frames in play order', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `png/Walk (${n}).png`, 1, 20),
        ...numbered((n) => `png/Idle (${n}).png`, 1, 16),
        ...numbered((n) => `png/Jump (${n}).png`, 1, 30),
      ]),
    );
    expect(result!.walk).toHaveLength(12);
    expect(result!.walk[0]).toBe('png/Walk (1).png');
    const order = result!.walk.map((p) => Number(/\((\d+)\)/.exec(p)![1]));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(result!.idle).toHaveLength(12);
    expect(result!.jump).toHaveLength(12);
    expect(result!.jump![0]).toBe('png/Jump (1).png');
    expect(result!.hurt).toBeUndefined();
  });

  it('prefers a hurt animation to a death one, and a walk to a run', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `Run (${n}).png`, 1, 8),
        ...numbered((n) => `Walk (${n}).png`, 1, 6),
        ...numbered((n) => `Hurt (${n}).png`, 1, 4),
        ...numbered((n) => `Dead (${n}).png`, 1, 8),
      ]),
    );
    expect(result!.walk[0]).toBe('Walk (1).png');
    expect(result!.hurt![0]).toBe('Hurt (1).png');
  });

  it('reads animations given by folders (`run/frame-1.png`)', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `transparent PNG/run/frame-${n}.png`, 1, 5),
        ...numbered((n) => `transparent PNG/standing/frame-${n}.png`, 1, 2),
        'transparent PNG/jump/frame-1.png',
      ]),
    );
    expect(result!.walk).toHaveLength(5);
    expect(result!.idle).toHaveLength(2);
  });

  it('takes the character that has the most animations when an archive holds several', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `knight/Walk (${n}).png`, 1, 6),
        ...numbered((n) => `rogue/Walk (${n}).png`, 1, 8),
        ...numbered((n) => `rogue/Idle (${n}).png`, 1, 4),
        ...numbered((n) => `rogue/Jump (${n}).png`, 1, 4),
      ]),
    );
    expect(result!.subject).toBe('rogue');
    expect(result!.walk).toHaveLength(8);
  });

  it('skips Retina / Double copies of the same frames', () => {
    const result = findHeroFrames(
      files([
        ...numbered((n) => `Default/Walk (${n}).png`, 1, 4),
        ...numbered((n) => `Double/Walk (${n}).png`, 1, 4),
      ]),
    );
    expect(result!.walk.every((p) => p.startsWith('Default/'))).toBe(true);
  });

  it('does not take variants for an animation (cloud1..cloud8, bush1..bush4, emotes)', () => {
    expect(
      findHeroFrames([
        ...numbered((n) => `cloud${n}.png`, 1, 8).map((path, i) => ({
          path,
          width: 60 + i * 9,
          height: 30,
        })),
        ...files(
          numbered((n) => `bush${n}.png`, 1, 4),
          40,
          40,
        ),
        ...files(
          numbered((n) => `emote_dots${n}.png`, 1, 3),
          32,
          32,
        ),
      ]),
    ).toBeNull();
  });

  it('needs a walk of two frames: a lone idle or a single run picture is not a hero', () => {
    expect(findHeroFrames(files(numbered((n) => `Idle (${n}).png`, 1, 10)))).toBeNull();
    expect(
      findHeroFrames(files(['Run (1).png', ...numbered((n) => `Idle (${n}).png`, 1, 4)])),
    ).toBeNull();
    expect(findHeroFrames(files(['hero.png', 'preview.png', 'tiles/tile1.png']))).toBeNull();
    expect(findHeroFrames([])).toBeNull();
  });
});
