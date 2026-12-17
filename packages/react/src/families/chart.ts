/**
 * The chart family for the shared binding, used by both `<Chart>` and `useChart` so the two
 * make the same update, restyle and recreation decisions.
 */
import type {
  ChartEventHandlers,
  ChartLayout,
  ChartSpec,
  CompileOptions,
  LayerSpec,
} from '@opendata-ai/openchart-core';
import { compileChart, compileLayer } from '@opendata-ai/openchart-engine';
import {
  type ChartInstance,
  createChart,
  type MountFamily,
  type MountOptions,
  type UpdateOptions,
} from '@opendata-ai/openchart-vanilla';
import { PREFLIGHT } from '../binding/preflight';

export type ChartDocument = ChartSpec | LayerSpec;

/** Controlled update options: `undefined` leaves the chart alone, `null` clears once. */
export type ChartCues = Pick<UpdateOptions, 'highlight' | 'sequence'>;

/** Creation-only options. Changing one recreates the chart without replaying its entrance. */
export interface ChartStructure {
  renderer?: MountOptions['renderer'];
  rowHover?: boolean;
  autoResize?: boolean;
  selectionColor?: string;
}

/** Callbacks the binding keeps current. `onWarn` always has a sink, the console by default. */
export type ChartCallbacks = Omit<ChartEventHandlers, 'revision'> & {
  onWarn: (message: string) => void;
  onDiagnostic?: CompileOptions['onDiagnostic'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  onLayoutChange?: (layout: ChartLayout) => void;
};

/** What the family reads from the current render besides the binding input. */
export interface ChartHost {
  /** Interaction mode and controlled selection for a new instance. Always name the mode:
   * every handler is passed as a wrapper, so the mount's inference would pick edit. */
  creation(): Pick<MountOptions, 'interaction' | 'selectedElement'>;
  /** Whether the current render supplies a structured or sequence diagnostic listener. */
  listens(key: 'onDiagnostic' | 'onSequenceDiagnostic'): boolean;
  /** Releases anything attached to an instance, such as a reader, before it is destroyed. */
  release?(chart: ChartInstance): void;
}

const HANDLERS = [
  'onMarkClick',
  'onMarkHover',
  'onMarkFocus',
  'onMarkLeave',
  'onLegendToggle',
  'onHighlightChange',
  'onAnnotationClick',
  'onEdit',
  'onSelect',
  'onDeselect',
  'onReveal',
  'onPlacementToolChange',
] as const;

/**
 * Checks a chart or layer draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightChart(spec: ChartDocument): void {
  if (spec && typeof spec === 'object' && 'layer' in spec) compileLayer(spec, PREFLIGHT);
  else compileChart(spec, PREFLIGHT);
}

/** Creates the chart family for one container. */
export function chartFamily(
  container: HTMLElement,
  host: ChartHost,
): MountFamily<ChartInstance, ChartDocument, ChartCues, ChartStructure, ChartCallbacks> {
  let live: ChartInstance | undefined;
  return {
    validate: preflightChart,
    create(m) {
      let chart: ChartInstance | undefined;
      const handlers = Object.fromEntries(HANDLERS.map((key) => [key, m.callback(key)]));
      const diagnostic = m.callback('onDiagnostic');
      const sequenceDiagnostic = m.callback('onSequenceDiagnostic');
      const layoutChange = m.callback('onLayoutChange');
      const options: MountOptions = {
        ...handlers,
        ...m.appearance,
        ...m.structure,
        ...host.creation(),
        revision: m.revision,
        suppressEntrance: m.suppressEntrance,
        sequence: m.cues.sequence ?? undefined,
        onWarn: m.callback('onWarn'),
        // The mount reads these per compile, so a listener added later takes over at once.
        get onDiagnostic() {
          return host.listens('onDiagnostic') ? diagnostic : undefined;
        },
        get onSequenceDiagnostic() {
          return host.listens('onSequenceDiagnostic') ? sequenceDiagnostic : undefined;
        },
        // A replaced or still-constructing instance never publishes.
        onLayoutChange(layout) {
          if (chart && chart === live) layoutChange(layout);
        },
      };
      chart = createChart(container, m.spec, options);
      if (m.cues.highlight !== undefined) chart.setHighlight(m.cues.highlight);
      live = chart;
      return chart;
    },
    destroy(chart) {
      if (live === chart) live = undefined;
      host.release?.(chart);
      chart.destroy();
    },
  };
}
