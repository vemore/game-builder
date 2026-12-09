import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COMPOSITE_DIRECTIONS,
  COMPOSITE_MAX_PARTS,
  COMPOSITE_ROLES,
  COMPOSITE_VIEWS,
  CompositeElementSchema,
  compositeHeroes,
  compositeRoleItems,
} from './composites';
import {
  CharacterRecipeSchema,
  RECIPE_ENUMS,
  RecipeFileSchema,
  buildingGrid,
  expandBuilding,
  expandCharacter,
  placeLayers,
  type BuildingStyle,
  type RecipeFile,
} from './composite-recipes';

const recipesDir = join(__dirname, '../../../assets-tools/recipes');
const committed = readdirSync(recipesDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => ({
    pack: f.replace(/\.json$/, ''),
    file: RecipeFileSchema.parse(JSON.parse(readFileSync(join(recipesDir, f), 'utf8'))),
  }));

const style: BuildingStyle = {
  id: 'blue',
  name: { fr: 'bleue', en: 'blue' },
  roofTop: { left: [0, 0], mid: [1, 0], right: [2, 0] },
  roofBottom: { left: [0, 1], mid: [1, 1], right: [2, 1] },
  gable: [3, 1],
  chimney: [3, 0],
  wall: { left: [0, 2], mid: [1, 2], right: [2, 2] },
  window: [0, 3],
  door: [1, 3],
};

describe('recipe enumerations (GB-136)', () => {
  it('repeat the ones of composites.ts (the recipe module is a leaf)', () => {
    expect([...RECIPE_ENUMS.roles]).toEqual([...COMPOSITE_ROLES]);
    expect([...RECIPE_ENUMS.directions]).toEqual([...COMPOSITE_DIRECTIONS]);
    expect([...RECIPE_ENUMS.views]).toEqual([...COMPOSITE_VIEWS]);
    expect(RECIPE_ENUMS.maxParts).toBe(COMPOSITE_MAX_PARTS);
  });
});

describe('placeLayers', () => {
  const sizes: Record<string, { width: number; height: number }> = {
    'body.png': { width: 100, height: 80 },
    'arm.png': { width: 20, height: 40 },
    'eye.png': { width: 10, height: 10 },
  };
  const sizeOf = (f: string) => sizes[f]!;

  it('pins a layer to a fraction of another one, in pixels, whatever the order of the list', () => {
    const placed = placeLayers(
      [
        // Drawn first (behind), placed after the body it hangs on.
        { file: 'arm.png', pin: [0, 0], at: { to: 'body', x: 1, y: 0.5 }, dx: -4 },
        { name: 'body', file: 'body.png' },
        { file: 'eye.png', pin: [0.5, 0.5], at: { to: 'body', x: 0.5, y: 0.25 }, flipX: true },
      ],
      sizeOf,
    );
    expect(placed).toEqual([
      { file: 'arm.png', x: 96, y: 40, flipX: false },
      { file: 'body.png', x: 0, y: 0, flipX: false },
      { file: 'eye.png', x: 45, y: 15, flipX: true },
    ]);
  });

  it('chains references and takes the canvas origin without a target', () => {
    const placed = placeLayers(
      [
        { name: 'a', file: 'body.png', at: { x: 10, y: 20 } },
        { name: 'b', file: 'arm.png', at: { to: 'a', x: 0, y: 1 } },
        { file: 'eye.png', at: { to: 'b', x: 1, y: 1 }, dx: 1, dy: 2 },
      ],
      sizeOf,
    );
    expect(placed.map((p) => [p.x, p.y])).toEqual([
      [10, 20],
      [10, 100],
      [31, 142],
    ]);
  });

  it('rejects a circle of references and an unknown target', () => {
    expect(() =>
      placeLayers(
        [
          { name: 'a', file: 'body.png', at: { to: 'b', x: 0, y: 0 } },
          { name: 'b', file: 'arm.png', at: { to: 'a', x: 0, y: 0 } },
        ],
        sizeOf,
      ),
    ).toThrow(/circle/);
    expect(() =>
      placeLayers([{ file: 'body.png', at: { to: 'nobody', x: 0, y: 0 } }], sizeOf),
    ).toThrow(/unknown target/);
  });
});

