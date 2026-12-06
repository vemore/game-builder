import type { Project } from '@game-builder/shared';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { Header } from '../components/Header';
import { ConfirmDialog } from '../components/Modal';
import { NewProjectDialog } from '../components/NewProjectDialog';
import { ProjectCard } from '../components/ProjectCard';
import { Spinner } from '../components/Spinner';
import { useToast } from '../components/Toast';
import { translateErrorKey } from '../i18n/keys';

export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setErrorKey(null);
    api
      .listProjects()
      .then(setProjects)
      .catch((e: unknown) => setErrorKey(errorKeyOf(e)));
  }, []);

  useEffect(load, [load]);

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteProject(deleting.id);
      setProjects((list) => list?.filter((p) => p.id !== deleting.id) ?? null);
      setDeleting(null);
    } catch (e) {
      toast.show(translateErrorKey(t, errorKeyOf(e)), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <Header />
      <main className="home">
        <section className="home__intro">
          <h1 className="home__title">{t('projects:list.title')}</h1>
          <p className="home__lead">{t('common:app.tagline')}</p>
          <p className="muted">{t('projects:list.subtitle')}</p>
        </section>

        {errorKey && (
          <div className="card card--notice" role="alert">
            <p>{t('projects:list.loadError')}</p>
            <p className="muted">{translateErrorKey(t, errorKey)}</p>
            <button type="button" className="btn" onClick={load}>
              {t('common:actions.retry')}
            </button>
          </div>
        )}

        {!errorKey && projects === null && <Spinner label={t('common:loading')} />}

        {projects !== null && (
          <>
            {projects.length === 0 && (
              <p className="empty empty--big">{t('projects:list.empty')}</p>
            )}
            <ul className="gallery">
              <li className="gallery__new">
                <button type="button" className="new-card" onClick={() => setCreating(true)}>
                  <span className="new-card__plus" aria-hidden="true">
                    +
                  </span>
                  <span>{t('projects:list.new')}</span>
                </button>
              </li>
              {projects.map((project, i) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  index={i + 1}
                  onDelete={setDeleting}
                />
              ))}
            </ul>
          </>
        )}
      </main>

      {creating && (
        <NewProjectDialog
          onClose={() => setCreating(false)}
          onCreated={(project) => navigate(`/studio/${project.id}`)}
        />
      )}
      {deleting && (
        <ConfirmDialog
          danger
          busy={busy}
          title={t('common:actions.delete')}
          message={t('projects:delete.confirm', { name: deleting.name })}
          detail={t('projects:delete.warning')}
          confirmLabel={t('common:actions.delete')}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void confirmDelete()}
        />
      )}
    </div>
  );
}
