import {
  INVENTED_THEME_ID,
  WIZARD_STEPS,
  WIZARD_STEP_IDS,
  readThemeSuggestion,
  validChoiceIds,
  viewOf,
  visibleChoices,
  wizardStepsFor,
  type CustomRule,
  type IdeaAnswer,
  type Dimension,
  type GameView,
  type GenerateResponse,
  type Project,
  type ThemeChoice,
  type ThemeSuggestion,
  type WizardAnswers,
  type WizardChoice,
  type WizardStep,
} from '@game-builder/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf, isApiError } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';
import { DidYouKnow, GlossaryText } from '../learning';
import { CustomRules, IdeaQuestions } from './IdeaSteps';
import { HeroStep, chosenHero } from './HeroStep';
import { ChoiceCard, type WizardPreview } from './ChoiceCard';
import { SheetPicture } from './SheetPicture';
import { Spinner } from './Spinner';
import { ThemeCards } from './ThemeCards';

export type { WizardPreview };

interface WizardProps {
  project: Project;
  onProjectChange: (project: Project) => void;
  /** `null` means the server said the game already exists: reload it. */
  onGenerated: (result: GenerateResponse | null) => void;
  onGenerating: (generating: boolean) => void;
  /** The card under the pointer or focus (null when none): shown large in the right panel. */
  onPreview?: (preview: WizardPreview | null) => void;
}

function toAnswers(project: Project): WizardAnswers {
  const answers: WizardAnswers = {};
  for (const id of WIZARD_STEP_IDS) {
    const value = project.wizard[id];
    if (value !== undefined) answers[id] = value;
  }
  // GB-110: `dimension` follows the view; an older project has its view deduced from its genre.
  if (project.wizard.dimension !== undefined) answers.dimension = project.wizard.dimension;
  if (!answers.view) {
    const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
    if (view) answers.view = view;
  }
  if (!answers.dimension && project.dimension) answers.dimension = project.dimension;
  return answers;
}

function firstUnanswered(answers: WizardAnswers): number {
  const steps = wizardStepsFor(answers);
  const index = steps.findIndex((s) => answers[s.id] === undefined);
  return index === -1 ? steps.length - 1 : index;
}

const splitIds = (value: string | undefined) => (value ? value.split(',').filter(Boolean) : []);

/** Rules ticked by default so a game always has a goal (an empty selection disables them all). */
const DEFAULT_RULES = ['collect-coins', 'reach-the-end'];

