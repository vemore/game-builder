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
 * Packs that only ship sheets (GB-064: 1-Bit Pack, Roguelike Modern City, Platformer Art Pixel
 * Redux) have no picture per character: an item then gives the sheet as every `frames` entry and
 * the rectangle of each picture in `rects` (same length), like the rectangles of
 * `AnimationFrame`. `keyColor` is the opaque background colour of such a sheet, made transparent
 * when the picture is used (see `SHEETS`).
 *
 * LEAF MODULE: no import.
 */

/** A rectangle of a sheet, in pixels (x, y of the top-left corner). */
export interface SheetRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A sheet that has to be read by rectangles (GB-064). `keyColor`: its background is an opaque
 * colour (`#rrggbb`) instead of transparency, games and the studio make it transparent. `cell` and
 * `pitch`: size of a tile and distance between two tiles, for the grid sheets (`sheetCell`).
 */
export interface SheetInfo {
  pack: string;
  /** Path relative to the pack folder. */
  path: string;
  keyColor?: string;
  cell?: number;
  pitch?: number;
  /**
   * Meant for the composed-element agent only (GB-135, `COMPOSITE_SHEETS`): the pack has no
   * hand-picked rectangles of this sheet in `PACK_ROLE_ITEMS`, its pictures are loose files.
   */
  composeOnly?: boolean;
}

export const SHEETS = {
  /** 16 px tiles, no margin, transparent. */
  oneBit: {
    pack: 'kenney-1-bit-pack',
    path: 'Tilesheet/colored_transparent_packed.png',
    cell: 16,
    pitch: 16,
  },
  /** 16 px tiles with a 1 px margin, the background is opaque magenta (despite the file name). */
  city: {
    pack: 'kenney-roguelike-modern-city-pack',
    path: 'Spritesheet/roguelikeCity_transparent.png',
    keyColor: '#ff00ff',
    cell: 16,
    pitch: 17,
  },
  // The packed tilemaps of the Kenney tile packs (GB-135): tiles side by side without margin, on
  // transparency. They are read by the composed-element agent (`COMPOSITE_SHEETS`).
  /** Pico-8 City: 8 px tiles, 24 x 15. */
  pico8City: {
    pack: 'kenney-pico-8-city',
    path: 'Tilemap/tilemap_packed.png',
    cell: 8,
    pitch: 8,
    composeOnly: true,
  },
  /** RPG Urban Pack: 16 px tiles, 27 x 18. */
  rpgUrban: {
    pack: 'kenney-rpg-urban-pack',
    path: 'Tilemap/tilemap_packed.png',
    cell: 16,
    pitch: 16,
    composeOnly: true,
  },
  /** Tiny Town: 16 px tiles, 12 x 11. */
  tinyTown: {
    pack: 'kenney-tiny-town',
    path: 'Tilemap/tilemap_packed.png',
    cell: 16,
    pitch: 16,
    composeOnly: true,
  },
  /** Tiny Farm: 16 px tiles, 12 x 11. */
  tinyFarm: {
    pack: 'kenney-tiny-farm',
    path: 'Tilemap/tilemap_packed.png',
    cell: 16,
    pitch: 16,
    composeOnly: true,
  },
  /** Tiny Battle: 16 px tiles, 18 x 11. */
  tinyBattle: {
    pack: 'kenney-tiny-battle',
    path: 'Tilemap/tilemap_packed.png',
    cell: 16,
    pitch: 16,
    composeOnly: true,
  },
  /** Monochrome Pirates (colour variant): 16 px tiles, 17 x 8. */
  pirates: {
    pack: 'kenney-monochrome-pirates',
    path: 'Default/Tilemap/tilemap_packed.png',
    cell: 16,
    pitch: 16,
    composeOnly: true,
  },
  /** Pixel Platformer: 18 px tiles, 20 x 9. */
  pixelPlatformer: {
    pack: 'kenney-pixel-platformer',
    path: 'Tilemap/tilemap_packed.png',
    cell: 18,
    pitch: 18,
    composeOnly: true,
  },
  /** Pixel Platformer Farm Expansion: 18 px tiles, 16 x 7. */
  pixelFarm: {
    pack: 'kenney-pixel-platformer-farm-expansion',
    path: 'Tilemap/tilemap_packed.png',
    cell: 18,
    pitch: 18,
    composeOnly: true,
  },
  /** Pixel Platformer Food Expansion: 18 px tiles, 16 x 7. */
  pixelFood: {
    pack: 'kenney-pixel-platformer-food-expansion',
    path: 'Tilemap/tilemap_packed.png',
    cell: 18,
    pitch: 18,
    composeOnly: true,
  },
  /** Pixel Platformer Industrial Expansion: 18 px tiles, 16 x 7. */
  pixelIndustrial: {
    pack: 'kenney-pixel-platformer-industrial-expansion',
    path: 'Tilemap/tilemap_packed.png',
    cell: 18,
    pitch: 18,
    composeOnly: true,
  },
  /** Pico-8 Platformer (transparent variant): 8 px tiles, 15 x 10. */
  pico8Platformer: {
    pack: 'kenney-pico-8-platformer',
    path: 'Transparent/Tilemap/tilemap_packed.png',
    cell: 8,
    pitch: 8,
    composeOnly: true,
  },
  /** Scribble Dungeons: 64 px tiles, 14 x 11. */
  scribble: {
    pack: 'kenney-scribble-dungeons',
    path: 'Tilesheet/tilesheet.png',
    cell: 64,
    pitch: 64,
    composeOnly: true,
  },
  /** Free-placed sprites on an opaque blue background (rectangles found by looking at it). */
  redux: {
    pack: 'kenney-platformer-art-pixel-redux',
    path: 'spritesheet.png',
    keyColor: '#5e81a2',
  },
} as const satisfies Record<string, SheetInfo>;
export type SheetId = keyof typeof SHEETS;

