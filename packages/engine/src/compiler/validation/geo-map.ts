/** Geographic map spec validation. */
import { DIVERGING_PALETTES, jsonPointer, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import { interpolate } from 'd3-interpolate';
import { finiteNumber } from '../../data/finite-number';
import { isContinuousScaleType, mapColorDomain } from '../../geo/color-scale';
import { geoJSONFeatureId, isMapBoundarySource } from '../../geo/feature-source';
import { isPointShape, POINT_SHAPES } from '../../geo/point-shapes';
import { PROJECTION_NAMES, resolveDefaultProjection } from '../../geo/projections';
import { GEO_INSET_MIN_WIDTH } from '../../geo/view-geometry';
import { checkMap } from '../authored';
import type { ValidationError } from '../types';
import { validateSpecDimensions } from './dimensions';
import { validateGeoMapLines } from './geo-map-lines';
import { findMisplacedOverlayChannels } from './geo-map-overlay-channels';
import { validateGeoMapTime } from './geo-time';
import { checkMapSchemeName, didYouMean, MAP_PALETTE_NAMES } from './helpers';
import { validateFamilyOrients } from './legend-orient';
import { fieldNameCode } from './map-channel';
import { validateMapLayerColor } from './map-layer-color';

// ---------------------------------------------------------------------------
// Map validation
// ---------------------------------------------------------------------------

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function hasNonpositiveLogValue(scale: Record<string, unknown>, rows: unknown, field: string) {
  const bounds = [...(mapColorDomain(scale.domain) ?? []), scale.domainMin, scale.domainMax];
  return (
    bounds.some((value) => typeof value === 'number' && value <= 0) ||
    (Array.isArray(rows) && rows.some((row) => (finiteNumber(object(row)?.[field]) ?? 1) <= 0))
  );
}

function parsesRampColor(entry: string): boolean {
  // D3 uses its color parser to choose between RGB and string interpolation.
  // A named starting color supplies no numbers to interpolate as a string.
  const start = entry === 'rgb(0, 0, 0)' ? 'white' : 'black';
  return interpolate(start, entry)(0) !== entry;
}

function checkRampRange(range: unknown, field: string, path: string, errors: ValidationError[]) {
  if (range === undefined) return;
  if (!Array.isArray(range) || range.findIndex((entry) => typeof entry !== 'string') >= 0) {
    errors.push({
      path,
      code: 'INVALID_TYPE',
      message: `Color range for "${field}" must be an array of color strings.`,
      suggestion: 'Correct or omit this scale setting.',
    });
    return;
  }
  const invalidColor = range.find((entry) => !parsesRampColor(entry));
  if (invalidColor !== undefined)
    errors.push({
      path,
      code: 'INVALID_VALUE',
      message: `Color ${JSON.stringify(invalidColor)} cannot be interpolated.`,
      suggestion: 'Use a color such as a hex, RGB, HSL or named color.',
    });
}

function checkMapColorFields(
  scale: Record<string, unknown>,
  field: string,
  path: string,
  errors: ValidationError[],
) {
  const { type, domainMin, domainMax, range, exponent } = scale;
  checkRampRange(range, field, `${path}/range`, errors);
  if (
    type === 'pow' &&
    exponent !== undefined &&
    (typeof exponent !== 'number' || !Number.isFinite(exponent) || exponent <= 0)
  )
    errors.push({
      path: `${path}/exponent`,
      code: Number.isFinite(exponent) ? 'INVALID_VALUE' : 'INVALID_TYPE',
      message: `Power exponent for "${field}" must be a finite number above zero.`,
      suggestion: 'Correct or omit this scale setting.',
    });
  if ([domainMin, domainMax].some((end) => end !== undefined && !Number.isFinite(end))) {
    errors.push({
      path,
      code: 'INVALID_TYPE',
      message: `domainMin and domainMax for "${field}" must be finite numbers.`,
      suggestion: 'Correct or omit this scale setting.',
    });
    return;
  }
  checkColorBoundsOrder(scale, true, field, path, errors);
}

function checkColorBoundsOrder(
  scale: Record<string, unknown>,
  continuous: boolean,
  field: string,
  path: string,
  errors: ValidationError[],
): boolean {
  const domain = mapColorDomain(scale.domain);
  const { domainMin, domainMax } = scale;
  let message: string;
  if (domain && domain[0] > domain[1]) {
    message = `Domain [${domain[0]}, ${domain[1]}] must be in ascending order for "${field}".`;
  } else if (
    continuous &&
    typeof domainMin === 'number' &&
    Number.isFinite(domainMin) &&
    typeof domainMax === 'number' &&
    Number.isFinite(domainMax) &&
    domainMin >= domainMax
  ) {
    message = `domainMin (${domainMin}) must be below domainMax (${domainMax}) for "${field}".`;
  } else {
    return true;
  }
  errors.push({ path, code: 'INVALID_VALUE', message, suggestion: 'Put the lower bound first.' });
  return false;
}

function checkMapColorScheme(
  channel: Record<string, unknown>,
  scale: Record<string, unknown>,
  channelPath: string[],
  errors: ValidationError[],
): boolean {
  const priorErrors = errors.length;
  checkMapSchemeName(channel, channelPath, errors);
  if (errors.length !== priorErrors) return false;

  const { domainMid, scheme } = scale;
  if (
    domainMid === undefined ||
    typeof scheme !== 'string' ||
    Object.hasOwn(SEQUENTIAL_PALETTES, scheme) ||
    Object.hasOwn(DIVERGING_PALETTES, scheme)
  )
    return true;

  // The shared lookup can admit inherited object properties as names.
  errors.push({
    path: jsonPointer(...channelPath, 'scale', 'scheme'),
    code: 'INVALID_VALUE',
    message: `Spec error: ${channelPath.join('.')}.scale.scheme "${scheme}" is not a supported map palette`,
    suggestion: `Maps support sequential and diverging palettes: ${MAP_PALETTE_NAMES}. The default is the theme's default sequential ramp ("blue" unless colors.defaultSequential is set).`,
  });
  return false;
}

function mapMidpointProblem(
  scale: Record<string, unknown>,
  channelType: unknown,
  validScheme: boolean,
): string | undefined {
  const { domainMid, domainMin, domainMax, range, scheme, type } = scale;
  if (domainMid === undefined) return undefined;
  if (typeof domainMid !== 'number' || !Number.isFinite(domainMid))
    return 'domainMid must be a finite number.';
  if (channelType !== 'quantitative') return 'domainMid requires a quantitative color channel.';
  if (type === 'threshold') return 'domainMid cannot be combined with authored threshold breaks.';
  if (type === 'log' && domainMid <= 0) return 'domainMid must be positive on a log scale.';
  const domain = mapColorDomain(scale.domain);
  if (
    (domain && (domainMid <= domain[0] || domainMid >= domain[1])) ||
    (isContinuousScaleType(type) &&
      ((typeof domainMin === 'number' && Number.isFinite(domainMin) && domainMid <= domainMin) ||
        (typeof domainMax === 'number' && Number.isFinite(domainMax) && domainMid >= domainMax)))
  )
    return 'domainMid must lie strictly inside the authored domain.';
  const divergingScheme = typeof scheme === 'string' && Object.hasOwn(DIVERGING_PALETTES, scheme);
  if (
    validScheme &&
    !divergingScheme &&
    (scheme !== undefined || !Array.isArray(range) || !range.length)
  )
    return 'domainMid requires a diverging scheme or an explicit color range.';
  return undefined;
}

function checkMapColorScale(
  channel: Record<string, unknown>,
  rows: unknown,
  channelPath: string[],
  errors: ValidationError[],
) {
  const scale = object(channel.scale);
  if (!scale) return;
  const path = jsonPointer(...channelPath, 'scale');
  const validScheme = checkMapColorScheme(channel, scale, channelPath, errors);
  const { domainMid, type } = scale;
  const continuous = isContinuousScaleType(type);
  const field = typeof channel.field === 'string' ? channel.field : channelPath.join('.');
  if (
    domainMid !== undefined &&
    channel.type === 'quantitative' &&
    type !== 'threshold' &&
    !checkColorBoundsOrder(scale, continuous, field, path, errors)
  )
    return;
  const midpointProblem = mapMidpointProblem(scale, channel.type, validScheme);
  if (midpointProblem) {
    errors.push({
      path: `${path}/domainMid`,
      code: typeof domainMid === 'number' ? 'INVALID_VALUE' : 'INVALID_TYPE',
      message: midpointProblem,
      suggestion: 'Correct or omit domainMid.',
    });
    return;
  }
  if (channel.type !== 'quantitative' || typeof channel.field !== 'string') return;
  checkQuantitativeMapColorScale(scale, rows, channel.field, path, errors);
}

function checkQuantitativeMapColorScale(
  scale: Record<string, unknown>,
  rows: unknown,
  field: string,
  path: string,
  errors: ValidationError[],
) {
  const { type } = scale;
  if (type === 'log' && hasNonpositiveLogValue(scale, rows, field)) {
    errors.push({
      path: `${path}/type`,
      code: 'INVALID_VALUE',
      message: `Log color scale for "${field}" requires positive values and bounds.`,
      suggestion: 'Use positive values and bounds, or another scale type.',
    });
  } else if (isContinuousScaleType(type)) checkMapColorFields(scale, field, path, errors);
}

function validateProjectionName(name: unknown, path: string, errors: ValidationError[]): void {
  if (typeof name === 'string') {
    if (PROJECTION_NAMES.includes(name)) return;
    errors.push({
      path,
      code: 'INVALID_VALUE',
      message: `Unknown projection name ${JSON.stringify(name)}.`,
      suggestion: `Valid projection names are ${PROJECTION_NAMES.join(', ')}.${didYouMean(name, [...PROJECTION_NAMES])}`,
    });
    return;
  }
  errors.push({
    path,
    code: name === undefined ? 'MISSING_FIELD' : 'INVALID_TYPE',
    message: 'A projection config requires a string type.',
    suggestion: 'Set type to a projection name, such as "conicEqualArea".',
  });
}

function finiteAngle(value: unknown, max = Number.POSITIVE_INFINITY): boolean {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max;
}

function validateProjectionParams(
  config: Record<string, unknown>,
  path: string,
  errors: ValidationError[],
): void {
  const { type, rotate, parallels, center } = config;
  const unsupported = (name: string) =>
    errors.push({
      path: `${path}/${name}`,
      code: 'INVALID_VALUE',
      message: `The "${type}" projection does not support ${name}.`,
      suggestion: `Omit ${name} for this projection.`,
    });
  const invalid = (name: string, format: string) =>
    errors.push({
      path: `${path}/${name}`,
      code: 'INVALID_VALUE',
      message: `Projection ${name} must be ${format}.`,
      suggestion: `Set ${name} to ${format}.`,
    });
  if (type === 'identity' || type === 'albersUsa') {
    for (const name of ['rotate', 'parallels', 'center'])
      if (config[name] !== undefined) unsupported(name);
    return;
  }

  if (rotate !== undefined && !isRotation(rotate))
    invalid('rotate', 'an array of two or three finite angles');
  if (center !== undefined && !isAnglePair(center, 180, 90))
    invalid('center', '[longitude from -180 to 180, latitude from -90 to 90]');
  if (parallels === undefined) return;
  if (
    typeof type === 'string' &&
    PROJECTION_NAMES.includes(type) &&
    type !== 'conicEqualArea' &&
    type !== 'conicConformal'
  )
    unsupported('parallels');
  else if (!isParallels(parallels))
    invalid('parallels', 'an array of two finite latitudes between -90 and 90, poles excluded');
}

function isRotation(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    (value.length === 2 || value.length === 3) &&
    finiteAngle(value[0]) &&
    finiteAngle(value[1]) &&
    (value.length === 2 || finiteAngle(value[2]))
  );
}

