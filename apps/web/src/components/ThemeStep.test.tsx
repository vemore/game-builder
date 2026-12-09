import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import {
  themePalette,
  type HeroResult,
  type Project,
  type ThemeChoice,
  type ThemeLayout,
} from '@game-builder/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ApiClientError } from '../api/errors';
import { sampleProject } from '../test/fixtures';
import { renderApp } from '../test/render';
import { GamePlaceholder } from './GamePlaceholder';
import {
  ThemeScene,
  drawThemeScene,
  sceneLayout,
  scenePictures,
  spriteFrame,
  spriteSource,
} from './ThemeScene';
import { Wizard } from './Wizard';

const scene = (id: ThemeChoice['id'], over: Partial<ThemeChoice['preview']> = {}): ThemeChoice => ({
  id,
  dimension: '2d',
  style: 'pixel-art',
  views: ['side'],
  mainPack: 'pack',
  packs: ['pack'],
  preview: {
    kind: '2d',
    pixelated: true,
    ground: ['pack/Tiles/grass.png'],
    actor: { frames: ['pack/p_1.png', 'pack/p_2.png'], fps: 8 },
    enemy: { frames: ['pack/slime.png'], fps: 4 },
    items: [{ frames: ['pack/coin.png'], fps: 4 }],
    decor: [{ frames: ['pack/tree.png'], fps: 4 }],
    pictures: [],
    ...over,
  },
});

const FOREST = scene('forest');
const DUNGEON = { ...scene('dungeon'), views: ['topdown' as const] };

const atStyle: Project = {
  ...sampleProject,
  dimension: '2d',
  genre: 'platformer',
  style: 'pixel-art',
  templateId: 'platformer-2d',
  wizard: { view: 'side', dimension: '2d', genre: 'platformer', style: 'pixel-art' },
};

function Harness({
  start = atStyle,
  onProject,
}: {
  start?: Project;
  onProject?: (p: Project) => void;
}) {
  const [project, setProject] = useState<Project>(start);
  return (
    <Wizard
      project={project}
      onProjectChange={(p) => {
        setProject(p);
        onProject?.(p);
      }}
      onGenerated={vi.fn()}
      onGenerating={vi.fn()}
    />
  );
}

function mockMatchMedia(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
}

/** A canvas 2D context that records the calls (jsdom has none). */
function fakeContext() {
  const calls: string[] = [];
  const g = {
    imageSmoothingEnabled: true,
    fillStyle: '',
    createLinearGradient: () => ({ addColorStop: () => {} }),
    fillRect: () => calls.push('fillRect'),
    drawImage: () => calls.push('drawImage'),
    save: () => {},
    restore: () => {},
    translate: () => {},
    beginPath: () => {},
    arc: () => {},
    fill: () => {},
    scale: () => {},
  };
  return { g, calls };
}

