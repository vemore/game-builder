import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import type { ServerConfig } from '../src/config';

export const PLATFORMER_CONFIG = {
  schemaVersion: 1,
  params: [
    {
      key: 'gravity',
      type: 'number',
      min: 100,
      max: 2000,
      step: 50,
      default: 800,
      value: 800,
      labelKey: 'params:platformer-2d.gravity.label',
      explainKey: 'params:platformer-2d.gravity.explain',
      group: 'world',
    },
    {
      key: 'enemies',
      type: 'boolean',
      default: true,
      value: true,
      labelKey: 'params:platformer-2d.enemies.label',
      explainKey: 'params:platformer-2d.enemies.explain',
      group: 'rules',
    },
    {
      key: 'visualStyle',
      type: 'select',
      options: [
        { value: 'pixel-art', labelKey: 'params:platformer-2d.visualStyle.options.pixel-art' },
        { value: 'cartoon', labelKey: 'params:platformer-2d.visualStyle.options.cartoon' },
      ],
      default: 'cartoon',
      value: 'cartoon',
      labelKey: 'params:platformer-2d.visualStyle.label',
      explainKey: 'params:platformer-2d.visualStyle.explain',
      group: 'look',
    },
  ],
};

/** Temporary repository root with one minimal template and an empty data folder. */
export function makeTempRoot(): { root: string; config: ServerConfig; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'gb-server-'));
  const tpl = join(root, 'templates', 'platformer-2d');
  mkdirSync(join(tpl, 'game', 'src'), { recursive: true });
  mkdirSync(join(root, 'templates', '_shared'), { recursive: true });
  writeFileSync(join(root, 'templates', '_shared', 'gb-bridge.js'), 'export function ready() {}\n');
  writeFileSync(
    join(root, 'templates', '_shared', 'gb-style.js'),
    'export const isPreview = () => false;\n',
  );
  writeFileSync(
    join(tpl, 'template.json'),
    JSON.stringify({
      schemaVersion: 1,
      id: 'platformer-2d',
      engine: 'phaser',
      dimension: '2d',
      genres: ['platformer'],
      nameKey: 'templates:platformer-2d.name',
      descriptionKey: 'templates:platformer-2d.description',
      preview: 'preview.png',
      assetSlots: [
        { key: 'hero', labelKey: 'templates:platformer-2d.slots.hero', kinds: ['sprite'] },
      ],
      wizardMapping: [
        {
          when: { step: 'rules', choice: 'enemies' },
          set: { enemies: true },
          otherwise: { enemies: false },
        },
        { when: { step: 'style', choice: 'pixel-art' }, set: { visualStyle: 'pixel-art' } },
        { when: { step: 'style', choice: 'pixel-art' }, set: { unknownKey: 3 } },
      ],
    }),
  );
  writeFileSync(join(tpl, 'preview.png'), PNG_1X1);
  writeFileSync(
    join(tpl, 'game', 'index.html'),
    '<!doctype html><html><head><meta charset="utf-8"><script src="/vendor/phaser.js"></script></head>' +
      '<body><script type="module" src="./src/main.js"></script></body></html>\n',
  );
  writeFileSync(
    join(tpl, 'game', 'src', 'main.js'),
    "import { ready } from '/vendor/gb-bridge.js';\nready();\n",
  );
  writeFileSync(join(tpl, 'game', 'game.config.json'), JSON.stringify(PLATFORMER_CONFIG, null, 2));
  writeFileSync(join(tpl, 'game', 'assets.json'), JSON.stringify({ schemaVersion: 1, slots: {} }));

  const dataDir = join(root, 'data');
  const config: ServerConfig = {
    port: 0,
    host: '127.0.0.1',
    rootDir: root,
    dataDir,
    projectsDir: join(dataDir, 'projects'),
    assetsDir: join(dataDir, 'assets'),
    stateDir: join(dataDir, 'state'),
    templatesDir: join(root, 'templates'),
    webDistDir: join(root, 'web-dist'),
    agentModel: undefined,
    agentMaxTurns: 10,
    allowedHosts: [],
    onlineDailyLimit: 5,
    orphanTurnMaxWaitMinutes: 360,
    packVision: { enabled: true, model: undefined, intervalSeconds: 0, dailyMax: 150 },
    packCompose: { enabled: true, dailyMax: 20 },
    testHook: false,
    logLevel: 'silent',
  };
  mkdirSync(config.assetsDir, { recursive: true });
  return { root, config, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** A tiny hero index next to the test manifest (one 2D side hero, one top-down, one 3D). */
export function writeHeroes(assetsDir: string): void {
  mkdirSync(join(assetsDir, 'kenney-test'), { recursive: true });
  writeFileSync(join(assetsDir, 'kenney-test', 'knight.png'), PNG_1X1);
  const base = {
    library: 'kenney-test',
    origin: 'library',
    license: 'CC0',
    source: 'https://kenney.nl/',
    facing: 'side',
    tags: [],
  };
  writeFileSync(
    join(assetsDir, 'heroes.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-01T00:00:00.000Z',
      heroes: [
        {
          ...base,
          id: 'kenney-test/knight',
          dimension: '2d',
          views: ['side'],
          name: { fr: 'Chevalier', en: 'Knight' },
          tags: ['knight', 'character'],
          image: 'kenney-test/knight.png',
          frames: { idle: ['kenney-test/knight.png'], walk: ['kenney-test/knight.png'] },
        },
        {
          ...base,
          id: 'kenney-test/robot',
          dimension: '2d',
          views: ['topdown'],
          facing: 'rotate',
          name: { fr: 'Robot', en: 'Robot' },
          tags: ['robot'],
          image: 'kenney-test/knight.png',
          frames: { idle: ['kenney-test/knight.png'] },
        },
        {
          ...base,
          id: 'kenney-test/cat3d',
          dimension: '3d',
          views: ['3d'],
          facing: 'front',
          name: { fr: 'Chat cube', en: 'Cube cat' },
          tags: ['cat', 'animal'],
          image: 'kenney-test/knight.png',
          model: 'kenney-test/cat.glb',
        },
      ],
    }),
  );
}

export function writeManifest(assetsDir: string): void {
  mkdirSync(join(assetsDir, 'kenney-test'), { recursive: true });
  writeFileSync(join(assetsDir, 'kenney-test', 'knight.png'), PNG_1X1);
  writeFileSync(
    join(assetsDir, 'manifest.json'),
    JSON.stringify({
      version: 1,
      generatedAt: '2026-12-01T00:00:00.000Z',
      entries: [
        {
          id: 'kenney-test/knight',
          library: 'kenney-test',
          path: 'kenney-test/knight.png',
          kind: 'sprite',
          tags: ['hero', 'knight', 'pixel'],
          license: 'CC0',
          source: 'https://kenney.nl/',
        },
        {
          id: 'kenney-test/coin',
          library: 'kenney-test',
          path: 'kenney-test/coin.wav',
          kind: 'sound',
          tags: ['coin', 'pickup'],
          license: 'CC0',
          source: 'https://kenney.nl/',
        },
      ],
    }),
  );
}

/** A valid 1x1 PNG. */
export const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

export type Rgba = [number, number, number, number];

/** Synthetic PNG: `paint(x, y)` returns the pixel colour. */
export function makePng(
  width: number,
  height: number,
  paint: (x: number, y: number) => Rgba,
): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      png.data.set(paint(x, y), (y * width + x) * 4);
    }
  }
  return PNG.sync.write(png);
}