/** Two latitudes short of the poles, where the conics collapse to nothing. */
function isParallels(value: unknown): boolean {
  return isAnglePair(value, 90, 90) && (value as number[]).every((lat) => Math.abs(lat) < 90);
}

function isAnglePair(value: unknown, firstLimit: number, secondLimit: number): boolean {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    finiteAngle(value[0], firstLimit) &&
    finiteAngle(value[1], secondLimit)
  );
}

function validateProjection(value: unknown, path: string, errors: ValidationError[]): void {
  // null reads as omitted, the way compile has always treated it.
  if (value === undefined || value === null) return;
  if (typeof value === 'string') {
    validateProjectionName(value, path, errors);
    return;
  }
  const config = object(value);
  if (!config) {
    errors.push({
      path,
      code: 'INVALID_TYPE',
      message: 'Projection must be a name or a config object.',
      suggestion: 'Use a name such as "mercator" or an object such as { type: "mercator" }.',
    });
    return;
  }
  validateProjectionName(config.type, `${path}/type`, errors);
  validateProjectionParams(config, path, errors);
}

function resolveCalloutProjection(geo: Record<string, unknown> | undefined): string | undefined {
  const authored = geo?.projection;
  if (authored === undefined || authored === null) return resolveDefaultProjection(geo?.features);
  const name = typeof authored === 'string' ? authored : object(authored)?.type;
  return typeof name === 'string' && PROJECTION_NAMES.includes(name) ? name : undefined;
}

