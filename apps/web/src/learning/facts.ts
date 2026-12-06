import type { Locale, WizardStepId } from '@game-builder/shared';
import type { i18n as I18nInstance } from 'i18next';

/**
 * "Le sais-tu ?" facts (GB-006): short, reviewed pieces of knowledge shown while the child waits
 * (GB-004) and at each wizard step. Texts live in `locales/{fr,en}/facts.json`:
 *
 *   activity.<reading|writing|thinking|validating>.<f1..fn>   what the companion is doing
 *   wizard.<dimension|genre|style|hero|rules>.<f1..fn>        the current wizard step
 *
 * Small API for other parts of the app:
 *   - `factActivityOf(chat.activity)` maps the chat activity to a fact activity;
 *   - `listFacts(i18n, context)` / `pickFact(facts, options)` give facts without any React;
 *   - `useDidYouKnow` / `<DidYouKnow>` (DidYouKnow.tsx) display them.
 */

export const FACT_ACTIVITIES = ['reading', 'writing', 'thinking', 'validating'] as const;
export type FactActivity = (typeof FACT_ACTIVITIES)[number];

export type FactContext = { activity: FactActivity } | { wizardStep: WizardStepId };

export interface Fact {
  /** Stable id, e.g. "activity.reading.f2" (used to avoid repeating a fact). */
  id: string;
  /** Full i18n key, e.g. "facts:activity.reading.f2". */
  key: string;
  /** Text in the requested language (may contain glossary words: render it with GlossaryText). */
  text: string;
}

/** Group of the facts file for a context ("activity.reading" or "wizard.genre"). */
export function factGroup(context: FactContext): string {
  return 'activity' in context ? `activity.${context.activity}` : `wizard.${context.wizardStep}`;
}

/** Every fact of a context, in the given language, in file order. */
export function listFacts(instance: I18nInstance, locale: Locale, context: FactContext): Fact[] {
  const bundle = instance.getResourceBundle(locale, 'facts') as Record<string, unknown> | undefined;
  const group = factGroup(context);
  let node: unknown = bundle;
  for (const part of group.split('.')) {
    node = node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined;
  }
  if (!node || typeof node !== 'object') return [];
  return Object.entries(node as Record<string, unknown>)
    .filter((entry): entry is [string, string] => typeof entry[1] === 'string')
    .map(([name, text]) => ({ id: `${group}.${name}`, key: `facts:${group}.${name}`, text }));
}

export interface PickOptions {
  /** Ids to skip when another fact is available (the one shown before, for instance). */
  exclude?: readonly string[];
  /** Random source in [0, 1), `Math.random` by default (tests pass a fixed one). */
  random?: () => number;
}

/** One fact, preferring one that is not excluded; null when there is none. */
export function pickFact(facts: readonly Fact[], options: PickOptions = {}): Fact | null {
  if (facts.length === 0) return null;
  const fresh = facts.filter((f) => !options.exclude?.includes(f.id));
  const pool = fresh.length > 0 ? fresh : facts;
  const random = options.random ?? Math.random;
  return pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] ?? null;
}

/** Shape of the chat activity (`useChat().activity`). */
export interface ChatActivityLike {
  phase: 'queued' | 'thinking' | 'writing' | 'validating' | 'committing' | null;
  tool: { name: string; path?: string } | null;
}

/**
 * What the companion is doing, as a fact activity: reading files, writing code, checking the
 * game, or thinking (the default, also while queued).
 */
export function factActivityOf(activity: ChatActivityLike): FactActivity {
  if (activity.tool) {
    if (/edit|write/i.test(activity.tool.name)) return 'writing';
    if (/read|glob|grep|asset|search/i.test(activity.tool.name)) return 'reading';
  }
  switch (activity.phase) {
    case 'writing':
      return 'writing';
    case 'validating':
    case 'committing':
      return 'validating';
    default:
      return 'thinking';
  }
}
