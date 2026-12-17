/** Exercise the proposed default role without changing the shared theme. */
import {
  type ChartSpec,
  getLayoutStrategy,
  type MeasureTextFn,
  resolveTheme,
} from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { normalizeChartFamilySpec } from '../../compiler/normalize';
import { computeAxes } from '../axes';
import { createMeasureFn, resolveLayoutPlan } from '../plan';
import { computeScales } from '../scales';

const measure: MeasureTextFn = (text, size) => ({
  width: text.length * size * 0.65,
  height: size * 1.2,
});
function layout(horizontal: boolean, source: 'default' | 'host' | 'spec') {
  const category = { field: 'name', type: 'nominal' as const };
  const value = { field: 'total', type: 'quantitative' as const };
  const spec: ChartSpec = {
    mark: 'bar',
    encoding: horizontal ? { x: value, y: category } : { x: category, y: value },
    data: [
      'Contrôle de gestion',
      'Marketing',
      'Personal',
      'IT',
      'Atención',
      'Legal',
      'Compras',
    ].map((name, i) => ({ name, total: i + 1 })),
  };
  const normalized = normalizeChartFamilySpec(spec, []);
  const resolved = resolveTheme(
    source === 'spec' ? { fonts: { sizes: { axisTick: 13 } } } : undefined,
  );
  const theme = {
    ...resolved,
    fonts: { ...resolved.fonts, sizes: { ...resolved.fonts.sizes, axisTick: 13 } },
  };
  const options = {
    width: 360,
    height: 440,
    measureText: measure,
    hostTheme: source === 'host' ? { '--oc-axis-tick-size': 13 } : undefined,
  };
  const strategy = getLayoutStrategy('full');
  const plan = resolveLayoutPlan(
    normalized,
    normalized,
    options,
    theme,
    strategy,
    true,
    createMeasureFn(measure),
  );
  const area = plan.plotArea!;
  const scales = computeScales(normalized, area, normalized.data);
  const axes = computeAxes(scales, area, strategy, theme, measure, {
    data: normalized.data,
    encoding: normalized.encoding,
    totalWidth: options.width,
    markType: 'bar',
    xTickSize: plan.xTickSize,
    yTickSize: plan.yTickSize,
  });
  expect(axes.x!.extent).toBeCloseTo(plan.xAxisExtent);
  return horizontal ? axes.y! : axes.x!;
}

it('restores an ellipsized category with the smaller default while retaining publisher sizes', () => {
  for (const horizontal of [false, true]) {
    const automatic = layout(horizontal, 'default');
    expect(automatic.tickLabelStyle.fontSize).toBe(12);
    expect(automatic.ticks.map((t) => t.label)).toEqual([
      'Contrôle de gestion',
      'Marketing',
      'Personal',
      'IT',
      'Atención',
      'Legal',
      'Compras',
    ]);
    for (const source of ['spec', 'host'] as const) {
      const authored = layout(horizontal, source);
      expect(authored.tickLabelStyle.fontSize).toBe(13);
      expect(authored.ticks.map((t) => t.fullLabel ?? t.label)).toEqual(
        automatic.ticks.map((t) => t.label),
      );
    }
  }
});
