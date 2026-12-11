import {
  assetUrl,
  PACK_MODEL_ITEMS,
  roleOfModelSlot,
  themeWorld3d,
  type AssetManifestEntry,
  type AssetSlotsFile,
  type ModelRole,
  type PackEntry,
} from '@game-builder/shared';
import { entryIndex, themePackOrder, words, type ThemeSlotSource } from './theme-slots';

type Slot = AssetSlotsFile['slots'][string];

/** Words (English, as in the file names of the kits) that identify the models of each role. */
const ROLE_WORDS: Record<ModelRole, readonly string[]> = {
  landmark: [
    'tree',
    'pine',
    'palm',
    'building',
    'house',
    'tower',
    'skyscraper',
    'crypt',
    'windmill',
    'tent',
    'statue',
  ],
  prop: [
    'rock',
    'stone',
    'bush',
    'barrel',
    'crate',
    'cone',
    'bench',
    'lantern',
    'lamp',
    'gravestone',
    'mushroom',
    'flower',
    'snowman',
    'present',
    'cactus',
    'chest',
  ],
  border: ['fence', 'hedge', 'barrier'],
};

/** Words that make a model unfit as scenery: modular pieces, characters, animations, tracks. */
const REJECTED_WORDS = new Set([
  'road',
  'floor',
  'tile',
  'tiles',
  'corner',
  'corridor',
  'template',
  'roof',
  'window',
  'door',
  'doorway',
  'character',
  'animation',
  'animations',
  'debris',
  'track',
  'rail',
  'supports',
  'decal',
  'balcony',
  'wall',
  'snow',
  'conveyor',
]);

const isModel = (e: AssetManifestEntry) => e.kind === 'model' && /\.(glb|gltf)$/i.test(e.path);

/** True when a word of the file name is one of `wanted` (plural allowed) and none is rejected. */
function modelNameFits(file: string, role: ModelRole): boolean {
  const list = words(file.replace(/\.(glb|gltf)$/i, ''));
  // A fence is a "wall" by its very nature: only the other roles reject that word.
  if (list.some((w) => REJECTED_WORDS.has(w) && !(role === 'border' && w === 'wall'))) return false;
  const wanted = ROLE_WORDS[role];
  return list.some(
    (w) => wanted.includes(w) || (w.endsWith('s') && wanted.includes(w.slice(0, -1))),
  );
}

/**
 * GB-152: the pack whose props are the furniture of a street (traffic lights, cones, dumpsters).
 * In a `streets` world its models fill the small-things slots before any other pack does, so the
 * parasols and trees of the other kits do not crowd them out.
 */
const STREET_PROP_PACK = 'kenney-city-kit-roads';

/** A model that may fill a slot of a role. */
interface Candidate {
  entry: AssetManifestEntry;
  height?: number;
  water?: boolean;
}

/** Hand-picked models of the pack for the role that exist in the manifest, in table order. */
function curated(
  packId: string,
  role: ModelRole,
  index: ReadonlyMap<string, AssetManifestEntry>,
): Candidate[] {
  const out: Candidate[] = [];
  for (const item of PACK_MODEL_ITEMS[packId]?.[role] ?? []) {
    const entry = index.get(`${packId}/${item.file}`);
    if (!entry || !isModel(entry)) continue;
    out.push({
      entry,
      ...(item.height ? { height: item.height } : {}),
      ...(item.water ? { water: true } : {}),
    });
  }
  return out;
}

/** Models of the pack named after the role, in a stable order (last resort, no height). */
function named(
  packId: string,
  role: ModelRole,
  entries: readonly AssetManifestEntry[],
): Candidate[] {
  return entries
    .filter((e) => e.library === packId && isModel(e))
    .filter((e) => modelNameFits(e.path.split('/').pop() ?? '', role))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((entry) => ({ entry }));
}

function slotOf(c: Candidate): Slot {
  const e = c.entry;
  return {
    url: assetUrl(e),
    assetId: e.id,
    credit: { source: e.source, ...(e.author ? { author: e.author } : {}) },
    ...(c.height ? { modelHeight: c.height } : {}),
    ...(c.water ? { water: true } : {}),
  };
}

/**
 * Fills the scenery slots of a 3D template from the theme (GB-117): `landmark`, `landmark2`...
 * (big things), `prop`... (small things) and `border` (fence or wall), the role being given by the
 * slot key. Models are drawn from the 3D packs of the theme only (never from compatible packs: a
 * barrel of another world would break the picture): first the hand-picked ones
 * (`PACK_MODEL_ITEMS`), then, when none is left, models whose file name says what they are. A
 * model serves one slot only, and the slots of one role take models of different packs when the
 * theme has several (a city shows a skyscraper, a house, a tower), except for the small things of
 * a street world, which come from the road kit first (GB-152). A slot nothing fits is absent:
 * the game draws a primitive shape instead. Pure: the caller loads the indexes.
 */
export function pickThemeModelSlots(
  source: ThemeSlotSource,
  slotKeys: readonly string[],
): AssetSlotsFile['slots'] {
  const order = themePackOrder(source.theme, source.packs, ['3d']);
  const packIds = [...order.theme, ...order.otherView];
  const index = entryIndex(source.entries);
  const slots: AssetSlotsFile['slots'] = {};
  const used = new Set<string>();
  const streets = themeWorld3d(source.theme.id)?.layout === 'streets';
  const packsOfRole = new Map<ModelRole, Set<string>>();
  const cache = new Map<string, Candidate[]>();
  const list = (packId: string, role: ModelRole, kind: 'curated' | 'named'): Candidate[] => {
    const id = `${packId}|${role}|${kind}`;
    let found = cache.get(id);
    if (!found) {
      const pack: PackEntry | undefined = source.packs.get(packId);
      found =
        !pack || pack.dimension !== '3d'
          ? []
          : kind === 'curated'
            ? curated(packId, role, index)
            : named(packId, role, source.entries);
      cache.set(id, found);
    }
    return found;
  };

  for (const key of slotKeys) {
    const role = roleOfModelSlot(key);
    if (!role) continue; // hero, sky: not filled here
    const usedPacks = packsOfRole.get(role) ?? new Set<string>();
    packsOfRole.set(role, usedPacks);
    // Hand-picked models first (a pack not used yet for the role first, for variety), then names.
    const passes: { kind: 'curated' | 'named'; fresh: boolean; only?: string }[] = [
      // GB-152: street props (lights, cones, dumpsters) first, several slots from the same kit.
      ...(streets && role === 'prop' && packIds.includes(STREET_PROP_PACK)
        ? [{ kind: 'curated' as const, fresh: false, only: STREET_PROP_PACK }]
        : []),
      { kind: 'curated', fresh: true },
      { kind: 'curated', fresh: false },
      { kind: 'named', fresh: true },
      { kind: 'named', fresh: false },
    ];
    pick: for (const pass of passes) {
      for (const packId of packIds) {
        if (pass.only && packId !== pass.only) continue;
        if (pass.fresh && usedPacks.has(packId)) continue;
        const candidate = list(packId, role, pass.kind).find((c) => !used.has(c.entry.path));
        if (!candidate) continue;
        used.add(candidate.entry.path);
        usedPacks.add(packId);
        slots[key] = slotOf(candidate);
        break pick;
      }
    }
  }
  return slots;
}
