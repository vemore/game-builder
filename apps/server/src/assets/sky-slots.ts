import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { skyChoices, skyName, skyPath, skyUrl, type AssetSlotsFile } from '@game-builder/shared';

/** Where a pack comes from, read from its `_pack.json` marker (the pictures are not in the manifest). */
function packCredit(assetsDir: string, pack: string): { source: string; author?: string } {
  try {
    const marker = JSON.parse(readFileSync(join(assetsDir, pack, '_pack.json'), 'utf8')) as {
      page?: unknown;
      author?: unknown;
    };
    if (typeof marker.page === 'string' && marker.page) {
      return {
        source: marker.page,
        ...(typeof marker.author === 'string' && marker.author ? { author: marker.author } : {}),
      };
    }
  } catch {
    // no readable marker: the generic credit below
  }
  return { source: 'https://opengameart.org/', author: 'Kenney' };
}

/**
 * The `sky` slot of a 3D game (GB-062): the sky picture of the theme, the first of its list that
 * exists in the library. Undefined for an unknown theme (the invented one) or when no sky pack is
 * installed: the game then keeps its plain sky colour.
 */
export function pickSkySlot(
  themeId: string | undefined,
  assetsDir: string,
): AssetSlotsFile['slots'][string] | undefined {
  for (const choice of skyChoices(themeId)) {
    if (!existsSync(join(assetsDir, ...skyPath(choice).split('/')))) continue;
    return {
      url: skyUrl(choice),
      name: skyName(choice),
      credit: packCredit(assetsDir, choice.pack),
    };
  }
  return undefined;
}
