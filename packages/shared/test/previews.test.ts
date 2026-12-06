import { describe, expect, it } from 'vitest';
import {
  PREVIEW_ART_IDS,
  PREVIEW_CLIP_IDS,
  WIZARD_STEPS,
  previewFor,
  previewUrls,
  visibleChoices,
  type Dimension,
} from '../src';

describe('wizard previews (GB-001)', () => {
  it('gives every card of the catalogue a preview, for both dimensions', () => {
    for (const dimension of ['2d', '3d'] as Dimension[]) {
      const genre = dimension === '2d' ? 'platformer' : 'explore-3d';
      for (const step of WIZARD_STEPS) {
        if (step.kind === 'questions') continue;
        for (const choice of visibleChoices(step, { dimension, genre })) {
          const ref = previewFor(step.id, choice.id, dimension);
          expect(ref, `${step.id}/${choice.id}/${dimension}`).not.toBeNull();
        }
      }
    }
  });

  it('maps the dimension and the genre to the recorded scenes', () => {
    expect(previewFor('dimension', '2d')).toEqual({ id: 'genre-platformer', kind: 'clip' });
    expect(previewFor('dimension', '3d')).toEqual({ id: 'genre-explore-3d', kind: 'clip' });
    expect(previewFor('genre', 'topdown-adventure')).toEqual({ id: 'genre-topdown', kind: 'clip' });
    expect(previewFor('genre', 'custom')).toEqual({ id: 'genre-custom', kind: 'art' });
  });

  it('renders the same scene in each style, and the rules in the scene of the dimension', () => {
    expect(previewFor('style', 'pixel-art')?.id).toBe('style-pixel-art');
    expect(previewFor('style', 'cartoon-3d')?.id).toBe('style-cartoon-3d');
    expect(previewFor('rules', 'enemies', '2d')?.id).toBe('rule-enemies-2d');
    expect(previewFor('rules', 'timer', '3d')?.id).toBe('rule-timer-3d');
    // No 3D clip for a rule the island does not have, and none for AI-written rules.
    expect(previewFor('rules', 'enemies', '3d')).toBeNull();
    expect(previewFor('rules', 'r1', '2d')).toBeNull();
  });

  it('builds the urls of clips (webm, gif, poster) and of illustrations', () => {
    expect(previewUrls({ id: 'style-cartoon', kind: 'clip' })).toEqual({
      webm: '/previews/style-cartoon.webm',
      gif: '/previews/style-cartoon.gif',
      poster: '/previews/style-cartoon.jpg',
    });
    expect(previewUrls({ id: 'hero-upload', kind: 'art' })).toEqual({
      poster: '/previews/hero-upload.svg',
    });
    expect(new Set([...PREVIEW_CLIP_IDS, ...PREVIEW_ART_IDS]).size).toBe(
      PREVIEW_CLIP_IDS.length + PREVIEW_ART_IDS.length,
    );
  });
});
