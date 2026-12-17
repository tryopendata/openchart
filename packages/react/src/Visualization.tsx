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
import type { CSSProperties, JSX } from 'react';
import { BarList } from './BarList';
import { Chart } from './Chart';
import { DataTable } from './DataTable';
import { GeoMap } from './GeoMap';
import { Graph } from './Graph';
import { Race } from './Race';
import { Sankey } from './Sankey';
import { TileMap } from './TileMap';

export interface VisualizationProps {
  /** The visualization spec to render. */
  spec: VizSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Chart only. Use Chart directly to control playback through its instance. */
  sequence?: MountOptions['sequence'];
  onSequenceDiagnostic?: MountOptions['onSequenceDiagnostic'];
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

/**
 * Routes a VizSpec to the appropriate rendering component.
 *
 * Accepts any VizSpec and renders it with the correct component based on the
 * spec's type field. For event handlers, use Chart, DataTable, or Graph directly.
 */
export function Visualization({
  spec,
  onInvalidSpec,
  sequence,
  onSequenceDiagnostic,
  theme,
  darkMode,
  className,
  style,
}: VisualizationProps): JSX.Element {
  const shared = { theme, darkMode, className, style, onInvalidSpec };
  if (isTableSpec(spec)) return <DataTable spec={spec} {...shared} />;
  if (isGraphSpec(spec)) return <Graph spec={spec} {...shared} />;
  if (isSankeySpec(spec)) return <Sankey spec={spec} {...shared} />;
  if (isTileMapSpec(spec)) return <TileMap spec={spec} {...shared} />;
  if (isBarListSpec(spec)) return <BarList spec={spec} {...shared} />;
  if (isGeoMapSpec(spec)) return <GeoMap spec={spec} {...shared} />;
  if (isRaceSpec(spec)) return <Race spec={spec} {...shared} />;
  return (
    <Chart
      spec={spec}
      {...shared}
      sequence={sequence}
      onSequenceDiagnostic={onSequenceDiagnostic}
    />
  );
}
