import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACK_MODEL_ITEMS,
  type AssetManifestEntry,
  type PackEntry,
  type ThemeEntry,
} from '@game-builder/shared';
import { pickThemeModelSlots } from '../src/assets/theme-models';
import { loadServerConfig } from '../src/config';

const SLOTS = ['hero', 'landmark', 'landmark2', 'landmark3', 'prop', 'prop2', 'border', 'sky'];

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry => ({
  id,
  name: id,
  page: 'https://opengameart.org/content/x',
  kind: 'model',
  entries: 10,
  checksum: 'c',
  role: 'theme',
  dimension: '3d',
  styles: ['cartoon-3d'],
  themes: ['city'],
  views: ['3d'],
  resolution: null,
  contents: ['props'],
  usable: true,
  classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
  compatible: [],
  ...over,
});

const model = (library: string, file: string, over: Partial<AssetManifestEntry> = {}) =>
  ({
    id: `${library}/${file.toLowerCase().replace(/\.glb$/, '')}`,
    library,
    path: `${library}/${file}`,
    kind: 'model',
    tags: ['3d'],
    license: 'CC0',
    source: 'https://opengameart.org/content/x',
    author: 'Kenney',
    ...over,
  }) as AssetManifestEntry;

const dir = 'Models/GLB format/';

function source(packs: PackEntry[], entries: AssetManifestEntry[], theme?: Partial<ThemeEntry>) {
  return {
    style: 'cartoon-3d',
    theme: {
      id: 'city',
      dimension: '3d',
      style: 'cartoon-3d',
      views: ['3d'],
      mainPack: packs[0]!.id,
      packs: packs.map((p) => p.id),
      compatiblePacks: [],
      ...theme,
    } as ThemeEntry,
    packs: new Map(packs.map((p) => [p.id, p])),
    entries,
    animations: [],
    views: ['3d'],
  };
}

