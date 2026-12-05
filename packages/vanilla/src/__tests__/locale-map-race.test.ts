import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { buildGeoReaderIndex, compileGeoMap } from '@opendata-ai/openchart-engine';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';

vi.mock('three', async () => await import('../graph-3d/__tests__/three-fake'));
vi.mock('three-spritetext', async () => await import('../graph-3d/__tests__/spritetext-fake'));
vi.mock('3d-force-graph', async () => {
  const mod = await import('../graph-3d/__tests__/force-graph-fake');
  return { default: mod.FakeForceGraph3D };
});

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
  expect(texts).toEqual([
    'OpenChart',
    '0,0',
    '500,0',
    '1.000,0',
    '1.500,0',
    '2.000,0',
    'März',
    '',
    'A',
    '2.345,6',
    'März',
  ]);
  expect(doc.querySelector('svg > .oc-graphic')?.getAttribute('aria-label')).toBe(
    'Race chart (March)',
  );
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
  expect(texts).toEqual([
    'OpenChart',
    '0,0',
    '500,0',
    '1.000,0',
    '1.500,0',
    '2.000,0',
    'März',
    '',
    'A',
    '2.345,6',
  ]);
  instance.destroy();
});

it('formats all distribution range labels in the map color key', () => {
  const labels = (locale?: string) => {
    const spec = { ...map, locale, colorKey: { distribution: true } };
    const layout = compileGeoMap(spec, { width: 680, height: 400 });
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    renderStaticGeoColorKeys(svg, layout);
    return [...svg.querySelectorAll('rect title')].map((node) => node.textContent);
  };
  const english = ['−∞ to 1234.5: 0 regions', '1234.5 to ∞: 1 regions'];
  expect(labels()).toEqual(english);
  expect(labels('en-US')).toEqual(english);
  expect(labels('de-DE')).toEqual(['−∞ to 1234,5: 0 regions', '1234,5 to ∞: 1 regions']);
});

it('keeps map playback focus and refreshes its period and tooltip after locale changes', () => {
  const spec = {
    ...map,
    data: [
      { id: 'a', date: '2024-03-01', value: 1234.5 },
      { id: 'a', date: '2024-04-01', value: 2345.6 },
    ],
    encoding: { ...map.encoding, time: { field: 'date', type: 'temporal', format: '%B' } },
    playback: { autoplay: false },
  } satisfies GeoMapSpec;
  const container = createContainer();
  const instance = createGeoMap(container, spec, { autoResize: false });
  if (!instance.playback) throw new Error('Expected playback');
  instance.playback.seek(0);
  const slider = container.querySelector('input[type=range]');
  if (!(slider instanceof HTMLInputElement)) throw new Error('Expected slider');
  slider.focus();
  instance.setTheme({ theme: { locale: 'de-DE' } });
  const nextSlider = container.querySelector('input[type=range]');
  expect(document.activeElement).toBe(nextSlider);
  expect(container.querySelector('.oc-playback-readout')?.textContent).toBe('März');
  container
    .querySelector('[data-key="a"]')
    ?.dispatchEvent(new MouseEvent('mouseenter', { clientX: 10, clientY: 10 }));
  expect([
    container.querySelector('.oc-tooltip-title')?.textContent,
    ...[...container.querySelectorAll('.oc-tooltip-value')].map((node) => node.textContent),
  ]).toEqual(['a, März', '1.234,5']);
  instance.setTheme({ theme: { locale: 'en-US' } });
  expect(document.activeElement).toBe(container.querySelector('input[type=range]'));
  expect(container.querySelector('.oc-playback-readout')?.textContent).toBe('March');
  container
    .querySelector('[data-key="a"]')
    ?.dispatchEvent(new MouseEvent('mouseenter', { clientX: 10, clientY: 10 }));
  expect([
    container.querySelector('.oc-tooltip-title')?.textContent,
    ...[...container.querySelectorAll('.oc-tooltip-value')].map((node) => node.textContent),
  ]).toEqual(['a, March', '1,234.5']);
  const outside = document.createElement('div');
  outside.className = 'oc-playback-controls';
  const otherButton = document.createElement('button');
  outside.append(otherButton);
  document.body.append(outside);
  otherButton.focus();
  instance.setTheme({ theme: { locale: 'de-DE' } });
  expect(document.activeElement).toBe(otherButton);
  instance.destroy();
});

it.each([2, 3])('uses the compiled locale for %i-dimensional graph counts', async (dimensions) => {
  const { installFrameClock } = await import('../__test-fixtures__/graph-frame-clock');
  const clock = installFrameClock();
  onTestFinished(() => clock.restore());
  const { createGraph } = await import('../graph-mount');
  const { createGraph3D } = await import('../graph-3d/index');
  const nodes = [
    ...Array.from({ length: 1001 }, (_, i) => ({ id: `n${i}`, kind: 'group' })),
    { id: 'other', kind: 'other' },
  ];
  const base = {
    type: 'graph',
    nodes,
    edges: [],
    encoding: { nodeColor: { field: 'kind', type: 'nominal' } },
    animation: false,
  } satisfies import('@opendata-ai/openchart-core').GraphSpec;
  {
    const container = createContainer();
    const graph =
      dimensions === 2
        ? createGraph(container, base, { theme: { locale: 'de-DE' }, autoResize: false })
        : createGraph3D(
            container,
            { ...base, dimensions: 3 },
            { theme: { locale: 'de-DE' }, autoResize: false },
          );
    onTestFinished(() => graph.destroy());
    const counts = () =>
      [...container.querySelectorAll('.oc-graph-legend-count')].map((el) => el.textContent);
    expect(counts()).toEqual(['1.001', '1']);
    graph.update({ ...base, dimensions: dimensions === 2 ? 2 : 3, locale: 'en-US' });
    expect(counts()).toEqual(['1,001', '1']);
    graph.destroy();
  }
});

