import type { CodeEditResponse, Project, Step } from '@game-builder/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CodeView } from './CodeView';
import { GameSheet } from './GameSheet';

interface LearnPanelProps {
  project: Project;
  projectId: string;
  steps: Step[];
  onCodeEdited: (result: CodeEditResponse) => void | Promise<void>;
  onCodeUndo: (step: Step) => Promise<void>;
}

type Section = 'sheet' | 'code';

/** "Understand" tab: how the game is built, and its code explained. */
export function LearnPanel({
  project,
  projectId,
  steps,
  onCodeEdited,
  onCodeUndo,
}: LearnPanelProps) {
  const { t } = useTranslation();
  const [section, setSection] = useState<Section>('sheet');
  return (
    <div className="learn-panel">
      <div
        className="segmented learn-panel__switch"
        role="radiogroup"
        aria-label={t('studio:tabs.learn')}
      >
        {(['sheet', 'code'] as const).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={section === id}
            className="segmented__btn"
            onClick={() => setSection(id)}
          >
            {id === 'sheet' ? '🧩' : '🔍'} {t(`learn:${id}.tab`)}
          </button>
        ))}
      </div>
      {section === 'sheet' ? (
        <GameSheet project={project} />
      ) : (
        <CodeView projectId={projectId} steps={steps} onEdited={onCodeEdited} onUndo={onCodeUndo} />
      )}
    </div>
  );
}
