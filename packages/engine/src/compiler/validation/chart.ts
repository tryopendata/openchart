/** Chart spec validation: mark, encoding, data shape, and field type compatibility. */
import {
  type DataRow,
  type FieldType,
  jsonPointer,
  MARK_ENCODING_RULES,
  type MarkType,
  type Transform,
} from '@opendata-ai/openchart-core';
import { SOURCE_MARK_TYPE, type SourceMarkSpec } from '../../compile/source-mark';
import { hasTimeEncoding } from '../../playback/time-spec';
import { applyColumnEffects, type Columns, sourceColumns } from '../../transforms/columns';
import { isRecord } from '../authored/rule';
import { validateMeasures } from '../measure-plan';
import {
  densityOrderFieldError,
  isAreaOrderMark,
  validateAreaOrderShape,
} from '../removed-spec-fields';
import type { ValidationError } from '../types';
import { validateAxisScaleOptions } from './axis-scale';
import { validateSpecDimensions } from './dimensions';
import { validateEffectiveEncoding } from './effective-encoding';
import { validateFrame } from './frame';
import {
  checkSchemeName,
  didYouMean,
  isNumeric,
  isParseableDate,
  VALID_FIELD_TYPES,
} from './helpers';
import { validateLabelPlacement } from './label-placement';
import { validateChannelLegends } from './legend';
import {
  validateArcRadius,
  validateCalendarSpec,
  validateCenterLabel,
  validateErrorbarSpec,
  validatePointSize,
  validateRangeSpec,
} from './mark-rules';
import { validateMirror } from './mirror';
import {
  resolveChannelTypes,
  validateBarPositions,
  validateFacetChannels,
  validateIntervals,
} from './position-types';
import { type TimeValidationContext, validateTimeEncoding } from './time';
import { validateChannelReads, validateTransformOptions } from './transform-fields';

const DATA_FORMS =
  'Provide the rows inline as data: [...] or data: { values: [...] }, e.g. data: [{ x: 1, y: 2 }].';

/**
 * The error for data that holds no rows. The `{ values }` wrapper is opened before this check,
 * so an object here is a wrapper that is malformed, names the unsupported `url` form, or lacks
 * its rows. Missing only when absent; a value of the wrong kind is a wrong type.
 */
function dataShapeError(data: unknown): ValidationError {
  if (data === undefined) {
    return {
      message: 'Spec error: chart requires "data"',
      path: '/data',
      code: 'MISSING_FIELD',
      suggestion: DATA_FORMS,
    };
  }
  if (!data || typeof data !== 'object') {
    return {
      message: 'Spec error: "data" must be an array',
      path: '/data',
      code: 'INVALID_TYPE',
      suggestion: DATA_FORMS,
    };
  }
  // Near-miss: the VL `data: { url }` form. Fetching is out of scope for a rendering library.
  if ('url' in data) {
    return {
      message: 'Spec error: data.url is not supported (openchart does not fetch remote data)',
      path: '/data/url',
      code: 'INVALID_VALUE',
      suggestion:
        'Fetch the data in your application and provide the rows inline: data: [...] or data: { values: [...] }',
    };
  }
  if ('values' in data) {
    return {
      message: 'Spec error: "data.values" must be an array',
      path: '/data/values',
      code: 'INVALID_TYPE',
      suggestion: DATA_FORMS,
    };
  }
  return {
    message: 'Spec error: a "data" object must hold its rows in "values"',
    path: '/data/values',
    code: 'MISSING_FIELD',
    suggestion: DATA_FORMS,
  };
}

/** Whether the authored mark is `{ type: 'bar', mirror: true }` (any mark type; validation names the mismatch). */
function isMirroredMark(spec: Record<string, unknown>): boolean {
  const mark = spec.mark;
  return (
    typeof mark === 'object' && mark !== null && (mark as { mirror?: unknown }).mirror === true
  );
}

// ---------------------------------------------------------------------------
// Chart validation
// ---------------------------------------------------------------------------

/** Only validated source columns are shared, for one layer document and one validation call. */
export type ColumnSources = Map<DataRow[], Columns>;

