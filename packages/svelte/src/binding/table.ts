/**
 * The table family for the mount binding, shared by `<DataTable>` and `useTable`.
 *
 * The selected column is the only cue. Controlled sort, search and page stay outside the
 * binding: a table starts from them and the component pushes later values through
 * `setState`, so they never count as a structural change.
 */

import type { TableSpec } from '@opendata-ai/openchart-core';
import { compileTable } from '@opendata-ai/openchart-engine';
import {
  createTable,
  type MountFamily,
  type TableInstance,
  type TableMountOptions,
  type TableState,
  type TableUpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure, PREFLIGHT_OPTIONS } from './preflight.js';

/** Controlled update options. Undefined leaves the table alone, null clears once. */
export type TableCues = Pick<TableUpdateOptions, 'selectedElement'>;

/** Options a table reads only at creation; changing one recreates it. */
export type TableStructure = Pick<
  TableMountOptions,
  'autoResize' | 'watermark' | 'interaction' | 'selectionColor'
>;

/** Every callback a table mount forwards, read at call time. */
export type TableCallbacks = DiagnosticHandlers & {
  onRowClick?: TableMountOptions['onRowClick'];
  onStateChange?: TableMountOptions['onStateChange'];
  onSelect?: TableMountOptions['onSelect'];
  onDeselect?: TableMountOptions['onDeselect'];
};

/** Controlled sort, search and page, or undefined for an uncontrolled table. */
export type ControlledTableState = TableMountOptions['externalState'];

/**
 * Checks a table draft with the table compiler before a structural replacement.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightTable(spec: unknown): void {
  compileTable(spec, PREFLIGHT_OPTIONS);
}

/** Builds the table family. A new table starts from the current controlled state. */
export function tableFamily(
  latest: () => Partial<TableCallbacks>,
  host: () => HTMLElement,
  controlled: () => ControlledTableState,
): MountFamily<TableInstance, TableSpec, TableCues, TableStructure, TableCallbacks> {
  return {
    validate: preflightTable,
    structureOf: noSpecStructure,
    create(m) {
      const externalState = controlled();
      return createTable(host(), m.spec, {
        ...m.appearance,
        ...m.structure,
        ...diagnosticSinks(latest),
        suppressEntrance: m.suppressEntrance,
        onRowClick: m.callback('onRowClick'),
        onStateChange: m.callback('onStateChange'),
        onSelect: m.callback('onSelect'),
        onDeselect: m.callback('onDeselect'),
        ...(m.cues.selectedElement !== undefined
          ? { selectedElement: m.cues.selectedElement }
          : {}),
        ...(externalState ? { externalState } : {}),
      });
    },
  };
}

/** True when two controlled states would draw the same table. */
export function sameTableState(a: Partial<TableState>, b: Partial<TableState>): boolean {
  return (
    a.sort?.column === b.sort?.column &&
    a.sort?.direction === b.sort?.direction &&
    (a.search ?? '') === (b.search ?? '') &&
    (a.page ?? 0) === (b.page ?? 0)
  );
}