it('keeps comparison precision while localizing absolute and relative values', async () => {
  const { createGeoReader } = await import('../map-reader');
  const features = {
    type: 'Topology',
    objects: {
      regions: {
        type: 'GeometryCollection',
        geometries: [
          { type: 'Polygon', id: 'a', arcs: [[0]] },
          { type: 'Polygon', id: 'b', arcs: [[1]] },
        ],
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
      [
        [15, 0],
        [10, 0],
        [0, 10],
        [-10, 0],
        [0, -10],
      ],
    ],
  };
  const spec = {
    ...map,
    geo: { ...map.geo, features },
    fields: { value: { measure: 'value', unit: 'items', representation: 'number' } },
    data: [
      { id: 'a', value: 1000.25 },
      { id: 'b', value: 2000.5 },
    ],
  } satisfies GeoMapSpec;
  const container = createContainer();
  const panel = document.createElement('div');
  document.body.append(panel);
  const instance = createGeoMap(container, spec, { autoResize: false, theme: { locale: 'de-DE' } });
  const reader = createGeoReader(container, instance, spec, () => {}, {
    panel: { container: panel },
    comparison: 'relative',
  });
  for (const record of buildGeoReaderIndex(spec, instance.layout).records)
    reader.pin(record.observation.entity);
  expect(
    [...panel.querySelectorAll('.oc-reader-comparison')].map((node) => node.textContent),
  ).toEqual(['B − A 1000,25 items (100,0%)']);
  instance.setTheme({ theme: { locale: 'en-US' } });
  reader.update(spec);
  expect(
    [...panel.querySelectorAll('.oc-reader-comparison')].map((node) => node.textContent),
  ).toEqual(['B − A 1000.25 items (100.0%)']);
  reader.destroy();
  instance.destroy();
});

it('keeps the previous race model if the new locale layout fails', async () => {
  const { createRace } = await import('../race-mount');
  const container = createContainer();
  const spec = {
    type: 'race',
    mark: 'bar',
    animation: false,
    theme: { fonts: { family: 'Arial' } },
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
  } satisfies import('@opendata-ai/openchart-core').RaceSpec;
  const instance = createRace(container, spec, { autoResize: false });
  const original = window.getComputedStyle.bind(window);
  let calls = 0;
  const spy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudo) => {
    calls++;
    if (calls === 1) throw new Error('layout failed');
    return original(element, pseudo);
  });
  expect(() =>
    instance.setTheme({ theme: { locale: 'de-DE', fonts: { family: 'Arial' } } }),
  ).toThrow('layout failed');
  spy.mockRestore();
  instance.resize();
  instance.seek(0);
  expect([...container.querySelectorAll('svg text')].map((node) => node.textContent)).toEqual([
    'OpenChart',
    '0.0',
    '100.0',
    '200.0',
    '300.0',
    '400.0',
    '500.0',
    '600.0',
    '700.0',
    '800.0',
    '900.0',
    '1,000.0',
    '',
    '1,200.0',
    'February',
    '',
    'A',
    '1,234.5',
  ]);
  instance.destroy();
});

it('retains a theme locale through race updates and switches back with controls and table', async () => {
  const { createRace } = await import('../race-mount');
  const container = createContainer();
  const spec = {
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
  } satisfies import('@opendata-ai/openchart-core').RaceSpec;
  const instance = createRace(container, spec, { autoResize: false });
  instance.seek(1);
  instance.setTheme({ theme: { locale: 'de-DE' } });
  instance.update({
    ...spec,
    data: [
      { date: '2024-02-01', name: 'A', value: 1234.5 },
      { date: '2024-03-01', name: 'A', value: 3456.7 },
    ],
  });
  const rows = () =>
    [...container.querySelectorAll('table tr')].map((row) =>
      [...row.querySelectorAll('th,td')].map((cell) => cell.textContent),
    );
  expect([container.querySelector('.oc-race-readout')?.textContent, rows()]).toEqual([
    'März',
    [
      ['Period', 'Rank 1'],
      ['Februar', 'A (1.234,5)'],
      ['März', 'A (3.456,7)'],
    ],
  ]);
  instance.setTheme({ theme: { locale: 'en-US' } });
  expect([container.querySelector('.oc-race-readout')?.textContent, rows()]).toEqual([
    'March',
    [
      ['Period', 'Rank 1'],
      ['February', 'A (1,234.5)'],
      ['March', 'A (3,456.7)'],
    ],
  ]);
  instance.destroy();
});

it('forwards unsupported race theme locale warnings during setTheme', async () => {
  const { createRace } = await import('../race-mount');
  const container = createContainer();
  const warnings: string[] = [];
  const instance = createRace(
    container,
    {
      type: 'race',
      mark: 'bar',
      animation: false,
      data: [
        { time: 2020, name: 'A', value: 1 },
        { time: 2021, name: 'A', value: 2 },
      ],
      encoding: {
        time: { field: 'time', type: 'ordinal' },
        key: { field: 'name' },
        value: { field: 'value' },
      },
      race: { top: 1, autoplay: false },
    },
    { autoResize: false, onWarn: (warning) => warnings.push(warning) },
  );
  instance.setTheme({ theme: { locale: 'xx-XX' } });
  expect(warnings).toEqual([
    'locale "xx-XX" is not supported; using en-US. Supported: en-US, en-GB, de-DE, fr-FR, es-ES, pt-BR, pt-PT, it-IT, nl-NL',
  ]);
  instance.destroy();
});
