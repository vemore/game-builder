import { describe, expect, it } from 'vitest';
import { nextClockTime, parseResetFromError } from '../src';

const now = new Date('2026-12-06T12:00:00.000Z');

describe('parseResetFromError', () => {
  it('reads the epoch after the pipe in Claude Code usage-limit messages', () => {
    const epoch = Math.floor(now.getTime() / 1000) + 7200;
    const d = parseResetFromError(`Claude AI usage limit reached|${epoch}`, now);
    expect(d?.getTime()).toBe(epoch * 1000);
  });

  it('reads retry-after seconds from headers (plain object and Headers)', () => {
    const d = parseResetFromError({ message: '429', headers: { 'Retry-After': '120' } }, now);
    expect(d?.getTime()).toBe(now.getTime() + 120_000);
    const h = new Headers({ 'retry-after': '30' });
    expect(parseResetFromError({ headers: h }, now)?.getTime()).toBe(now.getTime() + 30_000);
  });

  it('reads the unified reset header (epoch seconds)', () => {
    const epoch = Math.floor(now.getTime() / 1000) + 600;
    const d = parseResetFromError(
      { headers: { 'anthropic-ratelimit-unified-reset': String(epoch) } },
      now,
    );
    expect(d?.getTime()).toBe(epoch * 1000);
  });

  it('reads ISO timestamps', () => {
    const d = parseResetFromError('Rate limit hit. Resets at 2026-12-06T15:30:00Z.', now);
    expect(d?.toISOString()).toBe('2026-12-06T15:30:00.000Z');
  });

  it('reads relative durations', () => {
    const d = parseResetFromError('Limit reached, try again in 2 hours 15 minutes', now);
    expect(d?.getTime()).toBe(now.getTime() + (2 * 60 + 15) * 60_000);
    expect(parseResetFromError('please retry in 90 seconds', now)?.getTime()).toBe(
      now.getTime() + 90_000,
    );
  });

  it('reads clock times with a time zone', () => {
    // 2026-12-06 12:00Z is 13:00 in Paris (UTC+1): the next 4pm Paris is 15:00Z the same day.
    const d = parseResetFromError("You've hit your limit · resets 4pm (Europe/Paris)", now);
    expect(d?.toISOString()).toBe('2026-12-06T15:00:00.000Z');
  });

  it('rolls over to the next day when the clock time has passed', () => {
    const d = parseResetFromError('resets 11am (Europe/Paris)', now);
    expect(d?.toISOString()).toBe('2026-12-07T10:00:00.000Z');
  });

  it('supports 24h and minutes', () => {
    expect(parseResetFromError('resets at 3:30 pm (UTC)', now)?.toISOString()).toBe(
      '2026-12-06T15:30:00.000Z',
    );
    expect(parseResetFromError('resets 16:30 (UTC)', now)?.toISOString()).toBe(
      '2026-12-06T16:30:00.000Z',
    );
  });

  it('reads SDK-style resetsAt (epoch seconds)', () => {
    const epoch = Math.floor(now.getTime() / 1000) + 60;
    expect(parseResetFromError({ resetsAt: epoch }, now)?.getTime()).toBe(epoch * 1000);
  });

  it('returns null for nothing usable or past dates', () => {
    expect(parseResetFromError('something went wrong', now)).toBeNull();
    expect(parseResetFromError(undefined, now)).toBeNull();
    expect(parseResetFromError('limit reached|1000000000', now)).toBeNull();
  });

  it('returns null for unknown time zones', () => {
    expect(nextClockTime(10, 0, 'Mars/Olympus', now)).toBeNull();
  });
});
