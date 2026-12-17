/** Upgrade authored v9 visualization documents and sequence companions on a copy. */
import type { ValidationError } from '../compiler/types';
import type { SpecRepair } from './v8';

/** Unrecognized configuration is retained unless explicitly removed. */
export interface MigrationOptions {
  /** The companion and its base chart are separate documents. Defaults to a visualization. */
  kind?: 'spec' | 'sequence';
  /** Remove confirmed unknown keys only from closed configuration objects. */
  stripUnknown?: boolean;
}

/** Review all repairs and unresolved errors before storing a migrated document. */
export interface MigrationResult {
  /** A copy that may still need manual edits. */
  spec: unknown;
  /** True when the destination validator accepts the copy. */
  valid: boolean;
  /** Changes with original JSON Pointers and values for rollback. */
  repairs: SpecRepair[];
  /** Remaining structural and semantic problems in the copy. */
  errors: ValidationError[];
}

/** Preflight a saved document, applying safe repairs without changing the original. */
export function migrateSpecV9(_input: unknown, _options: MigrationOptions = {}): MigrationResult {
  throw new Error('v9 document migration is not implemented');
}
