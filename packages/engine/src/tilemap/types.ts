/**
 * Internal normalized tilemap spec type used by the compilation pipeline.
 *
 * This mirrors NormalizedSankeySpec: all optional fields have been filled
 * with sensible defaults. It's an engine implementation detail, not a public contract.
 */

import type {
  AnimationSpec,
  LegendConfig,
  ThemeConfig,
  TileMapEncoding,
  TileMapPalette,
} from '@opendata-ai/openchart-core';

import type { NormalizedChrome } from '../compiler/types';

/** A TileMapSpec with all optional fields filled with defaults. */
export interface NormalizedTileMapSpec {
  type: 'tilemap';
  data: Record<string, unknown>[];
  encoding: TileMapEncoding;
  palette: TileMapPalette;
  colors?: Record<string, string>;
  chrome: NormalizedChrome;
  /** Resolved chrome-layout mode (`'notes'` when omitted on the spec). */
  chromeLayout: 'subtract' | 'grow' | 'notes';
  legend?: LegendConfig;
  theme: ThemeConfig;
  /** Authored formatting locale, resolved at compilation. */
  locale?: string;
  watermark: boolean;
  animation?: AnimationSpec;
  valueFormat?: string;
}
