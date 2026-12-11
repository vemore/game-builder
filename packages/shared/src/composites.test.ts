import { describe, expect, it } from 'vitest';
import { HERO_FACINGS } from './heroes';
import { THEME_ROLES } from './pack-roles';
import {
  COMPOSITE_DIRECTIONS,
  COMPOSITE_ROLES,
  CompositeElementSchema,
  CompositeFileSchema,
  CompositeIndexSchema,
  compositeHeroFacing,
  compositeHeroes,
  compositeRoleItems,
  effectiveDirection,
  gridParts,
  type CompositeIndexElement,
} from './composites';

const part = { x: 0, y: 0, w: 16, h: 16, dx: 0, dy: 0 };
const element = (over: Record<string, unknown> = {}) => ({
  id: 'car-green-right',
  name: { fr: 'Voiture verte', en: 'Green car' },
  roles: ['hero', 'decor'],
  tags: ['car'],
  origin: 'candidate',
  parts: [part],
  ...over,
});
const sha = 'a'.repeat(64);

describe('composite schemas (GB-100)', () => {
  it('accepts a normal element and refuses bad ids, empty names and no roles', () => {
    expect(CompositeElementSchema.safeParse(element()).success).toBe(true);
    for (const bad of [
      { id: 'Car' },
      { id: 'a/b' },
      { id: '../x' },
      { id: 'x'.repeat(41) },
      { name: { fr: '', en: 'x' } },
      { roles: [] },
      { roles: ['boss'] },
      { direction: 'up' },
      { tags: ['Not A Tag'] },
      { parts: [] },
    ]) {
      expect(CompositeElementSchema.safeParse(element(bad)).success, JSON.stringify(bad)).toBe(
        false,
      );
    }
  });

  it('refuses parts that leave the assembled picture or share a destination', () => {
    const parse = (parts: unknown[]) => CompositeElementSchema.safeParse(element({ parts }));
    expect(parse([{ ...part, dx: 1020 }]).success).toBe(false);
    expect(parse([part, { ...part, x: 17 }]).success).toBe(false);
    expect(parse([{ ...part, w: 300 }]).success).toBe(false);
    expect(parse([part, { ...part, x: 17, dx: 16 }]).success).toBe(true);
    // A curated element may lay a part over another one (a window over a wall, GB-163).
    const curated = element({ origin: 'curated', parts: [part, { ...part, x: 17 }] });
    expect(CompositeElementSchema.safeParse(curated).success).toBe(true);
  });

  const file = (over: Record<string, unknown> = {}) => ({
    version: 1,
    pack: 'p',
    source: 'curated',
    sheet: { path: 'Spritesheet/s.png', cell: 16, pitch: 17, keyColor: '#ff00ff', sha256: sha },
    at: '2026-12-09T10:00:00.000Z',
    elements: [element()],
    ...over,
  });

  it('validates description files: safe sheet path, 60 elements at most', () => {
    expect(CompositeFileSchema.safeParse(file()).success).toBe(true);
    expect(
      CompositeFileSchema.safeParse(
        file({ sheet: { path: '../s.png', cell: 16, pitch: 17, sha256: sha } }),
      ).success,
    ).toBe(false);
    const many = Array.from({ length: 61 }, (_, i) => element({ id: `e-${i}` }));
    expect(CompositeFileSchema.safeParse(file({ elements: many })).success).toBe(false);
    expect(CompositeFileSchema.safeParse(file({ elements: many.slice(0, 60) })).success).toBe(true);
  });

  it('validates the index written by the indexer', () => {
    const { parts: _parts, ...rest } = element();
    const ok = CompositeIndexSchema.safeParse({
      version: 1,
      generatedAt: '2026-12-09T10:00:00.000Z',
      packs: {
        p: {
          source: 'curated',
          elements: [{ ...rest, path: 'p/_composed/car-green-right.png', width: 48, height: 32 }],
        },
      },
    });
    expect(ok.success).toBe(true);
  });
});

