import type { Locale } from '@game-builder/shared';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Friendly clock time: "16 h 30" (fr) or "4:30 PM" (en). When the time is not today, the short
 * weekday is prepended ("lun. 9 h").
 */
export function formatResumeTime(date: Date, locale: Locale, now: Date = new Date()): string {
  let clock: string;
  if (locale === 'fr') {
    const minutes = date.getMinutes();
    clock = minutes === 0 ? `${date.getHours()} h` : `${date.getHours()} h ${pad(minutes)}`;
  } else {
    clock = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(date);
  }
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return clock;
  const weekday = new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    weekday: 'short',
  }).format(date);
  return `${weekday} ${clock}`;
}

/** "il y a 3 minutes" / "3 minutes ago" from an ISO date. */
export function formatRelative(iso: string, locale: Locale, now: Date = new Date()): string {
  const diffSec = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
    numeric: 'auto',
  });
  const abs = Math.abs(diffSec);
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSec / 86400), 'day');
  return rtf.format(Math.round(diffSec / (86400 * 30)), 'month');
}
