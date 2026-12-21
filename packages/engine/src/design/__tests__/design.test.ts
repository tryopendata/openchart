import type {
  ChartSpec,
  DesignDiagnostic,
  LayerSpec,
  ReaderSelection,
} from '@opendata-ai/openchart-core';
import { broadsheet, essay, FLUID_SPRING, terminal, wire } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer } from '../../compile';
import { resolveAnimation } from '../../compiler/animation';
import { validateSpec } from '../../compiler/validate';
import { diagnoseChart } from '../diagnostics';
import {
  compareObservations,
  linkedEntityKeys,
  reconcileReaderSelection,
  resolveObservationIdentities,
} from '../identity';
import { applySpecPatch } from '../patch';
import { recommendCompositions } from '../recommend';

const spec: ChartSpec = {
  mark: 'bar',
  theme: { fonts: { sizes: { axisTick: 11 } } },
  data: [
    { id: 'a', category: 'Alpha', value: 10 },
    { id: 'b', category: 'Beta', value: 20 },
  ],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    x: { field: 'value', type: 'quantitative' },
    y: { field: 'category', type: 'nominal' },
  },
};
describe('design contracts', () => {
  it.each([
    'chart',
    'layer',
  ] as const)('keeps %s advice without a JSON fix for bigint data', (kind) => {
    const chart = { ...spec, data: [{ ...spec.data[0], sourceId: 42n }] };
    const reports: DesignDiagnostic[] = [];
    const options = {
      width: 680,
      height: 400,
      onDiagnostic: (d: DesignDiagnostic) => reports.push(d),
    };
    const layout =
      kind === 'chart'
        ? compileChart(chart, options)
        : compileLayer({ theme: spec.theme, layer: [chart] }, options);
    const expected = [
      {
        code: 'type.small-axis',
        severity: 'info',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        path: '/theme/fonts/sizes/axisTick',
        message: 'Axis labels are smaller than the 12px editorial target.',
      },
    ];
    expect(reports.filter((d) => d.code === 'type.small-axis')).toStrictEqual(expected);
    expect(chart.data[0].sourceId).toBe(42n);
  });

  it('refuses to apply a JSON suggestion to a document with bigint data', () => {
    const fix = diagnoseChart(spec, compileChart(spec, { width: 680, height: 400 })).find(
      (d) => d.code === 'type.small-axis',
    )!.fix!;
    const next = { ...spec, data: [{ ...spec.data[0], sourceId: 42n }] };
    expect(() => applySpecPatch(next, fix)).toThrow('stale');
    expect(next.theme?.fonts?.sizes?.axisTick).toBe(11);
    expect(() =>
      applySpecPatch(spec, {
        ...fix,
        changes: [{ op: 'set', path: '/data/0/value', value: 42n }],
      }),
    ).toThrow('non-JSON document');
    expect(spec.data[0].value).toBe(10);
  });
  it.each([
    'single leaf',
    'shared',
    'independent',
  ] as const)('reports the root axis theme once and fixes the authored layer document with %s', (mode) => {
    const authored: LayerSpec = {
      theme: { fonts: { sizes: { axisTick: 9 } } },
      layer: mode === 'single leaf' ? [spec] : [spec, spec],
      ...(mode === 'single leaf' ? {} : { resolve: { scale: { y: mode } } }),
    };
    const reports: DesignDiagnostic[] = [];
    const layout = compileLayer(authored, {
      width: 680,
      height: 400,
      onDiagnostic: (report) => reports.push(report),
    });
    const path = '/theme/fonts/sizes/axisTick';
    expect(reports.filter(({ code }) => code === 'type.small-axis')).toEqual([
      {
        code: 'type.small-axis',
        severity: 'info',
        status: 'failed',
        origin: 'author',
        viewport: layout.dimensions,
        path,
        message: 'Axis labels are smaller than the 12px editorial target.',
        fix: {
          label: 'Use 12px axis labels',
          precondition: JSON.stringify(authored),
          changes: [{ op: 'set', path, value: 12 }],
        },
      },
    ]);
    expect(
      applySpecPatch(authored, reports.find(({ code }) => code === 'type.small-axis')!.fix!).spec,
    ).toEqual({ ...authored, theme: { fonts: { sizes: { axisTick: 12 } } } });
  });
  it.each([
    { name: 'essay', theme: essay },
    { name: 'wire', theme: wire },
    { name: 'broadsheet', theme: broadsheet },
    { name: 'terminal', theme: terminal },
  ])('$name compiles without type.small-axis', ({ theme }) => {
    const diagnostics: ReturnType<typeof diagnoseChart> = [];
    const layout = compileChart(
      { ...spec, theme },
      {
        width: 600,
        height: 400,
        onDiagnostic: (item) => diagnostics.push(item),
      },
    );
    expect(diagnostics.filter((item) => item.code === 'type.small-axis')).toEqual([]);
    expect(layout.theme.fonts.sizes.axisTick).toBeGreaterThanOrEqual(12);
  });

  it('still diagnoses an authored 10px axis', () => {
    const authored: ChartSpec = { ...spec, theme: { fonts: { sizes: { axisTick: 10 } } } };
    const diagnostics: ReturnType<typeof diagnoseChart> = [];
    compileChart(authored, {
      width: 600,
      height: 400,
      onDiagnostic: (item) => diagnostics.push(item),
    });
    expect(diagnostics.filter((item) => item.code === 'type.small-axis')).toEqual([
      {
        code: 'type.small-axis',
        path: '/theme/fonts/sizes/axisTick',
        origin: 'author',
        status: 'failed',
        severity: 'info',
        viewport: { width: 600, height: 400 },
        message: 'Axis labels are smaller than the 12px editorial target.',
        fix: {
          label: 'Use 12px axis labels',
          precondition: JSON.stringify(authored),
          changes: [{ op: 'set', path: '/theme/fonts/sizes/axisTick', value: 12 }],
        },
      },
    ]);
  });

  describe.each([
    'chart',
    'layer',
  ] as const)('a %s fix targets the authored document across paint resolution', (kind) => {
    const viewport = { width: 600, height: 400 };
    const ramp: ChartSpec = {
      ...spec,
      encoding: {
        ...spec.encoding,
        color: {
          field: 'value',
          type: 'quantitative',
          scale: { range: ['#ffffff', 'var(--brand)'] },
        },
      },
    };
    const role: ChartSpec = {
      ...spec,
      theme: { ...spec.theme, colors: { text: 'var(--oc-text, #222222)' } },
    };
    const paint = (path: string): DesignDiagnostic => ({
      code: 'paint.unresolved',
      severity: 'warning',
      status: 'failed',
      origin: 'author',
      path: `${path}/encoding/color/scale/range/1`,
      message:
        `"var(--brand)" needs a browser to compute this color, so ${path}/encoding/color/scale/range ` +
        'falls back to its default. Use a concrete color, a fallback such as var(--brand, #1b7fa3), ' +
        'or a theme role such as var(--oc-text).',
      viewport,
    });
    it.each([
      { name: 'concrete paint', chart: spec, themed: false, fallback: false },
      { name: 'a ramp stop only a browser resolves', chart: ramp, themed: false, fallback: true },
      { name: 'a theme role with a fallback', chart: role, themed: true, fallback: false },
    ])('with $name', ({ chart, themed, fallback }) => {
      const { theme, ...leaf } = chart;
      const authored = kind === 'chart' ? chart : ({ theme, layer: [leaf] } as LayerSpec);
      const before = JSON.stringify(authored);
      const compile = (document: unknown) => {
        const reports: DesignDiagnostic[] = [];
        const options = { ...viewport, onDiagnostic: (d: DesignDiagnostic) => reports.push(d) };
        if (kind === 'chart') compileChart(document, options);
        else compileLayer(document as LayerSpec, options);
        return reports;
      };
      const contrast: DesignDiagnostic = {
        code: 'contrast.unknown-background',
        path: '/theme/colors/background',
        message:
          'Contrast cannot be verified against a transparent background. Supply the host surface color for a check.',
        origin: themed ? 'author' : 'default',
        status: 'uncheckable',
        severity: 'info',
        viewport,
      };
      const reports = compile(authored);
      const fix = {
        label: 'Use 12px axis labels',
        precondition: before,
        changes: [{ op: 'set', path: '/theme/fonts/sizes/axisTick', value: 12 }],
      };
      const unresolved = fallback ? [paint(kind === 'chart' ? '' : '/layer/0')] : [];
      expect(reports).toEqual([
        contrast,
        {
          code: 'type.small-axis',
          path: '/theme/fonts/sizes/axisTick',
          message: 'Axis labels are smaller than the 12px editorial target.',
          origin: 'author',
          status: 'failed',
          severity: 'info',
          viewport,
          fix,
        },
        ...unresolved,
      ]);

      const { spec: next, inverse } = applySpecPatch(authored, reports[1].fix!);
      expect(next).toEqual({
        ...authored,
        theme: { ...theme, fonts: { sizes: { axisTick: 12 } } },
      });
      expect(JSON.stringify(authored)).toBe(before);
      expect(compile(next)).toEqual([contrast, ...unresolved]);
      expect(() => applySpecPatch(next, reports[1].fix!)).toThrow(
        'This suggestion is stale. Review the current document again.',
      );
      expect(JSON.stringify(applySpecPatch(next, inverse).spec)).toBe(before);
    });
  });

  it('does not silently rebind ambiguous or unkeyed observations', () => {
    const ids = resolveObservationIdentities(
      [{ id: 1 }, { id: '1' }, { id: null }, { id: 'same' }, { id: 'same' }],
      'id',
    );
    expect(ids.map((id) => id.persistent)).toEqual([true, true, false, false, false]);
    expect(new Set(ids.map((id) => id.observation)).size).toBe(5);
  });
  it('judges the observation keys of a time spec within each period', () => {
    const rows = [2000, 2001].flatMap((year) =>
      ['North', 'South'].map((region, i) => ({ region, year, sales: 10 * (i + 1) + year - 2000 })),
    );
    const timed = (data: typeof rows | Array<Record<string, unknown>>, time = true) =>
      ({
        mark: 'point',
        data,
        encoding: {
          key: { field: 'region', type: 'nominal' },
          x: { field: 'year', type: 'quantitative' },
          y: { field: 'sales', type: 'quantitative' },
          ...(time ? { time: { field: 'year', type: 'temporal' } } : {}),
        },
      }) as ChartSpec;
    const layout = compileChart(timed(rows, false), { width: 600, height: 400 });
    const viewport = { width: 600, height: 400 };
    const contrast: DesignDiagnostic = {
      code: 'contrast.unknown-background',
      path: '/theme/colors/background',
      message:
        'Contrast cannot be verified against a transparent background. Supply the host surface color for a check.',
      origin: 'default',
      status: 'uncheckable',
      severity: 'info',
      viewport,
    };
    const invalidKey: DesignDiagnostic = {
      code: 'identity.invalid-key',
      path: '/encoding/key',
      message:
        'Observation keys must be present and unique. Ambiguous selections cannot persist across revisions.',
      origin: 'author',
      status: 'failed',
      severity: 'error',
      viewport,
    };
    // Each region once per year.
    expect(diagnoseChart(timed(rows), layout)).toEqual([contrast]);
    // The same rows without time: every region appears twice.
    expect(diagnoseChart(timed(rows, false), layout)).toEqual([invalidKey, contrast]);
    // A region twice within one year, or a row without a region.
    expect(diagnoseChart(timed([...rows, { ...rows[3], sales: 1 }]), layout)).toEqual([
      invalidKey,
      contrast,
    ]);
    expect(diagnoseChart(timed([...rows, { ...rows[3], region: null }]), layout)).toEqual([
      invalidKey,
      contrast,
    ]);
  });
  it('preserves pinned identity through sorting/filtering and announces deletion', () => {
    const id = resolveObservationIdentities(spec.data, 'id')[0];
    const state: ReaderSelection = {
      preview: null,
      pinned: [{ ...id, datum: spec.data[0], state: 'visible' }],
      announcement: '',
    };
    expect(reconcileReaderSelection(state, [...spec.data].reverse(), 'id').pinned[0].datum).toEqual(
      spec.data[0],
    );
    expect(
      reconcileReaderSelection(state, spec.data, 'id', undefined, new Set()).pinned[0].state,
    ).toBe('filtered');
    expect(reconcileReaderSelection(state, spec.data.slice(1), 'id').announcement).toContain(
      'removed',
    );
    expect(reconcileReaderSelection(state, spec.data).pinned).toEqual([]);
  });
  it('compares compatible supplied measures and distinguishes percentage points', () => {
    const percent = { measure: 'share', unit: '%', representation: 'percent' as const };
    expect(compareObservations(20, 25, percent, percent)).toEqual({
      absolute: 5,
      relative: 0.25,
      unit: 'percentage points',
    });
    expect(compareObservations(0, 25, percent, percent)?.relative).toBeUndefined();
    expect(compareObservations(20, 25, percent, { ...percent, unit: 'USD' })).toBeNull();
    expect(compareObservations(20, 25, {}, {})).toBeNull();
  });
  it('requires declared aggregate expansion and matching dataset', () => {
    const source = {
      dataset: 'energy',
      entityField: 'group',
      kind: 'group' as const,
      transform: 'sum',
    };
    const target = { dataset: 'energy', entityField: 'id', kind: 'row' as const };
    expect(linkedEntityKeys({ group: 'A' }, source, target)).toEqual([]);
    expect(
      linkedEntityKeys({ group: 'A' }, { ...source, groupMembers: { A: ['x'] } }, target),
    ).toEqual(['string:x']);
    expect(linkedEntityKeys({ group: 'A' }, source, { ...target, dataset: 'other' })).toEqual([]);
    for (const group of ['toString', 'constructor', '__proto__']) {
      expect(linkedEntityKeys({ group }, { ...source, groupMembers: {} }, target)).toEqual([]);
      expect(
        linkedEntityKeys({ group }, { ...source, groupMembers: { [group]: ['member'] } }, target),
      ).toEqual(['string:member']);
    }
  });
  it('makes fixes reversible and refuses stale or unsafe paths', () => {
    const layout = compileChart(spec, { width: 600, height: 400 });
    const patch = diagnoseChart(spec, layout).find((item) => item.fix)!.fix!;
    expect(patch.changes).toEqual([{ op: 'set', path: '/theme/fonts/sizes/axisTick', value: 12 }]);
    const { spec: next, inverse } = applySpecPatch(spec, patch);
    expect(next.theme?.fonts?.sizes?.axisTick).toBe(12);
    expect(spec.theme?.fonts?.sizes?.axisTick).toBe(11);
    expect(() => applySpecPatch(next, patch)).toThrow('stale');
    expect(applySpecPatch(next, inverse).spec).toEqual(spec);
    expect(() => applySpecPatch(spec, inverse)).toThrow('stale');
    expect(() =>
      applySpecPatch(spec, {
        ...patch,
        changes: [{ op: 'add', path: '/__proto__/polluted', value: true }],
      }),
    ).toThrow('Unsafe');
  });
  it('creates missing theme containers with add and removes them on undo', () => {
    const bare: ChartSpec = { ...spec };
    delete bare.theme;
    // A host theme can shrink axis text without the spec authoring any theme.
    const layout = compileChart(bare, {
      width: 600,
      height: 400,
      theme: { fonts: { sizes: { axisTick: 10 } } },
    });
    const patch = diagnoseChart(bare, layout).find((item) => item.fix)!.fix!;
    expect(patch.changes).toEqual([{ op: 'add', path: '/theme/fonts/sizes/axisTick', value: 12 }]);
    const { spec: next, inverse } = applySpecPatch(bare, patch);
    expect(next.theme).toEqual({ fonts: { sizes: { axisTick: 12 } } });
    expect(applySpecPatch(next, inverse).spec).toEqual(bare);
    expect(() =>
      applySpecPatch(bare, { ...patch, changes: [{ ...patch.changes[0], op: 'set' }] }),
    ).toThrow('Intermediate container is missing');
  });
  it('distinguishes uncheckable contrast and emits compiler diagnostics', () => {
    const codes: string[] = [];
    const layout = compileChart(spec, {
      width: 600,
      height: 400,
      onDiagnostic: (item) => codes.push(item.code),
    });
    expect(codes).toContain('contrast.unknown-background');
    expect(
      diagnoseChart(spec, layout).find((item) => item.code === 'contrast.unknown-background')
        ?.status,
    ).toBe('uncheckable');
  });
  it('diagnoses expanded and transformed data without losing the authored patch precondition', () => {
    const authored = {
      ...spec,
      data: { values: spec.data },
      transform: [{ calculate: { op: '*', field: 'value', value: 2 }, as: 'doubled' }],
      encoding: { ...spec.encoding, x: { field: 'doubled', type: 'quantitative' } },
    };
    const diagnostics: ReturnType<typeof diagnoseChart> = [];
    expect(() =>
      compileChart(authored, {
        width: 600,
        height: 400,
        onDiagnostic: (item) => diagnostics.push(item),
      }),
    ).not.toThrow();
    expect(diagnostics.some((item) => item.code === 'data.missing')).toBe(false);
    const patch = diagnostics.find((item) => item.fix)!.fix!;
    expect(patch.precondition).toBe(JSON.stringify(authored));
  });
  it('diagnoses the active breakpoint encoding against transformed rows', () => {
    const authored = {
      ...spec,
      transform: [
        {
          aggregate: [
            { op: 'sum', field: 'value', as: 'total' },
            { op: 'max', field: 'value', as: 'value' },
          ],
          groupby: ['category'],
        },
      ],
      encoding: {
        x: { field: 'value', type: 'quantitative' },
        y: { field: 'category', type: 'nominal' },
      },
      overrides: {
        compact: { encoding: { x: { field: 'total', type: 'quantitative' } } },
      },
    };
    const diagnostics: ReturnType<typeof diagnoseChart> = [];
    const layout = compileChart(authored, {
      width: 360,
      height: 400,
      onDiagnostic: (item) => diagnostics.push(item),
    });
    expect(layout.marks.filter((mark) => mark.type === 'rect')).toHaveLength(2);
    expect(diagnostics.filter((item) => item.code === 'data.missing')).toEqual([]);
    const patch = diagnostics.find((item) => item.fix)!.fix!;
    expect(patch.precondition).toBe(JSON.stringify(authored));
  });
  it('requests explicit roles/aggregation and preserves source order', () => {
    expect(recommendCompositions(spec.data, 'comparison', {}).missingRoles).toEqual([
      'measure',
      'category',
    ]);
    const result = recommendCompositions(spec.data, 'comparison', {
      measure: 'value',
      category: 'category',
    });
    expect(result.recommendations[0].spec).toMatchObject({ data: spec.data });
    expect(result.recommendations).toHaveLength(2);
    expect(result.recommendations.every((item) => item.tradeoff.length > 0)).toBe(true);
    expect(
      recommendCompositions([...spec.data, spec.data[0]], 'composition', {
        measure: 'value',
        category: 'category',
      }).missingRoles,
    ).toContain('aggregation or a unique category');
  });
  it('resolves phase overrides without silently mixing motion modes', () => {
    expect(resolveAnimation('fluid')?.update?.spring).toEqual(FLUID_SPRING);
    expect(
      resolveAnimation({ preset: 'fluid', update: { duration: 200 } })?.update?.spring,
    ).toBeUndefined();
    expect(
      validateSpec({ ...spec, animation: { update: { spring: {}, duration: 300 } } }).valid,
    ).toBe(false);
    expect(resolveAnimation(false)).toBeUndefined();
    expect(resolveAnimation(undefined)).toEqual(resolveAnimation(true));
  });
  it('compiles optional undefined spring settings while rejecting unknown settings', () => {
    const authored: ChartSpec = {
      ...spec,
      animation: { enter: { spring: { stiffness: undefined, damping: undefined } } },
    };
    expect(validateSpec(authored).valid).toBe(true);
    const layout = compileChart(authored, { width: 600, height: 400 });
    const defaults = compileChart(
      { ...spec, animation: { enter: { spring: {} } } },
      { width: 600, height: 400 },
    );
    expect(layout.animation?.enter?.duration).toBe(defaults.animation?.enter?.duration);
    expect(layout.marks).toEqual(defaults.marks);
    expect(
      validateSpec({ ...spec, animation: { enter: { spring: { typo: undefined } } } }).valid,
    ).toBe(false);
  });
});
