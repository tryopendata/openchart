import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { buildGeoReaderIndex, compileGeoMap } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderActiveGeoColorKeys, renderStaticGeoColorKeys } from '../map-color-key';
import { createGeoMap } from '../map-mount';
import { renderRaceStaticSVG } from '../static';

const map = {
  type: 'map',
  geo: {
    projection: 'identity',
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'a', arcs: [[0]] }],
        },
      },
      arcs: [
        [
          [0, 0],
          [10, 0],
          [0, 10],
          [-10, 0],
          [0, -10],
        ],
      ],
    },
  },
  data: [{ id: 'a', value: 1234.5 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: {
      field: 'value',
      type: 'quantitative',
      format: ',.1f',
      scale: { type: 'threshold', domain: [1234.5] },
    },
  },
  animation: false,
} satisfies GeoMapSpec;

afterEach(() => {
  document.body.innerHTML = '';
});

it('reformats the map legend when setTheme changes locale', () => {
  const container = createContainer();
  const instance = createGeoMap(container, map, { autoResize: false });
  expect(instance.layout.continuousLegend?.ticks.map((tick) => tick.label)).toEqual(['1,234.5']);
  instance.setTheme({ theme: { locale: 'de-DE' } });
  expect(instance.layout.continuousLegend?.ticks.map((tick) => tick.label)).toEqual(['1.234,5']);
  instance.destroy();
});

it('renders the final race frame in the export theme locale', () => {
  const svg = renderRaceStaticSVG(
    {
      type: 'race',
      mark: 'bar',
      data: [
        { date: '2024-02-01', name: 'A', value: 1234.5 },
        { date: '2024-03-01', name: 'A', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
      race: { top: 1 },
    },
    { width: 680, height: 400, theme: { locale: 'de-DE' } },
  );
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  const texts = [...doc.querySelectorAll('text')].map((text) => text.textContent);
  expect(texts.filter((text) => text === '2.345,6')).toEqual(['2.345,6']);
  expect(texts.filter((text) => text === 'März')).toEqual(['März', 'März']);
});

it('formats the active color-key marker and its range description', () => {
  const spec = { ...map, locale: 'de-DE', colorKey: { activeValue: true } };
  const layout = compileGeoMap(spec, { width: 680, height: 400 });
  const index = buildGeoReaderIndex(spec, layout);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  renderActiveGeoColorKeys(svg, layout, index, {
    preview: index.records[0].observation,
    pinned: [],
  });
  expect([...svg.querySelectorAll('[data-geo-active-value]')].map((el) => el.textContent)).toEqual([
    'A: 1.234,51.234,5; marker identifies the range containing this value',
  ]);
});

it('updates the race locale without moving the playhead', async () => {
  const { createRace } = await import('../race-mount');
  const container = createContainer();
  const instance = createRace(
    container,
    {
      type: 'race',
      mark: 'bar',
      animation: false,
      data: [
        { date: '2024-02-01', name: 'A', value: 1234.5 },
        { date: '2024-03-01', name: 'A', value: 2345.6 },
      ],
      encoding: {
        time: { field: 'date', type: 'temporal', format: '%B' },
        key: { field: 'name' },
        value: { field: 'value', format: ',.1f' },
      },
      race: { top: 1, autoplay: false },
    },
    { autoResize: false },
  );
  instance.seek(1);
  const before = instance.getState().t;
  instance.setTheme({ theme: { locale: 'de-DE' } });
  expect(instance.getState().t).toBe(before);
  const texts = [...container.querySelectorAll('svg text')].map((text) => text.textContent);
  expect(texts.filter((text) => text === 'März')).toEqual(['März']);
  expect(texts.filter((text) => text === '2.345,6')).toEqual(['2.345,6']);
  instance.destroy();
});

it('formats all distribution range labels in the map color key', () => {
  const spec = { ...map, locale: 'de-DE', colorKey: { distribution: true } };
  const layout = compileGeoMap(spec, { width: 680, height: 400 });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  renderStaticGeoColorKeys(svg, layout);
  expect([...svg.querySelectorAll('rect title')].map((node) => node.textContent)).toEqual([
    '−∞ to 1.234,5: 0 regions',
    '1.234,5 to ∞: 1 regions',
  ]);
});
