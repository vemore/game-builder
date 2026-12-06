import { describe, expect, it } from 'vitest';
import { expandSearchTerm, humanizeAssetName } from '../src';

describe('humanizeAssetName', () => {
  it('turns file names into readable words', () => {
    expect(humanizeAssetName('kenney-x/png/alienBeige_walk1', 'en')).toBe('Alien beige walk');
    expect(humanizeAssetName('kenney-x/models/character-knight', 'en')).toBe('Character knight');
    expect(humanizeAssetName('kenney-animal/png/round/bear.png', 'fr')).toBe('Ours');
  });
});

describe('expandSearchTerm', () => {
  it('maps French words to English tags', () => {
    expect(expandSearchTerm('chevalier')).toContain('knight');
    expect(expandSearchTerm('Chats')).toContain('cat');
    expect(expandSearchTerm('fantôme')).toContain('ghost');
    expect(expandSearchTerm('robot')).toEqual(['robot']);
    expect(expandSearchTerm('  ')).toEqual([]);
  });
});
