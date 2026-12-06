import fs from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import crypto from 'node:crypto';

// Honest, identifying user agent: we never impersonate a browser.
export const USER_AGENT =
  'game-builder-assets-tools/0.1 (+https://github.com/vemore/game-builder; CC0 asset setup)';

const ALLOWED_HOSTS = new Set(['opengameart.org', 'kenney.nl', 'www.kenney.nl', 'quaternius.com']);

export function assertAllowedUrl(url) {
  const u = new URL(url);
  if (u.protocol !== 'https:') throw new Error(`Only https is allowed: ${url}`);
  if (!ALLOWED_HOSTS.has(u.hostname)) throw new Error(`Host not allowed: ${u.hostname}`);
  return u;
}

const MAX_REDIRECTS = 5;

/**
 * fetch() that follows redirects by hand, re-checking the allowlist (https + known hosts) on every
 * hop so an allowed host cannot bounce us to another host or to plain http.
 */
export async function fetchChecked(url, init = {}) {
  let current = assertAllowedUrl(url).href;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current, { ...init, redirect: 'manual' });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      current = assertAllowedUrl(new URL(res.headers.get('location'), current).href).href;
      continue;
    }
    return res;
  }
  const e = new Error(`Too many redirects for ${url}`);
  e.fatal = true;
  throw e;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function withRetry(fn, { retries = 4, label = '' } = {}) {
  let last;
  for (let i = 0; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (e.fatal) throw e;
      if (i < retries) await sleep(1000 * 2 ** i);
    }
  }
  throw new Error(`${label} failed after retries: ${last?.message}`);
}

function statusError(res, url) {
  const e = new Error(`HTTP ${res.status} for ${url}`);
  // 4xx other than 408/429 will not get better by retrying.
  e.fatal = res.status >= 400 && res.status < 500 && ![408, 429].includes(res.status);
  return e;
}

export async function fetchText(url) {
  assertAllowedUrl(url);
  return withRetry(
    async () => {
      const res = await fetchChecked(url, { headers: { 'user-agent': USER_AGENT } });
      if (!res.ok) throw statusError(res, url);
      return res.text();
    },
    { label: url },
  );
}

export async function headSize(url) {
  assertAllowedUrl(url);
  return withRetry(
    async () => {
      const res = await fetchChecked(url, {
        method: 'HEAD',
        headers: { 'user-agent': USER_AGENT },
      });
      if (!res.ok) throw statusError(res, url);
      const n = Number(res.headers.get('content-length'));
      return Number.isFinite(n) && n > 0 ? n : null;
    },
    { label: url },
  );
}

/**
 * Download `url` to `dest`, resuming a `dest.part` file with a Range request.
 * Verifies the size against Content-Length. Returns { size, sha256 }.
 */
export async function downloadFile(url, dest, { onProgress } = {}) {
  assertAllowedUrl(url);
  const part = `${dest}.part`;
  return withRetry(
    async () => {
      let offset = fs.existsSync(part) ? fs.statSync(part).size : 0;
      const headers = { 'user-agent': USER_AGENT };
      if (offset > 0) headers.range = `bytes=${offset}-`;
      const res = await fetchChecked(url, { headers });
      if (res.status === 416) {
        // Part file is already complete or corrupt: start over.
        fs.rmSync(part, { force: true });
        throw new Error('range not satisfiable, restarting');
      }
      if (!res.ok) throw statusError(res, url);
      const resumed = res.status === 206;
      if (!resumed) offset = 0;
      const length = Number(res.headers.get('content-length'));
      const expected = Number.isFinite(length) && length > 0 ? offset + length : null;
      const out = fs.createWriteStream(part, { flags: resumed ? 'a' : 'w' });
      let got = offset;
      const body = Readable.fromWeb(res.body);
      body.on('data', (c) => {
        got += c.length;
        onProgress?.(got, expected);
      });
      await pipeline(body, out);
      if (expected !== null && got !== expected)
        throw new Error(`size mismatch: got ${got}, expected ${expected}`);
      fs.renameSync(part, dest);
      return { size: got, sha256: await sha256File(dest) };
    },
    { label: url },
  );
}

export function sha256File(file) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('data', (c) => h.update(c))
      .on('end', () => resolve(h.digest('hex')))
      .on('error', reject);
  });
}