export function Wizard({
  project,
  onProjectChange,
  onGenerated,
  onGenerating,
  onPreview,
}: WizardProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const answers = useMemo(() => toAnswers(project), [project]);
  const [viewIndex, setViewIndex] = useState(() => firstUnanswered(toAnswers(project)));
  const [genrePick, setGenrePick] = useState<string | null>(project.wizard.genre ?? null);
  const [customText, setCustomText] = useState(project.wizard['genre.customText'] ?? '');
  const [rules, setRules] = useState<string[]>(() =>
    project.wizard.rules !== undefined ? splitIds(project.wizard.rules) : DEFAULT_RULES,
  );
  const [heroMode, setHeroMode] = useState<string | null>(project.wizard.hero ?? null);
  const [heroQuery, setHeroQuery] = useState('');
  const [themes, setThemes] = useState<ThemeChoice[] | null>(null);
  const [suggestion, setSuggestion] = useState<ThemeSuggestion | null>(null);
  const [suggestionFailed, setSuggestionFailed] = useState(false);
  const [themePick, setThemePick] = useState<string | null>(null);
  const [themeText, setThemeText] = useState(project.wizard['theme.customText'] ?? '');
  const [busy, setBusy] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  // "Autre idée" adds the idea step (questions of the AI) and custom rules (GB-003).
  const steps = wizardStepsFor(answers);
  const step = steps[viewIndex] ?? steps[0]!;
  const custom = answers.genre === 'custom';
  const customRules = custom && step.id === 'rules';
  const choices = visibleChoices(step, answers);
  const furthest = firstUnanswered(answers);
  const isLast = viewIndex === steps.length - 1;

  // Theme step: the themes of the (dimension, style), with their live scenes (GB-022).
  const themeStep = step.id === 'theme';
  const dimension = answers.dimension as Dimension | undefined;
  const view = answers.view as GameView | undefined;
  useEffect(() => {
    if (!themeStep || !answers.style) return;
    const controller = new AbortController();
    setThemes(null);
    api
      .themes({ dimension, style: answers.style, genre: answers.genre, view }, controller.signal)
      .then((res) => setThemes(res.themes))
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setThemes([]);
      });
    return () => controller.abort();
  }, [themeStep, dimension, view, answers.style, answers.genre]);

  // "Autre idée": the companion proposes the theme that fits the idea (cached in the project).
  const cachedSuggestion = project.wizard['idea.theme'];
  useEffect(() => {
    if (!themeStep || !custom || !answers.style) return;
    const cached = readThemeSuggestion(project.wizard);
    if (cached && cached.style === answers.style) {
      setSuggestion(cached);
      setSuggestionFailed(false);
      return;
    }
    let cancelled = false;
    setSuggestion(null);
    api
      .ideaTheme(project.id, { locale })
      .then((res) => {
        if (cancelled) return;
        onProjectChange(res.project);
      })
      .catch(() => {
        if (!cancelled) setSuggestionFailed(true);
      });
    return () => {
      cancelled = true;
    };
    // The project object changes on every answer: only these values start a new proposal.
  }, [themeStep, custom, answers.style, project.id, locale, cachedSuggestion]);

  // The proposal pre-selects its card (or the invented-theme panel with the proposed description).
  useEffect(() => {
    if (!suggestion || answers.theme !== undefined) return;
    if (suggestion.themeId === INVENTED_THEME_ID) {
      setThemePick(INVENTED_THEME_ID);
      setThemeText((current) => current || suggestion.customText || '');
    }
  }, [suggestion, answers.theme]);

  // "Autre idée": the hero search starts with words of the idea (e.g. "cuisinier"), not "player".
  const ideaHeroQuery = (custom && readThemeSuggestion(project.wizard)?.heroWords?.[0]) || '';
  useEffect(() => {
    if (ideaHeroQuery) setHeroQuery((current) => current || ideaHeroQuery);
  }, [ideaHeroQuery]);

  // A card that disappears (step change) never fires mouseleave: clear the right-panel preview.
  useEffect(() => onPreview?.(null), [step.id, onPreview]);

  const goTo = (index: number) => {
    setErrorKey(null);
    // The list may grow by one step ("Autre idée" just saved): clamp on the full catalogue.
    setViewIndex(Math.max(0, Math.min(WIZARD_STEPS.length - 1, index)));
  };

  /** Save one answer. Changing an earlier answer drops the later ones (they may no longer apply). */
  const save = useCallback(
    async (
      target: WizardStep,
      value: string,
      text?: string,
      ideaAnswers?: IdeaAnswer[],
    ): Promise<Project | null> => {
      const index = WIZARD_STEPS.findIndex((s) => s.id === target.id);
      const stored = project.wizard[target.id];
      let working = project;
      // Style and theme changes keep the later answers: the server drops the stale theme itself
      // and the hero stays (only its order depends on the theme).
      const keepsLater = target.id === 'style' || target.id === 'theme';
      if (stored !== undefined && stored !== value && !keepsLater) {
        const dropped = WIZARD_STEPS.slice(index + 1).map((s) => s.id as string);
        const hasLater = Object.keys(project.wizard).some((k) =>
          dropped.some((d) => k === d || k.startsWith(`${d}.`)),
        );
        if (hasLater) {
          const kept = Object.fromEntries(
            Object.entries(project.wizard).filter(
              ([k]) => !dropped.some((d) => k === d || k.startsWith(`${d}.`)),
            ),
          );
          working = await api.updateProject(project.id, { wizard: kept });
          setRules(DEFAULT_RULES);
          setHeroMode(null);
        }
      }
      const res = await api.answerWizard(working.id, {
        stepId: target.id,
        value,
        ...(text ? { customText: text } : {}),
        ...(ideaAnswers ? { ideaAnswers } : {}),
      });
      if (target.id === 'style' && stored !== value) {
        setThemePick(null);
        setThemeText('');
        setSuggestion(null);
      }
      onProjectChange(res.project);
      return res.project;
    },
    [project, onProjectChange],
  );

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setErrorKey(null);
    try {
      await action();
    } catch (e) {
      setErrorKey(errorKeyOf(e));
    } finally {
      setBusy(false);
    }
  };

  /** A theme card: a pack theme is saved at once, the invented one opens its description. */
  const pickTheme = (id: string) => {
    if (busy) return;
    if (id === INVENTED_THEME_ID) {
      setThemePick(INVENTED_THEME_ID);
      return;
    }
    setThemePick(null);
    void run(async () => {
      await save(step, id);
      goTo(viewIndex + 1);
    });
  };

  const continueInvented = () =>
    run(async () => {
      await save(step, INVENTED_THEME_ID, themeText.trim());
      goTo(viewIndex + 1);
    });

  const continueSuggested = () =>
    run(async () => {
      if (!suggestion) return;
      await save(step, suggestion.themeId, suggestion.customText);
      goTo(viewIndex + 1);
    });

  const pickSingle = (choice: WizardChoice) => {
    if (busy) return;
    if (step.id === 'genre' && choice.id === 'custom') {
      setGenrePick('custom');
      return;
    }
    if (step.id === 'genre') setGenrePick(choice.id);
    void run(async () => {
      await save(step, choice.id);
      if (step.id === 'hero') setHeroMode(choice.id);
      else goTo(viewIndex + 1);
    });
  };

  const continueCustom = () =>
    run(async () => {
      await save(step, 'custom', customText.trim());
      goTo(viewIndex + 1);
    });

  const answerIdea = (ideaAnswers: IdeaAnswer[]) =>
    run(async () => {
      await save(step, 'answered', undefined, ideaAnswers);
      goTo(viewIndex + 1);
    });

  /** Custom rules arrived: tick them all unless the child already chose. */
  const onCustomRules = (list: CustomRule[]) => {
    const ids = list.map((r) => r.id);
    setRules((current) => {
      const kept = current.filter((r) => ids.includes(r));
      return project.wizard.rules !== undefined && kept.length ? kept : ids;
    });
  };

  const generate = () =>
    run(async () => {
      const valid = validChoiceIds(step, project.wizard);
      await save(step, rules.filter((r) => valid.includes(r)).join(','));
      setGenerating(true);
      onGenerating(true);
      try {
        onGenerated(await api.generate(project.id));
      } catch (e) {
        if (isApiError(e) && e.code === 'conflict') onGenerated(null);
        else throw e;
      } finally {
        setGenerating(false);
        onGenerating(false);
      }
    });

  const toggleRule = (id: string) =>
    setRules((list) => (list.includes(id) ? list.filter((r) => r !== id) : [...list, id]));

  if (generating) {
    return (
      <div className="wizard wizard--busy">
        <div className="wizard__generating">
          <span className="wizard__spark" aria-hidden="true">
            ✨
          </span>
          <Spinner label={t('wizard:ui.generating')} />
          <p className="muted">{t('wizard:ui.generatingHint')}</p>
        </div>
      </div>
    );
  }

  const isSelected = (choice: WizardChoice): boolean => {
    if (step.kind === 'multi') return rules.includes(choice.id);
    if (step.id === 'genre') return genrePick === choice.id;
    return answers[step.id] === choice.id;
  };

  return (
    <div className="wizard">
      <nav
        className="wizard__progress"
        aria-label={t('wizard:ui.progress', { current: viewIndex + 1, total: steps.length })}
      >
        {steps.map((s, i) => (
          <button
            key={s.id}
            type="button"
            className={`wizard__dot${i === viewIndex ? ' is-current' : ''}${answers[s.id] !== undefined ? ' is-done' : ''}`}
            disabled={i > furthest}
            aria-current={i === viewIndex ? 'step' : undefined}
            aria-label={t('wizard:ui.stepName', { index: i + 1, title: t(s.titleKey) })}
            onClick={() => goTo(i)}
          >
            {answers[s.id] !== undefined && i !== viewIndex ? '✓' : i + 1}
          </button>
        ))}
      </nav>

      <header className="wizard__head">
        <p className="wizard__count">
          {t('wizard:ui.progress', { current: viewIndex + 1, total: steps.length })}
        </p>
        <h2 className="wizard__title">
          <GlossaryText text={t(step.titleKey)} />
        </h2>
        <p className="wizard__explain">
          <GlossaryText
            text={t(
              step.id === 'hero' && dimension === '3d' ? 'wizard:hero.explain3d' : step.explainKey,
            )}
          />
        </p>
      </header>

      {themeStep && (
        <ThemeCards
          themes={themes}
          answers={answers}
          suggestion={suggestion}
          suggestionFailed={suggestionFailed}
          custom={custom}
          picked={themePick}
          text={themeText}
          onText={setThemeText}
          busy={busy}
          dimension={dimension}
          view={view}
          choices={choices}
          onPick={pickTheme}
          onPreview={onPreview}
          onContinueInvented={() => void continueInvented()}
          onContinueSuggested={() => void continueSuggested()}
        />
      )}

      {step.kind !== 'questions' && !customRules && !themeStep && (
        <div
          className={`wizard-choices wizard-choices--${step.kind}`}
          role={step.kind === 'multi' ? 'group' : 'radiogroup'}
          aria-label={t(step.titleKey)}
        >
          {choices.map((choice, i) => (
            <ChoiceCard
              key={choice.id}
              choice={choice}
              index={i}
              kind={step.kind === 'multi' ? 'multi' : 'single'}
              stepId={step.id}
              selected={isSelected(choice)}
              disabled={busy}
              dimension={answers.dimension as Dimension | undefined}
              view={view}
              genre={answers.genre}
              visualStyle={answers.style}
              onPreview={onPreview}
              onClick={() => (step.kind === 'multi' ? toggleRule(choice.id) : pickSingle(choice))}
            />
          ))}
        </div>
      )}

      {step.kind === 'questions' && (
        <IdeaQuestions
          key={project.wizard['genre.customText'] ?? ''}
          project={project}
          disabled={busy}
          onProjectChange={onProjectChange}
          onAnswered={(list) => void answerIdea(list)}
        />
      )}

      {customRules && (
        <CustomRules
          key={project.wizard['idea.answers'] ?? ''}
          project={project}
          disabled={busy}
          onProjectChange={onProjectChange}
          onLoaded={onCustomRules}
        >
          {(list) => (
            <div
              className="wizard-choices wizard-choices--multi"
              role="group"
              aria-label={t(step.titleKey)}
            >
              {list.map((rule, i) => (
                <ChoiceCard
                  key={rule.id}
                  choice={{ id: rule.id, emoji: rule.emoji, labelKey: '', explainKey: '' }}
                  text={{ label: rule.label, explain: rule.explain }}
                  index={i}
                  kind="multi"
                  stepId={step.id}
                  selected={rules.includes(rule.id)}
                  disabled={busy}
                  dimension={answers.dimension as Dimension | undefined}
                  view={view}
                  onPreview={onPreview}
                  onClick={() => toggleRule(rule.id)}
                />
              ))}
            </div>
          )}
        </CustomRules>
      )}

      {step.id === 'genre' && genrePick === 'custom' && (
        <div className="wizard__custom">
          <label htmlFor="genre-custom">{t('wizard:ui.customLabel')}</label>
          <textarea
            id="genre-custom"
            rows={3}
            maxLength={500}
            value={customText}
            placeholder={t('wizard:ui.customPlaceholder')}
            onChange={(e) => setCustomText(e.target.value)}
          />
          <button
            type="button"
            className="btn btn--primary"
            disabled={busy || customText.trim().length === 0}
            onClick={() => void continueCustom()}
          >
            {t('wizard:ui.next')}
          </button>
        </div>
      )}

      {step.id === 'hero' && (
        <HeroStep
          project={project}
          mode={heroMode}
          dimension={answers.dimension as Dimension | undefined}
          view={view}
          genre={answers.genre}
          theme={answers.theme}
          style={answers.style}
          busy={busy}
          query={heroQuery}
          onQuery={setHeroQuery}
          onChanged={async () => onProjectChange(await api.getProject(project.id))}
          onNext={() => goTo(viewIndex + 1)}
          onMode={(mode, query) => {
            if (query !== undefined) setHeroQuery(query);
            void run(async () => {
              await save(step, mode);
              setHeroMode(mode);
            });
          }}
          onGenerate={(text) =>
            run(async () => {
              await save(step, 'generate', text);
              goTo(viewIndex + 1);
            })
          }
          onError={setErrorKey}
        />
      )}

      {step.kind === 'multi' && (
        <p className="muted">
          <GlossaryText text={t('wizard:ui.rulesHint')} />
        </p>
      )}
      {isLast && custom && (
        <p className="muted">
          <GlossaryText text={t('wizard:ui.buildHint')} />
        </p>
      )}

      <DidYouKnow className="wizard__fact" context={{ wizardStep: step.id }} />

      {isLast && (
        <section className="wizard__summary" aria-label={t('wizard:ui.summary.title')}>
          <h3>{t('wizard:ui.summary.title')}</h3>
          <ul>
            {steps
              .filter(
                (s) => s.id !== step.id && s.kind !== 'questions' && answers[s.id] !== undefined,
              )
              .map((s) => {
                const value = answers[s.id] as string;
                const customIdea = s.id === 'genre' && value === 'custom';
                if (s.id === 'hero') {
                  const hero = chosenHero(project, locale);
                  const text = hero
                    ? hero.name
                      ? t('wizard:ui.summary.hero', { name: hero.name })
                      : t('wizard:ui.summary.heroDrawing')
                    : value === 'generate'
                      ? t('wizard:ui.summary.heroGenerate', {
                          text: project.wizard['hero.customText'] ?? '',
                        })
                      : t('wizard:ui.summary.heroNone');
                  return (
                    <li key={s.id} className="wizard__summary-hero">
                      {hero && (
                        <SheetPicture
                          className="wizard__summary-img"
                          src={hero.image.startsWith('/') ? hero.image : `/assets/${hero.image}`}
                          rect={hero.rect}
                          keyColor={hero.keyColor}
                        />
                      )}
                      <GlossaryText text={text} />
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => goTo(steps.findIndex((x) => x.id === 'hero'))}
                      >
                        {t('wizard:ui.hero.change')}
                      </button>
                    </li>
                  );
                }
                return (
                  <li key={s.id}>
                    <GlossaryText
                      text={
                        customIdea
                          ? t('wizard:ui.summary.idea', {
                              idea: project.wizard['genre.customText'] ?? value,
                            })
                          : t(`wizard:${s.id}.choices.${value}.label`, { defaultValue: value })
                      }
                    />
                  </li>
                );
              })}
          </ul>
        </section>
      )}

      {errorKey && (
        <p className="field-error" role="alert">
          {translateErrorKey(t, errorKey)}
        </p>
      )}

      <footer className="wizard__foot">
        {viewIndex > 0 ? (
          <button
            type="button"
            className="btn btn--ghost"
            disabled={busy}
            onClick={() => goTo(viewIndex - 1)}
          >
            ← {t('wizard:ui.back')}
          </button>
        ) : (
          <span />
        )}
        {isLast && step.kind === 'multi' && (
          <button
            type="button"
            className="btn btn--primary btn--big"
            // A custom idea is built only once its rules are known (never a default game).
            disabled={busy || (customRules && !project.wizard['idea.rules'])}
            onClick={() => void generate()}
          >
            🚀 {t('wizard:ui.create')}
          </button>
        )}
        {!isLast &&
          answers[step.id] !== undefined &&
          step.id !== 'genre' &&
          heroMode !== 'upload' &&
          heroMode !== 'generate' && (
            <button type="button" className="btn" onClick={() => goTo(viewIndex + 1)}>
              {t('wizard:ui.next')} →
            </button>
          )}
      </footer>
    </div>
  );
}
