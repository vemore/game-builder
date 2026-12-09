// Manual check of the pose labeller with a real model (GB-113). Not part of `npm test`: the labeller
// depends on the production model (Sonnet with the token, Opus locally), which the unit tests, with
// a fake model, cannot cover. Run it after any change to the sheet-poses / sheet-walk prompts or to
// the contact sheet.
//
//   npm run sheets:check                          every fixture of apps/server/test/fixtures/sheets
//   npm run sheets:check -- old-hero.png ...      only these files (names or paths)
//
// Credentials: CLAUDE_CODE_OAUTH_TOKEN, or CLAUDE_CONFIG_DIR pointing to a connected Claude Code
// config (e.g. CLAUDE_CONFIG_DIR=~/.claude). The model is GB_AGENT_MODEL (default: the SDK's).
// For each sheet it prints what the cutting found (walk, other rows), what the AI answered and how
// the answer was read. It uses no quota guard: one call per sheet that has something to ask.
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dir = join(ROOT, 'apps/server/test/fixtures/sheets');
const { ClaudeAgentRunner } = await import('../apps/server/src/agent/claude-agent-runner.ts');
const { createPoseLabeller } = await import('../apps/server/src/assets/sheet-poses.ts');
const { cutSprites } = await import('../apps/server/src/assets/sprite-cut.ts');

const wanted = process.argv.slice(2);
const files = wanted.length
  ? wanted
  : readdirSync(dir).filter((f) => f.endsWith('.png') || f.endsWith('.jpg'));

const stateDir = mkdtempSync(join(tmpdir(), 'gb-sheets-'));
const runner = new ClaudeAgentRunner({
  assets: {},
  templates: {},
  stateDir,
  model: process.env.GB_AGENT_MODEL?.trim() || undefined,
  maxTurns: 1,
});
if (runner.isAvailable && !runner.isAvailable()) {
  console.error('No credentials: set CLAUDE_CODE_OAUTH_TOKEN or CLAUDE_CONFIG_DIR.');
  rmSync(stateDir, { recursive: true, force: true });
  process.exit(1);
}
// No quota guard here: a stub that always says go.
const guard = {
  check: async () => ({ go: true }),
  ingestSdkMessage: () => undefined,
  reportRateLimitError: (e) => console.warn('rate limited', e),
};
const logger = {
  info: (o) => console.log(`    model said: ${JSON.stringify(o.answer)} (${o.durationMs} ms)`),
  warn: (o, m) => console.warn(`    ${m}`, o?.err?.message ?? ''),
};
const label = createPoseLabeller({ runner, guard, logger, timeoutMs: 120_000 });

try {
  for (const file of files) {
    const path = file.includes('/') ? resolve(file) : join(dir, basename(file));
    console.log(`== ${basename(path)}`);
    let cut;
    try {
      cut = cutSprites(readFileSync(path));
    } catch (err) {
      console.log(`    not cut: ${err.message}`);
      continue;
    }
    const extra = cut.extraRuns;
    if (!extra) {
      console.log(`    ${cut.kind}, ${cut.frames.length} frame(s): nothing to ask`);
      continue;
    }
    console.log(
      `    walk ${extra.walk.length} poses, ${extra.runs.length} other row(s), sheet ${extra.sheet ? 'attached' : 'not attached'}`,
    );
    const answer = await label(extra);
    console.log(`    read as: ${answer ? JSON.stringify(answer) : 'no usable answer'}`);
  }
} finally {
  rmSync(stateDir, { recursive: true, force: true });
}
