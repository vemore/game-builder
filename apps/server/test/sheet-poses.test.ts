import { PNG } from 'pngjs';
import { describe, expect, it, vi } from 'vitest';
import type { QuotaGuard } from '@game-builder/quota';
import type { AgentCompletionInput, AgentCompletionResult, AgentRunner } from '../src/agent/types';
import {
  contactSheet,
  createPoseLabeller,
  enlargeSheet,
  parsePoseAnswer,
  parseWalkAnswer,
} from '../src/assets/sheet-poses';
import type { ExtraRuns, PoseCrop } from '../src/assets/sprite-sheet';

const crop = (w: number, h: number, rgba = [200, 30, 30, 255]): PoseCrop => {
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set(rgba, i * 4);
  return { w, h, data };
};

const runs = (): ExtraRuns => ({
  walk: [crop(12, 16), crop(12, 16)],
  runs: [[crop(12, 16), crop(12, 18)], [crop(14, 12)], [crop(10, 20), crop(10, 20), crop(10, 20)]],
  sheet: PNG.sync.write(new PNG({ width: 8, height: 8 })),
});

describe('contactSheet', () => {
  it('lays the walk and each candidate on a numbered line, scaled up for small sprites', () => {
    const png = PNG.sync.read(contactSheet(runs()));
    // 4 lines (walk + 3 candidates), a margin, a label column and 3 poses at 3x on the widest.
    expect(png.width).toBeGreaterThan(60);
    expect(png.height).toBeGreaterThan(4 * 20);
    expect(png.width).toBeLessThan(400);
    // The poses are painted (a few red pixels), the rest is a checkerboard.
    let red = 0;
    for (let i = 0; i < png.width * png.height; i++) if (png.data[i * 4] === 200) red++;
    expect(red).toBeGreaterThan(500);
  });

  it('keeps big poses small enough for the model', () => {
    const big: ExtraRuns = { walk: [crop(500, 600)], runs: [[crop(500, 600), crop(480, 580)]] };
    const png = PNG.sync.read(contactSheet(big));
    expect(png.height).toBeLessThan(400);
    expect(png.width).toBeLessThan(500);
  });
});

describe('enlargeSheet (GB-078)', () => {
  const sheetOf = (w: number, h: number) => {
    const png = new PNG({ width: w, height: h });
    // One opaque pixel at (1, 2), the rest transparent.
    png.data.set([10, 200, 30, 255], (2 * w + 1) * 4);
    return PNG.sync.write(png);
  };

  it('enlarges a small sheet so that its pixel titles stay legible, pixel for pixel', () => {
    const big = PNG.sync.read(enlargeSheet(sheetOf(224, 320)));
    // 1000 / 320 = 3.1: three times bigger.
    expect([big.width, big.height]).toEqual([672, 960]);
    for (const [x, y] of [
      [3, 6],
      [5, 8],
    ] as const)
      expect(
        Array.from(big.data.subarray((y * big.width + x) * 4, (y * big.width + x) * 4 + 4)),
      ).toEqual([10, 200, 30, 255]);
    expect(big.data[(6 * big.width + 2) * 4 + 3]).toBe(0);
  });

  it('never goes beyond 4x, and leaves a big sheet or a broken file as it is', () => {
    expect(PNG.sync.read(enlargeSheet(sheetOf(40, 40))).width).toBe(160);
    const big = sheetOf(800, 600);
    expect(enlargeSheet(big)).toBe(big);
    const broken = Buffer.from('not a png');
    expect(enlargeSheet(broken)).toBe(broken);
  });
});

describe('parsePoseAnswer', () => {
  it('turns row numbers (1 and more) into run indexes', () => {
    expect(parsePoseAnswer('{"jump": 2, "hurt": 3}', 3)).toEqual({
      walk: null,
      jump: { run: 1 },
      hurt: { run: 2 },
    });
    expect(parsePoseAnswer('Voici : {"jump": "1", "hurt": null} merci', 3)).toEqual({
      walk: null,
      jump: { run: 0 },
      hurt: null,
    });
  });

  it('ignores row 0 (the walk), unknown rows and the same row used twice', () => {
    expect(parsePoseAnswer('{"jump": 0, "hurt": 9}', 3)).toEqual({
      walk: null,
      jump: null,
      hurt: null,
    });
    expect(parsePoseAnswer('{"jump": 2, "hurt": 2}', 3)).toEqual({
      walk: null,
      jump: { run: 1 },
      hurt: null,
    });
    expect(parsePoseAnswer('{"jump": 1.5}', 3)).toEqual({ walk: null, jump: null, hurt: null });
  });

  it('reads the line that is the hero walk (GB-045), which no other pose can reuse', () => {
    expect(parsePoseAnswer('{"walk": 2, "jump": 2, "hurt": 1}', 3)).toEqual({
      walk: { run: 1 },
      jump: null,
      hurt: { run: 0 },
    });
    expect(parsePoseAnswer('{"walk": 0}', 3).walk).toBeNull();
  });

  it('throws on text that holds no JSON', () => {
    expect(() => parsePoseAnswer('je ne sais pas', 3)).toThrow();
  });
});

