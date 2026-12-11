import {
  type GameConfig,
  type GameConfigValue,
  type GameConfigValues,
  type GameParam,
  type Step,
  isParamVisible,
  paramLabelKey,
  pickText,
} from '@game-builder/shared';
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../api/client';
import { errorKeyOf } from '../api/errors';
import { humanizeKey, translateErrorKey } from '../i18n/keys';
import { useLocale } from '../i18n/useLocale';
import { defaultValues, groupParams, withValues } from '../utils/config';
import { GlossaryText } from '../learning';
import { useToast } from './Toast';

const SAVE_DELAY_MS = 800;

interface ParamsPanelProps {
  projectId: string;
  config: GameConfig;
  /** Instant optimistic update (also sends the live postMessage to the game). */
  onLiveChange: (values: GameConfigValues) => void;
  /** Server answer after a persisted PATCH (already overlaid with newer pending values). */
  onSaved: (config: GameConfig, step: Step | null) => void;
  /** Rendered at the top of the "look" group (L'ambiance), even when the game has no such sliders. */
  lookExtra?: ReactNode | ((flush: () => Promise<void>) => ReactNode);
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export function ParamsPanel({
  projectId,
  config,
  onLiveChange,
  onSaved,
  lookExtra,
}: ParamsPanelProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const pending = useRef<GameConfigValues>({});
  const timer = useRef<number | undefined>(undefined);
  const inFlight = useRef(false);
  const [save, setSave] = useState<SaveState>('idle');
  const projectRef = useRef(projectId);
  projectRef.current = projectId;
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    if (inFlight.current || Object.keys(pending.current).length === 0) return;
    const values = pending.current;
    pending.current = {};
    inFlight.current = true;
    setSave('saving');
    try {
      const res = await api.patchConfig(projectRef.current, values, true);
      // Keep values dragged while the request was in flight.
      onSavedRef.current(withValues(res.config, pending.current), res.step);
      setSave('saved');
    } catch (e) {
      pending.current = { ...values, ...pending.current };
      setSave('error');
      toast.show(translateErrorKey(t, errorKeyOf(e)), 'error');
    } finally {
      inFlight.current = false;
      if (Object.keys(pending.current).length > 0) {
        timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
      }
    }
  }, [t, toast]);

  // Persist whatever is pending when leaving the panel / the studio.
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (Object.keys(pending.current).length > 0) {
        void api.patchConfig(projectRef.current, pending.current, true).catch(() => undefined);
      }
    },
    [],
  );

  const change = (key: string, value: GameConfigValue) => {
    onLiveChange({ [key]: value });
    pending.current = { ...pending.current, [key]: value };
    setSave('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  const reset = () => {
    const defaults = defaultValues(config);
    onLiveChange(defaults);
    pending.current = { ...pending.current, ...defaults };
    window.clearTimeout(timer.current);
    void flush();
  };

  // GB-132: sliders with no effect for the current setting (e.g. hills in city streets) are hidden.
  const paramGroups = groupParams(config.params.filter((p) => isParamVisible(p, config.params)));
  // The extra block needs the "look" group, which a game without such sliders does not have.
  const groups: [string, GameParam[]][] =
    lookExtra && !paramGroups.some(([g]) => g === 'look')
      ? [...paramGroups, ['look', []]]
      : paramGroups;
  const uiLocale = useLocale();

  return (
    <div className="params">
      <div className="params__head">
        <p className="muted">{t('studio:sliders.intro')}</p>
        <div className="params__meta">
          <span className={`save-state save-state--${save}`} role="status" aria-live="polite">
            {save === 'saving' && t('studio:sliders.saving')}
            {save === 'saved' && `✓ ${t('studio:sliders.saved')}`}
            {save === 'error' && t('studio:sliders.saveError')}
          </span>
          {config.params.length > 0 && (
            <button type="button" className="btn btn--small btn--ghost" onClick={reset}>
              {t('studio:sliders.reset')}
            </button>
          )}
        </div>
      </div>
      {groups.length === 0 && <p className="muted">{t('studio:sliders.empty')}</p>}
      {groups.map(([group, params]) => (
        <fieldset key={group} className="params__group">
          <legend>
            {t(`studio:sliders.groups.${group}`, {
              defaultValue:
                pickText(params.find((p) => p.groupLabel)?.groupLabel, uiLocale) ??
                t('studio:sliders.groups.other'),
            })}
          </legend>
          {group === 'look' && (typeof lookExtra === 'function' ? lookExtra(flush) : lookExtra)}
          {params.map((param) => (
            <ParamRow
              key={param.key}
              param={param}
              labelKey={paramLabelKey(param, config.params)}
              onChange={change}
            />
          ))}
        </fieldset>
      ))}
    </div>
  );
}

