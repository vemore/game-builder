import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { QuotaGuard } from '@game-builder/quota';
import {
  COMPOSITE_DIRECTIONS,
  COMPOSITE_MAX_ELEMENTS,
  COMPOSITE_ROLES,
  COMPOSITE_SHEETS,
  CompositeFileSchema,
  SHEETS,
  compositeHeroFacing,
  effectiveDirection,
  gridParts,
  type CompositeElement,
  type CompositeFile,
  type PackEntry,
  type PackVisionStatus,
  type SheetInfo,
} from '@game-builder/shared';
import { extractJson } from '../idea/idea-service';
import { findPromptsDir, renderPrompt } from '../agent/prompts';
import type { AgentRunner } from '../agent/types';
import { readJson, writeJson } from '../util/fs';
import { KeyedMutex } from '../util/keyed-mutex';
import {
  MAX_CANDIDATE_SIDE,
  findCandidates,
  gridSize,
  readSheet,
  type Candidate,
  type GridInfo,
} from './compose-image';
import { candidateParts, renderCandidateSheets, renderGridSheet } from './compose-render';
import { ModelCallGate } from './model-call-gate';
import type { PackIndexStore } from './pack-index';

/**
 * The composed-elements agent (GB-100). Some packs draw an object over several tiles of a sheet
 * (a car of 3 x 2 tiles) and the tiles are separated by a margin, so one rectangle cannot cut it
 * out. A background job in the server (like the vision pass: it has the token, the AgentRunner and
 * the quota guard) finds the groups of tiles whose drawing continues across the margin, shows them
 * to Claude as numbered pictures, and keeps what it says (names, roles, direction, groups of
 * views) in `data/assets/_composites/<pack>.json`. The model never gives pixels: it picks numbers.
 * The indexer assembles the pictures (`assets-tools`).
 *
 * Same politeness as the vision pass (`ModelCallGate`): a child's AI turn first, the quota guard,
 * a daily cap, spacing between calls, a circuit breaker; plus: it waits for the vision pass.
 */

/** Bump when the way the sheet is shown or asked about changes in a way the prompt text does not. */
export const PACK_COMPOSE_PROMPT_VERSION = 1;

const SYSTEM =
  'You find the objects drawn over several tiles in the sheet of a video game asset pack. Answer only with the JSON object requested, no other text.';

/** Elements of a description that go to the games without a review. */
export const AGENT_MIN_CONFIDENCE = 0.7;

/** Prompt version string stored in the cache: the constant plus a hash of the prompt text. */
export function composePromptVersion(dir: string = findPromptsDir()): string {
  let text = '';
  try {
    text = readFileSync(join(dir, 'fr', 'pack-compose.md'), 'utf8');
  } catch {
    // Missing prompt: the job fails later with a clear error.
  }
  return `${PACK_COMPOSE_PROMPT_VERSION}:${createHash('sha256').update(text).digest('hex').slice(0, 8)}`;
}

/** A pack the job may handle: the sheet to read. */
export interface ComposeSource {
  pack: string;
  sheet: SheetInfo;
}

/** The census (`COMPOSITE_SHEETS`) as sources; one sheet per pack (the first). */
export function defaultComposeSources(): ComposeSource[] {
  return Object.entries(COMPOSITE_SHEETS).flatMap(([pack, ids]) => {
    const id = ids[0];
    return id ? [{ pack, sheet: SHEETS[id] as SheetInfo }] : [];
  });
}

const gridOf = (sheet: SheetInfo): GridInfo => ({
  cell: sheet.cell ?? 16,
  pitch: sheet.pitch ?? sheet.cell ?? 16,
  ...(sheet.keyColor ? { keyColor: sheet.keyColor } : {}),
});

/** Everything shown to the model about one sheet, built without any model call. */
export interface ComposeInput {
  sheetPath: string;
  sha256: string;
  grid: GridInfo;
  cols: number;
  rows: number;
  candidates: Candidate[];
  /** Numbers of the candidates drawn in the montage. */
  shown: number[];
  omitted: number;
  images: Buffer[];
  prompt: string;
}

