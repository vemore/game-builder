import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale } from '@game-builder/shared';
import type { AgentTurnInput, DiscardNote } from './types';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Where prompts live: env GB_PROMPTS_DIR, src/prompts (dev, tsx), or dist/prompts (bundle, the
 * build copies the folder next to main.js).
 */
export function findPromptsDir(): string {
  const candidates = [
    process.env.GB_PROMPTS_DIR,
    join(here, '..', 'prompts'),
    join(here, 'prompts'),
  ].filter((p): p is string => !!p);
  return (
    candidates.find((p) => existsSync(join(p, 'fr', 'system.md'))) ?? join(here, '..', 'prompts')
  );
}

const cache = new Map<string, string>();

/** Load prompts/<locale>/<name>.md (falls back to French) and fill `{{placeholders}}`. */
export function renderPrompt(
  name: string,
  locale: Locale,
  vars: Record<string, string | number | undefined | null>,
  dir: string = findPromptsDir(),
): string {
  const load = (lng: string): string | null => {
    const file = join(dir, lng, `${name}.md`);
    if (cache.has(file)) return cache.get(file) ?? null;
    if (!existsSync(file)) return null;
    const text = readFileSync(file, 'utf8');
    if (process.env.NODE_ENV === 'production') cache.set(file, text);
    return text;
  };
  const template = load(locale) ?? load('fr');
  if (template === null) throw new Error(`prompt ${name} not found`);
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key: string) => {
    const v = vars[key];
    return v === undefined || v === null || v === '' ? '-' : String(v);
  });
}

/** Prompt file holding the sentence for each reason (the two usage-limit reasons share one). */
const DISCARD_REASON_FILE: Record<DiscardNote['reason'], string> = {
  invalid: 'invalid',
  error: 'error',
  aborted: 'aborted',
  quota_exceeded: 'paused',
  rate_limited: 'paused',
  advanced: 'advanced',
};

/** GB-086: the note put in front of the first prompt after the AI's changes were discarded. */
export function renderDiscardNote(note: DiscardNote, locale: Locale, dir?: string): string {
  const reason = renderPrompt(
    `discarded-${DISCARD_REASON_FILE[note.reason]}`,
    locale,
    { problems: note.problems },
    dir,
  );
  return renderPrompt('discarded', locale, { reason }, dir);
}

/**
 * The user prompt of one AI run: the build brief ("Autre idée"), a repair request (GB-085), the
 * child's answer to a plan, or the child's request; the discard note comes first when the AI must
 * be told its previous changes are gone (GB-086).
 */
export function buildTurnPrompt(
  input: Pick<
    AgentTurnInput,
    'generate' | 'repair' | 'advanced' | 'message' | 'locale' | 'discardNote'
  >,
  dir?: string,
): string {
  const { locale } = input;
  const answer = input.advanced?.planAnswer;
  if (input.generate) return renderPrompt('generate', locale, input.generate.brief, dir);
  if (input.repair) {
    return renderPrompt(
      'repair',
      locale,
      { problems: input.repair.problems, message: input.message },
      dir,
    );
  }
  const body = renderPrompt(
    answer ? `chat-turn-plan-${answer.action}` : 'chat-turn',
    locale,
    { message: input.message, plan: answer?.plan },
    dir,
  );
  return input.discardNote
    ? `${renderDiscardNote(input.discardNote, locale, dir)}\n\n${body}`
    : body;
}
