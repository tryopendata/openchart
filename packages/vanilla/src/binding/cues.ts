/**
 * Controlled update options ("cues") such as a chart highlight or a companion sequence.
 * A cue is uncontrolled while undefined, controlled while it holds a value (sent with
 * every update), and an explicit clear when null (sent once, then left to the mount).
 */
import { samePlainData } from './plain-data';

/** Controlled update options. Undefined leaves the mount alone, null clears once. */
export type BindingCues<U> = { [K in keyof U]?: U[K] | null };

/** True when a cue gained a value or a clear since the committed set. */
export function cuesChanged<U>(next: BindingCues<U>, committed: BindingCues<U>): boolean {
  return (Object.keys(next) as Array<keyof U>).some((key) => {
    const value = next[key];
    const current = committed[key];
    if (value === undefined || samePlainData(value, current)) return false;
    // A sequence is opaque and may have been recreated from equivalent JSON.
    if (
      key === 'sequence' &&
      current &&
      typeof current === 'object' &&
      'matches' in current &&
      typeof current.matches === 'function'
    )
      return !current.matches(value);
    return true;
  });
}

/**
 * The cues to send with an update: every controlled value, and a clear only when it is
 * new. A clear already committed is omitted, so the spec's own value applies again.
 */
export function cuesForUpdate<U>(next: BindingCues<U>, committed: BindingCues<U>): Partial<U> {
  const sent: BindingCues<U> = {};
  for (const key of Object.keys(next) as Array<keyof U>) {
    const value = next[key];
    if (value === undefined) continue;
    if (value === null && committed[key] === null) continue;
    sent[key] = value;
  }
  return sent as Partial<U>;
}

/** The cues a new instance needs to show what the old one showed, clears included. */
export function cuesForCreation<U>(cues: BindingCues<U>): Partial<U> {
  const sent: BindingCues<U> = {};
  for (const key of Object.keys(cues) as Array<keyof U>) {
    if (cues[key] !== undefined) sent[key] = cues[key];
  }
  return sent as Partial<U>;
}

/**
 * Drops committed cues the caller stopped controlling. Releasing a cue issues nothing:
 * the mount keeps what it shows until the next spec update brings the authored value.
 */
export function releaseCues<U>(next: BindingCues<U>, committed: BindingCues<U>): BindingCues<U> {
  const kept: BindingCues<U> = {};
  for (const key of Object.keys(committed) as Array<keyof U>) {
    if (next[key] !== undefined) kept[key] = committed[key];
  }
  return kept;
}