/** Reads the sheet of a pack, finds the candidates and draws the pictures and the prompt. */
export function buildComposeInput(
  assetsDir: string,
  pack: Pick<PackEntry, 'id' | 'name' | 'author'>,
  sheet: SheetInfo,
): ComposeInput | null {
  const file = join(assetsDir, pack.id, sheet.path);
  if (!existsSync(file)) return null;
  const buf = readFileSync(file);
  const image = readSheet(buf);
  const grid = gridOf(sheet);
  const { cols, rows } = gridSize(image, grid);
  const candidates = findCandidates(image, grid);
  const montage = renderCandidateSheets(image, candidates, grid);
  const shown = new Set(montage.shown);
  const list = candidates
    .filter((c) => shown.has(c.n))
    .map(
      (c) =>
        `${c.n} : colonne ${c.box.col}, ligne ${c.box.row}, ${c.box.across} x ${c.box.down} cases`,
    )
    .join('\n');
  const prompt = renderPrompt('pack-compose', 'fr', {
    name: pack.name,
    author: pack.author,
    cols,
    rows,
    cell: grid.cell,
    pitch: grid.pitch,
    maxSide: MAX_CANDIDATE_SIDE,
    candidateCount: montage.shown.length,
    montageCount: montage.images.length,
    omitted: montage.omitted,
    candidateList: list || '-',
    directions: COMPOSITE_DIRECTIONS.map((d) => `\`${d}\``).join(', '),
    roles: COMPOSITE_ROLES.map((r) => `\`${r}\``).join(', '),
    maxElements: COMPOSITE_MAX_ELEMENTS,
  });
  return {
    sheetPath: sheet.path,
    sha256: createHash('sha256').update(buf).digest('hex'),
    grid,
    cols,
    rows,
    candidates,
    shown: montage.shown,
    omitted: montage.omitted,
    images: [renderGridSheet(image, grid), ...montage.images],
    prompt,
  };
}

// --- The answer ---------------------------------------------------------------------------------

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const NameSchema = z.object({
  fr: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 40)),
  en: z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, 40)),
});
const TagsSchema = z
  .array(z.string())
  .transform((tags) => [
    ...new Set(
      tags.map((t) => slug(t)).filter((t) => /^[a-z][a-z0-9-]*$/.test(t) && t.length <= 32),
    ),
  ])
  .transform((tags) => tags.slice(0, 8));

const ElementAnswerSchema = z.object({
  name: NameSchema,
  group: z
    .string()
    .optional()
    .transform(
      (g) =>
        slug(g ?? '')
          .slice(0, 40)
          .replace(/-+$/, '') || undefined,
    ),
  direction: z.enum(COMPOSITE_DIRECTIONS).optional(),
  roles: z.array(z.enum(COMPOSITE_ROLES)).min(1),
  tags: TagsSchema.default([]),
  views: z.array(z.enum(['side', 'topdown'])).optional(),
  ownTheme: z.boolean().optional(),
  flipX: z.boolean().optional(),
  confidence: z.number().min(0).max(1).default(0.5),
});

const CandidateAnswerSchema = ElementAnswerSchema.extend({ candidate: z.number().int() });
const ExtraAnswerSchema = ElementAnswerSchema.extend({
  cells: z.object({
    col: z.number().int().min(0),
    row: z.number().int().min(0),
    across: z.number().int().min(1),
    down: z.number().int().min(1),
  }),
});

export interface ParsedCompose {
  elements: CompositeElement[];
  /** Why each dropped element was dropped, for the log. */
  dropped: string[];
  notes?: string;
}

/**
 * Parses the model's text, element by element: an invalid element is dropped and noted, it does
 * not fail the whole answer. Throws only when the text is not a JSON object with `elements`.
 * `candidate` numbers must be among the ones shown, an `extra` block must stay inside the sheet,
 * be 6 x 6 tiles at most and cover no kept candidate nor another block.
 */
