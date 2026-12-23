/** Expand shorthand after validating authored input and resolving inheritance. */

import type {
  BinParams,
  BinTransform,
  DataRow,
  EncodingChannel,
  TimeUnit,
  TimeUnitParams,
  TimeUnitTransform,
  Transform,
} from '@opendata-ai/openchart-core';
import { inferFieldType, resolveSchemeName } from '@opendata-ai/openchart-core';
import { allocateField, reservedFields } from '../compiler/generated-fields';
import { inheritLayer, type LayerScope, LEAF_ORIGIN } from '../compiler/layer-scope';
import { assertMarkOptions } from '../compiler/mark-options';
import { collectRemovedSpecErrors, distributionGroupFields } from '../compiler/removed-spec-fields';
import { invalidSpecError } from '../compiler/validation/collect';
import { hasTimeEncoding, playbackWithoutTimeWarning } from '../playback/time-spec';
import { transformedFieldType } from '../transforms/columns';
import { timeUnitParams } from '../transforms/timeunit';
import { expandChannelLegends } from './channel-legend';
import { expandInlineMeasures } from './inline-measures';
import { expandLegendOrient } from './legend-orient';
import { SOURCE_MARK_TYPE, type SourceMarkSpec } from './source-mark';
import { advise, chartWarnings, type WarningTarget, type WarnSink } from './warnings';

