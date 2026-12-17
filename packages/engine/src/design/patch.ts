import type { SpecPatch, VizSpec } from '@opendata-ai/openchart-core';
import { applyEditTransaction } from '@opendata-ai/openchart-core';
import { patchPrecondition } from './patch-precondition';

export interface AppliedSpecPatch {
  spec: VizSpec;
  /** Undoes the patch; its precondition is the patched document. */
  inverse: SpecPatch;
}

/**
 * Apply a patch atomically through `applyEditTransaction`. Throws when the
 * document changed since the patch was produced or any operation is invalid;
 * the input spec is never mutated.
 */
export function applySpecPatch(spec: VizSpec, patch: SpecPatch): AppliedSpecPatch {
  const before = patchPrecondition(spec);
  if (before === undefined || before !== patch.precondition)
    throw new Error('This suggestion is stale. Review the current document again.');
  const result = applyEditTransaction(spec, { ops: patch.changes });
  if (!result.ok)
    throw new Error(
      `Patch operation ${result.error.opIndex} at "${result.error.path}" failed: ${result.error.reason}`,
    );
  const precondition = patchPrecondition(result.spec);
  if (precondition === undefined) throw new Error('The patch would produce a non-JSON document.');
  return {
    spec: result.spec,
    inverse: {
      label: `Undo: ${patch.label}`,
      precondition,
      changes: result.inverse.ops,
    },
  };
}