describe('character recipes', () => {
  const recipe = CharacterRecipeSchema.parse({
    kind: 'character',
    id: 'blob',
    name: { fr: 'Blob {color}', en: '{color} blob' },
    roles: ['hero'],
    tags: ['character'],
    direction: 'front',
    variants: [
      { id: 'red', color: { fr: 'rouge', en: 'red' }, tokens: { c: 'red', h: 'hand_red' } },
      { id: 'blue', color: { fr: 'bleu', en: 'blue' }, tokens: { c: 'blue', h: 'blue_hand' } },
    ],
    layers: [
      { name: 'body', file: 'PNG/body_{c}.png' },
      { file: 'PNG/{h}_open.png', at: { to: 'body', x: 1, y: 0.5 } },
    ],
  });

  it('expands to one element per colour, with the colour in the files, the id and the names', () => {
    const out = expandCharacter(recipe);
    expect(out.map((o) => o.element.id)).toEqual(['blob-red', 'blob-blue']);
    expect(out.map((o) => o.element.name)).toEqual([
      { fr: 'Blob rouge', en: 'Red blob' },
      { fr: 'Blob bleu', en: 'Blue blob' },
    ]);
    expect(out[1]!.layers.map((l) => l.file)).toEqual([
      'PNG/body_blue.png',
      'PNG/blue_hand_open.png',
    ]);
    expect(out[0]!.element).toMatchObject({
      origin: 'curated',
      direction: 'front',
      roles: ['hero'],
    });
    expect(out[0]!.element.tags).toContain('red');
  });

  it('refuses a variant without the tokens the layers use, a bad target and a layer name twice', () => {
    const bad = (over: Record<string, unknown>) =>
      CharacterRecipeSchema.safeParse({ ...recipe, ...over }).success;
    expect(bad({})).toBe(true);
    expect(
      bad({ variants: [{ id: 'red', color: { fr: 'r', en: 'r' }, tokens: { c: 'red' } }] }),
    ).toBe(false);
    expect(bad({ layers: [{ file: 'a_{c}_{h}.png', at: { to: 'nobody', x: 0, y: 0 } }] })).toBe(
      false,
    );
    expect(
      bad({
        layers: [
          { name: 'a', file: 'a_{c}_{h}.png' },
          { name: 'a', file: 'b_{c}_{h}.png' },
        ],
      }),
    ).toBe(false);
  });
});

describe('building recipes', () => {
  const names = (rows: ReturnType<typeof buildingGrid>) =>
    rows.map((r) => r.map(([c, row]) => `${c}${row}`).join(' '));

  it('lays out two roof rows (gable and chimney), then wall rows with windows and a door', () => {
    expect(names(buildingGrid(style, 3, 3))).toEqual(['00 30 20', '01 31 21', '02 13 22']);
    expect(names(buildingGrid(style, 5, 4))).toEqual([
      '00 30 10 10 20',
      '01 11 31 11 21',
      '02 03 12 03 22',
      '02 03 13 03 22',
    ]);
  });

  it('expands to one element per style and size, the sizes of a style sharing a group', () => {
    const out = expandBuilding({
      kind: 'building',
      id: 'house',
      name: { fr: 'Maison {style}', en: '{style} house' },
      roles: ['decor'],
      tags: ['building'],
      sheet: { path: 'Tilemap/t.png', cell: 16, pitch: 17, sha256: 'a'.repeat(64) },
      styles: [style],
      sizes: [
        { w: 3, h: 3 },
        { w: 5, h: 4 },
      ],
    });
    expect(out.map((o) => o.element.id)).toEqual(['house-blue-3x3', 'house-blue-5x4']);
    expect(out.map((o) => o.element.group)).toEqual(['house-blue', 'house-blue']);
    expect(out[0]!.element.name).toEqual({ fr: 'Maison bleue 3x3', en: 'Blue house 3x3' });
    expect(out[1]!.parts).toHaveLength(20);
    // Tile (3, 1) of a sheet with a 1 px margin goes to column 2, row 1 of the picture.
    expect(out[0]!.parts.find((p) => p.dx === 16 && p.dy === 16)).toMatchObject({ x: 51, y: 17 });
    for (const o of out) {
      expect(
        CompositeElementSchema.safeParse({ ...o.element, parts: o.parts }).success,
        o.element.id,
      ).toBe(true);
    }
  });

  it('refuses an even width (the door is in the middle) and more tiles than a picture may hold', () => {
    const file = (sizes: { w: number; h: number }[]) =>
      RecipeFileSchema.safeParse({
        version: 1,
        pack: 'p',
        recipes: [
          {
            kind: 'building',
            id: 'h',
            name: { fr: 'M', en: 'H' },
            roles: ['decor'],
            tags: [],
            sheet: { path: 't.png', cell: 16, pitch: 16, sha256: 'a'.repeat(64) },
            styles: [style],
            sizes,
          },
        ],
      }).success;
    expect(file([{ w: 5, h: 4 }])).toBe(true);
    expect(file([{ w: 4, h: 4 }])).toBe(false);
    expect(file([{ w: 11, h: 8 }])).toBe(false);
  });
});

