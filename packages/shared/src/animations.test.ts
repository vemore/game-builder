import { describe, expect, it } from 'vitest';
import {
  AnimationEntrySchema,
  AnimationIndexSchema,
  DEFAULT_FPS,
  groupAnimations,
  isSheetCandidate,
  parseKenneyTxt,
  parseKenneyXml,
  parseTexturePackerJson,
  type AnimationEntry,
  type GroupAtlas,
  type GroupFile,
  type GroupOptions,
} from './animations';

const LIB = 'kenney-test';
const OPTS: GroupOptions = { library: LIB, source: 'https://example.org/pack', packTags: ['2d'] };

/** [relative path, width, height] -> manifest-like files. */
const files = (...list: [string, number, number][]): GroupFile[] =>
  list.map(([p, width, height]) => ({ path: `${LIB}/${p}`, width, height }));

const run = (f: GroupFile[], atlases: GroupAtlas[] = [], opts: Partial<GroupOptions> = {}) =>
  groupAnimations(f, atlases, { ...OPTS, ...opts });

const find = (list: AnimationEntry[], id: string) => list.find((a) => a.id === `${LIB}/anim/${id}`);
const ids = (list: AnimationEntry[]) => list.map((a) => a.id.replace(`${LIB}/anim/`, ''));

describe('groupAnimations: pairs and poses', () => {
  const enemies = files(
    ['PNG/Enemies/bee.png', 128, 128],
    ['PNG/Enemies/bee_move.png', 128, 128],
    ['PNG/Enemies/bee_dead.png', 128, 128],
    ['PNG/Enemies/slimeBlue.png', 128, 128],
    ['PNG/Enemies/slimeBlue_move.png', 128, 128],
    ['PNG/Enemies/slimeBlue_dead.png', 128, 128],
    ['PNG/Enemies/slimeBlue_hit.png', 128, 128],
    ['PNG/Enemies/ladybug.png', 128, 128],
    ['PNG/Enemies/ladybug_fly.png', 128, 128],
    ['PNG/Enemies/snail.png', 128, 128],
    ['PNG/Enemies/barnacle.png', 128, 128],
    ['PNG/Enemies/barnacle_dead.png', 128, 128],
  );

  it('makes a 2-frame animation of base + base_move, with the base first', () => {
    const out = run(enemies);
    const bee = find(out, 'bee-move')!;
    expect(bee.frames.map((f) => f.path)).toEqual([
      `${LIB}/PNG/Enemies/bee.png`,
      `${LIB}/PNG/Enemies/bee_move.png`,
    ]);
    expect(bee).toMatchObject({ origin: 'pair', loop: true, fps: DEFAULT_FPS.move, width: 128 });
    expect(find(out, 'ladybug-fly')!.fps).toBe(DEFAULT_FPS.fly);
    expect(find(out, 'slime-blue-move')).toBeDefined();
  });

  it('turns dead / hit poses of an animated subject into 1-frame entries that do not loop', () => {
    const out = run(enemies);
    expect(find(out, 'slime-blue-dead')).toMatchObject({ loop: false });
    expect(find(out, 'slime-blue-dead')!.frames).toHaveLength(1);
    expect(find(out, 'slime-blue-hurt')!.frames[0]!.path).toContain('slimeBlue_hit.png');
    expect(find(out, 'bee-dead')).toBeDefined();
  });

  it('ignores poses of a subject that has no animation', () => {
    const out = run(enemies);
    expect(find(out, 'barnacle-dead')).toBeUndefined();
    expect(ids(out)).not.toContain('snail-move');
  });

  it('validates against the schema', () => {
    const out = run(enemies);
    expect(out.length).toBeGreaterThan(5);
    for (const a of out) expect(AnimationEntrySchema.safeParse(a).success).toBe(true);
    expect(
      AnimationIndexSchema.safeParse({
        version: 1,
        generatedAt: '2026-12-07T10:00:00.000Z',
        animations: out,
      }).success,
    ).toBe(true);
  });
});

