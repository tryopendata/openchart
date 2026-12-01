import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap } from '../map-mount';
import { createChart } from '../mount';

const chart = {
  mark: 'bar' as const,
  data: [{ x: 'A', y: 2 }],
  chrome: { title: 'Title' },
  encoding: {
    x: { field: 'x', type: 'nominal' as const },
    y: { field: 'y', type: 'quantitative' as const },
  },
};
const map = {
  type: 'map' as const,
  geo: {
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
          [10, 10],
          [0, 10],
          [0, 0],
        ],
      ],
    },
    projection: 'identity' as const,
  },
  data: [{ id: 'a', value: 2 }],
  encoding: {
    key: { field: 'id', type: 'nominal' as const },
    color: { field: 'value', type: 'quantitative' as const },
  },
};
afterEach(() => {
  document.body.innerHTML = '';
});

describe('named continuous theme ramps', () => {
  const theme = {
    colors: {
      sequential: {
        blue: [
          { light: '#123456', dark: '#654321' },
          { light: '#abcdef', dark: '#fedcba' },
        ],
      },
    },
  };
  it.each([
    'off',
    'force',
  ] as const)('uses blue theme stops for chart and map in %s mode', (darkMode) => {
    const expected =
      darkMode === 'force'
        ? ['rgb(101, 67, 33)', 'rgb(254, 220, 186)']
        : ['rgb(18, 52, 86)', 'rgb(171, 205, 239)'];
    const chartSpec = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'blue', domain: [0, 10] },
        },
      },
    };
    const chartInstance = createChart(createContainer(), chartSpec, {
      autoResize: false,
      theme,
      darkMode,
    });
    const chartColors = chartInstance.layout.marks
      .filter((mark) => mark.type === 'rect')
      .map((mark) => mark.fill);
    expect(chartColors).toEqual(expected);
    chartInstance.destroy();
  });
  it.each(['off', 'force'] as const)('uses blue theme stops for map in %s mode', (darkMode) => {
    const expected = darkMode === 'force' ? ['#654321', '#fedcba'] : ['#123456', '#abcdef'];
    const mapSpec = {
      ...map,
      data: [{ id: 'a', value: 0 }],
      encoding: {
        ...map.encoding,
        color: { ...map.encoding.color, scale: { scheme: 'blue', domain: [0, 10] } },
      },
    };
    const mapInstance = createGeoMap(createContainer(), mapSpec, {
      autoResize: false,
      theme,
      darkMode,
    });
    expect(mapInstance.layout.continuousLegend?.bins.map((bin) => bin.color)).toEqual([
      expected[0],
      expected[0],
      expected[1],
      expected[1],
      expected[1],
    ]);
    mapInstance.destroy();
  });
  it('falls back to the built-in green ramp when the theme only overrides blue', () => {
    const chartSpec = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'green', domain: [0, 10] },
        },
      },
    };
    const chartInstance = createChart(createContainer(), chartSpec, { autoResize: false, theme });
    expect(
      chartInstance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill),
    ).toEqual(['rgb(229, 245, 224)', 'rgb(0, 109, 44)']);
    chartInstance.destroy();
    const mapSpec = {
      ...map,
      encoding: {
        ...map.encoding,
        color: { ...map.encoding.color, scale: { scheme: 'green', domain: [0, 10] } },
      },
    };
    const mapInstance = createGeoMap(createContainer(), mapSpec, { autoResize: false, theme });
    expect(mapInstance.layout.continuousLegend?.bins.map((bin) => bin.color)).toEqual([
      '#e5f5e0',
      '#c7e9c0',
      '#74c476',
      '#31a354',
      '#006d2c',
    ]);
    mapInstance.destroy();
  });
  it('uses the themed named ramp in a layered chart', () => {
    const leaf = {
      ...chart,
      data: [
        { x: 'A', y: 0 },
        { x: 'B', y: 10 },
      ],
      encoding: {
        ...chart.encoding,
        color: {
          field: 'y',
          type: 'quantitative' as const,
          scale: { scheme: 'blue', domain: [0, 10] },
        },
      },
    };
    const instance = createChart(
      createContainer(),
      { layer: [leaf] },
      { autoResize: false, theme, darkMode: 'force' },
    );
    expect(
      instance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill),
    ).toEqual(['rgb(101, 67, 33)', 'rgb(254, 220, 186)']);
    instance.destroy();
  });
});

