import { describe, expect, it } from 'vitest';
import {
  AssetManifestEntrySchema,
  ChatEventSchema,
  GameConfigSchema,
  ProjectSchema,
  StepSchema,
  StudioToGameMessageSchema,
  GameToStudioMessageSchema,
  applyValues,
  configToValues,
  type GameConfig,
} from '../src';

const now = '2026-12-06T12:00:00.000Z';

const config: GameConfig = {
  schemaVersion: 1,
  params: [
    {
      key: 'gravity',
      type: 'number',
      min: 0,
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
      key: 'mood',
      type: 'select',
      options: [
        { value: 'day', labelKey: 'params:mood.day' },
        { value: 'night', labelKey: 'params:mood.night' },
      ],
      default: 'day',
      value: 'day',
      labelKey: 'params:platformer-2d.mood.label',
      explainKey: 'params:platformer-2d.mood.explain',
      group: 'look',
    },
    {
      key: 'skyColor',
      type: 'color',
      default: '#88ccff',
      value: '#88ccff',
      labelKey: 'params:platformer-2d.skyColor.label',
      explainKey: 'params:platformer-2d.skyColor.explain',
      group: 'look',
    },
  ],
};

describe('schemas', () => {
  it('parses a project', () => {
    const project = ProjectSchema.parse({
      id: 'my-game-1',
      name: 'Mon jeu',
      emoji: '🚀',
      dimension: '2d',
      genre: 'platformer',
      style: 'pixel-art',
      templateId: 'platformer-2d',
      createdAt: now,
      updatedAt: now,
    });
    expect(project.locale).toBe('fr');
    expect(project.wizard).toEqual({});
  });

  it('rejects unsafe project ids', () => {
    expect(
      ProjectSchema.safeParse({
        id: '../etc',
        name: 'x',
        emoji: '🚀',
        dimension: null,
        genre: null,
        style: null,
        templateId: null,
        createdAt: now,
        updatedAt: now,
      }).success,
    ).toBe(false);
  });

  it('parses a step', () => {
    expect(
      StepSchema.parse({
        id: 'a1b2c3d',
        index: 1,
        title: { text: "J'ai créé ton jeu", key: 'projects:step.created' },
        kind: 'wizard',
        createdAt: now,
      }).kind,
    ).toBe('wizard');
  });

  it('parses a game config and extracts values', () => {
    const parsed = GameConfigSchema.parse(config);
    expect(configToValues(parsed)).toEqual({
      gravity: 800,
      enemies: true,
      mood: 'day',
      skyColor: '#88ccff',
    });
  });

  it('rejects asset entries that are not CC0 or have unsafe paths', () => {
    const base = {
      id: 'kenney/hero',
      library: 'kenney',
      path: 'kenney/hero.png',
      kind: 'sprite',
      tags: ['hero'],
      license: 'CC0',
      source: 'https://kenney.nl/assets/platformer-pack',
    };
    expect(AssetManifestEntrySchema.safeParse(base).success).toBe(true);
    expect(AssetManifestEntrySchema.safeParse({ ...base, license: 'CC-BY' }).success).toBe(false);
    expect(AssetManifestEntrySchema.safeParse({ ...base, path: '../x.png' }).success).toBe(false);
  });

  it('parses every chat event type', () => {
    const events = [
      { type: 'text', delta: 'Salut' },
      { type: 'tool', name: 'Edit', phase: 'start', path: 'src/player.js' },
      { type: 'status', phase: 'thinking' },
      { type: 'done', step: null, reloadGame: false },
      { type: 'error', messageKey: 'errors:internal' },
      { type: 'quota_paused', resumeAt: now, reason: '5h session at 51%' },
      { type: 'quota_resumed' },
    ];
    for (const e of events) expect(ChatEventSchema.safeParse(e).success).toBe(true);
  });

  it('parses postMessage payloads', () => {
    expect(
      StudioToGameMessageSchema.safeParse({ type: 'config:update', config: { gravity: 3 } })
        .success,
    ).toBe(true);
    expect(StudioToGameMessageSchema.safeParse({ type: 'restart' }).success).toBe(true);
    expect(GameToStudioMessageSchema.safeParse({ type: 'ready' }).success).toBe(true);
    expect(
      GameToStudioMessageSchema.safeParse({ type: 'event', name: 'score', data: { value: 3 } })
        .success,
    ).toBe(true);
    expect(GameToStudioMessageSchema.safeParse({ type: 'nope' }).success).toBe(false);
  });
});

describe('applyValues', () => {
  it('clamps and snaps numbers', () => {
    const next = applyValues(config, { gravity: 99999 });
    expect(configToValues(next).gravity).toBe(2000);
    expect(configToValues(applyValues(config, { gravity: 612 })).gravity).toBe(600);
  });

  it('rejects unknown keys and invalid values', () => {
    expect(() => applyValues(config, { nope: 1 })).toThrow(/Unknown/);
    expect(() => applyValues(config, { enemies: 'yes' })).toThrow();
    expect(() => applyValues(config, { mood: 'dusk' })).toThrow();
    expect(() => applyValues(config, { skyColor: 'blue' })).toThrow();
  });

  it('does not mutate the input', () => {
    applyValues(config, { gravity: 1000 });
    expect(configToValues(config).gravity).toBe(800);
  });
});