/** Retains a generated scheme range until the resolved theme is available. */
export const THEME_SCHEME = Symbol('theme-scheme');

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Resolve the mark type string from a raw (unvalidated) spec. */
function markTypeOf(spec: Record<string, unknown>): string | undefined {
  const mark = spec.mark;
  if (typeof mark === 'string') return mark;
  if (mark && typeof mark === 'object' && !Array.isArray(mark)) {
    return (mark as Record<string, unknown>).type as string | undefined;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Encoding sugar expansion (bin, timeUnit on encoding channels)
// ---------------------------------------------------------------------------

/**
 * Name a time unit's output column. Every option that changes the values is part of the name, so
 * layers that share an axis never mix two week conventions or time zones in one column.
 */
function timeUnitField({ unit, week, utc, output }: TimeUnitParams, field: string): string {
  const zone = utc === undefined ? undefined : utc ? 'utc' : 'local';
  const start = output === 'start' ? 'start' : undefined;
  return [unit, week, zone, start, field].filter((part) => part !== undefined).join('_');
}

/**
 * Expand encoding-level `bin` and `timeUnit` shorthand into explicit transforms.
 *
 * Vega-Lite allows `encoding.x.bin: true` as sugar for a BinTransform.
 * This function detects those shorthands, generates the corresponding transforms,
 * updates encoding field references to the output field names, and appends the
 * transforms to the spec's transform array.
 *
 * Mutates nothing; returns a new spec object (shallow copy).
 */
export function expandEncodingSugar(
  spec: Record<string, unknown>,
  inheritedData?: DataRow[],
): Record<string, unknown> {
  const encoding = spec.encoding as Record<string, EncodingChannel | undefined> | undefined;
  if (!encoding) return spec;

  const markType = markTypeOf(spec);
  const specData = (Array.isArray(spec.data) ? spec.data : inheritedData) as DataRow[] | undefined;
  let names: Set<string> | undefined;
  const alias = (key: string) =>
    allocateField(
      (names ??= reservedFields(specData ?? [], (spec.transform ?? []) as Transform[])),
      key,
    );
  const generatedTransforms: Transform[] = [];
  const updatedEncoding = { ...encoding };
  let changed = false;

  const expandTimeUnit = ({ timeUnit, ...rest }: EncodingChannel): EncodingChannel => {
    const params = timeUnitParams(timeUnit as TimeUnit | TimeUnitParams);
    const { unit, ...options } = params;
    const as = alias(timeUnitField(params, rest.field));
    const step: TimeUnitTransform = { timeUnit: unit, ...options, field: rest.field, as };
    generatedTransforms.push(step);
    return { ...rest, field: as } as EncodingChannel;
  };

  for (const channel of Object.keys(encoding)) {
    const ch = encoding[channel];
    if (Array.isArray(ch)) {
      // A tooltip can list several channels.
      if (!ch.some((entry) => entry?.timeUnit)) continue;
      updatedEncoding[channel] = ch.map((entry) =>
        entry?.timeUnit ? expandTimeUnit(entry) : entry,
      ) as never;
      changed = true;
      continue;
    }
    if (!ch || !ch.field) continue;

    // Expand bin shorthand
    if (ch.bin != null && ch.bin !== false) {
      const field = ch.field;
      const outputField = alias(`bin_${field}`);
      // A histogram bar needs the bin's *width*, which means both edges. Emit
      // the pair (VL's own `bin_x` / `bin_x_end` naming) and wire the end onto
      // x2, which is what dispatches the binned-bar renderer downstream.
      //
      // All three conditions are load-bearing. Only `bar` (and `range`, `rect`,
      // `rule`) declare x2 in MARK_ENCODING_RULES, and the published schema is
      // `additionalProperties: false`, so stamping x2 onto a binned `point`
      // spec would emit a spec the schema rejects. An ordinal binned channel
      // keeps a band scale and the existing bar path. The `y` channel is
      // excluded because the horizontal (y-binned) histogram doesn't exist yet.
      // The channel type is usually explicit, but it's inferred later in the
      // pipeline when omitted, and this runs before that. Infer it here too,
      // or the canonical histogram spelling with no `type` silently falls
      // through to a band scale whose labels are raw bin edges.
      const resolvedType =
        ch.type ??
        (specData && specData.length > 0
          ? (transformedFieldType(specData, (spec.transform ?? []) as Transform[], field) ??
            inferFieldType(specData, field))
          : undefined);
      const emitInterval = channel === 'x' && resolvedType === 'quantitative' && markType === 'bar';
      const endField = emitInterval ? alias(`${outputField}_end`) : '';
      // If the channel has a log scale, inject scaleType into bin params so the
      // bin transform generates log-spaced edges.
      const chScale = ch.scale as Record<string, unknown> | undefined;
      let binDef: true | BinParams;
      if (chScale?.type === 'log') {
        binDef =
          ch.bin === true
            ? { scaleType: 'log' as const }
            : { ...(ch.bin as BinParams), scaleType: 'log' as const };
      } else {
        binDef = ch.bin === true ? true : (ch.bin as BinParams);
      }
      const binTransform: BinTransform = {
        bin: binDef,
        field,
        as: emitInterval ? [outputField, endField] : outputField,
      };
      generatedTransforms.push(binTransform);

      // Update encoding to reference binned output field, remove bin property
      const { bin: _bin, ...rest } = ch;
      updatedEncoding[channel] = {
        ...rest,
        field: outputField,
        // The axis should read `amount`, not `bin_amount`. Scoped to the same
        // guard: retitling every binned channel would move existing baselines.
        ...(emitInterval && rest.title == null ? { title: field } : {}),
      } as EncodingChannel;
      if (emitInterval) {
        updatedEncoding.x2 = { field: endField, type: 'quantitative' } as EncodingChannel;
      }
      changed = true;
    }

    // Expand timeUnit shorthand (read from updated encoding in case bin already ran)
    const current = updatedEncoding[channel] ?? ch;
    if (current.timeUnit) {
      updatedEncoding[channel] = expandTimeUnit(current);
      changed = true;
    }
  }

  if (!changed) return spec;

  // A bin or time unit can reference a calculated field.
  const existingTransforms = (spec.transform as Transform[] | undefined) ?? [];
  return {
    ...spec,
    encoding: updatedEncoding,
    transform: [...existingTransforms, ...generatedTransforms],
  };
}

// ---------------------------------------------------------------------------
// Top-level sugar (data wrapper, title, ignored keys, fixed size)
// ---------------------------------------------------------------------------

/** Unwrap the VL `data: { values: [...] }` object form to a bare array. */
function unwrapDataValues(spec: Record<string, unknown>): Record<string, unknown> {
  const data = spec.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const values = (data as Record<string, unknown>).values;
    if (Array.isArray(values)) {
      return { ...spec, data: values };
    }
  }
  return spec;
}

/**
 * Expand the VL top-level `title` (string or `{ text, subtitle }`) and
 * `subtitle` into `chrome`. Authored chrome keys win on conflict. Runs before
 * breakpoint overrides are applied, so a per-breakpoint `overrides.<bp>.chrome`
 * replaces the expanded chrome exactly as it replaces authored chrome.
 */
function expandTopLevelTitle(spec: Record<string, unknown>): Record<string, unknown> {
  if (spec.title === undefined && spec.subtitle === undefined) return spec;

  const expanded: Record<string, unknown> = {};
  const title = spec.title;
  if (typeof title === 'string') {
    expanded.title = title;
  } else if (title && typeof title === 'object' && !Array.isArray(title)) {
    const t = title as { text?: unknown; subtitle?: unknown };
    if (typeof t.text === 'string') expanded.title = t.text;
    if (typeof t.subtitle === 'string') expanded.subtitle = t.subtitle;
  }
  if (typeof spec.subtitle === 'string') expanded.subtitle = spec.subtitle;

  const { title: _title, subtitle: _subtitle, ...rest } = spec;
  const chrome =
    spec.chrome && typeof spec.chrome === 'object' ? (spec.chrome as Record<string, unknown>) : {};
  return { ...rest, chrome: { ...expanded, ...chrome } };
}

/**
 * Fold the top-level `description` (VL's alt-text field) into
 * `a11y.description`. An authored `a11y.description` wins on conflict.
 */
function expandDescriptionSugar(spec: Record<string, unknown>): Record<string, unknown> {
  if (typeof spec.description !== 'string') return spec;
  const { description, ...rest } = spec;
  const a11y =
    spec.a11y && typeof spec.a11y === 'object' ? (spec.a11y as Record<string, unknown>) : {};
  return { ...rest, a11y: { description, ...a11y } };
}

/** Keys accepted for VL compatibility but ignored; warned once and stripped. */
function stripIgnoredKeys(
  spec: Record<string, unknown>,
  warnings: WarningTarget,
  path = '',
): Record<string, unknown> {
  if (!('$schema' in spec)) return spec;
  advise(
    warnings,
    'ignored-schema',
    `${path}/$schema`,
    '[openchart] "$schema" is accepted for Vega-Lite compatibility but ignored; it can be removed.',
  );
  const { $schema: _schema, ...rest } = spec;
  return rest;
}

/**
 * Fixed-size specs (both `width` and `height` set) imply `responsive: false`
 * unless the user set `responsive` explicitly. The width/height override
 * itself is applied by compileChart/compileLayer on the compile options.
 */
function applyFixedSizeDefault(spec: Record<string, unknown>): Record<string, unknown> {
  if (
    typeof spec.width === 'number' &&
    typeof spec.height === 'number' &&
    spec.responsive === undefined
  ) {
    return { ...spec, responsive: false };
  }
  return spec;
}

/** True when layout reads `theta` as `y`: on an arc, waffle or parliament that has a `theta`. */
export function thetaSuppliesY(markType: string | undefined, theta: unknown): boolean {
  const thetaMark = markType === 'arc' || markType === 'waffle' || markType === 'parliament';
  return thetaMark && typeof theta === 'object' && theta !== null;
}

/**
 * Expand channel-level VL sugar. Mark-dependent sugar (value defs, theta) only
 * runs when the spec has a mark, so the same function works on the shared
 * encoding of a LayerSpec (which resolves those per leaf instead).
 */
function expandChannelSugar(
  spec: Record<string, unknown>,
  warnings: WarningTarget,
): Record<string, unknown> {
  const encoding = spec.encoding as Record<string, unknown> | undefined;
  if (!encoding || typeof encoding !== 'object') return spec;

  const markType = markTypeOf(spec);
  const updated: Record<string, unknown> = { ...encoding };
  let changed = false;
  let markExtra: Record<string, unknown> | undefined;

  // Bare value defs (VL `color: { value }`) -> mark-level properties
  if (markType) {
    for (const channel of ['color', 'size', 'opacity'] as const) {
      const ch = updated[channel] as Record<string, unknown> | undefined;
      if (!ch || typeof ch !== 'object' || Array.isArray(ch)) continue;
      if (!('value' in ch) || 'condition' in ch || 'field' in ch) continue;
      const value = ch.value;
      markExtra = markExtra ?? {};
      if (channel === 'color') {
        // Lines carry their color on stroke; every other mark family fills.
        if (markType === 'line' && typeof value === 'string') markExtra.stroke = value;
        else markExtra.fill = value;
      } else if (typeof value === 'number') {
        markExtra[channel] = value;
        // The unit moves with its number, unless an authored mark.size replaces both.
        const mark = spec.mark as { size?: unknown };
        if (channel === 'size' && ch.sizeUnit !== undefined && mark.size === undefined)
          markExtra.sizeUnit = ch.sizeUnit;
      }
      delete updated[channel];
      changed = true;
    }
  }

  for (const channel of Object.keys(updated)) {
    const ch = updated[channel] as Record<string, unknown> | undefined;
    if (!ch || typeof ch !== 'object' || Array.isArray(ch)) continue;

    // axis: null -> false (VL uses null to hide an axis)
    if (ch.axis === null) {
      updated[channel] = { ...ch, axis: false };
      changed = true;
    }

    // scale.scheme -> scale.range via the core palette registry. Unknown
    // names stay in place for validateSpec to reject with the supported
    // list. An explicit range wins over scheme.
    const current = updated[channel] as Record<string, unknown>;
    const scale = current.scale as Record<string, unknown> | undefined;
    if (scale && typeof scale.scheme === 'string') {
      const stops = resolveSchemeName(scale.scheme);
      if (stops) {
        const { scheme: _scheme, ...scaleRest } = scale;
        updated[channel] = {
          ...current,
          scale: {
            ...scaleRest,
            range: scale.range ?? stops,
            ...(channel === 'color' && scale.range == null
              ? { [THEME_SCHEME]: { name: scale.scheme, reverse: Boolean(scale.reverse) } }
              : {}),
          },
        };
        changed = true;
      }
    }

    // scale.reverse on the color channel flips the ramp here, at the one place
    // the stops are known. The color scale builders read scale.range directly
    // and never look at reverse (only the positional builders do), so reversing
    // the range is what makes `reverse` mean anything on color -- and it keeps
    // the legend, which resolves its ramp from the same scale.range, in step.
    // Positional channels keep their reverse flag for buildBand/Point/Continuous.
    if (channel === 'color') {
      const colorDef = updated[channel] as Record<string, unknown>;
      const colorScale = colorDef.scale as Record<string, unknown> | undefined;
      if (colorScale?.reverse && Array.isArray(colorScale.range)) {
        const { reverse: _reverse, ...scaleRest } = colorScale;
        updated[channel] = {
          ...colorDef,
          scale: { ...scaleRest, range: [...(colorScale.range as string[])].reverse() },
        };
        changed = true;
      }
    }
  }

  // theta: the canonical arc value channel in v8, shared by waffle and
  // parliament marks (the same part-to-whole value). The engine still reads
  // encoding.y internally, so both directions of the alias converge on y:
  // - theta present -> y is populated from theta (a differing authored y is
  //   rejected earlier by collectRemovedSpecErrors)
  // - only y present -> y is kept and theta is populated from it, with a
  //   deprecation warning nudging authors toward theta
  if (markType && (updated.theta || updated.y)) {
    if (thetaSuppliesY(markType, updated.theta)) {
      updated.y = updated.theta;
      changed = true;
    } else if (updated.theta && typeof updated.theta === 'object') {
      advise(
        warnings,
        'ignored-theta',
        '/encoding/theta',
        '[openchart] encoding.theta is only meaningful on arc, waffle, and parliament marks and was ignored.',
      );
      delete updated.theta;
      changed = true;
    }
  }

  // Parliament: party colors carry real-world meaning (red/blue for US parties)
  // and should never be left to the auto-cycling categorical palette. Nudge the
  // author toward an explicit color scale range when none is set. Warning only,
  // so the chart still renders (with palette colors) if they ignore it.
  if (markType === 'parliament') {
    const parliamentColor = updated.color as Record<string, unknown> | undefined;
    const scale = parliamentColor?.scale as Record<string, unknown> | undefined;
    const hasExplicitColors = Array.isArray(scale?.range) && (scale.range as unknown[]).length > 0;
    if (parliamentColor && 'field' in parliamentColor && !hasExplicitColors) {
      advise(
        warnings,
        'party-colors',
        '/encoding/color',
        '[openchart] parliament chart is using auto-palette colors. Party colors carry meaning; set them explicitly via encoding.color.scale.range (in party order), e.g. color: { field: "party", scale: { range: ["#1b7fa3", "#c44e52"] } }.',
      );
    }
  }

  if (!changed) return spec;

  const result: Record<string, unknown> = { ...spec, encoding: updated };
  if (markExtra) {
    const markDef =
      typeof spec.mark === 'string'
        ? { type: spec.mark }
        : { ...(spec.mark as Record<string, unknown>) };
    // Explicit mark-level values win over expanded channel constants
    result.mark = { ...markExtra, ...markDef };
  }
  return result;
}

// ---------------------------------------------------------------------------
// Distribution mark sugar (histogram, density)
// ---------------------------------------------------------------------------

/** Default bin count for `mark: 'histogram'`. */
const HISTOGRAM_DEFAULT_MAXBINS = 20;

/** Output field the normalize pass writes each group's share into. */
const PROPORTION_FIELD = '__proportion';
/** Output field the normalize pass writes each group's total into. */
const GROUP_TOTAL_FIELD = '__group_total';

/**
 * Desugar `mark: 'histogram'` into the canonical Vega-Lite form: a bar with a
 * binned quantitative x and a count aggregate on y.
 *
 * Must run BEFORE `expandEncodingSugar` and `expandInlineMeasures` so the
 * `x.bin` and `y.aggregate` it writes are picked up by those passes. The
 * mark-level shorthands are shorthands, not a competing source of truth: an
 * explicit `x.bin` or `y` on the spec always wins.
 */
function expandHistogramMark(spec: Record<string, unknown>): Record<string, unknown> {
  if (markTypeOf(spec) !== 'histogram') return spec;

  const markDef = (typeof spec.mark === 'string' ? {} : { ...(spec.mark as object) }) as Record<
    string,
    unknown
  >;
  const { binCount, normalize, ...restMark } = markDef;

  const encoding = { ...((spec.encoding as Record<string, unknown>) ?? {}) };
  const x = { ...((encoding.x as Record<string, unknown>) ?? {}) };

  if (x.bin == null) {
    const binParams: Record<string, unknown> = {
      maxbins: typeof binCount === 'number' ? binCount : HISTOGRAM_DEFAULT_MAXBINS,
    };
    // Detect log scale on x and pass it through so the bin transform generates
    // log-spaced edges instead of linear ones.
    const xScale = x.scale as Record<string, unknown> | undefined;
    if (xScale?.type === 'log') {
      binParams.scaleType = 'log';
    }
    x.bin = binParams;
  }
  x.type = x.type ?? 'quantitative';
  encoding.x = x;

  if (encoding.y == null) {
    encoding.y = { aggregate: 'count' };
  }

  const out: Record<string, unknown> = {
    ...spec,
    mark: { ...restMark, type: 'bar' },
    encoding,
  };

  // `normalize` needs each group's total, which no single aggregate op gives:
  // the count aggregate collapses to one row per (bin, group), so the total
  // has to be joined back on afterwards and then divided into.
  if (normalize === true) {
    out.__histogramNormalize = true;
  }
  return out;
}

/** Fill opacity for overlapping density curves. */
const DENSITY_OVERLAP_FILL_OPACITY = 0.4;

/** Output fields the density transform writes, and the encoding then reads. */
const DENSITY_VALUE_FIELD = 'value';
const DENSITY_OUTPUT_FIELD = 'density';

/**
 * Desugar `mark: 'density'` into the canonical form: an area over an appended
 * `DensityTransform`, with the KDE's output fields wired onto x and y.
 *
 * `interpolate: 'linear'` is deliberate. The estimate already evaluates a few
 * hundred points, so a spline would add shape the estimate does not contain.
 */
function expandDensityMark(spec: Record<string, unknown>): Record<string, unknown> {
  if (markTypeOf(spec) !== 'density') return spec;

  const markDef = (typeof spec.mark === 'string' ? {} : { ...(spec.mark as object) }) as Record<
    string,
    unknown
  >;
  const { bandwidth, cumulative, steps, ...restMark } = markDef;

  const encoding = { ...((spec.encoding as Record<string, unknown>) ?? {}) };
  const x = { ...((encoding.x as Record<string, unknown>) ?? {}) };
  const field = typeof x.field === 'string' ? x.field : undefined;
  // Nothing to estimate over. Leave the spec alone so validation reports the
  // missing required x against MARK_ENCODING_RULES.density, which names the
  // mark the author actually wrote.
  if (field == null) return spec;

  const groupFields = distributionGroupFields(encoding);

  // `as` is written explicitly rather than leaning on runDensity's defaults:
  // the encoding below references these two names, and the coupling would
  // otherwise be invisible across two files.
  const reserved = new Set(groupFields);
  const valueField = allocateField(reserved, DENSITY_VALUE_FIELD);
  const densityField = allocateField(reserved, DENSITY_OUTPUT_FIELD);
  const densityTransform: Record<string, unknown> = {
    density: field,
    as: [valueField, densityField],
  };
  if (groupFields.length > 0) densityTransform.groupby = groupFields;
  if (typeof bandwidth === 'number') densityTransform.bandwidth = bandwidth;
  if (cumulative === true) densityTransform.cumulative = true;
  if (typeof steps === 'number') densityTransform.steps = steps;

  // The estimate runs over whatever the author's own transforms produced: a
  // filter on the source field has to narrow the sample before the KDE sees
  // it, and after the KDE the source field no longer exists to filter on.
  const transforms = ((spec.transform as Transform[] | undefined) ?? [])
    .slice()
    .concat(densityTransform as unknown as Transform);

  encoding.x = {
    ...x,
    field: valueField,
    type: 'quantitative',
    ...(x.title == null ? { title: field } : {}),
  };
  const y = { ...((encoding.y as Record<string, unknown>) ?? {}) };
  encoding.y = {
    title: cumulative === true ? 'Cumulative share' : 'Density',
    // A density's absolute height is not a quantity readers interpret, so the
    // axis is off unless the author asks for it.
    axis: false,
    ...y,
    field: densityField,
    type: 'quantitative',
    // Areas stack by default on a color field; overlapping translucent curves
    // are the whole point of a density comparison.
    stack: y.stack ?? null,
  };

  const out: Record<string, unknown> = {
    ...spec,
    mark: {
      interpolate: 'linear',
      ...(groupFields.length > 0 ? { fillOpacity: DENSITY_OVERLAP_FILL_OPACITY } : {}),
      ...restMark,
      type: 'area',
    },
    encoding,
    transform: transforms,
  };

  // A crosshair reading "value: 3821, density: 0.00012" is noise, and an
  // endpoint label carrying the same number is worse: it lands on the tail of
  // the curve and prints an unreadable float. Both default on for line and
  // area marks, so turn them off unless the author was explicit.
  if (out.crosshair === undefined) out.crosshair = false;
  if (out.endpointLabels === undefined) out.endpointLabels = false;
  return out;
}

/**
 * Apply `mark.normalize` after the count aggregate has been generated.
 *
 * Runs LAST, because it appends to the transform chain the count aggregate
 * produced: join each group's summed count back onto its rows, divide, and
 * repoint y at the share.
 */
function applyHistogramNormalize(spec: Record<string, unknown>): Record<string, unknown> {
  if (spec.__histogramNormalize !== true) return spec;
  const { __histogramNormalize: _flag, ...rest } = spec;

  const encoding = { ...((rest.encoding as Record<string, unknown>) ?? {}) };
  const y = { ...((encoding.y as Record<string, unknown>) ?? {}) };
  const countField = typeof y.field === 'string' ? y.field : '__count';

  // Group by the color field when one is present, so each distribution is
  // normalized against its own total rather than the combined total.
  const groupby = distributionGroupFields(encoding);

  const transforms = ((rest.transform as Transform[] | undefined) ?? []).slice();
  const names = reservedFields(rest.data as DataRow[], transforms);
  const groupTotal = allocateField(names, GROUP_TOTAL_FIELD);
  const proportion = allocateField(names, PROPORTION_FIELD);
  transforms.push({
    joinaggregate: [{ op: 'sum', field: countField, as: groupTotal }],
    groupby,
  } as Transform);
  transforms.push({
    calculate: { op: '/', field: countField, field2: groupTotal },
    as: proportion,
  } as Transform);

  encoding.y = {
    ...y,
    field: proportion,
    type: 'quantitative',
    title: y.title === 'Count' || y.title == null ? 'Share' : y.title,
    // `axis: false` is an author turning the axis off; don't spread it into an
    // object and hand back an axis they asked not to have.
    axis:
      y.axis === false || y.axis === null
        ? y.axis
        : { format: 'percent', ...((y.axis as Record<string, unknown>) ?? {}) },
  };

  return { ...rest, encoding, transform: transforms };
}

// ---------------------------------------------------------------------------
// Composition: chart and layer expansion
// ---------------------------------------------------------------------------

/** A `playback` block does nothing on a chart without `encoding.time`. */
function warnOnPlaybackWithoutTime(spec: Record<string, unknown>, warnings: WarningTarget): void {
  if (hasTimeEncoding(spec)) return;
  const ignored = playbackWithoutTimeWarning(spec, 'encoding.time');
  if (ignored) advise(warnings, 'no-time', '/playback', ignored);
}

/** Separate observation transforms from inline grouping for the selected leaf. */
export function planChart(spec: Record<string, unknown>, warnings: WarningTarget) {
  warnOnPlaybackWithoutTime(spec, warnings);
  let out = unwrapDataValues(spec);
  out = {
    ...out,
    [SOURCE_MARK_TYPE]: (spec as SourceMarkSpec)[SOURCE_MARK_TYPE] ?? markTypeOf(spec),
  };
  out = expandTopLevelTitle(out);
  out = expandDescriptionSugar(out);
  out = stripIgnoredKeys(out, warnings);
  out = applyFixedSizeDefault(out);
  out = expandChannelSugar(out, warnings);
  out = expandChannelLegends(out);
  out = expandEncodingSugar(expandDensityMark(expandHistogramMark(out)));
  const channels = (out.encoding as Partial<Record<'x' | 'y' | 'color', EncodingChannel>>) ?? {};
  const transforms = (out.transform ?? []) as Transform[];
  const beforeGrouping = transforms.length;
  if (channels.x?.aggregate || channels.y?.aggregate) {
    out = expandInlineMeasures(out, reservedFields((out.data ?? []) as DataRow[], transforms));
  }
  return { expandedSpec: applyHistogramNormalize(out), channels, beforeGrouping };
}

/** Leave each leaf authored until the compiler has resolved its scope and width. */
export function expandLayerDocument(
  spec: Record<string, unknown>,
  warnings: WarningTarget,
  path = '',
): Record<string, unknown> {
  const root = expandLegendOrient(
    stripIgnoredKeys(expandTopLevelTitle(unwrapDataValues(spec)), warnings, path),
  );
  const layer = (root.layer as Record<string, unknown>[]).map((child, i) =>
    Array.isArray(child.layer)
      ? expandLayerDocument(child, warnings, `${path}/layer/${i}`)
      : expandLegendOrient(unwrapDataValues(child)),
  );
  return { ...root, layer };
}

// Inspection returns an expanded tree. Move inheritance to the leaves so a
// second traversal cannot prefix the same transform or resurrect an input channel.
function expandLayerSugar(
  spec: Record<string, unknown>,
  warnings: WarningTarget,
  parent?: LayerScope,
  path = '',
): Record<string, unknown> {
  const scope = inheritLayer(parent, spec, path);
  const { encoding: _encoding, transform: _transform, ...root } = spec;
  const layer = (spec.layer as Record<string, unknown>[]).map((child, i) => {
    const childPath = `${path}/layer/${i}`;
    if (Array.isArray(child.layer)) return expandLayerSugar(child, warnings, scope, childPath);
    if (child.type === 'race')
      throw new Error('Race specs cannot be layered. Render the race in its own container.');
    const effective = inheritLayer(scope, child, childPath);
    const input = {
      ...child,
      data: effective.data,
      encoding: effective.encoding,
      ...(effective.transforms.length ? { transform: effective.transforms } : {}),
    };
    if (Array.isArray(warnings) || typeof warnings === 'function')
      return planChart(input, warnings).expandedSpec;
    const origin = { path: childPath, scope: effective, labels: effective.labelsPath ?? childPath };
    return {
      ...planChart(input, chartWarnings(warnings, origin)).expandedSpec,
      [LEAF_ORIGIN]: origin,
    };
  });
  return { ...root, layer };
}

// Public API
// ---------------------------------------------------------------------------

/**
 * Expand the deprecated tile map alias when an explicit value channel exists.
 * Record maps without an encoding still use top-level valueFormat.
 */
function expandValueFormatSugar(
  spec: Record<string, unknown>,
  warnings: WarningTarget,
): Record<string, unknown> {
  const type = spec.type as string | undefined;
  if (type !== 'tilemap') return spec;
  if (typeof spec.valueFormat !== 'string') return spec;

  const encoding = spec.encoding as Record<string, unknown> | undefined;
  const channelKey = 'value';
  const valueCh = encoding?.[channelKey] as Record<string, unknown> | undefined;

  if (!valueCh || typeof valueCh !== 'object') return spec;

  if (valueCh.format !== undefined) {
    const { valueFormat: _vf, ...rest } = spec;
    advise(
      warnings,
      'deprecated-value-format',
      '/valueFormat',
      `[openchart] valueFormat is deprecated; encoding.${channelKey}.format takes precedence and valueFormat was ignored.`,
    );
    return rest;
  }

  advise(
    warnings,
    'deprecated-value-format',
    '/valueFormat',
    `[openchart] valueFormat is deprecated; use encoding.${channelKey}.format.`,
  );
  const { valueFormat, ...rest } = spec;
  return {
    ...rest,
    encoding: { ...encoding, [channelKey]: { ...valueCh, format: valueFormat } },
  };
}

function checkSugarInput(spec: Record<string, unknown>, checkMarkOptions: boolean): void {
  const removed = collectRemovedSpecErrors(spec);
  if (removed.length) throw invalidSpecError(removed);
  if (checkMarkOptions) assertMarkOptions(spec);
}

/** Apply the pre-validation sugar shared by typed specs. */
export function expandTypedSpecSugar(
  spec: Record<string, unknown>,
  warnings: WarningTarget = [],
  checkMarkOptions = true,
): Record<string, unknown> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return spec;
  if (spec.type === 'race') return spec;
  checkSugarInput(spec, checkMarkOptions);
  return expandValueFormatSugar(spec, warnings);
}

