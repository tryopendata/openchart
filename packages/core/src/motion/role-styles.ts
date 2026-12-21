/** Selector and stylesheet metadata keyed by role. Choreography owns cascade order. */
import type { EntranceRole, EntranceRoleDef } from './choreography';

type MatchFields = Pick<EntranceRoleDef, 'selectors' | 'suppress' | 'horizontalKeyframe'>;
type StylesheetFields = Pick<EntranceRoleDef, 'emit' | 'accent' | 'comment'>;

export const ROLE_MATCH: Record<EntranceRole, MatchFields> = {
  bar: {
    selectors: ['.oc-mark-rect :is(rect, path)', '.oc-mark-bar :is(rect, path)'],
    horizontalKeyframe: 'oc-enter-bar-h',
  },
  'bar-h': {
    selectors: [
      '.oc-mark-rect[data-orient="horizontal"] :is(rect, path)',
      '.oc-mark-bar[data-orient="horizontal"] :is(rect, path)',
    ],
  },
  cell: { selectors: ['.oc-mark-rect[data-cell] :is(rect, path)'] },
  'stack-reveal': {
    selectors: ['.oc-stack-reveal'],
    suppress: ['.oc-stack-reveal .oc-mark-rect :is(rect, path)'],
    horizontalKeyframe: 'oc-enter-stack-h',
  },
  'stack-reveal-h': { selectors: ['.oc-stack-reveal[data-orient="horizontal"]'] },
  'line-area': { selectors: ['.oc-mark-line', '.oc-mark-area'] },
  arc: { selectors: ['.oc-mark-arc > path'] },
  point: { selectors: ['circle.oc-mark-point', 'circle.oc-mark-circle'] },
  'line-point': {
    selectors: ['circle.oc-mark-point[data-line-point]'],
    suppress: ['circle.oc-mark-point[opacity="0"]'],
  },
  text: { selectors: ['.oc-mark-text text'] },
  rule: { selectors: ['.oc-mark-rule line'] },
  tick: { selectors: ['.oc-mark-tick line'] },
  label: { selectors: ['.oc-mark-label'] },
  'arc-label': { selectors: ['.oc-mark-arc > .oc-mark-label'] },
  'endpoint-label': {
    selectors: [
      '.oc-endpoint-label-entry[data-endpoint-side="trailing"]',
      '.oc-area-interior-label',
    ],
  },
  annotation: { selectors: ['.oc-annotation', '.oc-annotations-under > rect'] },
  'tilemap-tile': { selectors: ['.oc-tilemap-tile'] },
  'map-feature': { selectors: ['.oc-map-feature'] },
  'map-bulk': {
    selectors: ['.oc-map-features[data-bulk-animate]'],
    suppress: ['.oc-map-features[data-bulk-animate] .oc-map-feature'],
  },
  'map-border': { selectors: ['.oc-map-borders path'] },
  'map-line': { selectors: ['.oc-map-line-reveal'] },
  'map-point': { selectors: ['.oc-map-point'] },
  'sankey-node': { selectors: ['.oc-sankey-node rect'] },
  'sankey-link': { selectors: ['.oc-sankey-link path'] },
  'barlist-row': { selectors: ['.oc-barlist-row'] },
  'barlist-bar': { selectors: ['.oc-barlist-bar'] },
  'table-chrome': { selectors: ['> .oc-chrome'] },
  'table-thead': { selectors: ['thead'] },
  'table-row': { selectors: ['tbody tr'] },
  'table-cell': { selectors: ['tbody td'] },
  'table-heatmap-cell': { selectors: ['td.oc-table-heatmap', 'td.oc-table-category'] },
  'table-bar-fill': { selectors: ['.oc-table-bar-fill'] },
  'table-sparkline': { selectors: ['.oc-table-sparkline > svg'] },
  'table-sparkline-dot': { selectors: ['.oc-table-sparkline-dot', '.oc-table-sparkline-labels'] },
  'table-search-pagination': { selectors: ['.oc-table-search', '.oc-table-pagination'] },
};

