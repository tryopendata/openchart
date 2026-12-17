/**
 * The sankey family for the mount binding, used by `<Sankey>`. It has no creation-only
 * options, so the binding only ever updates or restyles a live sankey.
 */

import type { SankeySpec } from '@opendata-ai/openchart-core';
import { compileSankey } from '@opendata-ai/openchart-engine';
import {
  createSankey,
  type MountFamily,
  type SankeyInstance,
  type SankeyMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure, PREFLIGHT_OPTIONS } from './preflight.js';

/** Every callback a sankey mount forwards, read at call time. */
export type SankeyCallbacks = DiagnosticHandlers & {
  onNodeClick?: SankeyMountOptions['onNodeClick'];
  onLinkClick?: SankeyMountOptions['onLinkClick'];
  onNodeHover?: SankeyMountOptions['onNodeHover'];
  onLinkHover?: SankeyMountOptions['onLinkHover'];
};

/**
 * Checks a sankey draft with the sankey compiler before it replaces another family.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightSankey(spec: unknown): void {
  compileSankey(spec, PREFLIGHT_OPTIONS);
}

/** Builds the sankey family. */
export function sankeyFamily(
  latest: () => Partial<SankeyCallbacks>,
  host: () => HTMLElement,
): MountFamily<SankeyInstance, SankeySpec, object, undefined, SankeyCallbacks> {
  return {
    validate: preflightSankey,
    structureOf: noSpecStructure,
    create(m) {
      return createSankey(host(), m.spec, {
        ...m.appearance,
        ...diagnosticSinks(latest),
        suppressEntrance: m.suppressEntrance,
        autoResize: true,
        onNodeClick: m.callback('onNodeClick'),
        onLinkClick: m.callback('onLinkClick'),
        onNodeHover: m.callback('onNodeHover'),
        onLinkHover: m.callback('onLinkHover'),
      });
    },
  };
}