beforeEach(() => {
  mockMatchMedia(false);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ThemeScene', () => {
  it('lists every picture of a scene once, and picks sprite frames over time', () => {
    expect(scenePictures(FOREST.preview).sort()).toEqual(
      [
        'pack/Tiles/grass.png',
        'pack/coin.png',
        'pack/p_1.png',
        'pack/p_2.png',
        'pack/slime.png',
        'pack/tree.png',
      ].sort(),
    );
    const sprite = { frames: ['a', 'b', 'c'], fps: 10 };
    expect(spriteFrame(sprite, 0, false)).toBe('a');
    expect(spriteFrame(sprite, 150, false)).toBe('b');
    expect(spriteFrame(sprite, 350, false)).toBe('a');
    expect(spriteFrame(sprite, 350, true)).toBe('a');
  });

  it('paints a still scene (a floor, then sprites) with smoothing off for pixel art', () => {
    const { g, calls } = fakeContext();
    const img = { naturalWidth: 16, naturalHeight: 16 } as HTMLImageElement;
    const images = new Map([
      ['pack/Tiles/grass.png', img],
      ['pack/p_1.png', img],
      ['pack/slime.png', img],
    ]);
    drawThemeScene(g as unknown as CanvasRenderingContext2D, images, FOREST, 1234, true);
    expect(g.imageSmoothingEnabled).toBe(false);
    // Ground strip (320 / 36 tiles) plus actor and enemy.
    expect(calls.filter((c) => c === 'drawImage').length).toBeGreaterThan(9);
  });

  it('cuts the rectangles of a sheet out of it instead of drawing the whole sheet (GB-064)', () => {
    const sheet = { naturalWidth: 692, naturalHeight: 692 } as HTMLImageElement;
    const rect = { x: 441, y: 2, w: 17, h: 21 };
    const actor = {
      frames: ['pack/sheet.png', 'pack/sheet.png'],
      rects: [rect, { ...rect, x: 464 }],
      keyColor: '#5e81a2',
      fps: 10,
    };
    expect(spriteSource(actor, 0, false)).toEqual({
      path: 'pack/sheet.png',
      rect,
      keyColor: '#5e81a2',
    });
    expect(spriteSource(actor, 150, false).rect?.x).toBe(464);
    expect(spriteSource({ frames: ['a.png'], fps: 4 }, 0, false)).toEqual({ path: 'a.png' });
    const cut = document.createElement('canvas');
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const { g, calls } = fakeContext();
    const drawn: unknown[][] = [];
    (g as unknown as { drawImage: (...a: unknown[]) => void }).drawImage = (...a) => {
      calls.push('drawImage');
      drawn.push(a);
    };
    const choice: ThemeChoice = scene('forest', {
      actor,
      enemy: undefined,
      items: [],
      decor: [],
      ground: [],
    });
    drawThemeScene(
      g as unknown as CanvasRenderingContext2D,
      new Map([['pack/sheet.png', sheet]]),
      choice,
      0,
      true,
    );
    getContext.mockRestore();
    expect(drawn).toHaveLength(1);
    // A canvas holding the rectangle (17 x 21), not the sheet (692 x 692), scaled to the actor.
    expect(drawn[0]![0]).toBeInstanceOf(HTMLCanvasElement);
    expect(drawn[0]![0]).not.toBe(sheet);
    expect(cut).toBeInstanceOf(HTMLCanvasElement);
    const [, , , w, h] = drawn[0]!;
    expect(h).toBe(58);
    expect(w).toBeCloseTo((17 / 21) * 58);
  });

  it('fills a floor without tile with the colour of its theme (GB-092, GB-107)', () => {
    const floorOf = (choice: ThemeChoice) => {
      const { g } = fakeContext();
      const fills: unknown[] = [];
      let style: unknown = '';
      Object.defineProperty(g, 'fillStyle', {
        get: () => style,
        set: (v) => {
          style = v;
        },
      });
      (g as unknown as { fillRect: () => void }).fillRect = () => fills.push(style);
      drawThemeScene(g as unknown as CanvasRenderingContext2D, new Map(), choice, 0, true);
      return fills[1];
    };
    const bare = (id: ThemeChoice['id']): ThemeChoice => ({
      ...scene(id, { actor: undefined, enemy: undefined, items: [], decor: [], ground: [] }),
      views: ['topdown'],
    });
    // fills[0] is the sky, fills[1] the floor.
    expect(floorOf(bare('space'))).toBe(themePalette('space')!.ground);
    expect(floorOf(bare('desert'))).toBe(themePalette('desert')!.ground);
    expect(floorOf(bare('desert'))).not.toBe(floorOf(bare('space')));
  });

  it('draws the map shape of the theme on a top-down floor (GB-145)', () => {
    const colours = (id: ThemeChoice['id']) => {
      const { g } = fakeContext();
      const fills = new Set<unknown>();
      let style: unknown = '';
      Object.defineProperty(g, 'fillStyle', {
        get: () => style,
        set: (v) => {
          style = v;
        },
      });
      (g as unknown as { fillRect: () => void }).fillRect = () => fills.add(style);
      const choice: ThemeChoice = {
        ...scene(id, { actor: undefined, enemy: undefined, items: [], decor: [], ground: [] }),
        views: ['topdown'],
      };
      drawThemeScene(g as unknown as CanvasRenderingContext2D, new Map(), choice, 0, true);
      return fills;
    };
    // Asphalt for a city, the sea for pirates, nothing of them in a forest or a desert.
    expect(colours('city').has('#4b4f58')).toBe(true);
    expect(colours('pirates').has('#3fa7e6')).toBe(true);
    expect(colours('forest').has('#4b4f58')).toBe(false);
    expect(colours('desert').has('#3fa7e6')).toBe(false);
    // Space is a dark sky, a dungeon has walls darker than its floor.
    expect(colours('space').size).toBeGreaterThan(3);
    expect([...colours('dungeon')].length).toBeGreaterThan([...colours('candy')].length);
  });

  it('draws the layout of the preview, not the views of the theme (GB-054)', () => {
    const img = { naturalWidth: 16, naturalHeight: 16 } as HTMLImageElement;
    const images = new Map([['pack/Tiles/grass.png', img]]);
    const draws = (choice: ThemeChoice) => {
      const { g, calls } = fakeContext();
      drawThemeScene(g as unknown as CanvasRenderingContext2D, images, choice, 0, true);
      return calls.filter((c) => c === 'drawImage').length;
    };
    const farm = (layout?: ThemeLayout): ThemeChoice => ({
      ...scene('farm', { actor: undefined, enemy: undefined, items: [], decor: [], layout }),
      views: ['side', 'topdown'],
    });
    // A side strip is one row of tiles; the top-down floor and the arcade wall are several rows.
    const sideCount = draws(farm('side'));
    expect(sideCount).toBe(Math.ceil(320 / 36));
    expect(draws(farm('topdown'))).toBeGreaterThan(sideCount * 3);
    expect(draws(farm('arcade'))).toBe(Math.ceil(320 / 24) * 3);
    // Old data without a layout keeps the view of the theme.
    expect(sceneLayout(farm())).toBe('side');
    expect(sceneLayout(DUNGEON)).toBe('topdown');
  });

  it('draws a canvas and animates it while on screen', () => {
    const { g } = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      g as unknown as CanvasRenderingContext2D,
    );
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
    const { container } = renderApp(<ThemeScene choice={FOREST} />);
    expect(container.querySelector('canvas.theme-scene__canvas')).not.toBeNull();
    expect(container.querySelector('.theme-scene--pixel')).not.toBeNull();
    expect(container.querySelector('[aria-hidden="true"]')).not.toBeNull();
    expect(raf).toHaveBeenCalled();
  });

  it('shows a still picture, no animation loop, with prefers-reduced-motion', () => {
    mockMatchMedia(true);
    const { g, calls } = fakeContext();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
      g as unknown as CanvasRenderingContext2D,
    );
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    const { container } = renderApp(<ThemeScene choice={FOREST} />);
    expect(raf).not.toHaveBeenCalled();
    // One still frame is painted at once.
    expect(calls).toContain('fillRect');
    expect(container.querySelector('.theme-scene')?.getAttribute('data-reduced-motion')).toBe(
      'true',
    );
  });

  it('cross-fades the preview pictures of a 3D theme and shows the first one when reduced', () => {
    vi.useFakeTimers();
    try {
      const three: ThemeChoice = {
        ...FOREST,
        dimension: '3d',
        views: ['3d'],
        preview: {
          kind: '3d',
          pixelated: false,
          ground: [],
          items: [],
          decor: [],
          pictures: ['kit/Preview.png', 'kit/Sample.png'],
        },
      };
      const { container } = renderApp(<ThemeScene choice={three} />);
      const active = () =>
        [...container.querySelectorAll('.theme-scene__picture')].map((i) =>
          i.classList.contains('is-active'),
        );
      expect(active()).toEqual([true, false]);
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      expect(active()).toEqual([false, true]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('theme step of the wizard', () => {
  it('shows the themes of the style as live cards, then the invented theme', async () => {
    const themes = vi.spyOn(api, 'themes').mockResolvedValue({ themes: [FOREST, DUNGEON] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container } = renderApp(<Harness />);
    expect(screen.getByRole('heading', { name: 'Quel thème pour ton jeu ?' })).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /Forêt/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Donjon/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /Thème inventé/ })).toBeInTheDocument();
    expect(themes).toHaveBeenCalledWith(
      { dimension: '2d', style: 'pixel-art', genre: 'platformer', view: 'side' },
      expect.anything(),
    );
    expect(container.querySelectorAll('canvas.theme-scene__canvas')).toHaveLength(2);
  });

  it('saves a pack theme at once and goes to the hero step', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [FOREST] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    const answered = {
      ...atStyle,
      theme: 'forest',
      wizard: { ...atStyle.wizard, theme: 'forest' },
    };
    const answer = vi
      .spyOn(api, 'answerWizard')
      .mockResolvedValue({ project: answered, step: null });
    renderApp(<Harness />);
    fireEvent.click(await screen.findByRole('radio', { name: /Forêt/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'theme', value: 'forest' }),
    );
    expect(await screen.findByRole('heading', { name: /héros/i })).toBeInTheDocument();
  });

  it('lets the child describe an invented theme (optional text sent as customText)', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [] });
    const answered = {
      ...atStyle,
      theme: 'invented',
      wizard: { ...atStyle.wizard, theme: 'invented', 'theme.customText': 'Un phare breton' },
    };
    const answer = vi
      .spyOn(api, 'answerWizard')
      .mockResolvedValue({ project: answered, step: null });
    renderApp(<Harness />);
    // No pack theme for this style: the note says so, "Thème inventé" is still there.
    expect(await screen.findByText(/Aucun thème en images n'est prêt/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Thème inventé/ }));
    fireEvent.change(screen.getByLabelText('Décris ton thème (facultatif)'), {
      target: { value: 'Un phare breton' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Continuer/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', {
        stepId: 'theme',
        value: 'invented',
        customText: 'Un phare breton',
      }),
    );
  });

  it('changing the style keeps the later answers: the server drops the stale theme itself', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [FOREST] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const full: Project = {
      ...atStyle,
      theme: 'forest',
      wizard: { ...atStyle.wizard, theme: 'forest', hero: 'library' },
    };
    const update = vi.spyOn(api, 'updateProject');
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({
      project: {
        ...full,
        style: 'cartoon',
        theme: null,
        wizard: { ...full.wizard, style: 'cartoon' },
      },
      step: null,
    });
    renderApp(<Harness start={full} />);
    fireEvent.click(screen.getByRole('button', { name: /^Étape 3/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /Dessin animé|Cartoon/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'style', value: 'cartoon' }),
    );
    expect(update).not.toHaveBeenCalled();
  });
});