describe('parseWalkAnswer (GB-078)', () => {
  it('accepts a real part of the line only', () => {
    expect(parseWalkAnswer('{"from": 2, "to": 4}', 4).walkRange).toEqual({ from: 1, to: 3 });
    for (const text of [
      '{"from": null, "to": null}',
      '{"from": 1, "to": 4}',
      '{"from": 3, "to": 3}',
      '{"from": 0, "to": 2}',
      '{"from": 2, "to": 9}',
      '{}',
    ]) {
      expect(parseWalkAnswer(text, 4).walkRange, text).toBeUndefined();
    }
  });
});

describe('createPoseLabeller', () => {
  const guardOf = (go = true) =>
    ({
      check: vi.fn(async () => ({ go, reason: go ? undefined : 'paused' })),
      ingestSdkMessage: vi.fn(),
      reportRateLimitError: vi.fn(),
    }) as unknown as QuotaGuard & {
      check: ReturnType<typeof vi.fn>;
      reportRateLimitError: ReturnType<typeof vi.fn>;
    };
  const runnerOf = (
    answer: Partial<AgentCompletionResult> | (() => Promise<AgentCompletionResult>),
    available = true,
  ) => {
    const complete = vi.fn(async (input: AgentCompletionInput) => {
      void input;
      if (typeof answer === 'function') return answer();
      return {
        outcome: 'success',
        text: '{"jump": 1, "hurt": 3}',
        ...answer,
      } as AgentCompletionResult;
    });
    const runner = {
      run: vi.fn(),
      complete,
      isAvailable: () => available,
    } as unknown as AgentRunner;
    return { runner, complete };
  };

  it('sends the contact sheet and the original sheet, and returns the rows named', async () => {
    const guard = guardOf();
    const { runner, complete } = runnerOf({});
    const answer = await createPoseLabeller({ runner, guard })(runs());
    expect(answer).toEqual({ walk: null, jump: { run: 0 }, hurt: { run: 2 } });
    const input = complete.mock.calls[0]![0];
    expect(input.images).toHaveLength(2);
    expect(input.images![0]!.mediaType).toBe('image/png');
    // The original sheet is sent enlarged, or the model cannot read its titles (GB-078).
    expect(PNG.sync.read(Buffer.from(input.images![1]!.data, 'base64')).width).toBe(32);
    expect(input.prompt).toContain('{"walk"');
    expect(input.prompt).toContain('3'); // the number of rows
  });

  it('shows the original sheet even without other rows, to keep the walking poses (GB-078)', async () => {
    const line = [crop(12, 16), crop(12, 16), crop(12, 16), crop(12, 16)];
    const { runner, complete } = runnerOf({ text: '{"from": 3, "to": 4}' });
    const label = createPoseLabeller({ runner, guard: guardOf() });
    const answer = await label({ walk: line, runs: [], sheet: runs().sheet! });
    expect(answer).toEqual({ walk: null, jump: null, hurt: null, walkRange: { from: 2, to: 3 } });
    expect(complete.mock.calls[0]![0].images).toHaveLength(2);
    expect(complete.mock.calls[0]![0].prompt).toContain('{"from"');
  });

  it('asks nothing when there is no other row and no sheet, no agent, a busy child or a paused guard', async () => {
    const { runner, complete } = runnerOf({});
    const label = createPoseLabeller({ runner, guard: guardOf() });
    expect(await label({ walk: runs().walk, runs: [] })).toBeNull();
    expect(
      await createPoseLabeller({ runner: runnerOf({}, false).runner, guard: guardOf() })(runs()),
    ).toBeNull();
    expect(
      await createPoseLabeller({ runner, guard: guardOf(), busy: () => true })(runs()),
    ).toBeNull();
    expect(await createPoseLabeller({ runner, guard: guardOf(false) })(runs())).toBeNull();
    expect(complete).not.toHaveBeenCalled();
  });

  it('answers null on a rate limit (and tells the guard), an error, or an unusable text', async () => {
    const guard = guardOf();
    const limited = runnerOf({ outcome: 'rate_limited', text: '' });
    expect(await createPoseLabeller({ runner: limited.runner, guard })(runs())).toBeNull();
    expect(guard.reportRateLimitError).toHaveBeenCalled();
    const failed = runnerOf({ outcome: 'error', text: '' });
    expect(
      await createPoseLabeller({ runner: failed.runner, guard: guardOf() })(runs()),
    ).toBeNull();
    const garbage = runnerOf({ text: 'aucune idée' });
    expect(
      await createPoseLabeller({ runner: garbage.runner, guard: guardOf() })(runs()),
    ).toBeNull();
    const boom = runnerOf(() => Promise.reject(new Error('network')));
    expect(await createPoseLabeller({ runner: boom.runner, guard: guardOf() })(runs())).toBeNull();
  });
});
