/**
 * Hand-picked 3D models of the asset packs for the scenery of 3D games (GB-117): the 3D
 * counterpart of `PACK_ROLE_ITEMS`. Three roles: `landmark` (big things: a tree, a building, a
 * tower), `prop` (small things: rocks, barrels, crates) and `border` (a fence or a wall).
 *
 * Paths are relative to the pack folder (the manifest path without its first segment). An item
 * whose model is not in the manifest (pack not downloaded) is ignored. Never list tiles, roads,
 * floors, modular wall or roof pieces, characters or animations here: they are no scenery.
 *
 * LEAF MODULE: no import.
 */

export const MODEL_ROLES = ['landmark', 'prop', 'border'] as const;
export type ModelRole = (typeof MODEL_ROLES)[number];

export interface PackModelItem {
  /** Path inside the pack folder, e.g. 'Models/GLB format/building-a.glb'. */
  file: string;
  /** Target height in world units (default per role: `DEFAULT_MODEL_HEIGHT`). */
  height?: number;
  /** `island` layout only: placed on the sea near the coast (boats, ships). */
  water?: boolean;
}

/** Default target height of a model of each role, in world units. */
export const DEFAULT_MODEL_HEIGHT: Readonly<Record<ModelRole, number>> = {
  landmark: 4,
  prop: 1.2,
  border: 1.2,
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

export const PACK_MODEL_ITEMS: Readonly<Record<string, Roles>> = {
  'kenney-platformer-kit': {
    landmark: nature(['tree:4.5']),
    prop: nature(['rocks:1', 'mushrooms:0.8', 'flowers:0.8', 'crate:1.2', 'barrel:1.2']),
    border: nature(['fence:1', 'hedge:1.2']),
  },
  'kenney-nature-kit': {
    landmark: nature([
      'tree_default:4.5',
      'tree_oak:5',
      'tree_pineRoundA:5',
      'tree_fat:4.5',
      'tree_pineTallA:6',
      'tree_detailed:5',
    ]),
    prop: nature([
      'rock_largeA:1.6',
      'plant_bushLarge:1.4',
      'mushroom_redGroup:0.8',
      'log_large:1',
      'stump_round:0.8',
      'rock_smallA:0.8',
    ]),
    border: nature(['fence_simple:1.2']),
  },
  'kenney-survival-kit': {
    landmark: glb(['tent:3']),
    prop: glb(['barrel:1.1', 'campfire-pit:0.7', 'box-large:1', 'rock-a:1']),
    border: glb(['fence:1.3']),
  },
  'kenney-mini-forest': {
    landmark: glb(['tree-high:5', 'tree:4', 'tent:2.5']),
    prop: glb(['rocks-low:0.8', 'stones:0.6', 'plant:0.8']),
    border: glb(['fence:1.2']),
  },
  'quaternius-stylized-nature-megakit': {
    landmark: qua('glTF/', [
      'CommonTree_1:5',
      'CommonTree_3:5.5',
      'Pine_1:6',
      'Pine_3:6',
      'TwistedTree_1:5',
      'CommonTree_5:5',
    ]),
    prop: qua('glTF/', [
      'Rock_Medium_1:1.2',
      'Bush_Common:1.2',
      'Mushroom_Common:0.6',
      'Fern_1:0.8',
      'Rock_Medium_2:1.2',
      'Flower_3_Group:0.5',
    ]),
  },
  'kenney-mini-dungeon': {
    landmark: glb(['column:3.5', 'wood-structure:3']),
    prop: glb([
      'barrel:1',
      'chest:0.9',
      'pot:0.8',
      'rocks:0.8',
      'stones:0.6',
      'banner:1.4',
      'table:1',
    ]),
    border: glb(['wall:2.2']),
  },
  'kenney-castle-kit': {
    landmark: glb(['tower-square:8', 'siege-trebuchet:5', 'siege-catapult:3.5', 'tree-large:5']),
    prop: glb(['rocks-large:1.2', 'flag:2.4', 'rocks-small:0.7']),
    border: glb(['wall:2.4']),
  },
  'kenney-retro-medieval-kit': {
    landmark: glb(['tree-large:5']),
    prop: glb(['barrels:1.2', 'detail-crate:1', 'detail-barrel:1']),
    border: glb(['wall-low:1.6', 'battlement:1.8']),
  },
  'quaternius-medieval-village-megakit': {
    prop: qua('glTF/', ['Prop_Wagon:1.8', 'Prop_Crate:1']),
    border: qua('glTF/', ['Prop_WoodenFence_Single:1.2', 'Prop_MetalFence_Simple:1.4']),
  },
  'quaternius-fantasy-props-megakit': {
    prop: qua('Exports/glTF/', [
      'Barrel:1.1',
      'Crate_Wooden:1',
      'Bench:0.9',
      'Cauldron:1',
      'FarmCrate_Apple:0.9',
      'Stall_Cart_Empty:1.6',
    ]),
  },
  'kenney-fantasy-town-kit': {
    landmark: glb(['windmill:9', 'watermill:6', 'tree-high:5', 'stall:3']),
    prop: glb(['cart:1.5', 'lantern:1.6', 'rock-large:1.2', 'stall-bench:0.9']),
    border: glb(['fence:1.2', 'hedge:1.2']),
  },
  'kenney-city-kit-suburban': {
    landmark: glb([
      'building-type-a:7',
      'building-type-d:7',
      'building-type-h:7',
      'building-type-l:7',
      'building-type-p:7',
      'building-type-t:7',
    ]),
    prop: glb(['tree-small:2.5', 'planter:0.8', 'tree-large:4']),
    border: glb(['fence:1']),
  },
  'kenney-city-kit-commercial': {
    landmark: glb([
      'building-skyscraper-a:16',
      'building-a:8',
      'building-skyscraper-c:14',
      'building-f:9',
      'building-skyscraper-e:18',
      'building-k:8',
    ]),
    prop: glb(['detail-parasol-a:1.8']),
  },
  'kenney-modular-buildings': {
    landmark: glb([
      'building-sample-house-a:7',
      'building-sample-tower-a:12',
      'building-sample-house-b:7',
      'building-sample-tower-c:12',
      'building-sample-house-c:7',
      'building-sample-tower-b:12',
    ]),
  },
  'kenney-city-kit-roads': {
    prop: glb([
      'traffic-light:3',
      'construction-cone:0.8',
      'dumpster:1.3',
      'light-square:4',
      'construction-barrier:1',
    ]),
    border: glb(['construction-fence:1']),
  },
  'kenney-city-kit-industrial': {
    landmark: glb([
      'building-a:8',
      'water-tower:12',
      'chimney-large:14',
      'building-h:8',
      'building-m:9',
      'building-r:8',
    ]),
    prop: glb(['shipping-container-a:2.2', 'detail-tank:2', 'solar-panel-flat:0.8']),
  },
  'kenney-factory-kit': {
    landmark: glb(['crane:8', 'machine:3', 'hopper-square:4']),
    prop: glb(['box-large:1.4', 'cone:0.8', 'box-small:0.8', 'cog-a:1']),
  },
  'kenney-space-station-kit': {
    landmark: glb(['container-tall:3.5', 'computer-system:3', 'display-wall:3.5']),
    prop: glb([
      'container:1.8',
      'pipe-ring:1.5',
      'rocks:1.2',
      'skip-rocks:1.4',
      'table-display-planet:1.2',
    ]),
    border: glb(['structure-barrier:1.6']),
  },
  'quaternius-modular-scifi-megakit': {
    landmark: qua('glTF/Columns/', ['Column_Astra:5', 'Column_Pipes:5', 'Column_Large_Straight:5']),
    prop: qua('glTF/Props/', [
      'Prop_Barrel_Large:1.3',
      'Prop_Crate3:1.2',
      'Prop_Chest:1',
      'Prop_Computer:1.4',
      'Prop_Crate4:1.2',
    ]),
  },
  'kenney-watercraft-kit': {
    landmark: glb(['ship-large:5:w', 'ship-ocean-liner-small:5:w', 'boat-house-a:4:w']),
    prop: glb(['buoy:1.2:w', 'buoy-flag:1.6:w', 'cargo-container-a:1.6', 'cargo-pile-a:1.6']),
  },
  'kenney-pirate-kit': {
    landmark: glb([
      'palm-straight:5',
      'palm-bend:5',
      'palm-detailed-bend:5',
      'tower-complete-small:6',
      'ship-pirate-medium:5:w',
    ]),
    prop: glb(['barrel:1', 'chest:0.9', 'crate:1', 'cannon:1', 'rocks-sand-a:1']),
    border: glb(['structure-fence:1.2']),
  },
  'kenney-holiday-kit': {
    landmark: glb(['tree-snow-a:5', 'tree-snow-b:5', 'tree-snow-c:5', 'tree-decorated-snow:5']),
    prop: glb([
      'snowman:1.8',
      'present-a-cube:0.8',
      'rocks-medium:1',
      'lantern:1.4',
      'sled:0.8',
      'snow-pile:0.7',
    ]),
  },
  'kenney-graveyard-kit': {
    landmark: glb(['crypt:5', 'pine:5', 'pine-crooked:5', 'lightpost-double:4']),
    prop: glb([
      'gravestone-round:1.2',
      'gravestone-cross:1.3',
      'pumpkin-carved:0.9',
      'coffin:0.9',
      'candle-multiple:0.8',
      'rocks:1',
    ]),
    border: glb(['iron-fence:1.4', 'stone-wall:1.4']),
  },
  'kenney-food-kit': {
    landmark: glb(['cake-birthday:3', 'burger:3', 'watermelon:3', 'pizza:3', 'ice-cream:3.5']),
    prop: glb(['apple:1', 'banana:1', 'donut:0.9', 'cupcake:1']),
  },
  'kenney-toy-car-kit': {
    landmark: glb(['gate:4']),
    prop: glb(['item-box:1.2']),
  },
  'kenney-car-kit': {
    landmark: glb(['truck:2.6', 'firetruck:2.8']),
    prop: glb(['cone:0.8', 'box:1.1']),
  },
  'kenney-mini-skate': {
    prop: glb(['ramp:1.2', 'obstacle-box:1']),
    border: glb(['fence:1.2']),
  },
  'kenney-cube-pets': {
    prop: glb(['animal-cow:1.4', 'animal-pig:1.2', 'animal-dog:1.2', 'animal-chick:1']),
  },
  'kenney-prototype-kit': {
    landmark: glb(['column:4', 'shape-cylinder:3.5']),
    prop: glb(['crate-color:1.2', 'shape-cube:1.2', 'figurine:1.5']),
  },
  'kenney-mini-arcade': {
    landmark: glb(['arcade-machine:3']),
  },
};

/** Role of a model slot key (`landmark`, `landmark2`, `prop3`, `border`), null for any other key. */
export function roleOfModelSlot(key: string): ModelRole | null {
  const m = /^(landmark|prop|border)\d*$/.exec(key);
  return m ? (m[1] as ModelRole) : null;
}
