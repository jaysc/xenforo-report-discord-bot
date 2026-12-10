import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Poller } from "../poller";

describe("Poller", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("never starts a second run while one is in flight", async () => {
    let finishRun = () => {};
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishRun = resolve;
        })
    );
    const poller = new Poller({ run, intervalMs: 1000 });

    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(1);

    // Several intervals pass while the first run is still pending.
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(1);

    finishRun();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);

    finishRun();
    await poller.stop();
  });

  it("schedules the next run only after the previous one settles", async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const poller = new Poller({ run, intervalMs: 1000 });

    poller.start();
    await vi.advanceTimersByTimeAsync(999);
    expect(run).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(1);

    await poller.stop();
  });

  it("keeps polling after a failed run and reports the error", async () => {
    const onError = vi.fn();
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(undefined);
    const poller = new Poller({ run, intervalMs: 1000, onError });

    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(onError).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(2);

    await poller.stop();
  });

  it("stop waits for the in-flight run and schedules nothing more", async () => {
    let finishRun = () => {};
    const run = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finishRun = resolve;
        })
    );
    const poller = new Poller({ run, intervalMs: 1000 });

    poller.start();
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(1);

    const stopping = poller.stop();
    finishRun();
    await stopping;

    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
