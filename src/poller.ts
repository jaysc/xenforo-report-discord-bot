export interface PollerOptions {
  run: () => Promise<void>;
  intervalMs: number;
  onError?: (error: unknown) => void;
}

/**
 * Runs `run` on a fixed interval, waiting for each run to finish before
 * scheduling the next one. Never runs two polls concurrently, so a slow API
 * call cannot cause duplicate notifications.
 */
export class Poller {
  private readonly options: PollerOptions;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private inFlight: Promise<void> | null = null;
  private stopped = false;

  constructor(options: PollerOptions) {
    this.options = options;
  }

  start(): void {
    this.schedule();
  }

  /** Stop scheduling and wait for an in-flight run to settle. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.inFlight) {
      await this.inFlight;
    }
  }

  private schedule(): void {
    if (this.stopped) {
      return;
    }
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.tick();
    }, this.options.intervalMs);
  }

  private async tick(): Promise<void> {
    if (this.stopped) {
      return;
    }

    this.inFlight = this.runOnce();
    await this.inFlight;
    this.inFlight = null;

    this.schedule();
  }

  private async runOnce(): Promise<void> {
    try {
      await this.options.run();
    } catch (error) {
      if (this.options.onError) {
        this.options.onError(error);
      } else {
        console.error("Poll failed:", error);
      }
    }
  }
}
