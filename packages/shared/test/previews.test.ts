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
    const cases: [Dimension, string][] = [
      ['2d', 'platformer'],
      ['2d', 'topdown-adventure'],
      ['2d', 'arcade'],
      ['3d', 'explore-3d'],
      ['3d', 'race-3d'],
    ];
    for (const [dimension, genre] of cases) {
      for (const step of WIZARD_STEPS) {
        if (step.kind === 'questions') continue;
        for (const choice of visibleChoices(step, { dimension, genre })) {
          const ref = previewFor(step.id, choice.id, dimension, genre);
          expect(ref, `${step.id}/${choice.id}/${genre}`).not.toBeNull();
        }
      }
    }
  });

  it('maps the dimension and the genre to the recorded scenes', () => {
    expect(previewFor('view', 'side')).toEqual({ id: 'genre-platformer', kind: 'clip' });
    expect(previewFor('view', 'topdown')).toEqual({ id: 'genre-topdown', kind: 'clip' });
    expect(previewFor('view', '3d')).toEqual({ id: 'genre-explore-3d', kind: 'clip' });
    expect(previewFor('genre', 'topdown-adventure')).toEqual({ id: 'genre-topdown', kind: 'clip' });
    expect(previewFor('genre', 'custom')).toEqual({ id: 'genre-custom', kind: 'art' });
  });

  it('renders the style and the rules on the chosen scene', () => {
    expect(previewFor('style', 'pixel-art', '2d', 'platformer')?.id).toBe(
      'style-pixel-art-platformer',
    );
    expect(previewFor('style', 'cartoon-3d', '3d', 'explore-3d')?.id).toBe(
      'style-cartoon-3d-explore-3d',
    );
    expect(previewFor('rules', 'enemies', '2d')?.id).toBe('rule-enemies-platformer');
    expect(previewFor('rules', 'timer', '3d')?.id).toBe('rule-timer-3d');
    // The race has its own scene (GB-118).
    expect(previewFor('rules', 'timer', '3d', 'race-3d')?.id).toBe('rule-timer-race-3d');
    // No 3D clip for a rule the island does not have, and none for AI-written rules.
    expect(previewFor('rules', 'enemies', '3d')).toBeNull();
    expect(previewFor('rules', 'r1', '2d')).toBeNull();
  });

  it('shows each rule on the scene of the chosen genre (GB-036)', () => {
    const rules = ['collect-coins', 'reach-the-end', 'enemies', 'score', 'lives', 'timer'];
    for (const [genre, scene] of [
      ['platformer', 'platformer'],
      ['topdown-adventure', 'topdown'],
      ['arcade', 'arcade'],
    ] as const) {
      for (const rule of rules) {
        const ref = previewFor('rules', rule, '2d', genre);
        // The arcade game has no coins and no finish line: its catalogue hides those two rules.
        if (genre === 'arcade' && (rule === 'collect-coins' || rule === 'reach-the-end'))
          expect(ref).toBeNull();
        else expect(ref).toEqual({ id: `rule-${rule}-${scene}`, kind: 'clip' });
      }
    }
    expect(previewFor('rules', 'score', '2d', 'custom')?.id).toBe('rule-score-platformer');
  });

  it('shows the 3D rules with the outline when cartoon-3d is chosen (GB-077)', () => {
    for (const genre of ['explore-3d', 'custom']) {
      expect(previewFor('rules', 'timer', '3d', genre, 'cartoon-3d')).toEqual({
        id: 'rule-timer-3d-cartoon-3d',
        kind: 'clip',
      });
      expect(previewFor('rules', 'timer', '3d', genre, 'low-poly')?.id).toBe('rule-timer-3d');
    }
    // GB-118: the race shows the score and the timer on its own circuit, also with the outline.
    expect(previewFor('rules', 'score', '3d', 'race-3d', 'cartoon-3d')?.id).toBe(
      'rule-score-race-3d-cartoon-3d',
    );
    expect(previewFor('rules', 'timer', '3d', 'race-3d', 'low-poly')?.id).toBe(
      'rule-timer-race-3d',
    );
    expect(previewFor('rules', 'lives', '3d', 'race-3d')).toBeNull();
    expect(previewFor('rules', 'timer', '3d', 'explore-3d')?.id).toBe('rule-timer-3d');
    // No variant for 2D, and none for a rule the island does not have.
    expect(previewFor('rules', 'timer', '2d', 'platformer', 'cartoon-3d')?.id).toBe(
      'rule-timer-platformer',
    );
    expect(previewFor('rules', 'enemies', '3d', 'explore-3d', 'cartoon-3d')).toBeNull();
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
    // GB-110: "Autre idée" in the top-down view is shown on the top-down scene.
    expect(previewFor('style', 'hand-drawn', '2d', 'custom', null, 'topdown')?.id).toBe(
      'style-hand-drawn-topdown',
    );
    expect(previewFor('rules', 'score', '2d', 'custom', null, 'topdown')?.id).toBe(
      'rule-score-topdown',
    );
    expect(previewFor('style', 'cartoon', '2d', 'custom', null, 'side')?.id).toBe(
      'style-cartoon-platformer',
    );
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
