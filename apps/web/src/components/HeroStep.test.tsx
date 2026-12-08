import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import type { HeroEntry, Project } from '@game-builder/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ApiClientError } from '../api/errors';
import { i18n } from '../i18n';
import { sampleProject } from '../test/fixtures';
import { renderApp } from '../test/render';
import { Wizard } from './Wizard';

const hero = (id: string, fr: string, en: string, extra: Partial<HeroEntry> = {}): HeroEntry => ({
  id,
  library: 'kenney-test',
  origin: 'library',
  dimension: '2d',
  views: ['side'],
  name: { fr, en },
  tags: ['alien', 'green'],
  image: `kenney-test/${id}_stand.png`,
  frames: {
    idle: [`kenney-test/${id}_stand.png`],
    walk: [`kenney-test/${id}_walk1.png`, `kenney-test/${id}_walk2.png`],
  },
  facing: 'side',
  license: 'CC0',
  source: 'https://opengameart.org/content/test',
  ...extra,
});

const ALIEN = hero('alien-green', 'Alien vert', 'Green alien');
const KNIGHT = hero('knight', 'Chevalier', 'Knight', { frames: { idle: ['kenney-test/k.png'] } });

const atHero: Project = {
  ...sampleProject,
  dimension: '2d',
  genre: 'platformer',
  templateId: 'platformer-2d',
  wizard: {
    dimension: '2d',
    genre: 'platformer',
    style: 'cartoon',
    theme: 'grassland',
    hero: 'library',
  },
};

/** The studio owns the project: mimic it, with the hero slot written by PUT /slots/hero. */
function Harness({ start = atHero }: { start?: Project }) {
  const [project, setProject] = useState<Project>(start);
  return (
    <Wizard
      project={project}
      onProjectChange={setProject}
      onGenerated={vi.fn()}
      onGenerating={vi.fn()}
    />
  );
}

/** The wizard opens on the first unanswered step: go back to the hero step (5th). */
const goToHero = () => fireEvent.click(screen.getByRole('button', { name: /^Étape 5/ }));

