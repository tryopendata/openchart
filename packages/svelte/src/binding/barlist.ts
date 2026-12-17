/**
 * The bar list family for the mount binding, used by `<BarList>`. It has no creation-only
 * options, so the binding only ever updates or restyles a live bar list.
 */

import type { BarListSpec } from '@opendata-ai/openchart-core';
import { compileBarList } from '@opendata-ai/openchart-engine';
import {
  type BarListInstance,
  type BarListMountOptions,
  createBarList,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure, PREFLIGHT_OPTIONS } from './preflight.js';

/** Every callback a bar list mount forwards, read at call time. */
export type BarListCallbacks = DiagnosticHandlers & {
  onRowClick?: BarListMountOptions['onRowClick'];
  onRowHover?: BarListMountOptions['onRowHover'];
};

/**
 * Checks a bar list draft with the bar list compiler before it replaces another family.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightBarList(spec: unknown): void {
  compileBarList(spec, PREFLIGHT_OPTIONS);
}

/** Builds the bar list family. */
export function barListFamily(
  latest: () => Partial<BarListCallbacks>,
  host: () => HTMLElement,
): MountFamily<BarListInstance, BarListSpec, object, undefined, BarListCallbacks> {
  return {
    validate: preflightBarList,
    structureOf: noSpecStructure,
    create(m) {
      return createBarList(host(), m.spec, {
        ...m.appearance,
        ...diagnosticSinks(latest),
        suppressEntrance: m.suppressEntrance,
        autoResize: true,
        onRowClick: m.callback('onRowClick'),
        onRowHover: m.callback('onRowHover'),
      });
    },
  };
}