/** `geo.zoom`: boolean, or `{ maxZoom?: number >= 1, controls?: boolean }`. */
function validateGeoMapZoom(zoom: unknown, errors: ValidationError[]): void {
  if (zoom === undefined || typeof zoom === 'boolean') return;
  if (typeof zoom !== 'object' || zoom === null || Array.isArray(zoom)) {
    errors.push({
      message: 'Spec error: geo.zoom must be a boolean or an object { maxZoom?, controls? }',
      path: '/geo/zoom',
      code: 'INVALID_TYPE',
      suggestion: 'Use zoom: true, or zoom: { maxZoom: 8, controls: true }',
    });
    return;
  }
  const cfg = zoom as Record<string, unknown>;
  if (
    cfg.maxZoom !== undefined &&
    (typeof cfg.maxZoom !== 'number' || !Number.isFinite(cfg.maxZoom) || cfg.maxZoom < 1)
  ) {
    errors.push({
      message: 'Spec error: geo.zoom.maxZoom must be a number >= 1',
      path: '/geo/zoom/maxZoom',
      code: 'INVALID_VALUE',
      suggestion: 'maxZoom is a multiple of the full map, e.g. maxZoom: 8. The default is 12.',
    });
  }
  if (cfg.controls !== undefined && typeof cfg.controls !== 'boolean') {
    errors.push({
      message: 'Spec error: geo.zoom.controls must be a boolean',
      path: '/geo/zoom/controls',
      code: 'INVALID_TYPE',
      suggestion: 'Use controls: false to hide the zoom buttons',
    });
  }
}

