import { GLOSSARY_TERMS, WIZARD_STEP_IDS } from '@game-builder/shared';
import { describe, expect, it } from 'vitest';
import { buildResources, i18n } from '../i18n';
import { listFacts, pickFact, factActivityOf, FACT_ACTIVITIES } from './facts';
import { findGlossaryIds, loadGlossary, splitGlossary } from './glossary';

const fr = loadGlossary(i18n, 'fr');
const en = loadGlossary(i18n, 'en');

const words = (text: string, glossary = fr) =>
  splitGlossary(text, glossary)
    .filter((p): p is { id: string; text: string } => typeof p !== 'string')
    .map((p) => `${p.id}:${p.text}`);

describe('glossary content', () => {
  it.each(['fr', 'en'] as const)('has a complete reviewed entry for every term (%s)', (lng) => {
    const bundle = buildResources()[lng]?.glossary as {
      terms: Record<string, Record<string, string>>;
    };
    expect(Object.keys(bundle.terms).sort()).toEqual(GLOSSARY_TERMS.map((t) => t.id).sort());
    for (const [id, entry] of Object.entries(bundle.terms)) {
      for (const field of ['term', 'match', 'short', 'example', 'more']) {
        expect(entry[field]?.trim(), `${lng}.${id}.${field}`).toBeTruthy();
      }
    }
  });

  it('covers the words listed in the ticket', () => {
    const ids = GLOSSARY_TERMS.map((t) => t.id) as string[];
    for (const id of [
      'asset',
      'sprite',
      'library',
      'game-engine',
      'rendering',
      'html',
      'javascript',
      'canvas',
      'phaser',
      'threejs',
      '2d',
      '3d',
      'pixel-art',
      'low-poly',
      'gravity',
      'collision',
      'game-loop',
      'variable',
      'parameter',
      'config-file',
      'ai',
      'prompt',
      'history',
      'bug',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it('detects the name of every term in its own language', () => {
    for (const glossary of [fr, en]) {
      for (const term of glossary.terms) {
        expect(findGlossaryIds(term.term, glossary), term.term).toContain(term.id);
      }
    }
  });

  it('uses {{game}} only as an example placeholder', () => {
    for (const glossary of [fr, en]) {
      for (const term of glossary.terms) {
        expect(term.short + term.more).not.toContain('{{');
      }
    }
  });
});

describe('splitGlossary', () => {
  it('finds whole words in any case and keeps the rest of the text', () => {
    expect(splitGlossary('Ton jeu utilise Phaser et du JavaScript.', fr)).toEqual([
      'Ton jeu utilise ',
      { id: 'phaser', text: 'Phaser' },
      ' et du ',
      { id: 'javascript', text: 'JavaScript' },
      '.',
    ]);
    expect(words('LA GRAVITÉ et les Collisions')).toEqual([
      'gravity:GRAVITÉ',
      'collision:Collisions',
    ]);
  });

  it('does not match inside other words or file names', () => {
    expect(words("Je l'ai rendu plus rapide, il est bugué, main.js, variablement")).toEqual([]);
    expect(words("une bibliothèque d'assets")).toEqual(['library:bibliothèque', 'asset:assets']);
  });

  it('prefers the longest phrase', () => {
    expect(words('Je regarde game.config.json')).toEqual(['config-file:game.config.json']);
    expect(words('le fichier de configuration')).toEqual(['config-file:fichier de configuration']);
    expect(words('un jeu en 3D, en pixel art et low-poly')).toEqual([
      '3d:3D',
      'pixel-art:pixel art',
      'low-poly:low-poly',
    ]);
  });

  it('works in English', () => {
    expect(words('A game engine like Three.js draws 3D worlds', en)).toEqual([
      'game-engine:game engine',
      'threejs:Three.js',
      '3d:3D',
    ]);
  });
});

describe('facts API ("Le sais-tu ?")', () => {
  it.each(['fr', 'en'] as const)('has facts for every activity and wizard step (%s)', (lng) => {
    for (const activity of FACT_ACTIVITIES) {
      expect(listFacts(i18n, lng, { activity }).length, activity).toBeGreaterThanOrEqual(3);
    }
    for (const wizardStep of WIZARD_STEP_IDS) {
      expect(listFacts(i18n, lng, { wizardStep }).length, wizardStep).toBeGreaterThanOrEqual(2);
    }
  });

  it('lists ids and i18n keys that resolve to the same text', () => {
    const [first] = listFacts(i18n, 'fr', { activity: 'reading' });
    expect(first).toMatchObject({ id: 'activity.reading.f1', key: 'facts:activity.reading.f1' });
    expect(i18n.t(first?.key ?? '', { lng: 'fr' })).toBe(first?.text);
  });

  it('picks a fact other than the excluded ones, with a controllable random source', () => {
    const facts = listFacts(i18n, 'fr', { activity: 'writing' });
    expect(pickFact(facts, { random: () => 0 })?.id).toBe(facts[0]?.id);
    expect(pickFact(facts, { random: () => 0.99 })?.id).toBe(facts[facts.length - 1]?.id);
    expect(pickFact(facts, { exclude: [facts[0]?.id ?? ''], random: () => 0 })?.id).toBe(
      facts[1]?.id,
    );
    expect(pickFact([], {})).toBeNull();
    // With everything excluded, a fact is still returned.
    expect(pickFact(facts, { exclude: facts.map((f) => f.id) })).not.toBeNull();
  });

  it('maps the chat activity to a fact activity', () => {
    expect(factActivityOf({ phase: 'thinking', tool: null })).toBe('thinking');
    expect(factActivityOf({ phase: null, tool: null })).toBe('thinking');
    expect(factActivityOf({ phase: 'writing', tool: null })).toBe('writing');
    expect(factActivityOf({ phase: 'validating', tool: null })).toBe('validating');
    expect(factActivityOf({ phase: 'committing', tool: null })).toBe('validating');
    expect(factActivityOf({ phase: 'thinking', tool: { name: 'Read' } })).toBe('reading');
    expect(factActivityOf({ phase: 'thinking', tool: { name: 'Grep' } })).toBe('reading');
    expect(
      factActivityOf({ phase: 'thinking', tool: { name: 'mcp__assets__search_assets' } }),
    ).toBe('reading');
    expect(factActivityOf({ phase: 'thinking', tool: { name: 'Edit', path: 'a.js' } })).toBe(
      'writing',
    );
  });
});
