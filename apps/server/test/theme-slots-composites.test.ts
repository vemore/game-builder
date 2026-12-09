import { describe, expect, it } from 'vitest';
import {
  HeroEntrySchema,
  compositeRoleItems,
  type AssetManifestEntry,
  type PackEntry,
  type ThemeEntry,
} from '@game-builder/shared';
import { buildThemePreview } from '../src/assets/theme-preview';
import { pickThemeSlots } from '../src/assets/theme-slots';

const PACK = 'kenney-roguelike-modern-city-pack';

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry =>
  ({
    id,
    name: id,
    page: 'https://kenney.nl/',
    kind: 'tileset',
    entries: 5,
    checksum: 'c',
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['city'],
    views: ['topdown'],
    resolution: 'small',
    contents: ['tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  }) as PackEntry;

const theme: ThemeEntry = {
  id: 'city',
  dimension: '2d',
  style: 'pixel-art',
  views: ['topdown'],
  mainPack: PACK,
  packs: [PACK],
  compatiblePacks: [],
};

const entry = (path: string): AssetManifestEntry => ({
  id: path.replace(/\.png$/, ''),
  library: PACK,
  path,
  kind: 'sprite',
  tags: ['composed'],
  license: 'CC0',
  source: 'https://opengameart.org/content/roguelike-modern-city-pack',
  width: 36,
  height: 24,
});

const el = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  roles: ['decor' as const],
  path: `${PACK}/_composed/${id}.png`,
  ...over,
});

const extra = new Map([
  [
    PACK,
    compositeRoleItems(PACK, [
      el('car-green-left', { group: 'car-green', direction: 'left' as const }),
      el('car-green-right', { group: 'car-green', direction: 'right' as const }),
      el('tree-fir'),
      el('not-in-manifest'),
    ]),
  ],
]);

const entries = [
  entry(`${PACK}/_composed/car-green-left.png`),
  entry(`${PACK}/_composed/car-green-right.png`),
  entry(`${PACK}/_composed/tree-fir.png`),
  // The hand-picked props of the pack are one-tile rectangles of the sheet.
  { ...entry(`${PACK}/Spritesheet/roguelikeCity_transparent.png`), tags: [] },
];

describe('pickThemeSlots with composed elements (GB-100)', () => {
  const source = {
    style: 'pixel-art',
    theme,
    packs: new Map([[PACK, pack(PACK)]]),
    entries,
    animations: [],
    views: ['topdown'],
    extraRoleItems: extra,
  };

  it('fills the scenery with fixed assembled pictures, before the hand-picked items', () => {
    const slots = pickThemeSlots(source, ['decor', 'decor2', 'decor3']);
    // One per group: the right-facing car, then the tree; the third slot is a hand-picked tile.
    expect(slots.decor?.url).toBe(`/assets/${PACK}/_composed/car-green-right.png`);
    expect(slots.decor?.assetId).toBe(`${PACK}/_composed/car-green-right`);
    expect(slots.decor?.animation).toBeUndefined();
    expect(slots.decor?.pixelArt).toBe(true);
    expect(slots.decor2?.url).toBe(`/assets/${PACK}/_composed/tree-fir.png`);
    expect(slots.decor3?.animation?.frames[0]?.w).toBe(16);
    expect(slots.decor3?.url).toContain('Spritesheet');
  });

  it('never repeats a group and ignores an element absent from the manifest', () => {
    const slots = pickThemeSlots(source, ['decor', 'decor2', 'decor3', 'decor4', 'decor5']);
    const urls = Object.values(slots).map((s) => s.url);
    expect(urls.filter((u) => u.includes('car-green'))).toHaveLength(1);
    expect(urls.some((u) => u.includes('not-in-manifest'))).toBe(false);
  });

  it('leaves the picture of the hero alone, a hero being scenery too (GB-139)', () => {
    const hero = `${PACK}/_composed/car-green-right.png`;
    const slots = pickThemeSlots({ ...source, taken: [hero] }, ['decor', 'decor2']);
    expect(Object.values(slots).some((s) => s.url.includes('car-green'))).toBe(false);
    expect(slots.decor?.url).toBe(`/assets/${PACK}/_composed/tree-fir.png`);
  });

  it('changes nothing without composed elements', () => {
    const slots = pickThemeSlots({ ...source, extraRoleItems: undefined }, ['decor']);
    expect(slots.decor?.url).toContain('Spritesheet');
  });

  it('gives the preview scenery the composed elements, and a character before a car', () => {
    const car = HeroEntrySchema.parse({
      id: `${PACK}/car-green-right`,
      library: PACK,
      dimension: '2d',
      views: ['topdown'],
      name: { fr: 'Voiture verte', en: 'Green car' },
      tags: ['2d', 'car'],
      image: `${PACK}/_composed/car-green-right.png`,
      frames: { idle: [`${PACK}/_composed/car-green-right.png`] },
      facing: 'side',
      composite: `${PACK}/car-green-right`,
      license: 'CC0',
      source: 'https://opengameart.org/content/x',
    });
    const walker = HeroEntrySchema.parse({
      ...car,
      id: `${PACK}/walker`,
      name: { fr: 'Passant', en: 'Walker' },
      image: `${PACK}/Spritesheet/walker.png`,
      frames: { idle: [`${PACK}/Spritesheet/walker.png`] },
      composite: undefined,
    });
    const input = {
      theme,
      packs: source.packs,
      entriesByLibrary: new Map([[PACK, entries]]),
      animationsByLibrary: new Map(),
      heroes: [car, walker],
      extraRoleItems: extra,
      previewPictures: () => [],
    };
    const preview = buildThemePreview(input);
    expect(preview.decor.map((d) => d.frames[0])).toContain(
      `${PACK}/_composed/car-green-right.png`,
    );
    expect(preview.decor[0]?.frames[0]).toBe(`${PACK}/_composed/car-green-right.png`);
    expect(preview.actor?.frames[0]).toBe(`${PACK}/Spritesheet/walker.png`);
    // The car plays the actor when it is the only hero.
    const alone = buildThemePreview({ ...input, heroes: [car] });
    expect(alone.actor?.frames[0]).toBe(`${PACK}/_composed/car-green-right.png`);
    expect(alone.decor.some((d) => d.frames[0] === alone.actor?.frames[0])).toBe(false);
  });
});
