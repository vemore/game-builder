import { configToValues, type GameConfig } from '@game-builder/shared';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api/client';
import { GameFrame, type GameFrameHandle } from '../components/GameFrame';
import { Spinner } from '../components/Spinner';
import { useLocale } from '../i18n/useLocale';

/** /play/:id : the game alone, full screen, no editor. */
export function PlayPage() {
  const { id } = useParams<{ id: string }>();
  const { t } = useTranslation();
  const locale = useLocale();
  const frame = useRef<GameFrameHandle>(null);
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [config, setConfig] = useState<GameConfig | null>(null);
  const [title, setTitle] = useState('');

  useEffect(() => {
    if (!id) {
      setState('missing');
      return;
    }
    let cancelled = false;
    api
      .getProject(id)
      .then(async (project) => {
        const loaded = await api.getConfig(id).catch(() => null);
        if (cancelled) return;
        setTitle(`${project.emoji} ${project.name}`);
        setConfig(loaded);
        setState(loaded ? 'ready' : 'missing');
      })
      .catch(() => !cancelled && setState('missing'));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    if (title) document.title = title;
  }, [title]);

  if (state === 'loading') {
    return (
      <div className="center-screen">
        <Spinner label={t('common:loading')} />
      </div>
    );
  }
  if (state === 'missing' || !id) {
    return (
      <div className="center-screen">
        <div className="card card--notice">
          <h1>{t('common:notFound.title')}</h1>
          <p>{t('common:notFound.body')}</p>
          <Link to="/" className="btn btn--primary">
            {t('common:actions.home')}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="player">
      <GameFrame
        ref={frame}
        projectId={id}
        reloadKey={0}
        locale={locale}
        values={config ? configToValues(config) : null}
        className="player__frame"
      />
      <div className="player__controls">
        <Link
          to={`/studio/${id}`}
          className="player__btn"
          title={t('studio:game.back')}
          aria-label={t('studio:game.back')}
        >
          ✏️
        </Link>
        <button
          type="button"
          className="player__btn"
          title={t('studio:game.restart')}
          aria-label={t('studio:game.restart')}
          onClick={() => frame.current?.restart()}
        >
          ↺
        </button>
        <button
          type="button"
          className="player__btn"
          title={t('studio:game.fullscreen')}
          aria-label={t('studio:game.fullscreen')}
          onClick={() => frame.current?.toggleFullscreen()}
        >
          ⛶
        </button>
      </div>
    </div>
  );
}
