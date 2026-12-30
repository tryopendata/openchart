/**
 * The chart mount family, shared by `<Chart>` and `useChart` so both make the same update,
 * restyle and recreation decisions.
 */
import type { ChartInput, LayerInput } from '@opendata-ai/openchart-core';
import {
  type ChartInstance,
  createChart,
  type MountCreation,
  type MountFamily,
  type MountOptions,
  type UpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import type { Ref } from 'vue';
import type { DiagnosticCallbacks } from './diagnostics';
import { preflightChart } from './preflight';
import { mountTarget } from './use-mount-binding';

export type ChartFamilySpec = ChartInput | LayerInput;

/** Controlled update options: a series highlight and the companion sequence. */
export type ChartCues = Pick<UpdateOptions, 'highlight' | 'sequence'>;

/** Creation-only options. A change recreates the chart. */
export interface ChartStructure {
  renderer?: MountOptions['renderer'];
  selectionColor?: string;
  markSelection?: MountOptions['markSelection'];
  rowHover?: boolean;
  autoResize?: boolean;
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
  /** Whether a structured diagnostic listener is installed right now. */
  listensForDiagnostics(): boolean;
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
      const options: MountOptions = {
        ...host.options(creation),
        ...creation.structure,
        ...creation.appearance,
        onWarn: creation.callback('onWarn'),
        revision: creation.revision,
        sequence: creation.cues.sequence ?? undefined,
        suppressEntrance: creation.suppressEntrance,
      };
      // The chart reads both listeners per compile and treats a present one as handling its
      // reports (design checks run only for a structured listener, and a sequence listener
      // takes over refusals), so presence follows the host's current listeners without a
      // recreation. A getter survives only on the final object.
      const diagnostic = creation.callback('onDiagnostic');
      const sequence = creation.callback('onSequenceDiagnostic');
      Object.defineProperties(options, {
        onDiagnostic: {
          enumerable: true,
          get: () => (host.listensForDiagnostics() ? diagnostic : undefined),
        },
        onSequenceDiagnostic: {
          enumerable: true,
          get: () => (host.listensForSequence() ? sequence : undefined),
        },
      });
      const chart = createChart(mountTarget(container), creation.spec, options);
      // A controlled highlight, or its explicit clear, applies over the authored one.
      if (creation.cues.highlight !== undefined) chart.setHighlight(creation.cues.highlight);
      return chart;
    },
  };
}
