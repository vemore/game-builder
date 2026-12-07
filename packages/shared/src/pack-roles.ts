/**
 * Hand-picked roles of pictures inside asset packs (GB-048).
 *
 * Most pixel-art packs name their pictures `tile_0108.png`: neither the file name nor the tags say
 * that this one is a slime and that one a carrot. The names-based search of the theme slots
 * (`theme-slots.ts`) cannot find them, so the roles were written down by looking at the packs.
 * Packs whose files are named after their content (`coin_gold.png`, `slime-walk`, `bush.png`)
 * need no entry: the generic search finds them.
 *
 * An item is one picture, or several pictures played in turn (an animation). Paths are relative to
 * the pack folder (the manifest path without its first segment). An item whose picture is not in
 * the manifest (pack not downloaded, renamed file) is ignored.
 *
 * LEAF MODULE: no import.
 */

export const THEME_ROLES = ['enemy', 'coin', 'gem', 'decor'] as const;
export type ThemeRole = (typeof THEME_ROLES)[number];

export interface PackRoleItem {
  /** Pictures, in play order (one = a still picture). */
  frames: readonly string[];
  /** Pictures per second when there are several frames. */
  fps?: number;
  /** Only for a game of the theme of this pack (pedestrians fit a city, not a desert). */
  ownTheme?: boolean;
}

export type PackRoleItems = Partial<Record<ThemeRole, readonly PackRoleItem[]>>;

/** Slot key of a template -> role it plays (decor2, decor3: more scenery of the same role). */
export function roleOfSlot(key: string): ThemeRole | null {
  const base = key.replace(/\d+$/, '');
  return (THEME_ROLES as readonly string[]).includes(base) ? (base as ThemeRole) : null;
}

const still = (path: string): PackRoleItem => ({ frames: [path] });
const stills = (...paths: string[]): PackRoleItem[] => paths.map(still);
const tiles = (dir: string, ...numbers: number[]): PackRoleItem[] =>
  numbers.map((n) => still(`${dir}/tile_${String(n).padStart(4, '0')}.png`));
const tile = (dir: string, n: number) => `${dir}/tile_${String(n).padStart(4, '0')}.png`;

/** An animation of numbered tiles: `first`, `first + 1`... (`count` pictures). */
const run = (dir: string, first: number, count: number, fps: number): PackRoleItem => ({
  frames: Array.from({ length: count }, (_, i) => tile(dir, first + i)),
  fps,
});