describe('groupAnimations: letter frames', () => {
  it('groups name_a, name_b; the action comes from the name or defaults to move', () => {
    const out = run(
      files(
        ['Enemies/Default/bee_a.png', 64, 64],
        ['Enemies/Default/bee_b.png', 64, 64],
        ['Enemies/Default/bee_rest.png', 64, 64],
        ['Enemies/Default/fish_blue_swim_a.png', 64, 64],
        ['Enemies/Default/fish_blue_swim_b.png', 64, 64],
        ['Enemies/Default/ladybug_walk_a.png', 64, 64],
        ['Enemies/Default/ladybug_walk_b.png', 64, 64],
      ),
    );
    expect(find(out, 'bee-move')!.frames).toHaveLength(2);
    expect(find(out, 'bee-move')!.origin).toBe('letters');
    expect(find(out, 'fish-blue-swim')).toBeDefined();
    expect(find(out, 'ladybug-walk')).toBeDefined();
    expect(find(out, 'bee-idle')!.frames).toHaveLength(1);
  });

  it('refuses lettered variants of terrain, HD textures and interface packs', () => {
    const ramps = files(
      ['Tiles/terrain_dirt_ramp_a.png', 64, 64],
      ['Tiles/terrain_dirt_ramp_b.png', 64, 64],
      ['Default/cone_a.png', 512, 512],
      ['Default/cone_b.png', 512, 512],
    );
    expect(run(ramps)).toEqual([]);
    const ui = files(['Misc/gem_a.png', 64, 64], ['Misc/gem_b.png', 64, 64]);
    expect(run(ui)).toHaveLength(1);
    expect(run(ui, [], { interfacePack: true })).toEqual([]);
  });

  it('needs consecutive letters of about the same size', () => {
    expect(run(files(['x/bee_a.png', 64, 64], ['x/bee_c.png', 64, 64]))).toEqual([]);
    expect(run(files(['x/bee_a.png', 64, 64], ['x/bee_b.png', 30, 20]))).toEqual([]);
  });
});

