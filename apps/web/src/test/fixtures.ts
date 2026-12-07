import type { GameConfig, Project, Step } from '@game-builder/shared';

export const sampleConfig: GameConfig = {
  schemaVersion: 1,
  params: [
    {
      key: 'gravity',
      type: 'number',
      min: 0,
      max: 100,
      step: 1,
      default: 50,
      value: 50,
      labelKey: 'params:test.gravity.label',
      explainKey: 'params:test.gravity.explain',
      group: 'world',
    },
    {
      key: 'enemies',
      type: 'boolean',
      default: true,
      value: true,
      labelKey: 'params:test.enemies.label',
      explainKey: 'params:test.enemies.explain',
      group: 'rules',
    },
  ],
};

export const sampleProject: Project = {
  id: 'my-game',
  name: 'Mon jeu',
  emoji: '🚀',
  dimension: null,
  genre: null,
  style: null,
  theme: null,
  templateId: null,
  wizard: {},
  locale: 'fr',
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
};

export const sampleSteps: Step[] = [
  {
    id: 'bbbbbbb',
    index: 2,
    title: { text: 'J’ai ajouté des ennemis' },
    kind: 'ai',
    createdAt: '2026-01-01T11:00:00.000Z',
  },
  {
    id: 'aaaaaaa',
    index: 1,
    title: { text: 'J’ai créé ton jeu' },
    kind: 'wizard',
    createdAt: '2026-01-01T10:00:00.000Z',
  },
];
