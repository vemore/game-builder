import { previewUrls, type PreviewRef } from '@game-builder/shared';
import { useEffect, useState } from 'react';

/** True when the browser plays WebM (VP9 or VP8); old Safari gets the GIF instead. */
function canPlayWebm(): boolean {
  if (typeof document === 'undefined') return false;
  const probe = document.createElement('video');
  if (typeof probe.canPlayType !== 'function') return false;
  return (
    probe.canPlayType('video/webm; codecs="vp9"') !== '' || probe.canPlayType('video/webm') !== ''
  );
}

/** `prefers-reduced-motion`: the child (or the system) asked for no animation. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

interface PreviewMediaProps {
  preview: PreviewRef;
  className?: string;
}

/**
 * A recorded preview (GB-001): a short looping WebM, a GIF where WebM is not supported, a still
 * poster when motion is reduced, or the SVG illustration of the choices that are not a running
 * game. Purely decorative: the choice text next to it says the same thing, so it is hidden from
 * screen readers.
 */
export function PreviewMedia({ preview, className }: PreviewMediaProps) {
  const reduced = usePrefersReducedMotion();
  const [webm] = useState(canPlayWebm);
  const urls = previewUrls(preview);
  const cls = `preview-media ${className ?? ''}`.trim();

  if (preview.kind === 'art' || reduced || !urls.webm) {
    return <img className={cls} src={urls.poster} alt="" loading="lazy" draggable={false} />;
  }
  if (!webm) {
    return <img className={cls} src={urls.gif} alt="" loading="lazy" draggable={false} />;
  }
  return (
    <video
      className={cls}
      autoPlay
      loop
      muted
      playsInline
      preload="auto"
      poster={urls.poster}
      aria-hidden="true"
      tabIndex={-1}
      disablePictureInPicture
    >
      <source src={urls.webm} type="video/webm" />
    </video>
  );
}