describe('theme proposal for "Autre idée"', () => {
  const custom: Project = {
    ...atStyle,
    genre: 'custom',
    templateId: '_base',
    wizard: {
      view: 'side',
      dimension: '2d',
      genre: 'custom',
      'genre.customText': 'Une crêperie',
      idea: 'answered',
      style: 'pixel-art',
    },
  };

  it('pre-selects the proposed theme with its reason, and saves it on Continue', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [DUNGEON, FOREST] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    const withSuggestion: Project = {
      ...custom,
      wizard: {
        ...custom.wizard,
        'idea.theme': JSON.stringify({
          themeId: 'forest',
          reason: 'Une cabane dans les arbres.',
          style: 'pixel-art',
        }),
      },
    };
    const proposal = vi.spyOn(api, 'ideaTheme').mockResolvedValue({
      project: withSuggestion,
      themeId: 'forest',
      reason: 'Une cabane dans les arbres.',
    });
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({
      project: {
        ...withSuggestion,
        theme: 'forest',
        wizard: { ...withSuggestion.wizard, theme: 'forest' },
      },
      step: null,
    });
    renderApp(<Harness start={custom} />);
    expect(await screen.findByText(/Pourquoi : Une cabane dans les arbres\./)).toBeInTheDocument();
    expect(proposal).toHaveBeenCalledWith('my-game', { locale: 'fr' });
    // The proposal comes first, pre-selected, with its badge.
    const cards = await screen.findAllByRole('radio');
    expect(cards[0]).toHaveAccessibleName(/Forêt/);
    expect(cards[0]).toHaveAttribute('aria-checked', 'true');
    expect(cards[0]!.closest('.choice')).toHaveTextContent('Proposé par le compagnon');
    fireEvent.click(screen.getByRole('button', { name: /^Continuer/ }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', { stepId: 'theme', value: 'forest' }),
    );
  });

  it('opens the invented theme with the proposed description', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [FOREST] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const withSuggestion: Project = {
      ...custom,
      wizard: {
        ...custom.wizard,
        'idea.theme': JSON.stringify({
          themeId: 'invented',
          customText: 'Une crêperie bretonne',
          reason: 'Rien de tel en images.',
          style: 'pixel-art',
        }),
      },
    };
    vi.spyOn(api, 'ideaTheme').mockResolvedValue({
      project: withSuggestion,
      themeId: 'invented',
      customText: 'Une crêperie bretonne',
      reason: 'Rien de tel en images.',
    });
    renderApp(<Harness start={custom} />);
    const box = (await screen.findByLabelText(
      'Décris ton thème (facultatif)',
    )) as HTMLTextAreaElement;
    await waitFor(() => expect(box.value).toBe('Une crêperie bretonne'));
  });

  it('says the companion rests when the proposal is not possible, and stays usable', async () => {
    vi.spyOn(api, 'themes').mockResolvedValue({ themes: [FOREST] });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(api, 'ideaTheme').mockRejectedValue(
      new ApiClientError('quota_paused', 'errors:quota_paused', 503),
    );
    renderApp(<Harness start={custom} />);
    expect(
      await screen.findByText(/Le compagnon se repose : pas de proposition/),
    ).toBeInTheDocument();
    expect(await screen.findByRole('radio', { name: /Forêt/ })).toBeEnabled();
  });
});

