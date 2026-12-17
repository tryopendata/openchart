/** Geographic map flow lines layer (`lines`) validation. */
import { type GeoMapLineCurve, jsonPointer } from '@opendata-ai/openchart-core';
import type { ValidationError } from '../types';
import { didYouMean } from './helpers';
import { fieldNameCode } from './map-channel';
import { validateMapLayerColor } from './map-layer-color';

const LINE_CURVES: readonly GeoMapLineCurve[] = ['arc', 'straight', 'great-circle'];

const ENDPOINTS = [
  {
    label: 'start',
    lon: 'longitude',
    lat: 'latitude',
    feature: 'feature',
    exampleFeature: 'from',
    exampleLon: 'lon',
    exampleLat: 'lat',
  },
  {
    label: 'end',
    lon: 'longitude2',
    lat: 'latitude2',
    feature: 'feature2',
    exampleFeature: 'to',
    exampleLon: 'lon2',
    exampleLat: 'lat2',
  },
] as const;

interface DataColumns {
  set: Set<string>;
  list: string[];
  available: string;
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function collectDataColumns(data: unknown): DataColumns | null {
  if (!Array.isArray(data) || data.length === 0) return null;
  const set = new Set<string>();
  for (const row of data) {
    const record = object(row);
    if (!record) continue;
    for (const key of Object.keys(record)) {
      set.add(key);
    }
  }
  const list = [...set];
  return { set, list, available: list.length > 0 ? list.join(', ') : '(none)' };
}

function checkDataFieldExists(
  field: string,
  label: string,
  path: readonly (string | number)[],
  columns: DataColumns,
  errors: ValidationError[],
): void {
  if (columns.set.has(field)) return;
  errors.push({
    message: `Spec error: ${label}.field "${field}" does not exist in lines.data. Available columns: ${columns.available}`,
    path: jsonPointer(...path, 'field'),
    code: 'DATA_FIELD_MISSING',
    suggestion:
      columns.list.length > 0
        ? `Use one of the available data columns: ${columns.available}.${didYouMean(field, columns.list)}`
        : 'Add the referenced column to rows in lines.data.',
  });
}

function validateChannelField(
  raw: unknown,
  label: string,
  path: readonly (string | number)[],
  columns: DataColumns | null,
  errors: ValidationError[],
): Record<string, unknown> | undefined {
  const channel = object(raw);
  const field = channel?.field;
  if (!channel || typeof field !== 'string' || !field.trim()) {
    errors.push({
      message: `Spec error: ${label} must be an object with a non-empty "field" string`,
      path: jsonPointer(...path, 'field'),
      code: fieldNameCode(raw),
      suggestion: `Provide an encoding channel with a field name, e.g. { field: "${columns?.list[0] ?? 'myField'}" }`,
    });
    return undefined;
  }
  if (columns) {
    checkDataFieldExists(field, label, path, columns, errors);
  }
  return channel;
}

/** Validate a map spec's `lines` flow layer. */
export function validateGeoMapLines(lines: unknown, errors: ValidationError[]): void {
  const obj = object(lines);
  if (!obj) {
    errors.push({
      message: 'Spec error: lines must be an object with data and start/end encodings',
      path: '/lines',
      code: 'INVALID_TYPE',
      suggestion:
        'Provide lines as an object, e.g. lines: { data: [...], feature: { field: "from", type: "nominal" }, feature2: { field: "to", type: "nominal" } }',
    });
    return;
  }

  if (!Array.isArray(obj.data)) {
    errors.push({
      message: 'Spec error: lines.data must be an array of data rows',
      path: '/lines/data',
      code: 'INVALID_TYPE',
      suggestion: 'Provide lines.data as an array of objects with coordinate or feature fields.',
    });
  }

  const columns = collectDataColumns(obj.data);

  for (const endpoint of ENDPOINTS) {
    const hasFeature = obj[endpoint.feature] !== undefined;
    const hasLon = obj[endpoint.lon] !== undefined;
    const hasLat = obj[endpoint.lat] !== undefined;

    if (hasFeature && (hasLon || hasLat)) {
      errors.push({
        message: `Spec error: lines.${endpoint.feature} cannot be combined with ${endpoint.lon} or ${endpoint.lat}`,
        path: jsonPointer('lines', endpoint.feature),
        code: 'INVALID_VALUE',
        suggestion: `Use lines.${endpoint.feature} alone, or provide both lines.${endpoint.lon} and lines.${endpoint.lat}.`,
      });
    } else if (!hasFeature && !hasLon && !hasLat) {
      errors.push({
        message: `Spec error: lines ${endpoint.label} requires "${endpoint.feature}" or both "${endpoint.lon}" and "${endpoint.lat}"`,
        path: jsonPointer('lines', endpoint.feature),
        code: 'MISSING_FIELD',
        suggestion: `Add lines.${endpoint.feature} (e.g. ${endpoint.feature}: { field: "${endpoint.exampleFeature}", type: "nominal" }), or provide both lines.${endpoint.lon} and lines.${endpoint.lat}.`,
      });
    } else if (!hasFeature && hasLon !== hasLat) {
      const missing = hasLon ? endpoint.lat : endpoint.lon;
      const present = hasLon ? endpoint.lon : endpoint.lat;
      const exampleField = hasLon ? endpoint.exampleLat : endpoint.exampleLon;
      errors.push({
        message: `Spec error: lines requires "${missing}" when "${present}" is provided`,
        path: jsonPointer('lines', missing),
        code: 'MISSING_FIELD',
        suggestion: `Add lines.${missing}, e.g. ${missing}: { field: "${exampleField}", type: "quantitative" }, or use lines.${endpoint.feature} instead.`,
      });
    }

    for (const ch of [endpoint.feature, endpoint.lon, endpoint.lat] as const) {
      if (obj[ch] !== undefined) {
        validateChannelField(obj[ch], `lines.${ch}`, ['lines', ch], columns, errors);
      }
    }
  }

  if (obj.size !== undefined) {
    validateChannelField(obj.size, 'lines.size', ['lines', 'size'], columns, errors);
    const sizeCh = object(obj.size);
    if (sizeCh && sizeCh.type !== undefined && sizeCh.type !== 'quantitative') {
      const rendered =
        typeof sizeCh.type === 'string' ? JSON.stringify(sizeCh.type) : String(sizeCh.type);
      errors.push({
        message: `Spec error: lines.size.type must be "quantitative", got ${rendered}`,
        path: jsonPointer('lines', 'size', 'type'),
        code: 'INVALID_VALUE',
        suggestion: 'Set lines.size.type to "quantitative" or omit it.',
      });
    }
  }

  if (obj.key !== undefined) {
    validateChannelField(obj.key, 'lines.key', ['lines', 'key'], columns, errors);
  }

  if (obj.text !== undefined) {
    validateChannelField(obj.text, 'lines.text', ['lines', 'text'], columns, errors);
  }

  if (obj.textPriority !== undefined) {
    validateChannelField(
      obj.textPriority,
      'lines.textPriority',
      ['lines', 'textPriority'],
      columns,
      errors,
    );
    const priority = object(obj.textPriority);
    if (obj.text === undefined || (priority && priority.type !== 'quantitative')) {
      errors.push({
        message: 'Spec error: lines.textPriority requires lines.text and a quantitative channel',
        path: jsonPointer('lines', 'textPriority'),
        code: 'INVALID_VALUE',
        suggestion:
          'Add lines.text, and give lines.textPriority type "quantitative", or omit textPriority (labels then rank by size).',
      });
    }
  }

  if (obj.bundle !== undefined && typeof obj.bundle !== 'boolean') {
    errors.push({
      message: 'Spec error: lines.bundle must be a boolean',
      path: jsonPointer('lines', 'bundle'),
      code: 'INVALID_TYPE',
      suggestion: 'Set lines.bundle to true or false, or omit it (defaults to false).',
    });
  }

  validateMapLayerColor('lines', obj.color, errors);
  const colorCh = object(obj.color);
  if (
    columns &&
    colorCh &&
    typeof colorCh.field === 'string' &&
    colorCh.field.trim() !== '' &&
    !('value' in colorCh)
  ) {
    checkDataFieldExists(colorCh.field, 'lines.color', ['lines', 'color'], columns, errors);
  }

  if (obj.tooltip !== undefined) {
    if (Array.isArray(obj.tooltip)) {
      for (let i = 0; i < obj.tooltip.length; i++) {
        validateChannelField(
          obj.tooltip[i],
          `lines.tooltip[${i}]`,
          ['lines', 'tooltip', i],
          columns,
          errors,
        );
      }
    } else {
      validateChannelField(obj.tooltip, 'lines.tooltip', ['lines', 'tooltip'], columns, errors);
    }
  }

  if (
    obj.curve !== undefined &&
    (typeof obj.curve !== 'string' || !LINE_CURVES.includes(obj.curve as GeoMapLineCurve))
  ) {
    const rendered = typeof obj.curve === 'string' ? JSON.stringify(obj.curve) : String(obj.curve);
    const hint = typeof obj.curve === 'string' ? didYouMean(obj.curve, [...LINE_CURVES]) : '';
    errors.push({
      message: `Spec error: lines.curve ${rendered} is not valid. Must be one of: ${LINE_CURVES.join(', ')}`,
      path: jsonPointer('lines', 'curve'),
      code: 'INVALID_VALUE',
      suggestion: `Use one of: ${LINE_CURVES.join(', ')}.${hint}`,
    });
  }

  if (obj.arrow !== undefined && typeof obj.arrow !== 'boolean') {
    errors.push({
      message: 'Spec error: lines.arrow must be a boolean',
      path: jsonPointer('lines', 'arrow'),
      code: 'INVALID_TYPE',
      suggestion: 'Set lines.arrow to true or false, or omit it (defaults to false).',
    });
  }

  if (
    obj.opacity !== undefined &&
    (typeof obj.opacity !== 'number' ||
      !Number.isFinite(obj.opacity) ||
      obj.opacity < 0 ||
      obj.opacity > 1)
  ) {
    errors.push({
      message: 'Spec error: lines.opacity must be a finite number between 0 and 1',
      path: jsonPointer('lines', 'opacity'),
      code: 'INVALID_VALUE',
      suggestion: 'Set lines.opacity to a number from 0 to 1, e.g. 0.7.',
    });
  }
}
