/**
 * Per-mark-type encoding validation rules.
 *
 * Defines which encoding channels are required vs optional for each mark type.
 * The engine compiler uses these rules to validate specs at runtime (TypeScript
 * catches compile-time errors; these catch runtime JSON from Claude or APIs).
 */

import type { FieldType, MarkType } from './spec';

// ---------------------------------------------------------------------------
// Encoding rule types
// ---------------------------------------------------------------------------

/** Constraint on what field types are valid for an encoding channel. */
export interface ChannelRule {
  /** Whether this channel is required for the chart type. */
  required: boolean;
  /** Allowed field types. If empty, any field type is accepted. */
  allowedTypes: FieldType[];
}

/** Encoding rules for a single chart type: which channels are required/optional. */
export interface EncodingRule {
  x: ChannelRule;
  y: ChannelRule;
  x2?: ChannelRule;
  y2?: ChannelRule;
  color: ChannelRule;
  size: ChannelRule;
  opacity?: ChannelRule;
  strokeDash?: ChannelRule;
  text?: ChannelRule;
  tooltip?: ChannelRule;
  theta?: ChannelRule;
  detail: ChannelRule;
  description?: ChannelRule;
  /** Playback period channel. Declared only on marks that support playback. */
  time?: ChannelRule;
}

// ---------------------------------------------------------------------------
// Mark encoding rules
// ---------------------------------------------------------------------------

/** Helper to create a required channel rule. */
function required(...types: FieldType[]): ChannelRule {
  return { required: true, allowedTypes: types };
}

/** Helper to create an optional channel rule. */
function optional(...types: FieldType[]): ChannelRule {
  return { required: false, allowedTypes: types };
}

/**
 * Encoding rules per mark type.
 *
 * Defines which channels are required and what field types they accept.
 * The compiler uses this map to validate user specs at runtime.
 *
 * Key design decisions:
 * - line/area: x is temporal, ordinal or quantitative, y is quantitative (the value)
 * - bar: covers both horizontal and vertical orientations, so both axes accept
 *   all relevant types. The engine validates the combination later (one axis
 *   must be quantitative).
 * - arc: no x axis; y is the value (quantitative), color is the category
 * - circle: y is the category, x is quantitative
 * - point: both axes are quantitative
 * - text/rule: fully optional positioning
 * - tick/rect: both axes required, any type
 * - beeswarm: both axes optional at the channel level; the compiler enforces
 *   the combination (exactly one quantitative value axis, the other axis an
 *   optional nominal/ordinal lane channel)
 * - waffle: no positional axes; y is the share value (quantitative, with
 *   theta accepted as an alias like arc), color is the category
 * - calendar: x is the daily date (temporal), color the per-day value
 *   (quantitative); no y channel (the calendar owns its own geometry)
 * - parliament: no positional axes; theta (aliased to y) is the seat count
 *   (quantitative), color the party
 */
