import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { QuotaGuard } from '@game-builder/quota';
import {
  PackVisionResultSchema,
  STYLE_IDS,
  THEME_IDS,
  styleDimension,
  type PackEntry,
  type PackVisionStatus,
  type VisionOutcome,
} from '@game-builder/shared';
import { extractJson } from '../idea/idea-service';
import { findPromptsDir, renderPrompt } from '../agent/prompts';
import type { AgentRunner } from '../agent/types';
import { readJson, writeJson } from '../util/fs';
import { KeyedMutex } from '../util/keyed-mutex';
import type { AssetIndex } from './asset-index';
import type { PackIndexStore } from './pack-index';
import { buildPackSample } from './pack-sample';

/**
 * Vision classification of the asset packs (GB-022 step B). A background job in the server (the
 * only place with the token, the AgentRunner and the quota guard) shows Claude one sample sheet
 * per pack and keeps the answer, cached by pack checksum and prompt version, in
 * `data/state/pack-vision.json`. The PackIndexStore merges the answers into the index in memory.
 *
 * Politeness: a child's AI turn always goes first (the job waits while one is open), the quota
 * guard is consulted before every call (paused: sleep until the resume time, no retry storm),
 * calls are spaced out and capped per day.
 */

/** Bump when the way packs are shown or asked about changes in a way the prompt text does not. */
export const PACK_VISION_PROMPT_VERSION = 1;

const SYSTEM =
  'You classify asset packs for a video game studio. Answer only with the JSON object requested, no other text.';

const STYLE_GLOSS: Record<string, string> = {
  'pixel-art': 'visible square pixels, small sprites, limited palette',
  cartoon: 'smooth 2D vector or painted art, flat colours, clean outlines',
  'hand-drawn': 'sketchy pencil or ink look, wobbly lines, paper feel',
  'low-poly': '3D models with few flat-shaded facets, simple colours',
  'cartoon-3d': '3D rounded toy-like cartoon models, bright colours',
};

const THEME_GLOSS: Record<string, string> = {
  grassland: 'meadows, hills, plains, classic platformer world',
  forest: 'woods, trees, mushrooms, nature',
  dungeon: 'dark caves, stone corridors, skeletons, treasure rooms',
  castle: 'medieval castle, knights, towers, kingdom',
  town: 'village, houses, shops, countryside town',
  city: 'modern city, buildings, streets, roads',
  farm: 'farm animals, crops, barns, tractors',
  space: 'planets, rockets, spaceships, stars, aliens',
  ocean: 'sea, underwater, fish, boats',
  pirates: 'pirate ships, treasure, islands',
  desert: 'sand, cacti, pyramids, dunes',
  winter: 'snow, ice, snowmen, cold',
  candy: 'sweets, cakes, ice cream, sugar',
  industrial: 'factories, machines, conveyors, pipes',
  scifi: 'futuristic technology, robots, labs, neon',
  spooky: 'ghosts, graveyard, halloween, haunted',
  food: 'kitchen, restaurant, ingredients, dishes',
  racing: 'cars, tracks, race circuits',
  animals: 'wild or pet animals, zoo',
  abstract: 'geometric shapes, puzzle blocks, no specific setting',
};

/** Prompt version string stored in the cache: the constant plus a hash of the prompt text. */
export function promptVersion(dir: string = findPromptsDir()): string {
  let text = '';
  try {
    text = readFileSync(join(dir, 'fr', 'pack-vision.md'), 'utf8');
  } catch {
    // Missing prompt: the job fails later with a clear error.
  }
  return `${PACK_VISION_PROMPT_VERSION}:${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
}

/** Fills the prompt for one pack. */
export function buildVisionPrompt(pack: PackEntry): string {
  const dimension = pack.dimension === '3d' ? '3D' : '2D';
  const styles = STYLE_IDS.filter((s) => styleDimension(s) === (pack.dimension ?? '2d'));
  const list = (ids: readonly string[]) => (ids.length ? ids.join(', ') : 'none');
  return renderPrompt('pack-vision', 'fr', {
    name: pack.name,
    author: pack.author,
    dimension,
    guessStyles: list(pack.styles),
    guessThemes: list(pack.themes),
    guessViews: list(pack.views),
    guessContents: list(pack.contents),
    styleList: styles.map((s) => `- \`${s}\` : ${STYLE_GLOSS[s]}`).join('\n'),
    themeList: THEME_IDS.map((t) => `- \`${t}\` : ${THEME_GLOSS[t]}`).join('\n'),
  });
}

