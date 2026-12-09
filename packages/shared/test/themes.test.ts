import { describe, expect, it } from 'vitest';
import {
  PackIndexSchema,
  PackVisionResultSchema,
  STYLE_IDS,
  THEME_IDS,
  buildPackIndex,
  buildThemes,
  computeCompatibility,
  mergePackVision,
  mergeVision,
  packsCompatible,
  styleDimension,
  type PackEntry,
  type VisionOutcome,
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

  it('keeps a themeless 3D kit forced to support out of the themes but compatible (GB-028)', () => {
    const kit = (over: Partial<PackEntry> & { id: string }) =>
      pack({
        dimension: '3d',
        styles: ['cartoon-3d'],
        views: ['3d'],
        resolution: null,
        formats: ['glb'],
        contents: ['props'],
        ...over,
      });
    const packs = computeCompatibility([
      kit({ id: 'town-kit', themes: ['town'] }),
      kit({ id: 'coaster', role: 'support', themes: [] }),
    ]);
    const themes = buildThemes(packs);
    expect(themes.map((t) => t.id)).toEqual(['town', 'town']);
    const cartoon = themes.find((t) => t.style === 'cartoon-3d')!;
    expect(cartoon.packs).toEqual(['town-kit']);
    expect(cartoon.compatiblePacks).toEqual(['coaster']);
  });

  it('gives low-poly a world for every theme of a cartoon 3D kit, native packs first (GB-131)', () => {
    const kit = (over: Partial<PackEntry> & { id: string }) =>
      pack({
        dimension: '3d',
        views: ['3d'],
        resolution: null,
        formats: ['glb'],
        contents: ['props'],
        ...over,
      });
    const themes = buildThemes(
      computeCompatibility([
        kit({ id: 'kenney-town', styles: ['cartoon-3d'], themes: ['town', 'city'], entries: 900 }),
        kit({ id: 'quat-town', styles: ['low-poly'], themes: ['town'], entries: 5 }),
        pack({ id: 'flat', themes: ['town'] }),
      ]),
    );
    const lowPoly = themes.filter((t) => t.style === 'low-poly');
    expect(lowPoly.map((t) => t.id).sort()).toEqual(['city', 'town']);
    // The native pack is the main one even though the kit is far richer.
    expect(lowPoly.find((t) => t.id === 'town')).toMatchObject({
      mainPack: 'quat-town',
      packs: ['quat-town', 'kenney-town'],
    });
    expect(lowPoly.find((t) => t.id === 'city')?.packs).toEqual(['kenney-town']);
    // The kit keeps its own cartoon themes, and no 2D pack leaks into low-poly.
    expect(
      themes
        .filter((t) => t.style === 'cartoon-3d')
        .map((t) => t.id)
        .sort(),
    ).toEqual(['city', 'town']);
    expect(themes.find((t) => t.style === 'pixel-art')?.packs).toEqual(['flat']);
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

describe('PackVisionResultSchema', () => {
  it('drops unknown ids, clamps the confidence and tolerates missing fields', () => {
    const r = PackVisionResultSchema.parse({
      styles: ['Pixel-Art', 'watercolor'],
      themes: ['dungeon', 'steampunk', 'dungeon'],
      views: ['side', 'iso'],
      contents: ['tiles', 'sounds'],
      resolution: 'SMALL',
      confidence: 3,
      notes: 'x'.repeat(400),
    });
    expect(r.styles).toEqual(['pixel-art']);
    expect(r.themes).toEqual(['dungeon']);
    expect(r.views).toEqual(['side']);
    expect(r.contents).toEqual(['tiles']);
    expect(r.resolution).toBe('small');
    expect(r.confidence).toBe(1);
    expect(r.notes).toHaveLength(300);
    const empty = PackVisionResultSchema.parse({ confidence: 'high' });
    expect(empty).toMatchObject({ styles: [], themes: [], confidence: 0, resolution: null });
  });
});

describe('mergeVision', () => {
  const ok = (
    over: Partial<ReturnType<typeof PackVisionResultSchema.parse>> = {},
  ): VisionOutcome => ({
    status: 'ok',
    result: PackVisionResultSchema.parse({
      styles: ['pixel-art'],
      themes: ['dungeon'],
      views: ['topdown'],
      contents: ['tiles', 'characters'],
      confidence: 0.9,
      ...over,
    }),
  });

  it('replaces styles, themes, views and contents when vision is confident', () => {
    const names = pack({ id: 'a', themes: ['town'], views: ['side'], contents: ['tiles'] });
    const out = mergeVision(names, ok({ themes: ['castle', 'town'], views: ['topdown'] }));
    expect(out.themes).toEqual(['castle', 'town']);
    expect(out.views).toEqual(['topdown']);
    expect(out.contents).toEqual(['tiles', 'characters']);
    expect(out.classification).toMatchObject({ source: 'vision', confidence: 0.9 });
    // Names said side, vision says topdown: flagged.
    expect(out.classification.uncertain).toBe(true);
    expect(out.classification.reasons).toContain('view-mismatch');
  });

  it('settles the flags of the names pass when vision agrees', () => {
    const names = pack({
      id: 'a',
      styles: [],
      themes: [],
      views: [],
      classification: {
        source: 'names',
        confidence: 0.4,
        uncertain: true,
        reasons: ['no-style', 'no-view', 'no-theme', 'theme-weak'],
      },
    });
    const out = mergeVision(names, ok());
    expect(out.styles).toEqual(['pixel-art']);
    expect(out.classification.uncertain).toBe(false);
    expect(out.classification.reasons).toEqual(['theme-weak', 'vision']);
  });

  it('flags a style mismatch, but keeps style variants as the names saw them', () => {
    const out = mergeVision(pack({ id: 'a' }), ok({ styles: ['cartoon'] }));
    expect(out.styles).toEqual(['cartoon']);
    expect(out.classification.reasons).toContain('style-mismatch');
    expect(out.classification.uncertain).toBe(true);

    const variants = pack({
      id: 'v',
      styles: ['pixel-art', 'cartoon'],
      variants: [
        { style: 'pixel-art', pathPrefix: 'PNG/Pixel' },
        { style: 'cartoon', pathPrefix: 'PNG/Vector' },
      ],
    });
    const kept = mergeVision(variants, ok({ styles: ['pixel-art'] }));
    expect(kept.styles).toEqual(['pixel-art', 'cartoon']);
    expect(kept.classification.uncertain).toBe(false);
  });

  it('ignores 3D styles for a 2D pack', () => {
    const out = mergeVision(pack({ id: 'a' }), ok({ styles: ['low-poly'] }));
    expect(out.styles).toEqual(['pixel-art']);
    expect(out.classification.uncertain).toBe(false);
  });

  it('flags a low confidence without trusting the answer', () => {
    const names = pack({ id: 'a' });
    const out = mergeVision(names, ok({ confidence: 0.5, themes: ['space'] }));
    expect(out.themes).toEqual(['dungeon']);
    expect(out.classification).toMatchObject({ source: 'vision', uncertain: true });
    expect(out.classification.reasons).toContain('vision-low-confidence');
  });

  it('flags a theme pack left without any theme', () => {
    const out = mergeVision(pack({ id: 'a', themes: [] }), ok({ themes: [] }));
    expect(out.classification.uncertain).toBe(true);
    expect(out.classification.reasons).toContain('no-theme');
    // A support pack does not need one.
    const support = mergeVision(pack({ id: 's', role: 'support', themes: [] }), ok({ themes: [] }));
    expect(support.classification.uncertain).toBe(false);
  });

  it('keeps the names classification when there was nothing to look at or the call failed', () => {
    const names = pack({ id: 'a' });
    const none = mergeVision(names, { status: 'no-sample' });
    expect(none.classification).toMatchObject({ source: 'names', uncertain: false });
    expect(none.classification.reasons).toContain('no-sample');
    const failed = mergeVision(names, { status: 'failed' });
    expect(failed.themes).toEqual(['dungeon']);
    expect(failed.classification.reasons).toContain('vision-failed');
  });

  it('lets an override win over vision', () => {
    const names = pack({
      id: 'a',
      classification: {
        source: 'override',
        confidence: 1,
        uncertain: false,
        reasons: ['override'],
      },
    });
    expect(mergeVision(names, ok({ styles: ['cartoon'], themes: ['space'] }))).toBe(names);
  });
});

describe('mergePackVision', () => {
  it('recomputes compatibility and themes from the merged packs', () => {
    const index = buildPackIndex(
      [
        pack({ id: 'a' }),
        pack({ id: 'b', themes: ['town'] }),
        pack({
          id: 'c',
          themes: [],
          classification: {
            source: 'names',
            confidence: 0.4,
            uncertain: true,
            reasons: ['no-theme'],
          },
        }),
      ],
      '2026-12-07T10:00:00.000Z',
    );
    expect(index.themes.map((t) => t.id)).toEqual(['dungeon', 'town']);
    expect(index.packs.find((p) => p.id === 'c')!.compatible).toEqual([]);

    const outcomes = new Map<string, VisionOutcome>([
      [
        'c',
        {
          status: 'ok',
          result: PackVisionResultSchema.parse({
            styles: ['pixel-art'],
            themes: ['space'],
            views: ['topdown'],
            confidence: 0.8,
          }),
        },
      ],
      [
        'a',
        {
          status: 'ok',
          result: PackVisionResultSchema.parse({
            styles: ['cartoon'],
            themes: ['dungeon'],
            views: ['topdown'],
            confidence: 0.9,
          }),
        },
      ],
    ]);
    const merged = mergePackVision(index, outcomes);
    // c became a certain space pack; a is now uncertain (style mismatch) and drops out.
    expect(merged.themes.map((t) => `${t.style}/${t.id}`)).toEqual([
      'pixel-art/town',
      'pixel-art/space',
    ]);
    const c = merged.packs.find((p) => p.id === 'c')!;
    expect(c.compatible).toEqual(['b']);
    expect(merged.packs.find((p) => p.id === 'a')!.compatible).toEqual([]);
    // The input is untouched.
    expect(index.packs.find((p) => p.id === 'a')!.classification.source).toBe('names');
  });
});