/**
 * Expand VL-idiom and encoding-level sugar on a raw chart or layer spec.
 * For typed specs only the tile map valueFormat alias expands. Collect one
 * warning per occurrence in the supplied array.
 */
export function expandSpecSugar(
  spec: Record<string, unknown>,
  warnings: string[] = [],
  checkMarkOptions = true,
): Record<string, unknown> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return spec;
  if (spec.type === 'race') return spec;
  checkSugarInput(spec, checkMarkOptions);
  return expandCheckedSpecSugar(spec, warnings);
}

/**
 * `expandSpecSugar` for authored input whose structure, retired fields and mark options were
 * already checked, so the expansion never repeats those checks.
 */
export function expandCheckedSpecSugar(
  spec: Record<string, unknown>,
  warnings: WarningTarget = [],
): Record<string, unknown> {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return spec;
  if (spec.type === 'race') return spec;
  if (typeof spec.type === 'string' && !('mark' in spec)) {
    return expandValueFormatSugar(spec, warnings);
  }
  if (Array.isArray(spec.layer) && typeof spec.type !== 'string') {
    return expandLayerSugar(expandLayerDocument(spec, warnings), warnings);
  }
  if (!('mark' in spec)) {
    return expandValueFormatSugar(spec, warnings);
  }
  return planChart(expandLegendOrient(spec), warnings).expandedSpec;
}

export type { WarnSink } from './warnings';

/** Forward already resolved advisories from a single pass without parsing their prose. */
export function emitSpecWarnings(warnings: string[], sink: WarnSink = console.warn): void {
  for (const message of warnings) sink(message);
}