/** Append validation errors for an authored geographic map spec. */
export function validateGeoMapSpec(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const misplaced = findMisplacedOverlayChannels(spec);
  if (misplaced) {
    // Check the rest as if the channels were in place, so none is also reported missing.
    const rest: ValidationError[] = [];
    validateGeoMapSpec(misplaced.corrected, rest);
    errors.push(...misplaced.errors);
    for (const error of rest) errors.push({ ...error, path: misplaced.authoredPath(error.path) });
    // The grammar rejects the whole misplaced object, which hides a fault inside a channel.
    for (const error of checkMap(misplaced.corrected).errors) {
      const path = misplaced.authoredPath(error.path);
      const explained = rest.some(
        (other) => error.path === other.path || error.path.startsWith(`${other.path}/`),
      );
      const parent = (pointer: string) => pointer.slice(0, pointer.lastIndexOf('/'));
      if (path !== error.path && !explained)
        errors.push({
          ...error,
          path,
          message: error.message.replace(parent(error.path), parent(path)),
        });
    }
    return;
  }
  validateSpecDimensions(spec, errors);
  validateGeoMapTime(spec, errors);
  validateFamilyOrients(spec, errors, {
    placements: ['top', 'right', 'bottom'],
    map: true,
  });
  if (spec.colorKey !== undefined) {
    const key = spec.colorKey;
    if (!key || typeof key !== 'object' || Array.isArray(key))
      errors.push({
        code: 'INVALID_TYPE',
        path: '/colorKey',
        message: 'colorKey must be an object.',
        suggestion: 'Use {activeValue:true,distribution:true}.',
      });
    else
      for (const [name, value] of Object.entries(key))
        if (!['activeValue', 'distribution'].includes(name) || typeof value !== 'boolean')
          errors.push({
            code: 'INVALID_VALUE',
            path: jsonPointer('colorKey', name),
            message: 'colorKey accepts only boolean activeValue and distribution.',
            suggestion: 'Omit either option or set it to true or false.',
          });
  }
  const geo = object(spec.geo);
  if (!geo) {
    errors.push({
      message: 'Spec error: map spec requires a "geo" object with a "features" field.',
      path: '/geo',
      code: 'MISSING_FIELD',
      suggestion: 'Add a geo object, e.g. geo: { features: topoJsonData, projection: "identity" }',
    });
    return;
  }

  validateProjection(geo.projection, '/geo/projection', errors);
  if (geo.rewind !== undefined && typeof geo.rewind !== 'boolean') {
    errors.push({
      message: 'geo.rewind must be a boolean.',
      path: '/geo/rewind',
      code: 'INVALID_TYPE',
      suggestion: 'Omit geo.rewind or set it to true or false.',
    });
  }
  if (!isMapBoundarySource(geo.features)) {
    errors.push({
      message: 'Map spec error: geo.features requires a TopoJSON Topology or GeoJSON boundaries.',
      path: '/geo/features',
      code: geo.features == null ? 'MISSING_FIELD' : 'INVALID_TYPE',
      suggestion:
        'Pass a Topology with at least one object, or a GeoJSON FeatureCollection, Feature, or geometry, e.g. import topo from "us-atlas/states-albers-10m.json".',
    });
    return;
  }
  validateGeoMapLabels(spec, errors);
  validateGeoMapViews(spec, errors);

  if (!spec.encoding || typeof spec.encoding !== 'object') {
    errors.push({
      message: 'Spec error: map spec requires an "encoding" object with key and color channels',
      path: '/encoding',
      code: 'MISSING_FIELD',
      suggestion:
        'Add an encoding object, e.g. encoding: { key: { field: "id", type: "nominal" }, color: { field: "value", type: "quantitative" } }',
    });
    return;
  }

  // Map color channels resolve scale.scheme against the sequential palettes
  // with a silent fallback to the theme's default sequential ramp (blue unless set);
  // reject unsupported names here instead.
  const pointsLayer = object(spec.points);
  const linesLayer = object(spec.lines);
  const featureColor = object(object(spec.encoding)?.color);
  const pointColor = object(pointsLayer?.color);
  const linesColor = object(linesLayer?.color);
  if (featureColor) checkMapColorScale(featureColor, spec.data, ['encoding', 'color'], errors);
  if (pointColor) checkMapColorScale(pointColor, pointsLayer?.data, ['points', 'color'], errors);
  if (linesColor) checkMapColorScale(linesColor, linesLayer?.data, ['lines', 'color'], errors);

  // Validate geo.focus if present
  if ('focus' in geo && geo.focus !== undefined && geo.focus !== null) {
    const focus = geo.focus;
    if (typeof focus === 'string' || typeof focus === 'number') {
      // valid: single id
    } else if (Array.isArray(focus)) {
      for (let i = 0; i < focus.length; i++) {
        if (typeof focus[i] !== 'string' && typeof focus[i] !== 'number') {
          errors.push({
            message: `Spec error: geo.focus array element [${i}] must be a string or number`,
            path: jsonPointer('geo', 'focus', i),
            code: 'INVALID_TYPE',
            suggestion: 'Each element in the focus array should be a feature id (string or number)',
          });
        }
      }
    } else if (typeof focus === 'object') {
      const focusObj = focus as Record<string, unknown>;
      if ('points' in focusObj) {
        // Points form: { points: true | { field, value }, padding? } fits the
        // point layer's cluster (all points, or a matching subset).
        const pts = focusObj.points;
        const isSubset =
          typeof pts === 'object' &&
          pts !== null &&
          typeof (pts as Record<string, unknown>).field === 'string' &&
          'value' in (pts as Record<string, unknown>);
        if (pts !== true && !isSubset) {
          errors.push({
            message:
              'Spec error: geo.focus.points must be true or { field: string, value: string | number }',
            path: '/geo/focus/points',
            code: 'INVALID_TYPE',
            suggestion:
              'Use { points: true } to fit all points, or { points: { field: "rating", value: "F" } } to fit a subset.',
          });
        }
        if (focusObj.padding !== undefined && typeof focusObj.padding !== 'number') {
          errors.push({
            message: 'Spec error: geo.focus.padding must be a number',
            path: '/geo/focus/padding',
            code: 'INVALID_TYPE',
            suggestion: 'Provide padding as a number in map-local units, e.g. padding: 16',
          });
        }
      } else if (!('features' in focusObj) || focusObj.features == null) {
        errors.push({
          message: 'Spec error: geo.focus object must have a "features" or "points" property',
          path: '/geo/focus/features',
          code: 'MISSING_FIELD',
          suggestion:
            'Provide feature id(s) to focus on, e.g. { features: "36", padding: 32 }, or { points: true } to fit the point cluster.',
        });
      } else {
        const feats = focusObj.features;
        if (typeof feats !== 'string' && typeof feats !== 'number' && !Array.isArray(feats)) {
          errors.push({
            message:
              'Spec error: geo.focus.features must be a string, number, or array of strings/numbers',
            path: '/geo/focus/features',
            code: 'INVALID_TYPE',
            suggestion: 'Use a feature id or array of ids, e.g. "36" or ["36", "34"]',
          });
        } else if (Array.isArray(feats)) {
          for (let i = 0; i < feats.length; i++) {
            if (typeof feats[i] !== 'string' && typeof feats[i] !== 'number') {
              errors.push({
                message: `Spec error: geo.focus.features[${i}] must be a string or number`,
                path: jsonPointer('geo', 'focus', 'features', i),
                code: 'INVALID_TYPE',
                suggestion: 'Each element should be a feature id (string or number)',
              });
            }
          }
        }
        if (focusObj.padding !== undefined && typeof focusObj.padding !== 'number') {
          errors.push({
            message: 'Spec error: geo.focus.padding must be a number',
            path: '/geo/focus/padding',
            code: 'INVALID_TYPE',
            suggestion: 'Provide padding as a number in map-local units, e.g. padding: 32',
          });
        }
      }
    } else {
      errors.push({
        message:
          'Spec error: geo.focus must be a string, number, array of ids, or object with { features, padding? } or { points: true, padding? }',
        path: '/geo/focus',
        code: 'INVALID_TYPE',
        suggestion:
          'Use a feature id, array of ids, { features: "36", padding: 16 }, or { points: true }. Pass null to clear focus.',
      });
    }
  }

  validateGeoMapZoom(geo.zoom, errors);

  const encoding = spec.encoding as Record<string, unknown>;
  const hasPoints = spec.points && typeof spec.points === 'object' && !Array.isArray(spec.points);
  const hasLines = spec.lines && typeof spec.lines === 'object' && !Array.isArray(spec.lines);
  // A points or lines layer can stand on a basemap with no region fill.
  const hasOverlayLayer = hasPoints || hasLines;

  // key is required unless basemap-only mode: a points or lines layer and no region fill to join
  // (empty data, or rows that only describe the overlay and no encoding.color).
  const specData = spec.data as unknown[] | undefined;
  const isBasemapOnly = hasOverlayLayer && (!specData || specData.length === 0 || !encoding.color);
  const keyCh = encoding.key as Record<string, unknown> | undefined;
  // Only the missing-key error depends on basemap-only mode: a key that is given
  // is joined on, so its shape is checked either way.
  if (keyCh === undefined) {
    if (!isBasemapOnly) {
      errors.push({
        message: 'Spec error: map encoding requires "key" channel',
        path: '/encoding/key',
        code: 'MISSING_FIELD',
        suggestion: 'Add encoding.key, e.g. key: { field: "id", type: "nominal" }',
      });
    }
  } else if (!object(keyCh)?.field || typeof keyCh.field !== 'string') {
    errors.push({
      message: 'Spec error: encoding.key must have a "field" string',
      path: '/encoding/key/field',
      code: fieldNameCode(keyCh),
      suggestion: 'Add a field name, e.g. key: { field: "id" }',
    });
  }

  // color is required UNLESS a points or lines layer is present (basemap-only mode)
  const colorCh = encoding.color as Record<string, unknown> | undefined;
  if (!hasOverlayLayer) {
    if (colorCh === undefined) {
      errors.push({
        message:
          'Spec error: map encoding requires "color" channel (or add a "points" or "lines" layer for basemap-only mode)',
        path: '/encoding/color',
        code: 'MISSING_FIELD',
        suggestion: 'Add encoding.color, e.g. color: { field: "value", type: "quantitative" }',
      });
    } else if (!object(colorCh)?.field || typeof colorCh.field !== 'string') {
      errors.push({
        message: 'Spec error: encoding.color must have a "field" string',
        path: '/encoding/color/field',
        code: fieldNameCode(colorCh),
        suggestion: 'Add a field name, e.g. color: { field: "value" }',
      });
    }
  } else if (
    colorCh &&
    typeof colorCh === 'object' &&
    (!colorCh.field || typeof colorCh.field !== 'string')
  ) {
    errors.push({
      message: 'Spec error: encoding.color must have a "field" string when provided',
      path: '/encoding/color/field',
      code: fieldNameCode(colorCh),
      suggestion: 'Add a field name, e.g. color: { field: "value" }',
    });
  }

  // Validate points layer if present
  if (hasPoints) {
    const points = spec.points as Record<string, unknown>;
    if (!Array.isArray(points.data)) {
      errors.push({
        message: 'Spec error: points.data must be an array of data rows',
        path: '/points/data',
        code: 'INVALID_TYPE',
        suggestion: 'Provide data as an array of objects with coordinate or feature fields',
      });
    }
    if (points.feature !== undefined) validatePointFeature(points, errors);
    else validatePointCoordinates(points, errors);
    validatePointShape(points.shape, errors);
    validateMapLayerColor('points', points.color, errors);
    for (const ch of ['size', 'key'] as const) {
      const enc = points[ch] as Record<string, unknown> | undefined;
      if (enc && typeof enc === 'object' && (!enc.field || typeof enc.field !== 'string')) {
        errors.push({
          message: `Spec error: points.${ch} must have a "field" string when provided`,
          path: jsonPointer('points', ch, 'field'),
          code: fieldNameCode(enc),
          suggestion: `Add a field name, e.g. ${ch}: { field: "myField" }`,
        });
      }
    }
  }

  // Validate lines layer if present
  if (spec.lines !== undefined) {
    validateGeoMapLines(spec.lines, errors);
  }
}

