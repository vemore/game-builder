import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createQuotaGuard } from '@game-builder/quota';
import { CompositeFileSchema } from '@game-builder/shared';
import { AssetIndex } from './assets/asset-index';
import { assembleComposite, readSheet } from './assets/compose-image';
import { renderElementSheet } from './assets/compose-render';
import { PackIndexStore } from './assets/pack-index';
import { PackComposeJob, buildComposeInput, defaultComposeSources } from './assets/pack-compose';
import { ClaudeAgentRunner } from './agent/claude-agent-runner';
import { loadServerConfig } from './config';
import { TemplateRegistry } from './templates/template-registry';
import { writeJson } from './util/fs';

/**
 * Finds the composed elements (cars over several tiles...) of the asset packs and writes their
 * description (GB-100), for reviews and to promote a description to the reviewed ones:
 *   npm run compose-packs -- --only <pack>[,<pack>] [--force] [--dry-run] [--review <dir>]
 *                            [--promote] [--reindex]
 * Check the quota first (`node tools/quota-guard.mjs check`): a real run calls the model, with the
 * same quota guard, interval and daily cap as the server.
 *  --dry-run  detection and pictures only, no model call: `<dir>/<pack>-grid.png` (the sheet and
 *             its numbered grid) and `<pack>-candidates*.png` (the numbered candidates);
 *  --review   the folder for those pictures (and `<pack>-elements.png`, the assembled elements of
 *             the description, listed in the console);
 *  --promote  copies the description of the agent to `assets-tools/composites/<pack>.json`
 *             (source `curated`, `extra` blocks included): review it and fix it by hand first;
 *  --reindex  runs `assets-tools/src/index.mjs` at the end, which assembles the pictures.
 */
const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    force: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    review: { type: 'string' },
    promote: { type: 'boolean', default: false },
    reindex: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log(
    'Usage: compose-packs --only <pack-id>[,<pack-id>...] [--force] [--dry-run] [--review <dir>] [--promote] [--reindex]',
  );
  process.exit(0);
}

const config = loadServerConfig();
const log = {
  info: (o: unknown, m?: string) => console.log(m ?? '', JSON.stringify(o)),
  warn: (o: unknown, m?: string) => console.warn(m ?? '', JSON.stringify(o)),
};
const only = values.only
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const sources = defaultComposeSources().filter((s) => !only?.length || only.includes(s.pack));
if (!sources.length) {
  console.error('No pack to look at: see COMPOSITE_SHEETS in packages/shared/src/pack-roles.ts');
  process.exit(1);
}
const reviewDir = values.review ?? (values['dry-run'] ? join(tmpdir(), 'gb-compose') : undefined);
if (reviewDir) mkdirSync(reviewDir, { recursive: true });
const curatedDir = join(config.rootDir, 'assets-tools', 'composites');
const packs = new PackIndexStore(config.assetsDir, log);

const write = (name: string, data: Buffer) => {
  const file = join(reviewDir!, name);
  writeFileSync(file, data);
  console.log(`wrote ${file}`);
};

if (values['dry-run']) {
  const index = (await packs.namesIndex()).packs;
  for (const { pack, sheet } of sources) {
    const entry = index.find((p) => p.id === pack);
    const input = buildComposeInput(
      config.assetsDir,
      { id: pack, name: entry?.name ?? pack, author: entry?.author },
      sheet,
    );
    if (!input) {
      console.log(`${pack}: sheet ${sheet.path} not installed`);
      continue;
    }
    console.log(
      `${pack}: ${input.cols} x ${input.rows} tiles, ${input.candidates.length} candidates (${input.shown.length} shown, ${input.omitted} left out)`,
    );
    for (const c of input.candidates) {
      console.log(
        `  ${c.n}: column ${c.box.col}, row ${c.box.row}, ${c.box.across} x ${c.box.down} (${c.cells.length} tiles)`,
      );
    }
    write(`${pack}-grid.png`, input.images[0]!);
    input.images
      .slice(1)
      .forEach((png, i) => write(`${pack}-candidates${i ? `-${i + 1}` : ''}.png`, png));
  }
  process.exit(0);
}

const assets = new AssetIndex(config.assetsDir, log);
const guard = createQuotaGuard({
  rootDir: config.rootDir,
  dataDir: config.dataDir,
  logger: { warn: (m) => console.warn(`[quota] ${m}`) },
});
const runner = new ClaudeAgentRunner({
  assets,
  templates: new TemplateRegistry(config.templatesDir, log),
  stateDir: config.stateDir,
  model: config.agentModel,
  maxTurns: config.agentMaxTurns,
});
const job = new PackComposeJob({
  assetsDir: config.assetsDir,
  stateDir: config.stateDir,
  packs,
  runner,
  guard,
  enabled: config.packCompose.enabled,
  model: config.packVision.model,
  intervalMs: config.packVision.intervalSeconds * 1000,
  dailyMax: config.packCompose.dailyMax,
  curatedDir,
  // The CLI is not the server: no vision pass to wait for.
  blocked: () => null,
  sources,
  logger: log,
});
const why = job.unavailableReason();
if (why) {
  console.error(`pack compose unavailable: ${why}`);
  process.exit(1);
}
const controller = new AbortController();
process.once('SIGINT', () => controller.abort());
await job.runUntilDone(
  { ...(only?.length && { only }), force: values.force },
  (step) => {
    if (step.kind === 'processed') console.log(`${step.packId}: ${step.outcome}`);
    else if (step.kind === 'wait')
      console.log(`waiting ${Math.round(step.ms / 1000)} s (${step.reason})`);
  },
  controller.signal,
);

for (const { pack, sheet } of sources) {
  const file = job.descriptionPath(pack);
  if (!existsSync(file)) {
    console.log(`${pack}: no description`);
    continue;
  }
  const description = CompositeFileSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
  console.log(
    `${pack}: ${description.elements.length} elements${description.notes ? ` (${description.notes})` : ''}`,
  );
  const sheetImage = readSheet(readFileSync(join(config.assetsDir, pack, sheet.path)));
  const pictures: Buffer[] = [];
  description.elements.forEach((el, i) => {
    try {
      const art = assembleComposite(sheetImage, el.parts, {
        keyColor: description.sheet.keyColor,
        flipX: el.flipX,
      });
      pictures.push(art.png);
      console.log(
        `  ${i + 1}. ${el.id} | ${el.name.en} / ${el.name.fr} | ${el.roles.join(',')} | ${el.direction ?? '-'} | ${el.group ?? '-'} | ${el.origin} ${el.confidence ?? ''} | ${art.width}x${art.height}`,
      );
    } catch (err) {
      console.log(`  ${i + 1}. ${el.id}: ${(err as Error).message}`);
    }
  });
  if (reviewDir && pictures.length) write(`${pack}-elements.png`, renderElementSheet(pictures));
  if (values.promote) {
    const target = join(curatedDir, `${pack}.json`);
    await writeJson(target, { ...description, source: 'curated' });
    console.log(`promoted to ${target}`);
  }
}

if (values.reindex) {
  const res = spawnSync(
    process.execPath,
    [join(config.rootDir, 'assets-tools', 'src', 'index.mjs')],
    {
      stdio: 'inherit',
      env: { ...process.env, DATA_DIR: config.dataDir },
    },
  );
  if (res.status !== 0) process.exit(res.status ?? 1);
}
