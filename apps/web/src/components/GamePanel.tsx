import type { GameConfigValues, Locale } from '@game-builder/shared';
import { API } from '@game-builder/shared';
import { useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { GameFrame, type GameFrameHandle, type GameStats } from './GameFrame';

interface GamePanelProps {
  projectId: string;
  reloadKey: number;
  locale: Locale;
  values: GameConfigValues | null;
  onFixRequest: (message: string) => void;
  onRuntimeError?: (message: string) => void;
  onReady?: () => void;
  frameRef: RefObject<GameFrameHandle | null>;
}

/** Right panel: toolbar (restart, full screen, player mode), live stats and the game itself. */
export function GamePanel({
  projectId,
  reloadKey,
  locale,
  values,
  onFixRequest,
  onRuntimeError,
  onReady,
  frameRef,
}: GamePanelProps) {
  const { t } = useTranslation();
  const [stats, setStats] = useState<GameStats>({ score: null, lives: null, outcome: null });
  const [fullscreen, setFullscreen] = useState(false);
  const handle = frameRef;

  return (
    <div className="console">
      <div className="console__bar">
        <span className="console__led" aria-hidden="true" />
        <h2 className="console__title">{t('studio:game.title')}</h2>
        <div className="console__stats" aria-live="polite">
          {stats.score !== null && (
            <span className="chip chip--sun">{t('studio:game.score', { value: stats.score })}</span>
          )}
          {stats.lives !== null && (
            <span className="chip chip--tomato">
              {t('studio:game.lives', { value: stats.lives })}
            </span>
          )}
          {stats.outcome && (
            <span className={`chip ${stats.outcome === 'win' ? 'chip--mint' : 'chip--sky'}`}>
              {t(`studio:game.${stats.outcome}`)}
            </span>
          )}
        </div>
        <div className="console__actions">
          <button
            type="button"
            className="btn btn--small"
            onClick={() => handle.current?.restart()}
          >
            <span aria-hidden="true">↺</span> {t('studio:game.restart')}
          </button>
          <button
            type="button"
            className="btn btn--small"
            onClick={() => handle.current?.toggleFullscreen()}
          >
            <span aria-hidden="true">⛶</span>{' '}
            {fullscreen ? t('studio:game.exitFullscreen') : t('studio:game.fullscreen')}
          </button>
          <a
            className="btn btn--small"
            href={API.play(projectId)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <span aria-hidden="true">▶</span> {t('studio:game.play')}
          </a>
        </div>
      </div>
      <div className="console__screen">
        <GameFrame
          ref={frameRef}
          projectId={projectId}
          reloadKey={reloadKey}
          locale={locale}
          values={values}
          onFixRequest={onFixRequest}
          {...(onRuntimeError && { onRuntimeError })}
          {...(onReady && { onReady })}
          onStats={setStats}
          onFullscreenChange={setFullscreen}
        />
      </div>
    </div>
  );
}