describe('theme changes on named ramps', () => {
  const theme = {
    colors: {
      sequential: {
        blue: [
          { light: '#123456', dark: '#654321' },
          { light: '#abcdef', dark: '#fedcba' },
        ],
      },
      diverging: {
        redBlue: [
          { light: '#123456', dark: '#654321' },
          { light: '#abcdef', dark: '#fedcba' },
        ],
      },
    },
  };
  const chartSpec = {
    ...chart,
    animation: false as const,
    data: [
      { x: 'A', y: 0 },
      { x: 'B', y: 10 },
    ],
    encoding: {
      ...chart.encoding,
      color: {
        field: 'y',
        type: 'quantitative' as const,
        scale: { scheme: 'blue', domain: [0, 10] },
      },
    },
  };
  const mapSpec = {
    ...map,
    animation: false as const,
    data: [{ id: 'a', value: 0 }],
    encoding: {
      ...map.encoding,
      color: { ...map.encoding.color, scale: { scheme: 'blue', domain: [0, 10] } },
    },
  };
  it('updates chart marks from light to dark and back', () => {
    const instance = createChart(createContainer(), chartSpec, { autoResize: false, theme });
    const fills = () =>
      instance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill);
    expect(fills()).toEqual(['rgb(18, 52, 86)', 'rgb(171, 205, 239)']);
    instance.setTheme({ theme, darkMode: 'force' });
    expect(fills()).toEqual(['rgb(101, 67, 33)', 'rgb(254, 220, 186)']);
    instance.setTheme({ theme, darkMode: 'off' });
    expect(fills()).toEqual(['rgb(18, 52, 86)', 'rgb(171, 205, 239)']);
    instance.destroy();
  });
  it('updates map fills and legend from light to dark and back', () => {
    const instance = createGeoMap(createContainer(), mapSpec, { autoResize: false, theme });
    const result = () => ({
      fill: instance.layout.features.map((feature) => feature.fill),
      bins: instance.layout.continuousLegend?.bins.map((bin) => bin.color),
    });
    expect(result()).toEqual({
      fill: ['#123456'],
      bins: ['#123456', '#123456', '#abcdef', '#abcdef', '#abcdef'],
    });
    instance.setTheme({ theme, darkMode: 'force' });
    expect(result()).toEqual({
      fill: ['#654321'],
      bins: ['#654321', '#654321', '#fedcba', '#fedcba', '#fedcba'],
    });
    instance.setTheme({ theme, darkMode: 'off' });
    expect(result()).toEqual({
      fill: ['#123456'],
      bins: ['#123456', '#123456', '#abcdef', '#abcdef', '#abcdef'],
    });
    instance.destroy();
  });
  it('reverses a diverging pair and respects an explicit range through theme changes', () => {
    const scheme = {
      ...chartSpec,
      encoding: {
        ...chartSpec.encoding,
        color: {
          ...chartSpec.encoding.color,
          scale: { scheme: 'redBlue', reverse: true, domain: [0, 10] },
        },
      },
    };
    const instance = createChart(createContainer(), scheme, { autoResize: false, theme });
    const fills = () =>
      instance.layout.marks.filter((mark) => mark.type === 'rect').map((mark) => mark.fill);
    expect(fills()).toEqual(['rgb(171, 205, 239)', 'rgb(18, 52, 86)']);
    instance.setTheme({ theme, darkMode: 'force' });
    expect(fills()).toEqual(['rgb(254, 220, 186)', 'rgb(101, 67, 33)']);
    instance.update({
      ...scheme,
      encoding: {
        ...scheme.encoding,
        color: {
          ...scheme.encoding.color,
          scale: { scheme: 'redBlue', domain: [0, 10], range: ['#000000', '#ffffff'] },
        },
      },
    });
    expect(fills()).toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
    instance.setTheme({ theme, darkMode: 'off' });
    expect(fills()).toEqual(['rgb(0, 0, 0)', 'rgb(255, 255, 255)']);
    instance.destroy();
  });
});
