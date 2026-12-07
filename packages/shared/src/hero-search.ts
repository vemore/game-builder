import { expandSearchTerm, foldText, translateWord } from './asset-labels';
import type { HeroEntry, HeroView } from './heroes';
import type { Locale } from './project';

/** Views a game genre can use. "Autre idée" (custom) accepts every view of its dimension. */
export function heroViewsFor(genre: string | undefined, dimension: '2d' | '3d' | undefined) {
  switch (genre) {
    case 'platformer':
      return ['side'] as HeroView[];
    case 'topdown-adventure':
      return ['topdown'] as HeroView[];
    case 'arcade':
      return ['side', 'topdown'] as HeroView[];
    case 'race-3d':
    case 'explore-3d':
      return ['3d'] as HeroView[];
    default:
      if (dimension === '3d') return ['3d'] as HeroView[];
      if (dimension === '2d') return ['side', 'topdown'] as HeroView[];
      return ['side', 'topdown', '3d'] as HeroView[];
  }
}

/** True when `hero` can play in a project of this genre / dimension. */
export function heroFitsProject(
  hero: Pick<HeroEntry, 'views' | 'dimension'>,
  genre: string | undefined,
  dimension: '2d' | '3d' | undefined,
): boolean {
  if (dimension && hero.dimension !== dimension) return false;
  const wanted = heroViewsFor(genre, dimension);
  return hero.views.some((v) => wanted.includes(v));
}

export function heroName(hero: Pick<HeroEntry, 'name'>, locale: Locale): string {
  return hero.name[locale] || hero.name.en;
}

/** Words a hero can be found by: its English tags and the words of both names, folded. */
export function heroWords(hero: Pick<HeroEntry, 'name' | 'tags'>): string[] {
  const words = new Set<string>();
  for (const tag of hero.tags) words.add(foldText(tag));
  for (const name of [hero.name.fr, hero.name.en]) {
    for (const w of foldText(name).split(/[^a-z0-9]+/)) if (w.length >= 2) words.add(w);
  }
  return [...words];
}

/**
 * Relevance of a hero for a free-text query (0 = no match). Every typed word (French or English)
 * must match one of the hero's words, exactly (3) or by prefix / inclusion (2).
 */
export function heroSearchScore(hero: Pick<HeroEntry, 'name' | 'tags'>, query: string): number {
  const terms = query
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(expandSearchTerm)
    .filter((alts) => alts.length > 0);
  if (terms.length === 0) return 1;
  const words = heroWords(hero);
  let score = 0;
  for (const alternatives of terms) {
    let best = 0;
    for (const term of alternatives) {
      if (words.includes(term)) best = Math.max(best, 3);
      else if (term.length >= 3 && words.some((w) => w.startsWith(term))) best = Math.max(best, 2);
    }
    if (best === 0) return 0;
    score += best;
  }
  return score;
}

/** Words suggested in the search box, in order of preference (French). */
const SUGGESTION_CANDIDATES = [
  'chevalier',
  'robot',
  'alien',
  'sorcier',
  'pirate',
  'zombie',
  'soldat',
  'lapin',
  'chat',
  'chien',
  'panda',
  'dragon',
  'monstre',
  'ninja',
  'animal',
];

/** Display words for the suggestions in each language. */
const SUGGESTION_EN: Record<string, string> = {
  chevalier: 'knight',
  robot: 'robot',
  alien: 'alien',
  sorcier: 'wizard',
  pirate: 'pirate',
  zombie: 'zombie',
  soldat: 'soldier',
  lapin: 'rabbit',
  chat: 'cat',
  chien: 'dog',
  panda: 'panda',
  dragon: 'dragon',
  monstre: 'monster',
  ninja: 'ninja',
  animal: 'animal',
};

/**
 * Words to show as examples in the search box: only words that return at least one of `heroes`
 * (already filtered for the project), so every proposed word works.
 */
export function suggestHeroWords(
  heroes: readonly Pick<HeroEntry, 'name' | 'tags'>[],
  locale: Locale,
  max = 3,
): string[] {
  const out: string[] = [];
  for (const fr of SUGGESTION_CANDIDATES) {
    const word = locale === 'fr' ? fr : (SUGGESTION_EN[fr] ?? fr);
    if (heroes.some((h) => heroSearchScore(h, word) > 0)) out.push(word);
    if (out.length >= max) break;
  }
  return out;
}

/** French labels of tags that are not plain words in the translation table. */
const TAG_FR: Record<string, string> = {
  '2d': '2D',
  '3d': '3D',
  'pixel-art': 'pixel art',
  'hand-drawn': 'dessiné à la main',
  sketch: 'croquis',
  cartoon: 'dessin animé',
  'low-poly': 'low-poly',
  topdown: 'vue de dessus',
  side: 'vue de profil',
  platformer: 'plateforme',
  animated: 'animé',
  characters: 'personnages',
  alien: 'alien',
  animals: 'animaux',
  fantasy: 'fantasy',
  scifi: 'science-fiction',
  retro: 'rétro',
  rpg: 'jeu de rôle',
  cute: 'mignon',
  people: 'humains',
  monster: 'monstre',
  fish: 'poisson',
};

/** Tags worth showing on a hero card, translated. */
export function heroTagLabel(tag: string, locale: Locale): string {
  if (locale === 'en') return tag.replace(/-/g, ' ');
  return TAG_FR[tag] ?? translateWord(tag, 'fr').replace(/-/g, ' ');
}
