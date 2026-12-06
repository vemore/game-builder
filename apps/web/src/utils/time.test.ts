import { describe, expect, it } from 'vitest';
import { formatRelative, formatResumeTime } from './time';

describe('formatResumeTime', () => {
  const now = new Date(2026, 5, 10, 12, 0);

  it('formats French clock times like "16 h 30"', () => {
    expect(formatResumeTime(new Date(2026, 5, 10, 16, 30), 'fr', now)).toBe('16 h 30');
    expect(formatResumeTime(new Date(2026, 5, 10, 9, 0), 'fr', now)).toBe('9 h');
  });

  it('adds the weekday when the time is not today', () => {
    expect(formatResumeTime(new Date(2026, 5, 11, 9, 5), 'fr', now)).toMatch(/9 h 05$/);
    expect(formatResumeTime(new Date(2026, 5, 11, 9, 5), 'fr', now).length).toBeGreaterThan(
      '9 h 05'.length,
    );
  });

  it('uses a 12-hour clock in English', () => {
    expect(formatResumeTime(new Date(2026, 5, 10, 16, 30), 'en', now)).toMatch(/4:30\s?PM/);
  });
});

describe('formatRelative', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  it('describes recent and older dates', () => {
    expect(formatRelative('2026-06-10T11:55:00Z', 'en', now)).toBe('5 minutes ago');
    expect(formatRelative('2026-06-09T12:00:00Z', 'fr', now)).toBe('hier');
  });
});
