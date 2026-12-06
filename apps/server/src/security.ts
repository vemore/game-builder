import { isIP } from 'node:net';
import type { FastifyInstance } from 'fastify';
import { HttpError } from './errors';

/**
 * Request-level protection for an unauthenticated, LAN-only server:
 *  - the Host header must be localhost, an IP address, or a name listed in GB_ALLOWED_HOSTS
 *    (blocks DNS rebinding, where a hostile page makes the browser talk to us under its own name);
 *  - state-changing requests must come from the app itself (Sec-Fetch-Site / Origin check), so a
 *    page on another site cannot trigger deletes, restores or chat requests (CSRF);
 *  - responses cannot be framed by other sites.
 */

/** Hostname part of a Host header value (handles [::1]:8098, example:8098). */
export function hostnameOf(host: string): string {
  const h = host.trim().toLowerCase();
  if (h.startsWith('[')) return h.slice(1, h.indexOf(']'));
  const colon = h.lastIndexOf(':');
  return colon > -1 && h.indexOf(':') === colon ? h.slice(0, colon) : h;
}

export function isAllowedHostname(hostname: string, extra: readonly string[]): boolean {
  if (!hostname) return false;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return true;
  if (isIP(hostname)) return true;
  return extra.includes(hostname);
}

export function parseAllowedHosts(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((h) => hostnameOf(h))
    .filter(Boolean);
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function registerSecurity(app: FastifyInstance, allowedHosts: readonly string[]): void {
  app.addHook('onRequest', async (req) => {
    const host = req.headers.host;
    if (!host || !isAllowedHostname(hostnameOf(host), allowedHosts)) {
      throw new HttpError('invalid_request', 'host not allowed', { status: 403 });
    }
    if (SAFE_METHODS.has(req.method)) return;
    const site = req.headers['sec-fetch-site'];
    if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') {
      throw new HttpError('invalid_request', 'cross-site request refused', { status: 403 });
    }
    const origin = req.headers.origin;
    if (typeof origin === 'string') {
      let originHost = '';
      try {
        originHost = new URL(origin).hostname;
      } catch {
        // "null" or malformed origin
      }
      if (!isAllowedHostname(hostnameOf(originHost), allowedHosts)) {
        throw new HttpError('invalid_request', 'cross-site request refused', { status: 403 });
      }
    }
  });

  app.addHook('onSend', async (_req, reply, payload) => {
    reply.header('X-Frame-Options', 'SAMEORIGIN');
    if (!reply.hasHeader('Content-Security-Policy')) {
      reply.header('Content-Security-Policy', "frame-ancestors 'self'");
    }
    return payload;
  });
}
