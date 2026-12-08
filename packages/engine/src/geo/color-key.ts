import type {
  CategoricalLegendLayout,
  ContinuousLegendLayout,
  EncodingChannel,
  GeoColorKeyLayout,
} from '@opendata-ai/openchart-core';
import { finiteNumber } from '../data/finite-number';
import {
  type ColorRamp,
  type MapColorScale,
  mapColorDomain,
  mapRampColorAtPosition,
  mapRampMapping,
} from './color-scale';

const RAMP_DISTRIBUTION_BINS = 24;

/** Reserves space for the key's active observations and distribution. */
export function geoColorKeyReserve(
  config: { activeValue?: boolean; distribution?: boolean } | undefined,
  fontSize: number,
  activeLines = 1,
): number {
  if (!config?.activeValue && !config?.distribution) return 0;
  const line = Math.ceil(fontSize * 1.4);
  return (
    (config.activeValue ? line * activeLines * 2 + 8 : 0) +
    (config.distribution ? line * 3 + 32 : 0)
  );
}

/** Returns the bounds used to label values beyond the displayed range. */
export function mapColorKeyClampDomain(channel: EncodingChannel, scale: MapColorScale | undefined) {
  if (scale?.kind === 'continuous') return scale.ramp.domain;
  const classing = scale?.classing ?? channel.scale?.type;
  if (classing === 'threshold' || classing === 'quantile') return undefined;
  return mapColorDomain(channel.scale?.domain);
}

function gradientBins(ramp: ColorRamp, bar: ContinuousLegendLayout['bar']) {
  const { valueAt } = mapRampMapping(ramp);
  const step = 1 / RAMP_DISTRIBUTION_BINS;
  const width = bar.width * step;
  return Array.from({ length: RAMP_DISTRIBUTION_BINS }, (_, index) => ({
    index,
    color: mapRampColorAtPosition(ramp.stops, (index + 0.5) * step),
    lower: index === 0 ? undefined : valueAt(index * step),
    upper: index + 1 === RAMP_DISTRIBUTION_BINS ? undefined : valueAt((index + 1) * step),
    x: bar.x + index * width,
    width,
    count: 0,
  }));
}

function quantitativeKey(
  key: ContinuousLegendLayout,
  colorScale: MapColorScale,
  values: unknown[],
  distribution: boolean,
): Pick<GeoColorKeyLayout, 'kind' | 'bar' | 'classes' | 'missing' | 'domain' | 'scale'> {
  const ramp = colorScale.kind === 'continuous' ? colorScale.ramp : undefined;
  const classScale = colorScale.kind === 'classed' ? colorScale.classes : undefined;
  const breaks = classScale?.breaks ?? [];
  const classes = ramp
    ? distribution
      ? gradientBins(ramp, key.bar)
      : []
    : key.bins.map((bin, index) => {
        const bounds = key.rangeEntries?.[index]?.bounds;
        return {
          ...bin,
          index,
          count: 0,
          ...(index > 0 && { lower: breaks[index - 1] }),
          ...(index < breaks.length && { upper: breaks[index] }),
          ...bounds,
        };
      });
  let missing = 0;
  for (const raw of values) {
    const value = finiteNumber(raw);
    if (value === undefined) {
      missing++;
    } else if (classes.length) {
      const index = ramp
        ? Math.min(classes.length - 1, Math.floor(ramp.position(value) * classes.length))
        : (classScale?.binIndex(value) ?? -1);
      const bin = classes[index];
      if (bin) bin.count++;
    }
  }
  const scale = ramp && {
    type: ramp.type,
    domain: ramp.domain,
    ...(ramp.exponent === undefined ? {} : { exponent: ramp.exponent }),
    ...(ramp.domainMid === undefined ? {} : { domainMid: ramp.domainMid }),
  };
  return {
    kind: key.mode,
    bar: { ...key.bar },
    classes,
    missing,
    ...(scale && { scale, domain: scale.domain }),
  };
}

