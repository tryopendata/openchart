import type { Rect } from './layout';
export interface GeoColorKeyLayout {
  kind: 'binned' | 'gradient' | 'categorical';
  field: string;
  format?: string;
  activeValue: boolean;
  distribution: boolean;
  /** Exact existing classes. Counts are finite joined observations, never area. */
  classes: Array<{
    index: number;
    color: string;
    lower?: number;
    upper?: number;
    count: number;
    x: number;
    width: number;
    y?: number;
    height?: number;
  }>;
  categories: Array<{ value: string; color: string; count: number; bounds: Rect }>;
  missing: number;
  bar?: Rect;
  domain?: [number, number];
  clampDomain?: [number, number];
  /**
   * The continuous scale behind a gradient key, so a value is placed along the bar
   * with the same transform that colors it. Absent for classed and categorical keys.
   */
  scale?: {
    type: 'linear' | 'log' | 'sqrt' | 'pow';
    exponent?: number;
    domain: [number, number];
    /** The value placed at the bar's center, for a scale centered on one. */
    domainMid?: number;
  };
  /** Measured exact-value lines keyed by tagged raw value; A prefix is replaced by the slot. */
  activeLabels?: Record<string, string[]>;
  activeRows: Rect[];
  distributionBounds?: Rect;
}
export interface GeoColorKeyDescriptor {
  features?: GeoColorKeyLayout;
  points?: GeoColorKeyLayout;
}