describe('groupAnimations: numbered frames', () => {
  it('orders Walk (1)..Walk (10) numerically, not alphabetically', () => {
    const list: [string, number, number][] = [];
    for (let i = 1; i <= 10; i++) list.push([`Hero/Walk (${i}).png`, 96, 96]);
    for (let i = 1; i <= 4; i++) list.push([`Hero/Idle (${i}).png`, 96, 96]);
    const out = run(files(...list));
    const walk = find(out, 'hero-walk')!;
    expect(walk.frames.map((f) => f.path.match(/\((\d+)\)/)![1])).toEqual(
      Array.from({ length: 10 }, (_, i) => String(i + 1)),
    );
    expect(walk).toMatchObject({ origin: 'sequence', fps: 8, loop: true });
    expect(find(out, 'hero-idle')).toMatchObject({ fps: 4 });
  });

  it('groups p1_walk01..p1_walk11 and fishSwim1 / fishSwim2 of slightly different sizes', () => {
    const list: [string, number, number][] = [];
    for (let i = 1; i <= 11; i++) {
      list.push([`Player/p1_walk/PNG/p1_walk${String(i).padStart(2, '0')}.png`, 72, 97]);
    }
    list.push(['Enemies/fishSwim1.png', 66, 42], ['Enemies/fishSwim2.png', 62, 43]);
    const out = run(files(...list));
    expect(find(out, 'p1-walk')!.frames).toHaveLength(11);
    expect(find(out, 'fish-swim')!.frames).toHaveLength(2);
  });

  it('takes the action from the folder (Walk/1.png, Walk/2.png) and loops in anim folders', () => {
    const out = run(
      files(
        ['Zombie/Walk/1.png', 50, 60],
        ['Zombie/Walk/2.png', 50, 60],
        ['Zombie/Walk/3.png', 50, 60],
        ['Coin/anim/frame-0.png', 16, 16],
        ['Coin/anim/frame-1.png', 16, 16],
      ),
    );
    expect(find(out, 'zombie-walk')!.frames).toHaveLength(3);
    expect(find(out, 'coin-loop')!.frames).toHaveLength(2);
  });

  it('does NOT group variants: cloud1..8, bush1..4, treeSmall_green1..3, emote_dots1..3', () => {
    const list: [string, number, number][] = [];
    const sizes = [
      [129, 71],
      [143, 90],
      [98, 60],
      [150, 100],
      [120, 80],
      [60, 40],
      [200, 100],
      [90, 50],
    ];
    sizes.forEach(([w, h], i) => list.push([`Items/cloud${i + 1}.png`, w!, h!]));
    for (let i = 1; i <= 4; i++) list.push([`Items/bush${i}.png`, 64, 48]);
    for (let i = 1; i <= 3; i++) list.push([`Items/treeSmall_green${i}.png`, 64, 64]);
    for (let i = 1; i <= 3; i++) list.push([`Pixel/emote_dots${i}.png`, 16, 16]);
    expect(run(files(...list))).toEqual([]);
  });

  it('groups numbered frames of things that move without an action word (GB-030)', () => {
    const out = run(
      files(
        ['Items/flagBlue1.png', 128, 128],
        ['Items/flagBlue2.png', 128, 128],
        ['Items/flagRed1.png', 128, 128],
        ['Items/flagRed2.png', 128, 128],
        ['Enemies/spikeBall1.png', 142, 148],
        ['Enemies/spikeBall_2.png', 142, 148],
        ['Enemies/sun1.png', 142, 148],
        ['Enemies/sun2.png', 142, 148],
        ['Items/gold_1.png', 84, 84],
        ['Items/gold_2.png', 70, 84],
        ['Items/gold_3.png', 50, 84],
        ['Items/gold_4.png', 20, 84],
        ['Tiles/torch1.png', 128, 128],
        ['Tiles/torch2.png', 128, 128],
        ['Tiles/lava1.png', 16, 16],
        ['Tiles/lava2.png', 16, 16],
      ),
    );
    expect(ids(out)).toEqual([
      'flag-blue-loop',
      'flag-red-loop',
      'gold-loop',
      'lava-loop',
      'spike-ball-loop',
      'sun-loop',
      'torch-loop',
    ]);
    expect(find(out, 'flag-blue-loop')).toMatchObject({
      origin: 'sequence',
      action: 'loop',
      loop: true,
      width: 128,
    });
    expect(find(out, 'gold-loop')!.frames).toHaveLength(4);
    expect(find(out, 'spike-ball-loop')!.frames.map((f) => f.path)).toEqual([
      `${LIB}/Enemies/spikeBall1.png`,
      `${LIB}/Enemies/spikeBall_2.png`,
    ]);
  });

  it('keeps rejecting named groups that are not frames: other words, gaps, odd sizes, 9+ pictures', () => {
    const list: [string, number, number][] = [];
    // The word has to be a whole word: flagpole, sunflower, coinage are other things.
    for (let i = 1; i <= 2; i++) list.push([`Items/flagpole${i}.png`, 64, 64]);
    for (let i = 1; i <= 2; i++) list.push([`Items/sunflower${i}.png`, 64, 64]);
    // A gap in the numbers (the group starts at 2, or skips one).
    list.push(['Items/flagGreen2.png', 64, 64], ['Items/flagGreen3.png', 64, 64]);
    list.push(['Items/coin1.png', 32, 32], ['Items/coin3.png', 32, 32]);
    // Pictures of very different sizes are not poses of one thing.
    list.push(['Items/torchBig1.png', 128, 128], ['Items/torchBig2.png', 40, 40]);
    // Too many pictures for a short loop.
    for (let i = 1; i <= 9; i++) list.push([`Items/water${i}.png`, 16, 16]);
    expect(run(files(...list))).toEqual([]);
  });

  it('does not group tile numbering (0001..0100) or gaps in the numbers', () => {
    const tiles: [string, number, number][] = [];
    for (let i = 0; i < 40; i++)
      tiles.push([`Tiles/tile_${String(i).padStart(4, '0')}.png`, 16, 16]);
    expect(run(files(...tiles))).toEqual([]);
    expect(
      run(files(['a/walk1.png', 32, 32], ['a/walk2.png', 32, 32], ['a/walk4.png', 32, 32])),
    ).toEqual([]);
    expect(run(files(['a/walk3.png', 32, 32], ['a/walk4.png', 32, 32]))).toEqual([]);
  });

  it('groups an effect numbered from 0 with many frames (fire00..fire19) but not smoke_01..10', () => {
    const fire: [string, number, number][] = [];
    for (let i = 0; i < 20; i++)
      fire.push([`Effects/fire${String(i).padStart(2, '0')}.png`, 16, 40]);
    expect(find(run(files(...fire)), 'fire-loop')!.frames).toHaveLength(20);
    const smoke: [string, number, number][] = [];
    for (let i = 1; i <= 10; i++)
      smoke.push([`Particles/smoke_${String(i).padStart(2, '0')}.png`, 64, 64]);
    expect(run(files(...smoke))).toEqual([]);
  });

  it('knows explosion and spin as actions that play once / fast', () => {
    const list: [string, number, number][] = [];
    for (let i = 1; i <= 5; i++) list.push([`Fx/explosion${i}.png`, 64, 64]);
    for (let i = 1; i <= 4; i++) list.push([`Items/coin_spin${i}.png`, 32, 32]);
    const out = run(files(...list));
    expect(find(out, 'explosion-explode')).toMatchObject({ loop: false, fps: 15 });
    expect(find(out, 'coin-spin')).toMatchObject({ loop: true, fps: 12 });
  });
});