export const PACK_ROLE_ITEMS: Readonly<Record<string, PackRoleItems>> = {
  // --- pixel art, side view (18 px) ---------------------------------------------------------
  'kenney-pixel-platformer-farm-expansion': {
    coin: tiles('Tiles', 4, 58),
    gem: tiles('Tiles', 20, 57),
    decor: tiles('Tiles', 58, 57, 59, 75),
  },
  'kenney-pixel-platformer-food-expansion': {
    coin: tiles('Tiles', 13, 15, 14),
    gem: tiles('Tiles', 8, 9),
    decor: tiles('Tiles', 25, 90, 82, 106),
  },
  'kenney-pixel-platformer-industrial-expansion': {
    coin: tiles('Tiles', 99, 57),
    gem: tiles('Tiles', 64, 65),
    decor: tiles('Tiles', 9, 73, 25),
  },
  // Base pack of the Pixel Platformer family (GB-052): the only one with enemies. Characters are
  // 24 px tiles, two poses each (spiky ball 8, angry blocks 11-12, drill robots 15-16, little
  // robots 18-19, big robots 21-22, bats 24-25), so the sheet gives walking enemies to the
  // Food / Farm / Industrial expansions that have none.
  'kenney-pixel-platformer': {
    enemy: [
      run('Tiles/Characters', 15, 2, 4),
      run('Tiles/Characters', 21, 2, 4),
      run('Tiles/Characters', 24, 2, 6),
      run('Tiles/Characters', 18, 2, 4),
      run('Tiles/Characters', 11, 2, 3),
      ...tiles('Tiles/Characters', 8),
    ],
    // Coins 151 and 152, diamond 65 and key 23, then the pine, cactus, mushroom, sprouts and signs.
    coin: tiles('Tiles', 151, 152),
    gem: tiles('Tiles', 65, 23),
    decor: tiles('Tiles', 126, 127, 128, 124, 80, 82),
  },
  // --- pixel art, top view (16 px) ----------------------------------------------------------
  'kenney-tiny-farm': {
    // Farm animals as the roaming "enemies"; crops as the collectibles; trees as scenery.
    enemy: tiles('Tiles', 122, 120, 121),
    coin: tiles('Tiles', 44, 8),
    gem: tiles('Tiles', 83, 68, 32),
    decor: tiles('Tiles', 15, 27, 39, 29),
  },
  'kenney-tiny-dungeon': {
    enemy: tiles('Tiles', 108, 120, 121, 122, 123),
    coin: tiles('Tiles', 101, 102),
    gem: tiles('Tiles', 115, 116, 32),
    decor: tiles('Tiles', 82, 89, 65, 63),
  },
  'kenney-tiny-town': {
    coin: tiles('Tiles', 93),
    gem: tiles('Tiles', 117, 94),
    decor: tiles('Tiles', 15, 16, 5, 29, 28),
  },
  'kenney-tiny-battle': {
    enemy: [{ frames: [tile('Tiles', 160), tile('Tiles', 161)], fps: 3 }, ...tiles('Tiles', 149)],
    coin: tiles('Tiles', 191),
    gem: tiles('Tiles', 195, 192),
    decor: tiles('Tiles', 94, 5),
  },
  'kenney-monochrome-pirates': {
    enemy: tiles('Default/Tiles', 122, 120, 119),
    coin: tiles('Default/Tiles', 110, 109),
    gem: tiles('Default/Tiles', 133, 117),
    decor: tiles('Default/Tiles', 102, 86, 103),
  },
  'kenney-desert-shooter-pack': {
    // The four monsters of the Enemies sheet (three poses of a walk each; the fourth picture of a
    // row is a squashed one) and the scenery of the Tiles sheet (GB-056).
    enemy: [
      run('PNG/Enemies/Tiles', 12, 3, 5),
      run('PNG/Enemies/Tiles', 8, 3, 5),
      run('PNG/Enemies/Tiles', 0, 3, 5),
      run('PNG/Enemies/Tiles', 4, 3, 5),
    ],
    gem: tiles('PNG/Tiles/Tiles', 57, 218),
    decor: tiles('PNG/Tiles/Tiles', 63, 58, 81, 76, 82, 202, 220, 50),
  },
  'kenney-pixel-shmup': {
    enemy: stills('Ships/ship_0005.png', 'Ships/ship_0006.png', 'Ships/ship_0004.png'),
    coin: tiles('Tiles', 0),
    gem: tiles('Tiles', 26, 28),
  },
  // --- cartoon -------------------------------------------------------------------------------
  'kenney-topdown-shooter': {
    enemy: stills('PNG/Robot 1/robot1_stand.png', 'PNG/Zombie 1/zoimbie1_stand.png'),
    coin: stills('PNG/Tiles/tile_132.png', 'PNG/Tiles/tile_133.png'),
    gem: stills('PNG/Tiles/tile_239.png', 'PNG/Tiles/tile_238.png'),
    decor: stills(
      'PNG/Tiles/tile_130.png',
      'PNG/Tiles/tile_237.png',
      'PNG/Tiles/tile_129.png',
      'PNG/Tiles/tile_235.png',
    ),
  },
  'kenney-animal-pack-redux': {
    enemy: stills(
      'PNG/Round (outline)/snake.png',
      'PNG/Round (outline)/crocodile.png',
      'PNG/Round (outline)/gorilla.png',
      'PNG/Round (outline)/bear.png',
      'PNG/Round (outline)/hippo.png',
    ),
  },
  'kenney-jumper-pack': {
    enemy: [
      { frames: ['PNG/Enemies/spikeMan_walk1.png', 'PNG/Enemies/spikeMan_walk2.png'], fps: 5 },
    ],
    coin: [
      {
        frames: [1, 2, 3, 4].map((n) => `PNG/Items/gold_${n}.png`),
        fps: 8,
      },
    ],
    gem: stills('PNG/Items/carrot_gold.png', 'PNG/Items/carrot.png'),
    decor: stills('PNG/Environment/cactus.png', 'PNG/Environment/mushroom_red.png'),
  },
  'kenney-rpg-urban-pack': {
    // Pedestrians (two-step walks of the people of the pack) as the roaming "enemies".
    enemy: [
      { frames: [tile('Tiles', 375), tile('Tiles', 402)], fps: 4, ownTheme: true },
      { frames: [tile('Tiles', 294), tile('Tiles', 321)], fps: 4, ownTheme: true },
      { frames: [tile('Tiles', 213), tile('Tiles', 240)], fps: 4, ownTheme: true },
    ],
    gem: tiles('Tiles', 277, 304),
    decor: tiles('Tiles', 238, 292, 319, 305, 273),
  },
  // --- hand drawn ------------------------------------------------------------------------------
  'kenney-scribble-dungeons': {
    enemy: stills('PNG/Default (64px)/dragon.png'),
    gem: stills('PNG/Default (64px)/chest.png'),
    decor: stills(
      'PNG/Default (64px)/barrel.png',
      'PNG/Default (64px)/campfire.png',
      'PNG/Default (64px)/crate_small.png',
    ),
  },
  'kenney-scribble-platformer-expansion': {
    enemy: stills('PNG/Default/sawblade.png'),
    coin: stills('PNG/Default/bag.png'),
    gem: stills('PNG/Default/star.png', 'PNG/Default/lock.png'),
    decor: stills(
      'PNG/Default/pottery.png',
      'PNG/Default/cactus.png',
      'PNG/Default/fence.png',
      'PNG/Default/pole_lantern.png',
      'PNG/Default/obelisk.png',
    ),
  },
};
