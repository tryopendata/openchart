import {
  broadsheet,
  clarity,
  essay,
  type TableSpec,
  type ThemeConfig,
  terminal,
  wire,
} from '@opendata-ai/openchart-core';
import type { StaticSpec } from '../../static';
import { geoLabelSpec } from '../geo-label-spec';
import { barSpec, lineSpec } from '../specs';

export const width = 640;
export const height = 420;
export const family = 'Inter Fixture';
export const strings = [
  'AVATAR Toffee office',
  'Monthly observations',
  '1,234.56 −78%',
  'Été, Straße, café',
  'Hello Ω world',
];
export const themes: Record<string, ThemeConfig> = {
  default: {},
  essay,
  wire,
  broadsheet,
  terminal,
  clarity,
};
export const mixedStrings = ['Office مرحبا 123', 'مرحبا Office 123', 'AVATAR (الإيرادات) 45'];
const table: TableSpec = {
  type: 'table',
  animation: false,
  watermark: false,
  chrome: { title: 'Regional observations', source: 'Survey' },
  data: [
    { region: 'North', value: 120 },
    { region: 'South', value: 85 },
  ],
  columns: [
    { key: 'region', label: 'Region' },
    { key: 'value', label: 'Value', format: ',.0f', bar: {} },
  ],
};
export const fixtures: Record<string, StaticSpec> = {
  line: { ...lineSpec, animation: false, watermark: false },
  bar: { ...barSpec, animation: false, watermark: false },
  table,
  map: { ...geoLabelSpec, watermark: false, chrome: { title: 'Regional map', source: 'Survey' } },
  rich: {
    ...lineSpec,
    animation: false,
    watermark: false,
    chrome: {
      title: 'Monthly observations\nA second title line',
      subtitle: 'US and UK',
      source: 'Survey',
    },
    annotations: [
      {
        type: 'text',
        x: '2020-07-01',
        y: 25,
        text: '**Growth** across\ntwo regions',
        subtitle: 'Measured annually',
      },
    ],
  },
  ...Object.fromEntries(
    Object.entries(themes).map(([name, theme]) => [
      `theme-${name}`,
      {
        ...lineSpec,
        animation: false,
        watermark: false,
        theme: { ...theme, fonts: { ...theme.fonts, family } },
        chrome: {
          eyebrow: 'Research',
          title: 'Monthly observations',
          subtitle: 'US and UK over time',
          source: 'Survey',
        },
        metrics: [{ label: 'Rate', value: '85%', delta: '+2%', secondary: 'n=40' }],
      },
    ]),
  ),
  'mixed-script': {
    mark: { type: 'text', fontSize: 32 },
    display: 'sparkline',
    watermark: false,
    theme: { fonts: { family: 'Noto Fixture' } },
    data: mixedStrings.flatMap((label, i) => [
      { x: 0.5, y: i, label },
      { x: 0.5, y: i + 3, label },
    ]),
    encoding: {
      x: { field: 'x', type: 'quantitative', scale: { domain: [0, 1] } },
      y: { field: 'y', type: 'quantitative', scale: { domain: [-0.5, 5.5] } },
      text: { field: 'label', type: 'nominal' },
    },
  },
  families: {
    ...lineSpec,
    animation: false,
    watermark: false,
    theme: { fonts: { family }, chrome: { title: { fontFamily: 'Distinctive', fontWeight: 400 } } },
    chrome: {
      title: 'Office observations with a distinct title face',
      subtitle: 'A body subtitle that stays in Inter',
      source: 'Survey',
    },
  },
  typography: {
    ...barSpec,
    mark: 'bar',
    animation: false,
    watermark: false,
    frame: { left: 200 },
    theme: { chrome: { title: { fontFamily: 'SerifFixture', fontSize: 32, fontWeight: 400 } } },
    data: [
      { category: 'North   America', value: 10, detail: 'Office café' },
      {
        category: 'A very long category name that must truncate in the available space',
        value: 30,
        detail: 'ffi 123',
      },
      { category: 'South\tAmerica', value: 20, detail: 'Third row' },
    ],
    encoding: {
      x: { field: 'value', type: 'quantitative' },
      y: { field: 'category', type: 'nominal', axis: { labelField: 'detail' } },
    },
    chrome: {
      title: 'office ffi e\u0301 café observations',
      subtitle: 'Collapsed   whitespace and truncated labels',
    },
  },
};
