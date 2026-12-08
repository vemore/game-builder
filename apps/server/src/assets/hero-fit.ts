import type { PackIndex } from '@game-builder/shared';

/** How well the library of a hero matches the game's theme / style (see HeroIndex.search). */
export type HeroFitFn = (library: string) => 'theme' | 'compatible' | undefined;

/**
 * Which libraries come first for a game: with a `theme` the packs of that theme (`theme`), then
 * the packs declared compatible and any pack of the same style (`compatible`, GB-048). Without a
 * theme entry (no theme, an invented one) the packs of the same style are `compatible`.
 * Undefined without a style.
 */
export function heroFitFor(
  index: PackIndex,
  options: { theme?: string | null; style?: string | null },
): HeroFitFn | undefined {
  const { theme, style } = options;
  if (!style) return undefined;
  const sameStyle = new Set(
    index.packs.filter((p) => (p.styles as string[]).includes(style)).map((p) => p.id),
  );
  const entry = theme ? index.themes.find((t) => t.id === theme && t.style === style) : undefined;
  if (!entry) return (lib) => (sameStyle.has(lib) ? 'compatible' : undefined);
  const inTheme = new Set(entry.packs);
  const compatible = new Set([...entry.compatiblePacks, ...sameStyle]);
  return (lib) => (inTheme.has(lib) ? 'theme' : compatible.has(lib) ? 'compatible' : undefined);
}
