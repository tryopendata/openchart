/**
 * Visualization routing component: renders Chart, DataTable, or Graph
 * based on the spec type. Use this when rendering arbitrary VizSpec values.
 *
 * For event handlers, use the specific component (Chart, DataTable, Graph) directly.
 */

import type { DarkMode, ThemeConfig, VizSpec } from '@opendata-ai/openchart-core';
import {
  isBarListSpec,
  isGeoMapSpec,
  isGraphSpec,
  isRaceSpec,
  isSankeySpec,
  isTableSpec,
  isTileMapSpec,
} from '@opendata-ai/openchart-core';
import type { MountOptions } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, defineComponent, h, type PropType } from 'vue';
import { BarList } from './BarList';
import { Chart } from './Chart';
import { DataTable } from './DataTable';
import { GeoMap } from './GeoMap';
import { Graph } from './Graph';
import { Race } from './Race';
import { Sankey } from './Sankey';
import { TileMap } from './TileMap';

export interface VisualizationProps {
  spec: VizSpec;
  /** Chart only. Use Chart directly to control playback through its instance. */
  sequence?: MountOptions['sequence'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  class?: string;
  style?: string | CSSProperties;
}

export const Visualization = /* @__PURE__ */ defineComponent({
  name: 'Visualization',
  props: {
    sequence: Object as PropType<MountOptions['sequence']>,
    onSequenceDiagnostic: Function as PropType<MountOptions['onSequenceDiagnostic']>,
    spec: {
      type: Object as PropType<VizSpec>,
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
    return () => {
      const { spec, theme, darkMode, class: className, style } = props;
      const sharedProps = { theme, darkMode, class: className, style };

      if (isTableSpec(spec)) {
        return h(DataTable, { ...sharedProps, spec });
      }
      if (isGraphSpec(spec)) {
        return h(Graph, { ...sharedProps, spec });
      }
      if (isSankeySpec(spec)) {
        return h(Sankey, { ...sharedProps, spec });
      }
      if (isTileMapSpec(spec)) {
        return h(TileMap, { ...sharedProps, spec });
      }
      if (isBarListSpec(spec)) {
        return h(BarList, { ...sharedProps, spec });
      }
      if (isGeoMapSpec(spec)) {
        return h(GeoMap, { ...sharedProps, spec });
      }
      if (isRaceSpec(spec)) {
        return h(Race, { ...sharedProps, spec });
      }
      return h(Chart, {
        ...sharedProps,
        spec,
        sequence: props.sequence,
        onSequenceDiagnostic: props.onSequenceDiagnostic,
      });
    };
  },
});
