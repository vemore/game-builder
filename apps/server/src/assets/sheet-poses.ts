import { PNG } from 'pngjs';
import type { QuotaGuard } from '@game-builder/quota';
import type { AgentRunner } from '../agent/types';
import { renderPrompt } from '../agent/prompts';
import { extractJson } from '../idea/idea-service';
import type { ExtraRuns, PoseRef, WalkRange } from './sprite-sheet';

/**
 * Names the jump and hurt poses of a sprite sheet (GB-013). A sheet downloaded online holds
 * several rows of poses (walk, jump, attack, hurt, death...) with no machine-readable label, and
 * the shapes alone do not tell a jump from a punch. So the server lays the rows out on a numbered
 * contact sheet and asks the model which row is which: one small call at download time, never
 * while searching, refused while the quota guard pauses the AI. Without an answer the hero
 * simply has no jump or hurt picture, as before.
 */

export interface PoseAnswer {
  /** The line that is the hero's walk, when line 0 is not (GB-045). */
  walk: PoseRef | null;
  jump: PoseRef | null;
  hurt: PoseRef | null;
  /** The part of line 0 that is the walk, asked when the sheet has no other row (GB-078). */
  walkRange?: WalkRange;
}

/** `null` when the AI could not be asked or its answer was unusable. */
export type PoseLabeller = (runs: ExtraRuns, signal?: AbortSignal) => Promise<PoseAnswer | null>;

const SYSTEM =
  'You look at the poses of a video game character. Answer only with the JSON object requested, no other text.';

// 3 x 5 pixel digits, row after row.
const DIGITS = [
  '111101101101111',
  '010110010010111',
  '111001111100111',
  '111001111001111',
  '101101111001001',
  '111100111001111',
  '111100111101111',
  '111001001001001',
  '111101111101111',
  '111101111001111',
];
const CHECKER_A = [200, 200, 205];
const CHECKER_B = [224, 224, 228];
/** Digits are drawn this many times bigger than their 3 x 5 pixels. */
const DIGIT_SCALE = 4;
const MARGIN = 6;
const LABEL_WIDTH = 2 * 3 * DIGIT_SCALE + DIGIT_SCALE + 2 * MARGIN;
/** No pose is drawn bigger than this, so the picture stays small for the model. */
const MAX_POSE_SIDE = 96;
const MIN_POSE_SIDE = 40;

interface Painted {
  w: number;
  h: number;
  data: Uint8Array;
}

/** Nearest-neighbour scale factor that makes a small sprite readable (up to 4x) or a big one fit. */
function factorFor(side: number): number {
  if (side > MAX_POSE_SIDE) return MAX_POSE_SIDE / side;
  return Math.max(1, Math.min(4, Math.floor(MIN_POSE_SIDE / side) || 1));
}

/**
 * The contact sheet: one line per run of poses, numbered from 0 (the walk, shown as a reference)
 * then 1, 2, 3... for the candidates, poses left to right in play order, on a light checkerboard.
 */
