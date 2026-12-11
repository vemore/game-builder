/**
 * Hand-picked 3D models of the asset packs for the scenery of 3D games (GB-117): the 3D
 * counterpart of `PACK_ROLE_ITEMS`. Four roles: `landmark` (big things: a tree, a building, a
 * tower), `prop` (small things: rocks, barrels, crates), `detail` (tiny things scattered in large
 * numbers on the ground: flowers, grass, pebbles, mushrooms) and `border` (a fence or a wall).
 *
 * Paths are relative to the pack folder (the manifest path without its first segment). An item
 * whose model is not in the manifest (pack not downloaded) is ignored. Never list tiles, roads,
 * floors, modular wall or roof pieces, characters or animations here as a single model: they are
 * no scenery (they only appear as the parts of an assembly, see `parts`).
 *
 * LEAF MODULE: no import.
 */

export const MODEL_ROLES = ['landmark', 'prop', 'detail', 'border'] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

export type Vec3 = readonly [number, number, number];

/**
 * One piece of an assembled model (a windmill made of a tower, a roof and sails). Offsets, scales
 * and the size of the pieces are in the native units of the model files (a Kenney kit is one
 * module = 1 unit): the whole assembly is measured once built and then scaled to the target height
 * of its item, so the offsets never depend on the final size. Pieces of different packs only mix
 * well when their kits share a scale.
 */
export interface ModelPart {
  /** Path inside the pack folder. */
  file: string;
  /** Pack of the piece when it is not the one of the item. */
  pack?: string;
  /** Position of the piece (its own origin) in native units; default [0, 0, 0]. */
  at?: Vec3;
  /** Rotation around the vertical axis, in degrees (three.js `rotation.y`); default 0. */
  rotY?: number;
  /** Uniform scale, or per axis; default 1. */
  scale?: number | Vec3;
  /** The piece turns by itself (a windmill's sails): axis of its own origin, radians per second. */
  spin?: { axis: 'x' | 'y' | 'z'; speed: number };
}

export interface PackModelItem {
  /** Path inside the pack folder, e.g. 'Models/GLB format/building-a.glb'. */
  file: string;
  /** Target height in world units (default per role: `DEFAULT_MODEL_HEIGHT`). */
  height?: number;
  /** `island` layout only: placed on the sea near the coast (boats, ships). */
  water?: boolean;
  /**
   * Only these themes use the item (the theme ids of `THEME_WORLDS_3D`); absent: every theme of
   * the pack. Lets one pack serve a forest and a desert with different lists.
   */
  themes?: readonly string[];
  /** How often the layouts draw it among the models of its role (default 1, 0.3 = rarely). */
  weight?: number;
  /** Scale of `file` itself when `parts` is given (the first piece of the assembly). */
  scale?: number | Vec3;
  /** More pieces: the model is an assembly. `file` is the first piece, standing at the origin. */
  parts?: readonly ModelPart[];
}

/** Default target height of a model of each role, in world units. */
export const DEFAULT_MODEL_HEIGHT: Readonly<Record<ModelRole, number>> = {
  landmark: 4,
  prop: 1.2,
  detail: 0.5,
  border: 1.2,
};

/**
 * 3D packs a theme borrows scenery from besides the packs the classification gave it (a town gets
 * its flowers from the nature kit, a farm has no 3D pack of its own at all). They come after the
 * packs of the theme, and only their curated items are used (never a name search).
 */
export const THEME_EXTRA_MODEL_PACKS: Readonly<Record<string, readonly string[]>> = {
  grassland: ['kenney-nature-kit', 'kenney-minigolf-kit', 'kenney-fantasy-town-kit'],
  forest: ['quaternius-stylized-nature-megakit'],
  farm: [
    'kenney-minigolf-kit',
    'kenney-nature-kit',
    'kenney-cube-pets',
    'kenney-fantasy-town-kit',
    'quaternius-fantasy-props-megakit',
  ],
  desert: ['kenney-nature-kit', 'kenney-survival-kit', 'kenney-pirate-kit'],
  candy: ['kenney-food-kit', 'kenney-holiday-kit'],
  town: ['kenney-nature-kit', 'kenney-survival-kit', 'quaternius-fantasy-props-megakit'],
  dungeon: ['quaternius-fantasy-props-megakit', 'kenney-graveyard-kit'],
  castle: [
    'quaternius-fantasy-props-megakit',
    'kenney-nature-kit',
    'kenney-graveyard-kit',
    'kenney-survival-kit',
  ],
  spooky: ['kenney-nature-kit', 'quaternius-fantasy-props-megakit'],
  animals: ['kenney-nature-kit', 'quaternius-stylized-nature-megakit', 'kenney-fantasy-town-kit'],
  ocean: ['kenney-pirate-kit'],
  industrial: ['kenney-city-kit-roads'],
  space: ['kenney-city-kit-industrial', 'kenney-prototype-kit'],
  scifi: ['kenney-modular-space-kit'],
  racing: ['kenney-marble-kit'],
};

type Roles = Partial<Record<ModelRole, readonly PackModelItem[]>>;

