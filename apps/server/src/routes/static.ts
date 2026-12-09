import { createReadStream, existsSync, statSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { ProjectIdSchema } from '@game-builder/shared';
import type { ServerConfig } from '../config';
import { HttpError } from '../errors';
import { isInside } from '../util/fs';
import { buildVendorMap } from './vendor';

/** Recommended CSP for game files (docs/CONTRACTS.md, section A). */
export const GAME_CSP = [
  // Header-level sandbox: a game opened directly in a tab also gets an opaque origin, so it can
  // never call the studio API. Same flags as the iframe in GameFrame.tsx.
  'sandbox allow-scripts allow-pointer-lock',
  "frame-ancestors 'self'",
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

/** Headers for files loaded by the sandboxed (opaque-origin) game iframe. */
function crossOrigin(reply: FastifyReply): FastifyReply {
  return reply
    .header('Access-Control-Allow-Origin', '*')
    .header('Cross-Origin-Resource-Policy', 'cross-origin')
    .header('X-Content-Type-Options', 'nosniff');
}

/** True when the Accept-Encoding header lists gzip (not refused with q=0). */
function acceptsGzip(header: string | undefined): boolean {
  return (header ?? '')
    .split(',')
    .some((part) => /^\s*(gzip|\*)\s*(;\s*q=(?!0(\.0+)?\s*$)[\d.]+\s*)?$/i.test(part));
}

/** Library files (CC0 packs, vendor libs) never run as documents of the app origin. */
const LIBRARY_CSP = "sandbox; frame-ancestors 'self'";

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg']);

/** Normalise a wildcard path: no leading slash, no "..", no dot-files, no backslashes. */
function safeRel(raw: string | undefined, fallback = ''): string | null {
  let rel = decodeURIComponentSafe(raw ?? '') ?? null;
  if (rel === null) return null;
  rel = rel.replace(/^\/+/, '');
  if (!rel || rel.endsWith('/')) rel += fallback;
  if (!rel) return null;
  const parts = rel.split('/');
  if (
    rel.includes('\\') ||
    rel.includes('\0') ||
    parts.some((p) => p === '..' || p.startsWith('.'))
  )
    return null;
  return rel;
}

function decodeURIComponentSafe(s: string): string | null {
  // Fastify already decodes params; this only guards against stray encoded separators.
  return /%2f|%5c|%00/i.test(s) ? null : s;
}

/**
 * Non-API routes: game files (/games/:id/*), vendor libraries (/vendor/*), the shared asset
 * library (/assets/*), template thumbnails (/templates/:id/:file) and the SPA (history fallback,
 * including the /play/:id player route).
 */
export async function registerStaticRoutes(
  app: FastifyInstance,
  config: ServerConfig,
): Promise<void> {
  const vendor = buildVendorMap(config.rootDir, config.templatesDir, { testHook: config.testHook });

  // ----- /games/:id/* : working tree of the project, for the sandboxed iframe -----
  const serveGame = async (id: string, raw: string | undefined, reply: FastifyReply) => {
    if (!ProjectIdSchema.safeParse(id).success)
      throw new HttpError('not_found', 'invalid project id');
    const rel = safeRel(raw, 'index.html');
    if (!rel) throw new HttpError('not_found', 'invalid path');
    const gameDir = join(config.projectsDir, id, 'game');
    if (!existsSync(join(gameDir, rel))) throw new HttpError('not_found', 'file not found');
    crossOrigin(reply)
      .header('Content-Security-Policy', GAME_CSP)
      .header('Cache-Control', 'no-store');
    return reply.sendFile(rel, gameDir, {
      cacheControl: false,
      dotfiles: 'deny',
      etag: false,
      lastModified: false,
    });
  };
  app.get<{ Params: { id: string; '*': string } }>('/games/:id/*', (req, reply) =>
    serveGame(req.params.id, req.params['*'], reply),
  );
  app.get<{ Params: { id: string } }>('/games/:id', async (req, reply) => {
    if (!ProjectIdSchema.safeParse(req.params.id).success)
      throw new HttpError('not_found', 'invalid project id');
    return reply.redirect(`/games/${req.params.id}/`);
  });

  // ----- /vendor/* : fixed allowlist mapped to node_modules and templates/_shared -----
  app.get<{ Params: { '*': string } }>('/vendor/*', async (req, reply) => {
    const rel = safeRel(req.params['*']);
    if (!rel) throw new HttpError('not_found', 'invalid path');
    let file: string | undefined = vendor.files.get(rel);
    if (!file && rel.startsWith('three-addons/') && vendor.threeAddonsDir) {
      const candidate = join(vendor.threeAddonsDir, rel.slice('three-addons/'.length));
      if (isInside(vendor.threeAddonsDir, candidate)) file = candidate;
    }
    if (!file || !existsSync(file) || !statSync(file).isFile())
      throw new HttpError('not_found', 'unknown vendor file');
    crossOrigin(reply)
      .header('Content-Security-Policy', LIBRARY_CSP)
      .header('Cache-Control', 'public, max-age=3600');
    return reply.sendFile(basename(file), dirname(file), { cacheControl: false });
  });

  // ----- /assets/* : shared CC0 library (read-only) -----
  app.get<{ Params: { '*': string } }>('/assets/*', async (req, reply) => {
    const rel = safeRel(req.params['*']);
    if (!rel) throw new HttpError('not_found', 'invalid path');
    // Underscore folders are tool internals (_downloads, _pack.json...), except the thumbnails.
    const top = rel.split('/')[0] ?? '';
    if (top.startsWith('_') && top !== '_thumbs')
      throw new HttpError('not_found', 'asset not found');
    if (existsSync(join(config.assetsDir, rel))) {
      // The full-profile manifest is several MB of JSON: serve the gzip copy written by the
      // indexer when the client accepts it and it is not older than the JSON.
      // GB-026: the index files at the root of the library (manifest, packs, heroes, animations)
      // change when the indexer runs: the browser revalidates (ETag, a cheap 304) instead of
      // keeping a stale copy for 24 h. Pack files keep the long cache.
      const indexFile = !rel.includes('/') && rel.endsWith('.json');
      // Composed pictures keep a stable name while their content can change (GB-100): revalidate.
      const composed = rel.includes('/_composed/');
      const cache = indexFile || composed ? 'no-cache' : 'public, max-age=86400';
      if (rel === 'manifest.json' && acceptsGzip(req.headers['accept-encoding'])) {
        const json = join(config.assetsDir, 'manifest.json');
        const gz = `${json}.gz`;
        if (existsSync(gz) && statSync(gz).mtimeMs >= statSync(json).mtimeMs) {
          // sendFile adds an ETag itself, the streamed gzip copy needs one by hand.
          const st = statSync(gz);
          const etag = `W/"${st.size.toString(16)}-${Math.round(st.mtimeMs).toString(16)}-gz"`;
          if (req.headers['if-none-match'] === etag)
            return crossOrigin(reply)
              .header('Cache-Control', cache)
              .header('ETag', etag)
              .header('Vary', 'Accept-Encoding')
              .code(304)
              .send();
          crossOrigin(reply)
            .header('Content-Security-Policy', LIBRARY_CSP)
            .header('Cache-Control', cache)
            .header('ETag', etag)
            .header('Content-Encoding', 'gzip')
            .header('Vary', 'Accept-Encoding')
            .type('application/json; charset=utf-8');
          // A stream, not sendFile: sendFile would label the bytes application/gzip.
          return reply.send(createReadStream(gz));
        }
      }
      if (rel === 'manifest.json') reply.header('Vary', 'Accept-Encoding');
      crossOrigin(reply)
        .header('Content-Security-Policy', LIBRARY_CSP)
        .header('Cache-Control', cache);
      return reply.sendFile(rel, config.assetsDir, { cacheControl: false });
    }
    // Fallback for SPA bundles if the web build still emits into dist/assets/.
    if (existsSync(join(config.webDistDir, 'assets', rel))) {
      return reply.sendFile(rel, join(config.webDistDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      });
    }
    throw new HttpError('not_found', 'asset not found');
  });

  // ----- /templates/:id/:file : thumbnails shown in the wizard -----
  app.get<{ Params: { id: string; file: string } }>('/templates/:id/:file', async (req, reply) => {
    const { id, file } = req.params;
    if (!/^[a-z0-9-]+$/.test(id) || !/^[\w.-]+$/.test(file) || file.startsWith('.')) {
      throw new HttpError('not_found', 'invalid path');
    }
    if (!IMAGE_EXT.has(extname(file).toLowerCase()))
      throw new HttpError('not_found', 'not an image');
    const dir = join(config.templatesDir, id);
    if (!existsSync(join(dir, file))) throw new HttpError('not_found', 'file not found');
    crossOrigin(reply)
      .header('Content-Security-Policy', LIBRARY_CSP)
      .header('Cache-Control', 'public, max-age=3600');
    return reply.sendFile(file, dir, { cacheControl: false });
  });

  // ----- SPA: static files of apps/web/dist, index.html for every other non-API GET -----
  app.setNotFoundHandler(async (req, reply) => {
    const path = req.url.split('?')[0] ?? '/';
    if (
      path.startsWith('/api/') ||
      path === '/api' ||
      (req.method !== 'GET' && req.method !== 'HEAD')
    ) {
      throw new HttpError('not_found', `no route ${req.method} ${path}`);
    }
    const indexFile = join(config.webDistDir, 'index.html');
    if (!existsSync(indexFile)) throw new HttpError('not_found', 'web app not built');
    const rel = safeRel(path);
    if (
      rel &&
      existsSync(join(config.webDistDir, rel)) &&
      statSync(join(config.webDistDir, rel)).isFile()
    ) {
      // Recorded card previews (GB-001) keep their file names when they are re-recorded: the browser
      // must revalidate (ETag, a cheap 304) or it keeps playing an old clip for up to the max-age.
      if (rel.startsWith('previews/'))
        return reply
          .header('Cache-Control', 'no-cache')
          .sendFile(rel, config.webDistDir, { cacheControl: false });
      return reply.sendFile(rel, config.webDistDir);
    }
    return reply.header('Cache-Control', 'no-cache').sendFile('index.html', config.webDistDir);
  });
}