describe('groupAnimations: pack variants', () => {
  it('keeps only the preferred folder and skips Double / Retina copies', () => {
    const f = files(
      ['PNG/Default/bee_a.png', 64, 64],
      ['PNG/Default/bee_b.png', 64, 64],
      ['PNG/Double/bee_a.png', 128, 128],
      ['PNG/Double/bee_b.png', 128, 128],
      ['PNG/Retina/fly_a.png', 128, 128],
      ['PNG/Retina/fly_b.png', 128, 128],
    );
    const out = run(f);
    expect(ids(out)).toEqual(['bee-move']);
    expect(out[0]!.frames[0]!.path).toContain('Default');
    expect(ids(run(f, [], { preferredPrefix: 'PNG/Default' }))).toEqual(['bee-move']);
    expect(run(f, [], { preferredPrefix: 'PNG/Other' })).toEqual([]);
  });
});

describe('atlas parsers', () => {
  it('parses a Kenney XML atlas (imagePath, entities, trimmed frames)', () => {
    const xml = `<TextureAtlas imagePath="spritesheet-enemies-default.png">
      <SubTexture name="bee_a" x="192" y="320" width="64" height="64"/>
      <SubTexture name="bee_b" x="448" y="128" width="64" height="64"/>
      <SubTexture name="a&amp;b" x="0" y="0" width="8" height="8" frameX="-2" frameY="-1" frameWidth="12" frameHeight="10"/>
      <SubTexture name="bad" x="0" y="0" width="0" height="8"/>
    </TextureAtlas>`;
    const r = parseKenneyXml(xml);
    expect(r.imagePath).toBe('spritesheet-enemies-default.png');
    expect(r.frames.map((f) => f.name)).toEqual(['bee_a', 'bee_b', 'a&b']);
    expect(r.frames[0]).toMatchObject({ x: 192, y: 320, w: 64, h: 64 });
    expect(r.frames[2]).toMatchObject({ ox: 2, oy: 1, sw: 12, sh: 10 });
  });

  it('parses a Kenney TXT atlas and ignores a tile grid description', () => {
    const txt =
      'blockerBody = 203 0 51 51\r\nfishSwim1 = 76 0 66 42\r\nfishSwim2 = 73 43 62 43\r\n';
    expect(parseKenneyTxt(txt).frames).toHaveLength(3);
    expect(parseKenneyTxt(txt).frames[1]).toEqual({ name: 'fishSwim1', x: 76, y: 0, w: 66, h: 42 });
    const prose =
      'Tilesheet information:\n\nTile size  •  16px × 16px\n---\nTotal tiles  •  132 tiles';
    expect(parseKenneyTxt(prose).frames).toEqual([]);
  });

  it('parses TexturePacker JSON in hash and array forms, with a BOM, and refuses rotation', () => {
    const hash = {
      frames: {
        'walk 1': {
          frame: { x: 0, y: 0, w: 67, h: 92 },
          rotated: false,
          trimmed: true,
          spriteSourceSize: { x: 4, y: 5, w: 67, h: 92 },
          sourceSize: { w: 73, h: 97 },
        },
      },
      meta: { image: 'p1.png' },
    };
    const r = parseTexturePackerJson(`\uFEFF${JSON.stringify(hash)}`);
    expect(r.imagePath).toBe('p1.png');
    expect(r.frames[0]).toMatchObject({ name: 'walk 1', w: 67, ox: 4, oy: 5, sw: 73, sh: 97 });
    const array = { frames: [{ filename: 'a', frame: { x: 1, y: 2, w: 3, h: 4 } }] };
    expect(parseTexturePackerJson(JSON.stringify(array)).frames).toEqual([
      { name: 'a', x: 1, y: 2, w: 3, h: 4 },
    ]);
    const rotated = { frames: { a: { frame: { x: 0, y: 0, w: 2, h: 2 }, rotated: true } } };
    expect(parseTexturePackerJson(JSON.stringify(rotated)).frames).toEqual([]);
    expect(parseTexturePackerJson('not json').frames).toEqual([]);
    expect(parseTexturePackerJson('{"hello":1}').frames).toEqual([]);
  });
});