export function contactSheet(runs: ExtraRuns): Buffer {
  const all = [runs.walk, ...runs.runs].map((crops) => crops.slice(0, 8));
  // One scale for the whole sheet, so that the poses keep their relative size.
  const f = factorFor(Math.max(...all.flat().map((c) => Math.max(c.w, c.h))));
  const lines: Painted[][] = all.map((crops) =>
    crops.map((c) => {
      const w = Math.max(1, Math.round(c.w * f));
      const h = Math.max(1, Math.round(c.h * f));
      const data = new Uint8Array(w * h * 4);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const sx = Math.min(c.w - 1, Math.floor(x / f));
          const sy = Math.min(c.h - 1, Math.floor(y / f));
          data.set(c.data.subarray((sy * c.w + sx) * 4, (sy * c.w + sx) * 4 + 4), (y * w + x) * 4);
        }
      }
      return { w, h, data };
    }),
  );
  const lineHeights = lines.map((l) => Math.max(5 * DIGIT_SCALE, ...l.map((p) => p.h)));
  const width = Math.max(
    LABEL_WIDTH + MARGIN,
    ...lines.map((l) => LABEL_WIDTH + l.reduce((s, p) => s + p.w + MARGIN, 0)),
  );
  const height = lineHeights.reduce((s, h) => s + h + MARGIN, MARGIN);
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = ((x >> 3) + (y >> 3)) % 2 === 0 ? CHECKER_A : CHECKER_B;
      png.data.set([c[0]!, c[1]!, c[2]!, 255], (y * width + x) * 4);
    }
  }
  const put = (x: number, y: number, r: number, g: number, b: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    png.data.set([r, g, b, 255], (y * width + x) * 4);
  };
  let top = MARGIN;
  lines.forEach((line, index) => {
    const lh = lineHeights[index]!;
    // Number of the line.
    String(index)
      .split('')
      .forEach((ch, k) => {
        const glyph = DIGITS[Number(ch)]!;
        for (let gy = 0; gy < 5; gy++) {
          for (let gx = 0; gx < 3; gx++) {
            if (glyph[gy * 3 + gx] !== '1') continue;
            for (let dy = 0; dy < DIGIT_SCALE; dy++) {
              for (let dx = 0; dx < DIGIT_SCALE; dx++) {
                put(
                  MARGIN + k * 4 * DIGIT_SCALE + gx * DIGIT_SCALE + dx,
                  top + Math.floor((lh - 5 * DIGIT_SCALE) / 2) + gy * DIGIT_SCALE + dy,
                  20,
                  20,
                  120,
                );
              }
            }
          }
        }
      });
    // Poses, bottom aligned.
    let left = LABEL_WIDTH;
    for (const pose of line) {
      for (let y = 0; y < pose.h; y++) {
        for (let x = 0; x < pose.w; x++) {
          const i = (y * pose.w + x) * 4;
          const a = pose.data[i + 3]!;
          if (a < 16) continue;
          put(left + x, top + lh - pose.h + y, pose.data[i]!, pose.data[i + 1]!, pose.data[i + 2]!);
        }
      }
      left += pose.w + MARGIN;
    }
    top += lh + MARGIN;
  });
  return PNG.sync.write(png);
}

/** The original sheet is enlarged up to this side, so that its small pixel-font titles can be read. */
const SHEET_SHOWN_SIDE = 1000;

/**
 * The original sheet for the model: nearest-neighbour enlarged (up to 4x) so that its titles, often
 * drawn in a 5 x 7 pixel font, stay legible once the picture is downscaled by the vision input
 * (GB-078). A sheet that is already big is sent as it is.
 */
export function enlargeSheet(sheet: Buffer): Buffer {
  let src: PNG;
  try {
    src = PNG.sync.read(sheet);
  } catch {
    return sheet;
  }
  const f = Math.min(4, Math.floor(SHEET_SHOWN_SIDE / Math.max(src.width, src.height)));
  if (f < 2) return sheet;
  const out = new PNG({ width: src.width * f, height: src.height * f });
  for (let y = 0; y < out.height; y++) {
    for (let x = 0; x < out.width; x++) {
      const i = (Math.floor(y / f) * src.width + Math.floor(x / f)) * 4;
      out.data.set(src.data.subarray(i, i + 4), (y * out.width + x) * 4);
    }
  }
  return PNG.sync.write(out);
}

/** Parses the model's answer: row numbers that exist (1 and more), anything else is null. */
export function parsePoseAnswer(text: string, runCount: number): PoseAnswer {
  const raw = extractJson(text) as Record<string, unknown>;
  const ref = (value: unknown): PoseRef | null => {
    const n = typeof value === 'number' ? value : Number(value);
    return Number.isInteger(n) && n >= 1 && n <= runCount ? { run: n - 1 } : null;
  };
  // One row cannot have two roles: the walk first, then the jump, then the hurt pose.
  const taken = new Set<number>();
  const once = (value: unknown): PoseRef | null => {
    const r = ref(value);
    if (!r || taken.has(r.run)) return null;
    taken.add(r.run);
    return r;
  };
  const walk = once(raw.walk);
  const jump = once(raw.jump);
  const hurt = once(raw.hurt);
  return { walk, jump, hurt };
}

