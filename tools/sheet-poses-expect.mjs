// Expected pose answers of the sheet fixtures (GB-160) and the comparison used by `sheets:check`.
// Pure: no model, no file system, so it is unit tested (assets-tools/test/sheet-expectations.test.mjs).
//
// `apps/server/test/fixtures/sheets/expectations.json` maps a fixture file name to
// `{ jump, hurt, note }`. Rows are numbered like on the contact sheet shown to the model
// (0 is the walk, 1 and more are the candidate rows). Each of `jump` and `hurt` is:
//   - null        the sheet has no such row: the model must answer null,
//   - n           the row that is right,
//   - [n, m]      several rows that are acceptable (the sheet is ambiguous),
//   - "skip"      not checked (cannot be decided by eye).

/** @param {unknown} spec */
export function validSpec(spec) {
  const row = (n) => Number.isInteger(n) && n >= 1;
  return (
    spec === null ||
    spec === 'skip' ||
    row(spec) ||
    (Array.isArray(spec) && spec.length > 0 && spec.every(row))
  );
}

/**
 * Compares one answer (a row number from 1, or null) with an expectation.
 * @param {unknown} spec
 * @param {number | null} got
 * @returns {boolean}
 */
export function matches(spec, got) {
  if (spec === 'skip') return true;
  if (spec === null) return got === null;
  return Array.isArray(spec) ? spec.includes(got) : spec === got;
}

/**
 * @param {{ jump: unknown, hurt: unknown }} expected
 * @param {{ jump: { run: number } | null, hurt: { run: number } | null } | null} answer a PoseAnswer, or null when unusable
 * @returns {{ ok: boolean, problems: string[] }}
 */
export function compareAnswer(expected, answer) {
  if (!answer) return { ok: false, problems: ['no usable answer'] };
  const problems = [];
  for (const key of ['jump', 'hurt']) {
    const got = answer[key] ? answer[key].run + 1 : null;
    if (!matches(expected[key], got)) {
      problems.push(`${key}: expected ${JSON.stringify(expected[key])}, got ${got}`);
    }
  }
  return { ok: problems.length === 0, problems };
}
