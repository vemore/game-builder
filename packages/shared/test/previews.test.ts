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
          const ref = previewFor(step.id, choice.id, dimension, genre);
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

  it('renders the style on the chosen scene, and the rules in the scene of the dimension', () => {
    expect(previewFor('style', 'pixel-art', '2d', 'platformer')?.id).toBe(
      'style-pixel-art-platformer',
    );
    expect(previewFor('style', 'cartoon-3d', '3d', 'explore-3d')?.id).toBe(
      'style-cartoon-3d-explore-3d',
    );
    expect(previewFor('rules', 'enemies', '2d')?.id).toBe('rule-enemies-2d');
    expect(previewFor('rules', 'timer', '3d')?.id).toBe('rule-timer-3d');
    // No 3D clip for a rule the island does not have, and none for AI-written rules.
    expect(previewFor('rules', 'enemies', '3d')).toBeNull();
    expect(previewFor('rules', 'r1', '2d')).toBeNull();
  });

  it('shows each style on the scene of the chosen genre (GB-017)', () => {
    const scenes: [string, string, string][] = [
      ['platformer', 'platformer', 'style-cartoon-platformer'],
      ['topdown-adventure', 'topdown', 'style-cartoon-topdown'],
      ['arcade', 'arcade', 'style-cartoon-arcade'],
    ];
    for (const [genre, , id] of scenes)
      expect(previewFor('style', 'cartoon', '2d', genre)).toEqual({ id, kind: 'clip' });
    expect(previewFor('style', 'low-poly', '3d', 'race-3d')?.id).toBe('style-low-poly-race-3d');
    // Custom rules ("Autre idée"): the default scene of the dimension.
    expect(previewFor('style', 'hand-drawn', '2d', 'custom')?.id).toBe(
      'style-hand-drawn-platformer',
    );
    expect(previewFor('style', 'low-poly', '3d', 'custom')?.id).toBe('style-low-poly-explore-3d');
    expect(previewFor('style', 'pixel-art', '2d')?.id).toBe('style-pixel-art-platformer');
  });

  it('builds the urls of clips (webm, gif, poster) and of illustrations', () => {
    expect(previewUrls({ id: 'style-cartoon-platformer', kind: 'clip' })).toEqual({
      webm: '/previews/style-cartoon-platformer.webm',
      gif: '/previews/style-cartoon-platformer.gif',
      poster: '/previews/style-cartoon-platformer.jpg',
    });
    expect(previewUrls({ id: 'hero-upload', kind: 'art' })).toEqual({
      poster: '/previews/hero-upload.svg',
    });
    expect(new Set([...PREVIEW_CLIP_IDS, ...PREVIEW_ART_IDS]).size).toBe(
      PREVIEW_CLIP_IDS.length + PREVIEW_ART_IDS.length,
    );
  });
});
