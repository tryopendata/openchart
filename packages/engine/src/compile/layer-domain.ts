/** Fit shared domains to each leaf's own prepared, visible observations. */
import type { DataRow, ScaleConfig } from '@opendata-ai/openchart-core';
import { scaleLinear } from 'd3-scale';
import { groupByField } from '../charts/utils';
import { finiteNumber } from '../data/finite-number';
import { applyDomainEnds } from '../layout/domain-ends';
import { computeScales, type PartitionedSpec, type ResolvedScale } from '../layout/scales';
import { buildRenderSpec } from './render-spec';

type Axis = 'x' | 'y';
/** One position before sharing, including the layer that supplied its scale controls. */
export interface LeafScale {
  index: number;
  resolved: ResolvedScale;
  config?: ScaleConfig;
  empty: boolean;
}

/** Keep a numeric scale's fallback domain when no observation can anchor a reference line. */
export function preserveEmptyDomains(render: PartitionedSpec): PartitionedSpec {
  if (!render.annotations.length) return render;
  for (const axis of ['x', 'y'] as const) {
    const channel = render.encoding[axis];
    if (channel?.type !== 'quantitative' || channel.scale?.domain) continue;
    if (!render.annotations.some((note) => note.type === 'refline' && note[axis] !== undefined))
      continue;
    const observed = render.data.some((row) => {
      const value = finiteNumber(row[channel.field]);
      return value !== undefined && (channel.scale?.type !== 'log' || value > 0);
    });
    if (observed) continue;
    // Once fitted, an empty scale is indistinguishable from real data spanning its fallback.
    const scales = computeScales(
      { ...render, annotations: [] },
      { x: 0, y: 0, width: 1, height: 1 },
      render.data,
    );
    const fitted = scales[axis];
    if (!fitted || !('clamp' in fitted.scale)) continue;
    const domain = fitted.scale.domain().map(Number);
    const scale = { ...channel.scale, domain };
    render = { ...render, encoding: { ...render.encoding, [axis]: { ...channel, scale } } };
  }
  return render;
}

/** Compute the same stack, interval and categorical order that each renderer would use. */
export function measurePositions(specs: PartitionedSpec[]) {
  const positions: Record<Axis, LeafScale[]> = { x: [], y: [] };
  for (const [index, spec] of specs.entries()) {
    const render =
      index === 0
        ? preserveEmptyDomains(buildRenderSpec(spec))
        : buildRenderSpec({ ...spec, annotations: [] });
    const measure = (data: DataRow[]) =>
      computeScales(render, { x: 0, y: 0, width: 1, height: 1 }, data);
    const { x, y } = measure(render.data);
    // Areas in different panels never stack on each other, so fit each panel's own stack.
    const panels =
      spec.markType === 'area' && spec.stackPartition && render.data.length
        ? [...groupByField(render.data, spec.stackPartition).values()]
        : [];
    const scales = { x: [x], y: panels.length ? panels.map((rows) => measure(rows).y) : [y] };
    for (const axis of ['x', 'y'] as const) {
      for (const resolved of scales[axis])
        if (resolved)
          positions[axis].push({
            index,
            resolved,
            config: spec.encoding[axis]?.scale,
            empty: !render.data.length,
          });
    }
  }
  return positions;
}

/** Explicit domains win. Otherwise keep the primary order and append each new level once. */
export function sharedDomain(positions: LeafScale[]): ScaleConfig['domain'] {
  const explicit = positions.find((p) => p.config?.domain);
  if (explicit) return explicit.config?.domain;
  const first = positions[0].resolved;
  if (first.type === 'point' || first.type === 'band') {
    const levels = new Set<string>();
    for (const { resolved } of positions)
      for (const value of resolved.scale.domain()) levels.add(String(value));
    return [...levels];
  }
  let min = Infinity;
  let max = -Infinity;
  const ends: ScaleConfig = {};
  for (const { resolved, config, empty } of positions) {
    ends.domainMin ??= config?.domainMin;
    ends.domainMax ??= config?.domainMax;
    if (empty) continue;
    for (const value of resolved.scale.domain()) {
      const n = Number(value);
      if (!Number.isFinite(n)) continue;
      min = Math.min(min, n);
      max = Math.max(max, n);
    }
  }
  if (min > max) return;
  if (first.type === 'time' || first.type === 'utc')
    return [new Date(min).toISOString(), new Date(max).toISOString()];
  return applyDomainEnds([min, max], ends);
}

/**
 * Keep independent extents separate while aligning unfixed linear baselines. A y axis reaches to
 * zero first. An x axis aligns only when both fitted domains already contain zero.
 */
export function independentDomains(positions: LeafScale[], axis: Axis) {
  if (
    positions.length !== 2 ||
    positions.some(
      ({ resolved, config, empty }) =>
        empty ||
        resolved.type !== 'linear' ||
        config?.domain ||
        config?.domainMin !== undefined ||
        config?.domainMax !== undefined ||
        config?.reverse ||
        resolved.channel.stack === 'normalize' ||
        resolved.channel.stack === 'center',
    )
  )
    return;
  const extents = positions.map(({ resolved, config }) => {
    let [min, max] = resolved.scale.domain().map(Number);
    if (axis === 'y' && config?.zero !== false) {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    if (config?.nice !== false) [min, max] = scaleLinear().domain([min, max]).nice().domain();
    return { min, max, zero: -min / (max - min) };
  });
  if (extents.some(({ zero }) => !Number.isFinite(zero) || zero < 0 || zero > 1)) return;
  const target = Math.max(extents[0].zero, extents[1].zero);
  // An axis with only negative values places zero on the upper edge.
  // The other axis cannot align to it without losing its positive values.
  if (target === 1) return;
  return extents.map(({ min, max, zero }) => [
    Math.abs(target - zero) < 0.001 ? min : (-target * max) / (1 - target),
    max,
  ]);
}
