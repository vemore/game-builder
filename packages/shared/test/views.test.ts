import { describe, expect, it } from 'vitest';
import {
  dimensionOfView,
  heroFitsProject,
  heroViewsFor,
  themeLayoutFor,
  viewOf,
  viewsFor,
  withDerivedDimension,
} from '../src';

describe('game views (GB-110)', () => {
  it('derives the dimension from the view', () => {
    expect(dimensionOfView('side')).toBe('2d');
    expect(dimensionOfView('topdown')).toBe('2d');
    expect(dimensionOfView('3d')).toBe('3d');
  });

  it('reads the answered view first', () => {
    expect(viewOf({ view: 'topdown', genre: 'arcade', dimension: '2d' })).toBe('topdown');
    expect(viewOf({ view: 'side', genre: 'custom', dimension: '2d' })).toBe('side');
  });

  it('deduces the view of an existing project from its genre', () => {
    expect(viewOf({ genre: 'platformer', dimension: '2d' })).toBe('side');
    expect(viewOf({ genre: 'topdown-adventure', dimension: '2d' })).toBe('topdown');
    expect(viewOf({ genre: 'race-3d', dimension: '3d' })).toBe('3d');
    expect(viewOf({ genre: 'custom', dimension: '3d' })).toBe('3d');
  });

  it('has no view for an older arcade or 2D "Autre idée" project', () => {
    expect(viewOf({ genre: 'arcade', dimension: '2d' })).toBeUndefined();
    expect(viewOf({ genre: 'custom', dimension: '2d' })).toBeUndefined();
    expect(viewOf({})).toBeUndefined();
    expect(viewOf({ view: 'nope', dimension: '2d' })).toBeUndefined();
  });

  it('lists the views a project accepts', () => {
    expect(viewsFor('platformer', '2d')).toEqual(['side']);
    expect(viewsFor('arcade', '2d')).toEqual(['side', 'topdown']);
    expect(viewsFor('arcade', '2d', 'topdown')).toEqual(['topdown']);
    expect(viewsFor('custom', '2d')).toEqual(['side', 'topdown']);
    expect(viewsFor('custom', '3d')).toEqual(['3d']);
    expect(viewsFor(undefined, undefined)).toEqual(['side', 'topdown', '3d']);
    expect(heroViewsFor('custom', '2d', 'topdown')).toEqual(['topdown']);
  });

  it('keeps the dimension consistent with the view', () => {
    expect(withDerivedDimension({ view: 'topdown', dimension: '3d' }).dimension).toBe('2d');
    expect(withDerivedDimension<Record<string, string>>({ view: '3d' }).dimension).toBe('3d');
    const old = { dimension: '2d', genre: 'arcade' };
    expect(withDerivedDimension(old)).toBe(old);
  });

  it('filters heroes by view', () => {
    const hero = { views: ['side' as const], dimension: '2d' as const };
    expect(heroFitsProject(hero, 'custom', '2d')).toBe(true);
    expect(heroFitsProject(hero, 'custom', '2d', 'topdown')).toBe(false);
    expect(heroFitsProject(hero, 'custom', '2d', 'side')).toBe(true);
  });

  it('picks the scene layout from the view for "Autre idée"', () => {
    expect(themeLayoutFor('custom', ['side', 'topdown'], 'topdown')).toBe('topdown');
    expect(themeLayoutFor('custom', ['side', 'topdown'], 'side')).toBe('side');
    expect(themeLayoutFor('custom', ['side', 'topdown'])).toBe('side');
    expect(themeLayoutFor('platformer', ['side', 'topdown'], 'topdown')).toBe('side');
    expect(themeLayoutFor('arcade', ['side'], 'topdown')).toBe('arcade');
    expect(themeLayoutFor('custom', ['side'], 'topdown')).toBe('side');
  });
});
