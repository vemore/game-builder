import type { CompositeElement, CompositeFile } from '@game-builder/shared';
import { AGENT_MIN_CONFIDENCE } from './pack-compose';

/**
 * Promotion of the description of the agent to the reviewed one (`compose-packs --promote`, GB-141).
 * The indexer already uses the confident `candidate` elements of an agent file by themselves; what
 * needs a human is the blocks the model traced itself (`extra`): they are promoted one by one, by
 * id (`--accept`), after looking at `<pack>-extra.png`. A promoted element becomes `curated`.
 */

/** The elements of the agent that wait for a review: traced by the model, or not confident. */
export function elementsToReview(description: Pick<CompositeFile, 'elements'>): CompositeElement[] {
  return description.elements.filter((el) => !isConfident(el));
}

const isConfident = (el: CompositeElement) =>
  el.origin === 'candidate' && (el.confidence ?? 0) >= AGENT_MIN_CONFIDENCE;

const tilesOf = (el: CompositeElement) =>
  el.parts
    .map((p) => `${p.x},${p.y}`)
    .sort()
    .join('|');

export interface PromoteResult {
  file: CompositeFile;
  /** Ids written to the reviewed file by this promotion. */
  added: string[];
  /** Ids asked for with `accept` that the agent did not describe. */
  unknown: string[];
}

/**
 * The reviewed file after a promotion. `accept` lists ids of elements to take even though they
 * wait for a review (`'all'` takes every one); confident candidates are always taken. When a
 * reviewed file already exists for the same sheet its elements are kept (hand edits are never
 * lost) and the promoted ones are added after them; an id (or a set of tiles) already reviewed is not replaced.
 * Another sheet makes the old file void: it is replaced.
 */
export function promoteDescription(
  agent: CompositeFile,
  existing: CompositeFile | null,
  accept: readonly string[] | 'all' = [],
): PromoteResult {
  const wanted = new Set(accept === 'all' ? [] : accept);
  const known = new Set(agent.elements.map((el) => el.id));
  const unknown = accept === 'all' ? [] : [...wanted].filter((id) => !known.has(id));
  const take = agent.elements.filter(
    (el) => isConfident(el) || accept === 'all' || wanted.has(el.id),
  );
  const keep = existing && existing.sheet.sha256 === agent.sheet.sha256 ? existing : null;
  // Already reviewed: the same id, or the same tiles under another name (not twice the same car).
  const have = new Set(keep?.elements.map((el) => el.id));
  const drawn = new Set(keep?.elements.map(tilesOf));
  const fresh = take.filter((el) => !have.has(el.id) && !drawn.has(tilesOf(el)));
  const file: CompositeFile = {
    ...(keep ?? agent),
    source: 'curated',
    at: agent.at,
    elements: [
      ...(keep?.elements ?? []),
      ...fresh.map((el): CompositeElement => ({ ...el, origin: 'curated' })),
    ],
  };
  return { file, added: fresh.map((el) => el.id), unknown };
}