/** Validate a fixed or categorical point shape encoding. */
function validatePointShape(shape: unknown, errors: ValidationError[]): void {
  if (shape === undefined || isPointShape(shape)) return;
  const path = '/points/shape';
  const channel = object(shape);
  if (!channel) {
    errors.push({
      path,
      code: typeof shape === 'string' ? 'INVALID_VALUE' : 'INVALID_TYPE',
      message:
        typeof shape === 'string'
          ? `Unknown point shape ${JSON.stringify(shape)}.`
          : 'points.shape must be a supported shape name or a categorical encoding.',
      suggestion: `Use ${POINT_SHAPES.join(', ')} or a nominal or ordinal channel.${
        typeof shape === 'string' ? didYouMean(shape, [...POINT_SHAPES]) : ''
      }`,
    });
    return;
  }
  if (typeof channel.field !== 'string' || !channel.field) {
    errors.push({
      path: `${path}/field`,
      code: fieldNameCode(channel),
      message: 'A point shape channel requires a field name.',
      suggestion: 'Use a nonempty field name, such as "category".',
    });
  }
  if (channel.type !== 'nominal' && channel.type !== 'ordinal') {
    errors.push({
      path: `${path}/type`,
      code: typeof channel.type === 'string' ? 'INVALID_VALUE' : 'INVALID_TYPE',
      message: 'A point shape channel must be nominal or ordinal.',
      suggestion: 'Set type to "nominal" or "ordinal".',
    });
  }
  validatePointShapeRange(object(channel.scale)?.range, errors);
}

