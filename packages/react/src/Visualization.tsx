/**
 * Visualization routing component: renders the component for the spec's family. Use this
 * when rendering arbitrary VizInput values.
 *
 * A draft of the mounted family goes straight to the mounted child, whose binding keeps the
 * last accepted view on rejection. A draft of another family, including a misspelled type,
 * is checked with that family's compiler before the child changes, so a refused switch
 * never tears down the current figure.
 *
 * For event handlers, use the specific component (Chart, DataTable, Graph) directly.
 */

import type {
  BarListSpec,
  DarkMode,
  GeoMapSpec,
  GraphSpec,
  RaceSpec,
  SankeySpec,
  TableSpec,
  ThemeConfig,
  TileMapSpec,
  VizInput,
} from '@opendata-ai/openchart-core';
import { captureMountDraft, type MountOptions } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, type JSX, useEffect, useRef, useState } from 'react';
import { BarList, preflightBarList } from './BarList';
import { reportInvalidSpec } from './binding/invalid-spec';
import { Chart } from './Chart';
import { DataTable } from './DataTable';
import { type ChartDocument, preflightChart } from './families/chart';
import { preflightGraph } from './families/graph';
import { preflightTable } from './families/table';
import { GeoMap, preflightGeoMap } from './GeoMap';
import { Graph } from './Graph';
import { preflightRace, Race } from './Race';
import { preflightSankey, Sankey } from './Sankey';
import { preflightTileMap, TileMap } from './TileMap';

export interface VisualizationProps {
  /** The visualization spec to render. */
  spec: VizInput;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Receive compiler warnings when there is no structured diagnostic. */
  onWarn?: MountOptions['onWarn'];
  /** Receive diagnostics from the active visualization. */
  onDiagnostic?: MountOptions['onDiagnostic'];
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

const PREFLIGHTS = {
  chart: preflightChart,
  table: preflightTable,
  graph: preflightGraph,
  sankey: preflightSankey,
  tilemap: preflightTileMap,
  barlist: preflightBarList,
  map: preflightGeoMap,
  race: preflightRace,
} as const;

type Family = keyof typeof PREFLIGHTS;

/** The family a draft names. Anything that is not a typed family's `type` is a chart. */
function familyOf(spec: unknown): Family {
  if (!spec || typeof spec !== 'object') return 'chart';
  // Read the own value only: a draft's shape is unchecked here.
  const type: unknown = Object.getOwnPropertyDescriptor(spec, 'type')?.value;
  return typeof type === 'string' && type !== 'chart' && Object.hasOwn(PREFLIGHTS, type)
    ? (type as Family)
    : 'chart';
}

type Look = Pick<VisualizationProps, 'theme' | 'darkMode'>;

/** What the mounted child last received; it keeps this while a switch is pending or refused. */
interface Forwarded {
  spec: VizInput;
  sequence: VisualizationProps['sequence'];
  look: Look;
}

/**
 * A refused switch draft and the appearance it came with, compared by content so an
 * equivalent re-render (bigints and cycles included) is recognized and never reported twice.
 */
type Refusal = ReturnType<typeof captureMountDraft>;

/**
 * Routes a VizInput to the appropriate rendering component.
 *
 * Accepts any VizInput and renders it with the correct component based on the spec's type
 * field. For event handlers, use Chart, DataTable, or Graph directly.
 */
export function Visualization({
  spec,
  onInvalidSpec,
  onWarn,
  onDiagnostic,
  sequence,
  onSequenceDiagnostic,
  theme,
  darkMode,
  className,
  style,
}: VisualizationProps): JSX.Element {
  const family = familyOf(spec);
  const [mounted, setMounted] = useState(family);
  const forwarded = useRef<Forwarded>({ spec, sequence, look: { theme, darkMode } });
  const refused = useRef<Refusal | undefined>(undefined);
  const switching = family !== mounted;
  const held = refused.current;
  const isHeld = switching && held !== undefined && held.matchesSpec(spec);
  // A switch commits spec and appearance together. Only a restyle made after the refusal,
  // with the refused draft unchanged, reaches the mounted child.
  const restyled = isHeld && !held.matchesAppearance({ theme, darkMode });
  const child: Forwarded = !switching
    ? { spec, sequence, look: { theme, darkMode } }
    : {
        ...forwarded.current,
        look: restyled ? { theme, darkMode } : forwarded.current.look,
      };

  useEffect(() => {
    if (!switching) {
      forwarded.current = { spec, sequence, look: { theme, darkMode } };
      refused.current = undefined;
      return;
    }
    if (isHeld) {
      forwarded.current = { ...forwarded.current, look: child.look };
      if (restyled) refused.current = captureMountDraft(spec, { theme, darkMode });
      return;
    }
    try {
      PREFLIGHTS[family](spec as never);
    } catch (error) {
      refused.current = captureMountDraft(spec, { theme, darkMode });
      reportInvalidSpec(error, onInvalidSpec);
      return;
    }
    refused.current = undefined;
    forwarded.current = { spec, sequence, look: { theme, darkMode } };
    setMounted(family);
  });

  const childSpec = child.spec;
  const shared = { ...child.look, className, style, onInvalidSpec, onWarn, onDiagnostic };
  switch (mounted) {
    case 'table':
      return <DataTable spec={childSpec as TableSpec} {...shared} />;
    case 'graph':
      return <Graph spec={childSpec as GraphSpec} {...shared} />;
    case 'sankey':
      return <Sankey spec={childSpec as SankeySpec} {...shared} />;
    case 'tilemap':
      return <TileMap spec={childSpec as TileMapSpec} {...shared} />;
    case 'barlist':
      return <BarList spec={childSpec as BarListSpec} {...shared} />;
    case 'map':
      return <GeoMap spec={childSpec as GeoMapSpec} {...shared} />;
    case 'race':
      return <Race spec={childSpec as RaceSpec} {...shared} />;
    default:
      return (
        <Chart
          spec={childSpec as ChartDocument}
          {...shared}
          sequence={child.sequence}
          onSequenceDiagnostic={onSequenceDiagnostic}
        />
      );
  }
}
