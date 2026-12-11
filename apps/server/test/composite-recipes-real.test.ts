import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  RecipeFileSchema,
  expandBuilding,
  expandCharacter,
  expandFacade,
  placeLayers,
  type RecipeFile,
} from '@game-builder/shared';
import { assembleComposite, assembleLayers, readSheet } from '../src/assets/compose-image';

/**
 * Every committed recipe file of `assets-tools/recipes/` against the real pack (GB-136, GB-137):
 * the files exist, the sheet is the one the recipe was written for, every element assembles into a
 * picture of a sensible size. Packs are downloaded, not committed: a pack missing from the local
 * library (`data/assets`, or GB_ASSETS_DIR) is skipped.
 */
const root = join(__dirname, '..', '..', '..');
const assetsDir = process.env.GB_ASSETS_DIR ?? join(root, 'data', 'assets');
const recipesDir = join(root, 'assets-tools', 'recipes');

const files = readdirSync(recipesDir).filter((f) => f.endsWith('.json'));

describe('committed recipes against the installed packs', () => {
  for (const f of files) {
    const pack = f.replace(/\.json$/, '');
    describe.skipIf(!existsSync(join(assetsDir, pack, '_pack.json')))(pack, () => {
      const recipes: RecipeFile = RecipeFileSchema.parse(
        JSON.parse(readFileSync(join(recipesDir, f), 'utf8')),
      );
      const read = (rel: string) => readFileSync(join(assetsDir, pack, rel));
      const images = new Map<string, ReturnType<typeof readSheet>>();
      const image = (rel: string) => {
        let img = images.get(rel);
        if (!img) images.set(rel, (img = readSheet(read(rel))));
        return img;
      };

      for (const recipe of recipes.recipes) {
        if (recipe.kind === 'facade') {
          it(`${recipe.id}: describes the installed sheet and assembles every size`, () => {
            expect(createHash('sha256').update(read(recipe.sheet.path)).digest('hex')).toBe(
              recipe.sheet.sha256,
            );
            const sheet = image(recipe.sheet.path);
            const built = expandFacade(recipe);
            expect(built.length).toBe(recipe.styles.length * recipe.sizes.length);
            for (const { element, parts } of built) {
              const art = assembleComposite(sheet, parts, { keyColor: recipe.sheet.keyColor });
              const size = /-(\d+)x(\d+)$/.exec(element.id)!;
              // As wide as the tiles, at least a roof, a coping, a floor, a cornice and a ground floor tall.
              expect(art.width, element.id).toBe(Number(size[1]) * recipe.sheet.cell);
              expect(art.height, element.id).toBeGreaterThanOrEqual(32 + 4 + 25 + 35);
              expect(art.height, element.id).toBeLessThanOrEqual(256);
            }
          });
        } else if (recipe.kind === 'building') {
          it(`${recipe.id}: describes the installed sheet and assembles every size`, () => {
            expect(createHash('sha256').update(read(recipe.sheet.path)).digest('hex')).toBe(
              recipe.sheet.sha256,
            );
            const sheet = image(recipe.sheet.path);
            const built = expandBuilding(recipe);
            expect(built.length).toBe(recipe.styles.length * recipe.sizes.length);
            for (const { element, parts } of built) {
              const art = assembleComposite(sheet, parts, { keyColor: recipe.sheet.keyColor });
              const size = /-(\d+)x(\d+)$/.exec(element.id)!;
              // A full grid of tiles, trimmed: no more than the grid, at least most of it.
              const gridW = Number(size[1]) * recipe.sheet.cell;
              const gridH = Number(size[2]) * recipe.sheet.cell;
              expect(art.width, element.id).toBeLessThanOrEqual(gridW);
              expect(art.width, element.id).toBeGreaterThan(gridW - recipe.sheet.cell);
              expect(art.height, element.id).toBeLessThanOrEqual(gridH);
              expect(art.height, element.id).toBeGreaterThan(gridH - recipe.sheet.cell);
            }
          });
        } else {
          it(`${recipe.id}: every file of every colour exists and the picture is assembled`, () => {
            for (const { element, layers } of expandCharacter(recipe)) {
              for (const l of layers) {
                expect(existsSync(join(assetsDir, pack, l.file)), `${element.id}: ${l.file}`).toBe(
                  true,
                );
              }
              const placed = placeLayers(layers, image);
              const art = assembleLayers(
                placed.map((p) => ({ image: image(p.file), x: p.x, y: p.y, flipX: p.flipX })),
              );
              expect(art.width, element.id).toBeGreaterThan(40);
              expect(art.height, element.id).toBeGreaterThan(40);
              expect(art.width, element.id).toBeLessThanOrEqual(1024);
              expect(art.height, element.id).toBeLessThanOrEqual(1024);
            }
          });
        }
      }
    });
  }
});
