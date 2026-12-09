import {
  configToValues,
  type CodeEditResponse,
  type GameConfig,
  type GameConfigValues,
  type Project,
  type Step,
} from '@game-builder/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { Companion } from '../components/Companion';
import { GamePanel } from '../components/GamePanel';
import { GamePlaceholder } from '../components/GamePlaceholder';
import type { GameFrameHandle } from '../components/GameFrame';
import { Header } from '../components/Header';
import { QuotaBanner } from '../components/QuotaBanner';
import { Spinner } from '../components/Spinner';
import { SplitPane } from '../components/SplitPane';
import { useToast } from '../components/Toast';
import { Wizard, type WizardPreview } from '../components/Wizard';
import { useAutoFix } from '../hooks/useAutoFix';
import { useChat } from '../hooks/useChat';
import { useQuota } from '../hooks/useQuota';
import { useStudio } from '../hooks/useStudio';
import { translateErrorKey } from '../i18n/keys';
import { useLocale } from '../i18n/useLocale';
import { extractConcepts, useGlossaryGame, useLearning } from '../learning';

export function StudioPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const studio = useStudio(id);
  const { load } = studio;

  const title = studio.project && (
    <span className="project-title">
      <span aria-hidden="true">{studio.project.emoji}</span> {studio.project.name}
    </span>
  );

  if (load.state === 'loading') {
    return (
      <div className="app">
        <Header />
        <main className="center-screen">
          <Spinner label={t('common:loading')} />
        </main>
      </div>
    );
  }
  if (load.state === 'not_found' || load.state === 'error' || !studio.project || !id) {
    return (
      <div className="app">
        <Header />
        <main className="center-screen">
          <div className="card card--notice">
            <h1>{load.state === 'error' ? t('errors:internal') : t('common:notFound.title')}</h1>
            <p>
              {load.state === 'error'
                ? translateErrorKey(t, load.messageKey)
                : t('common:notFound.body')}
            </p>
            <div className="row">
              {load.state === 'error' && (
                <button type="button" className="btn" onClick={studio.reload}>
                  {t('common:actions.retry')}
                </button>
              )}
              <Link to="/" className="btn btn--primary">
                {t('common:actions.home')}
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return <StudioWorkspace id={id} studio={studio} headerTitle={title} />;
}

interface WorkspaceProps {
  id: string;
  studio: ReturnType<typeof useStudio>;
  headerTitle: React.ReactNode;
}

function StudioWorkspace({ id, studio, headerTitle }: WorkspaceProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const toast = useToast();
  const frame = useRef<GameFrameHandle>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [hovered, setHovered] = useState<WizardPreview | null>(null);
  const quota = useQuota();
  const { project, config, steps } = studio;
  const { record } = useLearning();
  useGlossaryGame(project?.name ?? null);

  // Home thumbnail (GB-001): a picture of the running game, refreshed after each validated step.
  const captureTimer = useRef<number | null>(null);
  const scheduleCapture = useCallback(
    (delay: number) => {
      if (captureTimer.current !== null) window.clearTimeout(captureTimer.current);
      captureTimer.current = window.setTimeout(() => {
        captureTimer.current = null;
        void frame.current
          ?.captureScreenshot(480)
          .then((dataUrl) => (dataUrl ? api.saveThumbnail(id, { dataUrl }) : undefined))
          .catch(() => undefined);
      }, delay);
    },
    [id],
  );
  useEffect(
    () => () => {
      if (captureTimer.current !== null) window.clearTimeout(captureTimer.current);
    },
    [],
  );
  // A fresh game document: wait a little so the first seconds of play are on screen.
  const onGameReady = useCallback(() => scheduleCapture(3000), [scheduleCapture]);
  // A step was validated without reloading the game (sliders, hero change...): capture again.
  const latestStep = steps[0]?.id;
  const seenStep = useRef(latestStep);
  useEffect(() => {
    if (seenStep.current === latestStep) return;
    seenStep.current = latestStep;
    if (config) scheduleCapture(1500);
  }, [latestStep, config, scheduleCapture]);

  // The game is rebuilt on disk by the AI, a restore or a hero change: reload the iframe.
  const reloadGame = useCallback(() => setReloadKey((k) => k + 1), []);

  const afterChange = useCallback(async () => {
    await Promise.all([studio.refreshSteps(), studio.refreshConfig()]);
  }, [studio]);

  const turnDone = useRef<(reloaded: boolean) => void>(() => undefined);
  const chat = useChat({
    projectId: id,
    locale,
    onResync: async () => {
      // The turn's final event was missed: read what it left behind (GB-116).
      const before = studio.steps[0]?.id;
      const [fresh] = await Promise.all([
        studio.refreshSteps(),
        studio.refreshConfig(),
        api
          .getProject(id)
          .then(studio.setProject)
          .catch(() => undefined),
      ]);
      if (fresh && fresh[0]?.id !== before) {
        reloadGame();
        scheduleCapture(1500);
      }
    },
    onDone: ({ step, reloadGame: mustReload, text, hidden }) => {
      if (step) {
        void afterChange();
        // A custom game may just have been built: its technology is in the project (GB-003).
        api
          .getProject(id)
          .then(studio.setProject)
          .catch(() => undefined);
        record({ type: 'aiChange' });
        for (const concept of extractConcepts(text)) record({ type: 'concept', text: concept });
      }
      if (mustReload) reloadGame();
      // An automatic repair turn never arms another one (even when read after a reconnection).
      turnDone.current(mustReload && !hidden);
    },
  });

  // Toast when the companion comes back.
  const wasPaused = useRef(false);
  const paused = quota.status ? !quota.status.available : false;
  const chatPaused = chat.quotaPause !== null;
  const effectivePause = paused || chatPaused;
  useEffect(() => {
    if (wasPaused.current && !effectivePause) toast.show(t('quota:resumed'), 'success');
    wasPaused.current = effectivePause;
  }, [effectivePause, toast, t]);

  const autoFix = useAutoFix({ chat, quotaPaused: effectivePause });
  turnDone.current = autoFix.onTurnDone;

  const resumeAt = chat.quotaPause?.resumeAt ?? quota.status?.resumeAt ?? null;

  const values: GameConfigValues | null = useMemo(
    () => (config ? configToValues(config) : null),
    [config],
  );

  const onLiveChange = useCallback(
    (changed: GameConfigValues) => {
      studio.patchValues(changed);
      frame.current?.sendConfig(changed);
    },
    [studio],
  );

  const onSaved = useCallback(
    (saved: GameConfig, step: Step | null) => {
      studio.setConfig(saved);
      if (step) void studio.refreshSteps();
    },
    [studio],
  );

  const onRestore = useCallback(
    async (step: Step, undoStepId?: string) => {
      setRestoring(true);
      try {
        const res = await api.restore(id, step.id, undoStepId ? { undoStepId } : undefined);
        studio.setProject(res.project);
        // Restoring a step from before generation leaves no game: back to the wizard.
        studio.setConfig(res.config.params.length ? res.config : null);
        await studio.refreshSteps();
        // The conversation stays (it is recorded); the companion tells where we are now.
        // Undoing a code step: the recorded message names the step that was taken back.
        chat.notice(
          res.undoNotice ?? t('studio:chat.restored', { index: step.index }),
          // The server recorded the message of an undone step itself.
          res.undoNotice ? { recorded: true } : undefined,
        );
        reloadGame();
        toast.show(t('studio:history.restored', { index: step.index }), 'success');
      } catch (e) {
        toast.show(translateErrorKey(t, errorKeyOf(e)), 'error');
      } finally {
        setRestoring(false);
      }
    },
    [id, studio, chat, reloadGame, toast, t],
  );

  // The theme was changed from Régler (GB-098): the colours and the pictures changed on disk.
  const onThemeChanged = useCallback(
    async (changed: Project, _step: Step | null) => {
      // An invented theme with a description: the companion draws the scenery in code (the flag
      // is read by the effect below once the project is updated).
      if (changed.theme === 'invented' && changed.wizard['theme.customText']?.trim()) {
        autoTheme.current = true;
      }
      studio.setProject(changed);
      await Promise.all([studio.refreshConfig(), studio.refreshSteps()]);
      reloadGame();
      toast.show(
        t('studio:theme.changed', {
          theme: t(`wizard:theme.choices.${changed.theme}.label`, {
            defaultValue: changed.theme ?? '',
          }),
        }),
        'success',
      );
    },
    [studio, reloadGame, toast, t],
  );

  const onHeroSet = useCallback(() => {
    toast.show(t('studio:upload.heroSet'), 'success');
    reloadGame();
    void studio.refreshSteps();
  }, [reloadGame, studio, toast, t]);

  // The child changed a value in the code view: the game and the timeline follow.
  const onCodeEdited = useCallback(
    async (_result: CodeEditResponse) => {
      record({ type: 'codeEdit' });
      reloadGame();
      await afterChange();
    },
    [record, reloadGame, afterChange],
  );

  const onCodeUndo = useCallback(
    async (step: Step) => {
      await onRestore(step, studio.steps[0]?.id);
    },
    [onRestore, studio.steps],
  );

  const onFixRequest = useCallback(
    (message: string) => {
      chat.send(t('studio:chat.gameFixRequest', { message }));
    },
    [chat, t],
  );

  // "Autre idée" (GB-003): right after the neutral base is in place, the AI builds the game.
  const buildPending = project?.build?.status === 'pending';
  const autoBuild = useRef(false);
  const startBuild = useCallback(() => {
    chat.send(t('studio:build.request', { idea: project?.wizard['genre.customText'] ?? '' }), {
      generate: true,
    });
  }, [chat, t, project]);
  // "The companion draws my hero" (GB-002) on a catalogue game: once the game exists, ask the AI.
  const autoHero = useRef(false);
  useEffect(() => {
    if (!autoHero.current || !config || buildPending || !chat.loaded || chat.streaming) return;
    autoHero.current = false;
    chat.send(t('studio:hero.generateRequest', { text: project?.wizard['hero.customText'] ?? '' }));
  }, [config, buildPending, chat.loaded, chat.streaming, chat, t, project]);
  // "Thème inventé" with a description on a catalogue game: once the game exists, the companion
  // draws the scenery in code (without a description the template keeps its own drawn look).
  const autoTheme = useRef(false);
  useEffect(() => {
    if (!autoTheme.current || !config || buildPending || !chat.loaded || chat.streaming) return;
    // The hero drawing, when asked, goes first: one turn at a time.
    if (autoHero.current) return;
    autoTheme.current = false;
    chat.send(
      t('studio:theme.generateRequest', { text: project?.wizard['theme.customText'] ?? '' }),
    );
  }, [config, buildPending, chat.loaded, chat.streaming, chat, t, project]);
  useEffect(() => {
    if (!autoBuild.current || !config || !buildPending || !chat.loaded || chat.streaming) return;
    autoBuild.current = false;
    startBuild();
  }, [config, buildPending, chat.loaded, chat.streaming, startBuild]);

  if (!project) return null;

  const left = config ? (
    <Companion
      project={project}
      projectId={id}
      config={config}
      steps={steps}
      chat={chat}
      quotaPaused={effectivePause}
      restoring={restoring}
      onLiveChange={onLiveChange}
      onSaved={onSaved}
      onRestore={onRestore}
      onHeroSet={onHeroSet}
      onCodeEdited={onCodeEdited}
      onCodeUndo={onCodeUndo}
      onThemeChanged={onThemeChanged}
      buildPending={buildPending}
      onBuild={startBuild}
    />
  ) : (
    <div className="companion companion--wizard">
      <Wizard
        project={project}
        onProjectChange={studio.setProject}
        onGenerating={setGenerating}
        onPreview={setHovered}
        onGenerated={(result) => {
          if (result) {
            if (result.project.build?.status === 'pending') autoBuild.current = true;
            else {
              if (result.project.wizard.hero === 'generate') autoHero.current = true;
              if (
                result.project.theme === 'invented' &&
                result.project.wizard['theme.customText']?.trim()
              ) {
                autoTheme.current = true;
              }
            }
            record({ type: 'game', dimension: result.project.dimension });
            studio.setProject(result.project);
            studio.setConfig(result.config);
            void studio.refreshSteps();
          } else {
            void studio.refreshConfig();
            void studio.refreshSteps();
          }
          reloadGame();
        }}
      />
    </div>
  );

  const right = config ? (
    <GamePanel
      frameRef={frame}
      projectId={id}
      reloadKey={reloadKey}
      locale={locale}
      values={values}
      onFixRequest={onFixRequest}
      onRuntimeError={autoFix.onGameError}
      onReady={onGameReady}
    />
  ) : (
    <GamePlaceholder project={project} generating={generating} hovered={hovered} />
  );

  return (
    <div className="app app--studio">
      <Header title={headerTitle} />
      <QuotaBanner
        paused={effectivePause}
        resumeAt={resumeAt}
        queued={chat.streaming && chatPaused}
      />
      <main className="studio">
        <SplitPane left={left} right={right} />
      </main>
    </div>
  );
}
