/**
 * Glossary catalogue (GB-006): the ids and categories of the words explained to the child. The
 * texts (name, words to detect, definition, example, "learn more") live in the web locales
 * `apps/web/src/locales/{fr,en}/glossary.json`, reviewed content, never generated on the fly.
 * The server reads the same files to give the AI the vocabulary it should use.
 */

export const GLOSSARY_CATEGORIES = ['build', 'art', 'code', 'play', 'studio'] as const;
export type GlossaryCategory = (typeof GLOSSARY_CATEGORIES)[number];

export const GLOSSARY_TERMS = [
  { id: 'html', category: 'build' },
  { id: 'javascript', category: 'build' },
  { id: 'canvas', category: 'build' },
  { id: 'phaser', category: 'build' },
  { id: 'threejs', category: 'build' },
  { id: 'game-engine', category: 'build' },
  { id: 'library', category: 'build' },
  { id: 'rendering', category: 'build' },
  { id: 'asset', category: 'art' },
  { id: 'sprite', category: 'art' },
  { id: 'pixel-art', category: 'art' },
  { id: 'low-poly', category: 'art' },
  { id: '2d', category: 'art' },
  { id: '3d', category: 'art' },
  { id: 'variable', category: 'code' },
  { id: 'parameter', category: 'code' },
  { id: 'config-file', category: 'code' },
  { id: 'game-loop', category: 'code' },
  { id: 'bug', category: 'code' },
  { id: 'gravity', category: 'play' },
  { id: 'collision', category: 'play' },
  { id: 'difficulty', category: 'play' },
  { id: 'reward', category: 'play' },
  { id: 'ai', category: 'studio' },
  { id: 'prompt', category: 'studio' },
  { id: 'history', category: 'studio' },
] as const satisfies readonly { id: string; category: GlossaryCategory }[];

export type GlossaryTermId = (typeof GLOSSARY_TERMS)[number]['id'];
export const GLOSSARY_TERM_IDS: readonly GlossaryTermId[] = GLOSSARY_TERMS.map((t) => t.id);

/** Shape of `locales/<lng>/glossary.json`. */
export interface GlossaryEntryText {
  /** Name shown in the tooltip and in "My words". */
  term: string;
  /** Words or phrases to underline, separated by "|" (matched whole-word, any case). */
  match: string;
  /** One or two simple sentences. */
  short: string;
  /** An example from the child's game; `{{game}}` is replaced by the game name. */
  example: string;
  /** The "learn more" paragraph. */
  more: string;
}