export const ROLE_CSS: Record<EntranceRole, StylesheetFields> = {
  bar: {
    emit: 'shorthand',
    comment:
      'Vertical bars (default): the author curve over the full duration, no fade.\noc-mark-bar is reserved for future mark type aliases.\nA bar with a value-end radius draws as <path> rather than <rect>\n(SVG rx rounds all four corners or none), so both shapes match.',
  },
  'bar-h': {
    emit: ['name'],
    comment: 'Horizontal bars (data-orient is on the mark group, not the SVG root)',
  },
  cell: {
    emit: 'shorthand',
    comment:
      'Grid cells (heatmap, waffle, calendar) have no baseline to grow from:\neach pops in on its own scattered start. The renderer stamps\n--oc-cell-delay from a seeded shuffle over CELL_SWEEP_BUDGET_MS, so the\ngrid fills in no particular pattern.',
  },
  'stack-reveal': {
    emit: 'shorthand',
    comment:
      'Stacked bars reveal as one group per stack, each on its own stagger slot;\ntheir segments do not animate. A stack that crosses zero grows both ways\nfrom the baseline (--oc-stack-from).',
  },
  'stack-reveal-h': { emit: ['name'] },
  'line-area': {
    emit: 'shorthand',
    comment: 'Line and area marks: entire group clips left-to-right + fades in',
  },
  arc: {
    emit: 'shorthand',
    comment:
      'Arc marks (pie/donut slices): each slice path fades and grows from the pie\ncentre. The transform goes on the path, never the group, whose translate()\nattribute positions the slice.',
  },
  point: {
    emit: 'shorthand',
    comment:
      'Point marks (scatter, dot): a quick fade on the author curve, no scale.\nPoints render as bare <circle> elements with class oc-mark-point directly,\nnot wrapped in a group, so we target circle.oc-mark-point (not descendant).',
  },
  'line-point': {
    emit: 'shorthand',
    accent: true,
    comment:
      "Points on line/area charts pop in once their own line has drawn (0.97),\ncascading left to right over LINE_POINT_CASCADE_MS. The renderer stamps\neach point's delay and marks it data-line-point (a scatter's trendline also\nprecedes its circles, so position can't select these). Points hidden under an endpoint marker stay hidden.",
  },
  text: {
    emit: 'shorthand',
    comment: 'Text marks: rise 0.6em on the author curve, with a quick fade',
  },
  rule: {
    emit: 'shorthand',
    comment: 'Rule marks: fade in place, never translate (a moving rule reads a wrong value)',
  },
  tick: { emit: 'shorthand', comment: 'Tick marks: fade in place' },
  label: {
    emit: 'shorthand',
    comment:
      "Data labels (bar values, line end labels) fade in place once their mark has\nlanded: when the bar at the label's --oc-mark-index reaches 0.995, within a\npixel of its end, so a label never shows while its bar is still growing.\nLines share the bar's duration and curve, so the bar anchor stands in for\nthem. Labels never move during the entrance.",
  },
  'arc-label': {
    emit: 'shorthand',
    comment: 'Pie/donut slice labels fade in place once their own slice reaches 0.97.',
  },
  'endpoint-label': {
    emit: 'shorthand',
    comment:
      "Trailing endpoint labels (marker, name, value) and area interior labels:\nfade in as their own series' line reaches the end, never before it. The\nrenderer stamps each entry with its series' --oc-mark-index.",
  },
  annotation: {
    emit: 'shorthand',
    comment: 'Annotations: fade in once the last mark is 90% of the way there',
  },
  'tilemap-tile': {
    emit: 'shorthand',
    comment:
      'Tilemap tiles: fade in with jittered stagger for organic feel.\nPer-tile delay is computed in the renderer with pseudo-random variation.',
  },
  'map-feature': {
    emit: 'shorthand',
    comment:
      'Map features: fill color reveal with shuffled stagger.\nPer-feature --oc-map-delay is computed in the renderer via a seeded\nFisher-Yates shuffle so features pop in organically.',
  },
  'map-bulk': {
    emit: 'shorthand',
    comment:
      'Bulk mode: high feature counts (counties, ~3k+) get a single group\nfade instead of per-feature fill animations. opacity is GPU-compositable\nso this stays smooth regardless of child count.',
  },
  'map-border': {
    emit: 'shorthand',
    comment: 'Map borders: fade in once most of the feature sweep has started',
  },
  'map-line': {
    emit: 'shorthand',
    comment: 'Map flows: reveal the fill and outline together through a centerline mask.',
  },
  'map-point': {
    emit: 'shorthand',
    comment:
      "Map points: gentle scale (0.75->1) + fade pop-in just after the borders.\ntransform-origin set per-circle in the renderer so scale happens\naround each circle's own center, not the SVG origin.",
  },
  'sankey-node': {
    emit: 'shorthand',
    comment: 'Sankey nodes: fade in with stagger by column depth (left-to-right)',
  },
  'sankey-link': {
    emit: 'shorthand',
    comment:
      "Sankey links: fade in when their source node is halfway in. Each link\ncarries its source node's --oc-mark-index.",
  },
  'barlist-row': {
    emit: 'shorthand',
    comment: 'Barlist rows: slide up with a quick fade per row; bars grow left-to-right',
  },
  'barlist-bar': { emit: 'shorthand' },
  'table-chrome': { emit: 'shorthand', comment: 'Chrome (title/subtitle): fade + slide up' },
  'table-thead': { emit: 'shorthand', comment: 'Table header: quick fade before rows start' },
  'table-row': {
    emit: 'shorthand',
    comment:
      'Row entrance: slide up only, no opacity (cells handle their own fading\nto avoid opacity compounding between row and cell animations)',
  },
  'table-cell': { emit: 'shorthand', comment: 'Cell text: fade in synced with row slide' },
  'table-heatmap-cell': {
    emit: 'shorthand',
    comment: 'Heatmap/category cell backgrounds: longer fade, once the row is halfway in',
  },
  'table-bar-fill': {
    emit: 'shorthand',
    comment:
      'Bar fill: clip-path grow only (no opacity change to preserve resting\nopacity: 0.15 from table.css), once the row is halfway in',
  },
  'table-sparkline': {
    emit: 'shorthand',
    comment:
      'Sparkline SVG: clip-path reveal left-to-right once the row is mostly in.\nTargets the SVG directly (not the wrapper) to avoid clipping\nabsolutely-positioned dots and labels.',
  },
  'table-sparkline-dot': {
    emit: 'shorthand',
    comment: 'Sparkline dots and labels: fade in as the line draws through the end',
  },
  'table-search-pagination': {
    emit: 'shorthand',
    comment: 'Search and pagination: quick fade on mount',
  },
};
