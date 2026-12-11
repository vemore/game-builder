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
  expandFacade,
  facadeParts,
  placeLayers,
  type BuildingStyle,
  type FacadeRecipe,
  type FacadeStyle,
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

  it('moves a named layer by a pose, and what hangs on it follows', () => {
    const layers = [
      { name: 'body', file: 'body.png' },
      { file: 'eye.png', pin: [0.5, 0.5] as [number, number], at: { to: 'body', x: 0.5, y: 0.25 } },
      { name: 'arm', file: 'arm.png', at: { x: 0, y: 0 } },
    ];
    const still = placeLayers(layers, sizeOf);
    const step = placeLayers(layers, sizeOf, { body: { dy: -6 }, arm: { dx: 3, dy: 2 } });
    expect(
      step.map((p) => [p.x - still[0 + step.indexOf(p)]!.x, p.y - still[step.indexOf(p)]!.y]),
    ).toEqual([
      [0, -6],
      [0, -6],
      [3, 2],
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

  it('expands the poses of a walk, and refuses a pose that moves an unknown layer', () => {
    const walk = [{ body: { dy: -4 } }, { body: { dy: -4, dx: 2 } }];
    const withPoses = CharacterRecipeSchema.parse({ ...recipe, poses: { walk } });
    expect(expandCharacter(withPoses).map((i) => i.walk)).toEqual([walk, walk]);
    expect(expandCharacter(recipe)[0]!.walk).toEqual([]);
    expect(
      CharacterRecipeSchema.safeParse({ ...recipe, poses: { walk: [{ body: {} }, { leg: {} }] } })
        .success,
    ).toBe(false);
    // At least two steps for a walk.
    expect(
      CharacterRecipeSchema.safeParse({ ...recipe, poses: { walk: [{ body: {} }] } }).success,
    ).toBe(false);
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

describe('facade recipes', () => {
  const band = (y: number, h: number) => ({ y, h, left: 0, mid: 1, right: 2 });
  const facade: FacadeStyle = {
    id: 'red',
    name: { fr: 'rouge', en: 'red' },
    roofTop: { left: [0, 0], mid: [1, 0], right: [2, 0] },
    roofMiddle: { left: [0, 1], mid: [1, 1], right: [2, 1] },
    roofBottom: { left: [0, 2], mid: [1, 2], right: [2, 2] },
    top: band(48, 4),
    floor: band(52, 16),
    cornice: band(68, 9),
    ground: band(77, 35),
    window: [3, 0],
    groundWindowDy: 14,
    door: [[3, 1]],
    doorLift: 5,
  };
  const sheet = { cell: 16, pitch: 16 };
  const recipe = (sizes: FacadeRecipe['sizes']): FacadeRecipe => ({
    kind: 'facade',
    id: 'block',
    name: { fr: 'Immeuble {style}', en: '{style} block' },
    roles: ['decor'],
    tags: ['building'],
    sheet: { path: 'Tilemap/t.png', cell: 16, pitch: 16, sha256: 'a'.repeat(64) },
    styles: [facade],
    sizes,
  });

  it('stacks the roof, the coping, floors with their cornice and the ground floor, then windows and the door', () => {
    const parts = facadeParts(facade, { w: 5, floors: 2 }, sheet);
    const bands = parts.filter((p) => p.h !== 16 || p.y >= 48);
    // Roof: two rows of 5 tiles; the bands start under it (32 px) and add up to 4 + 2 x 25 + 35.
    expect(parts.slice(0, 10).map((p) => `${p.x / 16}${p.y / 16}`)).toEqual([
      '00',
      '10',
      '10',
      '10',
      '20',
      '02',
      '12',
      '12',
      '12',
      '22',
    ]);
    expect(parts.slice(0, 10).map((p) => p.dy)).toEqual([0, 0, 0, 0, 0, 16, 16, 16, 16, 16]);
    const last = bands.filter((p) => p.y === 77 && p.dx === 0)[0]!;
    expect(last.dy).toBe(32 + 4 + 2 * 25);
    expect(last.h).toBe(35);
    // Windows: columns 1 and 3 (an odd distance from the middle column 2), on both floors and
    // on the ground floor; one door in the middle column.
    const windows = parts.filter((p) => p.x === 48 && p.y === 0);
    expect(windows.map((p) => [p.dx, p.dy])).toEqual([
      [16, 36],
      [48, 36],
      [16, 61],
      [48, 61],
      [16, 86 + 14],
      [48, 86 + 14],
    ]);
    const door = parts.filter((p) => p.x === 48 && p.y === 16);
    expect(door).toHaveLength(1);
    // The door stands 5 px above the bottom of the picture (32 + 4 + 50 + 35 = 121).
    expect([door[0]!.dx, door[0]!.dy]).toEqual([32, 121 - 5 - 16]);
  });

  it('expands to one element per style and size, with the floors in the id, tags and group', () => {
    const out = expandFacade(
      recipe([
        { w: 5, floors: 1 },
        { w: 5, floors: 2, roofRows: 3 },
      ]),
    );
    expect(out.map((o) => o.element.id)).toEqual(['block-red-5x1', 'block-red-5x2']);
    expect(out.map((o) => o.element.group)).toEqual(['block-red', 'block-red']);
    expect(out[1]!.element.tags).toEqual(expect.arrayContaining(['building', 'red', 'w5', 'f2']));
    expect(out[0]!.element.name).toEqual({ fr: 'Immeuble rouge 5x1', en: 'Red block 5x1' });
    for (const o of out) {
      expect(
        CompositeElementSchema.safeParse({ ...o.element, parts: o.parts }).success,
        o.element.id,
      ).toBe(true);
    }
  });

  it('refuses an even width and a size that needs more parts than a picture may hold', () => {
    const file = (sizes: FacadeRecipe['sizes']) =>
      RecipeFileSchema.safeParse({ version: 1, pack: 'p', recipes: [recipe(sizes)] }).success;
    expect(file([{ w: 7, floors: 2 }])).toBe(true);
    expect(file([{ w: 6, floors: 1 }])).toBe(false);
    expect(file([{ w: 11, floors: 3, roofRows: 4 }])).toBe(false);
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
            // A second look of a colour (`red-grumpy`, GB-164) keeps the colour of its first one.
            expect(value, `${recipe.id}/${variant.id}/${token}`).toContain(
              variant.id.split('-')[0]!,
            );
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
