/** Marker the companion puts in front of its concept paragraph (see prompts/<lng>/teacher.md). */
export const CONCEPT_MARK = '💡';

/**
 * The concept paragraphs (those that start with the light bulb) of an answer of the companion,
 * as plain text without Markdown emphasis.
 */
export function extractConcepts(answer: string): string[] {
  return answer
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.startsWith(CONCEPT_MARK))
    .map((paragraph) =>
      paragraph
        .replace(/[*_`]/g, '')
        .replace(/\s*\n\s*/g, ' ')
        .trim(),
    )
    .filter((paragraph) => paragraph.length > CONCEPT_MARK.length + 1)
    .slice(0, 2);
}
