import type {
  GeoColorKeyLayout,
  GeoMapPointsLayer,
  GeoMapSpec,
  GradientColorStop,
  ScaleConfig,
} from '@opendata-ai/openchart-core';
import { interpolateRgb } from 'd3-interpolate';
import { EUROPE_TOPO } from './region-topologies';

export const MAP_OPTIONS = { width: 680, height: 500 };
export const RAMP_COLORS = ['#102040', '#478c79', '#ffc857'];
const REGION_IDS = ['FR', 'DE', 'PL'];

export function colorRegions(scale: ScaleConfig, values: unknown[]): GeoMapSpec {
  return {
    type: 'map',
    geo: { features: EUROPE_TOPO, projection: 'mercator' },
    data: REGION_IDS.map((id, index) => ({ id, rate: values[index] })),
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'rate', type: 'quantitative', scale: { range: RAMP_COLORS, ...scale } },
    },
  };
}

export function rgbColor(color: string): string {
  return interpolateRgb(color, color)(0);
}

// The three authored stops occupy 0, 0.5 and 1 on the bar.
export function expectedRampColor(position: number): string {
  return position <= 0.5
    ? interpolateRgb(RAMP_COLORS[0], RAMP_COLORS[1])(position * 2)
    : interpolateRgb(RAMP_COLORS[1], RAMP_COLORS[2])(position * 2 - 1);
}

const pointLayer: GeoMapPointsLayer = {
  data: [
    { city: 'Paris', lon: 2, lat: 49, volume: 0 },
    { city: 'Berlin', lon: 13, lat: 52, volume: 9 },
    { city: 'Warsaw', lon: 21, lat: 52, volume: 100 },
  ],
  key: { field: 'city', type: 'nominal' },
  longitude: { field: 'lon', type: 'quantitative' },
  latitude: { field: 'lat', type: 'quantitative' },
};

export function pointRegions(type?: ScaleConfig['type']): GeoMapSpec {
  return {
    ...colorRegions({}, [0, 10, 100]),
    points: {
      ...pointLayer,
      color: {
        field: 'volume',
        type: 'quantitative',
        scale: { range: RAMP_COLORS, ...(type === undefined ? {} : { type }) },
      },
    },
  };
}

export const logMarkerKey: GeoColorKeyLayout = {
  kind: 'gradient',
  field: 'rate',
  scale: { type: 'log', domain: [1, 1000] },
  domain: [2, 900],
  bar: { x: 20, y: 0, width: 240, height: 12 },
  activeValue: true,
  distribution: false,
  classes: [],
  categories: [],
  missing: 0,
  activeRows: [],
};

export function sampleGradient(stops: GradientColorStop[], position: number): string {
  const end = stops.findIndex(({ offset }, index) => index > 0 && offset >= position);
  if (end < 1) throw new Error(`No gradient segment covers position ${position}`);
  const [lo, hi] = stops.slice(end - 1, end + 1);
  return interpolateRgb(lo.color, hi.color)((position - lo.offset) / (hi.offset - lo.offset));
}

export function maxRgbDifference(a: string, b: string): number {
  const channels = (color: string) => rgbColor(color).match(/\d+/g)?.map(Number) ?? [];
  const expected = channels(b);
  return Math.max(...channels(a).map((channel, index) => Math.abs(channel - expected[index])));
}

export const rampPeriods = [
  colorRegions({ type: 'linear' }, [0, 25, 40]),
  colorRegions({ type: 'linear' }, [60, 25, 100]),
];

export const rampPlaybackSpec: GeoMapSpec = {
  ...rampPeriods[0],
  theme: { colors: { mapNoDataFill: '#e2ded5' } },
  data: rampPeriods.flatMap(({ data }, year) => data.map((row) => ({ ...row, year: 2020 + year }))),
  encoding: { ...rampPeriods[0].encoding, time: { field: 'year', type: 'quantitative' } },
};

export function colorValidationSpec(
  layer: string,
  scale: Record<string, unknown>,
  value: number | string,
) {
  const values = [value, 10, 50];
  if (layer === 'features') {
    const spec = colorRegions({}, values);
    return {
      ...spec,
      encoding: { ...spec.encoding, color: { field: 'rate', type: 'quantitative', scale } },
    };
  }
  const data = pointLayer.data.map((row, index) => ({ ...row, volume: values[index] }));
  return {
    ...colorRegions({}, [2, 10, 50]),
    points: { ...pointLayer, data, color: { field: 'volume', type: 'quantitative', scale } },
  };
}

export const invalidScales: Array<{
  name: string;
  scale: Record<string, unknown>;
  value?: number | string;
  rule: 'log' | 'ends';
}> = [
  { name: 'log with a zero observation', scale: { type: 'log' }, value: 0, rule: 'log' },
  { name: 'log with a negative observation', scale: { type: 'log' }, value: -1, rule: 'log' },
  { name: 'log with a negative numeric string', scale: { type: 'log' }, value: '-1', rule: 'log' },
  {
    name: 'log with a zero authored domain bound',
    scale: { type: 'log', domain: [0, 100] },
    rule: 'log',
  },
  {
    name: 'log with a negative one-sided bound',
    scale: { type: 'log', domainMin: -1 },
    rule: 'log',
  },
  {
    name: 'equal one-sided bounds',
    scale: { type: 'linear', domainMin: 4, domainMax: 4 },
    rule: 'ends',
  },
  {
    name: 'reversed one-sided bounds',
    scale: { type: 'linear', domainMin: 5, domainMax: 4 },
    rule: 'ends',
  },
];
