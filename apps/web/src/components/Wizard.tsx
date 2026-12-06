import {
  WIZARD_STEPS,
  WIZARD_STEP_IDS,
  assetUrl,
  humanizeAssetName,
  validChoiceIds,
  visibleChoices,
  wizardStepsFor,
  type CustomRule,
  type IdeaAnswer,
  type AssetManifestEntry,
  type Dimension,
  type GenerateResponse,
  type Project,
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
import { Spinner } from './Spinner';
import { UploadButton } from './UploadButton';

interface WizardProps {
  project: Project;
  onProjectChange: (project: Project) => void;
  /** `null` means the server said the game already exists: reload it. */
  onGenerated: (result: GenerateResponse | null) => void;
  onGenerating: (generating: boolean) => void;
}

function toAnswers(project: Project): WizardAnswers {
  const answers: WizardAnswers = {};
  for (const id of WIZARD_STEP_IDS) {
    const value = project.wizard[id];
    if (value !== undefined) answers[id] = value;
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

export function Wizard({ project, onProjectChange, onGenerated, onGenerating }: WizardProps) {
  const { t } = useTranslation();
  const answers = useMemo(() => toAnswers(project), [project]);
  const [viewIndex, setViewIndex] = useState(() => firstUnanswered(toAnswers(project)));
  const [genrePick, setGenrePick] = useState<string | null>(project.wizard.genre ?? null);
  const [customText, setCustomText] = useState(project.wizard['genre.customText'] ?? '');
  const [rules, setRules] = useState<string[]>(() =>
    project.wizard.rules !== undefined ? splitIds(project.wizard.rules) : DEFAULT_RULES,
  );
  const [heroMode, setHeroMode] = useState<string | null>(project.wizard.hero ?? null);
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
      if (stored !== undefined && stored !== value) {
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
          <GlossaryText text={t(step.explainKey)} />
        </p>
      </header>

      {step.kind !== 'questions' && !customRules && (
        <div
          className={`choices choices--${step.kind}`}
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
            <div className="choices choices--multi" role="group" aria-label={t(step.titleKey)}>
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

      {step.id === 'hero' && heroMode === 'library' && (
        <HeroPicker
          projectId={project.id}
          dimension={answers.dimension as Dimension | undefined}
          onDone={() => goTo(viewIndex + 1)}
          onError={setErrorKey}
        />
      )}
      {step.id === 'hero' && heroMode === 'upload' && (
        <div className="hero-upload">
          <h3>{t('wizard:ui.hero.uploadTitle')}</h3>
          <p className="muted">{t('wizard:ui.hero.uploadHint')}</p>
          <UploadButton
            projectId={project.id}
            label={t('studio:upload.button')}
            onUploaded={(res) =>
              void run(async () => {
                await api.setSlot(project.id, 'hero', { uploadPath: res.upload.path });
                goTo(viewIndex + 1);
              })
            }
          />
          <button type="button" className="btn btn--ghost" onClick={() => goTo(viewIndex + 1)}>
            {t('wizard:ui.hero.skip')}
          </button>
        </div>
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
          heroMode !== 'upload' && (
            <button type="button" className="btn" onClick={() => goTo(viewIndex + 1)}>
              {t('wizard:ui.next')} →
            </button>
          )}
      </footer>
    </div>
  );
}

const previewCache = new Map<string, AssetManifestEntry | null>();

/** Real asset used as card illustration when the library has one (falls back to the emoji). */
function usePreviewAsset(tags: readonly string[] | undefined, enabled: boolean) {
  const cacheKey = tags?.join('+') ?? '';
  const [entry, setEntry] = useState<AssetManifestEntry | null>(previewCache.get(cacheKey) ?? null);
  useEffect(() => {
    if (!enabled || !tags || tags.length === 0 || previewCache.has(cacheKey)) return;
    const controller = new AbortController();
    api
      .searchAssets({ tag: [...tags], kind: 'sprite', limit: 1 }, controller.signal)
      .then((res) => {
        const found = res.entries[0] ?? null;
        previewCache.set(cacheKey, found);
        setEntry(found);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [cacheKey, tags, enabled]);
  return entry;
}

interface ChoiceCardProps {
  choice: WizardChoice;
  /** Literal texts (custom rules written by the AI) instead of the i18n keys of the choice. */
  text?: { label: string; explain: string };
  index: number;
  kind: 'single' | 'multi';
  stepId: string;
  selected: boolean;
  disabled: boolean;
  dimension: Dimension | undefined;
  onClick: () => void;
}

/** Template whose thumbnail illustrates a card when no real asset does (dimension, genre, 3D styles). */
function thumbnailTemplate(
  stepId: string,
  choice: WizardChoice,
  dimension: Dimension | undefined,
): string | undefined {
  if (stepId === 'dimension') return choice.id === '3d' ? 'explore-3d' : 'platformer-2d';
  if (stepId === 'genre') return choice.templates?.[0];
  if (stepId === 'style' && dimension === '3d') return 'explore-3d';
  return undefined;
}

function ChoiceCard({
  choice,
  text,
  index,
  kind,
  stepId,
  selected,
  disabled,
  dimension,
  onClick,
}: ChoiceCardProps) {
  const { t } = useTranslation();
  const preview = usePreviewAsset(choice.previewTags, dimension !== '3d');
  const thumbnail = thumbnailTemplate(stepId, choice, dimension);
  return (
    <button
      type="button"
      role={kind === 'multi' ? 'checkbox' : 'radio'}
      aria-checked={selected}
      className={`choice${selected ? ' is-selected' : ''}`}
      style={{ ['--i' as string]: index }}
      disabled={disabled}
      onClick={onClick}
    >
      <span className="choice__art" aria-hidden="true">
        {preview ? (
          <img src={assetUrl(preview)} alt="" className="choice__img" />
        ) : thumbnail ? (
          <img
            src={`/templates/${thumbnail}/thumbnail.svg`}
            alt=""
            className="choice__thumb"
            loading="lazy"
          />
        ) : (
          <span className="choice__emoji">{choice.emoji}</span>
        )}
      </span>
      <span className="choice__label">
        <GlossaryText nested text={text ? text.label : t(choice.labelKey)} />
      </span>
      <span className="choice__explain">
        <GlossaryText nested text={text ? text.explain : t(choice.explainKey)} />
      </span>
      {selected && (
        <span className="choice__badge">{kind === 'multi' ? '✓' : t('wizard:ui.selected')}</span>
      )}
    </button>
  );
}

interface HeroPickerProps {
  projectId: string;
  dimension: Dimension | undefined;
  onDone: () => void;
  onError: (key: string | null) => void;
}

/** Manifest tag of playable characters (assets-tools tags Kenney heroes "player" / "character"). */
const HERO_TAG = { sprite: 'player', model: 'character' } as const;

function HeroPicker({ projectId, dimension, onDone, onError }: HeroPickerProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const [q, setQ] = useState('');
  const [entries, setEntries] = useState<AssetManifestEntry[] | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const kind = dimension === '3d' ? 'model' : 'sprite';

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .searchAssets(
          { kind, limit: 24, ...(q.trim() ? { q: q.trim() } : { tag: [HERO_TAG[kind]] }) },
          controller.signal,
        )
        .then(async (res) => {
          // No hero-tagged asset: fall back to any asset of that kind.
          if (res.entries.length === 0 && !q.trim()) {
            return api.searchAssets({ kind, limit: 24 }, controller.signal);
          }
          return res;
        })
        .then((res) => setEntries(res.entries))
        .catch((e: unknown) => {
          if (e instanceof DOMException && e.name === 'AbortError') return;
          setEntries([]);
        });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, kind]);

  const choose = async (entry: AssetManifestEntry) => {
    setSaving(entry.id);
    onError(null);
    try {
      await api.setSlot(projectId, 'hero', { assetId: entry.id });
      onDone();
    } catch {
      onError('wizard:ui.hero.settingError');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="hero-picker">
      <label className="hero-picker__search">
        <span className="visually-hidden">{t('wizard:ui.hero.searchLabel')}</span>
        <input
          type="search"
          value={q}
          placeholder={t('wizard:ui.hero.searchPlaceholder')}
          onChange={(e) => setQ(e.target.value)}
        />
      </label>
      {entries === null && <Spinner label={t('wizard:ui.hero.loading')} />}
      {entries !== null && entries.length === 0 && (
        <p className="muted">
          <GlossaryText
            text={
              q.trim() ? t('wizard:ui.hero.noMatch', { q: q.trim() }) : t('wizard:ui.hero.empty')
            }
          />
        </p>
      )}
      {entries !== null && entries.length > 0 && (
        <ul className="hero-grid">
          {entries.map((entry) => {
            const name = humanizeAssetName(entry.id, locale);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  className="hero-tile"
                  disabled={saving !== null}
                  aria-label={t('wizard:ui.hero.pick', { name })}
                  onClick={() => void choose(entry)}
                >
                  {kind === 'sprite' ? (
                    <img src={assetUrl(entry)} alt="" loading="lazy" />
                  ) : (
                    <span className="hero-tile__emoji" aria-hidden="true">
                      🧸
                    </span>
                  )}
                  <span className="hero-tile__name">{name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button type="button" className="btn btn--ghost" onClick={onDone}>
        {t('wizard:ui.hero.skip')}
      </button>
    </div>
  );
}
