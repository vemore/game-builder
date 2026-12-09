import {
  INVENTED_THEME_ID,
  getWizardStep,
  isCustomBuild,
  viewOf,
  type Project,
  type Step,
  type ThemeChoice,
} from '@game-builder/shared';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { translateErrorKey } from '../i18n/keys';
import { GlossaryText } from '../learning';
import { ThemeCards } from './ThemeCards';
import { useToast } from './Toast';

interface ThemePickerProps {
  project: Project;
  /** The companion is working: the theme cannot change now. */
  busy: boolean;
  /**
   * `direct`: a catalogue game, the server repaints it (same service as the wizard, GB-070).
   * `companion`: a game the AI wrote ("Autre idée"): the choice goes to the companion, who
   * changes the theme and redresses its own files.
   */
  mode: 'direct' | 'companion';
  /** The theme was changed by the server (direct mode). */
  onChanged: (project: Project, step: Step | null) => void;
  /** Awaited before a direct change: saves the slider values not yet persisted (they would be overwritten). */
  beforeChange?: () => Promise<void>;
  /** Companion mode: ask the companion for this theme (`customText` for the invented one). */
  onAskCompanion: (themeId: string, customText?: string) => void;
}

/**
 * "Changer le thème" of a game that already exists (GB-098), shown at the top of "L'ambiance" in
 * the Régler tab: the current theme, and a button that opens the cards of the themes the game can
 * take (its style, its view). The live scenes load only once the list is open.
 */
export function ThemePicker({
  project,
  busy,
  mode,
  onChanged,
  onAskCompanion,
  beforeChange,
}: ThemePickerProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [themes, setThemes] = useState<ThemeChoice[] | null>(null);
  const [open, setOpen] = useState(false);
  const [inventedOpen, setInventedOpen] = useState(false);
  const [text, setText] = useState(project.wizard['theme.customText'] ?? '');
  const [working, setWorking] = useState(false);

  const view = viewOf({ ...project.wizard, genre: project.genre, dimension: project.dimension });
  const { dimension, style, genre } = project;
  useEffect(() => {
    if (!dimension || !style) return;
    const controller = new AbortController();
    setThemes(null);
    api
      .themes({ dimension, style, genre: genre ?? undefined, view }, controller.signal)
      .then((res) => setThemes(res.themes))
      .catch((e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setThemes([]);
      });
    return () => controller.abort();
  }, [dimension, style, genre, view]);

  const inventedChoice = useMemo(
    () => getWizardStep('theme').choices.filter((c) => c.id === INVENTED_THEME_ID),
    [],
  );
  const current = project.theme;
  const currentLabel = current
    ? t(`wizard:theme.choices.${current}.label`, { defaultValue: current })
    : null;
  // A theme of an older game that no longer fits its view (GB-110): say so, offer another one.
  const unavailable =
    current !== null && current !== INVENTED_THEME_ID && themes !== null
      ? !themes.some((th) => th.id === current)
      : false;
  const disabled = busy || working;

  const choose = async (themeId: string, customText?: string) => {
    if (disabled) return;
    if (mode === 'companion') {
      onAskCompanion(themeId, customText);
      setOpen(false);
      setInventedOpen(false);
      return;
    }
    setWorking(true);
    try {
      await beforeChange?.();
      const res = await api.answerWizard(project.id, {
        stepId: 'theme',
        value: themeId,
        ...(customText ? { customText } : {}),
      });
      setOpen(false);
      setInventedOpen(false);
      onChanged(res.project, res.step);
    } catch (e) {
      toast.show(translateErrorKey(t, errorKeyOf(e)), 'error');
    } finally {
      setWorking(false);
    }
  };

  const pick = (id: string) => {
    if (disabled) return;
    if (id === INVENTED_THEME_ID) {
      setInventedOpen(true);
      return;
    }
    setInventedOpen(false);
    void choose(id);
  };

  return (
    <div className="theme-picker">
      <p className="theme-picker__current">
        <span className="muted">{t('studio:theme.current')} : </span>
        <strong>
          {currentLabel ? <GlossaryText text={currentLabel} /> : t('studio:theme.none')}
        </strong>
      </p>
      {unavailable && (
        <p className="muted theme-note" role="status">
          {t('studio:theme.currentUnavailable')}
        </p>
      )}
      {mode === 'companion' && <p className="muted theme-note">{t('studio:theme.customNote')}</p>}
      {busy && (
        <p className="muted theme-note" role="status">
          {t('studio:theme.busy')}
        </p>
      )}
      <button
        type="button"
        className="btn btn--small"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? t('studio:theme.close') : t('studio:theme.change')}
      </button>
      {open && (
        <ThemeCards
          themes={themes}
          answers={current ? { theme: current } : {}}
          picked={inventedOpen ? INVENTED_THEME_ID : null}
          text={text}
          onText={setText}
          busy={disabled}
          dimension={dimension ?? undefined}
          view={view}
          choices={inventedChoice}
          onPick={pick}
          lockChosen
          continueLabel={t('studio:theme.change')}
          onContinueInvented={() => void choose(INVENTED_THEME_ID, text.trim())}
        />
      )}
    </div>
  );
}

/** Whether the studio shows the theme panel for a game, and how it changes the theme. */
export function themePickerMode(project: Project): 'direct' | 'companion' | null {
  if (!project.style || !project.dimension) return null;
  // The arcade template has no theme slots and no theme colours: a theme changes nothing visible.
  if (project.templateId === 'arcade-canvas') return null;
  if (isCustomBuild(project)) return project.build?.status === 'built' ? 'companion' : 'direct';
  return project.templateId ? 'direct' : null;
}
