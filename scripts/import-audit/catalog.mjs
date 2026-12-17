/** Public migration map shared by the source audit and --list. */
const SCOPE = '@opendata-ai/openchart-';
const CORE_ROOTS = ['core', 'react', 'vue', 'svelte'].map((name) => SCOPE + name);
const ENGINE_ROOTS = [`${SCOPE}engine`];
/** Version-locked paths publishers must avoid. */
export const INTERNAL_ENTRIES = [`${SCOPE}core/internal`, `${SCOPE}engine/internal`];
/** Path to the upgrade guide from the checkout root. */
export const GUIDE = 'docs/migrating-v10.md';
const REMOVED_GROUPS = [
  {
    roots: CORE_ROOTS,
    anchor: 'layout-metrics',
    replacement:
      'Read positions from the compiled layout (compileChart: area, axes) or set theme.spacing.',
    names: [
      'AXIS_TITLE_GAP',
      'AXIS_TITLE_OFFSET_COMPACT',
      'AXIS_TITLE_OFFSET_DEFAULT',
      'AXIS_TITLE_TRAILING_PAD',
      'HPAD_COMPACT_FRACTION',
      'HPAD_COMPACT_MIN',
      'INLINE_Y_TICK_OFFSET',
      'LABEL_GAP_COMPACT',
      'LABEL_GAP_DEFAULT',
      'MAX_LEFT_LABEL_FRACTION_COMPACT',
      'MAX_LEFT_LABEL_FRACTION_DEFAULT',
      'MAX_LEFT_LABEL_FRACTION_MEDIUM',
      'MAX_LEFT_LABEL_FRACTION_MEDIUM_MAX',
      'TICK_LABEL_OFFSET',
      'TICK_LINE_HEIGHT_FACTOR',
      'TOP_PAD_EXTRA_NARROW',
      'X_AXIS_BAND_HEIGHT',
      'X_AXIS_ROTATED_EXTENT_CAP',
      'X_AXIS_TITLE_BAND',
      'X_AXIS_TITLE_BAND_ROTATED',
    ],
  },
  {
    roots: ENGINE_ROOTS,
    anchor: 'annotation-geometry',
    replacement:
      'Read layout.annotations, or preview edits with createAnnotationEditContext and previewAnnotationMove, previewConnectorBend or previewConnectorOffset.',
    names: ['automaticControlPoint', 'interpolateAnnotationGeometry', 'refreshConnector'],
  },
  {
    roots: ENGINE_ROOTS,
    anchor: 'map-flow-geometry',
    replacement: 'Read lineMarks[].shape, centerline and head from compileGeoMap.',
    names: ['cubicPath', 'flowShapeFromPath'],
  },
];

/** Removed name and package pairs, keyed `${source} ${name}`. */
export const REMOVED = new Map(
  REMOVED_GROUPS.flatMap(({ roots, names, ...guidance }) =>
    roots.flatMap((source) => names.map((name) => [`${source} ${name}`, { name, ...guidance }])),
  ),
);
/** Package roots with removed exports. */
export const AUDITED_SOURCES = new Set([...CORE_ROOTS, ...ENGINE_ROOTS]);

/** Returns the old-to-new symbol map that --list prints. */
export function symbolMap() {
  return REMOVED_GROUPS.flatMap(({ roots, names, anchor, replacement }) =>
    names.map((name) => ({ name, packages: roots, replacement, guide: `${GUIDE}#${anchor}` })),
  );
}
