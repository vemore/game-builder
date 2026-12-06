import {
  GLOSSARY_TERMS,
  type GlossaryCategory,
  type GlossaryEntryText,
  type Locale,
} from '@game-builder/shared';
import type { i18n as I18nInstance } from 'i18next';

/** One glossary word, in one language. */
export interface GlossaryTerm extends GlossaryEntryText {
  id: string;
  category: GlossaryCategory;
  /** Words or phrases detected in texts (from `match`). */
  patterns: string[];
}

export interface Glossary {
  terms: GlossaryTerm[];
  byId: Map<string, GlossaryTerm>;
  /** Finds every glossary word of a text; null when the glossary is empty. */
  regex: RegExp | null;
  /** Lower-cased detected word -> term id. */
  lookup: Map<string, string>;
}

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BOUNDARY_BEFORE = '(?<![\\p{L}\\p{N}_])';
const BOUNDARY_AFTER = '(?![\\p{L}\\p{N}_])';

export function buildGlossary(entries: Record<string, GlossaryEntryText> | undefined): Glossary {
  const terms: GlossaryTerm[] = [];
  for (const { id, category } of GLOSSARY_TERMS) {
    const entry = entries?.[id];
    if (!entry) continue;
    const patterns = entry.match
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
    terms.push({ ...entry, id, category, patterns });
  }
  const lookup = new Map<string, string>();
  for (const term of terms) {
    for (const pattern of term.patterns) lookup.set(pattern.toLocaleLowerCase(), term.id);
  }
  // Longest first, so "fichier de configuration" wins over a shorter word inside it.
  const alternation = [...lookup.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp)
    .join('|');
  return {
    terms,
    byId: new Map(terms.map((t) => [t.id, t])),
    regex: alternation
      ? new RegExp(`${BOUNDARY_BEFORE}(?:${alternation})${BOUNDARY_AFTER}`, 'giu')
      : null,
    lookup,
  };
}

const cache = new WeakMap<I18nInstance, Map<string, Glossary>>();

/** The glossary of a language, read from the `glossary` namespace of i18next (cached). */
export function loadGlossary(instance: I18nInstance, locale: Locale): Glossary {
  let perLocale = cache.get(instance);
  if (!perLocale) cache.set(instance, (perLocale = new Map()));
  const known = perLocale.get(locale);
  if (known) return known;
  const bundle = instance.getResourceBundle(locale, 'glossary') as
    { terms?: Record<string, GlossaryEntryText> } | undefined;
  const glossary = buildGlossary(bundle?.terms);
  perLocale.set(locale, glossary);
  return glossary;
}

export type GlossarySegment = string | { id: string; text: string };

/** Split a text into plain strings and glossary words. */
export function splitGlossary(text: string, glossary: Glossary): GlossarySegment[] {
  if (!glossary.regex || !text) return [text];
  const out: GlossarySegment[] = [];
  let last = 0;
  for (const m of text.matchAll(glossary.regex)) {
    const index = m.index ?? 0;
    const id = glossary.lookup.get(m[0].toLocaleLowerCase());
    if (!id) continue;
    if (index > last) out.push(text.slice(last, index));
    out.push({ id, text: m[0] });
    last = index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Ids of the glossary words found in a text (each once, in order of appearance). */
export function findGlossaryIds(text: string, glossary: Glossary): string[] {
  const ids: string[] = [];
  for (const part of splitGlossary(text, glossary)) {
    if (typeof part !== 'string' && !ids.includes(part.id)) ids.push(part.id);
  }
  return ids;
}
