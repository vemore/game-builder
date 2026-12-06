import type { QuotaGuard } from '@game-builder/quota';

/**
 * Keeps the guard polling while it is paused, even when no chat request is waiting, so the
 * "companion is resting" banner (GET /api/quota/stream) also learns when it may resume.
 */
export class QuotaMonitor {
  private controller: AbortController | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly guard: QuotaGuard,
    private readonly logger: { warn(obj: unknown, msg?: string): void } = { warn: () => {} },
  ) {}

  start(): void {
    this.unsubscribe = this.guard.on('paused', () => this.watch());
    const d = this.guard.decision;
    if (d && !d.go) this.watch();
    // First measurement in the background (cheap: SDK events are free, the endpoint is throttled).
    void this.guard
      .check()
      .catch((err: unknown) => this.logger.warn({ err }, 'initial quota check failed'));
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.controller?.abort(new Error('stopped'));
    this.controller = null;
  }

  private watch(): void {
    if (this.controller) return;
    const controller = new AbortController();
    this.controller = controller;
    this.guard
      .waitUntilAvailable(controller.signal)
      .catch(() => undefined)
      .finally(() => {
        if (this.controller === controller) this.controller = null;
      });
  }
}
