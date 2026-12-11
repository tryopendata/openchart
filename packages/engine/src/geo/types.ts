import type {
  AnimationSpec,
  FieldMetadata,
  GeoCallout,
  GeoMapEncoding,
  GeoMapGeo,
  GeoMapLinesLayer,
  GeoMapPointsLayer,
  GeoMapProjectionSpec,
  LegendConfig,
  ThemeConfig,
} from '@opendata-ai/openchart-core';

import type { NormalizedChrome } from '../compiler/types';

export interface NormalizedGeoMapSpec {
  type: 'map';
  // Projection stays optional until topology inference. Zoom remains runtime
  // interaction; compilation reads only its portable control obstacle.
  geo: Required<Pick<GeoMapGeo, 'features' | 'idField' | 'focus'>> &
    Omit<GeoMapGeo, 'features' | 'idField' | 'focus'> & {
      projection?: GeoMapProjectionSpec;
      zoom?: GeoMapGeo['zoom'];
    };
  data: Record<string, unknown>[];
  encoding: GeoMapEncoding;
  chrome: NormalizedChrome;
  /** Resolved chrome-layout mode (`'notes'` when omitted on the spec). */
  chromeLayout: 'subtract' | 'grow' | 'notes';
  legend?: LegendConfig;
  theme: ThemeConfig;
  /** Authored formatting locale, resolved at compilation. */
  locale?: string;
  watermark: boolean;
  animation?: AnimationSpec;
  points?: GeoMapPointsLayer;
  lines?: GeoMapLinesLayer;
  fields?: Record<string, FieldMetadata>;
  callouts?: GeoCallout[];
  colorKey?: { activeValue?: boolean; distribution?: boolean };
}
