import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ThemePreviewSchema,
  type AnimationEntry,
  type AssetManifestEntry,
  type PackEntry,
  type ThemeEntry,
} from '@game-builder/shared';
import { pickThemeSlots } from '../src/assets/theme-slots';
import { buildThemePreview, findPackPictures } from '../src/assets/theme-preview';

const pack = (id: string, over: Partial<PackEntry> = {}): PackEntry => ({
  id,
  name: id,
  page: 'https://kenney.nl/',
  kind: 'sprite',
  entries: 5,
  checksum: 'c',
  role: 'theme',
  dimension: '2d',
  styles: ['cartoon'],
  themes: ['grassland'],
  views: ['side'],
  resolution: 'medium',
  contents: ['characters'],
  usable: true,
  classification: { source: 'names', confidence: 0.9, uncertain: false, reasons: [] },
  compatible: [],
  ...over,
});

const theme = (over: Partial<ThemeEntry> = {}): ThemeEntry => ({
  id: 'grassland',
  dimension: '2d',
  style: 'cartoon',
  views: ['side'],
  mainPack: 'main',
  packs: ['main'],
  compatiblePacks: ['extra'],
  ...over,
});

const sprite = (library: string, file: string, tags: string[], size = 64): AssetManifestEntry => ({
  id: `${library}/${file}`,
  library,
  path: `${library}/${file}.png`,
  kind: 'sprite',
  tags,
  license: 'CC0',
  source: 'https://kenney.nl/',
  width: size,
  height: size,
});

const anim = (
  library: string,
  subject: string,
  action: string,
  frames: number,
): AnimationEntry => ({
  id: `${library}/anim/${subject}-${action}`,
  library,
  subject,
  action: action as AnimationEntry['action'],
  kind: 'sprite',
  origin: 'pair',
  image: `${library}/${subject}_1.png`,
  frames: Array.from({ length: frames }, (_, i) => ({
    path: `${library}/${subject}_${i + 1}.png`,
  })),
  width: 32,
  height: 32,
  fps: 8,
  loop: true,
  tags: [],
  license: 'CC0',
  source: 'https://kenney.nl/',
});

describe('pickThemeSlots', () => {
  const packs = new Map([
    ['main', pack('main')],
    ['extra', pack('extra', { role: 'support', themes: [], views: [] })],
  ]);

  it('takes the main pack first, then compatible packs, and skips slots it does not know', () => {
    const slots = pickThemeSlots(
      {
        style: 'cartoon',
        theme: theme(),
        packs,
        entries: [sprite('extra', 'coinGold', ['items']), sprite('main', 'rock', ['tiles'])],
        animations: [anim('main', 'bee', 'fly', 2), anim('extra', 'slime', 'walk', 2)],
      },
      ['hero', 'enemy', 'coin', 'background'],
    );
    // The bee of the main pack wins over the slime of a compatible pack.
    expect(slots.enemy?.animation?.id).toBe('main/anim/bee-fly');
    expect(slots.enemy?.animation?.frames).toHaveLength(2);
    // Nothing in the main pack for the coin: the compatible pack gives its picture.
    expect(slots.coin?.assetId).toBe('extra/coinGold');
    expect(slots.hero).toBeUndefined();
    expect(slots.background).toBeUndefined();
  });

  it('leaves a slot empty when nothing fits (the game draws it itself)', () => {
    const slots = pickThemeSlots(
      { style: 'cartoon', theme: theme(), packs, entries: [], animations: [] },
      ['enemy', 'coin'],
    );
    expect(slots).toEqual({});
  });

  it('ignores animations made of atlas rectangles and 3D packs', () => {
    const rect = anim('main', 'bee', 'fly', 2);
    rect.frames = rect.frames.map((f, i) => ({ ...f, x: i * 8, y: 0, w: 8, h: 8 }));
    const threeD = new Map([['main', pack('main', { dimension: '3d' })]]);
    expect(
      pickThemeSlots({ style: 'cartoon', theme: theme(), packs, entries: [], animations: [rect] }, [
        'enemy',
      ]),
    ).toEqual({});
    expect(
      pickThemeSlots(
        {
          style: 'cartoon',
          theme: theme({ compatiblePacks: [] }),
          packs: threeD,
          entries: [],
          animations: [anim('main', 'bee', 'fly', 2)],
        },
        ['enemy'],
      ),
    ).toEqual({});
  });
});

describe('buildThemePreview', () => {
  const base = {
    packs: new Map([['main', pack('main', { resolution: 'tiny', tileSize: 16 })]]),
    entriesByLibrary: new Map<string, AssetManifestEntry[]>(),
    animationsByLibrary: new Map<string, AnimationEntry[]>(),
    heroes: [],
    previewPictures: () => [] as string[],
  };

  it('is valid and still usable with nothing but tiles', () => {
    const preview = buildThemePreview({
      ...base,
      theme: theme(),
      entriesByLibrary: new Map([
        [
          'main',
          [
            sprite('main', 'grassMid', ['tiles'], 16),
            sprite('main', 'tree', ['tiles'], 16),
            sprite('main', 'tilemap_packed', ['tiles'], 16),
          ],
        ],
      ]),
    });
    expect(ThemePreviewSchema.parse(preview)).toEqual(preview);
    expect(preview).toMatchObject({ kind: '2d', pixelated: true, tileSize: 16, extras: [] });
    // Decor and sheets come after the ground, sheets never.
    expect(preview.ground).toEqual(['main/grassMid.png', 'main/tree.png']);
    expect(preview.actor).toBeUndefined();
  });

  it('shows the preview pictures of the packs of a 3D theme', () => {
    const preview = buildThemePreview({
      ...base,
      theme: theme({ dimension: '3d', style: 'cartoon-3d', views: ['3d'], packs: ['main', 'b'] }),
      previewPictures: (id) => [`${id}/Preview.png`, `${id}/Sample.png`],
    });
    expect(preview.kind).toBe('3d');
    expect(preview.pictures).toEqual([
      'main/Preview.png',
      'main/Sample.png',
      'b/Preview.png',
      'b/Sample.png',
    ]);
  });
});

describe('findPackPictures', () => {
  it('finds Previews/*.png, then a root Preview file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gb-previews-'));
    try {
      mkdirSync(join(dir, 'kit', 'Previews'), { recursive: true });
      writeFileSync(join(dir, 'kit', 'Previews', 'a.png'), 'x');
      writeFileSync(join(dir, 'kit', 'Previews', 'b.png'), 'x');
      expect(findPackPictures(dir, 'kit')).toEqual(['kit/Previews/a.png', 'kit/Previews/b.png']);
      mkdirSync(join(dir, 'nature'), { recursive: true });
      writeFileSync(join(dir, 'nature', 'Preview_1.jpg'), 'x');
      expect(findPackPictures(dir, 'nature')).toEqual(['nature/Preview_1.jpg']);
      expect(findPackPictures(dir, 'missing')).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
