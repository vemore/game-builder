/**
 * Extract the moment a rate limit resets from an error (SDK / CLI / HTTP 429).
 *
 * Recognised shapes, in order:
 *  1. HTTP headers: `retry-after` (seconds or HTTP date), `anthropic-ratelimit-unified-reset`
 *     (epoch seconds), `anthropic-ratelimit-*-reset` (ISO date);
 *  2. Claude Code message "Claude AI usage limit reached|1760000000" (epoch seconds after '|');
 *  3. ISO 8601 timestamps in the text;
 *  4. Relative durations: "try again in 2 hours 15 minutes", "retry in 90 seconds";
 *  5. Clock times: "resets 4pm (Europe/Paris)", "resets at 3:30 pm", "resets 16:30".
 * Returns null when nothing usable is found, or when the date is not in the future.
 */

export interface ErrorLike {
  message?: string;
  /** Plain object or Headers-like (`get(name)`). */
  headers?: unknown;
  /** SDK-style epoch seconds. */
  resetsAt?: number;
}

export function parseResetFromError(input: unknown, now: Date = new Date()): Date | null {
  const candidates: (Date | null)[] = [];
  const err = toErrorLike(input);

  if (typeof err.resetsAt === 'number') candidates.push(fromEpoch(err.resetsAt));
  candidates.push(fromHeaders(err.headers, now));
  if (err.message) candidates.push(fromText(err.message, now));

  for (const c of candidates) {
    if (c && Number.isFinite(c.getTime()) && c.getTime() > now.getTime()) return c;
  }
  return null;
}

function toErrorLike(input: unknown): ErrorLike {
  if (typeof input === 'string') return { message: input };
  if (input && typeof input === 'object') {
    const o = input as Record<string, unknown>;
    const nested =
      o.error && typeof o.error === 'object' ? (o.error as Record<string, unknown>) : null;
    return {
      message:
        typeof o.message === 'string'
          ? o.message
          : nested && typeof nested.message === 'string'
            ? nested.message
            : undefined,
      headers: o.headers,
      resetsAt: typeof o.resetsAt === 'number' ? o.resetsAt : undefined,
    };
  }
  return {};
}

function header(headers: unknown, name: string): string | null {
  if (!headers || typeof headers !== 'object') return null;
  const h = headers as { get?: (n: string) => string | null } & Record<string, unknown>;
  if (typeof h.get === 'function') return h.get(name) ?? null;
  for (const [k, v] of Object.entries(h)) {
    if (k.toLowerCase() === name && (typeof v === 'string' || typeof v === 'number'))
      return String(v);
  }
  return null;
}

function fromEpoch(value: number): Date {
  // Seconds (10 digits) vs milliseconds (13 digits).
  return new Date(value < 1e11 ? value * 1000 : value);
}

function fromHeaders(headers: unknown, now: Date): Date | null {
  const retryAfter = header(headers, 'retry-after');
  if (retryAfter) {
    if (/^\d+(\.\d+)?$/.test(retryAfter.trim())) {
      return new Date(now.getTime() + Number(retryAfter) * 1000);
    }
    const d = new Date(retryAfter);
    if (!Number.isNaN(d.getTime())) return d;
  }
  const unified = header(headers, 'anthropic-ratelimit-unified-reset');
  if (unified && /^\d+$/.test(unified.trim())) return fromEpoch(Number(unified));
  for (const name of [
    'anthropic-ratelimit-requests-reset',
    'anthropic-ratelimit-tokens-reset',
    'anthropic-ratelimit-input-tokens-reset',
    'anthropic-ratelimit-output-tokens-reset',
  ]) {
    const v = header(headers, name);
    if (v) {
      const d = new Date(v);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }
  return null;
}

const UNIT_MS: Record<string, number> = {
  s: 1000,
  sec: 1000,
  second: 1000,
  m: 60_000,
  min: 60_000,
  minute: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hour: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
};

function fromText(text: string, now: Date): Date | null {
  // 2. "usage limit reached|1760000000"
  const pipe = /limit[^|]*\|\s*(\d{10,13})\b/i.exec(text);
  if (pipe) return fromEpoch(Number(pipe[1]));

  // 3. ISO 8601
  const iso = /\b(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)/.exec(
    text,
  );
  if (iso) {
    const d = new Date(iso[1] as string);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // 4. Relative duration
  const rel =
    /\b(?:try again|retry|resets?|available again)\s+in\s+((?:\d+(?:\.\d+)?\s*[a-z]+(?:\s*,?\s*(?:and\s+)?)?)+)/i.exec(
      text,
    );
  if (rel) {
    let total = 0;
    for (const m of (rel[1] as string).matchAll(/(\d+(?:\.\d+)?)\s*([a-z]+)/gi)) {
      const unit = (m[2] as string).toLowerCase().replace(/s$/, '');
      const ms = UNIT_MS[unit];
      if (ms) total += Number(m[1]) * ms;
    }
    if (total > 0) return new Date(now.getTime() + total);
  }

  // 5. Clock time, optional "(Time/Zone)"
  const clock =
    /\bresets?\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?(?:\s*\(([A-Za-z_]+\/[A-Za-z_\-+0-9/]+|UTC)\))?/i.exec(
      text,
    );
  if (clock) {
    let hour = Number(clock[1]);
    const minute = clock[2] ? Number(clock[2]) : 0;
    const meridiem = clock[3]?.toLowerCase();
    if (meridiem === 'pm' && hour < 12) hour += 12;
    if (meridiem === 'am' && hour === 12) hour = 0;
    if (hour > 23 || minute > 59) return null;
    return nextClockTime(hour, minute, clock[4], now);
  }
  return null;
}

/** Next occurrence (strictly after `now`) of hour:minute in `timeZone` (default: system zone). */
export function nextClockTime(
  hour: number,
  minute: number,
  timeZone: string | undefined,
  now: Date,
): Date | null {
  try {
    for (let addDays = 0; addDays <= 2; addDays++) {
      const probe = new Date(now.getTime() + addDays * 86_400_000);
      const { year, month, day } = zonedParts(probe, timeZone);
      const candidate = zonedTimeToDate(year, month, day, hour, minute, timeZone);
      if (candidate.getTime() > now.getTime()) return candidate;
    }
  } catch {
    return null; // unknown time zone
  }
  return null;
}

function zonedParts(date: Date, timeZone: string | undefined) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, Number(x.value)]));
  return {
    year: p.year as number,
    month: p.month as number,
    day: p.day as number,
    hour: p.hour as number,
    minute: p.minute as number,
    second: p.second as number,
  };
}

/** Convert a wall-clock time in `timeZone` to an absolute Date (handles DST offsets). */
function zonedTimeToDate(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string | undefined,
): Date {
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  // First guess, then correct by the zone offset observed at that instant (twice, for DST edges).
  let guess = asUtc;
  for (let i = 0; i < 2; i++) {
    const z = zonedParts(new Date(guess), timeZone);
    const shown = Date.UTC(z.year, z.month - 1, z.day, z.hour, z.minute, z.second);
    guess += asUtc - shown;
  }
  return new Date(guess);
}
