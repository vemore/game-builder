import { API, type Project } from '@game-builder/shared';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useLocale } from '../i18n/useLocale';
import { GlossaryText } from '../learning';
import { formatRelative } from '../utils/time';

interface ProjectCardProps {
  project: Project;
  index: number;
  onDelete: (project: Project) => void;
}

const DIMENSION_LABEL = { '2d': '2D', '3d': '3D' } as const;

export function ProjectCard({ project, index, onDelete }: ProjectCardProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  // The picture of the running game (GB-001) once a step was validated; the emoji until then.
  const [thumbnail, setThumbnail] = useState(project.templateId !== null);
  const state = project.templateId
    ? 'ready'
    : Object.keys(project.wizard).length > 0
      ? 'inProgress'
      : 'notStarted';
  // A template id is set as soon as the genre is chosen, so a game is only playable once generated.
  const playable = state === 'ready' && project.wizard.rules !== undefined;
  return (
    <li className="project-card" style={{ ['--i' as string]: index }}>
      <Link
        to={`/studio/${project.id}`}
        className="project-card__link"
        aria-label={`${t('projects:list.open')} ${project.name}`}
      >
        <span className="project-card__thumb" aria-hidden="true">
          {thumbnail && (
            <img
              className="project-card__img"
              src={`${API.thumbnail(project.id)}?v=${encodeURIComponent(project.updatedAt)}`}
              alt=""
              loading="lazy"
              onError={() => setThumbnail(false)}
            />
          )}
          <span className="project-card__emoji">{project.emoji}</span>
        </span>
        <span className="project-card__name">{project.name}</span>
        <span className="project-card__meta">
          {project.dimension && (
            <span className="chip chip--sky">
              <GlossaryText nested text={DIMENSION_LABEL[project.dimension]} />
            </span>
          )}
          <span className={`chip ${playable ? 'chip--mint' : ''}`}>
            {t(`projects:list.${playable ? 'ready' : state === 'ready' ? 'inProgress' : state}`)}
          </span>
        </span>
        <span className="project-card__date">
          {t('projects:list.updated', { when: formatRelative(project.updatedAt, locale) })}
        </span>
      </Link>
      <div className="project-card__actions">
        {playable && (
          <a
            className="btn btn--small"
            href={API.play(project.id)}
            target="_blank"
            rel="noopener noreferrer"
          >
            ▶ {t('projects:list.play')}
          </a>
        )}
        <button
          type="button"
          className="icon-btn icon-btn--danger"
          aria-label={t('projects:delete.label', { name: project.name })}
          title={t('common:actions.delete')}
          onClick={() => onDelete(project)}
        >
          🗑️
        </button>
      </div>
    </li>
  );
}