describe('what the theme slots and the hero picker take from recipes', () => {
  const asIndexed = (e: { id: string }) => ({ ...e, path: `pack/_composed/${e.id}.png` });

  it('offers one house per style as scenery (the sizes are variants), every colour as a hero', () => {
    const houses = committed
      .flatMap(({ file }) => file.recipes)
      .flatMap((r) => (r.kind === 'building' ? expandBuilding(r) : []))
      .map((i) => asIndexed(i.element));
    const items = compositeRoleItems('kenney-tiny-town', houses as never).decor ?? [];
    expect(items.length).toBe(2);
    expect(items.every((i) => i.ownTheme)).toBe(true);
    expect(items[0]!.composite).toBe('kenney-tiny-town/house-blue-3x3');

    const monsters = committed
      .flatMap(({ file }) => file.recipes)
      .flatMap((r) => (r.kind === 'character' ? expandCharacter(r) : []))
      .map((i) => asIndexed(i.element));
    // One hero per colour and design, all facing the camera.
    expect(compositeHeroes(monsters as never).length).toBe(monsters.length);
  });
});

describe('committed recipes (assets-tools/recipes)', () => {
  it('lists a file for the packs that are in sources.json', () => {
    const sources = JSON.parse(
      readFileSync(join(__dirname, '../../../assets-tools/sources.json'), 'utf8'),
    ) as { packs: { id: string }[] };
    const ids = new Set(sources.packs.map((p) => p.id));
    expect(committed.length).toBeGreaterThan(0);
    for (const { pack, file } of committed) {
      expect(ids.has(pack), pack).toBe(true);
      expect(file.pack).toBe(pack);
    }
  });

  const characters = (file: RecipeFile) =>
    file.recipes.flatMap((r) => (r.kind === 'character' ? [r] : []));

  it('keeps one colour family per character: the colour tokens of a variant name its colour', () => {
    let checked = 0;
    for (const { file } of committed) {
      for (const recipe of characters(file)) {
        for (const variant of recipe.variants) {
          // `c` (Monster Builder), `b` and `h` (Shape Characters) are the colour tokens; the others
          // (eyes, nose, mouth) are neutral and may differ to stay readable on a dark body.
          for (const token of ['c', 'b', 'h']) {
            const value = variant.tokens[token];
            if (value === undefined) continue;
            expect(value, `${recipe.id}/${variant.id}/${token}`).toContain(variant.id);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(50);
  });

  it('gives every colour of a character the same layout: only the files differ', () => {
    for (const { file } of committed) {
      for (const recipe of characters(file)) {
        const layouts = expandCharacter(recipe).map((i) =>
          i.layers.map(({ file: _f, ...rest }) => rest),
        );
        for (const l of layouts) expect(l).toEqual(layouts[0]);
        const files = expandCharacter(recipe).map((i) => i.layers.map((l) => l.file).join('|'));
        expect(new Set(files).size).toBe(files.length);
      }
    }
  });
});
