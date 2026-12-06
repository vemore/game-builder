import { existsSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { z } from 'zod';
import { AssetKindSchema, assetUrl } from '@game-builder/shared';
import type { AssetIndex } from '../assets/asset-index';
import { isInside } from '../util/fs';
import { slugify } from '../util/names';

export const ASSET_MCP_SERVER = 'assets';
export const SEARCH_ASSETS_TOOL = `mcp__${ASSET_MCP_SERVER}__search_assets`;
export const COPY_ASSET_TOOL = `mcp__${ASSET_MCP_SERVER}__copy_asset`;

const text = (value: unknown) => ({
  content: [
    { type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value) },
  ],
});

/**
 * In-process MCP server exposing the shared CC0 library to the AI:
 *  - search_assets: search data/assets/manifest.json (tags, id, path, kind, library);
 *  - copy_asset: copy one asset into game/assets/ when the game needs a local copy.
 * The AI never gets direct access to data/assets/.
 */
export function createAssetMcpServer(options: { assets: AssetIndex; gameDir: string }) {
  const { assets, gameDir } = options;

  const search = tool(
    'search_assets',
    'Search the shared CC0 asset library (sprites, tilesets, 3D models, sounds, music, UI, fonts). ' +
      'Returns entries with their id, kind, tags and the absolute URL ("url") the game can load ' +
      'directly (e.g. this.load.image(key, url)). Query with simple English words (hero, coin, tree...).',
    {
      query: z.string().max(200).optional().describe('English keywords, e.g. "knight pixel"'),
      kind: AssetKindSchema.optional(),
      tags: z.array(z.string()).max(8).optional().describe('All of these tags must match'),
      library: z.string().optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    async (args) => {
      const result = await assets.search({
        q: args.query,
        kind: args.kind,
        tag: args.tags,
        library: args.library,
        limit: args.limit ?? 20,
        offset: 0,
      });
      return text({
        total: result.total,
        entries: result.entries.map((e) => ({
          id: e.id,
          kind: e.kind,
          tags: e.tags,
          url: assetUrl(e),
          ...(e.width && { width: e.width }),
          ...(e.height && { height: e.height }),
          ...(e.durationSec && { durationSec: e.durationSec }),
        })),
      });
    },
    { annotations: { readOnlyHint: true } },
  );

  const copy = tool(
    'copy_asset',
    'Copy one asset of the shared library into the game folder (game/assets/<name>). Only use it ' +
      'when a local copy is really needed; referencing the asset URL from search_assets is preferred. ' +
      'Returns the relative path to use from the game code.',
    {
      assetId: z.string().min(1).describe('Asset id returned by search_assets'),
      name: z.string().max(60).optional().describe('Optional file base name, e.g. "hero"'),
    },
    async (args) => {
      const entry = await assets.get(args.assetId);
      if (!entry) return { ...text(`Unknown asset id: ${args.assetId}`), isError: true };
      const source = join(assets.assetsDir, entry.path);
      if (!isInside(assets.assetsDir, source) || !existsSync(source)) {
        return { ...text(`Asset file missing: ${args.assetId}`), isError: true };
      }
      const ext = extname(entry.path).toLowerCase();
      const base = slugify(args.name ?? basename(entry.path, ext), 48) || 'asset';
      const targetDir = join(gameDir, 'assets');
      await mkdir(targetDir, { recursive: true });
      let name = `${base}${ext}`;
      for (let i = 2; existsSync(join(targetDir, name)); i++) name = `${base}-${i}${ext}`;
      await copyFile(source, join(targetDir, name));
      return text({ path: `assets/${name}`, assetId: entry.id });
    },
  );

  return createSdkMcpServer({ name: ASSET_MCP_SERVER, version: '1.0.0', tools: [search, copy] });
}
