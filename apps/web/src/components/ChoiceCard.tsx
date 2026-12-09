import {
  previewFor,
  type Dimension,
  type GameView,
  type PreviewRef,
  type ThemeChoice,
  type WizardChoice,
} from '@game-builder/shared';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { GlossaryText } from '../learning';
import { PreviewMedia } from './PreviewMedia';
import { ThemeScene } from './ThemeScene';

/** What the right panel shows while the child looks at a card (hover, focus) or after a pick. */
export interface WizardPreview {
  preview: PreviewRef;
  label: string;
  explain: string;
  /** A theme card: the right panel plays its live scene instead of a recorded preview. */
  scene?: ThemeChoice;
}

export interface ChoiceCardProps {
  choice: WizardChoice;
  /** Literal texts (custom rules written by the AI) instead of the i18n keys of the choice. */
  text?: { label: string; explain: string };
  index: number;
  kind: 'single' | 'multi';
  stepId: string;
  selected: boolean;
  disabled: boolean;
  dimension: Dimension | undefined;
  /** View chosen first (GB-110): "Autre idée" clips follow it (side or top-down scene). */
  view?: GameView | undefined;
  /** Genre chosen earlier: the style clips are shown on its scene. */
  genre?: string | undefined;
  /** Style chosen earlier: the 3D rule clips follow it (cartoon-3d outline). */
  visualStyle?: string | undefined;
  onPreview: ((preview: WizardPreview | null) => void) | undefined;
  onClick: () => void;
  /** Theme card: live scene shown in the art area. */
  scene?: ThemeChoice;
  /** Short label of a badge shown instead of "Choisi" (the companion's proposal). */
  badge?: string;
}

/**
 * "Illustration first" card (GB-001, GB-018): the whole card is clickable (mouse, touch), but only
 * its "Choisir" button takes the keyboard focus, so the glossary words in the card are reachable.
 * The button carries the radio/checkbox role; its click bubbles to the card.
 *
 * Illustration-first description: a big 16:9 preview on top (animation recorded from the real
 * template, or an illustration), then the title and the one-sentence explanation. Custom rules
 * written by the AI have no recording: they get a coloured tile with their emoji.
 */
export function ChoiceCard({
  choice,
  text,
  index,
  kind,
  stepId,
  selected,
  disabled,
  dimension,
  view,
  genre,
  visualStyle,
  onPreview,
  onClick,
  scene,
  badge,
}: ChoiceCardProps) {
  const { t } = useTranslation();
  const preview = text ? null : previewFor(stepId, choice.id, dimension, genre, visualStyle, view);
  const label = text ? text.label : t(choice.labelKey);
  const explain = text ? text.explain : t(choice.explainKey);
  const show = () =>
    preview && onPreview?.({ preview, label, explain, ...(scene ? { scene } : {}) });
  const hide = () => onPreview?.(null);
  // The pointer may already be over the card when it mounts (no mouseenter fires then):
  // the first pointermove shows the preview, once per hover.
  const shown = useRef(false);
  const showOnce = () => {
    if (shown.current) return;
    shown.current = true;
    show();
  };
  return (
    <div
      className={`choice${selected ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}
      style={{ ['--i' as string]: index }}
      onClick={() => {
        if (!disabled) onClick();
      }}
      onPointerEnter={showOnce}
      onPointerMove={showOnce}
      onPointerLeave={() => {
        shown.current = false;
        hide();
      }}
      onFocus={show}
      onBlur={hide}
    >
      <span className="choice__art" aria-hidden="true">
        {scene ? (
          <ThemeScene choice={scene} />
        ) : preview && preview.kind !== 'scene' ? (
          <PreviewMedia preview={preview} className="choice__media" />
        ) : (
          <span className="choice__emoji">{choice.emoji}</span>
        )}
      </span>
      <span className="choice__body">
        <span className="choice__label">
          <GlossaryText text={label} />
        </span>
        <span className="choice__explain">
          <GlossaryText text={explain} />
        </span>
        <button
          type="button"
          role={kind === 'multi' ? 'checkbox' : 'radio'}
          aria-checked={selected}
          aria-label={label}
          className="btn choice__pick"
          disabled={disabled}
        >
          {selected ? t('wizard:ui.selected') : t('wizard:ui.pick')}
        </button>
      </span>
      {selected && (
        <span className={`choice__badge${badge ? ' choice__badge--suggested' : ''}`}>
          {badge ?? (kind === 'multi' ? '✓' : t('wizard:ui.selected'))}
        </span>
      )}
    </div>
  );
}
