import type { Project } from '@game-builder/shared';
import { WIZARD_STEPS } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';

/** Shown on the right while the wizard is running: a little sticker collage of the choices so far. */
export function GamePlaceholder({
  project,
  generating,
}: {
  project: Project;
  generating?: boolean;
}) {
  const { t } = useTranslation();
  const picked = WIZARD_STEPS.flatMap((step) => {
    const answer = project.wizard[step.id];
    if (!answer) return [];
    return answer
      .split(',')
      .filter(Boolean)
      .map((id) => step.choices.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => c !== undefined);
  });
  return (
    <div className={`placeholder${generating ? ' placeholder--busy' : ''}`}>
      <div className="placeholder__stage" aria-hidden="true">
        <span className="placeholder__hero">{project.emoji}</span>
        {picked.map((choice, i) => (
          <span
            key={choice.id}
            className="placeholder__sticker"
            style={{ ['--i' as string]: i, animationDelay: `${i * 90}ms` }}
          >
            {choice.emoji}
          </span>
        ))}
      </div>
      <h2>{t('studio:game.placeholderTitle')}</h2>
      <p>{t('studio:game.placeholderBody')}</p>
    </div>
  );
}
