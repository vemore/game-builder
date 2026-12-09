import { describe, expect, it } from 'vitest';
import type { CompositeElement, CompositeFile } from '@game-builder/shared';
import { elementsToReview, promoteDescription } from '../src/assets/compose-promote';

// Each id is drawn on its own tile (the tiles tell two elements apart).
const tileOfId = (id: string) => [...id].reduce((n, ch) => n * 31 + ch.charCodeAt(0), 7) % 1000;
const el = (id: string, over: Partial<CompositeElement> = {}): CompositeElement => ({
  id,
  name: { fr: id, en: id },
  roles: ['decor'],
  tags: [],
  origin: 'candidate',
  confidence: 0.9,
  parts: [{ x: tileOfId(id) * 17, y: 0, w: 16, h: 16, dx: 0, dy: 0 }],
  ...over,
});

const file = (elements: CompositeElement[], over: Partial<CompositeFile> = {}): CompositeFile => ({
  version: 1,
  pack: 'p',
  source: 'agent',
  sheet: { path: 'a.png', cell: 16, pitch: 17, sha256: 'a'.repeat(64) },
  at: '2026-12-09T10:00:00.000Z',
  elements,
  ...over,
});

const agent = file([
  el('sure'),
  el('doubtful', { confidence: 0.4 }),
  el('traced', { origin: 'extra', confidence: undefined }),
  el('traced-2', { origin: 'extra' }),
]);

describe('compose promotion (GB-141)', () => {
  it('lists what waits for a review: extras and doubtful candidates', () => {
    expect(elementsToReview(agent).map((e) => e.id)).toEqual(['doubtful', 'traced', 'traced-2']);
  });

  it('promotes the confident candidates, and an extra only when it is named', () => {
    const none = promoteDescription(agent, null);
    expect(none.added).toEqual(['sure']);
    expect(none.file.source).toBe('curated');
    expect(none.file.elements[0]!.origin).toBe('curated');

    const one = promoteDescription(agent, null, ['traced']);
    expect(one.added).toEqual(['sure', 'traced']);
    expect(one.file.elements.map((e) => e.origin)).toEqual(['curated', 'curated']);

    expect(promoteDescription(agent, null, 'all').added).toEqual([
      'sure',
      'doubtful',
      'traced',
      'traced-2',
    ]);
  });

  it('reports ids that the agent did not describe', () => {
    expect(promoteDescription(agent, null, ['traced', 'ghost']).unknown).toEqual(['ghost']);
  });

  it('keeps the reviewed file of the same sheet and adds to it, one extra at a time', () => {
    const reviewed = file(
      [el('by-hand', { origin: 'curated' }), el('sure', { name: { fr: 'a', en: 'a' } })],
      {
        source: 'curated',
        notes: 'reviewed by eye',
      },
    );
    const next = promoteDescription(agent, reviewed, ['traced-2']);
    expect(next.added).toEqual(['traced-2']);
    expect(next.file.notes).toBe('reviewed by eye');
    // The hand-written `sure` is not overwritten by the agent's.
    expect(next.file.elements.map((e) => e.id)).toEqual(['by-hand', 'sure', 'traced-2']);
    expect(next.file.elements[1]!.name.fr).toBe('a');
  });

  it('does not add the same tiles twice under another id', () => {
    const reviewed = file([el('by-hand', { origin: 'curated' })], { source: 'curated' });
    const sameTiles = el('another-name', { parts: reviewed.elements[0]!.parts });
    expect(promoteDescription(file([sameTiles]), reviewed).added).toEqual([]);
    expect(promoteDescription(file([el('new-one')]), reviewed).added).toEqual(['new-one']);
  });

  it('replaces a reviewed file made for another sheet', () => {
    const old = file([el('by-hand', { origin: 'curated' })], {
      source: 'curated',
      sheet: { path: 'a.png', cell: 16, pitch: 17, sha256: 'b'.repeat(64) },
    });
    const next = promoteDescription(agent, old, []);
    expect(next.file.elements.map((e) => e.id)).toEqual(['sure']);
    expect(next.file.sheet.sha256).toBe('a'.repeat(64));
  });
});