/** Rectangle of the tile at column `col`, row `row` of a grid sheet (`n` x `m` tiles: `across`, `down`). */
export function sheetCell(id: SheetId, col: number, row: number, across = 1, down = 1): SheetRect {
  const sheet: SheetInfo = SHEETS[id];
  const cell = sheet.cell ?? 16;
  const pitch = sheet.pitch ?? cell;
  return {
    x: col * pitch,
    y: row * pitch,
    w: cell + (across - 1) * pitch,
    h: cell + (down - 1) * pitch,
  };
}

/**
 * Census of the packs whose pictures are made of several tiles of a sheet (GB-100): the sheets the
 * composed-element agent looks at (`compose-packs`, `PackComposeJob`). The result of looking at
 * every 2D sheet of `sources.json` (`compose-packs --dry-run --review`):
 *  - reviewed and committed (`assets-tools/composites/`): Roguelike Modern City (cars of 3 x 2 and
 *    2 x 2 tiles in three colours, tall trees of 1 x 2 tiles, benches, planters, lamps), Pico-8 City
 *    (cars and a bus of 2 x 1 tiles, top views, tall trees), RPG Urban (lamps, signs, tall trees and
 *    groves, taxis and cars seen from the front and from behind), Tiny Town (tall trees, clusters,
 *    fences), Tiny Farm (trees);
 *  - passed once (GB-135), nothing worth a reviewed file, so not listed below: Tiny Battle,
 *    Monochrome Pirates, 1-Bit Pack, Pixel Platformer and its Farm / Food / Industrial expansions,
 *    Pico-8 Platformer (ladders, signs, banners, a flag: little more than loose tiles); Scribble
 *    Dungeons has no multi-tile object (64 px loose tiles, 0 candidates). Their sheets are
 *    `composeOnly` entries of `SHEETS`: the packed tilemaps (`tilemap_packed.png`, no margin);
 *  - other modes, not looked at by the agent: characters made of loose parts to place (Shape
 *    Characters, Monster Builder, GB-136) and buildings made of tiles to lay out (Tiny Town, GB-137)
 *    are described by hand-written recipes (`assets-tools/recipes/`, `composite-recipes.ts`); modular
 *    3D kits are still out of scope.
 */