/** Validate data before any consumer reads it, sharing the column plan across widths. */
export function validateChartSpec(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  context: TimeValidationContext = {},
  sources?: ColumnSources,
): Columns | undefined {
  validateSpecDimensions(spec, errors);
  validateFrame(spec, errors);
  // Check data
  if (!Array.isArray(spec.data)) {
    errors.push(dataShapeError(spec.data));
    return; // Can't validate further without data
  }

  if (spec.data.length === 0) {
    errors.push({
      message: 'Spec error: "data" must be a non-empty array',
      path: '/data',
      code: 'EMPTY_DATA',
      suggestion: 'Add at least one data row, e.g. data: [{ x: 1, y: 2 }]',
    });
    return;
  }

  let source = sources?.get(spec.data);
  if (!source) {
    // Validate data entries are objects
    const invalidRow = spec.data.findIndex(
      (row) => typeof row !== 'object' || row === null || Array.isArray(row),
    );
    if (invalidRow !== -1) {
      errors.push({
        message: 'Spec error: each item in "data" must be a plain object',
        path: jsonPointer('data', invalidRow),
        code: 'INVALID_TYPE',
        suggestion:
          'Each data item should be an object with key-value pairs, e.g. { name: "Alice", value: 10 }',
      });
      return;
    }

    source = sourceColumns(spec.data);
    sources?.set(spec.data, source);
  }

  validateTransformOptions(spec, errors);
  const transforms = Array.isArray(spec.transform) ? (spec.transform as Transform[]) : [];
  const columns = applyColumnEffects(source, transforms, errors);
  const validate = (candidate: Record<string, unknown>, found: ValidationError[]) =>
    validateChartBody(candidate, found, context, columns);
  validate(spec, errors);
  validateEffectiveEncoding(spec, errors, validate);
  return columns;
}

