import { API, QuotaStatusSchema, type QuotaStatus } from '@game-builder/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client';

const POLL_MS = 60_000;

/**
 * Live quota status: initial GET, then the SSE stream (pause / resume frames), a slow poll as a
 * safety net and a timer at the announced resume time. A failure to read the status is treated
 * as "available": non-AI features never depend on it.
 */
export function useQuota(): { status: QuotaStatus | null; refresh: () => void } {
  const [status, setStatus] = useState<QuotaStatus | null>(null);
  const resumeTimer = useRef<number | undefined>(undefined);

  const refresh = useCallback(() => {
    api
      .getQuota()
      .then(setStatus)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const poll = window.setInterval(refresh, POLL_MS);

    let source: EventSource | undefined;
    if (typeof EventSource !== 'undefined') {
      source = new EventSource(API.quotaStream);
      const onFrame = (event: MessageEvent<string>) => {
        try {
          const parsed = QuotaStatusSchema.safeParse(JSON.parse(event.data));
          if (parsed.success) setStatus(parsed.data);
        } catch {
          // Ignore malformed frames.
        }
      };
      source.addEventListener('quota_paused', onFrame as EventListener);
      source.addEventListener('quota_resumed', onFrame as EventListener);
    }
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(resumeTimer.current);
      source?.close();
    };
  }, [refresh]);

  // Re-check right after the announced resume time.
  useEffect(() => {
    window.clearTimeout(resumeTimer.current);
    if (status && !status.available && status.resumeAt) {
      const delay = new Date(status.resumeAt).getTime() - Date.now() + 1500;
      if (delay > 0 && delay < 2 ** 31 - 1) {
        resumeTimer.current = window.setTimeout(refresh, delay);
      }
    }
    return () => window.clearTimeout(resumeTimer.current);
  }, [status, refresh]);

  return { status, refresh };
}