function validatePointShapeRange(range: unknown, errors: ValidationError[]): void {
  const path = '/points/shape/scale/range';
  if (range === undefined) return;
  if (!Array.isArray(range)) {
    errors.push({
      path,
      code: 'INVALID_TYPE',
      message: 'A point shape range must be an array of shape names.',
      suggestion: 'Use an array such as ["circle", "triangle"].',
    });
    return;
  }
  for (const [index, shape] of range.entries()) {
    if (isPointShape(shape)) continue;
    errors.push({
      path: `${path}/${index}`,
      code: typeof shape === 'string' ? 'INVALID_VALUE' : 'INVALID_TYPE',
      message:
        typeof shape === 'string'
          ? `Unknown point shape ${JSON.stringify(shape)} in scale.range.`
          : 'Each point shape range entry must name a supported shape.',
      suggestion: `Use ${POINT_SHAPES.join(', ')}.`,
    });
  }
}

/** Validate the feature channel used to place points. */
function validatePointFeature(points: Record<string, unknown>, errors: ValidationError[]): void {
  if (points.longitude !== undefined || points.latitude !== undefined) {
    errors.push({
      message: 'Spec error: points.feature cannot be combined with longitude or latitude',
      path: '/points/feature',
      code: 'INVALID_VALUE',
      suggestion: 'Use points.feature alone or provide both longitude and latitude.',
    });
  }
  const field = object(points.feature)?.field;
  if (typeof field !== 'string' || !field.trim()) {
    errors.push({
      message: 'Spec error: points.feature must have a "field" string',
      path: '/points/feature/field',
      code: fieldNameCode(points.feature),
      suggestion: 'Add a region field, e.g. feature: { field: "region", type: "nominal" }',
    });
  }
}

/** Validate the two channels used to place coordinate points. */
function validatePointCoordinates(
  points: Record<string, unknown>,
  errors: ValidationError[],
): void {
  for (const ch of ['longitude', 'latitude'] as const) {
    const enc = object(points[ch]);
    const exampleField = ch === 'longitude' ? 'lon' : 'lat';
    if (!enc) {
      errors.push({
        message: `Spec error: points requires "${ch}" encoding channel`,
        path: jsonPointer('points', ch),
        code: 'MISSING_FIELD',
        suggestion: `Add points.${ch}, e.g. ${ch}: { field: "${exampleField}", type: "quantitative" }, or use points.feature to place points by region.`,
      });
    } else if (typeof enc.field !== 'string' || !enc.field) {
      errors.push({
        message: `Spec error: points.${ch} must have a "field" string`,
        path: jsonPointer('points', ch, 'field'),
        code: fieldNameCode(enc),
        suggestion: `Add a field name, e.g. ${ch}: { field: "${exampleField}" }`,
      });
    }
  }
}

