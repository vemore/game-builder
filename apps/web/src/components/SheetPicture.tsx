import { useEffect, useRef } from 'react';
import { cutSheet, type SheetRect } from '../utils/sheet-cut';

/** Sheets already requested: the same picture is downloaded once whatever the tiles drawn from it. */
const sheets = new Map<string, Promise<HTMLImageElement | null>>();

/** The picture at `src`, loaded once (null when it cannot be loaded). */
export function loadSheet(src: string): Promise<HTMLImageElement | null> {
  let found = sheets.get(src);
  if (!found) {
    found = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    sheets.set(src, found);
  }
  return found;
}

interface SheetPictureProps {
  /** URL of the picture, or of the sheet when `rect` is given. */
  src: string;
  /** Part of the sheet to show (GB-064); absent = the whole picture. */
  rect?: SheetRect | undefined;
  /** Opaque background colour of the sheet, shown transparent. */
  keyColor?: string | undefined;
  className?: string;
  loading?: 'lazy' | 'eager';
  /** Set on the element, for tests and animations. */
  'data-animated'?: string | undefined;
}

/**
 * A picture of the library: a plain `<img>`, or, for a character made of a rectangle of a sheet, a
 * canvas holding just that rectangle (nothing of the neighbouring tiles, background made
 * transparent). Same box and same CSS (`object-fit`, `image-rendering`) either way. Decorative.
 */
export function SheetPicture({
  src,
  rect,
  keyColor,
  className,
  loading,
  ...rest
}: SheetPictureProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!rect || !el) return;
    let cancelled = false;
    void loadSheet(src).then((img) => {
      if (cancelled || !img) return;
      const cut = cutSheet(img, rect, keyColor);
      const g = el.getContext('2d');
      if (!cut || !g) return;
      el.width = rect.w;
      el.height = rect.h;
      g.clearRect(0, 0, rect.w, rect.h);
      g.drawImage(cut, 0, 0);
    });
    return () => {
      cancelled = true;
    };
  }, [src, rect?.x, rect?.y, rect?.w, rect?.h, keyColor]);
  if (!rect) return <img className={className} src={src} alt="" loading={loading} {...rest} />;
  return (
    <canvas
      ref={canvas}
      className={className}
      width={rect.w}
      height={rect.h}
      aria-hidden="true"
      {...rest}
    />
  );
}