function categoricalKey(key: CategoricalLegendLayout, values: unknown[]) {
  const categories = key.entries.map((entry, index) => {
    const position = key.entryPositions?.[index];
    return {
      value: entry.label,
      color: entry.color,
      count: 0,
      bounds: position
        ? { x: position.x, y: position.y, width: position.width, height: key.rowHeight ?? 22 }
        : { ...key.bounds },
    };
  });
  let missing = 0;
  for (const value of values) {
    const entry =
      value == null ? undefined : categories.find((category) => category.value === String(value));
    if (entry) entry.count++;
    else missing++;
  }
  return { categories, missing };
}

/** Builds the portable marker and distribution descriptor from the displayed map key. */
export function buildGeoColorKey(
  config: { activeValue?: boolean; distribution?: boolean } | undefined,
  channel: EncodingChannel | undefined,
  key: ContinuousLegendLayout | CategoricalLegendLayout | null,
  rows: Array<Record<string, unknown> | null>,
  colorScale: MapColorScale | undefined,
  fontSize: number,
  reserve: number,
  activePlan?: { lines: number; labels: Record<string, string[]> },
): GeoColorKeyLayout | undefined {
  if (!key || !channel || !reserve) return undefined;
  const { activeValue = false, distribution = false } = config ?? {};
  const line = Math.ceil(fontSize * 1.4);
  const activeRowHeight = line * (activePlan?.lines ?? 1);
  const activeHeight = activeValue ? activeRowHeight * 2 + 8 : 0;
  const y = key.bounds.y + key.bounds.height - reserve;
  const activeRows = activeValue
    ? [0, 1].map((index) => ({
        x: key.bounds.x,
        y: y + index * activeRowHeight,
        width: key.bounds.width,
        height: activeRowHeight,
      }))
    : [];
  const values = rows.map((row) => row?.[channel.field]);
  const counts =
    key.type !== 'continuous'
      ? { kind: 'categorical' as const, classes: [], ...categoricalKey(key, values) }
      : colorScale && {
          categories: [],
          ...quantitativeKey(key, colorScale, values, distribution),
        };
  if (!counts) return undefined;
  const clampDomain = mapColorKeyClampDomain(channel, colorScale);
  return {
    ...counts,
    field: channel.field,
    format: channel.format,
    activeValue,
    distribution,
    ...(clampDomain ? { clampDomain } : {}),
    activeRows,
    ...(activePlan ? { activeLabels: activePlan.labels } : {}),
    ...(distribution
      ? {
          distributionBounds: {
            x: key.bounds.x,
            y: y + activeHeight,
            width: key.bounds.width,
            height: reserve - activeHeight,
          },
        }
      : {}),
  };
}
/** Marker coordinates use the actual key mapping: discrete classes or raw gradient position. */
export function geoColorKeyPosition(
  key: GeoColorKeyLayout,
  value: unknown,
): { x?: number; y?: number; category?: string; outside: boolean; missing: boolean } {
  if (key.kind === 'categorical')
    return {
      category: value == null ? undefined : String(value),
      outside: false,
      missing: value == null,
    };
  const number = finiteNumber(value);
  if (number === undefined) return { outside: false, missing: true };
  const scale = key.kind === 'gradient' ? key.scale : undefined;
  const clamp = scale?.domain ?? key.clampDomain;
  const below = clamp !== undefined && number < clamp[0];
  const outside = below || (clamp !== undefined && number > clamp[1]);
  if (key.kind === 'binned' && (!outside || key.classes.some((bin) => bin.y !== undefined))) {
    const bin = outside
      ? below
        ? key.classes[0]
        : key.classes.at(-1)
      : key.classes.find(
          ({ lower, upper }) =>
            (lower === undefined || number >= lower) && (upper === undefined || number < upper),
        );
    return {
      x: bin ? bin.x + bin.width / 2 : undefined,
      ...(bin?.y === undefined ? {} : { y: bin.y + (bin.height ?? 0) / 2 }),
      outside,
      missing: false,
    };
  }
  const position = scale
    ? mapRampMapping(scale).position(number)
    : outside
      ? below
        ? 0
        : 1
      : mapRampMapping({ type: 'linear', domain: key.domain ?? [0, 0] }).position(number);
  return { x: key.bar ? key.bar.x + position * key.bar.width : undefined, outside, missing: false };
}
