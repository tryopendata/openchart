/** Public input paths. An empty path denotes the reference surface, which never paints the canvas. */
export interface HostRole {
  readonly kind: 'color' | 'surface' | 'length' | 'weight' | 'family' | 'number';
  readonly path: readonly (string | number)[];
  readonly min?: number;
  readonly max?: number;
}

export const HOST_ROLES = {
  '--oc-font-family': { kind: 'family', path: ['fonts', 'family'] },
  '--oc-font-mono': { kind: 'family', path: ['fonts', 'mono'] },
  '--oc-body-size': { kind: 'length', path: ['fonts', 'sizes', 'body'] },
  '--oc-axis-tick-size': { kind: 'length', path: ['fonts', 'sizes', 'axisTick'] },
  '--oc-bg': { kind: 'surface', path: [] },
  '--oc-border-radius': { kind: 'length', path: ['borderRadius'] },
  '--oc-text': { kind: 'color', path: ['colors', 'text'] },
  '--oc-gridline': { kind: 'color', path: ['colors', 'gridline'] },
  '--oc-axis': { kind: 'color', path: ['colors', 'hairline'] },
  '--oc-text-muted': { kind: 'color', path: ['colors', 'axis'] },
  '--oc-gridline-zero': { kind: 'color', path: ['colors', 'gridlineZero'] },
  '--oc-title-size': { kind: 'length', path: ['chrome', 'title', 'fontSize'] },
  '--oc-title-weight': { kind: 'weight', path: ['chrome', 'title', 'fontWeight'] },
  '--oc-subtitle-size': { kind: 'length', path: ['chrome', 'subtitle', 'fontSize'] },
  '--oc-subtitle-weight': { kind: 'weight', path: ['chrome', 'subtitle', 'fontWeight'] },
  '--oc-eyebrow-size': { kind: 'length', path: ['chrome', 'eyebrow', 'fontSize'] },
  '--oc-eyebrow-weight': { kind: 'weight', path: ['chrome', 'eyebrow', 'fontWeight'] },
  '--oc-source-size': { kind: 'length', path: ['chrome', 'source', 'fontSize'] },
  '--oc-source-weight': { kind: 'weight', path: ['chrome', 'source', 'fontWeight'] },
  '--oc-series-1': { kind: 'color', path: ['colors', 'categorical', 0] },
  '--oc-series-1-fill': { kind: 'color', path: ['colors', 'categoricalFill', 0] },
  '--oc-series-2': { kind: 'color', path: ['colors', 'categorical', 1] },
  '--oc-series-2-fill': { kind: 'color', path: ['colors', 'categoricalFill', 1] },
  '--oc-series-3': { kind: 'color', path: ['colors', 'categorical', 2] },
  '--oc-series-3-fill': { kind: 'color', path: ['colors', 'categoricalFill', 2] },
  '--oc-series-4': { kind: 'color', path: ['colors', 'categorical', 3] },
  '--oc-series-4-fill': { kind: 'color', path: ['colors', 'categoricalFill', 3] },
  '--oc-series-5': { kind: 'color', path: ['colors', 'categorical', 4] },
  '--oc-series-5-fill': { kind: 'color', path: ['colors', 'categoricalFill', 4] },
  '--oc-series-6': { kind: 'color', path: ['colors', 'categorical', 5] },
  '--oc-series-6-fill': { kind: 'color', path: ['colors', 'categoricalFill', 5] },
} as const satisfies Record<string, HostRole>;

/** Concrete publisher defaults for the selected mode. Sizes are numbers in CSS pixels. */
export type HostThemeDefaults = {
  [Key in keyof typeof HOST_ROLES]?: (typeof HOST_ROLES)[Key]['kind'] extends
    | 'color'
    | 'surface'
    | 'family'
    ? string
    : number;
};
