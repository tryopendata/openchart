/**
 * Collects dirty registrations for one document and delivers them on the owning window's next
 * animation frame: every affected host is sampled before any client commits, so one view's
 * re-render can't change what another view reads in the same batch.
 */

import type { HostSample } from '../contract';
import type { Registration } from './registration';

/** The pending frame of host refreshes for one document. */
export interface FrameQueue {
  /** Queue a live registration for the next frame, requesting one if none is pending. */
  mark(registration: Registration): void;
  /** Drop a registration's pending delivery, cancelling the frame when nothing is left. */
  forget(registration: Registration): void;
}

interface PendingRead {
  readonly registration: Registration;
  readonly generation: number;
  readonly sample: HostSample;
}

/** Hooks the registry runs between the read and commit phases. */
export interface FrameHooks {
  /** After all reads, before the first commit: refresh observer targets for the read hosts. */
  afterRead(registrations: readonly Registration[]): void;
  /** After each commit attempt: route the records that commit wrote, except to itself. */
  afterCommit(registration: Registration): void;
}

/**
 * Creates the queue for one window.
 *
 * A flush that saw failures throws after every other client has been served: the original
 * error when one sample or commit failed, an AggregateError holding each original otherwise.
 */
export function createFrameQueue(view: Window, hooks: FrameHooks): FrameQueue {
  const dirty = new Set<Registration>();
  let frame: number | undefined;

  function flush() {
    frame = undefined;
    const batch = [...dirty];
    dirty.clear();
    const failures: unknown[] = [];
    const reads = readSamples(batch, failures);
    hooks.afterRead(reads.map((read) => read.registration));
    for (const { registration, generation, sample } of reads) {
      // A rebind or dispose during an earlier commit makes this read stale.
      if (!registration.live || registration.generation !== generation) continue;
      try {
        registration.client.commit(sample);
      } catch (error) {
        failures.push(error);
      } finally {
        hooks.afterCommit(registration);
      }
    }
    rethrow(failures);
  }

  return {
    mark(registration) {
      if (!registration.live) return;
      dirty.add(registration);
      frame ??= view.requestAnimationFrame(flush);
    },
    forget(registration) {
      dirty.delete(registration);
      if (dirty.size > 0 || frame === undefined) return;
      view.cancelAnimationFrame(frame);
      frame = undefined;
    },
  };
}

function readSamples(batch: readonly Registration[], failures: unknown[]): PendingRead[] {
  const reads: PendingRead[] = [];
  for (const registration of batch) {
    if (!registration.live) continue;
    try {
      const sample = registration.client.sample();
      reads.push({ registration, generation: registration.generation, sample });
    } catch (error) {
      failures.push(error);
    }
  }
  return reads;
}

function rethrow(failures: readonly unknown[]) {
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new AggregateError(
      failures,
      `${failures.length} OpenChart host theme refreshes failed in one frame; each original error is in .errors.`,
    );
  }
}
