import {
  API,
  GameToStudioMessageSchema,
  type GameConfigValues,
  type Locale,
  type StudioToGameMessage,
} from '@game-builder/shared';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { installStudioTestHook, testHookRequested } from '../utils/test-hook';
import { Spinner } from './Spinner';

export interface GameFrameHandle {
  /** Live parameter update, no reload. */
  sendConfig: (values: GameConfigValues) => void;
  /** Restart the level (reloads the frame when the game is in error). */
  restart: () => void;
  toggleFullscreen: () => void;
  /** JPEG data URL of the game canvas (GB-001), or null when the game cannot answer in time. */
  captureScreenshot: (maxWidth?: number) => Promise<string | null>;
}

export interface GameStats {
  score: number | null;
  lives: number | null;
  outcome: 'win' | 'lose' | null;
}

interface GameFrameProps {
  projectId: string;
  /** Bumped by the parent to force a reload of the game files. */
  reloadKey: number;
  locale: Locale;
  /** Current values, sent once when the game announces `ready`. */
  values?: GameConfigValues | null;
  /** When given, the error overlay offers to ask the companion for a repair. */
  onFixRequest?: (message: string) => void;
  /** Called for every `{type:'error'}` message of the game (load or runtime error). */
  onRuntimeError?: (message: string) => void;
  onStats?: (stats: GameStats) => void;
  onFullscreenChange?: (active: boolean) => void;
  /** The game announced `ready` (a fresh document is running). */
  onReady?: () => void;
  className?: string;
}

const EMPTY_STATS: GameStats = { score: null, lives: null, outcome: null };

/**
 * Sandboxed game iframe + the studio side of the postMessage protocol (docs/CONTRACTS.md B.4).
 * Never add allow-same-origin or allow-top-navigation to the sandbox.
 */
export const GameFrame = forwardRef<GameFrameHandle, GameFrameProps>(function GameFrame(
  {
    projectId,
    reloadKey,
    locale,
    values,
    onFixRequest,
    onRuntimeError,
    onStats,
    onFullscreenChange,
    onReady,
    className,
  },
  ref,
) {
  const { t } = useTranslation();
  const frame = useRef<HTMLIFrameElement>(null);
  const wrapper = useRef<HTMLDivElement>(null);
  const [nonce, setNonce] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<{ message: string; stack?: string } | null>(null);
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const statsRef = useRef<GameStats>(EMPTY_STATS);
  const onStatsRef = useRef(onStats);
  onStatsRef.current = onStats;
  const onErrorRef = useRef(onRuntimeError);
  onErrorRef.current = onRuntimeError;
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const shotWaiters = useRef<Array<(dataUrl: string | null) => void>>([]);

  // GB-042: `?gbtest=1` on the studio URL is passed on to the game (the game side of the test hook
  // only exists on a server started with GB_TEST_HOOK=1).
  const testHook = useMemo(() => testHookRequested(), []);
  const src = useMemo(
    () =>
      `${API.gameFiles(projectId)}index.html?v=${reloadKey}-${nonce}&lang=${locale}${testHook ? '&gbtest=1' : ''}`,
    [projectId, reloadKey, nonce, locale, testHook],
  );

  useEffect(() => (testHook ? installStudioTestHook(() => frame.current) : undefined), [testHook]);

  const post = useCallback((message: StudioToGameMessage) => {
    frame.current?.contentWindow?.postMessage(message, '*');
  }, []);

  const publishStats = useCallback((next: GameStats) => {
    statsRef.current = next;
    onStatsRef.current?.(next);
  }, []);

  // A new document starts from a clean state.
  useEffect(() => {
    setReady(false);
    setError(null);
    publishStats(EMPTY_STATS);
  }, [src, publishStats]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      // The iframe origin is opaque: authenticate by window identity, not by origin.
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const parsed = GameToStudioMessageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const msg = parsed.data;
      if (msg.type === 'screenshot') {
        for (const resolve of shotWaiters.current.splice(0)) resolve(msg.dataUrl);
      } else if (msg.type === 'ready') {
        setReady(true);
        setError(null);
        onReadyRef.current?.();
        const current = valuesRef.current;
        if (current && Object.keys(current).length > 0)
          post({ type: 'config:update', config: current });
      } else if (msg.type === 'error') {
        setError({ message: msg.message, ...(msg.stack ? { stack: msg.stack } : {}) });
        onErrorRef.current?.(msg.message);
      } else if (msg.type === 'event') {
        const data = msg.data as { value?: unknown } | undefined;
        const value = typeof data?.value === 'number' ? data.value : null;
        if (msg.name === 'score') publishStats({ ...statsRef.current, score: value });
        else if (msg.name === 'lives') publishStats({ ...statsRef.current, lives: value });
        else if (msg.name === 'win') publishStats({ ...statsRef.current, outcome: 'win' });
        else if (msg.name === 'lose') publishStats({ ...statsRef.current, outcome: 'lose' });
        else if (msg.name === 'restart') publishStats(EMPTY_STATS);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [post, publishStats]);

  useEffect(() => {
    const onChange = () => onFullscreenChange?.(document.fullscreenElement === wrapper.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [onFullscreenChange]);

  const reloadFrame = useCallback(() => setNonce((n) => n + 1), []);

  useImperativeHandle(
    ref,
    () => ({
      sendConfig: (config) => post({ type: 'config:update', config }),
      restart: () => {
        if (error) {
          reloadFrame();
        } else {
          publishStats(EMPTY_STATS);
          post({ type: 'restart' });
        }
      },
      captureScreenshot: (maxWidth = 480) =>
        new Promise<string | null>((resolve) => {
          const timer = window.setTimeout(() => finish(null), 3000);
          const finish = (dataUrl: string | null) => {
            window.clearTimeout(timer);
            shotWaiters.current = shotWaiters.current.filter((w) => w !== finish);
            resolve(dataUrl);
          };
          shotWaiters.current.push(finish);
          post({ type: 'screenshot:request', maxWidth });
        }),
      toggleFullscreen: () => {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void wrapper.current?.requestFullscreen?.();
      },
    }),
    [post, error, reloadFrame, publishStats],
  );

  return (
    <div ref={wrapper} className={`game-frame ${className ?? ''}`}>
      <iframe
        ref={frame}
        key={src}
        className="game-frame__iframe"
        src={src}
        title={t('studio:game.frameTitle')}
        sandbox="allow-scripts allow-pointer-lock"
        allow="fullscreen"
        onLoad={() => setReady(true)}
      />
      {!ready && !error && (
        <div className="game-frame__overlay game-frame__overlay--loading">
          <Spinner label={t('studio:game.loading')} />
        </div>
      )}
      {error && (
        <div className="game-frame__overlay game-frame__overlay--error" role="alert">
          <div className="error-card">
            <span className="error-card__emoji" aria-hidden="true">
              🛠️
            </span>
            <h3>{t('studio:game.loadError')}</h3>
            <p className="error-card__detail">{error.message}</p>
            <div className="error-card__actions">
              {onFixRequest && (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => onFixRequest(error.message)}
                >
                  {t('studio:game.fixIt')}
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={reloadFrame}>
                {t('studio:game.restart')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
