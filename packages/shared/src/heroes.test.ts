import { describe, expect, it } from 'vitest';
import { HeroEntrySchema, heroSlotValue, type HeroEntry } from './heroes';

const rect = (x: number) => ({ x, y: 2, w: 17, h: 21 });
const sheet = 'kenney-platformer-art-pixel-redux/spritesheet.png';

function sheetHero(extra: Partial<HeroEntry> = {}): HeroEntry {
  return HeroEntrySchema.parse({
    id: 'kenney-platformer-art-pixel-redux/green',
    library: 'kenney-platformer-art-pixel-redux',
    dimension: '2d',
    views: ['side'],
    name: { fr: 'Petit martien vert', en: 'Little green martian' },
    tags: ['2d'],
    image: sheet,
    imageRect: rect(441),
    frames: { idle: [sheet], walk: [sheet, sheet] },
    frameRects: { idle: [rect(441)], walk: [rect(441), rect(464)] },
    keyColor: '#5e81a2',
    facing: 'front',
    pixelArt: true,
    license: 'CC0',
    source: 'https://opengameart.org/content/platformer-art-pixel-redux',
    ...extra,
  });
}

describe('heroes made of rectangles of a sheet (GB-064)', () => {
  it('passes the rectangles and the key colour to the slot of the game', () => {
    const slot = heroSlotValue(sheetHero());
    expect(slot.url).toBe('/assets/kenney-platformer-art-pixel-redux/spritesheet.png');
    expect(slot.previewRect).toEqual(rect(441));
    expect(slot.rects?.walk).toEqual([rect(441), rect(464)]);
    expect(slot.frames?.walk).toHaveLength(2);
    expect(slot.keyColor).toBe('#5e81a2');
  });

  it('gives a plain hero no rectangle at all', () => {
    const slot = heroSlotValue(
      HeroEntrySchema.parse({
        ...sheetHero(),
        image: 'p/hero.png',
        imageRect: undefined,
        frames: { idle: ['p/hero.png'] },
        frameRects: undefined,
        keyColor: undefined,
      }),
    );
    expect(slot.rects).toBeUndefined();
    expect(slot.previewRect).toBeUndefined();
    expect(slot.keyColor).toBeUndefined();
  });

  it('uses the image rectangle for a hero without frames of its own', () => {
    const slot = heroSlotValue(
      HeroEntrySchema.parse({ ...sheetHero(), frames: undefined, frameRects: { idle: undefined } }),
    );
    expect(slot.frames?.idle).toHaveLength(1);
  });

  it('refuses rectangles that do not match the frames, or a bad key colour', () => {
    expect(() => sheetHero({ frameRects: { walk: [rect(441)] } })).toThrow();
    expect(() => sheetHero({ keyColor: 'blue' })).toThrow();
    expect(() => sheetHero({ imageRect: { x: 0, y: 0, w: 0, h: 4 } })).toThrow();
  });
});
