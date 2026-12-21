/** Upgrade authored v9 visualization documents and sequence companions on a copy. */
import { checkSequence } from '../compiler/authored/index';
import { visualizationChecks } from '../compiler/authored/visualization';
import { specFamily } from '../compiler/spec-family';
import type { ValidationError } from '../compiler/types';
import { validateSpec } from '../compiler/validate';
import { validateSequence } from '../sequence/validate';
import { copyDocument, isPlainRecord } from './document';
import { sequenceError } from './sequence-errors';
import type { SpecRepair } from './v8';
import { moveChartSource, removeUnknownFields, repairGraphStagger } from './v9-repairs';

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
  /** Authored positions to check visually. These do not affect validity. */
  notices?: Array<{ path: string; message: string }>;
}

function report(spec: unknown, repairs: SpecRepair[], errors: ValidationError[]): MigrationResult {
  return { spec, valid: errors.length === 0, repairs, errors };
}

function migrateVisualization(spec: unknown, stripUnknown: boolean): MigrationResult {
  if (!isPlainRecord(spec)) return report(spec, [], validateSpec(spec).errors);
  const family = specFamily(spec);
  // The stagger repair runs first so the checker sees the boolean the graph grammar declares.
  const repairs = family === 'graph' ? repairGraphStagger(spec) : [];
  const { unknownPaths } = family ? visualizationChecks[family](spec) : { unknownPaths: [] };
  const chart = family === 'chart' || family === 'layer';
  if (chart) repairs.push(...moveChartSource(spec, unknownPaths));
  if (stripUnknown) {
    // A credit that could not move safely needs an editorial decision.
    const removable = chart
      ? unknownPaths.filter((path) => !/^(?:\/layer\/\d+)*\/source$/.test(path))
      : unknownPaths;
    repairs.push(...removeUnknownFields(spec, removable));
  }
  return report(spec, repairs, validateSpec(spec).errors);
}

function migrateSequence(companion: unknown, stripUnknown: boolean): MigrationResult {
  const repairs = stripUnknown
    ? removeUnknownFields(companion, checkSequence(companion).unknownPaths)
    : [];
  const checked = validateSequence(companion);
  const errors = checked.ok
    ? []
    : checked.diagnostics.map((diagnostic) => sequenceError(diagnostic, companion));
  return report(companion, repairs, errors);
}

/**
 * Preflight a saved document, applying safe repairs without changing the original.
 *
 * The default run makes only the documented repairs: a graph's object stagger becomes `true`,
 * and a chart's top-level string source moves to `chrome.source` when no chrome source exists.
 * Unknown keys stay in the copy and are reported until `stripUnknown` removes the ones the
 * structural checker confirmed on closed objects. Enums, types, data and open records are never
 * changed. Run `migrateSpecV8` first for documents saved before v9.
 */
export function migrateSpecV9(input: unknown, options: MigrationOptions = {}): MigrationResult {
  const copy = copyDocument(input);
  const stripUnknown =
    options != null && Object.hasOwn(options, 'stripUnknown') && options.stripUnknown === true;
  return options?.kind === 'sequence'
    ? migrateSequence(copy, stripUnknown)
    : migrateVisualization(copy, stripUnknown);
}