describe('theme in the right panel and in the recap', () => {
  it('plays the live scene of the hovered theme card in the preview panel', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const { container } = renderApp(
      <GamePlaceholder
        project={atStyle}
        hovered={{
          preview: { id: 'theme-forest', kind: 'scene' },
          label: 'Forêt',
          explain: 'Des arbres.',
          scene: FOREST,
        }}
      />,
    );
    expect(container.querySelector('.placeholder__screen canvas')).not.toBeNull();
    expect(screen.getByText('Forêt')).toBeInTheDocument();
  });

  it('shows the chosen theme as a chip, a pack theme or the invented one', () => {
    renderApp(
      <GamePlaceholder project={{ ...atStyle, wizard: { ...atStyle.wizard, theme: 'forest' } }} />,
    );
    expect(screen.getByText('Forêt')).toBeInTheDocument();
  });
});

describe('hero step ordered by theme', () => {
  it('shows "Héros de ton thème" first, then the same style, then the other heroes', async () => {
    const hero = (id: string, fit?: 'theme' | 'compatible'): HeroResult => ({
      id,
      library: 'lib',
      origin: 'library',
      dimension: '2d',
      views: ['side'],
      name: { fr: id, en: id },
      tags: [],
      image: `lib/${id}.png`,
      facing: 'side',
      license: 'CC0',
      source: 'https://opengameart.org/content/x',
      ...(fit ? { fit } : {}),
    });
    const heroes = vi.spyOn(api, 'heroes').mockResolvedValue({
      total: 3,
      heroes: [hero('Alice', 'theme'), hero('Bob', 'compatible'), hero('Carl')],
      suggestions: [],
    });
    const atHero: Project = {
      ...atStyle,
      theme: 'forest',
      wizard: { ...atStyle.wizard, theme: 'forest', hero: 'library' },
    };
    renderApp(<Harness start={atHero} />);
    fireEvent.click(screen.getByRole('button', { name: /^Étape 5/ }));
    expect(await screen.findByRole('heading', { name: 'Héros de ton thème' })).toBeInTheDocument();
    expect(heroes).toHaveBeenCalledWith(
      expect.objectContaining({ theme: 'forest', style: 'pixel-art' }),
      expect.anything(),
    );
    const lists = document.querySelectorAll('.hero-grid');
    // Three headed groups: the theme, the same style, the others (the choice stays free).
    expect(lists).toHaveLength(3);
    expect(lists[0]!.textContent).toContain('Alice');
    expect(lists[0]!.textContent).not.toContain('Bob');
    expect(lists[1]!.textContent).toContain('Bob');
    expect(lists[1]!.textContent).not.toContain('Carl');
    expect(lists[2]!.textContent).toContain('Carl');
    expect(screen.getByRole('heading', { name: 'Dans le même style' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Autres héros' })).toBeInTheDocument();
  });

  it('shows no group when no hero belongs to the theme', async () => {
    const heroes = vi
      .spyOn(api, 'heroes')
      .mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    const atHero: Project = {
      ...atStyle,
      theme: 'invented',
      wizard: { ...atStyle.wizard, theme: 'invented', hero: 'library' },
    };
    renderApp(<Harness start={atHero} />);
    fireEvent.click(screen.getByRole('button', { name: /^Étape 5/ }));
    await waitFor(() => expect(heroes).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: 'Héros de ton thème' })).toBeNull();
  });
});
