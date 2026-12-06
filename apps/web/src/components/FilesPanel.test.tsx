import type { StepDiffResponse } from '@game-builder/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleSteps } from '../test/fixtures';
import { renderApp } from '../test/render';
import { FilesPanel } from './FilesPanel';

const mocks = vi.hoisted(() => ({
  stepDiff: vi.fn(),
  files: vi.fn(),
  fileContent: vi.fn(),
}));
vi.mock('../api/client', () => ({ api: mocks }));

const diff: StepDiffResponse = {
  from: sampleSteps[1]!,
  to: sampleSteps[0]!,
  files: [
    {
      path: 'src/enemy.js',
      status: 'added',
      truncated: false,
      hunks: [
        {
          lines: [
            { no: 1, type: 'add', text: 'export const speed = 120;' },
            { no: null, type: 'del', text: 'const old = 1;' },
          ],
        },
      ],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.stepDiff.mockResolvedValue(diff);
  mocks.files.mockResolvedValue([{ path: 'src/main.js', size: 2400 }]);
  mocks.fileContent.mockResolvedValue({
    path: 'src/main.js',
    content: 'ready();\nstart();',
    truncated: false,
  });
});

const panel = (focus: { stepId: string; n: number } | null = null, onOpen = vi.fn()) =>
  renderApp(
    <FilesPanel
      projectId="my-game"
      steps={sampleSteps}
      focus={focus}
      onOpenExplainedCode={onOpen}
    />,
  );

describe('FilesPanel', () => {
  it('shows what the newest AI step changed, line by line', async () => {
    panel();
    expect(await screen.findByText('export const speed = 120;')).toBeInTheDocument();
    expect(screen.getByText('const old = 1;')).toBeInTheDocument();
    expect(mocks.stepDiff).toHaveBeenCalledWith('my-game', 'bbbbbbb', undefined);
  });

  it('follows the step chosen in the chat and compares with any other step', async () => {
    const { rerender } = panel();
    await screen.findByText('export const speed = 120;');
    rerender(
      <FilesPanel
        projectId="my-game"
        steps={sampleSteps}
        focus={{ stepId: 'aaaaaaa', n: 1 }}
        onOpenExplainedCode={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(mocks.stepDiff).toHaveBeenLastCalledWith('my-game', 'aaaaaaa', undefined),
    );
    fireEvent.change(screen.getByLabelText('Comparée à'), { target: { value: 'bbbbbbb' } });
    await waitFor(() =>
      expect(mocks.stepDiff).toHaveBeenLastCalledWith('my-game', 'aaaaaaa', 'bbbbbbb'),
    );
  });

  it('says so when no code changed', async () => {
    mocks.stepDiff.mockResolvedValue({ ...diff, files: [] });
    panel();
    expect(await screen.findByText(/Aucun fichier de code n'a changé/)).toBeInTheDocument();
  });

  it('lists the files and reads one with line numbers', async () => {
    panel();
    fireEvent.click(screen.getByRole('radio', { name: /Fichiers/ }));
    fireEvent.click(await screen.findByRole('button', { name: /src\/main\.js/ }));
    expect(await screen.findByText('start();')).toBeInTheDocument();
    expect(mocks.fileContent).toHaveBeenCalledWith('my-game', 'src/main.js');
  });

  it('links to the explained code of GB-006', () => {
    const onOpen = vi.fn();
    panel(null, onOpen);
    fireEvent.click(screen.getByRole('button', { name: /Voir et modifier le code expliqué/ }));
    expect(onOpen).toHaveBeenCalled();
  });
});