export function parseComposeAnswer(text: string, input: ComposeInput): ParsedCompose {
  const raw = extractJson(text) as Record<string, unknown> | null;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.elements)) {
    throw new Error('no "elements" list');
  }
  const extras = Array.isArray(raw.extra) ? raw.extra : [];
  const dropped: string[] = [];
  const byNumber = new Map(input.candidates.map((c) => [c.n, c]));
  const shown = new Set(input.shown);
  const used = new Set<number>();
  const taken = new Set<string>();
  const ids = new Set<string>();
  const elements: CompositeElement[] = [];
  const { cell, pitch } = input.grid;

  // A name already taken gets the direction (`green-car-left`), then a number.
  const idFor = (name: string, direction?: string) => {
    const base = (slug(name) || 'element').slice(0, 34).replace(/-+$/, '') || 'element';
    let id = base;
    if (ids.has(id) && direction) id = `${base}-${direction}`;
    const root = id;
    for (let n = 2; ids.has(id); n++) id = `${root}-${n}`;
    ids.add(id);
    return id;
  };
  const room = () => elements.length < COMPOSITE_MAX_ELEMENTS;
  // A picture looking left or away cannot be a hero (a game would draw it backwards): the model
  // is told so, the answer is corrected when it forgets (`compositeHeroFacing`, GB-140).
  const rolesOf = (a: z.infer<typeof ElementAnswerSchema>) => {
    const roles = [...new Set(a.roles)];
    if (compositeHeroFacing(effectiveDirection(a)) !== null) return roles;
    const kept = roles.filter((r) => r !== 'hero');
    return kept.length ? kept : (['decor'] as typeof roles);
  };
  const finish = (a: z.infer<typeof ElementAnswerSchema>, origin: 'candidate' | 'extra') => ({
    id: idFor(a.name.en, a.direction),
    name: a.name,
    ...(a.group ? { group: a.group } : {}),
    ...(a.direction ? { direction: a.direction } : {}),
    roles: rolesOf(a),
    tags: a.tags,
    ...(a.views?.length ? { views: [...new Set(a.views)] } : {}),
    ...(a.ownTheme ? { ownTheme: true } : {}),
    ...(a.flipX ? { flipX: true } : {}),
    confidence: a.confidence,
    origin,
  });

  for (const [i, item] of (raw.elements as unknown[]).entries()) {
    const parsed = CandidateAnswerSchema.safeParse(item);
    if (!parsed.success) {
      dropped.push(`element ${i}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
      continue;
    }
    const a = parsed.data;
    const cand = byNumber.get(a.candidate);
    if (!cand || !shown.has(a.candidate)) {
      dropped.push(`element ${i}: unknown candidate ${a.candidate}`);
      continue;
    }
    if (used.has(a.candidate)) {
      dropped.push(`element ${i}: candidate ${a.candidate} already used`);
      continue;
    }
    if (!room()) {
      dropped.push(`element ${i}: more than ${COMPOSITE_MAX_ELEMENTS} elements`);
      continue;
    }
    used.add(a.candidate);
    for (const [c, r] of cand.cells) taken.add(`${c},${r}`);
    elements.push({ ...finish(a, 'candidate'), parts: candidateParts(cand, input.grid) });
  }

  for (const [i, item] of extras.entries()) {
    const parsed = ExtraAnswerSchema.safeParse(item);
    if (!parsed.success) {
      dropped.push(`extra ${i}: ${parsed.error.issues[0]?.message ?? 'invalid'}`);
      continue;
    }
    const a = parsed.data;
    const { col, row, across, down } = a.cells;
    if (across * down < 2) {
      dropped.push(`extra ${i}: one tile is already a picture of the pack`);
      continue;
    }
    if (across > MAX_CANDIDATE_SIDE || down > MAX_CANDIDATE_SIDE) {
      dropped.push(`extra ${i}: more than ${MAX_CANDIDATE_SIDE} x ${MAX_CANDIDATE_SIDE} tiles`);
      continue;
    }
    if (col + across > input.cols || row + down > input.rows) {
      dropped.push(`extra ${i}: outside the sheet`);
      continue;
    }
    const block = gridParts(cell, pitch, col, row, across, down);
    const keys = Array.from({ length: down }, (_, r) =>
      Array.from({ length: across }, (_, c) => `${col + c},${row + r}`),
    ).flat();
    if (keys.some((k) => taken.has(k))) {
      dropped.push(`extra ${i}: covers a kept candidate or another block`);
      continue;
    }
    if (!room()) {
      dropped.push(`extra ${i}: more than ${COMPOSITE_MAX_ELEMENTS} elements`);
      continue;
    }
    for (const k of keys) taken.add(k);
    elements.push({ ...finish(a, 'extra'), parts: block });
  }

  const notes = typeof raw.notes === 'string' ? raw.notes.slice(0, 500) : undefined;
  return { elements, dropped, ...(notes ? { notes } : {}) };
}

// --- The job ------------------------------------------------------------------------------------

interface ResultEntry {
  checksum: string;
  promptVersion: string;
  model: string;
  at: string;
  status: 'ok' | 'no-candidates' | 'failed';
  attempts: number;
  nextAttemptAt?: string;
}

interface StateFile {
  version: 1;
  calls: { day: string; count: number };
  results: Record<string, ResultEntry>;
}

export type ComposeWait =
  'child-turn' | 'blocked' | 'quota' | 'daily-cap' | 'interval' | 'backoff' | 'off';

export type ComposeStep =
  | { kind: 'done' }
  | { kind: 'processed'; packId: string; outcome: 'ok' | 'no-candidates' | 'failed' | 'retry' }
  | { kind: 'wait'; ms: number; reason: ComposeWait; until?: Date };

export interface PackComposeOptions {
  assetsDir: string;
  stateDir: string;
  packs: PackIndexStore;
  runner: AgentRunner;
  guard: QuotaGuard;
  /** False: the job never starts (GB_PACK_COMPOSE=off or GB_PACK_VISION=off). */
  enabled?: boolean;
  model?: string;
  intervalMs?: number;
  dailyMax?: number;
  /** True while a child's AI turn is open: the job waits. */
  busy?: () => boolean;
  /** Waits for another reason; default: the vision pass is running (`vision-first`). */
  blocked?: () => string | null;
  promptVersion?: string;
  maxAttempts?: number;
  backoffMs?: number;
  timeoutMs?: number;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  logger?: { info(obj: unknown, msg?: string): void; warn(obj: unknown, msg?: string): void };
  /** Called once when the queue is empty after new descriptions were written; false = not now. */
  reindex?: (signal?: AbortSignal) => Promise<boolean | void>;
  /** Folder of the reviewed descriptions (they win; the agent leaves their packs alone). */
  curatedDir: string;
  /** Sheets to read; default: `COMPOSITE_SHEETS`. */
  sources?: readonly ComposeSource[];
}

export interface ComposeContext {
  only?: readonly string[];
  /** Also redo the packs that have a reviewed description or a valid cache. */
  force?: boolean;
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

export class PackComposeJob {
  private state: StateFile = { version: 1, calls: { day: '', count: 0 }, results: {} };
  private loaded = false;
  private controller: AbortController | null = null;
  private loop: Promise<void> | null = null;
  private wroteNew = false;
  private readonly version: string;
  private readonly gate: ModelCallGate;
  private readonly maxAttempts: number;
  private readonly backoffMs: number;
  private readonly now: () => number;
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>;
  private readonly sources: readonly ComposeSource[];

  constructor(private readonly o: PackComposeOptions) {
    this.version = o.promptVersion ?? composePromptVersion();
    this.maxAttempts = o.maxAttempts ?? 3;
    this.backoffMs = o.backoffMs ?? 5 * 60_000;
    this.now = o.now ?? Date.now;
    this.sleep = o.sleep ?? defaultSleep;
    this.sources = o.sources ?? defaultComposeSources();
    this.gate = new ModelCallGate({
      guard: o.guard,
      busy: o.busy,
      blocked: o.blocked ?? (() => (o.packs.vision.state === 'running' ? 'vision-first' : null)),
      intervalMs: o.intervalMs ?? 20_000,
      dailyMax: o.dailyMax ?? 20,
      now: this.now,
      getCalls: () => this.state.calls,
      setCalls: (calls) => (this.state.calls = calls),
    });
  }

  private get statePath(): string {
    return join(this.o.stateDir, 'pack-compose.json');
  }

  /** Where the description of a pack is written. */
  descriptionPath(packId: string): string {
    return join(this.o.assetsDir, '_composites', `${packId}.json`);
  }

  unavailableReason(): string | null {
    if (this.o.enabled === false) return 'disabled';
    const { runner } = this.o;
    if (!runner.complete || (runner.isAvailable && !runner.isAvailable())) return 'no-agent';
    return null;
  }

  start(): void {
    const reason = this.unavailableReason();
    if (reason) {
      this.o.packs.setComposeStatus({ state: 'off', done: 0, total: 0, reason });
      this.o.logger?.info({ reason }, 'pack compose job off');
      return;
    }
    if (this.loop) return;
    const controller = (this.controller = new AbortController());
    this.loop = this.run(controller.signal).catch((err: unknown) => {
      this.o.logger?.warn({ err }, 'pack compose job crashed');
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
      if (step.kind === 'done') await this.sleep(60_000, signal);
      else await this.sleep(Math.max(1000, step.ms), signal);
    }
  }

  /** Runs in the foreground until every candidate is settled (the CLI). */
  async runUntilDone(
    ctx: ComposeContext,
    onStep?: (step: ComposeStep) => void,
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
      const raw = (await readJson(this.statePath)) as Partial<StateFile>;
      if (raw && raw.version === 1 && raw.results && typeof raw.results === 'object') {
        this.state = {
          version: 1,
          calls: raw.calls ?? { day: '', count: 0 },
          results: raw.results,
        };
      }
    } catch {
      // No state yet, or unreadable: start empty.
    }
  }

  private readonly saveMutex = new KeyedMutex();

  private save(): Promise<void> {
    return this.saveMutex.run('state', async () => {
      try {
        await writeJson(this.statePath, this.state);
      } catch (err) {
        this.o.logger?.warn({ err }, 'cannot write the pack compose state');
      }
    });
  }

  /**
   * True when a reviewed description exists and was drawn on the installed sheet. A stale one is
   * ignored by the indexer, so the agent must take over (GB-100).
   */
  private curatedIsCurrent(packId: string, sheetFile: string): boolean {
    const file = join(this.o.curatedDir, `${packId}.json`);
    if (!existsSync(file)) return false;
    try {
      const parsed = CompositeFileSchema.safeParse(JSON.parse(readFileSync(file, 'utf8')));
      if (!parsed.success) return false;
      const sha = createHash('sha256').update(readFileSync(sheetFile)).digest('hex');
      return parsed.data.sheet.sha256 === sha;
    } catch {
      return false;
    }
  }

  /** The packs the job looks at: installed, with a checksum, not reviewed by hand (unless forced). */
  private candidates(
    packs: readonly PackEntry[],
    only?: readonly string[],
    force?: boolean,
  ): { pack: PackEntry; source: ComposeSource }[] {
    const out: { pack: PackEntry; source: ComposeSource }[] = [];
    for (const source of this.sources) {
      const pack = packs.find((p) => p.id === source.pack);
      if (!pack || !pack.checksum) continue;
      if (only?.length && !only.includes(pack.id)) continue;
      if (!existsSync(join(this.o.assetsDir, pack.id, source.sheet.path))) continue;
      if (
        !force &&
        this.curatedIsCurrent(pack.id, join(this.o.assetsDir, pack.id, source.sheet.path))
      )
        continue;
      out.push({ pack, source });
    }
    return out;
  }

  /** The state of a pack when it is still good: same pack, same prompt, nothing left to do. */
  private settled(pack: PackEntry): ResultEntry | null {
    const e = this.state.results[pack.id];
    if (!e || e.checksum !== pack.checksum || e.promptVersion !== this.version) return null;
    if (e.status === 'failed') return e.attempts >= this.maxAttempts ? e : null;
    if (e.status === 'ok' && !existsSync(this.descriptionPath(pack.id))) return null;
    return e;
  }

  private publish(total: number, done: number, status: Omit<PackVisionStatus, 'done' | 'total'>) {
    this.o.packs.setComposeStatus({ ...status, done, total });
  }

  private counts(list: readonly { pack: PackEntry }[]) {
    return { total: list.length, done: list.filter((c) => this.settled(c.pack)).length };
  }

  /** One unit of work; never throws for model or network problems. */
  async step(ctx: ComposeContext = {}, signal?: AbortSignal): Promise<ComposeStep> {
    await this.load();
    const reason = this.unavailableReason();
    if (reason) {
      this.o.packs.setComposeStatus({ state: 'off', done: 0, total: 0, reason });
      return { kind: 'wait', ms: 5 * 60_000, reason: 'off' };
    }
    const all = (await this.o.packs.namesIndex()).packs;
    const list = this.candidates(all, ctx.only, ctx.force);
    const now = this.now();
    let soonest: number | null = null;
    let next: { pack: PackEntry; source: ComposeSource } | null = null;
    for (const c of list) {
      if (ctx.force && ctx.seen && !ctx.seen.has(c.pack.id)) {
        next = c;
        break;
      }
      if (this.settled(c.pack) || ctx.seen?.has(c.pack.id)) continue;
      const e = this.state.results[c.pack.id];
      if (e?.status === 'failed' && e.nextAttemptAt && e.checksum === c.pack.checksum) {
        const at = Date.parse(e.nextAttemptAt);
        if (at > now) {
          soonest = soonest === null ? at : Math.min(soonest, at);
          continue;
        }
      }
      next = c;
      break;
    }
    const { total, done } = this.counts(list);
    if (!next) {
      if (soonest !== null) {
        this.publish(total, done, { state: 'running' });
        return { kind: 'wait', ms: soonest - now, reason: 'backoff' };
      }
      if (this.wroteNew && this.o.reindex) {
        try {
          if ((await this.o.reindex(signal)) !== false) this.wroteNew = false;
        } catch (err) {
          this.o.logger?.warn({ err }, 'pack compose: reindex failed');
          this.wroteNew = false;
        }
      }
      this.publish(total, done, { state: 'done' });
      return { kind: 'done' };
    }

    const wait = await this.gate.check(signal);
    if (wait) {
      this.publish(total, done, {
        state: wait.state,
        ...(wait.statusReason && { reason: wait.statusReason }),
        ...(wait.pausedUntil && { pausedUntil: wait.pausedUntil }),
      });
      return {
        kind: 'wait',
        ms: wait.ms,
        reason: wait.reason,
        ...(wait.until && { until: wait.until }),
      };
    }
    return this.compose(next.pack, next.source, list, ctx, signal);
  }

  private async compose(
    pack: PackEntry,
    source: ComposeSource,
    list: readonly { pack: PackEntry }[],
    ctx: ComposeContext,
    signal?: AbortSignal,
  ): Promise<ComposeStep> {
    const { runner, guard, logger } = this.o;
    ctx.seen?.add(pack.id);
    const model = this.o.model ?? 'default';
    const base = { checksum: pack.checksum, promptVersion: this.version, model };
    const store = async (entry: ResultEntry) => {
      this.state.results[pack.id] = entry;
      const { total, done } = this.counts(list);
      this.publish(total, done, { state: 'running' });
      await this.save();
    };
    const at = () => new Date(this.now()).toISOString();

    let input: ComposeInput | null = null;
    try {
      input = buildComposeInput(this.o.assetsDir, pack, source.sheet);
    } catch (err) {
      logger?.warn({ packId: pack.id, err }, 'pack compose: cannot read the sheet');
    }
    if (!input || input.candidates.length === 0) {
      logger?.info({ packId: pack.id }, 'pack compose: no candidate');
      await store({ ...base, at: at(), status: 'no-candidates', attempts: 0 });
      return { kind: 'processed', packId: pack.id, outcome: 'no-candidates' };
    }

    const startedAt = this.now();
    this.gate.recordCall();
    const timeout = AbortSignal.timeout(this.o.timeoutMs ?? 240_000);
    const result = await runner.complete!({
      system: SYSTEM,
      prompt: input.prompt,
      images: input.images.map((b) => ({
        mediaType: 'image/png' as const,
        data: b.toString('base64'),
      })),
      ...(this.o.model && { model: this.o.model }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      onSdkMessage: (m) => guard.ingestSdkMessage(m),
    });
    logger?.info(
      {
        event: 'ai_pack_compose',
        packId: pack.id,
        outcome: result.outcome,
        candidates: input.shown.length,
        images: input.images.length,
        durationMs: this.now() - startedAt,
        ...(result.usage && { usage: result.usage }),
        ...(result.detail && { detail: result.detail }),
      },
      `pack compose ${result.outcome}`,
    );

    if (result.outcome === 'rate_limited') {
      guard.reportRateLimitError(result.error ?? result.detail);
      ctx.seen?.delete(pack.id);
      await this.save();
      return { kind: 'processed', packId: pack.id, outcome: 'retry' };
    }
    if (result.outcome === 'aborted' && signal?.aborted) {
      ctx.seen?.delete(pack.id);
      return { kind: 'processed', packId: pack.id, outcome: 'retry' };
    }

    let parsed: ParsedCompose | null = null;
    let failure = result.detail ?? result.outcome;
    if (result.outcome === 'success') {
      try {
        parsed = parseComposeAnswer(result.text, input);
      } catch (err) {
        failure = `unusable answer: ${(err as Error).message.slice(0, 200)}`;
      }
    }
    if (parsed) {
      this.gate.recordSuccess();
      if (parsed.dropped.length) {
        logger?.warn(
          { packId: pack.id, dropped: parsed.dropped },
          'pack compose: elements dropped',
        );
      }
      const file: CompositeFile = {
        version: 1,
        pack: pack.id,
        source: 'agent',
        sheet: {
          path: input.sheetPath,
          cell: input.grid.cell,
          pitch: input.grid.pitch,
          ...(input.grid.keyColor ? { keyColor: input.grid.keyColor } : {}),
          sha256: input.sha256,
        },
        checksum: pack.checksum,
        promptVersion: this.version,
        model,
        at: at(),
        elements: parsed.elements,
        ...(parsed.notes ? { notes: parsed.notes } : {}),
      };
      try {
        const checked = CompositeFileSchema.safeParse(file);
        if (!checked.success) throw new Error(checked.error.issues[0]?.message ?? 'invalid file');
        await writeJson(this.descriptionPath(pack.id), file);
        this.wroteNew = true;
        await store({ ...base, at: at(), status: 'ok', attempts: 0 });
        return { kind: 'processed', packId: pack.id, outcome: 'ok' };
      } catch (err) {
        failure = `cannot write the description: ${(err as Error).message.slice(0, 200)}`;
      }
    }

    if (this.gate.recordFailure()) {
      logger?.warn({ pauseMs: this.gate.pauseMs }, 'pack compose: too many failures, pausing');
    }
    const prev = this.state.results[pack.id];
    const attempts =
      (prev && prev.checksum === pack.checksum && prev.promptVersion === this.version
        ? prev.attempts
        : 0) + 1;
    const exhausted = attempts >= this.maxAttempts;
    logger?.warn(
      { packId: pack.id, attempts, failure },
      exhausted ? 'pack compose gave up' : 'pack compose failed, will retry',
    );
    const delay = this.backoffMs * 2 ** (attempts - 1);
    await store({
      ...base,
      at: at(),
      status: 'failed',
      attempts,
      ...(!exhausted && { nextAttemptAt: new Date(this.now() + delay).toISOString() }),
    });
    return { kind: 'processed', packId: pack.id, outcome: exhausted ? 'failed' : 'retry' };
  }
}
