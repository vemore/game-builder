import { groupAnimations, type AnimationAction, type AnimationEntry } from '@game-builder/shared';

/**
 * Finds the animations of a hero in a list of separate pictures (GB-013): the zip of a character
 * found online usually holds `Idle (1).png` .. `Idle (10).png`, `Run__000.png`, a `Jump` folder...
 * The name grouping is the one of the asset packs (`groupAnimations`, GB-022 step C), so what is
 * an animation in a pack is one here too, and variants (`cloud1`..`cloud8`) are still refused.
 *
 * Pure: it works on names and sizes only; the pixels are read later, for the chosen frames.
 */

/** A picture of the archive: path relative to the archive root, and its size. */
export interface FrameFile {
  path: string;
  width: number;
  height: number;
}

/** The files of each animation of one character, in play order. */
export interface HeroFrameFiles {
  /** Name of the character found in the names or folders (may be empty: `sprite`). */
  subject: string;
  walk: string[];
  idle?: string[];
  jump?: string[];
  hurt?: string[];
}

/** Actions that make a walk cycle, best first. */
const WALK_ACTIONS: readonly AnimationAction[] = ['walk', 'run', 'move'];
/** Actions that can show a hurt hero, best first (a death starts like a hit). */
const HURT_ACTIONS: readonly AnimationAction[] = ['hurt', 'dead'];

const LIBRARY = 'archive';

/** `count` items evenly spread over a list (the list itself when it is short enough). */
function spread<T>(list: readonly T[], count: number): T[] {
  if (list.length <= count) return [...list];
  return Array.from({ length: count }, (_, i) => list[Math.floor((i * list.length) / count)]!);
}

/** How many frames of a walk and of an idle animation are kept. */
const MAX_FRAMES = 12;

/**
 * The best character of an archive: the subject with the most of walk / idle / jump / hurt
 * animations (a walk is required, with two frames or more). The frames returned are the ones
 * worth decoding: the walk cycle and idle spread over at most 12 pictures, the middle picture of
 * the jump (its peak) and the first of the hurt (a death animation stands in when there is no
 * hurt animation). Null when no character has a walk.
 */
export function findHeroFrames(files: readonly FrameFile[]): HeroFrameFiles | null {
  const entries = groupAnimations(
    files.map((f) => ({ path: `${LIBRARY}/${f.path}`, width: f.width, height: f.height })),
    [],
    { library: LIBRARY, source: 'https://opengameart.org' },
  ).filter((e) => e.frames.length >= 1);

  const bySubject = new Map<string, AnimationEntry[]>();
  for (const e of entries) {
    const list = bySubject.get(e.subject) ?? [];
    list.push(e);
    bySubject.set(e.subject, list);
  }

  let best: { subject: string; score: number; frames: number; result: HeroFrameFiles } | null =
    null;
  for (const [subject, list] of bySubject) {
    const pick = (actions: readonly AnimationAction[], minFrames: number) => {
      for (const action of actions) {
        const entry = list.find((e) => e.action === action && e.frames.length >= minFrames);
        if (entry) return entry;
      }
      return null;
    };
    const walk = pick(WALK_ACTIONS, 2);
    if (!walk) continue;
    const idle = pick(['idle'], 1);
    const jump = pick(['jump'], 1);
    const hurt = pick(HURT_ACTIONS, 1);
    const paths = (e: AnimationEntry) => e.frames.map((f) => f.path.slice(LIBRARY.length + 1));
    const jumpPaths = jump ? paths(jump) : [];
    const result: HeroFrameFiles = {
      subject,
      walk: spread(paths(walk), MAX_FRAMES),
      ...(idle && { idle: spread(paths(idle), MAX_FRAMES) }),
      ...(jump && { jump: [jumpPaths[Math.floor(jumpPaths.length / 2)]!] }),
      ...(hurt && { hurt: [paths(hurt)[0]!] }),
    };
    const score = 1 + (idle ? 1 : 0) + (jump ? 1 : 0) + (hurt ? 1 : 0);
    const frames = walk.frames.length;
    if (!best || score > best.score || (score === best.score && frames > best.frames)) {
      best = { subject, score, frames, result };
    }
  }
  return best?.result ?? null;
}