export const MARK_ENCODING_RULES: Record<MarkType, EncodingRule> = /* @__PURE__ */ (() => ({
  errorbar: {
    x: required('quantitative', 'nominal', 'ordinal', 'temporal'),
    y: required('quantitative', 'nominal', 'ordinal', 'temporal'),
    x2: optional('quantitative'),
    y2: optional('quantitative'),
    color: optional(),
    size: optional(),
    opacity: optional(),
    detail: optional(),
    description: optional(),
    tooltip: optional(),
  },
  bar: {
    x: required('quantitative', 'nominal', 'ordinal', 'temporal'),
    y: required('quantitative', 'nominal', 'ordinal', 'temporal'),
    x2: optional('quantitative'),
    y2: optional('quantitative'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
    time: optional('temporal', 'ordinal', 'quantitative'),
  },
  line: {
    x: required('temporal', 'ordinal', 'quantitative'),
    y: required('quantitative'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional(),
    opacity: optional('quantitative'),
    strokeDash: optional('nominal', 'ordinal'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  area: {
    // Quantitative x is what a density curve needs: the x values are computed
    // evaluation points, not categories or dates.
    x: required('temporal', 'ordinal', 'quantitative'),
    y: required('quantitative'),
    y2: optional('quantitative'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  point: {
    x: required('quantitative', 'temporal', 'nominal', 'ordinal'),
    y: required('quantitative', 'temporal', 'nominal', 'ordinal'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional('quantitative'),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
    time: optional('temporal', 'ordinal', 'quantitative'),
  },
  circle: {
    x: required('quantitative'),
    y: required('nominal', 'ordinal'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional('quantitative'),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
    time: optional('temporal', 'ordinal', 'quantitative'),
  },
  lollipop: {
    x: required('quantitative'),
    y: required('nominal', 'ordinal'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional('quantitative'),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
    time: optional('temporal', 'ordinal', 'quantitative'),
  },
  beeswarm: {
    x: optional('quantitative', 'nominal', 'ordinal'),
    y: optional('quantitative', 'nominal', 'ordinal'),
    color: optional('nominal', 'ordinal', 'quantitative'),
    size: optional('quantitative'),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  // Range: x+x2 with nominal y (horizontal) or y+y2 with nominal x (vertical).
  // The orientation-dependent x2/y2 requirement is enforced by a dedicated
  // check in the validator; the static table can only mark them optional.
  range: {
    x: required('quantitative', 'nominal', 'ordinal'),
    y: required('quantitative', 'nominal', 'ordinal'),
    x2: optional('quantitative'),
    y2: optional('quantitative'),
    color: optional('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  arc: {
    x: optional(),
    y: optional('quantitative'),
    theta: required('quantitative'),
    color: required('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  waffle: {
    x: optional(),
    y: required('quantitative'),
    color: required('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    theta: optional('quantitative'),
    description: optional(),
    detail: optional('nominal'),
  },
  // parliament: hemicycle seat chart. Like arc/waffle, no positional axes;
  // color is the party (required), theta the seat count (aliased to y in the
  // sugar pass). y is accepted so the theta alias resolves before the rules
  // check runs.
  parliament: {
    x: optional(),
    y: required('quantitative'),
    color: required('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    theta: optional('quantitative'),
    description: optional(),
    detail: optional('nominal'),
  },
  text: {
    x: optional(),
    y: optional(),
    color: optional(),
    size: optional('quantitative'),
    opacity: optional('quantitative'),
    text: required(),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  rule: {
    x: optional(),
    y: optional(),
    x2: optional(),
    y2: optional(),
    color: optional(),
    size: optional(),
    opacity: optional('quantitative'),
    strokeDash: optional('nominal', 'ordinal'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  tick: {
    x: required(),
    y: required(),
    color: optional(),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  rect: {
    x: required(),
    y: required(),
    x2: optional(),
    y2: optional(),
    color: optional(),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  // calendar: x is the daily date (temporal), color the per-day value
  // (quantitative). No y channel: the calendar computes its own
  // weeks-x-weekdays geometry, so y is left optional here and the dedicated
  // validator rejects it with a pointed message.
  calendar: {
    x: required('temporal'),
    y: optional(),
    color: required('quantitative'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  // histogram: x is the raw quantitative field to bin. y is optional because
  // it defaults to the bin count; supply it only to plot something else per
  // bin. A color field groups the distributions and they overlap rather than
  // stack, which is the whole reason this mark exists.
  histogram: {
    x: required('quantitative'),
    y: optional('quantitative'),
    color: optional('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
  // density: x is the raw quantitative field to estimate over. y is computed
  // by the density transform, never authored, so it stays optional. A color
  // field yields one translucent curve per group.
  density: {
    x: required('quantitative'),
    y: optional('quantitative'),
    color: optional('nominal', 'ordinal'),
    size: optional(),
    opacity: optional('quantitative'),
    tooltip: optional(),
    description: optional(),
    detail: optional('nominal'),
  },
}))();

// ---------------------------------------------------------------------------
// Graph encoding rules
// ---------------------------------------------------------------------------

/** Encoding rule for a single graph visual channel. */
export interface GraphChannelRule {
  /** Whether this channel is required. */
  required: boolean;
  /** Allowed field types. Empty means any type. */
  allowedTypes: FieldType[];
}

/**
 * Encoding rules for graph visualizations.
 *
 * All graph encoding channels are optional since a graph can be rendered
 * with just nodes and edges (uniform appearance). Encoding channels add
 * visual differentiation based on data fields.
 */
export const GRAPH_ENCODING_RULES: Record<string, GraphChannelRule> = {
  nodeColor: { required: false, allowedTypes: ['nominal', 'ordinal'] },
  nodeSize: { required: false, allowedTypes: ['quantitative'] },
  edgeColor: { required: false, allowedTypes: ['nominal', 'ordinal'] },
  edgeWidth: { required: false, allowedTypes: ['quantitative'] },
  nodeLabel: { required: false, allowedTypes: [] },
};