/**
 * Parses the answer about a sheet with a single line of poses (GB-078): `from` and `to` are pose
 * numbers counted from 1. Anything but a real part of the line (two poses or more) is ignored.
 */
export function parseWalkAnswer(text: string, poseCount: number): PoseAnswer {
  const raw = extractJson(text) as Record<string, unknown>;
  const none: PoseAnswer = { walk: null, jump: null, hurt: null };
  const { from, to } = raw;
  if (typeof from !== 'number' || typeof to !== 'number') return none;
  if (!Number.isInteger(from) || !Number.isInteger(to)) return none;
  if (from < 1 || to > poseCount || to <= from || to - from + 1 === poseCount) return none;
  return { ...none, walkRange: { from: from - 1, to: to - 1 } };
}

export interface PoseLabellerOptions {
  runner: AgentRunner;
  guard: QuotaGuard;
  /** Model for this call (defaults to the runner's). */
  model?: string;
  /** True while a child's AI turn runs: the sheet is then left unlabelled (the child comes first). */
  busy?: () => boolean;
  timeoutMs?: number;
  logger?: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
}

/** The labeller used by the server (a no-op returning null when the AI cannot be used). */
export function createPoseLabeller(o: PoseLabellerOptions): PoseLabeller {
  return async (runs, outer) => {
    const { runner, guard, logger } = o;
    // No other row: only the titles of the original sheet can still tell something (GB-078).
    const lineOnly = runs.runs.length === 0;
    if (lineOnly && !runs.sheet) return null;
    if (!runner.complete || (runner.isAvailable && !runner.isAvailable())) return null;
    if (o.busy?.()) return null;
    const signal = outer
      ? AbortSignal.any([outer, AbortSignal.timeout(o.timeoutMs ?? 60_000)])
      : AbortSignal.timeout(o.timeoutMs ?? 60_000);
    try {
      const decision = await guard.check(signal);
      if (!decision.go) return null;
      const images = [
        { mediaType: 'image/png' as const, data: contactSheet(runs).toString('base64') },
      ];
      if (runs.sheet)
        images.push({
          mediaType: 'image/png',
          data: enlargeSheet(runs.sheet).toString('base64'),
        });
      const startedAt = Date.now();
      const result = await runner.complete({
        system: SYSTEM,
        prompt: lineOnly
          ? renderPrompt('sheet-walk', 'fr', { poses: runs.walk.length })
          : renderPrompt('sheet-poses', 'fr', {
              rows: runs.runs.length,
              sheetNote: runs.sheet
                ? "La deuxième image est la planche d'origine."
                : "La planche d'origine n'est pas jointe.",
            }),
        images,
        ...(o.model && { model: o.model }),
        signal,
        onSdkMessage: (m) => guard.ingestSdkMessage(m),
      });
      logger?.info(
        {
          event: 'ai_sheet_poses',
          outcome: result.outcome,
          rows: runs.runs.length,
          // What the model said, to understand a wrong pick (a few hundred characters at most).
          answer: result.text.slice(-400),
          durationMs: Date.now() - startedAt,
          ...(result.usage && { usage: result.usage }),
        },
        `ai sheet poses ${result.outcome}`,
      );
      if (result.outcome === 'rate_limited') {
        guard.reportRateLimitError(result.error ?? result.detail);
        return null;
      }
      if (result.outcome !== 'success') return null;
      return lineOnly
        ? parseWalkAnswer(result.text, runs.walk.length)
        : parsePoseAnswer(result.text, runs.runs.length);
    } catch (err) {
      logger?.warn({ err }, 'sheet poses: no answer');
      return null;
    }
  };
}