export const COMPOSITE_SHEETS: Readonly<Record<string, readonly SheetId[]>> = {
  'kenney-roguelike-modern-city-pack': ['city'],
  // GB-135: the packs whose pass was worth a reviewed file (see the census above). The other sheets
  // are `SHEETS` entries (`composeOnly`) that were looked at once and are not listed here: add the
  // pack with its sheet id to run the agent on it again.
  'kenney-pico-8-city': ['pico8City'],
  'kenney-rpg-urban-pack': ['rpgUrban'],
  'kenney-tiny-town': ['tinyTown'],
  'kenney-tiny-farm': ['tinyFarm'],
};

export const THEME_ROLES = ['enemy', 'coin', 'gem', 'decor'] as const;
export type ThemeRole = (typeof THEME_ROLES)[number];

export interface PackRoleItem {
  /** Pictures, in play order (one = a still picture). */
  frames: readonly string[];
  /** Rectangle of each picture when `frames` are sheets (same length as `frames`). */
  rects?: readonly SheetRect[];
  /** Opaque background colour of the sheet, made transparent (`#rrggbb`). */
  keyColor?: string;
  /** Pictures per second when there are several frames. */
  fps?: number;
  /** Only for a game of the theme of this pack (pedestrians fit a city, not a desert). */
  ownTheme?: boolean;
  /** Picture of the same pack shown when the enemy is squashed (GB-068), instead of shrinking it. */
  hurt?: string;
  /** Pack the pictures come from when it is not the pack that lists the item (GB-066). */
  fromPack?: string;
  /** `<pack>/<element id>` of the composed element the picture is assembled from (GB-100). */
  composite?: string;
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
const run = (
  dir: string,
  first: number,
  count: number,
  fps: number,
  hurt?: number,
): PackRoleItem => ({
  frames: Array.from({ length: count }, (_, i) => tile(dir, first + i)),
  fps,
  ...(hurt !== undefined ? { hurt: tile(dir, hurt) } : {}),
});

/**
 * Item made of rectangles of a sheet (GB-064): one rectangle = a still picture, several = an
 * animation. The rectangles are tiles of a grid (`sheetCell`) or explicit rectangles.
 */
function fromSheet(
  id: SheetId,
  rects: readonly SheetRect[],
  extra: { fps?: number; ownTheme?: boolean } = {},
): PackRoleItem {
  const sheet: SheetInfo = SHEETS[id];
  return {
    frames: rects.map(() => sheet.path),
    rects,
    ...(sheet.keyColor ? { keyColor: sheet.keyColor } : {}),
    ...extra,
  };
}
/** Stills (one tile each) of a grid sheet: `cells(id, [col, row], ...)`. */
const cells = (id: SheetId, ...at: [number, number][]): PackRoleItem[] =>
  at.map(([col, row]) => fromSheet(id, [sheetCell(id, col, row)]));
/** An animation of grid tiles: `walk(id, fps, [col, row], ...)`. */
const strip = (id: SheetId, fps: number, ...at: [number, number][]): PackRoleItem =>
  fromSheet(
    id,
    at.map(([col, row]) => sheetCell(id, col, row)),
    { fps },
  );
/** Stills of a sheet given by explicit rectangles `[x, y, w, h]`. */
const rectStills = (id: SheetId, ...rects: [number, number, number, number][]): PackRoleItem[] =>
  rects.map(([x, y, w, h]) => fromSheet(id, [{ x, y, w, h }]));
/** An animation of explicit rectangles `[x, y, w, h]`. */
const rectStrip = (
  id: SheetId,
  fps: number,
  ...rects: [number, number, number, number][]
): PackRoleItem =>
  fromSheet(
    id,
    rects.map(([x, y, w, h]) => ({ x, y, w, h })),
    { fps },
  );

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
      run('Tiles/Characters', 15, 2, 4, 17),
      run('Tiles/Characters', 21, 2, 4, 23),
      run('Tiles/Characters', 24, 2, 6, 26),
      run('Tiles/Characters', 18, 2, 4, 20),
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
    // row is the squashed one, GB-068) and the scenery of the Tiles sheet (GB-056). The red then
    // grey key are the pick-ups (GB-067: the pack has no coin).
    enemy: [
      run('PNG/Enemies/Tiles', 12, 3, 5, 15),
      run('PNG/Enemies/Tiles', 8, 3, 5, 11),
      run('PNG/Enemies/Tiles', 0, 3, 5, 3),
      run('PNG/Enemies/Tiles', 4, 3, 5, 7),
    ],
    coin: tiles('PNG/Tiles/Tiles', 201, 198),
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
    // No coin in this pack: the purse of the platformer expansion (GB-066).
    coin: [{ ...still('PNG/Default/bag.png'), fromPack: 'kenney-scribble-platformer-expansion' }],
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
  // --- pixel art, sheets only (GB-064): tiles and sprites read by rectangles --------------------
  // 1-Bit Pack, 16 px tiles of one sheet (column, row). The coloured invaders (five poses each,
  // rows 7 to 9 from column 18) and the beige monsters are the enemies; the campfire, a tree, a
  // chest, a sign and rocks are the scenery.
  'kenney-1-bit-pack': {
    enemy: [
      strip('oneBit', 5, [18, 7], [19, 7], [20, 7], [21, 7]),
      strip('oneBit', 5, [18, 8], [19, 8], [20, 8], [21, 8]),
      strip('oneBit', 5, [18, 9], [19, 9], [20, 9], [21, 9]),
      ...cells('oneBit', [26, 8], [29, 6], [27, 8], [26, 5]),
    ],
    coin: cells('oneBit', [41, 3], [41, 4]),
    gem: cells('oneBit', [32, 10], [33, 10], [34, 10]),
    decor: [...cells('oneBit', [14, 10], [0, 1], [8, 6], [0, 7], [5, 2])],
  },
  // Roguelike Modern City, 16 px tiles with a 1 px margin on an opaque magenta background. The
  // cars and the tall trees are drawn over several tiles (the margin would cut them): they are
  // assembled composed elements (COMPOSITE_SHEETS, GB-100), so only one-tile props are listed here.
  'kenney-roguelike-modern-city-pack': {
    decor: cells('city', [15, 14], [12, 15], [14, 18], [15, 13]),
  },
  // Platformer Art Pixel Redux: free-placed sprites on an opaque blue background.
  'kenney-platformer-art-pixel-redux': {
    enemy: [
      rectStrip('redux', 5, [466, 196, 13, 10], [487, 198, 17, 8]), // green slime
      rectStrip('redux', 6, [464, 235, 17, 13], [485, 237, 20, 11]), // fly
      rectStrip('redux', 8, [556, 258, 18, 15], [577, 260, 21, 13]), // bee
      rectStrip('redux', 5, [555, 288, 19, 11], [579, 288, 17, 11]), // mouse
      rectStrip('redux', 3, [556, 310, 18, 12], [578, 310, 19, 12]), // snail
    ],
    coin: rectStills('redux', [421, 53, 11, 11], [398, 53, 11, 11]),
    gem: rectStills('redux', [421, 215, 11, 9], [375, 215, 11, 9]),
    decor: rectStills(
      'redux',
      [419, 2, 14, 21], // cactus
      [370, 37, 21, 9], // bush
      [419, 81, 15, 11], // red mushroom
      [347, 186, 21, 21], // arrow sign
      [416, 33, 21, 13], // rock
    ),
  },
};