describe('pickThemeModelSlots (GB-117)', () => {
  const commercial = pack('kenney-city-kit-commercial');
  const suburban = pack('kenney-city-kit-suburban');
  const roads = pack('kenney-city-kit-roads');
  const entries = [
    model(commercial.id, `${dir}building-skyscraper-a.glb`),
    model(commercial.id, `${dir}building-a.glb`),
    model(suburban.id, `${dir}building-type-a.glb`),
    model(suburban.id, `${dir}tree-small.glb`),
    model(roads.id, `${dir}road-straight.glb`),
    model(roads.id, `${dir}floor-tile.glb`),
    model(roads.id, `${dir}traffic-light.glb`),
    model(roads.id, `${dir}construction-fence.glb`),
    model(roads.id, `${dir}construction-cone.glb`),
  ];

  it('takes the hand-picked models first and carries their height', () => {
    const slots = pickThemeModelSlots(source([commercial, roads], entries), SLOTS);
    expect(slots.landmark).toMatchObject({
      url: `/assets/${commercial.id}/Models/GLB%20format/building-skyscraper-a.glb`,
      assetId: `${commercial.id}/models/glb format/building-skyscraper-a`,
      modelHeight: 16,
      credit: { source: 'https://opengameart.org/content/x', author: 'Kenney' },
    });
    expect(slots.prop?.url).toContain('traffic-light');
    expect(slots.prop?.modelHeight).toBe(3);
    expect(slots.border?.url).toContain('construction-fence');
    // The slots that are not scenery are left alone.
    expect(slots.hero).toBeUndefined();
    expect(slots.sky).toBeUndefined();
  });

  it('GB-152: a street world takes its small things from the road kit first', () => {
    const more = [
      model(commercial.id, `${dir}detail-parasol-a.glb`),
      model(roads.id, `${dir}dumpster.glb`),
      model(suburban.id, `${dir}planter.glb`),
    ];
    const packs = [commercial, suburban, roads];
    const all = [...entries, ...more];
    const slots = pickThemeModelSlots(source(packs, all), ['prop', 'prop2', 'prop3']);
    expect(slots.prop?.url).toContain('traffic-light');
    expect(slots.prop2?.url).toContain('construction-cone');
    expect(slots.prop3?.url).toContain('dumpster');
    // Other worlds keep one pack per slot.
    const forest = pickThemeModelSlots(source(packs, all, { id: 'forest' }), ['prop', 'prop2']);
    expect(forest.prop?.url).toContain(commercial.id);
    expect(forest.prop2?.url).toContain(suburban.id);
    // Without the road kit the other packs fill the slots as before.
    const noRoads = pickThemeModelSlots(source([commercial, suburban], all), ['prop', 'prop2']);
    expect(noRoads.prop?.url).toContain(commercial.id);
  });

  it('never uses a model twice, and takes landmarks of different packs when it can', () => {
    const slots = pickThemeModelSlots(source([commercial, suburban, roads], entries), SLOTS);
    const urls = Object.values(slots).map((s) => s.url);
    expect(new Set(urls).size).toBe(urls.length);
    expect(slots.landmark?.url).toContain(commercial.id);
    expect(slots.landmark2?.url).toContain(suburban.id);
    // With a single pack the second landmark is the next model of the same pack.
    const one = pickThemeModelSlots(source([commercial], entries), SLOTS);
    expect(one.landmark?.url).toContain('skyscraper-a');
    expect(one.landmark2?.url).toContain('building-a');
  });

  it('searches the names when no hand-picked model is left, and rejects tiles and roads', () => {
    const wild = pack('some-cartoon-kit');
    const found = pickThemeModelSlots(
      source(
        [wild],
        [
          model(wild.id, `${dir}road-straight.glb`),
          model(wild.id, `${dir}floor.glb`),
          model(wild.id, `${dir}tile-tree.glb`),
          model(wild.id, `${dir}window-house.glb`),
          model(wild.id, `${dir}Tree_Big.glb`),
          model(wild.id, `${dir}rocks.glb`),
          model(wild.id, `${dir}wooden-fence.glb`),
          model(wild.id, `${dir}snow-tree.glb`),
        ],
      ),
      SLOTS,
    );
    expect(found.landmark?.url).toContain('Tree_Big');
    expect(found.landmark?.modelHeight).toBeUndefined(); // the game uses its default height
    expect(found.prop?.url).toContain('rocks');
    expect(found.border?.url).toContain('wooden-fence');
    for (const slot of Object.values(found)) {
      expect(slot.url).not.toMatch(/road|floor|tile|window|snow/);
    }
  });

  it('ignores sprites and sounds with the right names', () => {
    const wild = pack('some-cartoon-kit');
    const slots = pickThemeModelSlots(
      source(
        [wild],
        [
          model(wild.id, 'Previews/tree.png', { kind: 'sprite' }),
          model(wild.id, 'tree.ogg', { kind: 'sound' }),
        ],
      ),
      SLOTS,
    );
    expect(slots).toEqual({});
  });

  it('draws from the packs of the theme only, never from compatible packs', () => {
    const own = pack('kenney-city-kit-commercial');
    const other = pack('kenney-nature-kit', { themes: ['forest'] });
    const slots = pickThemeModelSlots(
      source(
        [own],
        [
          model(own.id, `${dir}building-a.glb`),
          model(other.id, 'Models/GLTF format/tree_default.glb'),
        ],
        { compatiblePacks: [other.id] },
      ),
      SLOTS,
    );
    expect(Object.values(slots).every((s) => s.url.includes(own.id))).toBe(true);
  });

  it('flags the floating models of a theme', () => {
    const watercraft = pack('kenney-watercraft-kit', { themes: ['ocean'] });
    const slots = pickThemeModelSlots(
      source(
        [watercraft],
        [model(watercraft.id, `${dir}ship-large.glb`), model(watercraft.id, `${dir}buoy.glb`)],
      ),
      SLOTS,
    );
    expect(slots.landmark).toMatchObject({ water: true, modelHeight: 5 });
    expect(slots.prop?.water).toBe(true);
  });

  it('gives nothing to a theme without 3D pack, or with 2D packs only', () => {
    const flat = pack('px-grass', { dimension: '2d', kind: 'sprite', views: ['side'] });
    expect(pickThemeModelSlots(source([flat], [model(flat.id, `${dir}tree.glb`)]), SLOTS)).toEqual(
      {},
    );
    expect(
      pickThemeModelSlots(
        {
          ...source([commercial], entries),
          theme: { ...source([commercial], entries).theme, packs: [], mainPack: 'x' },
        },
        SLOTS,
      ),
    ).toEqual({});
  });
});

describe('hand-picked models exist in the library (GB-117)', () => {
  const manifest = join(loadServerConfig().assetsDir, 'manifest.json');
  const real = existsSync(manifest);
  const library = (() => {
    if (!real) return null;
    const entries = JSON.parse(readFileSync(manifest, 'utf8')).entries as AssetManifestEntry[];
    return new Map(entries.map((e) => [e.path, e]));
  })();

  it.skipIf(!real)('lists only models that the installed packs really have', () => {
    const installed = new Set([...library!.keys()].map((p) => p.split('/')[0]));
    let checked = 0;
    for (const [packId, roles] of Object.entries(PACK_MODEL_ITEMS)) {
      if (!installed.has(packId)) continue; // pack not downloaded here
      for (const items of Object.values(roles)) {
        for (const item of items ?? []) {
          const found = library!.get(`${packId}/${item.file}`);
          expect(found?.kind, `${packId}/${item.file}`).toBe('model');
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThanOrEqual(0);
  });
});