/** New persistent identity requirements apply only to the authored label path. */
function validateGeoMapLabels(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const encoding = object(spec.encoding);
  const points = object(spec.points);
  const geo = object(spec.geo);
  if (
    encoding?.text === undefined &&
    encoding?.textPriority === undefined &&
    points?.text === undefined &&
    points?.textPriority === undefined &&
    (spec.callouts === undefined || (Array.isArray(spec.callouts) && spec.callouts.length === 0))
  )
    return;
  const fail = (path: string, message: string, code: ValidationError['code'] = 'INVALID_VALUE') =>
    errors.push({
      path,
      message,
      code,
      suggestion: 'Provide finite values and explicit, unique identities for authored map labels.',
    });
  const finite = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);
  const validId = (value: unknown) =>
    finite(value) || (typeof value === 'string' && value.trim().length > 0);
  const channels = (scope: Record<string, unknown> | undefined, path: string) => {
    if (!scope) return;
    for (const name of ['text', 'textPriority']) {
      if (scope[name] === undefined) continue;
      const channel = object(scope[name]);
      if (!channel || typeof channel.field !== 'string' || !channel.field.trim())
        fail(
          `${path}/${name}/field`,
          `${name} requires a field string.`,
          fieldNameCode(scope[name]),
        );
      if (name === 'textPriority' && (!scope.text || channel?.type !== 'quantitative'))
        fail(`${path}/${name}`, 'textPriority requires text and a quantitative channel.');
    }
  };
  channels(encoding, '/encoding');
  channels(points, '/points');
  if (spec.callouts !== undefined && !Array.isArray(spec.callouts))
    fail('/callouts', 'callouts must be an array.', 'INVALID_TYPE');
  const callouts = Array.isArray(spec.callouts) ? spec.callouts : [];
  const ids = new Set<string>();
  let pointReferences = !!points?.text;
  let featureReferences = !!encoding?.text;
  const projection = callouts.some((raw) => object(object(raw)?.anchor)?.kind === 'coordinate')
    ? resolveCalloutProjection(geo)
    : undefined;
  for (const [index, raw] of callouts.entries()) {
    const path = `/callouts/${index}`;
    const callout = object(raw);
    if (!callout) {
      fail(path, 'A callout must be an object.', 'INVALID_TYPE');
      continue;
    }
    if (typeof callout.id !== 'string' || !callout.id.trim())
      fail(`${path}/id`, 'Callout id must be a nonempty string.');
    else if (ids.has(callout.id))
      fail(`${path}/id`, 'Callout ids must be unique.', 'INVALID_VALUE');
    else ids.add(callout.id);
    if (typeof callout.text !== 'string' || !callout.text.trim())
      fail(`${path}/text`, 'Callout text must be a nonempty plain-text string.', 'INVALID_TYPE');
    if (callout.subtitle !== undefined && typeof callout.subtitle !== 'string')
      fail(`${path}/subtitle`, 'subtitle must be a string.', 'INVALID_TYPE');
    for (const name of ['priority', 'minZoom', 'maxZoom', 'maxWidth']) {
      const value = callout[name];
      if (
        value !== undefined &&
        (!finite(value) ||
          (name === 'maxWidth' && value <= 0) ||
          ((name === 'minZoom' || name === 'maxZoom') && value < 1))
      )
        fail(
          `${path}/${name}`,
          `${name} must be finite${name === 'maxWidth' ? ' and positive' : name.includes('Zoom') ? ' and at least 1' : ''}.`,
        );
    }
    if (
      finite(callout.maxZoom) &&
      callout.maxZoom < (finite(callout.minZoom) ? callout.minZoom : 1)
    )
      fail(`${path}/maxZoom`, 'maxZoom must be at least minZoom.');
    if (callout.offset !== undefined) {
      const offset = object(callout.offset);
      if (!offset || !finite(offset.dx) || !finite(offset.dy))
        fail(`${path}/offset`, 'offset.dx and offset.dy must be finite.');
    }
    const anchor = object(callout.anchor);
    if (!anchor || !['feature', 'point', 'coordinate'].includes(String(anchor.kind))) {
      fail(`${path}/anchor`, 'anchor.kind must be feature, point or coordinate.');
      continue;
    }
    if (anchor.kind === 'coordinate') {
      if (!['source', 'geographic'].includes(String(anchor.space)))
        fail(`${path}/anchor/space`, 'Coordinate space must be source or geographic.');
      if (!finite(anchor.x) || !finite(anchor.y))
        fail(`${path}/anchor`, 'Coordinate x and y must be finite.');
      if (anchor.space === 'geographic') {
        if (projection === 'identity')
          fail(
            `${path}/anchor/space`,
            'Geographic coordinates cannot anchor a preprojected identity map without a geographic transform.',
          );
        if (
          (finite(anchor.x) && (anchor.x < -180 || anchor.x > 180)) ||
          (finite(anchor.y) && (anchor.y < -90 || anchor.y > 90))
        )
          fail(`${path}/anchor`, 'Geographic coordinates must be valid longitude and latitude.');
      }
      if (anchor.space === 'source' && projection !== undefined && projection !== 'identity')
        fail(
          `${path}/anchor/space`,
          'Source-space coordinates require an identity map of the preprojected source.',
        );
    } else {
      if (!validId(anchor.id))
        fail(`${path}/anchor/id`, 'Anchor id must be a nonempty string or finite number.');
      if (anchor.kind === 'point') pointReferences = true;
      else featureReferences = true;
    }
  }
  const checkIds = (
    rows: unknown[],
    key: (row: Record<string, unknown>, index: number) => unknown,
    path: string,
  ) => {
    const seen = new Set<string>();
    for (const [index, raw] of rows.entries()) {
      const id = key(object(raw) ?? {}, index);
      if (!validId(id))
        fail(`${path}/${index}`, 'Persistent label identities must be present and valid.');
      else if (seen.has(String(id)))
        fail(
          `${path}/${index}`,
          'Persistent label identities are ambiguous after String normalization.',
          'INVALID_VALUE',
        );
      else seen.add(String(id));
    }
  };
  if (pointReferences) {
    const key = object(points?.key);
    if (!key || typeof key.field !== 'string' || !key.field.trim())
      fail(
        '/points/key',
        'Point labels and point callouts require a unique points.key.',
        fieldNameCode(points?.key),
      );
    else if (Array.isArray(points?.data))
      checkIds(points.data, (row) => row[String(key.field)], '/points/data');
  }
  if (featureReferences) {
    const source = object(geo?.features);
    const idField = typeof geo?.idField === 'string' ? geo.idField : 'id';
    if (source?.type !== 'Topology') {
      const features =
        source?.type === 'FeatureCollection' && Array.isArray(source.features)
          ? source.features
          : source?.type === 'Feature'
            ? [source]
            : [];
      checkIds(
        features,
        (feature, index) => geoJSONFeatureId(feature, idField, index),
        '/geo/features',
      );
      return;
    }
    const objects = object(source.objects);
    const first = objects
      ? object(
          geo?.objectKey === undefined ? Object.values(objects)[0] : objects[String(geo.objectKey)],
        )
      : undefined;
    const features =
      first?.type === 'GeometryCollection' && Array.isArray(first.geometries)
        ? first.geometries
        : first
          ? [first]
          : [];
    // TopoJSON ids come from `id` or the `idField` property, never the position:
    // compile gives an id-less geometry no id (resolveSource), so neither does this check.
    checkIds(
      features,
      (feature) => (validId(feature.id) ? feature.id : object(feature.properties)?.[idField]),
      '/geo/features',
    );
  }
}

