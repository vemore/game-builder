import { describe, expect, it } from 'vitest';
import { extractConcepts } from './concepts';

describe('extractConcepts', () => {
  it('keeps the paragraphs that start with the light bulb, without Markdown marks', () => {
    const answer = [
      "J'ai ajouté une chauve-souris.",
      '',
      'Elle vole en vagues.',
      '',
      "💡 Une **collision**, c'est quand deux choses\nse touchent.",
      '',
      "Tu veux savoir ce qu'est une collision ?",
    ].join('\n');
    expect(extractConcepts(answer)).toEqual([
      "💡 Une collision, c'est quand deux choses se touchent.",
    ]);
  });

  it('returns nothing when there is no concept', () => {
    expect(extractConcepts('Juste une phrase.')).toEqual([]);
    expect(extractConcepts('💡')).toEqual([]);
  });
});