/** Parses the model's text into a vision result (throws when it is not usable JSON). */
export function parseVisionAnswer(text: string) {
  return PackVisionResultSchema.parse(extractJson(text));
}

interface CacheEntry {
  checksum: string;
  promptVersion: string;
  model: string;
  at: string;
  status: 'ok' | 'no-sample' | 'failed';
  /** Failed calls for this checksum (3 = given up). */
  attempts: number;
  nextAttemptAt?: string;
  result?: unknown;
}

interface CacheFile {
  version: 1;
  /** Model calls made on `day` (UTC), for the daily cap. */
  calls: { day: string; count: number };
  results: Record<string, CacheEntry>;
}

export type VisionWait = 'child-turn' | 'quota' | 'daily-cap' | 'interval' | 'backoff' | 'off';

export type VisionStep =
  | { kind: 'done' }
  | { kind: 'processed'; packId: string; outcome: VisionOutcome['status'] | 'retry' }
  | { kind: 'wait'; ms: number; reason: VisionWait; until?: Date };

export interface PackVisionOptions {
  assetsDir: string;
  stateDir: string;
  packs: PackIndexStore;
  assets: AssetIndex;
  runner: AgentRunner;
  guard: QuotaGuard;
  /** False: the job never starts (GB_PACK_VISION=off). */
  enabled?: boolean;
  model?: string;
  /** Minimum time between two model calls. */
  intervalMs?: number;
  dailyMax?: number;
  /** True while a child's AI turn is open: the job waits. */
  busy?: () => boolean;
  /** Overrides the prompt version (tests). */
  promptVersion?: string;
  maxAttempts?: number;
  /** First retry delay after a failed call; doubles each time. */
  backoffMs?: number;
  /** Timeout of one model call. */
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  logger?: { info(obj: unknown, msg?: string): void; warn(obj: unknown, msg?: string): void };
}

export interface StepContext {
  /** Only these pack ids. */
  only?: readonly string[];
  /** Ignore the cache for the packs not yet handled in this run. */
  force?: boolean;
  /** Packs already handled in this run (filled by the step). */
  seen?: Set<string>;
}

const defaultSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