function ParamRow({
  param,
  labelKey,
  onChange,
}: {
  param: GameParam;
  /** Label key for the current setting (GB-149); `param.labelKey` unless a rule says otherwise. */
  labelKey: string;
  onChange: (key: string, value: GameConfigValue) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  const [open, setOpen] = useState(false);
  const id = useId();
  const label = t(labelKey, {
    defaultValue: pickText(param.label, locale) ?? humanizeKey(param.labelKey),
  });
  const explain = i18n.exists(param.explainKey)
    ? t(param.explainKey)
    : pickText(param.explain, locale);
  const hasExplain = Boolean(explain);

  return (
    <div className="param">
      <div className="param__top">
        <label className="param__label" htmlFor={id}>
          <GlossaryText text={label} />
        </label>
        {hasExplain && (
          <button
            type="button"
            className="help-btn"
            aria-expanded={open}
            aria-controls={`${id}-explain`}
            aria-label={t('studio:sliders.explain', { label })}
            onClick={() => setOpen((v) => !v)}
          >
            ?
          </button>
        )}
        {param.type === 'number' && <output className="param__value">{param.value}</output>}
      </div>
      {open && hasExplain && (
        <p id={`${id}-explain`} className="param__explain">
          <GlossaryText text={explain ?? ''} />
        </p>
      )}
      <ParamControl id={id} param={param} onChange={onChange} />
    </div>
  );
}

function ParamControl({
  id,
  param,
  onChange,
}: {
  id: string;
  param: GameParam;
  onChange: (key: string, value: GameConfigValue) => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language.startsWith('en') ? 'en' : 'fr';
  switch (param.type) {
    case 'number':
      return (
        <input
          id={id}
          className="slider"
          type="range"
          min={param.min}
          max={param.max}
          step={param.step}
          value={param.value}
          onChange={(e) => onChange(param.key, Number(e.target.value))}
        />
      );
    case 'boolean':
      return (
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={param.value}
          className={`switch${param.value ? ' switch--on' : ''}`}
          onClick={() => onChange(param.key, !param.value)}
        >
          <span className="switch__knob" aria-hidden="true" />
          <span className="switch__text">
            {param.value ? t('studio:sliders.on') : t('studio:sliders.off')}
          </span>
        </button>
      );
    case 'select':
      return (
        <div id={id} className="segmented" role="radiogroup">
          {param.options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={param.value === option.value}
              className="segmented__btn"
              onClick={() => onChange(param.key, option.value)}
            >
              {option.swatch && (
                <span
                  className="segmented__swatch"
                  aria-hidden="true"
                  data-testid={`swatch-${option.value}`}
                  style={{
                    background:
                      option.swatch.length > 1
                        ? `linear-gradient(to bottom, ${option.swatch.join(', ')})`
                        : option.swatch[0],
                  }}
                />
              )}
              {t(option.labelKey, {
                defaultValue: pickText(option.label, locale) ?? humanizeKey(option.labelKey),
              })}
            </button>
          ))}
        </div>
      );
    case 'color':
      return (
        <input
          id={id}
          className="color-input"
          type="color"
          value={param.value}
          onChange={(e) => onChange(param.key, e.target.value)}
        />
      );
  }
}
