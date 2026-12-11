import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Fixes of template files that a project copied when it was created and that the shared modules
 * served from /vendor cannot reach (GB-073 / GB-074: the pixel-art filter now keeps 24 levels per
 * channel, so the platformer sky must be dithered on 24 levels too, not on the 6 of the first
 * version). Each fix is a literal text replacement, so whatever else the child or the companion
 * changed in the file is kept, and a file that no longer contains the old text is left alone.
 */
interface GameFileFix {
  file: string;
  from: string;
  to: string;
}

export const GAME_FILE_FIXES: readonly GameFileFix[] = [
  {
    file: 'src/palette.js',
    from: 'export const PIXEL_ART_LEVELS = 6;',
    to: 'export const PIXEL_ART_LEVELS = 24;',
  },
  {
    file: 'src/palette.js',
    from: 'out[o + i] = Math.floor(rgb[i] / step + threshold) * step;',
    to: 'out[o + i] = Math.round(Math.floor(rgb[i] / step + threshold) * step);',
  },
  // GB-065: ships drawn nose up (facing `rotate-up`) turn a quarter turn further in the top-down map.
  {
    file: 'src/GameScene.js',
    from: "this.heroRotates = this.heroArt && ctx.hero.facing === 'rotate';",
    to: [
      'this.heroRotates =',
      "      this.heroArt && (ctx.hero.facing === 'rotate' || ctx.hero.facing === 'rotate-up');",
      '    // A `rotate-up` picture points up: its nose is a quarter turn behind the walking angle.',
      "    this.heroAngleOffset = ctx.hero?.facing === 'rotate-up' ? Math.PI / 2 : 0;",
    ].join('\n'),
  },
  {
    file: 'src/GameScene.js',
    from: 'p.setRotation(Math.atan2(this.facing.y, this.facing.x));',
    to: 'p.setRotation(Math.atan2(this.facing.y, this.facing.x) + (this.heroAngleOffset ?? 0));',
  },
];

/** Apply the fixes to the game folder of a project; returns the files that changed. */
export async function refreshGameFiles(gameDir: string): Promise<string[]> {
  const changed: string[] = [];
  const texts = new Map<string, string>();
  for (const fix of GAME_FILE_FIXES) {
    const abs = join(gameDir, fix.file);
    if (!texts.has(fix.file)) {
      if (!existsSync(abs)) continue;
      texts.set(fix.file, await readFile(abs, 'utf8'));
    }
    const text = texts.get(fix.file)!;
    if (!text.includes(fix.from)) continue;
    texts.set(fix.file, text.replace(fix.from, fix.to));
    if (!changed.includes(fix.file)) changed.push(fix.file);
  }
  for (const file of changed) await writeFile(join(gameDir, file), texts.get(file)!);
  return changed;
}

interface ParamLike {
  key: string;
  visibleWhen?: unknown;
  labelKeyWhen?: unknown;
}

async function readJsonFile<T>(path: string): Promise<T | null> {
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(await readFile(path, 'utf8')) as T;
  } catch {
    return null;
  }
}

/**
 * GB-122: `game.config.json` is copied when the game is made, so a game made before a template
 * gained a parameter (explore-3d `sky`) never shows it. Add the params the template has and the
 * game lacks, next to the template neighbour they follow; existing params keep their values (they only gain the `visibleWhen` rule of GB-132 when they lack it).
 * Returns true when the file changed.
 */
export async function addMissingParams(gameDir: string, templateGameDir: string): Promise<boolean> {
  const own = await readJsonFile<{ params?: ParamLike[] }>(join(gameDir, 'game.config.json'));
  const base = await readJsonFile<{ params?: ParamLike[] }>(
    join(templateGameDir, 'game.config.json'),
  );
  if (!own || !Array.isArray(own.params) || !base || !Array.isArray(base.params)) return false;
  const params = own.params;
  let changed = false;
  base.params.forEach((param, i) => {
    const existing = params.find((p) => p.key === param.key);
    if (existing) {
      // GB-132: the visibility rule of the template reaches older games (values stay theirs).
      if (param.visibleWhen !== undefined && existing.visibleWhen === undefined) {
        existing.visibleWhen = structuredClone(param.visibleWhen);
        changed = true;
      }
      // GB-149: same for the label rule.
      if (param.labelKeyWhen !== undefined && existing.labelKeyWhen === undefined) {
        existing.labelKeyWhen = structuredClone(param.labelKeyWhen);
        changed = true;
      }
      return;
    }
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      const found = params.findIndex((p) => p.key === base.params![j]!.key);
      if (found >= 0) {
        at = found + 1;
        break;
      }
    }
    params.splice(at, 0, structuredClone(param));
    changed = true;
  });
  if (changed) {
    await writeFile(join(gameDir, 'game.config.json'), JSON.stringify(own, null, 2) + '\n');
  }
  return changed;
}

/**
 * GB-133: GB-117 replaced the explore-3d `tree` slot by `landmark`. Move a leftover `tree` value
 * to `landmark` (unless `landmark` is already set, which then wins) and drop `tree`.
 */
export async function migrateTreeSlot(gameDir: string): Promise<boolean> {
  const path = join(gameDir, 'assets.json');
  const file = await readJsonFile<{ slots?: Record<string, unknown> }>(path);
  if (!file?.slots || !('tree' in file.slots)) return false;
  const config = await readJsonFile<{ params?: ParamLike[] }>(join(gameDir, 'game.config.json'));
  // Only explore-3d games know `landmark` (`heroMode` is one of its params).
  if (!config?.params?.some((p) => p.key === 'heroMode')) return false;
  if (!('landmark' in file.slots)) file.slots.landmark = file.slots.tree;
  delete file.slots.tree;
  await writeFile(path, JSON.stringify(file, null, 2) + '\n');
  return true;
}
