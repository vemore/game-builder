import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { Project } from '@game-builder/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sampleProject } from '../test/fixtures';
import { renderApp } from '../test/render';
import { GamePlaceholder } from './GamePlaceholder';
import { PreviewMedia } from './PreviewMedia';
import { ProjectCard } from './ProjectCard';
import { Wizard } from './Wizard';

function mockMedia(options: { webm: boolean; reducedMotion: boolean }) {
  vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockImplementation((type) =>
    options.webm && type.includes('webm') ? 'maybe' : '',
  );
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: options.reducedMotion && query.includes('reduce'),
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia;
}

afterEach(() => vi.restoreAllMocks());

describe('PreviewMedia (GB-001)', () => {
  it('plays the WebM loop (muted, looping, with a poster) when the browser supports it', () => {
    mockMedia({ webm: true, reducedMotion: false });
    const { container } = renderApp(
      <PreviewMedia preview={{ id: 'style-pixel-art', kind: 'clip' }} />,
    );
    const video = container.querySelector('video')!;
    expect(video).not.toBeNull();
    expect(video.loop).toBe(true);
    expect(video.muted).toBe(true);
    expect(video.getAttribute('poster')).toBe('/previews/style-pixel-art.jpg');
    expect(video.querySelector('source')?.getAttribute('src')).toBe(
      '/previews/style-pixel-art.webm',
    );
    expect(video.getAttribute('aria-hidden')).toBe('true');
  });

  it('falls back to the GIF without WebM support', () => {
    mockMedia({ webm: false, reducedMotion: false });
    const { container } = renderApp(
      <PreviewMedia preview={{ id: 'style-pixel-art', kind: 'clip' }} />,
    );
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toBe(
      '/previews/style-pixel-art.gif',
    );
  });

  it('shows only the still poster when the child prefers reduced motion', () => {
    mockMedia({ webm: true, reducedMotion: true });
    const { container } = renderApp(
      <PreviewMedia preview={{ id: 'genre-arcade', kind: 'clip' }} />,
    );
    expect(container.querySelector('video')).toBeNull();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/previews/genre-arcade.jpg');
  });

  it('shows the SVG of an illustration', () => {
    mockMedia({ webm: true, reducedMotion: false });
    const { container } = renderApp(<PreviewMedia preview={{ id: 'hero-upload', kind: 'art' }} />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/previews/hero-upload.svg');
  });
});

describe('Wizard cards with previews (GB-001)', () => {
  const noop = () => undefined;

  it('puts a preview on every card and reports the card under the pointer', () => {
    mockMedia({ webm: false, reducedMotion: false });
    const onPreview = vi.fn();
    const { container } = renderApp(
      <Wizard
        project={sampleProject}
        onProjectChange={noop}
        onGenerated={noop}
        onGenerating={noop}
        onPreview={onPreview}
      />,
    );
    const cards = screen.getAllByRole('radio');
    expect(cards).toHaveLength(2);
    for (const card of cards) {
      expect(card.querySelector('.choice__art img, .choice__art video')).not.toBeNull();
      // No emoji standing in for the preview.
      expect(card.querySelector('.choice__emoji')).toBeNull();
    }
    expect(container.querySelector('.choice__explain')).not.toBeNull();

    fireEvent.mouseEnter(cards[1]!);
    expect(onPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ preview: { id: 'genre-explore-3d', kind: 'clip' }, label: '3D' }),
    );
    fireEvent.mouseLeave(cards[1]!);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    fireEvent.focus(cards[0]!);
    expect(onPreview).toHaveBeenLastCalledWith(
      expect.objectContaining({ preview: { id: 'genre-platformer', kind: 'clip' } }),
    );
  });

  it('draws the same scene in each style of the style step', () => {
    mockMedia({ webm: false, reducedMotion: false });
    const project: Project = {
      ...sampleProject,
      dimension: '2d',
      genre: 'platformer',
      templateId: 'platformer-2d',
      wizard: { dimension: '2d', genre: 'platformer' },
    };
    renderApp(
      <Wizard project={project} onProjectChange={noop} onGenerated={noop} onGenerating={noop} />,
    );
    const sources = screen
      .getAllByRole('radio')
      .map((card) => card.querySelector('img')?.getAttribute('src'));
    expect(sources).toEqual([
      '/previews/style-pixel-art.gif',
      '/previews/style-cartoon.gif',
      '/previews/style-hand-drawn.gif',
    ]);
  });
});

describe('GamePlaceholder (right panel of the wizard)', () => {
  it('shows the preview of the hovered card, then the last choice made', async () => {
    mockMedia({ webm: false, reducedMotion: false });
    const project: Project = {
      ...sampleProject,
      dimension: '2d',
      wizard: { dimension: '2d', genre: 'arcade' },
    };
    const { container, rerender } = renderApp(<GamePlaceholder project={project} />);
    // Last choice with a preview: the genre.
    await waitFor(() =>
      expect(container.querySelector('.placeholder__media')?.getAttribute('src')).toBe(
        '/previews/genre-arcade.gif',
      ),
    );
    expect(container.querySelector('.placeholder__caption strong')?.textContent).toBe('Arcade');
    // Labelled chips of the choices so far, not bare icons.
    expect(container.querySelectorAll('.placeholder__chip')).toHaveLength(2);

    rerender(
      <GamePlaceholder
        project={project}
        hovered={{
          preview: { id: 'style-cartoon', kind: 'clip' },
          label: 'Dessin animé',
          explain: 'Des couleurs vives.',
        }}
      />,
    );
    expect(container.querySelector('.placeholder__media')?.getAttribute('src')).toBe(
      '/previews/style-cartoon.gif',
    );
    expect(screen.getByText('Des couleurs vives.')).toBeInTheDocument();
  });

  it('falls back to the project emoji before any choice', () => {
    const { container } = renderApp(<GamePlaceholder project={sampleProject} />);
    expect(container.querySelector('.placeholder__media')).toBeNull();
    expect(container.querySelector('.placeholder__hero')?.textContent).toBe(sampleProject.emoji);
  });
});

describe('ProjectCard thumbnail (GB-001)', () => {
  it('shows the picture of a generated game and falls back to the emoji when it is missing', () => {
    const project: Project = {
      ...sampleProject,
      dimension: '2d',
      templateId: 'platformer-2d',
      wizard: { rules: 'enemies' },
    };
    const { container } = renderApp(
      <ul>
        <ProjectCard project={project} index={0} onDelete={vi.fn()} />
      </ul>,
    );
    const img = container.querySelector('.project-card__img') as HTMLImageElement;
    expect(img.getAttribute('src')).toContain('/api/projects/my-game/thumbnail?v=');
    fireEvent.error(img);
    expect(container.querySelector('.project-card__img')).toBeNull();
    expect(container.querySelector('.project-card__emoji')?.textContent).toBe(sampleProject.emoji);
  });

  it('does not ask for a thumbnail before a game exists', () => {
    const { container } = renderApp(
      <ul>
        <ProjectCard project={sampleProject} index={0} onDelete={vi.fn()} />
      </ul>,
    );
    expect(container.querySelector('.project-card__img')).toBeNull();
  });
});
