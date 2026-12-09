import {
  INVENTED_THEME_ID,
  type Dimension,
  type GameView,
  type ThemeChoice,
  type ThemeSuggestion,
  type WizardAnswers,
  type WizardChoice,
} from '@game-builder/shared';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceCard, type WizardPreview } from './ChoiceCard';
import { Spinner } from './Spinner';

export interface ThemeCardsProps {
  /** Themes of the style, null while loading. */
  themes: ThemeChoice[] | null;
  answers: WizardAnswers;
  /** The companion's proposal ("Autre idée" in the wizard); absent in the studio panel. */
  suggestion?: ThemeSuggestion | null;
  suggestionFailed?: boolean;
  custom?: boolean;
  /** `invented` while its description panel is open. */
  picked: string | null;
  text: string;
  onText: (text: string) => void;
  busy: boolean;
  dimension: Dimension | undefined;
  view?: GameView | undefined;
  /** The static choices of the step (the invented theme). */
  choices: WizardChoice[];
  onPick: (id: string) => void;
  onPreview?: ((preview: WizardPreview | null) => void) | undefined;
  onContinueInvented: () => void;
  onContinueSuggested?: () => void;
  /** The card of the chosen theme cannot be clicked again (studio panel, GB-098). */
  lockChosen?: boolean;
  /** Label of the button under the description of the invented theme (default "Suivant"). */
  continueLabel?: string;
}

/**
 * The theme step (GB-022): one card per theme of the chosen style, each with a small live scene
 * of its own packs, then "Thème inventé" with a free description. With "Autre idée" the companion's
 * proposal comes first, pre-selected, with its reason.
 */
export function ThemeCards(props: ThemeCardsProps) {
  const { t } = useTranslation();
  const { themes, answers, picked, busy, dimension, view } = props;
  const suggestion = props.suggestion ?? null;
  const custom = props.custom ?? false;
  const chosen = answers.theme;
  const suggestedId = suggestion?.themeId;
  const proposed = chosen === undefined ? suggestedId : undefined;
  const ordered = useMemo(() => {
    if (!themes) return [];
    return [...themes].sort((a, b) => Number(b.id === suggestedId) - Number(a.id === suggestedId));
  }, [themes, suggestedId]);
  const invented = props.choices.find((c) => c.id === INVENTED_THEME_ID);
  const inventedOpen = picked === INVENTED_THEME_ID || chosen === INVENTED_THEME_ID;
  return (
    <>
      {custom && suggestion && chosen === undefined && (
        <p className="theme-suggestion" role="status">
          <strong>{t('wizard:ui.theme.suggested')}</strong>
          {suggestion.reason
            ? ` ${t('wizard:ui.theme.reason', { reason: suggestion.reason })}`
            : ''}
        </p>
      )}
      {custom && props.suggestionFailed && !suggestion && chosen === undefined && (
        <p className="muted theme-note">{t('wizard:ui.theme.resting')}</p>
      )}
      {themes === null && <Spinner label={t('wizard:ui.theme.loading')} />}
      {themes !== null && themes.length === 0 && (
        <p className="muted theme-note">{t('wizard:ui.theme.none')}</p>
      )}
      <div
        className="wizard-choices wizard-choices--single"
        role="radiogroup"
        aria-label={t('wizard:theme.title')}
      >
        {ordered.map((theme, i) => {
          return (
            <ChoiceCard
              key={`${theme.style}-${theme.id}`}
              choice={{
                id: theme.id,
                emoji: '🌍',
                labelKey: `wizard:theme.choices.${theme.id}.label`,
                explainKey: `wizard:theme.choices.${theme.id}.explain`,
              }}
              index={i}
              kind="single"
              stepId="theme"
              selected={chosen === theme.id || proposed === theme.id}
              disabled={busy || (props.lockChosen === true && chosen === theme.id)}
              dimension={dimension}
              view={view}
              scene={theme}
              {...(proposed === theme.id && chosen === undefined
                ? { badge: t('wizard:ui.theme.suggested') }
                : {})}
              onPreview={props.onPreview}
              onClick={() => props.onPick(theme.id)}
            />
          );
        })}
        {invented && (
          <ChoiceCard
            key={invented.id}
            choice={invented}
            index={ordered.length}
            kind="single"
            stepId="theme"
            selected={chosen === INVENTED_THEME_ID || picked === INVENTED_THEME_ID}
            disabled={busy}
            dimension={dimension}
            view={view}
            onPreview={props.onPreview}
            onClick={() => props.onPick(INVENTED_THEME_ID)}
          />
        )}
      </div>
      {inventedOpen && (
        <div className="wizard__custom">
          <label htmlFor="theme-custom">{t('wizard:ui.theme.describeLabel')}</label>
          <textarea
            id="theme-custom"
            rows={3}
            maxLength={300}
            value={props.text}
            placeholder={t('wizard:ui.theme.describe')}
            onChange={(e) => props.onText(e.target.value)}
          />
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy}
            onClick={props.onContinueInvented}
          >
            {props.continueLabel ?? t('wizard:ui.next')}
          </button>
        </div>
      )}
      {!inventedOpen && proposed !== undefined && proposed !== INVENTED_THEME_ID && (
        <button
          type="button"
          className="btn btn--primary"
          disabled={busy}
          onClick={props.onContinueSuggested}
        >
          {t('wizard:ui.next')} →
        </button>
      )}
    </>
  );
}
