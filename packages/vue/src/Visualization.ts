/**
 * Visualization routing component: renders the component for the spec's family. Use this
 * when rendering arbitrary VizInput values.
 *
 * A change within one family goes to the mounted child, whose binding accepts or refuses
 * it. A change to another family is checked with the new family's compiler first: a
 * refused draft, including a misspelled `type`, reaches Vue's error handling and the
 * current child keeps its last accepted spec and appearance. While the refused draft is
 * unchanged, a later theme or dark mode change restyles the current child without reporting
 * the draft again; any edit to the draft, in place included, checks it again.
 *
 * For event handlers, use the specific component (Chart, DataTable, Graph) directly.
 */

import type { CompileOptions, DarkMode, ThemeConfig, VizInput } from '@opendata-ai/openchart-core';
import {
  isBarListSpec,
  isGeoMapSpec,
  isGraphSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
} from '@opendata-ai/openchart-core';
import { captureMountDraft, type MountOptions } from '@opendata-ai/openchart-vanilla';
import {
  type Component,
  type CSSProperties,
  defineComponent,
  h,
  type PropType,
  shallowRef,
  watch,
} from 'vue';
import { BarList } from './BarList';
import {
  preflightBarList,
  preflightChart,
  preflightGeoMap,
  preflightGraph,
  preflightRace,
  preflightSankey,
  preflightTable,
  preflightTileMap,
} from './binding/preflight';
import { Chart, type ChartProps } from './Chart';
import { DataTable } from './DataTable';
import { GeoMap } from './GeoMap';
import { Graph } from './Graph';
import { Race } from './Race';
import { Sankey } from './Sankey';
import { TileMap } from './TileMap';

export interface VisualizationProps {
  spec: VizInput;
  /** Chart only. Use Chart directly to control playback through its instance. */
  sequence?: MountOptions['sequence'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured theme and compile diagnostics in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  class?: string;
  style?: string | CSSProperties;
}

type Family = 'table' | 'graph' | 'sankey' | 'tilemap' | 'barlist' | 'geomap' | 'race' | 'chart';

/** The family a draft belongs to. Anything unrecognized, malformed roots included, is a chart. */
function familyOf(spec: unknown): Family {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return 'chart';
  const record = spec as Record<string, unknown>;
  if (isTableSpec(record)) return 'table';
  if (isGraphSpec(record)) return 'graph';
  if (isSankeySpec(record)) return 'sankey';
  if (isTileMapSpec(record)) return 'tilemap';
  if (isBarListSpec(record)) return 'barlist';
  if (isGeoMapSpec(record)) return 'geomap';
  if (isRaceSpec(record)) return 'race';
  return 'chart';
}

// biome-ignore lint/suspicious/noExplicitAny: each check accepts its own family's spec.
const preflight: Record<Family, (spec: any) => void> = {
  table: preflightTable,
  graph: preflightGraph,
  sankey: preflightSankey,
  tilemap: preflightTileMap,
  barlist: preflightBarList,
  geomap: preflightGeoMap,
  race: preflightRace,
  chart: preflightChart,
};

const components = {
  table: DataTable,
  graph: Graph,
  sankey: Sankey,
  tilemap: TileMap,
  barlist: BarList,
  geomap: GeoMap,
  race: Race,
  chart: Chart,
} as const;

export const Visualization = /* @__PURE__ */ defineComponent({
  name: 'Visualization',
  props: {
    sequence: Object as PropType<MountOptions['sequence']>,
    onSequenceDiagnostic: Function as PropType<MountOptions['onSequenceDiagnostic']>,
    spec: {
      type: Object as PropType<VizInput>,
      required: true,
    },
    theme: {
      type: Object as PropType<ThemeConfig>,
      default: undefined,
    },
    darkMode: {
      type: String as PropType<DarkMode>,
      default: undefined,
    },
    onWarn: { type: Function as PropType<(message: string) => void>, default: undefined },
    onDiagnostic: {
      type: Function as PropType<CompileOptions['onDiagnostic']>,
      default: undefined,
    },
    class: {
      type: String,
      default: undefined,
    },
    style: {
      type: [String, Object] as PropType<string | CSSProperties>,
      default: undefined,
    },
  },
  setup(props) {
    // The child on screen with the spec and appearance it was given. Its own binding owns
    // acceptance within the family; this only guards the switch between families, which
    // commits spec and appearance together.
    const shown = shallowRef({
      family: familyOf(props.spec),
      spec: props.spec,
      sequence: props.sequence,
      theme: props.theme,
      darkMode: props.darkMode,
    });
    // The refused switch, compared by content so an equal draft is not checked again.
    let held: ReturnType<typeof captureMountDraft> | undefined;

    // Deep, so an edit made in place to a refused draft or its theme is checked again.
    watch(
      [() => props.spec, () => props.theme, () => props.darkMode, () => props.sequence],
      ([spec, theme, darkMode, sequence]) => {
        const family = familyOf(spec);
        const look = { theme, darkMode };
        if (family !== shown.value.family) {
          if (held?.matchesSpec(spec)) {
            // Only a restyle made after the refusal reaches the current child.
            if (!held.matchesAppearance(look)) {
              held = captureMountDraft(spec, look);
              shown.value = { ...shown.value, ...look };
            }
            return;
          }
          try {
            preflight[family](spec);
          } catch (error) {
            held = captureMountDraft(spec, look);
            throw error;
          }
        }
        held = undefined;
        shown.value = { family, spec, sequence, ...look };
      },
      { deep: true },
    );

    return () => {
      const { family, spec, theme, darkMode } = shown.value;
      const shared = {
        spec,
        theme,
        darkMode,
        onWarn: props.onWarn,
        onDiagnostic: props.onDiagnostic,
        class: props.class,
        style: props.style,
      };
      if (family !== 'chart') return h(components[family] as Component, shared);
      return h(Chart, {
        ...shared,
        spec: spec as ChartProps['spec'],
        sequence: shown.value.sequence,
        onSequenceDiagnostic: props.onSequenceDiagnostic,
      });
    };
  },
});