/** Items of one folder: specs are `name`, `name:height` or `name:height:w` (`w` = on the water). */
function items(dir: string, ext: string, specs: readonly string[]): PackModelItem[] {
  return specs.map((spec) => {
    const [name, height, flag] = spec.split(':');
    return {
      file: `${dir}${name}.${ext}`,
      ...(height ? { height: Number(height) } : {}),
      ...(flag === 'w' ? { water: true } : {}),
    };
  });
}
const glb = (specs: readonly string[]) => items('Models/GLB format/', 'glb', specs);
const nature = (specs: readonly string[]) => items('Models/GLTF format/', 'glb', specs);
const qua = (dir: string, specs: readonly string[]) => items(dir, 'gltf', specs);

/** The items of `list` restricted to some themes. */
const only = (themes: readonly string[], list: readonly PackModelItem[]): PackModelItem[] =>
  list.map((i) => ({ ...i, themes }));
/** The items of `list` drawn with a lower or higher frequency. */
const often = (weight: number, list: readonly PackModelItem[]): PackModelItem[] =>
  list.map((i) => ({ ...i, weight }));

const GLB = 'Models/GLB format/';
/** A piece of a Kenney GLB kit. */
const piece = (
  name: string,
  at: Vec3 = [0, 0, 0],
  rotY = 0,
  scale: number | Vec3 = 1,
  spin?: ModelPart['spin'],
): ModelPart => ({
  file: `${GLB}${name}.glb`,
  ...(at[0] || at[1] || at[2] ? { at } : {}),
  ...(rotY ? { rotY } : {}),
  ...(scale !== 1 ? { scale } : {}),
  ...(spin ? { spin } : {}),
});

/** An assembly of Kenney GLB pieces: the first piece is the item's `file`. */
function assembled(
  height: number,
  pieces: readonly ModelPart[],
  extra: Partial<PackModelItem> = {},
): PackModelItem {
  const [first, ...rest] = pieces as [ModelPart, ...ModelPart[]];
  return {
    file: first.file,
    height,
    ...(first.scale ? { scale: first.scale } : {}),
    parts: rest,
    ...extra,
  };
}

// --- Assemblies ---------------------------------------------------------------------------------

const WIND: ModelPart['spin'] = { axis: 'x', speed: 0.9 };

/** A stone windmill: a tower of three blocks, a pointed roof, the sails turning on its front. */
const WINDMILL_TOWN = assembled(
  8,
  [
    piece('wall-block', [0, 0, 0], 0, [1.7, 1.1, 1.7]),
    piece('wall-block', [0, 1.1, 0], 0, [1.45, 1, 1.45]),
    piece('roof-high-point', [0, 2.1, 0], 0, [1.55, 1.5, 1.55]),
    piece('windmill', [1.0, 2.0, 0], 0, 1.15, WIND),
    piece('wall-door', [0, 0, 0.375], -90, 1.1),
    piece('wall-window-glass', [0, 1.1, 0.385], -90, 0.8),
  ],
  { weight: 0.5 },
);

/** A timber watermill: a long house with a gable roof and a wheel on one side. */
const WATERMILL_TOWN = assembled(
  5,
  [
    piece('wall-wood-block', [0, 0, 0], 0, [1.9, 1.3, 1.5]),
    piece('roof-high-point', [0, 1.3, 0], 0, [1.85, 1.4, 1.5]),
    piece('watermill', [1.38, 0.9, 0], 0, 1, WIND),
    piece('wall-wood-door', [0.45, 0, 0.295], -90, 1.1),
    piece('wall-wood-window-shutters', [-0.5, 0.45, 0.325], -90, 0.7),
  ],
  { weight: 0.4 },
);

const TOWER_SQUARE = assembled(8, [
  piece('tower-square-base', [0, 0, 0], 0, [1.4, 1, 1.4]),
  piece('tower-square-mid-door', [0, 1, 0], 0, [1.4, 1, 1.4]),
  piece('tower-square-mid-windows', [0, 2, 0], 0, [1.4, 1, 1.4]),
  piece('tower-square-top', [0, 3, 0], 0, [1.4, 1, 1.4]),
  piece('tower-square-roof', [0, 3.3, 0], 0, [1.4, 1, 1.4]),
]);
const TOWER_HEX = assembled(7, [
  piece('tower-hexagon-base'),
  piece('tower-hexagon-mid', [0, 1.31, 0]),
  piece('tower-hexagon-roof', [0, 1.77, 0]),
]);
const KEEP = assembled(
  7,
  [
    piece('tower-square-base', [0, 0, 0], 0, [1.6, 1, 1.6]),
    piece('tower-square-mid-windows', [0, 1, 0], 0, [1.6, 1, 1.6]),
    piece('tower-square-top-roof-high', [0, 2, 0], 0, [1.6, 1, 1.6]),
    piece('tower-square-base', [-0.9, 0, -0.9]),
    piece('tower-square-mid', [-0.9, 1, -0.9]),
    piece('tower-square-roof', [-0.9, 2, -0.9]),
    piece('tower-square-base', [0.9, 0, -0.9]),
    piece('tower-square-mid', [0.9, 1, -0.9]),
    piece('tower-square-roof', [0.9, 2, -0.9]),
  ],
  { weight: 0.6 },
);