/** New view fields are validated only when authored; legacy maps keep their fast path. */
function validateGeoMapViews(spec: Record<string, unknown>, errors: ValidationError[]): void {
  const geo = object(spec.geo);
  if (!geo) return;
  const points = object(spec.points);
  const fail = (path: string, message: string) =>
    errors.push({
      path,
      message,
      code: 'INVALID_VALUE',
      suggestion:
        'Use explicit compatible sources, unique identifiers and finite viewport/zoom bounds.',
    });
  const string = (value: unknown) => typeof value === 'string' && !!value.trim();
  const finite = (value: unknown): value is number =>
    typeof value === 'number' && Number.isFinite(value);
  for (const key of ['objectKey', 'fitObjectKey', 'sourcePlane']) {
    if (geo[key] === undefined) continue;
    if (!string(geo[key])) fail(`/geo/${key}`, `${key} must be a nonempty string.`);
    else if (key !== 'sourcePlane' && object(geo.features)?.type !== 'Topology')
      fail(`/geo/${key}`, `${key} can only select a named TopoJSON object.`);
  }
  const used = new Set<string>(['root']);
  const checkId = (entry: Record<string, unknown>, path: string) => {
    if (!string(entry.id) || used.has(String(entry.id)))
      fail(
        `${path}/id`,
        'View and detail layer identifiers must be nonempty, globally unique and cannot be root.',
      );
    else used.add(String(entry.id));
  };
  for (const key of ['detailLayers', 'insets']) {
    if (geo[key] === undefined) continue;
    if (!Array.isArray(geo[key])) {
      fail(`/geo/${key}`, `${key} must be an array.`);
      continue;
    }
    for (const [index, raw] of (geo[key] as unknown[]).entries()) {
      const path = `/geo/${key}/${index}`,
        entry = object(raw);
      if (!entry) {
        fail(path, 'Each geographic view must be an object.');
        continue;
      }
      checkId(entry, path);
      if (key === 'detailLayers') {
        if (!entry.features)
          fail(`${path}/features`, 'A detail layer requires an explicit geometry source.');
        else if (!isMapBoundarySource(entry.features))
          fail(
            `${path}/features`,
            'A detail layer source must be a TopoJSON Topology with at least one object, or a GeoJSON FeatureCollection, Feature, or geometry.',
          );
        for (const name of ['objectKey', 'sourcePlane'])
          if (entry[name] !== undefined && !string(entry[name]))
            fail(`${path}/${name}`, `${name} must be a nonempty string.`);
        if (string(entry.objectKey) && object(entry.features)?.type !== 'Topology')
          fail(`${path}/objectKey`, 'objectKey can only select a named TopoJSON object.');
        if (!finite(entry.minZoom) || entry.minZoom < 1)
          fail(`${path}/minZoom`, 'minZoom must be finite and at least 1.');
        if (
          entry.maxZoom !== undefined &&
          (!finite(entry.maxZoom) || entry.maxZoom < (finite(entry.minZoom) ? entry.minZoom : 1))
        )
          fail(`${path}/maxZoom`, 'maxZoom must be finite and at least minZoom.');
      } else {
        if (!string(entry.label)) fail(`${path}/label`, 'An inset requires a readable label.');
        if (!finite(entry.width) || entry.width < GEO_INSET_MIN_WIDTH)
          fail(
            `${path}/width`,
            `Inset width must be finite and at least ${GEO_INSET_MIN_WIDTH} CSS pixels.`,
          );
        if (!['bottom-left', 'bottom-right'].includes(String(entry.placement)))
          fail(`${path}/placement`, 'Inset placement must be bottom-left or bottom-right.');
        validateProjection(entry.projection, `${path}/projection`, errors);
        if (entry.removeFromMain !== undefined && typeof entry.removeFromMain !== 'boolean')
          fail(`${path}/removeFromMain`, 'removeFromMain must be boolean.');
        for (const name of ['featureIds', 'pointIds']) {
          if (name === 'pointIds' && entry[name] === undefined) continue;
          const ids = entry[name];
          if (!Array.isArray(ids) || (name === 'featureIds' && !ids.length)) {
            fail(`${path}/${name}`, `${name} must be an explicit nonempty coverage array.`);
            continue;
          }
          if (name === 'pointIds' && ids.length && points?.feature !== undefined) {
            errors.push({
              path: `${path}/pointIds`,
              code: 'INVALID_VALUE',
              message: 'Feature-placed points follow their region into an inset.',
              suggestion: "Remove pointIds or add the region to the inset's featureIds.",
            });
            continue;
          }
          const seen = new Set<string>();
          for (const [j, id] of ids.entries()) {
            if ((!string(id) && !finite(id)) || seen.has(String(id)))
              fail(
                `${path}/${name}/${j}`,
                'Coverage references must be unique canonical strings or finite numbers.',
              );
            seen.add(String(id));
          }
          if (name === 'pointIds' && ids.length && !object(points?.key)?.field)
            fail(`${path}/pointIds`, 'Explicit inset points require points.key.');
        }
      }
    }
  }
  const viewIds = new Set([
    'root',
    ...(Array.isArray(geo.insets) ? geo.insets : [])
      .map((raw) => object(raw)?.id)
      .filter((id): id is string => typeof id === 'string'),
  ]);
  const layerIds = new Set(
    (Array.isArray(geo.detailLayers) ? geo.detailLayers : [])
      .map((raw) => object(raw)?.id)
      .filter((id): id is string => typeof id === 'string'),
  );
  for (const [index, raw] of (Array.isArray(spec.callouts) ? spec.callouts : []).entries()) {
    const anchor = object(object(raw)?.anchor);
    if (!anchor) continue;
    for (const name of ['viewId', 'layerId'])
      if (anchor[name] !== undefined && !string(anchor[name]))
        fail(`/callouts/${index}/anchor/${name}`, `${name} must be a nonempty string.`);
    if (anchor.viewId !== undefined && !viewIds.has(String(anchor.viewId)))
      fail(
        `/callouts/${index}/anchor/viewId`,
        'Unknown viewId; use root or an explicitly authored inset id.',
      );
    if (anchor.layerId !== undefined && !layerIds.has(String(anchor.layerId)))
      fail(
        `/callouts/${index}/anchor/layerId`,
        'Unknown layerId; use an explicitly authored detail layer id.',
      );
    if (anchor.layerId !== undefined && anchor.viewId !== undefined && anchor.viewId !== 'root')
      fail(
        `/callouts/${index}/anchor/layerId`,
        'Detail layers belong to the root view; an inset cannot reference a root detail layer.',
      );
    if (anchor.kind === 'point' && anchor.layerId !== undefined)
      fail(
        `/callouts/${index}/anchor/layerId`,
        'Context detail layers do not contain selectable point observations.',
      );
  }
}