/** Failed calls in a row after which the job rests, and for how long. */
const BREAKER_FAILURES = 5;
const BREAKER_PAUSE_MS = 30 * 60_000;

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export class PackVisionJob {
  private cache: CacheFile = { version: 1, calls: { day: '', count: 0 }, results: {} };
  private loaded = false;
  private published = false;
  private lastCallAt = 0;
  /** Failed calls in a row; too many pause the job (the AI or the network is down). */
  private failuresInARow = 0;
  private breakerUntil = 0;
  private controller: AbortController | null = null;
  private loop: Promise<void> | null = null;
  private readonly version: string;
  private readonly intervalMs: number;
  private readonly dailyMax: number;
  private readonly maxAttempts: number;
  private readonly backoffMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;

  constructor(private readonly o: PackVisionOptions) {
    this.version = o.promptVersion ?? promptVersion();
    this.intervalMs = o.intervalMs ?? 20_000;
    this.dailyMax = o.dailyMax ?? 150;
    this.maxAttempts = o.maxAttempts ?? 3;
    this.backoffMs = o.backoffMs ?? 5 * 60_000;
    this.now = o.now ?? Date.now;
    this.sleep = o.sleep ?? defaultSleep;
  }

  private get cachePath(): string {
    return join(this.o.stateDir, 'pack-vision.json');
  }

  /** Why the job cannot run at all, or null. */
  unavailableReason(): string | null {
    if (this.o.enabled === false) return 'disabled';
    const { runner } = this.o;
    if (!runner.complete || (runner.isAvailable && !runner.isAvailable())) return 'no-agent';
    return null;
  }

  /** Starts the background loop (no-op when disabled or without AI credentials). */
  start(): void {
    const reason = this.unavailableReason();
    if (reason) {
      this.o.packs.setVisionStatus({ state: 'off', done: 0, total: 0, reason });
      this.o.logger?.info({ reason }, 'pack vision job off');
      return;
    }
    if (this.loop) return;
    const controller = (this.controller = new AbortController());
    this.loop = this.run(controller.signal).catch((err: unknown) => {
      this.o.logger?.warn({ err }, 'pack vision job crashed');
    });
  }

  async stop(): Promise<void> {
    this.controller?.abort(new Error('stopped'));
    await this.loop;
    this.loop = null;
    this.controller = null;
  }

  private async run(signal: AbortSignal): Promise<void> {
    while (!signal.aborted) {
      const step = await this.step({}, signal);
      if (step.kind === 'processed') continue;
      if (step.kind === 'done') await this.sleep(15_000, signal);
      else await this.sleep(Math.max(1000, step.ms), signal);
    }
  }

  /** Runs in the foreground until every candidate is settled (the CLI). */
  async runUntilDone(
    ctx: StepContext,
    onStep?: (step: VisionStep) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    const seen = ctx.seen ?? new Set<string>();
    for (;;) {
      if (signal?.aborted) return;
      const step = await this.step({ ...ctx, seen }, signal);
      onStep?.(step);
      if (step.kind === 'done') return;
      if (step.kind === 'wait') await this.sleep(Math.max(1000, step.ms), signal);
    }
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = (await readJson(this.cachePath)) as Partial<CacheFile>;
      if (raw && raw.version === 1 && raw.results && typeof raw.results === 'object') {
        this.cache = {
          version: 1,
          calls: raw.calls ?? { day: '', count: 0 },
          results: raw.results,
        };
      }
    } catch {
      // No cache yet, or unreadable: start empty.
    }
  }

  private readonly saveMutex = new KeyedMutex();

  /** Serialised: each write snapshots the latest cache, so an older state never lands last. */
  private save(): Promise<void> {
    return this.saveMutex.run('cache', async () => {
      try {
        await writeJson(this.cachePath, this.cache);
      } catch (err) {
        this.o.logger?.warn({ err }, 'cannot write the pack vision cache');
      }
    });
  }

  private valid(pack: PackEntry): CacheEntry | null {
    const e = this.cache.results[pack.id];
    return e && e.checksum === pack.checksum && e.promptVersion === this.version ? e : null;
  }

  private outcomeOf(entry: CacheEntry): VisionOutcome | null {
    if (entry.status === 'no-sample') return { status: 'no-sample' };
    if (entry.status === 'failed') {
      return entry.attempts >= this.maxAttempts ? { status: 'failed' } : null;
    }
    const parsed = PackVisionResultSchema.safeParse(entry.result);
    return parsed.success ? { status: 'ok', result: parsed.data } : null;
  }

  /** Packs the job looks at: usable (or 2D) theme / support / ui packs the names did not fix. */
  private candidates(packs: readonly PackEntry[], only?: readonly string[]): PackEntry[] {
    return packs.filter(
      (p) =>
        (p.role === 'theme' || p.role === 'support' || p.role === 'ui') &&
        (p.usable || p.dimension === '2d') &&
        p.classification.source !== 'override' &&
        (!only?.length || only.includes(p.id)),
    );
  }

  /** Pushes the cached outcomes into the store and refreshes the status. */
  private publish(packs: readonly PackEntry[], status: Omit<PackVisionStatus, 'done' | 'total'>) {
    const outcomes = new Map<string, VisionOutcome>();
    let done = 0;
    for (const p of packs) {
      const e = this.valid(p);
      const o = e ? this.outcomeOf(e) : null;
      if (o) {
        outcomes.set(p.id, o);
        done++;
      }
    }
    this.o.packs.setVisionOutcomes(outcomes);
    this.o.packs.setVisionStatus({ ...status, done, total: packs.length });
  }

  private status(packs: readonly PackEntry[]): { done: number; total: number } {
    let done = 0;
    for (const p of packs) {
      const e = this.valid(p);
      if (e && this.outcomeOf(e)) done++;
    }
    return { done, total: packs.length };
  }

  private setStatus(packs: readonly PackEntry[], status: Omit<PackVisionStatus, 'done' | 'total'>) {
    this.o.packs.setVisionStatus({ ...status, ...this.status(packs) });
  }

  /**
   * One unit of work: picks the next pack that needs a look and handles it, or says how long to
   * wait and why. Never throws for model or network problems.
   */
  async step(ctx: StepContext = {}, signal?: AbortSignal): Promise<VisionStep> {
    await this.load();
    const reason = this.unavailableReason();
    const all = (await this.o.packs.namesIndex()).packs;
    const candidates = this.candidates(all, ctx.only);
    if (reason) {
      this.o.packs.setVisionStatus({ state: 'off', done: 0, total: 0, reason });
      return { kind: 'wait', ms: 5 * 60_000, reason: 'off' };
    }
    const now = this.now();
    if (!this.published) {
      this.published = true;
      this.publish(this.candidates(all), { state: 'running' });
    }

    let soonest: number | null = null;
    let next: PackEntry | null = null;
    for (const p of candidates) {
      if (ctx.force && ctx.seen && !ctx.seen.has(p.id)) {
        next = p;
        break;
      }
      const e = this.valid(p);
      if (e && this.outcomeOf(e)) continue;
      if (ctx.seen?.has(p.id)) continue;
      if (e?.status === 'failed' && e.nextAttemptAt) {
        const at = Date.parse(e.nextAttemptAt);
        if (at > now) {
          soonest = soonest === null ? at : Math.min(soonest, at);
          continue;
        }
      }
      next = p;
      break;
    }
    if (!next) {
      if (soonest !== null) {
        this.setStatus(this.candidates(all), { state: 'running' });
        return { kind: 'wait', ms: soonest - now, reason: 'backoff' };
      }
      this.setStatus(this.candidates(all), { state: 'done' });
      return { kind: 'done' };
    }

    const wait = await this.mayCallNow(all, signal);
    if (wait) return wait;

    return this.classify(next, all, ctx, signal);
  }

  /** The child's turn first, then the quota guard, the daily cap and the spacing between calls. */
  private async mayCallNow(
    all: readonly PackEntry[],
    signal?: AbortSignal,
  ): Promise<VisionStep | null> {
    const candidates = this.candidates(all);
    const now = this.now();
    if (this.o.busy?.()) {
      this.setStatus(candidates, { state: 'paused', reason: 'child-turn' });
      return { kind: 'wait', ms: 15_000, reason: 'child-turn' };
    }
    if (this.breakerUntil > now) {
      this.setStatus(candidates, {
        state: 'paused',
        reason: 'errors',
        pausedUntil: new Date(this.breakerUntil).toISOString(),
      });
      return { kind: 'wait', ms: this.breakerUntil - now, reason: 'backoff' };
    }
    const decision = await this.o.guard.check(signal);
    if (!decision.go) {
      const until = decision.resumeAt ?? undefined;
      this.setStatus(candidates, {
        state: 'paused',
        reason: 'quota',
        ...(until && { pausedUntil: until.toISOString() }),
      });
      const ms = until ? until.getTime() - now + 1000 : 5 * 60_000;
      return { kind: 'wait', ms: Math.min(Math.max(ms, 1000), 5 * 60_000), reason: 'quota', until };
    }
    const today = day(now);
    if (this.cache.calls.day !== today) this.cache.calls = { day: today, count: 0 };
    if (this.cache.calls.count >= this.dailyMax) {
      const tomorrow = new Date(`${today}T00:00:00.000Z`).getTime() + 86_400_000;
      this.setStatus(candidates, {
        state: 'paused',
        reason: 'daily-cap',
        pausedUntil: new Date(tomorrow).toISOString(),
      });
      return {
        kind: 'wait',
        ms: Math.min(tomorrow - now + 1000, 60 * 60_000),
        reason: 'daily-cap',
        until: new Date(tomorrow),
      };
    }
    const sinceLast = now - this.lastCallAt;
    if (this.lastCallAt && sinceLast < this.intervalMs) {
      this.setStatus(candidates, { state: 'running' });
      return { kind: 'wait', ms: this.intervalMs - sinceLast, reason: 'interval' };
    }
    return null;
  }

  private async classify(
    pack: PackEntry,
    all: readonly PackEntry[],
    ctx: StepContext,
    signal?: AbortSignal,
  ): Promise<VisionStep> {
    const { runner, guard, logger } = this.o;
    const candidates = this.candidates(all);
    ctx.seen?.add(pack.id);
    this.setStatus(candidates, { state: 'running' });
    const model = this.o.model ?? 'default';
    const entries = (await this.o.assets.entries()).filter((e) => e.library === pack.id);
    const sample = buildPackSample(this.o.assetsDir, pack, entries);

    const store = async (entry: CacheEntry, outcome: VisionOutcome | null) => {
      this.cache.results[pack.id] = entry;
      this.o.packs.setVisionOutcome(pack.id, outcome);
      this.setStatus(candidates, { state: 'running' });
      await this.save();
    };
    const base = { checksum: pack.checksum, promptVersion: this.version, model };

    if (!sample) {
      logger?.info({ packId: pack.id }, 'pack vision: no sample picture');
      await store(
        { ...base, at: new Date(this.now()).toISOString(), status: 'no-sample', attempts: 0 },
        { status: 'no-sample' },
      );
      return { kind: 'processed', packId: pack.id, outcome: 'no-sample' };
    }

    const startedAt = this.now();
    this.lastCallAt = startedAt;
    this.cache.calls.count++;
    const callSignal = signal
      ? AbortSignal.any([signal, AbortSignal.timeout(this.o.timeoutMs ?? 180_000)])
      : AbortSignal.timeout(this.o.timeoutMs ?? 180_000);
    const result = await runner.complete!({
      system: SYSTEM,
      prompt: buildVisionPrompt(pack),
      images: [{ mediaType: 'image/png', data: sample.png.toString('base64') }],
      ...(this.o.model && { model: this.o.model }),
      signal: callSignal,
      onSdkMessage: (m) => guard.ingestSdkMessage(m),
    });
    logger?.info(
      {
        event: 'ai_pack_vision',
        packId: pack.id,
        outcome: result.outcome,
        images: sample.count,
        durationMs: this.now() - startedAt,
        ...(result.usage && { usage: result.usage }),
        ...(result.detail && { detail: result.detail }),
      },
      `pack vision ${result.outcome}`,
    );

    if (result.outcome === 'rate_limited') {
      guard.reportRateLimitError(result.error ?? result.detail);
      // Not the pack's fault: it is tried again once the guard lets calls through.
      ctx.seen?.delete(pack.id);
      await this.save();
      return { kind: 'processed', packId: pack.id, outcome: 'retry' };
    }
    if (result.outcome === 'aborted' && signal?.aborted) {
      ctx.seen?.delete(pack.id);
      return { kind: 'processed', packId: pack.id, outcome: 'retry' };
    }

    let parsed: ReturnType<typeof parseVisionAnswer> | null = null;
    let failure = result.detail ?? result.outcome;
    if (result.outcome === 'success') {
      try {
        parsed = parseVisionAnswer(result.text);
      } catch (err) {
        failure = `unusable answer: ${(err as Error).message.slice(0, 200)}`;
      }
    }
    if (parsed) {
      this.failuresInARow = 0;
      await store(
        {
          ...base,
          at: new Date(this.now()).toISOString(),
          status: 'ok',
          attempts: 0,
          result: parsed,
        },
        { status: 'ok', result: parsed },
      );
      return { kind: 'processed', packId: pack.id, outcome: 'ok' };
    }

    if (++this.failuresInARow >= BREAKER_FAILURES) {
      this.failuresInARow = 0;
      this.breakerUntil = this.now() + BREAKER_PAUSE_MS;
      logger?.warn({ pauseMs: BREAKER_PAUSE_MS }, 'pack vision: too many failures, pausing');
    }
    const attempts = (this.valid(pack)?.attempts ?? 0) + 1;
    const exhausted = attempts >= this.maxAttempts;
    logger?.warn(
      { packId: pack.id, attempts, failure },
      exhausted ? 'pack vision gave up' : 'pack vision failed, will retry',
    );
    const delay = this.backoffMs * 2 ** (attempts - 1);
    await store(
      {
        ...base,
        at: new Date(this.now()).toISOString(),
        status: 'failed',
        attempts,
        ...(!exhausted && { nextAttemptAt: new Date(this.now() + delay).toISOString() }),
      },
      exhausted ? { status: 'failed' } : null,
    );
    return { kind: 'processed', packId: pack.id, outcome: exhausted ? 'failed' : 'retry' };
  }
}
