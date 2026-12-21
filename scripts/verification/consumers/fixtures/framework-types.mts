/**
 * A browser app's type imports from every adapter and the optional vanilla
 * subpaths, checked as a Vite-style project (bundler resolution, DOM lib).
 * The RejectedInputs rows fail if a type they guard degrades to `any`, which
 * is what a dangling packed declaration turns into.
 */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import type { ChartProps as ReactChartProps, ChartSpec as ReactChartSpec } from '@opendata-ai/openchart-react';
import { Chart as ReactChart } from '@opendata-ai/openchart-react';
import { createGraph3D } from '@opendata-ai/openchart-react/graph-3d';
import { Chart as SvelteChart } from '@opendata-ai/openchart-svelte';
import type { GIFExportOptions } from '@opendata-ai/openchart-vanilla/gif';
import type { StaticPNGOptions } from '@opendata-ai/openchart-vanilla/static-png';
import type { ChartProps as VueChartProps } from '@opendata-ai/openchart-vue';
import { Chart as VueChart } from '@opendata-ai/openchart-vue';
import { createElement } from 'react';
import type { ComponentProps } from 'svelte';
import { h } from 'vue';

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
type Assert<T extends true> = T;

// Adapters re-export core's types, so one spec type flows through every package.
export type SharedSpec = Assert<Same<ReactChartSpec, ChartSpec>>;

const spec: ChartSpec = {
  mark: 'bar',
  data: [{ region: 'North', value: 1 }],
  encoding: { x: { field: 'region', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
};

export const rendered = [
  createElement(ReactChart, { spec } satisfies ReactChartProps),
  h(VueChart, { spec } satisfies VueChartProps),
  { spec } satisfies ComponentProps<typeof SvelteChart>,
];

// Each row holds only while the type is real: `any` accepts every value, so a
// declaration that degrades to `any` turns its row false and fails the check.
type IsAny<T> = 0 extends 1 & T ? true : false;
type Rejects<Target, Value> = IsAny<Target> extends true ? false : [Value] extends [Target] ? false : true;

export type RejectedInputs = [
  Assert<Rejects<ReactChartProps, {}>>,
  Assert<Rejects<VueChartProps, { spec: 42 }>>,
  Assert<Rejects<ComponentProps<typeof SvelteChart>, {}>>,
  Assert<Rejects<StaticPNGOptions, { width: 300; height: 200 }>>,
  Assert<Rejects<GIFExportOptions, { fps: 'fast' }>>,
  Assert<Rejects<Parameters<typeof createGraph3D>, []>>,
];

// A layer can supply both required fields to grandchildren in every framework.
const rows = [
  { region: 'East', orders: 2 },
  { region: 'West', orders: 3 },
];
const inherited = {
  data: { values: rows },
  encoding: { x: { field: 'region', type: 'ordinal' }, y: { field: 'orders' } },
  layer: [{ mark: 'line' }, { layer: [{ mark: 'point' }] }],
} satisfies import('@opendata-ai/openchart-core').LayerInput<(typeof rows)[number]>;

export const authored = [
  createElement(ReactChart, { spec: inherited } satisfies ReactChartProps),
  h(VueChart, { spec: inherited } satisfies VueChartProps),
  { spec: inherited } satisfies ComponentProps<typeof SvelteChart>,
];
