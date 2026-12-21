/**
 * Geo map playback planning: pivoting the choropleth and points layer over time, the scope
 * that freezes a geo compile's scales over every period, the spec one frame compiles, and
 * the context frames and tooltips read back (see map-geo-frames.ts and map-geo-tooltips.ts).
 */
import type {
  CompileOptions,
  DataRow,
  EncodingChannel,
  GeoMapLayout,
  GeoMapPointsLayer,
} from '@opendata-ai/openchart-core';
import type { WarningScope } from '../compile/warnings';
import { GEO_MAP_KIND, GEO_MAP_WRONG_TYPE } from '../geo/compile-geo-map';
import { isPointFeatureKey } from '../geo/point-anchors';
import { pointShapeDomain } from '../geo/point-shapes';
import type { NormalizedGeoMapSpec } from '../geo/types';
import { type PreparedMapSpec, prepareMapSpec, seriesTime } from './map-run';
import {
  everyPeriodRows,
  hasMissingCell,
  type MapSeries,
  type MapSeriesOptions,
  parsedPeriodValues,
  pivotMapSeries,
  rowsAtPlayhead,
} from './map-series';
import type { GeoMapFrozenScales, GeoMapPlaybackScope } from './map-types';
import type { PlaybackChannel, PlaybackGaps } from './matrix';

/** A geo map spec pivoted for playback. */
export interface GeoPlan {
  prepared: PreparedMapSpec<NormalizedGeoMapSpec>;
  /** The choropleth over time, when `encoding.time` is set. */
  features: MapSeries | null;
  /** The points layer over time, when `points.time` is set. */
  points: MapSeries | null;
  /** The series whose periods the run plays: the choropleth's, else the points'. */
  primary: MapSeries;
  time: EncodingChannel;
}

/** What geo frames and tooltips read: the plan, the frozen scales and the feature names. */
export interface GeoPlaybackContext {
  plan: GeoPlan;
  scales: GeoMapFrozenScales;
  periodLabels: string[];
  locale: string;
  /** Display name per feature id, for the features the base layout names. */
  names: Map<string, string>;
  /** Data key per feature id, the reverse of `scales.featureIds`. */
  keys: Map<string, string>;
  /** Point keys rendered as spikes by the base layout, including inset views. */
  spikeKeys: ReadonlySet<string>;
}

function pointChannels(points: GeoMapPointsLayer): PlaybackChannel[] {
  const channels: PlaybackChannel[] = [];
  if (points.latitude) channels.push({ name: 'latitude', field: points.latitude.field });
  if (points.size?.type === 'quantitative')
    channels.push({ name: 'size', field: points.size.field });
  if (
    typeof points.color === 'object' &&
    'field' in points.color &&
    points.color.type === 'quantitative'
  ) {
    channels.push({ name: 'color', field: points.color.field });
  }
  return channels;
}

/** Pivot feature presence through the numeric sampler, retaining the original region keys in rows. */
function pivotFeaturePoints(
  rows: DataRow[],
  featureField: string,
  options: MapSeriesOptions,
  gaps: PlaybackGaps,
  warn: WarningScope,
  periods: unknown[],
): MapSeries {
  const matrixFields = new Set([
    options.identity,
    options.time.field,
    ...options.channels.map(({ field }) => field),
  ]);
  let presenceField = '\u0000oc-feature-presence';
  while (matrixFields.has(presenceField)) presenceField += '_';
  const originals = new Map<DataRow, DataRow>();
  const marked = rows.map((row) => {
    const present = isPointFeatureKey(row[featureField]);
    const markedRow = { ...row, [presenceField]: present ? 1 : null };
    if (present) originals.set(markedRow, row);
    return markedRow;
  });
  // The last channel drives presence but must not be written back into frame or tooltip rows.
  const channels = [...options.channels, { name: 'feature', field: presenceField }];
  const series = pivotMapSeries(marked, { ...options, channels }, gaps, warn, periods);
  return {
    ...series,
    options,
    sourceRows: series.sourceRows.map((cells) => cells.map((row) => row && originals.get(row))),
  };
}

/** Pivot the timed point layer using its placement channel for presence. */
function pivotGeoPoints(
  points: GeoMapPointsLayer,
  identity: string,
  time: MapSeriesOptions['time'],
  gaps: PlaybackGaps,
  warn: WarningScope,
  periods: unknown[],
): MapSeries {
  const options = {
    identity,
    time,
    channels: pointChannels(points),
    noun: 'points',
    path: '/points',
  };
  return points.feature
    ? pivotFeaturePoints(points.data, points.feature.field, options, gaps, warn, periods)
    : pivotMapSeries(points.data, options, gaps, warn, periods);
}

