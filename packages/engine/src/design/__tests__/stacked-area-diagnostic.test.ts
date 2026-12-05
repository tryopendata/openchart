import type { ChartSpec, DesignDiagnostic, EncodingChannel } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart, compileLayer, diagnoseChart } from '../../index';

const dimensions = { width: 720, height: 440 };

function area(
  values: Record<string, (number | null)[]>,
  stack?: EncodingChannel['stack'],
): ChartSpec {
  return {
    mark: 'area',
    data: Object.entries(values).flatMap(([series, observations]) =>
      observations.map((value, x) => ({ x: String(x), series, value })),
    ),
    encoding: {
      x: { field: 'x', type: 'ordinal' },
      y: { field: 'value', type: 'quantitative', stack },
      color: { field: 'series', type: 'nominal' },
    },
  };
}

const warning: DesignDiagnostic = {
  code: 'area.stacked-flat',
  severity: 'warning',
  status: 'failed',
  origin: 'author',
  viewport: dimensions,
  path: '/encoding/y/stack',
  message:
    "Stacked areas hide small changes: no series moves more than 10% of the axis. Consider a line chart, or stack: 'normalize' if the total isn't the point.",
};

function callbacks(input: ChartSpec) {
  const reports: DesignDiagnostic[] = [];
  compileChart(input, { ...dimensions, onDiagnostic: (report) => reports.push(report) });
  return reports.filter((report) => report.code === warning.code);
}

