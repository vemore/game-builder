import { z } from 'zod';

export const AssetKindSchema = z.enum([
  'sprite',
  'tileset',
  'model',
  'sound',
  'music',
  'ui',
  'font',
]);
export type AssetKind = z.infer<typeof AssetKindSchema>;

/** Only CC0 assets are ever indexed (see docs/SPEC.md, section Assets). */
export const AssetLicenseSchema = z.literal('CC0');

/**
 * One entry of data/assets/manifest.json.
 * `path` is relative to data/assets/ and served by the server at `/assets/<path>`.
 */
export const AssetManifestEntrySchema = z.object({
  /** Stable unique id, "<library>/<relative-path-without-extension>" style slug. */
  id: z.string().min(1),
  /** Library folder name under data/assets/ (e.g. "kenney-platformer-pack"). */
  library: z.string().min(1),
  /** Relative path inside data/assets/, forward slashes, no leading slash. */
  path: z
    .string()
    .min(1)
    .refine((p) => !p.startsWith('/') && !p.split('/').includes('..'), 'unsafe path'),
  kind: AssetKindSchema,
  /** Lowercase search tags (English), e.g. ["hero", "pixel", "knight"]. */
  tags: z.array(z.string().min(1)),
  license: AssetLicenseSchema,
  /** Where the asset (pack) was downloaded from. */
  source: z.url(),
  /** Optional author credit (CC0 does not require it but we keep it). */
  author: z.string().optional(),
  /** Optional pixel size for images / sprites. */
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  /** Optional duration in seconds for sounds / music. */
  durationSec: z.number().positive().optional(),
});
export type AssetManifestEntry = z.infer<typeof AssetManifestEntrySchema>;

export const AssetManifestSchema = z.object({
  version: z.literal(1),
  generatedAt: z.iso.datetime(),
  entries: z.array(AssetManifestEntrySchema),
});
export type AssetManifest = z.infer<typeof AssetManifestSchema>;

/** URL under which the server exposes an asset to games. */
export function assetUrl(entry: Pick<AssetManifestEntry, 'path'>): string {
  return `/assets/${entry.path}`;
}
