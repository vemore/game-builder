import { parseArgs } from 'node:util';
import { createQuotaGuard } from '@game-builder/quota';
import { AssetIndex } from './assets/asset-index';
import { PackIndexStore } from './assets/pack-index';
import { PackVisionJob } from './assets/pack-vision';
import { ClaudeAgentRunner } from './agent/claude-agent-runner';
import { loadServerConfig } from './config';
import { TemplateRegistry } from './templates/template-registry';

/**
 * Runs the pack vision pass once in the foreground (GB-022 step B), for reviews:
 *   tsx src/classify-packs.ts [--only id,id] [--force]        (dev)
 *   node apps/server/dist/classify-packs.js [--only ...]      (built, same environment as the server)
 * Results go to data/state/pack-vision.json, like the background job. Same quota guard, interval
 * and daily cap as the server.
 */
const { values } = parseArgs({
  options: {
    only: { type: 'string' },
    force: { type: 'boolean', default: false },
    help: { type: 'boolean', default: false },
  },
});
if (values.help) {
  console.log('Usage: classify-packs [--only <pack-id>[,<pack-id>...]] [--force]');
  process.exit(0);
}

const config = loadServerConfig();
const log = {
  info: (o: unknown, m?: string) => console.log(m ?? '', JSON.stringify(o)),
  warn: (o: unknown, m?: string) => console.warn(m ?? '', JSON.stringify(o)),
};
const assets = new AssetIndex(config.assetsDir, log);
const packs = new PackIndexStore(config.assetsDir, log);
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
const job = new PackVisionJob({
  assetsDir: config.assetsDir,
  stateDir: config.stateDir,
  packs,
  assets,
  runner,
  guard,
  enabled: config.packVision.enabled,
  model: config.packVision.model,
  intervalMs: config.packVision.intervalSeconds * 1000,
  dailyMax: config.packVision.dailyMax,
  logger: log,
});
const why = job.unavailableReason();
if (why) {
  console.error(`pack vision unavailable: ${why}`);
  process.exit(1);
}
const only = values.only
  ?.split(',')
  .map((s) => s.trim())
  .filter(Boolean);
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
const status = packs.vision;
console.log(`done: ${status.done}/${status.total}`);
