/**
 * How bars that share a category band or bin are arranged. Domains, geometry, legends, labels and
 * tooltips all read this one decision, so they cannot disagree about what `stack` means.
 */
import type { Encoding, EncodingChannel } from '@opendata-ai/openchart-core';
import { isBinnedBarEncoding } from '../post-process';

/** The offsets a stack can use. */
export type BarStackMode = 'zero' | 'normalize' | 'center';

/** One resolved arrangement, plus the channel and authorship it came from. */
export interface BarArrangement {
  /** A stack offset, side-by-side slots, or a shared baseline and band. */
  mode: BarStackMode | 'group' | 'overlay';
  /** The quantitative channel whose `stack` was read. */
  axis: 'x' | 'y';
  /** No `stack` was authored, so `mode` is the default for this bar shape. */
  implicit: boolean;
}

function requestedMode(stack: EncodingChannel['stack'], binned: boolean): BarArrangement['mode'] {
  if (stack === 'normalize' || stack === 'center') return stack;
  if (stack === true || stack === 'zero') return 'zero';
  // Bins overlap unless a stack is authored. Categories stack unless told otherwise.
  if (binned || stack === 'overlay') return 'overlay';
  return stack === undefined ? 'zero' : 'group';
}

/**
 * Resolve the arrangement of a bar mark from its effective encoding, after breakpoint overrides.
 * Callers check the mark type; any other mark gives `stack` its own meaning.
 */
export function resolveBarArrangement(encoding: Partial<Encoding>): BarArrangement {
  const binned = isBinnedBarEncoding('bar', encoding);
  const axis = binned || encoding.x?.type !== 'quantitative' ? 'y' : 'x';
  const stack = encoding[axis]?.stack;
  return { mode: requestedMode(stack, binned), axis, implicit: stack === undefined };
}

/** Whether a mode accumulates its series, which needs summed domains and stack totals. */
export function isStackMode(mode: BarArrangement['mode']): mode is BarStackMode {
  return mode !== 'group' && mode !== 'overlay';
}

/** Whether the author asked for a stack, rather than getting the categorical default. */
export function isAuthoredStack({ mode, implicit }: BarArrangement): boolean {
  return !implicit && isStackMode(mode);
}
