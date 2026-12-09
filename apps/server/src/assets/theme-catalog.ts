import {
  PACK_ROLE_ITEMS,
  themeLayoutFor,
  viewsFor,
  type AnimationEntry,
  type AssetManifestEntry,
  type PackEntry,
  type PackIndex,
  type ThemeChoice,
  type ThemeEntry,
  type ThemeLayout,
  type GameView,
  type ThemeListQuery,
} from '@game-builder/shared';
import type { AnimationIndex } from './animation-index';
import type { AssetIndex } from './asset-index';
import type { CompositeIndex } from './composite-index';
import type { HeroIndex } from './hero-index';
import type { PackIndexStore } from './pack-index';
import { buildThemePreview, findPackPictures } from './theme-preview';

/** Richness of a theme: what its packs hold (the cards are sorted by it, richest first). */
function richness(theme: ThemeEntry, packs: ReadonlyMap<string, PackEntry>): number {
  let total = 0;
  for (const id of theme.packs) {
    const p = packs.get(id);
    if (p) total += p.contents.length * 1000 + p.entries + (p.animations ?? 0) * 10;
  }
  return total;
}

function groupBy<T>(items: readonly T[], key: (t: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const list = map.get(key(item)) ?? [];
    list.push(item);
    map.set(key(item), list);
  }
  return map;
}

/**
 * The themes the wizard offers (GB-022 step E): the (dimension, style, theme id) triples of the
 * effective pack index, with the data of their live scene. A scene depends on the view of the
 * genre (GB-054: side for a platformer, from above for a top-down adventure, bricks for an arcade
 * game), so scenes are built once per (style, theme, layout) and per version of the index, and
 * kept.
 */
export class ThemeCatalog {
  private scenes = new Map<string, ThemeChoice>();
  private sceneKey: string | null = null;

  constructor(
    private readonly deps: {
      packs: PackIndexStore;
      assets: AssetIndex;
      animations: AnimationIndex;
      heroes: HeroIndex;
      /** Composed elements of the packs (GB-100). */
      composites?: CompositeIndex;
    },
  ) {}

  /** The index (names + vision) themes live in. */
  async index(): Promise<PackIndex> {
    return this.deps.packs.index();
  }

  /** True when a pack theme `id` exists for this style (the wizard refuses any other). */
  async isAvailable(style: string | undefined, id: string): Promise<boolean> {
    return (await this.availability(style, id)) === 'ok';
  }

  /**
   * Why a pack theme `id` can or cannot be used (GB-110): `no_style` when no theme of that id
   * exists for the style, `wrong_view` when it exists but has none of the project `views`.
   */
  async availability(
    style: string | undefined,
    id: string,
    views?: readonly GameView[],
  ): Promise<'ok' | 'no_style' | 'wrong_view'> {
    const index = await this.index();
    const theme = index.themes.find((t) => t.id === id && (!style || t.style === style));
    if (!theme) return 'no_style';
    if (views && !theme.views.some((v) => (views as readonly string[]).includes(v))) {
      return 'wrong_view';
    }
    return 'ok';
  }

  /** Themes for a project, filtered on the views of its genre, richest first. */
  async list(query: ThemeListQuery): Promise<ThemeChoice[]> {
    const index = await this.index();
    const wanted: readonly string[] = viewsFor(query.genre, query.dimension, query.view);
    const byId = new Map(index.packs.map((p) => [p.id, p]));
    const themes = index.themes
      .filter((t) => !query.dimension || t.dimension === query.dimension)
      .filter((t) => !query.style || t.style === query.style)
      .filter((t) => t.views.some((v) => wanted.includes(v)))
      .sort(
        (a, b) =>
          richness(b, byId) - richness(a, byId) ||
          a.style.localeCompare(b.style) ||
          a.id.localeCompare(b.id),
      );
    const choices: ThemeChoice[] = [];
    for (const theme of themes) {
      const layout =
        theme.dimension === '2d' ? themeLayoutFor(query.genre, theme.views, query.view) : undefined;
      choices.push(await this.choice(index, theme, layout));
    }
    return choices;
  }

  private async choice(
    index: PackIndex,
    theme: ThemeEntry,
    layout: ThemeLayout | undefined,
  ): Promise<ThemeChoice> {
    const composites = this.deps.composites;
    const key = `${index.generatedAt}:${index.packs.length}:${index.themes.length}:${(await composites?.version()) ?? 0}`;
    if (this.sceneKey !== key) {
      this.scenes.clear();
      this.sceneKey = key;
    }
    const id = `${theme.style}/${theme.id}/${layout ?? theme.dimension}`;
    const cached = this.scenes.get(id);
    if (cached && cached.mainPack === theme.mainPack) return cached;
    const entries = await this.deps.assets.entries();
    const animations = await this.deps.animations.animations();
    const wantedLibraries = new Set([...theme.packs, ...theme.compatiblePacks]);
    // Pictures a pack borrows from another one (GB-066) must be loaded too.
    for (const id of theme.packs)
      for (const items of Object.values(PACK_ROLE_ITEMS[id] ?? {}))
        for (const item of items ?? []) if (item.fromPack) wantedLibraries.add(item.fromPack);
    const entriesByLibrary = groupBy(
      entries.filter((e: AssetManifestEntry) => wantedLibraries.has(e.library)),
      (e) => e.library,
    );
    const animationsByLibrary = groupBy(
      animations.filter((a: AnimationEntry) => wantedLibraries.has(a.library)),
      (a) => a.library,
    );
    const packsById = new Map(index.packs.map((p) => [p.id, p]));
    const preview = buildThemePreview({
      theme,
      ...(layout ? { layout } : {}),
      packs: packsById,
      ...(composites ? { extraRoleItems: await composites.extraRoleItems() } : {}),
      entriesByLibrary,
      animationsByLibrary,
      // Heroes of the theme and compatible packs, then of any pack of the same style.
      heroes: (await this.deps.heroes.heroes()).filter(
        (h) =>
          wantedLibraries.has(h.library) ||
          (packsById.get(h.library)?.styles.includes(theme.style) ?? false),
      ),
      previewPictures: (packId) => findPackPictures(this.deps.assets.assetsDir, packId),
    });
    const choice: ThemeChoice = {
      id: theme.id,
      dimension: theme.dimension,
      style: theme.style,
      views: theme.views,
      mainPack: theme.mainPack,
      packs: theme.packs,
      preview,
    };
    this.scenes.set(id, choice);
    return choice;
  }
}
