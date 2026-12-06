#!/usr/bin/env node
// Quota guard CLI (dependency-free) used by the dev workflow and as a reference
// implementation for packages/quota.
//
// Usage:
//   node tools/quota-guard.mjs check                 -> exit 0 (go) or 75 (pause)
//   node tools/quota-guard.mjs wait [--max-seconds N] -> blocks until go, or exits 75 after N seconds
//
// Usage sources, in order:
//   1. Subscription usage endpoint, with a token from env CLAUDE_CODE_OAUTH_TOKEN or
//      GB_QUOTA_TOKEN_FILE (plain-text token or Claude credentials JSON). Never logged.
//      Note: `claude setup-token` tokens lack the user:profile scope and get 403 here.
//   2. CLI probe (config "cliProbe", default true): a one-turn Haiku `claude -p` call in
//      stream-json mode, whose rate_limit_event carries `unifiedWindows` (five_hour/seven_day
//      utilization as fractions). Costs a tiny request per check.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = process.env.GB_QUOTA_CONFIG || join(ROOT, 'config', 'quota.json');
const STATE_PATH = process.env.GB_QUOTA_STATE || join(ROOT, 'data', 'state', 'quota-guard.json');
const EXIT_PAUSE = 75;

function loadConfig() {
  const defaults = {
    fiveHourMaxPercent: 50,
    weeklyReservePercentPerRemainingDay: 10,
    pollIntervalSeconds: 300,
    failOpenWhenUnknown: true,
    cliProbe: true,
  };
  try {
    return { ...defaults, ...JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) };
  } catch {
    return defaults;
  }
}

function readToken() {
  if (process.env.CLAUDE_CODE_OAUTH_TOKEN) return process.env.CLAUDE_CODE_OAUTH_TOKEN.trim();
  const file = process.env.GB_QUOTA_TOKEN_FILE;
  if (!file) return null;
  try {
    const raw = readFileSync(file, 'utf8').trim();
    if (raw.startsWith('{')) {
      const json = JSON.parse(raw);
      return json?.claudeAiOauth?.accessToken || json?.accessToken || null;
    }
    return raw || null;
  } catch {
    return null;
  }
}

async function fetchUsage(token) {
  const res = await fetch('https://api.anthropic.com/api/oauth/usage', {
    headers: { Authorization: `Bearer ${token}`, 'anthropic-beta': 'oauth-2025-04-20' },
  });
  if (!res.ok) throw new Error(`usage endpoint HTTP ${res.status}`);
  return res.json();
}

/** Runs a minimal `claude -p` turn and converts its rate_limit_event to the endpoint's shape. */
function probeWithCli(timeoutMs = 90_000) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      'claude',
      [
        '-p',
        'OK',
        '--model',
        'haiku',
        '--max-turns',
        '1',
        '--output-format',
        'stream-json',
        '--verbose',
      ],
      { cwd: tmpdir(), stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let buf = '';
    let found = null;
    const timer = setTimeout(() => child.kill('SIGTERM'), timeoutMs);
    child.stdout.on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'rate_limit_event' && msg.rate_limit_info?.unifiedWindows) {
            found = msg.rate_limit_info.unifiedWindows;
          }
        } catch {
          // Non-JSON line: ignore.
        }
      }
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', () => {
      clearTimeout(timer);
      if (!found) return reject(new Error('CLI probe returned no unifiedWindows'));
      const conv = (w) =>
        w && typeof w.utilization === 'number'
          ? {
              utilization: w.utilization <= 1 ? w.utilization * 100 : w.utilization,
              resets_at:
                typeof w.resetsAt === 'number' ? new Date(w.resetsAt * 1000).toISOString() : null,
            }
          : undefined;
      resolvePromise({
        five_hour: conv(found.five_hour),
        seven_day: conv(found.seven_day),
        source: 'cli-probe',
      });
    });
  });
}

/** Pure policy: returns {go, reason, resumeAt}. Exported logic mirrored in packages/quota. */
export function evaluate(usage, config, now = new Date()) {
  const five = usage?.five_hour;
  const week = usage?.seven_day;
  const blocks = [];
  if (
    five &&
    typeof five.utilization === 'number' &&
    five.utilization >= config.fiveHourMaxPercent
  ) {
    blocks.push({
      reason: `5h session at ${five.utilization}% (max ${config.fiveHourMaxPercent}%)`,
      resumeAt: five.resets_at,
    });
  }
  if (week && typeof week.utilization === 'number' && week.resets_at) {
    const daysLeft = Math.max(0, (new Date(week.resets_at) - now) / 86_400_000);
    const limit = 100 - config.weeklyReservePercentPerRemainingDay * daysLeft;
    if (week.utilization >= limit) {
      blocks.push({
        reason: `weekly at ${week.utilization}% (limit ${limit.toFixed(1)}% with ${daysLeft.toFixed(2)} days left)`,
        resumeAt: week.resets_at,
      });
    }
  }
  if (!blocks.length) return { go: true, reason: 'under limits' };
  // Weekly limit only relaxes over time, so the earliest re-check is the next poll; report latest hard reset.
  blocks.sort((a, b) => new Date(b.resumeAt) - new Date(a.resumeAt));
  return {
    go: false,
    reason: blocks.map((b) => b.reason).join('; '),
    resumeAt: blocks[0].resumeAt,
  };
}

async function checkOnce(config) {
  const errors = [];
  let usage = null;
  const token = readToken();
  if (token) {
    try {
      usage = await fetchUsage(token);
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (!usage && config.cliProbe) {
    try {
      usage = await probeWithCli();
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (!usage) {
    return {
      go: config.failOpenWhenUnknown,
      reason: `usage unavailable (${errors.join('; ') || 'no source configured'}); fail-open=${config.failOpenWhenUnknown}`,
      unknown: true,
    };
  }
  const decision = evaluate(usage, config);
  try {
    mkdirSync(dirname(STATE_PATH), { recursive: true });
    writeFileSync(
      STATE_PATH,
      JSON.stringify({ checkedAt: new Date().toISOString(), usage, decision }, null, 2),
    );
  } catch {
    // State file is best-effort.
  }
  return {
    ...decision,
    fiveHourPercent: usage.five_hour?.utilization,
    weeklyPercent: usage.seven_day?.utilization,
  };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [cmd = 'check', ...rest] = process.argv.slice(2);
  const config = loadConfig();
  const maxIdx = rest.indexOf('--max-seconds');
  const maxSeconds = maxIdx >= 0 ? Number(rest[maxIdx + 1]) : Infinity;

  if (cmd === 'check') {
    const d = await checkOnce(config);
    console.log(JSON.stringify(d));
    process.exit(d.go ? 0 : EXIT_PAUSE);
  }
  if (cmd === 'wait') {
    const deadline = Date.now() + maxSeconds * 1000;
    for (;;) {
      const d = await checkOnce(config);
      console.log(new Date().toISOString(), JSON.stringify(d));
      if (d.go) process.exit(0);
      const remaining = deadline - Date.now();
      if (remaining <= 0) process.exit(EXIT_PAUSE);
      await sleep(Math.min(config.pollIntervalSeconds * 1000, remaining));
    }
  }
  console.error('usage: quota-guard.mjs check | wait [--max-seconds N]');
  process.exit(2);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