describe('groupAnimations: atlases', () => {
  const atlas = (names: string[], image = `${LIB}/Spritesheets/enemies.png`): GroupAtlas => ({
    path: image.replace('.png', '.xml'),
    image,
    frames: names.map((name, i) => ({ name, x: i * 64, y: 0, w: 64, h: 64 })),
  });

  it('groups sub-textures with rectangles on the atlas picture', () => {
    const out = run(
      [],
      [atlas(['bee_a.png', 'bee_b.png', 'bee_rest.png', 'slime_walk_a', 'slime_walk_b'])],
    );
    const bee = find(out, 'bee-move')!;
    expect(bee.origin).toBe('atlas');
    expect(bee.image).toBe(`${LIB}/Spritesheets/enemies.png`);
    expect(bee.frames).toEqual([
      { path: `${LIB}/Spritesheets/enemies.png`, x: 0, y: 0, w: 64, h: 64 },
      { path: `${LIB}/Spritesheets/enemies.png`, x: 64, y: 0, w: 64, h: 64 },
    ]);
    expect(find(out, 'slime-walk')).toBeDefined();
    expect(find(out, 'bee-idle')!.frames).toHaveLength(1);
  });

  it('prefers loose files over the same names inside an atlas (no duplicates)', () => {
    const out = run(files(['Enemies/bee_a.png', 64, 64], ['Enemies/bee_b.png', 64, 64]), [
      atlas(['bee_a', 'bee_b', 'wasp_a', 'wasp_b']),
    ]);
    expect(out.filter((a) => a.id.endsWith('bee-move'))).toHaveLength(1);
    expect(find(out, 'bee-move')!.origin).toBe('letters');
    expect(find(out, 'wasp-move')!.origin).toBe('atlas');
  });

  it('skips Double / Retina atlases and keeps trimmed offsets and untrimmed sizes', () => {
    expect(run([], [atlas(['bee_a', 'bee_b'], `${LIB}/Spritesheets/enemies-double.png`)])).toEqual(
      [],
    );
    const trimmed: GroupAtlas = {
      path: `${LIB}/p1.json`,
      image: `${LIB}/p1.png`,
      frames: [
        { name: 'p1_walk01', x: 0, y: 0, w: 67, h: 92, ox: 4, oy: 5, sw: 73, sh: 97 },
        { name: 'p1_walk02', x: 67, y: 0, w: 66, h: 93, ox: 5, oy: 4, sw: 73, sh: 97 },
      ],
    };
    const a = find(run([], [trimmed]), 'p1-walk')!;
    expect(a).toMatchObject({ width: 73, height: 97 });
    expect(a.frames[0]).toMatchObject({ ox: 4, oy: 5 });
  });
});

