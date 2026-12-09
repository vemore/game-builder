import type { Project } from '@game-builder/shared';
import { WIZARD_STEPS, previewFor, viewOf } from '@game-builder/shared';
import { useTranslation } from 'react-i18next';
import { PreviewMedia } from './PreviewMedia';
import { ThemeScene } from './ThemeScene';
import type { WizardPreview } from './Wizard';

/** The picked choices, in wizard order, as readable chips. */
function pickedChoices(project: Project) {
  return WIZARD_STEPS.flatMap((step) => {
    const answer = project.wizard[step.id];
    if (!answer) return [];
    return answer
      .split(',')
      .filter(Boolean)
      .map((id) => ({
        step,
        // Pack themes are not in the static catalogue: their label key follows the convention.
        choice:
          step.choices.find((c) => c.id === id) ??
          (step.id === 'theme'
            ? {
                id,
                emoji: '🌍',
                labelKey: `wizard:theme.choices.${id}.label`,
                explainKey: `wizard:theme.choices.${id}.explain`,
              }
            : undefined),
      }))
      .filter((p): p is { step: typeof step; choice: NonNullable<typeof p.choice> } => !!p.choice);
  });
}

/**
 * Shown on the right while the wizard is running (GB-001): a big preview of the card under the
 * pointer, or of the last choice made, then the choices so far as labelled chips.
 */
export function GamePlaceholder({
  project,
  generating,
  hovered,
}: {
  project: Project;
  generating?: boolean;
  /** The card the child is looking at (hover or focus), if any. */
  hovered?: WizardPreview | null;
}) {
  const { t } = useTranslation();
  const picked = pickedChoices(project);
  // Without a card under the pointer, show the most recent choice that has a preview.
  const last = [...picked]
    .reverse()
    .map(({ step, choice }) => ({
      step,
      choice,
      preview: previewFor(
        step.id,
        choice.id,
        project.dimension,
        project.genre,
        project.style,
        viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension }),
      ),
    }))
    // A theme scene needs the data of its card: only a hovered card can show it.
    .find((p) => p.preview !== null && p.preview.kind !== 'scene');
  const shown: WizardPreview | null =
    hovered ??
    (last?.preview
      ? {
          preview: last.preview,
          label: t(last.choice.labelKey),
          explain: t(last.choice.explainKey),
        }
      : null);

  return (
    <div className={`placeholder${generating ? ' placeholder--busy' : ''}`}>
      <figure className="placeholder__stage">
        {shown && !generating ? (
          <>
            <div className="placeholder__screen">
              {shown.scene ? (
                <ThemeScene key={shown.preview.id} choice={shown.scene} />
              ) : (
                <PreviewMedia
                  key={shown.preview.id}
                  preview={shown.preview}
                  className="placeholder__media"
                />
              )}
            </div>
            <figcaption className="placeholder__caption" aria-live="polite">
              <strong>{shown.label}</strong>
              <span>{shown.explain}</span>
            </figcaption>
          </>
        ) : (
          <span className="placeholder__hero" aria-hidden="true">
            {project.emoji}
          </span>
        )}
      </figure>
      {picked.length > 0 && (
        <ul className="placeholder__chips" aria-label={t('studio:game.placeholderPicked')}>
          {picked.map(({ step, choice }, i) => (
            <li
              key={`${step.id}-${choice.id}`}
              className="placeholder__chip"
              style={{ ['--i' as string]: i }}
            >
              {t(choice.labelKey)}
            </li>
          ))}
        </ul>
      )}
      <h2>{t('studio:game.placeholderTitle')}</h2>
      <p>{t('studio:game.placeholderBody')}</p>
    </div>
  );
}
