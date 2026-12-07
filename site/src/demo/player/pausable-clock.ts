/**
 * The player's clock: delays that hold while the demo is paused and pick up
 * with the time they had left. A paused clock also holds `whenRunning`, which
 * the player awaits between steps, so a pause during a settle takes effect
 * before the next step. Every wait rejects with an AbortError once its signal
 * aborts, which is how a stopped script unwinds.
 */

/** A clock the player can pause and resume. */
export type PausableClock = {
  /** Resolves after `ms` of running time; time spent paused doesn't count. */
  delay(ms: number, signal: AbortSignal): Promise<void>;
  /** Resolves once the clock is running (at once if it is). */
  whenRunning(signal: AbortSignal): Promise<void>;
  pause(): void;
  resume(): void;
  readonly paused: boolean;
};

/** The error a wait rejects with when its signal aborts. */
export function abortError(): DOMException {
  return new DOMException("The demo script stopped.", "AbortError");
}

/** True for the rejection a stopped script unwinds with. */
export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

type Pending = {
  remaining: number;
  startedAt: number;
  timer?: ReturnType<typeof setTimeout>;
  done: () => void;
};

/** A clock that starts running. */
export function createPausableClock(): PausableClock {
  let paused = false;
  const pending = new Set<Pending>();
  const resumed = new Set<() => void>();

  const schedule = (entry: Pending) => {
    entry.startedAt = performance.now();
    entry.timer = setTimeout(entry.done, entry.remaining);
  };

  /** Once `signal` aborts, runs `cancel` and rejects with an AbortError; returns the unsubscribe. */
  const onAbort = (signal: AbortSignal, cancel: () => void, reject: (error: unknown) => void) => {
    const abort = () => {
      cancel();
      reject(abortError());
    };
    signal.addEventListener("abort", abort, { once: true });
    return () => signal.removeEventListener("abort", abort);
  };

  return {
    get paused() {
      return paused;
    },
    delay(ms, signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(abortError());
        if (ms <= 0 && !paused) return resolve();
        const entry: Pending = {
          remaining: ms,
          startedAt: 0,
          done: () => {
            pending.delete(entry);
            detach();
            resolve();
          },
        };
        const detach = onAbort(
          signal,
          () => {
            clearTimeout(entry.timer);
            pending.delete(entry);
          },
          reject,
        );
        pending.add(entry);
        if (!paused) schedule(entry);
      });
    },
    whenRunning(signal) {
      return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(abortError());
        if (!paused) return resolve();
        const go = () => {
          detach();
          resolve();
        };
        const detach = onAbort(signal, () => resumed.delete(go), reject);
        resumed.add(go);
      });
    },
    pause() {
      if (paused) return;
      paused = true;
      const now = performance.now();
      for (const entry of pending) {
        clearTimeout(entry.timer);
        entry.remaining = Math.max(0, entry.remaining - (now - entry.startedAt));
      }
    },
    resume() {
      if (!paused) return;
      paused = false;
      for (const entry of pending) schedule(entry);
      const waiting = [...resumed];
      resumed.clear();
      for (const go of waiting) go();
    },
  };
}
