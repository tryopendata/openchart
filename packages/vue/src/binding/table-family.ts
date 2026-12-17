/**
 * The table mount family, shared by `<DataTable>` and `useTable` so both make the same
 * update, restyle and recreation decisions. Reader state (sort, search, page) stays out of
 * the structure: it is applied in place.
 */
import type { TableSpec } from '@opendata-ai/openchart-core';
import {
  createTable,
  type MountCreation,
  type MountFamily,
  type TableInstance,
  type TableMountOptions,
  type TableUpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import type { Ref } from 'vue';
import { type DiagnosticCallbacks, diagnosticSinks } from './diagnostics';
import { preflightTable } from './preflight';
import { mountTarget } from './use-mount-binding';

/** Creation-only options. A change recreates the table. */
export interface TableStructure {
  autoResize?: boolean;
  watermark?: boolean;
  interaction?: TableMountOptions['interaction'];
  selectionColor?: string;
}

/** Controlled update options. Undefined leaves the table alone, null clears once. */
export type TableCues = Pick<TableUpdateOptions, 'selectedElement'>;

export type TableCallbacks = DiagnosticCallbacks & {
  onRowClick?: TableMountOptions['onRowClick'];
  onStateChange?: TableMountOptions['onStateChange'];
  onSelect?: TableMountOptions['onSelect'];
  onDeselect?: TableMountOptions['onDeselect'];
};

export type TableCreation = MountCreation<TableSpec, TableCues, TableStructure, TableCallbacks>;

/**
 * Creates the table family.
 *
 * @param extra - Creation-time options such as controlled reader state, read when an
 * instance is created.
 */
export function tableFamily(
  container: Ref<HTMLElement | null>,
  extra: (creation: TableCreation) => TableMountOptions,
): MountFamily<TableInstance, TableSpec, TableCues, TableStructure, TableCallbacks> {
  return {
    validate: preflightTable,
    create(creation) {
      return createTable(mountTarget(container), creation.spec, {
        ...extra(creation),
        ...creation.structure,
        ...creation.appearance,
        ...(creation.cues.selectedElement !== undefined
          ? { selectedElement: creation.cues.selectedElement }
          : {}),
        ...diagnosticSinks(creation.callback),
        onRowClick: creation.callback('onRowClick'),
        onStateChange: creation.callback('onStateChange'),
        onSelect: creation.callback('onSelect'),
        onDeselect: creation.callback('onDeselect'),
        suppressEntrance: creation.suppressEntrance,
      });
    },
  };
}
