import type { CodeViewResponse, Step } from '@game-builder/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api/client';
import { ApiClientError } from '../api/errors';
import { sampleSteps } from '../test/fixtures';
import { renderApp } from '../test/render';
import { CodeView } from './CodeView';

const view: CodeViewResponse = {
  step: sampleSteps[0] as Step,
  files: [
    {
      path: 'src/bat.js',
      status: 'added',
      truncated: false,
      hunks: [
        {
          lines: [
            {
              no: 1,
              type: 'add',
              text: 'const BAT_SPEED = 150;',
              literals: [{ column: 18, raw: '150', kind: 'number' }],
              annotation: { text: { fr: 'La vitesse des chauves-souris.', en: 'Bat speed.' } },
            },
            {
              no: 2,
              type: 'add',
              text: 'let tint = "#8844cc";',
              literals: [{ column: 12, raw: '#8844cc', kind: 'color' }],
              annotation: { key: 'learn:code.note.variable', params: { name: 'tint' } },
            },
            { no: 3, type: 'context', text: 'update();' },
          ],
        },
      ],
    },
  ],
};

describe('CodeView', () => {
  afterEach(() => vi.restoreAllMocks());

  it('explains the last AI change line by line', async () => {
    vi.spyOn(api, 'codeView').mockResolvedValue(view);
    const { container } = renderApp(
      <CodeView projectId="my-game" steps={sampleSteps} onEdited={vi.fn()} onUndo={vi.fn()} />,
    );
    expect(await screen.findByText('src/bat.js')).toBeInTheDocument();
    expect(screen.getByText('nouveau fichier')).toBeInTheDocument();
    expect(screen.getByText(/Dernier changement du compagnon : étape 2/)).toBeInTheDocument();
    // AI note (French) and rule-based note (i18n key), glossary words underlined inside the notes.
    const notes = [...container.querySelectorAll('.codeline__note')].map((n) => n.textContent);
    expect(notes[0]).toContain('La vitesse des chauves-souris.');
    // The word "variable" of this note is a glossary word.
    expect(notes[1]).toContain('On crée la variable « tint »');
    expect(container.querySelector('.codeline__note button.gloss')?.textContent).toBe('variable');
    expect(screen.getByRole('button', { name: 'Changer la valeur 150' })).toBeInTheDocument();
    expect(screen.getByText('update();')).toBeInTheDocument();
  });

  it('shows an empty state before the first AI change', async () => {
    vi.spyOn(api, 'codeView').mockResolvedValue({ step: null, files: [] });
    renderApp(<CodeView projectId="my-game" steps={[]} onEdited={vi.fn()} onUndo={vi.fn()} />);
    expect(
      await screen.findByText("Le compagnon n'a pas encore modifié ton jeu."),
    ).toBeInTheDocument();
  });

  it('changes a value, reports it, and can undo it back to the previous step', async () => {
    vi.spyOn(api, 'codeView').mockResolvedValue(view);
    const edit = vi.spyOn(api, 'editCode').mockResolvedValue({
      step: { ...(sampleSteps[0] as Step), id: 'ccccccc', index: 3, kind: 'code' },
      value: '220',
    });
    const onEdited = vi.fn();
    const onUndo = vi.fn().mockResolvedValue(undefined);
    renderApp(
      <CodeView projectId="my-game" steps={sampleSteps} onEdited={onEdited} onUndo={onUndo} />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Changer la valeur 150' }));
    const input = screen.getByLabelText('Nouvelle valeur');
    fireEvent.change(input, { target: { value: '220' } });
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));

    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith('my-game', {
        file: 'src/bat.js',
        line: 1,
        column: 18,
        oldValue: '150',
        newValue: '220',
      }),
    );
    await waitFor(() => expect(onEdited).toHaveBeenCalled());
    expect(await screen.findByText(/150 devient 220/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Annuler ce changement/ }));
    await waitFor(() => expect(onUndo).toHaveBeenCalledWith(sampleSteps[0]));
    await waitFor(() => expect(screen.queryByText(/150 devient 220/)).toBeNull());
  });

  it('checks numbers locally and shows the server error', async () => {
    vi.spyOn(api, 'codeView').mockResolvedValue(view);
    const edit = vi
      .spyOn(api, 'editCode')
      .mockRejectedValue(new ApiClientError('conflict', 'errors:code_stale', 409));
    renderApp(
      <CodeView projectId="my-game" steps={sampleSteps} onEdited={vi.fn()} onUndo={vi.fn()} />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Changer la valeur 150' }));
    fireEvent.change(screen.getByLabelText('Nouvelle valeur'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    expect(await screen.findByText(/Écris un nombre/)).toBeInTheDocument();
    expect(edit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Nouvelle valeur'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    expect(await screen.findByText(/Le code a changé entre-temps/)).toBeInTheDocument();
  });

  it('edits a colour with a colour input', async () => {
    vi.spyOn(api, 'codeView').mockResolvedValue(view);
    const edit = vi.spyOn(api, 'editCode').mockResolvedValue({
      step: { ...(sampleSteps[0] as Step), id: 'ddddddd', index: 3, kind: 'code' },
      value: '#ff0000',
    });
    renderApp(
      <CodeView projectId="my-game" steps={sampleSteps} onEdited={vi.fn()} onUndo={vi.fn()} />,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Changer la valeur #8844cc' }));
    fireEvent.change(screen.getByLabelText('Nouvelle valeur'), { target: { value: '#ff0000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Essayer' }));
    await waitFor(() =>
      expect(edit).toHaveBeenCalledWith(
        'my-game',
        expect.objectContaining({ line: 2, column: 12, oldValue: '#8844cc', newValue: '#ff0000' }),
      ),
    );
  });
});