function validateChartBody(
  spec: Record<string, unknown>,
  errors: ValidationError[],
  context: TimeValidationContext,
  columns: Columns,
): void {
  const markType = (
    typeof spec.mark === 'string' ? spec.mark : (spec.mark as Record<string, unknown>)?.type
  ) as MarkType;
  // Check encoding exists
  if (!spec.encoding || typeof spec.encoding !== 'object') {
    const rules = MARK_ENCODING_RULES[markType];
    const requiredChannels = Object.entries(rules)
      .filter(([, rule]) => rule.required)
      .map(([ch]) => ch);
    errors.push({
      message: `Spec error: ${markType} chart requires an "encoding" object`,
      path: '/encoding',
      code: 'MISSING_FIELD',
      suggestion: `Add an encoding object with required channels: ${requiredChannels.join(', ')}. Example: encoding: { ${requiredChannels.map((ch) => `${ch}: { field: "...", type: "..." }`).join(', ')} }`,
    });
    return;
  }

  const rules = MARK_ENCODING_RULES[markType];
  const authored = spec.encoding as Record<string, unknown>;
  const encoding = resolveChannelTypes(authored, columns, markType);
  const resolved = { ...spec, encoding };
  validateLabelPlacement(resolved, errors);
  if (hasTimeEncoding(spec)) validateTimeEncoding(resolved, errors, context);
  if (isMirroredMark(spec)) validateMirror(resolved, errors);
  if (markType === 'bar') validateBarPositions(spec.mark, encoding, errors);
  validateMeasures(resolved, errors);
  validateChannelLegends(resolved, errors);
  const columnList = [...columns.keys()];
  const availableColumns = columnList.join(', ');
  validateIntervals(markType, encoding, errors);

  // Validate required channels. Arc's canonical channel is theta; waffle and
  // parliament still key on y with theta as an alias. For backward compat,
  // validateSpec (a public entry point that callers may invoke on un-expanded
  // specs) accepts y as satisfying a theta requirement and vice versa on
  // theta-capable marks.
  const THETA_MARKS = new Set(['arc', 'waffle', 'parliament']);
  const isThetaMark = THETA_MARKS.has(markType);
  for (const [channel, rule] of Object.entries(rules)) {
    if (!rule.required) continue;
    const satisfiedByAlias =
      isThetaMark && ((channel === 'theta' && encoding.y) || (channel === 'y' && encoding.theta));
    if (!encoding[channel] && !satisfiedByAlias) {
      const allowedTypes = rule.allowedTypes.join(' or ');
      const suggestedChannel = channel === 'y' && isThetaMark ? 'theta' : channel;
      errors.push({
        message: `Spec error: ${markType} chart requires encoding.${suggestedChannel} but none was provided`,
        path: jsonPointer('encoding', suggestedChannel),
        code: 'MISSING_FIELD',
        suggestion: `Add encoding.${suggestedChannel} with a field from your data (${availableColumns}) and type (${allowedTypes}). Example: ${suggestedChannel}: { field: "${columnList[0] ?? 'myField'}", type: "${rule.allowedTypes[0]}" }`,
      });
    }
  }

  // Beeswarm axis combination: the channel rules mark both axes optional, so
  // enforce the shape here. Exactly one positional channel is the quantitative
  // value axis; the other, when present, is the nominal/ordinal lane channel.
  if (markType === 'beeswarm') {
    const xChannel = encoding.x as Record<string, unknown> | undefined;
    const yChannel = encoding.y as Record<string, unknown> | undefined;
    const xType = xChannel?.type as string | undefined;
    const yType = yChannel?.type as string | undefined;
    if (!xChannel && !yChannel) {
      errors.push({
        message:
          'Spec error: beeswarm chart requires a quantitative encoding.x or encoding.y (the value axis)',
        path: '/encoding',
        code: 'MISSING_FIELD',
        suggestion: `Add the value axis, e.g. x: { field: "${columnList[0] ?? 'myField'}", type: "quantitative" }. Optionally add a nominal channel on the other axis for grouped swarms.`,
      });
    } else if (xType === 'quantitative' && yType === 'quantitative') {
      errors.push({
        message:
          'Spec error: beeswarm chart accepts only one quantitative axis (the value axis), but both encoding.x and encoding.y are quantitative',
        path: '/encoding',
        code: 'ENCODING_MISMATCH',
        suggestion:
          'Keep the value axis quantitative and change the other channel to nominal/ordinal (grouped swarm lanes), or remove it for a single swarm. For two quantitative axes use mark: "point".',
      });
    } else if (
      xType !== 'quantitative' &&
      yType !== 'quantitative' &&
      (!xChannel || !!xType) &&
      (!yChannel || !!yType)
    ) {
      errors.push({
        message:
          'Spec error: beeswarm chart requires one quantitative axis (the value axis), but neither encoding.x nor encoding.y is quantitative',
        path: '/encoding',
        code: 'ENCODING_MISMATCH',
        suggestion:
          'Set the value axis to type: "quantitative" (x for a horizontal swarm, y for a vertical one).',
      });
    }
  }

  // Donut center stat: arc-only, and the object form needs a text string.
  validateCenterLabel(spec, markType, errors);
  validateAxisScaleOptions(resolved, errors);
  validateArcRadius(spec, errors);

  if (markType === 'errorbar') validateErrorbarSpec(resolved, errors);

  // Range marks: orientation-dependent x2/y2 requirement + mark.style options
  if (markType === 'range') {
    validateRangeSpec(resolved, errors, availableColumns);
  }

  // Calendar marks: temporal daily x, no y, parseable dates, mark options
  if (markType === 'calendar') {
    validateCalendarSpec(resolved, errors);
  }

  // Point sizes that only make sense as Vega-Lite areas fail loud with the
  // radius conversion, before they render as chart-swallowing discs.
  validatePointSize(spec, errors);

  const authoredDensity = markType === 'density';

  const supportsOrder = isAreaOrderMark(markType);
  if (supportsOrder && encoding.order !== undefined) {
    validateAreaOrderShape(encoding.order, errors);
  }
  // Validate provided channels
  for (const [channel, channelSpec] of Object.entries(authored)) {
    // Authored non-area orders are already rejected before layer inheritance.
    if (channel === 'order' && !supportsOrder) continue;
    if (!channelSpec || typeof channelSpec !== 'object') continue;
    if (channel === 'order' && Array.isArray(channelSpec)) continue;

    // Tooltip can be an array of encoding channels
    if (channel === 'tooltip' && Array.isArray(channelSpec)) {
      for (let i = 0; i < channelSpec.length; i++) {
        const elem = channelSpec[i] as Record<string, unknown> | null;
        if (!elem || typeof elem !== 'object') continue;
        if (elem.aggregate === 'count' && elem.field === undefined) continue;
        if (!elem.field || typeof elem.field !== 'string') {
          errors.push({
            message: `Spec error: encoding.tooltip[${i}] must have a "field" string`,
            path: jsonPointer('encoding', 'tooltip', i, 'field'),
            code: 'MISSING_FIELD',
            suggestion: `Add a field name from your data columns: ${availableColumns}`,
          });
          continue;
        }
        if (!columns.has(elem.field)) {
          errors.push({
            message: `Spec error: encoding.tooltip[${i}].field "${elem.field}" does not exist in data. Available columns: ${availableColumns}`,
            path: jsonPointer('encoding', 'tooltip', i, 'field'),
            code: 'DATA_FIELD_MISSING',
            suggestion: `Use one of the available data columns: ${availableColumns}.${didYouMean(elem.field, columnList)}`,
          });
        }
        if (elem.type && !VALID_FIELD_TYPES.has(elem.type as string)) {
          errors.push({
            message: `Spec error: encoding.tooltip[${i}].type "${elem.type}" is not valid. Must be one of: ${[...VALID_FIELD_TYPES].join(', ')}`,
            path: jsonPointer('encoding', 'tooltip', i, 'type'),
            code: 'INVALID_VALUE',
            suggestion: `Use one of: ${[...VALID_FIELD_TYPES].join(', ')}`,
          });
        }
      }
      continue;
    }

    const channelObj = channelSpec as Record<string, unknown>;
    const channelRule = Object.hasOwn(rules, channel)
      ? rules[channel as keyof typeof rules]
      : undefined;
    validateChannelReads(channelObj, channel, columns, errors);

    if (channel === 'color' && 'value' in channelObj && !('field' in channelObj)) {
      if (typeof channelObj.value !== 'string')
        errors.push({
          message: 'encoding.color.value must be a color string.',
          path: '/encoding/color/value',
          code: 'INVALID_VALUE',
          suggestion: 'Use a color string such as "#ff0000".',
        });
      continue;
    }

    // Sugar moves a numeric value def onto the mark and would drop any other value unread.
    if (
      (channel === 'size' || channel === 'opacity') &&
      'value' in channelObj &&
      !('field' in channelObj) &&
      !('condition' in channelObj)
    ) {
      if (typeof channelObj.value !== 'number')
        errors.push({
          message: `Spec error: encoding.${channel}.value must be a number`,
          path: jsonPointer('encoding', channel, 'value'),
          code: 'INVALID_TYPE',
          suggestion:
            channel === 'size'
              ? 'Use a radius in px, e.g. size: { value: 5 }.'
              : 'Use an opacity from 0 to 1, e.g. opacity: { value: 0.6 }.',
        });
      continue;
    }

    if (channel === 'description' && 'value' in channelObj) {
      if (typeof channelObj.value !== 'string' || 'field' in channelObj)
        errors.push({
          message: 'Spec error: encoding.description must be a field reference or a string value',
          path: '/encoding/description',
          code: 'INVALID_VALUE',
          suggestion: 'Use description: { field: "text" } or { value: "Description" }',
        });
      continue;
    }

    // Skip ConditionalValueDef channels (they have 'condition' instead of 'field')
    if (channel !== 'order' && 'condition' in channelObj) continue;
    // A fieldless count on a position channel is shorthand: sugar counts the rows it groups.
    if (
      (channel === 'x' || channel === 'y' || channel === 'tooltip') &&
      channelObj.aggregate === 'count' &&
      channelObj.field === undefined
    ) {
      if (channelRule?.allowedTypes.length && !channelRule.allowedTypes.includes('quantitative')) {
        errors.push({
          code: 'ENCODING_MISMATCH',
          path: jsonPointer('encoding', channel, 'aggregate'),
          message: `A count is quantitative. A ${markType} mark requires ${channelRule.allowedTypes.join(' or ')} on ${channel}.`,
          suggestion: `Use a ${channelRule.allowedTypes.join(' or ')} field on ${channel} and put the count on a quantitative axis.`,
        });
      }
      checkSchemeName(channelObj, ['encoding', channel], errors);
      continue;
    }
    // Sugar computes a density mark's y, so the author may style it without naming a field.
    if (authoredDensity && channel === 'y' && channelObj.field === undefined) continue;

    // Check field exists
    if (!channelObj.field || typeof channelObj.field !== 'string') {
      errors.push({
        message: `Spec error: encoding.${channel} must have a "field" string`,
        path: jsonPointer('encoding', channel, 'field'),
        code: 'MISSING_FIELD',
        suggestion: `For constant colors, use mark.fill (e.g., mark: { type: "bar", fill: "#1b7fa3" }) instead of encoding.${channel}. Encoding channels require a data field: ${availableColumns}`,
      });
      continue;
    }

    if (channel === 'size' && isRecord(channelObj.scale)) {
      const range = channelObj.scale.range;
      if (
        range !== undefined &&
        (!Array.isArray(range) ||
          range.length !== 2 ||
          range.some((v) => !Number.isFinite(v) || v < 0))
      ) {
        errors.push({
          code: 'INVALID_VALUE',
          path: '/encoding/size/scale/range',
          message: 'A size scale needs two finite, nonnegative pixel sizes.',
          suggestion: 'Provide a range such as [3, 20] or omit range for the mark defaults.',
        });
      }
    }

    // Check field references a column in data (or will be created by a transform)
    const field = channelObj.field;
    if (
      channel === 'order' &&
      ((spec as SourceMarkSpec)[SOURCE_MARK_TYPE] ?? markType) === 'density'
    ) {
      const error = densityOrderFieldError(encoding);
      if (error) {
        errors.push(error);
        continue;
      }
    }
    const column = columns.get(field);
    if (
      column?.nonScalar &&
      (markType === 'bar' || markType === 'histogram') &&
      ['x', 'x2', 'y', 'color', 'row', 'column', 'facet', 'time'].includes(channel)
    ) {
      errors.push({
        code: 'INVALID_TYPE',
        path: jsonPointer('encoding', channel, 'field'),
        message: `Field "${field}" contains an object that cannot identify a bar or its series.`,
        suggestion: 'Use a column of scalar values such as category names, numbers or dates.',
      });
      continue;
    }
    if (
      !column &&
      !(authoredDensity && channel !== 'x' && (field === 'value' || field === 'density'))
    ) {
      errors.push({
        message: `Spec error: encoding.${channel}.field "${channelObj.field}" does not exist in data. Available columns: ${availableColumns}`,
        path: jsonPointer('encoding', channel, 'field'),
        code: 'DATA_FIELD_MISSING',
        suggestion: `Use one of the available data columns: ${availableColumns}.${didYouMean(channelObj.field, columnList)}`,
      });
    }

    // Check field type is valid
    if (
      channel !== 'order' &&
      channelObj.type &&
      !VALID_FIELD_TYPES.has(channelObj.type as string)
    ) {
      errors.push({
        message: `Spec error: encoding.${channel}.type "${channelObj.type}" is not valid. Must be one of: ${[...VALID_FIELD_TYPES].join(', ')}`,
        path: jsonPointer('encoding', channel, 'type'),
        code: 'INVALID_VALUE',
        suggestion: `Use one of: ${[...VALID_FIELD_TYPES].join(', ')}`,
      });
    }

    // Check scale.scheme names. Known names (including VL aliases) are
    // resolved to palette ranges by the pre-validation sugar expansion, so a
    // scheme surviving to this point on the compile path is an unknown name.
    checkSchemeName(channelObj, ['encoding', channel], errors);

    const type = encoding[channel]?.type as FieldType | undefined;
    if (
      channelRule &&
      type &&
      channelRule.allowedTypes.length &&
      !channelRule.allowedTypes.includes(type)
    ) {
      errors.push({
        message: channelObj.type
          ? `Spec error: encoding.${channel} for ${markType} chart does not accept type "${type}". Allowed types: ${channelRule.allowedTypes.join(', ')}`
          : `Spec error: ${markType} chart requires ${channelRule.allowedTypes.join(' or ')} encoding.${channel}, but "${field}" was inferred as ${type}`,
        path: channelObj.type
          ? jsonPointer('encoding', channel, 'type')
          : jsonPointer('encoding', channel),
        code: 'ENCODING_MISMATCH',
        suggestion: channelObj.type
          ? `Change encoding.${channel}.type to one of: ${channelRule.allowedTypes.join(', ')}`
          : `Use a ${channelRule.allowedTypes.join(' or ')} field for encoding.${channel}, or declare its type explicitly if the sample is misleading.`,
      });
    }
    if (
      channel !== 'order' &&
      column?.sample &&
      channelObj.type &&
      !channelObj.aggregate &&
      !channelObj.timeUnit &&
      !channelObj.bin
    ) {
      validateDeclaredType(channel, field, channelObj.type, spec.data as DataRow[], errors);
    }
  }

  // Validate highlight on the color channel
  if (encoding) {
    const colorCh = (encoding as Record<string, Record<string, unknown> | undefined>).color;
    if (colorCh && colorCh.highlight != null) {
      const hlVal = colorCh.highlight;
      const isValidType =
        typeof hlVal === 'string' ||
        (Array.isArray(hlVal) && hlVal.every((v: unknown) => typeof v === 'string'));
      if (!isValidType) {
        errors.push({
          message: 'Spec error: encoding.color.highlight must be a string or array of strings',
          path: '/encoding/color/highlight',
          code: 'INVALID_TYPE',
          suggestion: 'Provide a series name (string) or an array of series names.',
        });
      } else {
        const colorType = colorCh.type;
        if (colorType === 'quantitative') {
          errors.push({
            message:
              'Spec error: encoding.color.highlight is not supported on quantitative color channels',
            path: '/encoding/color/highlight',
            code: 'INVALID_VALUE',
            suggestion:
              'Highlight works with nominal/ordinal color (categorical series). Remove highlight or change encoding.color.type to nominal.',
          });
        }
      }
    }
  }

  validateFacetChannels(encoding, authored, errors);

  // Validate youDrawIt: line marks only, single-series only, "from" required.
  if (spec.youDrawIt != null && spec.youDrawIt !== false) {
    if (markType !== 'line') {
      errors.push({
        message: `Spec error: youDrawIt is only supported on line charts, but mark is "${markType}"`,
        path: '/youDrawIt',
        code: 'ENCODING_MISMATCH',
        suggestion: 'Remove youDrawIt or change mark to "line".',
      });
    } else {
      const config = spec.youDrawIt as Record<string, unknown>;
      if (
        typeof config !== 'object' ||
        Array.isArray(config) ||
        (config.from !== 0 && !config.from)
      ) {
        errors.push({
          message: 'Spec error: youDrawIt.from is required (the x value where drawing starts)',
          path: '/youDrawIt/from',
          code: 'MISSING_FIELD',
          suggestion:
            'Set youDrawIt.from to an x value from your data, e.g. youDrawIt: { from: "2010" }',
        });
      } else if (typeof config.from !== 'string' && typeof config.from !== 'number') {
        errors.push({
          message: 'Spec error: youDrawIt.from must be a string or number',
          path: '/youDrawIt/from',
          code: 'INVALID_TYPE',
          suggestion: 'Provide the x value as a string or number matching your data.',
        });
      }

      const data = Array.isArray(spec.data) ? (spec.data as Record<string, unknown>[]) : [];
      const colorCh = encoding?.color as Record<string, unknown> | undefined;
      if (colorCh && typeof colorCh === 'object' && typeof colorCh.field === 'string') {
        const colorType = colorCh.type;
        if (colorType !== 'quantitative') {
          const distinct = new Set(data.map((row) => row[colorCh.field as string]));
          if (distinct.size > 1) {
            errors.push({
              message:
                'Spec error: youDrawIt only supports single-series line charts, but encoding.color has multiple distinct values',
              path: '/youDrawIt',
              code: 'ENCODING_MISMATCH',
              suggestion:
                'Remove encoding.color (or filter the data to one series) to use youDrawIt.',
            });
          }
        }
      }
    }
  }
}

/** Check explicit types against source observations, never against an overwritten alias. */
function validateDeclaredType(
  channel: string,
  field: string,
  type: unknown,
  sample: DataRow[],
  errors: ValidationError[],
): void {
  if (type !== 'temporal' && type !== 'quantitative') return;
  const temporal = type === 'temporal';
  const matches = temporal ? isParseableDate : isNumeric;
  if (sample.slice(0, 5).every((row) => row?.[field] == null || matches(row[field]))) return;
  errors.push({
    message: `Spec error: encoding.${channel}.field "${field}" is declared as ${type} but contains ${temporal ? 'non-date' : 'non-numeric'} values`,
    path: jsonPointer('encoding', channel),
    code: 'ENCODING_MISMATCH',
    suggestion: `Either change the type to "nominal" or ensure "${field}" values are ${temporal ? 'parseable dates (ISO 8601 strings like "2024-01-15" or Date objects)' : 'numbers'}`,
  });
}
