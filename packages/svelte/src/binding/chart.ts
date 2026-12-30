/**
 * The chart family for the mount binding, shared by `<Chart>` and `useChart`.
 *
 * Cues are the controlled highlight and the opaque sequence companion. Structure is the set
 * of options a chart only reads at creation. Everything else (interaction mode, selection,
 * reader) stays imperative in the component, outside the binding's keys.
 */

import type {
  ChartEventHandlers,
  ChartInput,
  ChartLayout,
  ElementRef,
  LayerInput,
} from '@opendata-ai/openchart-core';
import { compileChart } from '@opendata-ai/openchart-engine';
import {
  type ChartInstance,
  createChart,
  type InteractionMode,
  type MountFamily,
  type MountOptions,
  type UpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { PREFLIGHT_OPTIONS } from './preflight.js';

/** A chart or layer spec, as `<Chart>` accepts it. */
export type ChartMountSpec = ChartInput | LayerInput;

/** Controlled update options. Undefined leaves the chart alone, null clears once. */
export type ChartCues = Pick<UpdateOptions, 'highlight' | 'sequence'>;

/** Options a chart reads only at creation; changing one recreates it. */
export type ChartStructure = Pick<
  MountOptions,
  'renderer' | 'selectionColor' | 'markSelection' | 'rowHover' | 'autoResize'
>;

/** Every callback a chart mount forwards, read at call time. Mapped, so it is a plain record. */
export type ChartCallbacks = {
  [K in keyof ChartEventHandlers]: ChartEventHandlers[K];
} & DiagnosticHandlers & {
    onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
    onLayoutChange?: (layout: ChartLayout) => void;
  };

/** Per-instance inputs the binding does not own but a new chart must start from. */
export interface ChartCreationState {
  /** The container; read at creation because Svelte binds it after initialisation. */
  host: () => HTMLElement;
  interaction: () => InteractionMode;
  selectedElement: () => ElementRef | undefined;
  /** Runs before an instance is destroyed, such as detaching a reader from it. */
  beforeDestroy?: (chart: ChartInstance) => void;
}

// onLayoutChange is wrapped per instance in `create`, so it is not listed here.
const HANDLER_KEYS = [
  'onMarkClick',
  'onMarkHover',
  'onMarkFocus',
  'onMarkLeave',
  'onLegendToggle',
  'onAnnotationClick',
  'onHighlightChange',
  'onReveal',
  'onPlacementToolChange',
  'onEdit',
  'onSelect',
  'onDeselect',
] as const;

/**
 * Checks a chart or layer draft with the chart compiler before a structural replacement.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightChart(spec: unknown): void {
  compileChart(spec, PREFLIGHT_OPTIONS);
}

/**
 * Builds the chart family. Each handler is a stable wrapper, so a callback supplied after
 * the first render still fires and a new function never recreates the chart.
 */
export function chartFamily(
  latest: () => Partial<ChartCallbacks>,
  state: ChartCreationState,
): MountFamily<ChartInstance, ChartMountSpec, ChartCues, ChartStructure, ChartCallbacks> {
  let live: ChartInstance | undefined;
  return {
    validate: preflightChart,
    create(m) {
      const handlers = Object.fromEntries(HANDLER_KEYS.map((key) => [key, m.callback(key)]));
      const publishLayout = m.callback('onLayoutChange');
      const selectedElement = state.selectedElement();
      const sinks = diagnosticSinks(latest);
      let chart: ChartInstance | undefined;
      chart = createChart(state.host(), m.spec, {
        ...m.appearance,
        ...m.structure,
        ...handlers,
        onWarn: sinks.onWarn,
        // The chart reads this on every compile and runs its design checks only while a
        // structured listener exists, so presence follows the component without a recreation.
        get onDiagnostic() {
          return latest().onDiagnostic ? sinks.onDiagnostic : undefined;
        },
        revision: m.revision,
        suppressEntrance: m.suppressEntrance,
        sequence: m.cues.sequence ?? undefined,
        // The chart reports a refused companion through this handler only while one exists,
        // and throws otherwise, so presence is read at each report.
        get onSequenceDiagnostic() {
          return latest().onSequenceDiagnostic ? m.callback('onSequenceDiagnostic') : undefined;
        },
        // A replaced chart's late reflow must not overwrite the live chart's layout.
        onLayoutChange: (layout) => {
          if (chart && chart === live) publishLayout(layout);
        },
        interaction: state.interaction(),
        ...(selectedElement ? { selectedElement } : {}),
      });
      live = chart;
      if (m.cues.highlight !== undefined) chart.setHighlight(m.cues.highlight);
      return chart;
    },
    destroy(chart) {
      if (live === chart) live = undefined;
      state.beforeDestroy?.(chart);
      chart.destroy();
    },
  };
}