const MAUSOLEUM = assembled(4.6, [
  piece('crypt-large'),
  piece('crypt-large-roof', [0, 1, 0]),
  piece('crypt-large-door', [0, 0, 1.21]),
]);
const CHAPEL_TOMB = assembled(3.8, [
  piece('crypt-small'),
  piece('crypt-small-roof', [0, 1, 0]),
  piece('crypt-door', [0, 0, 0.71]),
]);

// --- The table ----------------------------------------------------------------------------------

export const PACK_MODEL_ITEMS: Readonly<Record<string, Roles>> = {
  'kenney-platformer-kit': {
    landmark: nature(['tree:4.5']),
    prop: nature(['rocks:1.2', 'crate:1.1', 'barrel:1.2']),
    detail: nature(['flowers:0.5', 'mushrooms:0.5', 'sign:1', 'flag:1.6']),
    border: nature(['fence:1', 'hedge:1.1']),
  },
  'kenney-minigolf-kit': {
    // A complete windmill (tower, roof, sails), no golf base.
    landmark: glb(['structure-windmill:7']),
  },
  'kenney-nature-kit': {
    landmark: [
      ...only(
        ['grassland', 'forest', 'town', 'farm', 'castle', 'animals'],
        nature([
          'tree_oak:5',
          'tree_detailed:5',
          'tree_default:4.5',
          'tree_pineTallA:6',
          'tree_pineRoundA:5',
          'tree_fat:4.5',
        ]),
      ),
      ...only(['desert'], nature(['statue_obelisk:5', 'tree_palmTall:5.5', 'cactus_tall:3.5'])),
      ...only(['desert'], nature(['tree_palmDetailedTall:6', 'rock_tallA:3.2'])),
    ],
    prop: [
      ...nature(['rock_largeA:1.6', 'plant_bushLarge:1.4', 'log_large:1', 'stump_round:0.8']),
      ...only(['desert'], nature(['cactus_short:1.3', 'rock_largeB:1.4', 'statue_column:2.5'])),
      ...only(['desert', 'castle'], nature(['campfire_logs:0.6'])),
      ...only(['farm'], nature(['log_stack:0.9'])),
    ],
    detail: [
      ...only(
        ['town', 'grassland', 'farm', 'forest', 'castle', 'animals'],
        nature(['flower_redA:0.45', 'flower_purpleA:0.4', 'flower_yellowA:0.4']),
      ),
      ...only(
        ['town', 'grassland', 'farm', 'forest', 'castle', 'animals', 'spooky'],
        nature(['grass_large:0.5', 'mushroom_tanGroup:0.4']),
      ),
      ...only(['grassland', 'forest', 'spooky', 'animals'], nature(['mushroom_redGroup:0.5'])),
      ...only(['town', 'grassland', 'forest'], nature(['plant_bush:0.6'])),
      ...only(
        ['farm', 'town'],
        nature(['crop_pumpkin:0.45', 'crops_wheatStageB:0.9', 'crop_melon:0.4']),
      ),
      ...only(['farm'], nature(['crops_cornStageD:1.6', 'crop_carrot:0.4', 'crop_turnip:0.4'])),
      ...only(
        ['desert'],
        nature([
          'cactus_short:0.7',
          'rock_smallA:0.5',
          'rock_smallFlatA:0.3',
          'plant_flatTall:0.5',
          'pot_large:0.6',
          'stump_oldTall:0.9',
        ]),
      ),
    ],
    border: nature(['fence_simple:1.2']),
  },
  'kenney-survival-kit': {
    prop: [
      ...glb(['campfire-pit:0.7', 'tree-log:0.9', 'barrel:1.1', 'box-large:1']),
      ...only(['desert'], glb(['rock-sand-a:1.2', 'rock-sand-b:1'])),
    ],
    detail: [
      ...glb(['signpost:1.5', 'bucket:0.4']),
      ...only(['forest', 'town', 'castle'], glb(['grass-large:0.6'])),
      ...only(['desert'], glb(['rock-flat:0.3'])),
    ],
    border: glb(['fence-fortified:1.5', 'fence:1.2']),
  },
  'kenney-mini-forest': {
    landmark: glb(['tree-high:5', 'tree:4', 'tent:2.5']),
    prop: glb(['rocks-low:0.8', 'stones:0.6']),
    detail: glb(['plant:0.7', 'stones:0.4']),
  },
  'quaternius-stylized-nature-megakit': {
    landmark: qua('glTF/', [
      'CommonTree_1:5.5',
      'CommonTree_5:5.5',
      'Pine_1:6.5',
      'CommonTree_3:5.5',
      'Pine_3:6',
      'TwistedTree_1:5',
      'CommonTree_2:5',
      'CommonTree_4:5',
    ]),
    prop: qua('glTF/', [
      'Rock_Medium_1:1.2',
      'Bush_Common_Flowers:1',
      'Rock_Medium_2:1.2',
      'Bush_Common:1.2',
    ]),
    detail: qua('glTF/', [
      'Mushroom_Common:0.4',
      'Fern_1:0.7',
      'Flower_3_Group:0.5',
      'Pebble_Round_3:0.2',
      'Mushroom_Laetiporus:0.5',
      'Grass_Common_Tall:0.8',
      'Clover_1:0.2',
      'Pebble_Round_2:0.2',
    ]),
  },
  'kenney-mini-dungeon': {
    landmark: glb(['column:3.5']),
    prop: glb(['barrel:1', 'chest:0.9', 'pot:0.8', 'rocks:0.8']),
    detail: glb(['rocks:0.6', 'stones:0.4', 'pot:0.7', 'trap:0.4', 'banner:1.5', 'potion:0.4']),
  },
  'kenney-modular-dungeon-kit': {
    landmark: glb(['gate-door:5', 'gate-metal-bars:5', 'gate:5', 'template-detail:4.5']),
    border: glb(['template-wall:2.5']),
  },
  'kenney-modular-cave-kit': {
    landmark: glb(['template-detail:4']),
  },
  'kenney-castle-kit': {
    landmark: [
      TOWER_SQUARE,
      KEEP,
      TOWER_HEX,
      ...often(0.5, glb(['tower-slant-roof:6', 'siege-tower:6.5'])),
      ...often(0.4, glb(['siege-trebuchet:5'])),
      ...glb(['tree-large:5']),
    ],
    prop: [
      ...glb(['siege-catapult:2.8', 'siege-ballista:2.2', 'siege-ram:2.4', 'flag-wide:2.8']),
      ...glb(['rocks-large:1.2', 'tree-small:3.2']),
    ],
    detail: glb(['rocks-small:0.7', 'tree-log:0.5', 'flag:1.6']),
    border: glb(['wall:2.4', 'wall-narrow-wood-fence:1.6']),
  },
  'kenney-tower-defense-kit': {
    landmark: glb(['tower-square-build-d:5', 'tower-round-build-f:5']),
    prop: glb(['weapon-cannon:1.2']),
    detail: glb(['weapon-ammo-cannonball:0.3']),
  },
  'kenney-retro-medieval-kit': {
    prop: glb(['barrels:1.2', 'detail-crate:1', 'detail-barrel:1']),
  },
  'quaternius-medieval-village-megakit': {
    prop: qua('glTF/', ['Prop_Wagon:1.7', 'Prop_Crate:1']),
    border: qua('glTF/', ['Prop_WoodenFence_Single:1.2', 'Prop_MetalFence_Simple:1.4']),
  },
  'quaternius-fantasy-props-megakit': {
    landmark: [
      ...only(['dungeon'], qua('Exports/glTF/', ['Cage_Small:1.8'])),
      ...only(['town', 'farm'], qua('Exports/glTF/', ['Stall_Empty:3'])),
    ],
    prop: [
      ...only(
        ['dungeon'],
        qua('Exports/glTF/', [
          'CandleStick_Stand:1.8',
          'Anvil_Log:1.2',
          'Dummy:1.9',
          'Chest_Wood:0.8',
          'WeaponStand:1.4',
          'Crate_Metal:1',
        ]),
      ),
      ...only(
        ['castle'],
        qua('Exports/glTF/', ['Barrel_Holder:1.3', 'WeaponStand:1.5', 'Dummy:1.9']),
      ),
      ...only(['castle', 'town', 'farm'], qua('Exports/glTF/', ['Stall_Cart_Empty:2.3'])),
      ...only(['town', 'farm'], qua('Exports/glTF/', ['Barrel_Holder:1.4', 'Crate_Wooden:1'])),
      ...only(['farm'], qua('Exports/glTF/', ['FarmCrate_Carrot:0.9', 'Barrel_Apples:1.1'])),
      ...qua('Exports/glTF/', ['Barrel:1.1']),
    ],
    detail: [
      ...only(['town', 'farm', 'castle', 'dungeon'], qua('Exports/glTF/', ['Bucket_Wooden_1:0.4'])),
      ...only(['town', 'farm'], qua('Exports/glTF/', ['FarmCrate_Apple:0.4', 'Bench:0.9'])),
      ...only(
        ['dungeon'],
        qua('Exports/glTF/', ['Vase_2:0.7', 'Bag:0.7', 'Chain_Coil:0.1', 'Coin_Pile:0.15']),
      ),
      ...only(['spooky'], qua('Exports/glTF/', ['Chain_Coil:0.1'])),
    ],
  },
  'kenney-fantasy-town-kit': {
    landmark: [
      WINDMILL_TOWN,
      ...glb(['tree-high-round:5']),
      WATERMILL_TOWN,
      ...glb(['stall-green:3']),
      ...often(0.6, glb(['fountain-round-detail:1.8'])),
      ...only(['farm'], glb(['stall-red:3'])),
    ],
    prop: [
      ...glb(['cart:1.5', 'lantern:2.3', 'rock-large:1.3', 'stall-bench:0.8']),
      ...only(['town'], glb(['pillar-stone:2'])),
    ],
    detail: glb(['rock-small:0.6', 'stall-stool:0.5']),
    border: glb(['fence:1', 'hedge-large:1.1']),
  },
  'kenney-mini-shop': {
    detail: glb(['display-flowers:0.9']),
  },
  'kenney-city-kit-suburban': {
    landmark: glb([
      'building-type-b:6.5',
      'building-type-l:6',
      'building-type-t:6.5',
      'building-type-a:7',
      'building-type-d:7',
      'building-type-h:7',
      'building-type-p:7',
    ]),
    prop: glb(['tree-large:4.5', 'tree-small:3', 'planter:0.8']),
    detail: glb(['planter:0.7']),
    border: glb(['fence:1']),
  },
  'kenney-city-kit-commercial': {
    landmark: glb([
      'building-skyscraper-a:13',
      'building-skyscraper-b:18',
      'building-skyscraper-d:22',
      'building-n:11',
      'building-l:10',
      'building-a:7',
      'building-skyscraper-c:14',
      'building-f:9',
      'building-skyscraper-e:18',
      'building-k:8',
    ]),
    prop: glb(['detail-parasol-a:2.2']),
    detail: glb(['detail-parasol-b:2.2']),
  },
  'kenney-modular-buildings': {
    landmark: glb(['building-sample-tower-a:12', 'building-sample-tower-b:12']),
  },
  'kenney-city-kit-roads': {
    prop: glb([
      'traffic-light:3.2',
      'light-curved:4.5',
      'road-sign-stop:3',
      'road-sign-street:3',
      'dumpster:1.4',
      'light-square:4.5',
      'electricity-pole:3.8',
    ]),
    detail: glb(['construction-cone:0.7', 'construction-light:1.1', 'road-sign-warning:2.2']),
    border: glb(['construction-barrier:0.9']),
  },
  'kenney-city-kit-industrial': {
    landmark: [
      ...glb(['building-m:9', 'building-c:7', 'building-l:9', 'water-tower:12']),
      ...glb(['chimney-large:12', 'building-a:8', 'building-h:8', 'building-r:8']),
      ...often(0.5, glb(['windmill:11'])),
    ],
    prop: glb(['shipping-container-a:2.4', 'detail-tank-large:2.2', 'detail-tank:2']),
    detail: glb(['solar-panel-landscape-group:1.2']),
  },
  'kenney-factory-kit': {
    landmark: [
      ...often(0.5, glb(['crane:6'])),
      ...glb(['robot-arm-a:4', 'hopper-high-square:3.5']),
    ],
    prop: glb(['machine:3', 'scanner-high:3.2', 'box-large:1']),
    detail: glb([
      'box-small:0.8',
      'cone:0.7',
      'warning-traffic:1.6',
      'cog-a:0.8',
      'warning-orange:1.4',
      'conveyor-long:0.6',
    ]),
    border: glb(['structure-yellow-high:1.5']),
  },
  'kenney-space-station-kit': {
    landmark: glb(['container-tall:3.5', 'display-wall:3.5', 'computer-wide:2.5']),
    prop: glb([
      'rocks:1.2',
      'table-display-planet:1.8',
      'skip-rocks:1.4',
      'pipe-ring-colored:1.2',
      'computer:1.4',
      'skip:1',
    ]),
    detail: glb(['rocks:0.5', 'chair:0.9', 'container:0.9', 'pipe-ring:0.8']),
    border: glb(['rail:1']),
  },
  'kenney-modular-space-kit': {
    landmark: glb(['gate:5', 'gate-lasers:5', 'gate-door:5']),
    detail: glb(['cables:0.1']),
  },
  'quaternius-modular-scifi-megakit': {
    landmark: qua('glTF/Columns/', ['Column_Astra:5', 'Column_Pipes:5', 'Column_Large_Straight:5']),
    prop: qua('glTF/Props/', [
      'Prop_Crate3:1.2',
      'Prop_Barrel_Large:1.3',
      'Prop_Computer:1.4',
      'Prop_Crate4:1.2',
      'Prop_Chest:1',
    ]),
    detail: qua('glTF/Props/', ['Prop_Light_Floor:0.6', 'Prop_Vent_Small:0.4', 'Prop_Cable_1:0.2']),
    border: qua('glTF/Platforms/', ['Platform_Rails_2:1']),
  },
  'kenney-watercraft-kit': {
    landmark: glb([
      'boat-house-a:3.5:w',
      'ship-large:5.5:w',
      'boat-house-c:3.5:w',
      'ship-ocean-liner:5:w',
    ]),
    prop: glb([
      'buoy:1.2:w',
      'buoy-flag:1.6:w',
      'boat-sail-a:3:w',
      'boat-fishing-small:2:w',
      'boat-row-small:1:w',
    ]),
  },
  'kenney-pirate-kit': {
    landmark: [
      ...glb(['palm-straight:5', 'palm-detailed-bend:5', 'tower-complete-large:9']),
      ...often(0.5, glb(['tower-complete-small:7', 'castle-gate:5.5', 'ship-wreck:5'])),
      ...glb(['palm-bend:5', 'ship-pirate-medium:6:w']),
    ],
    prop: glb([
      'barrel:1',
      'chest:0.9',
      'crate-bottles:1',
      'cannon-mobile:1.2',
      'crate:1',
      'rocks-sand-a:1',
    ]),
    detail: glb([
      'grass-plant:0.5',
      'bottle:0.5',
      'rocks-sand-b:0.6',
      'tool-shovel:0.9',
      'cannon-ball:0.4',
      'hole:0.15',
    ]),
    border: glb(['castle-wall:2.8']),
  },
  'kenney-holiday-kit': {
    landmark: glb([
      'tree-snow-a:5.5',
      'tree-snow-b:5.5',
      'tree-snow-c:5',
      'tree-decorated-snow:6',
      'rocks-large:2.2',
    ]),
    prop: [
      ...glb(['snowman:1.8', 'present-a-cube:0.8', 'sled:0.8', 'snow-pile:0.7']),
      ...glb(['lantern:1.8', 'bench:0.9']),
    ],
    detail: [
      ...glb(['present-b-round:0.5', 'snow-bunker:0.6', 'rocks-medium:0.7']),
      ...only(['winter'], glb(['candy-cane-red:1', 'reindeer:1.1', 'nutcracker:1'])),
      ...only(['candy'], glb(['candy-cane-green:1', 'gingerbread-man:0.9'])),
    ],
    border: [...glb(['cabin-fence:1']), ...only(['candy'], glb(['candy-cane-red:1.3']))],
  },
  'kenney-graveyard-kit': {
    // Graveyard landmarks and props only suit the graveyard and the dungeon: a castle borrows its
    // details from this pack, not its tombs. The tombs are rarer so a spooky yard is not all crypts.
    landmark: [
      ...only(
        ['spooky', 'dungeon'],
        [...often(0.35, [MAUSOLEUM, CHAPEL_TOMB]), ...often(0.5, glb(['crypt:3']))],
      ),
      ...only(['spooky', 'dungeon'], glb(['pine-fall:5', 'pine-crooked:5', 'trunk-long:2.6'])),
      ...only(
        ['spooky', 'dungeon'],
        glb(['lightpost-all:3.8', 'cross-column:3.5', 'pillar-obelisk:3.5']),
      ),
    ],
    prop: only(
      ['spooky', 'dungeon'],
      glb([
        'gravestone-cross-large:1.5',
        'gravestone-roof:1.2',
        'gravestone-wide:1',
        'gravestone-broken:0.8',
        'pumpkin-tall-carved:0.9',
        'character-ghost:1.4',
        'coffin:0.8',
        'altar-stone:1',
      ]),
    ),
    detail: [
      ...only(
        ['spooky', 'dungeon'],
        glb(['candle-multiple:0.4', 'grave:0.25', 'pumpkin-carved:0.7']),
      ),
      ...glb(['rocks-tall:1.2']),
      ...glb(['lantern-glass:0.8', 'shovel-dirt:1.1', 'bench:0.9', 'debris-wood:0.25']),
      ...glb(['fire-basket:0.5']),
      ...only(['castle', 'dungeon'], glb(['hay-bale:0.8'])),
    ],
    border: glb(['iron-fence:1.4', 'iron-fence-border:1.3', 'stone-wall:1.4']),
  },
  'kenney-food-kit': {
    landmark: [
      ...only(
        ['food'],
        glb([
          'cake-birthday:3.5',
          'burger-cheese-double:3.5',
          'watermelon:3',
          'pineapple:4',
          'broccoli:4',
          'mushroom:3',
        ]),
      ),
      ...only(
        ['candy'],
        glb(['cake-birthday:4', 'ice-cream:4.5', 'lollypop:5', 'cupcake:3.5', 'donut-sprinkles:3']),
      ),
    ],
    prop: [
      ...only(
        ['food'],
        glb(['apple:1', 'tomato:1', 'eggplant:1.2', 'croissant:0.9', 'soda-can:1.3', 'pumpkin:1']),
      ),
      ...only(
        ['candy'],
        glb(['popsicle-chocolate:1.8', 'sundae:1.4', 'muffin:1', 'donut-chocolate:1']),
      ),
    ],
    detail: [
      ...only(
        ['food'],
        glb(['egg:0.4', 'cookie:0.4', 'carrot:0.7', 'lemon:0.5', 'pear:0.6', 'strawberry:0.4']),
      ),
      ...only(
        ['candy'],
        glb(['candy-bar:0.6', 'chocolate:0.5', 'strawberry:0.5', 'cherries:0.5', 'cookie:0.8']),
      ),
    ],
    border: only(['food'], glb(['loaf-baguette:1.6'])),
  },
  'kenney-toy-car-kit': {
    landmark: glb(['gate-finish:4.5']),
    prop: glb(['item-box:1.2']),
    detail: glb(['item-banana:0.6', 'item-coin-gold:0.8']),
  },
  'kenney-car-kit': {
    landmark: glb(['firetruck:2.8', 'tractor-shovel:2.4', 'truck:2.6']),
    prop: glb(['taxi:1.4', 'police:1.4', 'van:1.8', 'hatchback-sports:1.3', 'cone:0.8']),
    detail: glb(['cone-flat:0.3', 'debris-tire:0.6', 'wheel-racing:0.7']),
  },
  'kenney-train-kit': {
    landmark: glb(['train-locomotive-a:3']),
  },
  'kenney-mini-skate': {
    landmark: glb(['half-pipe:3']),
    prop: glb(['ramp:1.2', 'obstacle-box:1']),
    detail: glb(['bench:0.9', 'pallet:0.3']),
    border: glb(['fence:1', 'rail-low:0.8']),
  },
  'kenney-marble-kit': {
    landmark: [
      ...only(['racing'], glb(['banner-high:5'])),
      ...only(['abstract'], glb(['helix-large-left:5', 'funnel:3', 'tunnel:3'])),
      ...only(['abstract'], glb(['fan-standing-four:3.5'])),
    ],
  },
  'kenney-cube-pets': {
    landmark: [
      ...only(['animals'], glb(['animal-elephant:4', 'animal-giraffe:4.5', 'animal-lion:3.5'])),
      ...only(['farm'], glb(['animal-cow:2.2'])),
    ],
    prop: [
      ...only(
        ['animals'],
        glb([
          'animal-cow:1.4',
          'animal-pig:1.2',
          'animal-dog:1.2',
          'animal-tiger:1.4',
          'animal-monkey:1.2',
          'animal-bunny:1',
        ]),
      ),
      ...only(['farm'], glb(['animal-cow:1.4', 'animal-pig:1.1', 'animal-hog:1.2'])),
    ],
    detail: [
      ...only(['animals'], glb(['animal-chick:0.6', 'animal-cat:0.9', 'animal-parrot:0.7'])),
      ...only(['farm'], glb(['animal-chick:0.7'])),
    ],
  },
  'kenney-prototype-kit': {
    landmark: glb(['column-triangle:5', 'figurine-large:3.5']),
    prop: [
      ...glb(['crate-color:1.2', 'shape-cube-rounded:1.1', 'target-a-round:1.5']),
      ...only(['abstract'], glb(['flag:2.4', 'animal-horse:1.4', 'vehicle:1.4'])),
    ],
    detail: glb([
      'coin:0.6',
      'number-5:1.5',
      'number-3:1.5',
      'hat-cap:0.5',
      'lever-single:1',
      'shape-hexagon:0.8',
    ]),
    border: glb(['wall-low:1', 'wall-round-low:1']),
  },
  'kenney-mini-arcade': {
    landmark: glb(['arcade-machine:3']),
  },
};

