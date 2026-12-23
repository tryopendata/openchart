import type {
  ChartLayout,
  ChartSpec,
  DesignDiagnostic,
  EncodingChannel,
} from '@opendata-ai/openchart-core';
import { resolveBarArrangement } from '../charts/bar/arrangement';
import { computeAreaStack } from '../data/area-stack';
import { highlightOf, resolveAreaStackOrder } from '../data/area-stack-order';
import { finiteNumber } from '../data/finite-number';

function zeroStack(spec: ChartSpec, channel: EncodingChannel): boolean {
  const mark = typeof spec.mark === 'string' ? spec.mark : spec.mark.type;
  const stack = channel.stack;
  const color = spec.encoding.color;
  if (!color || !('field' in color) || color.type === 'quantitative') return false;
  if (mark === 'area') return stack !== false && stack !== null;
  const vertical =
    mark === 'bar' && ['nominal', 'ordinal', 'temporal'].includes(spec.encoding.x?.type ?? '');
  return vertical && resolveBarArrangement(spec.encoding).mode === 'zero';
}

function stackedValues(spec: ChartSpec, channel: EncodingChannel): number[] {
  const groups = new Map<string, [number, number]>();
  for (const row of spec.data) {
    const value = finiteNumber(row[channel.field]);
    if (value === undefined) continue;
    const key = String(row[spec.encoding.x?.field ?? '']);
    const sums = groups.get(key) ?? [0, 0];
    sums[value < 0 ? 0 : 1] += value;
    groups.set(key, sums);
  }
  return [...groups.values()].flat();
}

function areaValues(spec: ChartSpec, channel: EncodingChannel): number[] {
  const x = spec.encoding.x;
  const color = spec.encoding.color;
  if (!x || !color || !('field' in color)) return [];
  const geometry = computeAreaStack(
    spec.data,
    x.field,
    channel.field,
    color.field,
    x.type,
    channel.stack,
    undefined,
    resolveAreaStackOrder(spec.encoding, highlightOf(spec.encoding.color), spec.data),
  );
  const groups = new Map<string, [number, number]>();
  for (const layer of geometry.stackedData) {
    for (const point of layer) {
      const key = String(point.data.__x__);
      if (geometry.missingBoundaries.has(key)) continue;
      const bounds = groups.get(key) ?? [0, 0];
      bounds[0] = Math.min(bounds[0], point[0], point[1]);
      bounds[1] = Math.max(bounds[1], point[0], point[1]);
      groups.set(key, bounds);
    }
  }
  return [...groups.values()].flat();
}

/** Report finite observations outside authored bounds; automatic domain ends stay open. */
export function outsideDomainDiagnostics(spec: ChartSpec, layout: ChartLayout): DesignDiagnostic[] {
  const diagnostics: DesignDiagnostic[] = [];
  for (const axis of ['x', 'y'] as const) {
    const channel = spec.encoding[axis];
    const scale = channel?.scale;
    if (
      !channel ||
      !scale ||
      scale.clip ||
      !['quantitative', 'temporal'].includes(channel.type) ||
      channel.stack === 'normalize' ||
      channel.stack === 'center'
    )
      continue;
    if (!scale.domain && scale.domainMin === undefined && scale.domainMax === undefined) continue;
    const bounds = scale.domain ?? [scale.domainMin, scale.domainMax];
    const parse =
      channel.type === 'temporal' ? (v: unknown) => Date.parse(String(v)) : finiteNumber;
    const lower = bounds[0] === undefined ? -Infinity : parse(bounds[0]);
    const upper = bounds[1] === undefined ? Infinity : parse(bounds[1]);
    if (lower === undefined || upper === undefined) continue;
    const values =
      axis === 'y' && zeroStack(spec, channel)
        ? (typeof spec.mark === 'string' ? spec.mark : spec.mark.type) === 'area'
          ? areaValues(spec, channel)
          : stackedValues(spec, channel)
        : spec.data.map((row) => parse(row[channel.field]));
    const count = values.filter(
      (value) => value !== undefined && Number.isFinite(value) && (value < lower || value > upper),
    ).length;
    if (!count) continue;
    diagnostics.push({
      code: 'data.outside-domain',
      path: `/encoding/${axis}/scale`,
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      viewport: layout.dimensions,
      message: `${count} ${count === 1 ? 'observation falls' : 'observations fall'} outside the ${axis} axis domain (${bounds[0] ?? 'auto'} to ${bounds[1] ?? 'auto'}).`,
    });
  }
  return diagnostics;
}