describe('hero step (GB-002)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('lists readable heroes in big tiles, filtered for the project, and suggests working words', async () => {
    const heroes = vi.spyOn(api, 'heroes').mockResolvedValue({
      total: 2,
      heroes: [ALIEN, KNIGHT],
      suggestions: ['chevalier', 'alien'],
    });
    renderApp(<Harness />);
    goToHero();
    expect(await screen.findByRole('button', { name: 'Choisir Alien vert' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choisir Chevalier' })).toBeInTheDocument();
    // Filtered for the genre and dimension of the project.
    expect(heroes).toHaveBeenCalledWith(
      expect.objectContaining({ genre: 'platformer', dimension: '2d', lng: 'fr' }),
      expect.anything(),
    );
    expect(screen.getByPlaceholderText('Essaie : chevalier, alien…')).toBeInTheDocument();
    // No raw file name is displayed.
    expect(screen.queryByText(/_stand|\.png/)).toBeNull();
  });

  it('animates a tile on hover with the walk frames', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 1, heroes: [ALIEN], suggestions: [] });
    const { container } = renderApp(<Harness />);
    goToHero();
    const tile = await screen.findByRole('button', { name: 'Choisir Alien vert' });
    const img = () => container.querySelector('.hero-tile__img') as HTMLImageElement;
    expect(img().getAttribute('src')).toBe('/assets/kenney-test/alien-green_stand.png');
    vi.useFakeTimers();
    fireEvent.mouseEnter(tile);
    expect(img().getAttribute('src')).toContain('walk1');
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(img().getAttribute('src')).toContain('walk2');
    fireEvent.mouseLeave(tile);
    expect(img().getAttribute('src')).toContain('_stand');
    vi.useRealTimers();
  });

  it('shows a hero cut from a sheet as its rectangle, never as the whole sheet (GB-064)', async () => {
    const sheet = 'kenney-test/spritesheet.png';
    const rect = (x: number) => ({ x, y: 2, w: 17, h: 21 });
    const MARTIAN = hero('martian', 'Petit martien vert', 'Little green martian', {
      image: sheet,
      imageRect: rect(441),
      frames: { idle: [sheet], walk: [sheet, sheet] },
      frameRects: { idle: [rect(441)], walk: [rect(441), rect(464)] },
      keyColor: '#5e81a2',
      pixelArt: true,
    });
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 1, heroes: [MARTIAN], suggestions: [] });
    const drawn: unknown[][] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: (...a: unknown[]) => drawn.push(a),
      clearRect: vi.fn(),
      getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      putImageData: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    const real = globalThis.Image;
    vi.stubGlobal(
      'Image',
      class {
        onload: (() => void) | null = null;
        set src(_: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );
    try {
      const { container } = renderApp(<Harness />);
      goToHero();
      await screen.findByRole('button', { name: 'Choisir Petit martien vert' });
      const canvas = container.querySelector('canvas.hero-tile__img') as HTMLCanvasElement;
      expect(canvas).not.toBeNull();
      expect([canvas.width, canvas.height]).toEqual([17, 21]);
      expect(canvas.className).toContain('hero-tile__img--pixel');
      expect(container.querySelector('img.hero-tile__img')).toBeNull();
      await waitFor(() => expect(drawn.length).toBeGreaterThan(0));
    } finally {
      vi.stubGlobal('Image', real);
    }
  });

  it('confirms the chosen hero with its picture and a change button, and shows it in the recap', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 1, heroes: [ALIEN], suggestions: [] });
    const slot = {
      url: '/assets/kenney-test/alien-green_stand.png',
      heroId: ALIEN.id,
      name: ALIEN.name,
      preview: '/assets/kenney-test/alien-green_stand.png',
      credit: { source: ALIEN.source, author: 'Kenney' },
    };
    const set = vi.spyOn(api, 'setSlot').mockResolvedValue({ step: {} as never });
    vi.spyOn(api, 'getProject').mockResolvedValue({
      ...atHero,
      wizard: { ...atHero.wizard, 'slot.hero': JSON.stringify(slot) },
    });
    const { container } = renderApp(<Harness />);
    goToHero();
    fireEvent.click(await screen.findByRole('button', { name: 'Choisir Alien vert' }));
    await waitFor(() => expect(set).toHaveBeenCalledWith('my-game', 'hero', { heroId: ALIEN.id }));
    expect(await screen.findByText('Ton héros : Alien vert')).toBeInTheDocument();
    expect(container.querySelector('.hero-chosen__img')?.getAttribute('src')).toBe(slot.preview);
    const link = screen.getByRole('link', { name: 'OpenGameArt' });
    expect(link.getAttribute('href')).toBe(ALIEN.source);
    expect(link.parentElement?.textContent).toBe('Image venue de OpenGameArt, par Kenney');
    expect(container.textContent).not.toMatch(/https:\/\//);
    // The change button brings the picker back.
    fireEvent.click(screen.getByRole('button', { name: 'Changer de héros' }));
    expect(await screen.findByRole('button', { name: 'Choisir Alien vert' })).toBeInTheDocument();
  });

  it('shows the hero (picture, name, change button) in the recap of the last step', async () => {
    const slot = {
      url: '/assets/kenney-test/alien-green_stand.png',
      heroId: ALIEN.id,
      name: ALIEN.name,
      preview: '/assets/kenney-test/alien-green_stand.png',
    };
    const project: Project = {
      ...atHero,
      wizard: { ...atHero.wizard, 'slot.hero': JSON.stringify(slot), rules: 'score' },
    };
    const { container } = renderApp(<Harness start={project} />);
    expect(await screen.findByText(/Ton héros : Alien vert/)).toBeInTheDocument();
    expect(container.querySelector('.wizard__summary-img')?.getAttribute('src')).toBe(slot.preview);
    expect(screen.getAllByRole('button', { name: 'Changer de héros' }).length).toBeGreaterThan(0);
  });

  it('cycles the walk frames in the confirmation so the child sees the animation', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 1, heroes: [ALIEN], suggestions: [] });
    const slot = {
      url: '/assets/kenney-test/alien-green_walk1.png',
      heroId: ALIEN.id,
      name: ALIEN.name,
      preview: '/assets/kenney-test/alien-green_stand.png',
      frames: {
        idle: ['/assets/kenney-test/alien-green_stand.png'],
        walk: [
          '/assets/kenney-test/alien-green_walk1.png',
          '/assets/kenney-test/alien-green_walk2.png',
        ],
      },
    };
    const project: Project = {
      ...atHero,
      wizard: { ...atHero.wizard, 'slot.hero': JSON.stringify(slot) },
    };
    const { container } = renderApp(<Harness start={project} />);
    goToHero();
    await screen.findByText('Ton héros : Alien vert');
    const img = () => container.querySelector('.hero-chosen__img') as HTMLImageElement;
    expect(img().getAttribute('src')).toContain('walk1');
    expect(screen.getByText('Il marchera comme ça dans ton jeu !')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Changer de héros' })).toBeInTheDocument();
    await waitFor(() => expect(img().getAttribute('src')).toContain('walk2'));
  });

  it('does not offer the online search in a 3D project, and says why', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    const project: Project = {
      ...atHero,
      dimension: '3d',
      genre: 'explore-3d',
      templateId: 'explore-3d',
      wizard: {
        dimension: '3d',
        genre: 'explore-3d',
        style: 'low-poly',
        theme: 'forest',
        hero: 'library',
      },
    };
    const { container } = renderApp(<Harness start={project} />);
    goToHero();
    await waitFor(() => expect(container.textContent).toContain(i18n.t('wizard:hero.explain3d')));
    expect(container.textContent).not.toContain(i18n.t('wizard:ui.hero.onlineOnly2d'));
    expect(container.textContent).not.toMatch(/Chercher en ligne/);
    expect(container.textContent).not.toMatch(/trouvé en ligne/);
    expect(container.textContent).toContain(i18n.t('wizard:hero.explain3d'));
    expect(
      await screen.findByRole('button', { name: /Le compagnon le dessine/ }),
    ).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Chercher en ligne/);
  });

  it('offers the other ways when the library has nothing for the words typed', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({ total: 0, heroes: [], suggestions: [] });
    const { container } = renderApp(<Harness />);
    goToHero();
    fireEvent.change(await screen.findByLabelText('Cherche un personnage'), {
      target: { value: 'licorne' },
    });
    await waitFor(() =>
      expect(container.textContent).toMatch(/Je n'ai rien trouvé pour « licorne »/),
    );
    expect(container.textContent).toContain(i18n.t('wizard:ui.hero.otherWays', { q: 'licorne' }));
    expect(screen.getByRole('button', { name: /Chercher en ligne/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Le compagnon le dessine/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Mon dessin/ })).toBeInTheDocument();
  });

  it('searches online, downloads a CC0 picture and uses it as the hero', async () => {
    const online = hero('online/a-cat', 'A Cat', 'A Cat', { origin: 'online', library: 'online' });
    const project: Project = { ...atHero, wizard: { ...atHero.wizard, hero: 'online' } };
    const search = vi.spyOn(api, 'searchOnline').mockResolvedValue({
      source: 'opengameart',
      results: [{ id: 'a-cat', title: 'A Cat', page: 'https://opengameart.org/content/a-cat' }],
      quota: { limit: 20, remaining: 20 },
    });
    const download = vi
      .spyOn(api, 'downloadOnline')
      .mockResolvedValue({ hero: online, quota: { limit: 20, remaining: 19 } });
    const set = vi.spyOn(api, 'setSlot').mockResolvedValue({ step: {} as never });
    vi.spyOn(api, 'getProject').mockResolvedValue(project);
    renderApp(<Harness start={project} />);
    goToHero();
    fireEvent.change(await screen.findByLabelText('Que cherches-tu en ligne ?'), {
      target: { value: 'cat' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    await waitFor(() => expect(search).toHaveBeenCalledWith({ q: 'cat', dimension: '2d' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Récupérer A Cat' }));
    await waitFor(() => expect(download).toHaveBeenCalledWith({ id: 'a-cat', dimension: '2d' }));
    await waitFor(() =>
      expect(set).toHaveBeenCalledWith('my-game', 'hero', { heroId: 'online/a-cat' }),
    );
  });

  it('tells the child kindly when the Internet is not reachable', async () => {
    const project: Project = { ...atHero, wizard: { ...atHero.wizard, hero: 'online' } };
    vi.spyOn(api, 'searchOnline').mockRejectedValue(
      new ApiClientError('online_unavailable', 'errors:online_unavailable', 503),
    );
    renderApp(<Harness start={project} />);
    goToHero();
    fireEvent.change(await screen.findByLabelText('Que cherches-tu en ligne ?'), {
      target: { value: 'cat' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Chercher' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/joindre Internet/);
  });

  it('lets the companion draw the hero from a description', async () => {
    const project: Project = { ...atHero, wizard: { ...atHero.wizard, hero: 'generate' } };
    const answer = vi.spyOn(api, 'answerWizard').mockResolvedValue({
      project: { ...project, wizard: { ...project.wizard, rules: '' } },
      step: null,
    });
    renderApp(<Harness start={project} />);
    goToHero();
    fireEvent.change(await screen.findByLabelText('Décris ton héros'), {
      target: { value: 'Un chat ninja' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Continuer' }));
    await waitFor(() =>
      expect(answer).toHaveBeenCalledWith('my-game', {
        stepId: 'hero',
        value: 'generate',
        customText: 'Un chat ninja',
      }),
    );
  });

  it('puts the headed groups in one full-width scroll area (not one narrow column each)', async () => {
    vi.spyOn(api, 'heroes').mockResolvedValue({
      total: 2,
      heroes: [
        { ...ALIEN, fit: 'theme' },
        { ...KNIGHT, fit: 'compatible' },
      ],
      suggestions: [],
    });
    renderApp(<Harness />);
    goToHero();
    await screen.findByRole('button', { name: 'Choisir Alien vert' });
    const groups = document.querySelectorAll('.hero-groups > .hero-group');
    expect(groups).toHaveLength(2);
    // jsdom has no layout: check the rules that keep the groups full width (the picker aligns its
    // children to the start, so a group would otherwise shrink to one tile).
    const css = readFileSync(join(__dirname, '..', 'styles', 'app.css'), 'utf8');
    expect(css).toMatch(/\.hero-group \{[^}]*width: 100%/);
    expect(css).toMatch(/\.hero-groups \.hero-grid \{[^}]*max-height: none/);
  });
});

describe('chosenHero of a hero cut from a sheet (GB-064)', () => {
  it('keeps the rectangles and the key colour of the slot', async () => {
    const { chosenHero } = await import('./HeroStep');
    const sheet = '/assets/kenney-test/spritesheet.png';
    const rect = (x: number) => ({ x, y: 2, w: 17, h: 21 });
    const slot = {
      url: sheet,
      heroId: 'kenney-test/martian',
      name: { fr: 'Petit martien vert', en: 'Little green martian' },
      preview: sheet,
      previewRect: rect(441),
      frames: { idle: [sheet], walk: [sheet, sheet] },
      rects: { idle: [rect(441)], walk: [rect(441), rect(464)] },
      keyColor: '#5e81a2',
      pixelArt: true,
    };
    const project = { ...sampleProject, wizard: { 'slot.hero': JSON.stringify(slot) } };
    const chosen = chosenHero(project, 'fr');
    expect(chosen?.rect).toEqual(rect(441));
    expect(chosen?.walk).toEqual([sheet, sheet]);
    expect(chosen?.walkRects).toEqual([rect(441), rect(464)]);
    expect(chosen?.keyColor).toBe('#5e81a2');
    // A hero without rectangles has none.
    const plain = chosenHero(
      { ...sampleProject, wizard: { 'slot.hero': JSON.stringify({ url: sheet, preview: sheet }) } },
      'fr',
    );
    expect(plain?.rect).toBeUndefined();
    expect(plain?.keyColor).toBeUndefined();
  });
});
