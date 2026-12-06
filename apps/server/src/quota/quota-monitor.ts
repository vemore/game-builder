import type { QuotaGuard } from '@game-builder/quota';

/**
 * Keeps the guard polling while it is paused, even when no chat request is waiting, so the
 * "companion is resting" banner (GET /api/quota/stream) also learns when it may resume.
 */
export class QuotaMonitor {
  private controller: AbortController | null = null;
  private probeController: AbortController | null = null;
  private unsubscribe: (() => void) | null = null;

  constructor(
    private readonly guard: QuotaGuard,
    private readonly logger: { warn(obj: unknown, msg?: string): void } = { warn: () => {} },
    /**
     * Called once at startup when no usage figure is known (no persisted state, no usable
     * endpoint): makes one tiny AI call so the SDK reports the usage windows.
     */
    private readonly probe?: (
      signal: AbortSignal,
      onSdkMessage: (message: unknown) => void,
    ) => Promise<void>,
  ) {}

  start(): void {
    this.unsubscribe = this.guard.on('paused', () => this.watch());
    const d = this.guard.decision;
    if (d && !d.go) this.watch();
    // First measurement in the background (cheap: SDK events are free, the endpoint is throttled).
    void this.initialMeasure().catch((err: unknown) =>
      this.logger.warn({ err }, 'initial quota check failed'),
    );
  }

  /** Check the guard; when it knows nothing, run the probe once and check again. */
  async initialMeasure(): Promise<void> {
    const decision = await this.guard.check();
    if (!decision.unknown || !this.probe) return;
    const controller = (this.probeController = new AbortController());
    try {
      await this.probe(controller.signal, (m) => this.guard.ingestSdkMessage(m));
    } catch (err) {
      if (controller.signal.aborted) return;
      this.logger.warn({ err }, 'usage probe failed');
    }
    await this.guard.check();
  }

  stop(): void {
    this.probeController?.abort(new Error('stopped'));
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
