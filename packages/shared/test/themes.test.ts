import { describe, expect, it } from 'vitest';
import {
  PackIndexSchema,
  STYLE_IDS,
  THEME_IDS,
  buildPackIndex,
  buildThemes,
  computeCompatibility,
  packsCompatible,
  styleDimension,
  type PackEntry,
} from '../src';
import * as wizard from '../src/wizard';

function pack(over: Partial<PackEntry> & { id: string }): PackEntry {
  return {
    name: over.id,
    page: 'https://opengameart.org/content/x',
    kind: 'sprite',
    entries: 100,
    checksum: 'abc',
    role: 'theme',
    dimension: '2d',
    styles: ['pixel-art'],
    themes: ['dungeon'],
    views: ['topdown'],
    resolution: 'tiny',
    contents: ['tiles'],
    usable: true,
    classification: { source: 'names', confidence: 0.85, uncertain: false, reasons: [] },
    compatible: [],
    ...over,
  };
}

describe('style and theme catalogue', () => {
  it('keeps STYLE_IDS exported by wizard.ts (moved to themes.ts)', () => {
    expect(wizard.STYLE_IDS).toBe(STYLE_IDS);
    expect(STYLE_IDS).toHaveLength(5);
    expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
    expect(styleDimension('pixel-art')).toBe('2d');
    expect(styleDimension('low-poly')).toBe('3d');
  });
});

describe('computeCompatibility', () => {
  const a = pack({ id: 'a' });
  const b = pack({ id: 'b', themes: ['town'], resolution: 'small' });

  it('is symmetric and never lists the pack itself', () => {
    const out = computeCompatibility([a, b, pack({ id: 'c', styles: ['cartoon'] })]);
    expect(out[0]!.compatible).toEqual(['b']);
    expect(out[1]!.compatible).toEqual(['a']);
    expect(out[2]!.compatible).toEqual([]);
    expect(packsCompatible(a, b)).toBe(packsCompatible(b, a));
  });

  it('requires the same dimension, a common style and a common view', () => {
    expect(packsCompatible(a, pack({ id: 'x', styles: ['cartoon'] }))).toBe(false);
    expect(packsCompatible(a, pack({ id: 'x', views: ['side'] }))).toBe(false);
    expect(packsCompatible(a, pack({ id: 'x', views: ['side', 'topdown'] }))).toBe(true);
    expect(
      packsCompatible(
        a,
        pack({ id: 'x', dimension: '3d', styles: ['low-poly'], views: ['3d'], formats: ['glb'] }),
      ),
    ).toBe(false);
  });

  it('accepts equal or adjacent resolutions only', () => {
    expect(packsCompatible(a, pack({ id: 'x', resolution: 'small' }))).toBe(true);
    expect(packsCompatible(a, pack({ id: 'x', resolution: 'medium' }))).toBe(false);
    expect(packsCompatible(pack({ id: 'x', resolution: 'large' }), a)).toBe(false);
  });

  it('ignores unusable, uncertain, ui, audio and font packs', () => {
    const bad = (over: Partial<PackEntry>) => packsCompatible(a, pack({ id: 'x', ...over }));
    expect(bad({ usable: false })).toBe(false);
    expect(
      bad({ classification: { source: 'names', confidence: 0.4, uncertain: true, reasons: [] } }),
    ).toBe(false);
    expect(bad({ role: 'ui', views: ['ui'] })).toBe(false);
    expect(bad({ role: 'audio', dimension: null, styles: [] })).toBe(false);
    expect(bad({ role: 'font', dimension: null, styles: [] })).toBe(false);
  });

  it('lets a support pack without a view match any view of its style', () => {
    const support = pack({ id: 's', role: 'support', views: [], themes: [], contents: ['items'] });
    expect(packsCompatible(a, support)).toBe(true);
    expect(packsCompatible(pack({ id: 'y', views: ['side'] }), support)).toBe(true);
    expect(packsCompatible(support, pack({ id: 'z', styles: ['cartoon'] }))).toBe(false);
  });

  it('needs glTF models on both sides for 3D', () => {
    const k = (id: string, formats: string[]) =>
      pack({
        id,
        dimension: '3d',
        styles: ['cartoon-3d'],
        views: ['3d'],
        resolution: null,
        formats,
      });
    expect(packsCompatible(k('k1', ['glb', 'fbx']), k('k2', ['gltf']))).toBe(true);
    expect(packsCompatible(k('k1', ['glb']), k('k3', ['fbx']))).toBe(false);
  });
});

describe('buildThemes', () => {
  it('creates one theme per (style, theme id), picks the richest main pack, support first', () => {
    const packs = computeCompatibility([
      pack({ id: 'small', entries: 10, contents: ['tiles'] }),
      pack({ id: 'rich', entries: 50, contents: ['tiles', 'characters', 'enemies'] }),
      pack({ id: 'fx', role: 'support', themes: [], views: [], contents: ['effects'] }),
      pack({ id: 'other', themes: ['town'], views: ['topdown'] }),
    ]);
    const themes = buildThemes(packs);
    const dungeon = themes.find((t) => t.id === 'dungeon')!;
    expect(dungeon.style).toBe('pixel-art');
    expect(dungeon.dimension).toBe('2d');
    expect(dungeon.mainPack).toBe('rich');
    expect(dungeon.packs).toEqual(['rich', 'small']);
    expect(dungeon.compatiblePacks).toEqual(['fx', 'other']);
    expect(dungeon.views).toEqual(['topdown']);
    expect(themes.find((t) => t.id === 'town')?.packs).toEqual(['other']);
  });

  it('excludes uncertain, unusable and non-theme packs, and splits style variants', () => {
    const uncertain = pack({
      id: 'u',
      themes: ['castle'],
      classification: { source: 'names', confidence: 0.4, uncertain: true, reasons: ['no-view'] },
    });
    const variants = pack({
      id: 'v',
      themes: ['abstract'],
      styles: ['pixel-art', 'cartoon'],
      views: ['side'],
    });
    const themes = buildThemes(
      computeCompatibility([
        uncertain,
        pack({ id: 'fbx', themes: ['desert'], usable: false }),
        pack({ id: 'sup', role: 'support', themes: ['winter'] }),
        variants,
      ]),
    );
    expect(themes.map((t) => `${t.style}/${t.id}`).sort()).toEqual([
      'cartoon/abstract',
      'pixel-art/abstract',
    ]);
  });
});

describe('PackIndexSchema', () => {
  it('round-trips an index built from packs', () => {
    const index = buildPackIndex(
      [pack({ id: 'a' }), pack({ id: 'b' })],
      '2026-12-07T10:00:00.000Z',
    );
    const parsed = PackIndexSchema.parse(JSON.parse(JSON.stringify(index)));
    expect(parsed).toEqual(index);
    expect(parsed.packs[0]!.compatible).toEqual(['b']);
  });

  it('rejects an old v1 index and unknown theme ids', () => {
    expect(PackIndexSchema.safeParse({ version: 1, packs: [] }).success).toBe(false);
    expect(
      PackIndexSchema.safeParse({
        version: 2,
        generatedAt: '2026-12-07T10:00:00.000Z',
        packs: [pack({ id: 'a', themes: ['nope' as never] })],
        themes: [],
      }).success,
    ).toBe(false);
  });
});