describe('groupAnimations: sheets and candidates', () => {
  it('makes one loop animation per row of a cut sheet', () => {
    const rect = (x: number, y: number) => ({ x, y, w: 16, h: 16 });
    const out = run([], [], {
      sheets: [
        {
          path: `${LIB}/Hero/hero_sheet.png`,
          rows: [
            [rect(0, 0), rect(16, 0), rect(32, 0)],
            [rect(0, 16), rect(16, 16)],
          ],
        },
      ],
    });
    expect(ids(out)).toEqual(['hero-1-loop', 'hero-2-loop']);
    expect(out[0]).toMatchObject({
      origin: 'sheet',
      image: `${LIB}/Hero/hero_sheet.png`,
      loop: true,
    });
    expect(out[0]!.frames[1]).toMatchObject({ x: 16, y: 0, w: 16, h: 16 });
    const one = run([], [], {
      sheets: [{ path: `${LIB}/coin_spin_strip.png`, rows: [[rect(0, 0), rect(16, 0)]] }],
    });
    expect(ids(one)).toEqual(['coin-spin']);
  });

  it('flags sprite sheet candidates by name or by a width that is a multiple of the height', () => {
    const f = (p: string, w: number, h: number) => ({ path: `${LIB}/${p}`, width: w, height: h });
    expect(isSheetCandidate(f('Hero/hero_sheet.png', 400, 300))).toBe(true);
    expect(isSheetCandidate(f('Hero/walk.png', 256, 32))).toBe(true);
    expect(isSheetCandidate(f('Hero/walk.png', 250, 32))).toBe(false);
    expect(isSheetCandidate(f('Hero/walk.png', 4096, 32))).toBe(false);
    expect(isSheetCandidate(f('Hero/hero_sheet.png', 400, 300), { hasAtlas: true })).toBe(false);
    expect(isSheetCandidate(f('Tiles/tiles_sheet.png', 400, 300))).toBe(false);
    expect(isSheetCandidate(f('Hero/hero_sheet.png', 400, 300), { packKind: 'tileset' })).toBe(
      false,
    );
    expect(isSheetCandidate(f('UI/bar.png', 192, 64))).toBe(false);
    expect(isSheetCandidate(f('Double/hero_sheet.png', 400, 300))).toBe(false);
  });
});

describe('groupAnimations: curated animations (GB-056)', () => {
  const tiles = files(
    ['PNG/Enemies/Tiles/tile_0000.png', 24, 24],
    ['PNG/Enemies/Tiles/tile_0001.png', 24, 20],
    ['PNG/Enemies/Tiles/tile_0002.png', 24, 22],
  );
  const curated = [
    {
      subject: 'monster-teal',
      action: 'walk' as const,
      fps: 5,
      frames: [0, 1, 2].map((n) => `PNG/Enemies/Tiles/tile_000${n}.png`),
    },
  ];

  it('groups numbered tiles that no name rule can group', () => {
    expect(run(tiles)).toEqual([]);
    const list = run(tiles, [], { curated });
    const a = find(list, 'monster-teal-walk');
    expect(a?.frames.map((f) => f.path)).toEqual(
      [0, 1, 2].map((n) => `${LIB}/PNG/Enemies/Tiles/tile_000${n}.png`),
    );
    expect(a).toMatchObject({ fps: 5, loop: true, width: 24, height: 24, origin: 'sequence' });
    expect(AnimationEntrySchema.safeParse(a).success).toBe(true);
  });

  it('drops an animation with a missing picture and keeps the default cadence', () => {
    const missing = [
      { ...curated[0]!, frames: [...curated[0]!.frames, 'PNG/Enemies/Tiles/none.png'] },
    ];
    expect(run(tiles, [], { curated: missing })).toEqual([]);
    const { fps: _fps, ...noFps } = curated[0]!;
    expect(find(run(tiles, [], { curated: [noFps] }), 'monster-teal-walk')?.fps).toBe(
      DEFAULT_FPS.walk,
    );
  });
});
