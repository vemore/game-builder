import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'gb.split';
const MIN = 26;
const MAX = 62;
const DEFAULT = 40;

function readStored(): number {
  try {
    const n = Number(localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(n) && n >= MIN && n <= MAX) return n;
  } catch {
    // Ignore: use default.
  }
  return DEFAULT;
}

interface SplitPaneProps {
  left: ReactNode;
  right: ReactNode;
}

/** Two resizable panels (percentage of the width given to the left one is persisted). */
export function SplitPane({ left, right }: SplitPaneProps) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);
  const [percent, setPercent] = useState(readStored);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(Math.round(percent * 10) / 10));
    } catch {
      // Not persisted.
    }
  }, [percent]);

  const move = useCallback((clientX: number) => {
    const rect = container.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const next = ((clientX - rect.left) / rect.width) * 100;
    setPercent(Math.min(MAX, Math.max(MIN, next)));
  }, []);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) move(e.clientX);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    setDragging(false);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setPercent((p) => Math.max(MIN, p - 2));
    else if (e.key === 'ArrowRight') setPercent((p) => Math.min(MAX, p + 2));
    else if (e.key === 'Home') setPercent(MIN);
    else if (e.key === 'End') setPercent(MAX);
    else return;
    e.preventDefault();
  };

  return (
    <div
      ref={container}
      className={`split${dragging ? ' split--dragging' : ''}`}
      style={{ ['--split-left' as string]: `${percent}%` }}
    >
      <section className="split__left">{left}</section>
      <div
        className="split__handle"
        role="separator"
        aria-orientation="vertical"
        aria-label={t('studio:split.resize')}
        aria-valuemin={MIN}
        aria-valuemax={MAX}
        aria-valuenow={Math.round(percent)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
      >
        <span className="split__grip" aria-hidden="true" />
      </div>
      <section className="split__right">{right}</section>
    </div>
  );
}