/**
 * Validate a geo map spec and pivot each layer that has a time channel. When both play,
 * each layer's period list includes the other's, so one playhead indexes both.
 *
 * @throws The validation error compile throws for an invalid spec.
 * @throws {PlaybackDataError} DUPLICATE_KEY_PERIOD when two rows share a key and period.
 * @throws {Error} When neither layer has a time channel; callers check first.
 */
export function planGeoPlayback(
  spec: unknown,
  warn: WarningScope,
  options: CompileOptions,
): GeoPlan {
  const prepared = prepareMapSpec(spec, GEO_MAP_KIND, GEO_MAP_WRONG_TYPE, options, warn);
  const { encoding, data, points } = prepared.normalized;
  const gaps = prepared.block?.gaps ?? 'interpolate';
  const featureTime = encoding.time && seriesTime(encoding.time);
  const pointTime = points?.time && seriesTime(points.time);
  const features =
    featureTime && encoding.key && encoding.color
      ? pivotMapSeries(
          data,
          {
            identity: encoding.key.field,
            time: featureTime,
            channels: [{ name: 'color', field: encoding.color.field }],
            noun: 'features',
          },
          gaps,
          warn,
          points && pointTime ? parsedPeriodValues(points.data, pointTime) : [],
        )
      : null;
  const pointSeries =
    points && pointTime && points.key
      ? pivotGeoPoints(
          points,
          points.key.field,
          pointTime,
          gaps,
          warn,
          featureTime ? parsedPeriodValues(data, featureTime) : [],
        )
      : null;
  const primary = features ?? pointSeries;
  const time = encoding.time ?? points?.time;
  if (!primary || !time) {
    throw new Error(
      'Geo map playback needs encoding.time with encoding.key and a color, or points.time with points.key. Map time validation should have rejected this spec.',
    );
  }
  return { prepared, features, points: pointSeries, primary, time };
}

/** The scope that freezes a geo compile's classes, sizes and legend over every period. */
export function geoScope(
  plan: GeoPlan,
  capture?: (scales: GeoMapFrozenScales) => void,
): GeoMapPlaybackScope {
  const { features, points } = plan;
  const last = plan.primary.sampler.matrix.periods.length - 1;
  return {
    colorRows: features ? everyPeriodRows(features) : undefined,
    pointRows: points ? everyPeriodRows(points) : undefined,
    keyRows: features ? rowsAtPlayhead(features, last, false) : undefined,
    noDataEver: features ? hasMissingCell(features) : false,
    capture,
  };
}

/**
 * The spec one frame compiles: the choropleth's rows shown at `t`, and the points shown at
 * `t` or, for the mounted base, every point held at `t` so each has an element to fade.
 */
export function geoFrameSpec(plan: GeoPlan, t: number, holdPoints: boolean): unknown {
  const { expanded } = plan.prepared;
  const frame: Record<string, unknown> = { ...expanded };
  if (plan.features) frame.data = rowsAtPlayhead(plan.features, t, true);
  if (plan.points) {
    const authored = expanded.points as GeoMapPointsLayer;
    const points = plan.prepared.normalized.points;
    const shape = points?.shape;
    frame.points = {
      ...authored,
      ...(points && shape && typeof shape === 'object'
        ? {
            shape: {
              ...shape,
              scale: { ...shape.scale, domain: pointShapeDomain(shape, points.data) },
            },
          }
        : {}),
      data: rowsAtPlayhead(plan.points, t, !holdPoints),
    };
  }
  return frame;
}

/**
 * The context geo frames and tooltips read. Features without a name are left out of
 * `names`, so readers fall back to the data key.
 */
export function geoPlaybackContext(
  plan: GeoPlan,
  scales: GeoMapFrozenScales,
  periodLabels: string[],
  layout: GeoMapLayout,
): GeoPlaybackContext {
  const names = new Map<string, string>();
  for (const mark of layout.features) {
    if (mark.name) names.set(String(mark.id), mark.name);
  }
  const keys = new Map([...scales.featureIds].map(([key, id]) => [String(id), key]));
  const pointMarks = layout.views?.flatMap((view) => view.pointMarks) ?? layout.pointMarks;
  const spikeKeys = new Set(
    pointMarks.filter(({ shape }) => shape === 'spike').map(({ key }) => key),
  );
  return { plan, scales, periodLabels, names, keys, spikeKeys, locale: layout.theme.locale };
}
