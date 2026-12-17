/**
 * The chart mount family, shared by `<Chart>` and `useChart` so both make the same update,
 * restyle and recreation decisions.
 */
import type { ChartSpec, LayerSpec } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChart,
  type MountCreation,
  type MountFamily,
  type MountOptions,
  type UpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import type { Ref } from 'vue';
import { type DiagnosticCallbacks, diagnosticSinks } from './diagnostics';
import { preflightChart } from './preflight';
import { mountTarget } from './use-mount-binding';

export type ChartFamilySpec = ChartSpec | LayerSpec;

/** Controlled update options: a series highlight and the companion sequence. */
export type ChartCues = Pick<UpdateOptions, 'highlight' | 'sequence'>;

/** Creation-only options. A change recreates the chart. */
export interface ChartStructure {
  renderer?: MountOptions['renderer'];
  selectionColor?: string;
  rowHover?: boolean;
  autoResize?: boolean;
  /** Whether the host listens through `onDiagnostic`. */
  diagnostics: boolean;
}

export type ChartCallbacks = DiagnosticCallbacks & {
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  onSelect?: MountOptions['onSelect'];
  onDeselect?: MountOptions['onDeselect'];
  onEdit?: MountOptions['onEdit'];
};

export type ChartCreation = MountCreation<
  ChartFamilySpec,
  ChartCues,
  ChartStructure,
  ChartCallbacks
>;

/** What a caller adds to every chart it creates. */
export interface ChartHost {
  /** Mount options particular to the caller (emitters, selection, layout publication). */
  options(creation: ChartCreation): MountOptions;
  /** Whether a sequence diagnostic listener is installed right now. */
  listensForSequence(): boolean;
}

/** Creates the chart family. */
export function chartFamily(
  container: Ref<HTMLElement | null>,
  host: ChartHost,
): MountFamily<ChartInstance, ChartFamilySpec, ChartCues, ChartStructure, ChartCallbacks> {
  return {
    validate: preflightChart,
    create(creation) {
      const { diagnostics, ...structure } = creation.structure ?? { diagnostics: false };
      const options: MountOptions = {
        ...host.options(creation),
        ...structure,
        ...creation.appearance,
        ...diagnosticSinks(creation.callback, diagnostics),
        revision: creation.revision,
        sequence: creation.cues.sequence ?? undefined,
        suppressEntrance: creation.suppressEntrance,
      };
      // The chart treats a present listener as handling refusals itself, so presence must
      // follow the host's current listener. A getter survives only on the final object.
      const forward = creation.callback('onSequenceDiagnostic');
      Object.defineProperty(options, 'onSequenceDiagnostic', {
        enumerable: true,
        get: () => (host.listensForSequence() ? forward : undefined),
      });
      const chart = createChart(mountTarget(container), creation.spec, options);
      // A controlled highlight, or its explicit clear, applies over the authored one.
      if (creation.cues.highlight !== undefined) chart.setHighlight(creation.cues.highlight);
      return chart;
    },
  };
}