describe('gridParts', () => {
  it('reads tiles 17 px apart and places them 16 px apart', () => {
    const parts = gridParts(16, 17, 31, 16, 3, 2);
    expect(parts).toHaveLength(6);
    expect(parts[0]).toEqual({ x: 527, y: 272, w: 16, h: 16, dx: 0, dy: 0 });
    expect(parts[2]).toEqual({ x: 561, y: 272, w: 16, h: 16, dx: 32, dy: 0 });
    expect(parts[3]).toEqual({ x: 527, y: 289, w: 16, h: 16, dx: 0, dy: 16 });
  });

  it('leaves out skipped tiles', () => {
    expect(gridParts(16, 17, 0, 0, 2, 2, new Set(['1,0']))).toHaveLength(3);
  });
});

describe('compositeRoleItems', () => {
  const el = (id: string, over: Partial<CompositeIndexElement> = {}) => ({
    id,
    roles: ['decor'] as CompositeIndexElement['roles'],
    path: `p/_composed/${id}.png`,
    ...over,
  });

  it('gives one element per group and role, best variant first, never a hero', () => {
    const items = compositeRoleItems('p', [
      el('car-left', { group: 'car', direction: 'left', roles: ['hero', 'decor'] }),
      el('tree', { roles: ['decor'] }),
      el('car-front', { group: 'car', direction: 'front', roles: ['decor'] }),
      el('car-right', { group: 'car', direction: 'right', roles: ['hero', 'decor'] }),
      el('gem', { roles: ['gem'] }),
    ]);
    expect(items.decor?.map((i) => i.composite)).toEqual(['p/car-right', 'p/tree']);
    expect(items.decor?.[0]?.frames).toEqual(['_composed/car-right.png']);
    expect(items.gem?.map((i) => i.composite)).toEqual(['p/gem']);
    expect(items.enemy).toBeUndefined();
    expect(Object.keys(items)).not.toContain('hero');
  });

  it('keeps pictures looking left out of the enemies unless flipped', () => {
    const left = el('bug', { direction: 'left', roles: ['enemy'] });
    expect(compositeRoleItems('p', [left]).enemy).toBeUndefined();
    expect(compositeRoleItems('p', [{ ...left, flipX: true }]).enemy).toHaveLength(1);
  });

  it('passes ownTheme on', () => {
    const items = compositeRoleItems('p', [el('walker', { roles: ['enemy'], ownTheme: true })]);
    expect(items.enemy?.[0]?.ownTheme).toBe(true);
  });
});

describe('compositeHeroFacing and compositeHeroes', () => {
  it('maps directions to hero facings', () => {
    expect(compositeHeroFacing('right')).toBe('side');
    expect(compositeHeroFacing('front')).toBe('front');
    expect(compositeHeroFacing('top')).toBe('rotate');
    expect(compositeHeroFacing('left')).toBeNull();
    expect(compositeHeroFacing('back')).toBeNull();
    expect(compositeHeroFacing(undefined)).toBe('front');
  });

  it('turns a flipped picture around', () => {
    expect(effectiveDirection({ direction: 'left', flipX: true })).toBe('right');
    expect(effectiveDirection({ direction: 'front', flipX: true })).toBe('front');
    expect(compositeHeroFacing(effectiveDirection({ direction: 'left', flipX: true }))).toBe(
      'side',
    );
  });

  it('keeps one hero per group, the best variant', () => {
    const heroes = compositeHeroes([
      { id: 'a-front', group: 'a', direction: 'front' as const, roles: ['hero'] },
      { id: 'a-right', group: 'a', direction: 'right' as const, roles: ['hero'] },
      { id: 'a-left', group: 'a', direction: 'left' as const, roles: ['hero'] },
      { id: 'b-left', group: 'b', direction: 'left' as const, roles: ['hero'] },
      { id: 'c', roles: ['decor'] },
    ]);
    expect(heroes.map((h) => h.id)).toEqual(['a-right']);
  });
});

describe('enumerations stay equal to the ones they repeat', () => {
  it('has the theme roles and the hero facings', () => {
    expect(COMPOSITE_ROLES.filter((r) => r !== 'hero')).toEqual([...THEME_ROLES]);
    expect(COMPOSITE_ROLES[0]).toBe('hero');
    for (const d of COMPOSITE_DIRECTIONS) {
      const facing = compositeHeroFacing(d);
      if (facing) expect(HERO_FACINGS as readonly string[]).toContain(facing);
    }
  });
});
