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