describe('area.stacked-flat', () => {
  it('warns on the primary-energy feedback series', () => {
    // The feedback JSON is not checked in. Keep its exact energy observations here.
    const input = area(
      {
        Oil: [33.1, 33.4, 33.7, 33.7, 33.1, 31.4, 31.7, 31.8],
        'Natural Gas': [23.7, 23.9, 23.9, 24.1, 24.4, 24.7, 24.4, 23.8],
        Coal: [28.7, 27.7, 27.3, 27, 26.8, 26.2, 26.9, 26.5],
        Renewables: [9.9, 10.4, 10.7, 10.9, 11.5, 13.2, 12.8, 13.9],
        Nuclear: [4.6, 4.6, 4.4, 4.3, 4.2, 4.5, 4.2, 4],
      },
      'zero',
    );
    input.data = input.data.map((row) => ({ ...row, x: String(2015 + Number(row.x)) }));
    expect(callbacks(input)).toEqual([warning]);
  });

  it('warns on a flat default stack, including a constant series', () => {
    const input = area({ A: [60, 60, 60], B: [39, 40, 38] });
    const layout = compileChart(input, dimensions);
    expect(diagnoseChart(input, layout).filter((report) => report.code === warning.code)).toEqual([
      { ...warning, origin: 'default' },
    ]);
  });

  it.each(['normalize', 'center'] as const)('warns on a nearly flat %s stack', (stack) => {
    expect(callbacks(area({ A: [60, 62], B: [40, 38] }, stack))).toEqual([warning]);
  });

  it('uses the full signed axis extent for a stack with negative values', () => {
    expect(callbacks(area({ A: [-40, -31], B: [100, 91] }, 'zero'))).toEqual([warning]);
  });

  it('uses the resolved y-axis bounds when the author extends the domain', () => {
    const input = area({ A: [10, 40], B: [60, 60] }, 'zero');
    input.encoding.y = {
      ...input.encoding.y,
      field: 'value',
      type: 'quantitative',
      scale: { domain: [0, 500] },
    };
    expect(callbacks(input)).toEqual([warning]);
  });

  it('reports a flat stacked area alongside a primary line layer', () => {
    const input = area({ A: [60, 61], B: [39, 39] }, 'zero');
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      { layer: [{ ...input, mark: 'line' }, input] },
      {
        ...dimensions,
        onDiagnostic: (report) => reports.push(report),
      },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([
      { ...warning, path: '/layer/1/encoding/y/stack' },
    ]);
  });

  it('reports a primary stacked area once when it shares an axis with a line layer', () => {
    const input = area({ A: [60, 61], B: [39, 39] }, 'zero');
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      { layer: [input, { ...input, mark: 'line' }] },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([
      { ...warning, path: '/layer/0/encoding/y/stack' },
    ]);
  });

  it.each([
    'shared',
    'independent',
  ] as const)('reports an inherited stack once on %s y axes', (y) => {
    const input = area({ A: [60, 61], B: [39, 39] }, 'zero');
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      {
        data: input.data,
        encoding: input.encoding,
        layer: [{ mark: 'area' }, { mark: 'area' }],
        resolve: { scale: { y } },
        endpointLabels: false,
        legend: { show: false },
      },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([warning]);
  });

  it('reports a nested area at its authored path even when it is the only leaf', () => {
    const input = area({ A: [60, 61], B: [39, 39] }, 'zero');
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      { layer: [{ layer: [input] }] },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([
      { ...warning, path: '/layer/0/layer/0/encoding/y/stack' },
    ]);
    expect(callbacks(input)).toEqual([warning]);
  });

  it('does not diagnose flat line data as part of the primary stacked area', () => {
    const input = area({ A: [10, 40], B: [90, 60] }, 'zero');
    const line: ChartSpec = { ...area({ A: [60, 60], B: [40, 40] }), mark: 'line' };
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      { layer: [input, line] },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([]);
  });

  it.each([
    'shared',
    'independent',
  ] as const)('reports both flat stacked area layers on %s y axes without a legend', (y) => {
    const input = area({ A: [60, 61], B: [39, 39] }, 'zero');
    const reports: DesignDiagnostic[] = [];
    compileLayer(
      {
        layer: [input, input],
        resolve: { scale: { y } },
        legend: { show: false },
        endpointLabels: false,
      },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter((report) => report.code === warning.code)).toEqual([
      { ...warning, path: '/layer/0/encoding/y/stack' },
      { ...warning, path: '/layer/1/encoding/y/stack' },
    ]);
  });

  it('stays silent when one series moves 30% of the axis', () => {
    expect(callbacks(area({ A: [10, 40], B: [90, 60] }, 'zero'))).toEqual([]);
  });

  it('stays silent when hiding a series reveals a large change in the visible stack', () => {
    // B's missing observation causes a gap in the full stack, hiding A's peak.
    const input = area({ A: [20, 80, 20], B: [900, null, 900] }, 'zero');
    expect(callbacks(input)).toEqual([warning]);
    const reports: DesignDiagnostic[] = [];
    compileChart(
      { ...input, hiddenSeries: ['B'] },
      { ...dimensions, onDiagnostic: (report) => reports.push(report) },
    );
    expect(reports.filter(({ code }) => code === warning.code || code === 'data.missing')).toEqual([
      {
        code: 'data.missing',
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        viewport: dimensions,
        path: '/data',
        message:
          '1 observations have no value. Missing values are not zero; explain omissions or gaps in the methodology.',
      },
    ]);
  });

  it('still warns when the visible stack is flat after hiding a series', () => {
    const input = area({ A: [40, 41, 40], B: [400, 430, 400] }, 'zero');
    expect(callbacks(input)).toEqual([warning]);
    expect(callbacks({ ...input, hiddenSeries: ['B'] })).toEqual([warning]);
  });

  it('stays silent when a series spikes and returns to its first value', () => {
    expect(callbacks(area({ A: [10, 40, 10], B: [90, 60, 90] }, 'zero'))).toEqual([]);
  });

  it('stays silent when small increases add up to a large move in the total', () => {
    const values = Object.fromEntries(
      Array.from({ length: 8 }, (_, i) => [`Series ${i}`, [5, 12.5]]),
    );
    expect(callbacks(area(values, 'zero'))).toEqual([]);
  });

  it('stays silent at the 10% boundary', () => {
    expect(callbacks(area({ A: [40, 50], B: [60, 50] }, 'zero'))).toEqual([]);
  });

  it('stays silent on an overlap area, a non-area mark, and an area without a color field', () => {
    const values = { A: [60, 61], B: [39, 39] };
    const input = area(values, 'zero');
    const { x, y } = input.encoding;
    expect(callbacks(area(values, false))).toEqual([]);
    expect(callbacks({ ...input, mark: 'line' })).toEqual([]);
    expect(callbacks({ ...input, encoding: { x, y } })).toEqual([]);
  });

  it('stays silent on empty and all-missing stacks', () => {
    const input = area({ A: [60, 60], B: [40, 40] }, 'zero');
    input.transform = [{ filter: { field: 'series', equal: 'Absent' } }];
    expect(callbacks(input)).toEqual([]);
    expect(() => compileChart(area({}, 'zero'), dimensions)).toThrow(
      '/data: Spec error: "data" must be a non-empty array',
    );
    const missing = area({ A: [null, null], B: [40, 40] }, 'zero');
    missing.encoding.y = {
      field: 'value',
      type: 'quantitative',
      stack: 'zero',
      scale: { domain: [0, 100] },
    };
    expect(callbacks(missing)).toEqual([]);
  });
});
