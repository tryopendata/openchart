/** Resolve positions before measurement so axes, annotations and marks see the same mapping. */
import type { ScaleConfig } from '@opendata-ai/openchart-core';
import type { ScaleBand, ScalePoint } from 'd3-scale';
import type { NormalizedChartSpec } from '../compiler/types';
import { applyCategoricalSort, categoricalAxisIsBand } from '../layout/scales';
import { sharedGrain } from '../layout/temporal-grain';
import type { DomainSources } from './layer-diagnostics';
import { independentDomains, type LeafScale, measurePositions, sharedDomain } from './layer-domain';
import { shareMagnitudes } from './layer-magnitudes';
import type { PreparedChart } from './prepare';

type Axis = 'x' | 'y';

function categoryMapping(
  positions: LeafScale[],
  spec: NormalizedChartSpec,
  axis: Axis,
): ScaleConfig {
  const band = positions.find((p) => p.resolved.type === 'band');
  if (!band) {
    const point = positions[0].resolved.scale as ScalePoint<string>;
    return { type: 'point', padding: point.padding() };
  }
  const scale = band.resolved.scale as ScaleBand<string>;
  const paddingInner = scale.paddingInner();
  const paddingOuter = scale.paddingOuter();
  if (categoricalAxisIsBand(spec.markType, axis))
    return { type: 'band', paddingInner, paddingOuter };
  // D3 point scales have inner padding 1. Add half a band to each outer gap
  // to put the points exactly at the band centres, even when ticks are hidden.
  return { type: 'point', padding: paddingOuter + (1 - paddingInner) / 2 };
}

function positionMapping(
  positions: LeafScale[],
  spec: NormalizedChartSpec,
  axis: Axis,
): ScaleConfig {
  const first = positions[0].resolved;
  if (first.type === 'band' || first.type === 'point')
    return categoryMapping(positions, spec, axis);
  if (first.type === 'utc' || first.type === 'time') {
    const explicit = positions.find((p) => p.config?.type);
    return { type: explicit?.config?.type ?? first.type };
  }
  return {};
}

// Keep one palette slot for each categorical label, including hidden series.
// Domains are collected before assigning any of them back to a prepared copy.
function shareColors(specs: NormalizedChartSpec[]) {
  const colors = specs.flatMap((spec, index) => {
    const color = spec.encoding.color;
    return color && 'field' in color && (color.type === 'nominal' || color.type === 'ordinal')
      ? [{ index, color }]
      : [];
  });
  if (colors.length < 2) return;
  const values = new Set<string>();
  for (const { color } of colors)
    for (const label of color.scale?.domain ?? []) values.add(String(label));
  for (const { index, color } of colors) {
    const labels = specs[index].data.flatMap((row) =>
      row[color.field] == null ? [] : [String(row[color.field])],
    );
    for (const label of applyCategoricalSort([...new Set(labels)], color.sort)) values.add(label);
  }
  const domain = [...values];
  for (const { index, color } of colors) {
    const spec = specs[index];
    specs[index] = {
      ...spec,
      encoding: { ...spec.encoding, color: { ...color, scale: { ...color.scale, domain } } },
    };
  }
}

/** Pin one axis to the domain and category spacing its leaves share. Returns false without one. */
function pinAxis(specs: NormalizedChartSpec[], positions: LeafScale[], axis: Axis): boolean {
  const domain = positions.length ? sharedDomain(positions) : undefined;
  if (!domain) return false;
  const reverse = positions.some((p) => p.config?.reverse);
  const clamp = positions.some((p) => p.config?.clamp);
  const grain = sharedGrain(
    positions.filter((p) => p.observed).map((p) => p.resolved.temporalGrain),
  );
  for (const { index, config } of positions) {
    const spec = specs[index];
    const scale = {
      ...config,
      ...positionMapping(positions, spec, axis),
      reverse,
      clamp,
      domain,
      domainMin: undefined,
      domainMax: undefined,
    };
    specs[index] = {
      ...spec,
      temporalGrains: { ...spec.temporalGrains, [axis]: grain },
      encoding: { ...spec.encoding, [axis]: { ...spec.encoding[axis], scale } },
    };
  }
  return true;
}

/** Pin the axes a facet panel fits to its own rows. Every leaf in the panel shares them. */
export function sharePanelPositions(
  panel: NormalizedChartSpec[],
  axes: readonly Axis[],
): NormalizedChartSpec[] {
  // Independent axes must infer their grain again from just this panel's rows.
  const specs = panel.map((spec) => {
    const temporalGrains = { ...spec.temporalGrains };
    for (const axis of axes) delete temporalGrains[axis];
    return { ...spec, temporalGrains };
  });
  const measured = measurePositions(specs);
  for (const axis of axes) if (measured[axis].length > 1) pinAxis(specs, measured[axis], axis);
  return specs;
}

/**
 * Pin shared coordinates on normalized copies only, retaining each prepared observation set.
 * A `faceted` layer also pins an axis only one leaf uses, so its panels keep one domain.
 */
export function sharePositions(prepared: PreparedChart[], independent?: Axis, faceted = false) {
  const specs = prepared.map((p) => p.chartSpec);
  shareColors(specs);
  const measured = measurePositions(specs, independent);
  const sources: DomainSources = {};
  if (independent) {
    sources.independent = { axis: independent, leaves: prepared };
    const domains = independentDomains(measured[independent], independent);
    domains?.forEach((domain, index) => {
      const spec = specs[index];
      const channel = spec.encoding[independent]!;
      specs[index] = {
        ...spec,
        encoding: {
          ...spec.encoding,
          [independent]: { ...channel, scale: { ...channel.scale, domain } },
        },
      };
    });
  }
  for (const axis of ['x', 'y'] as const) {
    if (measured[axis].length < (faceted ? 1 : 2) || axis === independent) continue;
    if (pinAxis(specs, measured[axis], axis)) sources[axis] = prepared;
  }
  // Clip against the final positions before fitting the magnitude scales.
  shareMagnitudes(specs, prepared[0].options);
  return { sources, leaves: prepared.map((p, i) => ({ ...p, chartSpec: specs[i] })) };
}