/**
 * Models the name search (the fallback after the hand-picked items) must never take: pieces of
 * modular kits (a windmill's sails without the mill, wall and roof tiles), scaffolds and hollow
 * frames that read as broken scenery. Patterns are matched on the file name without extension,
 * case-insensitive, `*` standing for any run of characters.
 */
export const PACK_MODEL_REJECTS: Readonly<Record<string, readonly string[]>> = {
  'kenney-fantasy-town-kit': [
    'windmill',
    'watermill*',
    'wheel',
    'blade',
    'chimney*',
    'banner-*',
    'fence-broken',
    'fence-curved',
    'fence-gate',
    'wall*',
    'roof*',
    'stairs*',
    'planks*',
    'poles*',
    'pillar-wood',
    'road*',
    'fountain-center',
    'fountain-corner*',
    'fountain-curved',
    'fountain-edge',
    'hedge-gate',
    'hedge-curved',
    'hedge-large-*',
    'balcony*',
    'overhang',
  ],
  'kenney-survival-kit': ['tent*', 'structure*', 'campfire-stand', 'fence-doorway', 'floor*'],
  'kenney-mini-forest': ['building-structure', 'fence', 'bridge', 'platform', 'target', 'weapon-*'],
  'kenney-nature-kit': [
    'cliff*',
    'ground*',
    'path*',
    'bridge*',
    'platform*',
    'tent_smallOpen',
    'tree_fat_darkh',
    'lily*',
    'hanging_moss',
  ],
  'kenney-platformer-kit': ['treeSnow', 'block*', 'bridge*', 'platform*'],
  'kenney-mini-dungeon': [
    'wood-structure*',
    'wood-support',
    'wall*',
    'dirt',
    'floor*',
    'stairs',
    'gate',
  ],
  'kenney-modular-dungeon-kit': [
    'corridor*',
    'room*',
    'stairs*',
    'template-floor*',
    'template-wall-*',
  ],
  'kenney-modular-cave-kit': ['corridor*', 'room*', 'stairs*', 'template-floor*', 'template-wall*'],
  'kenney-castle-kit': [
    'tower-square*',
    'tower-hexagon-*',
    'tower-base',
    'tower-top',
    'ground*',
    'wall-corner*',
    'wall-doorway',
    'wall-half*',
    'wall-narrow',
    'wall-narrow-corner',
    'wall-narrow-gate',
    'wall-narrow-stairs*',
    'wall-narrow-wood',
    'wall-pillar',
    'wall-stud',
    'wall-to-narrow',
    'bridge-*',
    'stairs-*',
    'door',
    'gate',
    'metal-gate',
    '*-demolished',
    'flag-banner-*',
    'tree-trunk',
  ],
  'kenney-retro-medieval-kit': [
    'tree*',
    'column*',
    'battlement*',
    'wall-*',
    'structure*',
    'tower*',
  ],
  'kenney-tower-defense-kit': [
    'tile-*',
    'snow-*',
    'spawn-*',
    'enemy-*',
    'tower-*-bottom-*',
    'tower-*-middle-*',
    'tower-*-top-*',
    'tower-*-roof-*',
    'tower-round-base',
    'tower-round-crystals',
    'wood-structure*',
  ],
  'kenney-city-kit-roads': [
    'construction-fence',
    'bridge-*',
    'sign-highway*',
    'electricity-wires*',
  ],
  'kenney-city-kit-suburban': ['fence-low', 'driveway*', 'path*', 'fence-*'],
  'kenney-city-kit-commercial': ['low-detail-building-*', 'detail-awning*', 'detail-overhang*'],
  'kenney-modular-buildings': ['building-sample-house-*', 'building-block*', 'building-corner*'],
  'kenney-building-kit': ['*'],
  'kenney-factory-kit': ['catwalk-*', 'pipe-*', 'indicator-*', 'arrow*', 'oopi', 'machine-bed'],
  'kenney-space-station-kit': [
    'structure*',
    'wall*',
    'floor*',
    'door*',
    'balcony*',
    'stairs*',
    'bed*',
  ],
  'kenney-modular-space-kit': ['corridor*', 'template-*', 'stairs*', 'room-*'],
  'kenney-pirate-kit': [
    'structure*',
    'tower-watch',
    'tower-base*',
    'tower-middle*',
    'tower-roof',
    'tower-top',
    'mast*',
    'platform*',
    'patch-*',
    'grass-patch',
    'ship-ghost',
  ],
  'kenney-watercraft-kit': [
    'gate*',
    'ramp*',
    'arrow*',
    'boat-speed-*',
    'cargo-pile-*',
    'ship-small-ghost',
  ],
  'kenney-graveyard-kit': [
    'crypt-large',
    'crypt-small',
    'crypt-*',
    'road',
    'brick-wall-*',
    'iron-fence-bar',
    'border-pillar',
    'pillar-small',
    'pillar-square',
    'pillar-large',
    'character-keeper',
    'character-skeleton',
    'character-vampire',
    'character-zombie',
    'trunk',
  ],
  'kenney-holiday-kit': [
    'cabin-wall*',
    'cabin-roof*',
    'cabin-corner*',
    'cabin-door*',
    'cabin-window*',
    'floor-*',
    'snow-flat*',
    'train*',
    'sock-*',
    'snowflake-*',
  ],
  'kenney-marble-kit': ['tree*', 'straight*', 'curve*', 'ramp*', 'slant*', 'split*', 'support*'],
  'kenney-toy-car-kit': ['track-*', 'supports*', 'smoke', 'gate', 'vehicle-*'],
  'kenney-train-kit': ['railroad-*', 'spline-*', 'track-*'],
  'kenney-cube-pets': ['animal-caterpillar', 'animal-fish'],
  'kenney-prototype-kit': ['door*', 'floor*', 'stairs*', 'indicator-*', 'weapon-*', 'pipe-*'],
  'kenney-brick-kit': ['*'],
  'kenney-mini-shop': ['wall*', 'floor*', 'column', 'shelf*', 'freezer*', 'character-*'],
  'kenney-minigolf-kit': ['windmill'],
  'quaternius-medieval-village-megakit': [
    'wall*',
    'roof*',
    'floor*',
    'door*',
    'window*',
    'overhang*',
    'corner*',
    'balcony*',
    'holecover*',
    'prop_vine*',
    'prop_brick*',
    'prop_support',
    'prop_chimney*',
  ],
  'quaternius-fantasy-props-megakit': ['chandelier', 'torch_metal', 'lantern_wall', 'shield_*'],
  'quaternius-modular-scifi-megakit': [
    'wall*',
    'top*',
    'bottom*',
    'shortwall*',
    'door*',
    'alien_*',
  ],
};

/** True when the name search must skip the model `file` (a path inside the pack folder). */
export function isRejectedModel(packId: string, file: string): boolean {
  const patterns = PACK_MODEL_REJECTS[packId];
  if (!patterns) return false;
  const name = (file.split('/').pop() ?? file).replace(/\.(glb|gltf)$/i, '').toLowerCase();
  return patterns.some((p) => {
    const re = new RegExp(
      `^${p
        .toLowerCase()
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/\*/g, '.*')}$`,
    );
    return re.test(name);
  });
}

/** Role of a model slot key (`landmark`, `landmark2`, `prop3`, `detail4`, `border`), else null. */
export function roleOfModelSlot(key: string): ModelRole | null {
  const m = /^(landmark|prop|detail|border)\d*$/.exec(key);
  return m ? (m[1] as ModelRole) : null;
}
