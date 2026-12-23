/**
 * An `orient` the figure cannot honor is an error where it was written, with the placement to use
 * instead. A `position` that already falls back keeps validating.
 */
import { describe, expect, it } from 'vitest';
import { MINI_TOPO } from '../../../geo/__tests__/compile-geo-map.test-support';
import { compile, compileChart, validateSpec } from '../../../index';
import { basicSpec as flow } from '../../../sankey/__tests__/sankey.test-support';

const data = [
  { k: 'A', v: 2, w: 1 },
  { k: 'B', v: 8, w: 3 },
];
const x = { field: 'k', type: 'ordinal' };
const y = { field: 'v', type: 'quantitative' };
const color = { field: 'k', type: 'nominal' };
const ramp = { field: 'v', type: 'quantitative' };
const encoding = { x, y, color };
const points = { mark: 'point', data, encoding };

type Reported = [path: string, message: string, suggestion: string | undefined];

/** Every error a spec reports, after checking that compiling it reports the same ones. */
function reported(spec: unknown): Reported[] {
  const { errors } = validateSpec(spec);
  let thrown: unknown = [];
  try {
    compile(spec);
  } catch (error) {
    thrown = (error as { errors: unknown }).errors;
  }
  expect(thrown).toEqual(errors);
  return errors.map(({ path, message, suggestion }) => [path, message, suggestion]);
}

const CHOICES = 'Use legend.position: "top", "right" or "bottom".';
const NEAR_CORNER =
  ' For a column beside the plot aligned to its lower edge, use position: "bottom-right".';
const RAMP = 'A quantitative color legend is a horizontal bar and cannot sit on the right.';
const RAMP_FIX = 'Use legend.position: "top" or "bottom".';

describe('an unsupported direction', () => {
  it.each(['left', 'none', 'Top', ''])('%j lists the equivalents', (orient) => {
    expect(reported({ ...points, legend: { orient } })).toEqual([
      [
        '/legend/orient',
        `legend.orient ${JSON.stringify(orient)} has no matching placement.`,
        `${CHOICES} legend.offset moves the legend from there.`,
      ],
    ]);
  });

  it.each([
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
  ])('%s explains that corners sit inside the plot', (orient) => {
    expect(reported({ ...points, legend: { orient } })).toEqual([
      [
        '/legend/orient',
        `legend.orient "${orient}" draws the legend inside the plot, which charts do not support.`,
        CHOICES + NEAR_CORNER,
      ],
    ]);
  });

  it('inline points at the position spelling', () => {
    expect(reported({ ...points, legend: { orient: 'inline' } })).toEqual([
      ['/legend/orient', 'legend.orient has no "inline" direction.', 'Use position: "inline".'],
    ]);
    expect(reported({ ...points, legend: { position: 'inline' } })).toEqual([]);
  });

  it.each([
    [
      { ...points, encoding: { ...encoding, color: { ...color, legend: { orient: 'left' } } } },
      '/encoding/color/legend/orient',
    ],
    [
      { ...points, overrides: { compact: { legend: { orient: 'left' } } } },
      '/overrides/compact/legend/orient',
    ],
    [
      { data, encoding, layer: [{ layer: [{ mark: 'point', legend: { orient: 'left' } }] }] },
      '/layer/0/layer/0/legend/orient',
    ],
    [
      { data: { values: data }, mark: 'point', encoding, legend: { orient: 'left' } },
      '/legend/orient',
    ],
  ])('is reported where it was written %#', (spec, path) => {
    expect(reported(spec)).toEqual([
      [
        path,
        'legend.orient "left" has no matching placement.',
        `${CHOICES} legend.offset moves the legend from there.`,
      ],
    ]);
  });

  it('of the wrong type is a type error beside a valid position', () => {
    const spec = { ...points, legend: { orient: 3, position: 'top' } };
    expect(validateSpec(spec).errors.map(({ code, path }) => [code, path])).toEqual([
      ['INVALID_TYPE', '/legend/orient'],
    ]);
  });
});

describe('orient beside position', () => {
  it.each([
    [{ ...points, legend: { position: 'top', orient: 'right' } }, '/legend/orient'],
    [
      {
        ...points,
        encoding: {
          ...encoding,
          color: { ...color, legend: { position: 'top', orient: 'right' } },
        },
      },
      '/encoding/color/legend/orient',
    ],
    [
      { ...points, overrides: { full: { legend: { position: 'top', orient: 'right' } } } },
      '/overrides/full/legend/orient',
    ],
  ])('must agree %#', (spec, path) => {
    expect(reported(spec)).toEqual([
      [
        path,
        'The legend sets position "top" and orient "right".',
        'Delete orient to keep "top", or write position: "right" alone.',
      ],
    ]);
  });

  it('is located at position when both spellings ask for the same wrong place', () => {
    const legend = { position: 'bottom', orient: 'bottom' };
    const size = { field: 'w', type: 'quantitative', legend };
    expect(reported({ ...points, encoding: { ...encoding, size } })).toEqual([
      [
        '/encoding/size/legend/position',
        'The size key cannot be placed at "bottom".',
        'Use encoding.size.legend.position: "right" or omit the position.',
      ],
    ]);
  });

  it('accepts the same value', () => {
    expect(reported({ ...points, legend: { position: 'right', orient: 'right' } })).toEqual([]);
  });
});

describe('a gradient key on the right', () => {
  const gradient = { ...points, encoding: { x, y, color: ramp } };

  it('is rejected on the figure, with position unchanged', () => {
    expect(reported({ ...gradient, legend: { orient: 'right' } })).toEqual([
      ['/legend/orient', RAMP, RAMP_FIX],
    ]);
    const spec = { ...gradient, legend: { position: 'right' } };
    expect(reported(spec)).toEqual([]);
    expect(compileChart(spec, { width: 680, height: 420 }).legend.position).toBe('top');
  });

  it('is rejected when the field type is inferred', () => {
    const inferred = { ...points, encoding: { x, y, color: { field: 'v' } } };
    expect(reported({ ...inferred, legend: { orient: 'right' } })).toEqual([
      ['/legend/orient', RAMP, RAMP_FIX],
    ]);
  });

  it('is rejected on the color channel at orient', () => {
    const spec = {
      ...points,
      encoding: { x, y, color: { ...ramp, legend: { orient: 'right' } } },
    };
    expect(reported(spec)).toEqual([
      [
        '/encoding/color/legend/orient',
        'This color key cannot be placed at "right".',
        'Use encoding.color.legend.position with one of top, bottom.',
      ],
    ]);
  });

  it.each([
    [
      'the override legend',
      { ...gradient, overrides: { compact: { legend: { orient: 'right' } } } },
      '/overrides/compact/legend/orient',
    ],
    [
      'the override color',
      {
        ...points,
        legend: { orient: 'right' },
        overrides: { compact: { encoding: { color: ramp } } },
      },
      '/overrides/compact/encoding/color/type',
    ],
    [
      'an override that shows the legend again',
      {
        ...gradient,
        legend: { orient: 'right', show: false },
        overrides: { compact: { legend: { show: true } } },
      },
      '/overrides/compact/legend/show',
    ],
  ])('is rejected at %s', (_name, spec, path) => {
    expect(reported(spec)).toEqual([[path, RAMP, RAMP_FIX]]);
  });

  it('is accepted when an override moves it or the key is hidden', () => {
    const moved = { legend: { position: 'right' } };
    expect(
      reported({ ...gradient, legend: { orient: 'top' }, overrides: { compact: moved } }),
    ).toEqual([]);
    expect(reported({ ...gradient, legend: { orient: 'right', show: false } })).toEqual([]);
    const sizeOnly = {
      ...points,
      encoding: {
        x,
        y,
        color: { ...ramp, legend: null },
        size: { field: 'w', type: 'quantitative' },
      },
      legend: { orient: 'right' },
    };
    expect(reported(sizeOnly)).toEqual([]);
  });

  const layered = { data, encoding: { x, y } };
  it.each([
    [
      'the figure over a layer',
      {
        ...layered,
        legend: { orient: 'right' },
        layer: [{ mark: 'line' }, { mark: 'point', encoding: { color: { field: 'v' } } }],
      },
      '/legend/orient',
    ],
    [
      'the figure over a nested layer override',
      {
        ...layered,
        legend: { orient: 'right' },
        layer: [
          {
            encoding: { color },
            layer: [{ mark: 'point', overrides: { compact: { encoding: { color: ramp } } } }],
          },
        ],
      },
      '/legend/orient',
    ],
  ])('is rejected on %s', (_name, spec, path) => {
    expect(reported(spec)).toEqual([[path, RAMP, RAMP_FIX]]);
  });
});

describe('placements that disagree', () => {
  const LAYER = [
    "A layer's legend settings take position, not orient.",
    'Set legend.position on the figure, or on this layer when it owns the key.',
  ] as const;

  it('names orient on the color channel that disagrees with the figure', () => {
    const spec = {
      ...points,
      legend: { orient: 'top' },
      encoding: { ...encoding, color: { ...color, legend: { orient: 'bottom' } } },
    };
    expect(reported(spec)).toEqual([
      [
        '/encoding/color/legend/orient',
        'The shared color legend cannot be both "top" and "bottom".',
        'Set legend.position once on the figure or use matching color positions.',
      ],
    ]);
  });

  it('names the override orient that disagrees with the color channel', () => {
    const spec = {
      ...points,
      encoding: { ...encoding, color: { ...color, legend: { orient: 'bottom' } } },
      overrides: { compact: { legend: { orient: 'top' } } },
    };
    expect(reported(spec)).toEqual([
      [
        '/overrides/compact/legend/orient',
        'The shared color legend cannot be both "top" and "bottom".',
        'Set legend.position once on the figure or use matching color positions.',
      ],
    ]);
  });

  it('names orient on a size key and on a channel without a key', () => {
    const size = { field: 'w', type: 'quantitative', legend: { orient: 'bottom' } };
    expect(reported({ ...points, encoding: { ...encoding, size } })).toEqual([
      [
        '/encoding/size/legend/orient',
        'The size key cannot be placed at "bottom".',
        'Use encoding.size.legend.position: "right" or omit the position.',
      ],
    ]);
    expect(
      reported({ ...points, encoding: { ...encoding, x: { ...x, legend: { orient: 'top' } } } }),
    ).toEqual([
      [
        '/encoding/x/legend/orient',
        'The x channel has no positionable legend.',
        'Set legend.position on the figure or a color or size channel.',
      ],
    ]);
  });

  it.each([
    [
      'a layer without a color key',
      {
        data,
        encoding: { x, y },
        layer: [
          { mark: 'point', encoding: { color } },
          { mark: 'line', legend: { orient: 'bottom' } },
        ],
      },
      '/layer/1/legend/orient',
      ...LAYER,
    ],
    [
      'a layer override under a figure legend',
      {
        data,
        encoding,
        legend: { orient: 'top' },
        layer: [
          { mark: 'line', overrides: { compact: { legend: { orient: 'bottom' } } } },
          { mark: 'point' },
        ],
      },
      '/layer/0/overrides/compact/legend/orient',
      ...LAYER,
    ],
    [
      'a layer that also sets the same position',
      {
        data,
        encoding,
        layer: [{ mark: 'point', legend: { position: 'top', orient: 'top' } }],
      },
      '/layer/0/legend/orient',
      ...LAYER,
    ],
    [
      'the color channel of a layer after a gradient key',
      {
        data,
        encoding: { x, y, color: { field: 'v' } },
        layer: [
          { mark: 'line' },
          { mark: 'point', encoding: { color: { ...ramp, legend: { orient: 'bottom' } } } },
        ],
      },
      '/layer/1/encoding/color/legend/orient',
      'An earlier layer places the shared quantitative color legend.',
      'Set legend.position on the figure.',
    ],
    [
      'a nested layer group',
      { data, encoding, layer: [{ legend: { orient: 'bottom' }, layer: [{ mark: 'point' }] }] },
      '/layer/0/legend/orient',
      'A nested layer group does not place a legend.',
      'Set legend.position on the figure or on one of the layers.',
    ],
  ])('are rejected in %s', (_name, spec, path, message, suggestion) => {
    expect(reported(spec)).toEqual([[path, message, suggestion]]);
  });
});

describe('typed families', () => {
  const map = {
    type: 'map',
    geo: { features: MINI_TOPO, projection: 'mercator' },
    data: [{ fips: '06', value: 3 }],
    encoding: {
      key: { field: 'fips', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  };
  const bars = {
    type: 'barlist',
    data: [{ name: 'A', v: 1 }],
    encoding: {
      label: { field: 'name', type: 'nominal', legend: { orient: 'top' } },
      value: { field: 'v', type: 'quantitative' },
    },
  };
  const race = {
    type: 'race',
    mark: 'bar',
    data: [
      { name: 'A', year: 2020, v: 1 },
      { name: 'A', year: 2021, v: 2 },
    ],
    encoding: {
      time: { field: 'year', type: 'ordinal' },
      key: { field: 'name', type: 'nominal', legend: { orient: 'top' } },
      value: { field: 'v', type: 'quantitative' },
    },
  };
  const NO_CHANNEL = 'This channel does not place a legend.';

  it.each([
    [
      'sankey',
      { ...flow, legend: { orient: 'right' } },
      '/legend/orient',
      'A sankey legend is always above the diagram.',
      'Remove orient, or use "top".',
    ],
    [
      'tile map',
      { type: 'tilemap', data: { CA: 5 }, legend: { orient: 'top' } },
      '/legend/orient',
      'A tile map legend is always below the tiles.',
      'Remove orient, or use "bottom".',
    ],
    [
      'map corner',
      { ...map, legend: { orient: 'top-left' } },
      '/legend/orient',
      'legend.orient "top-left" is not supported on maps.',
      `${CHOICES} To float the point key inside the map, use position: "top-left".`,
    ],
    [
      'map conflict',
      { ...map, legend: { position: 'top', orient: 'right' } },
      '/legend/orient',
      'The legend sets position "top" and orient "right".',
      'Delete orient to keep "top", or write position: "right" alone.',
    ],
    [
      'map channel',
      {
        ...map,
        encoding: { ...map.encoding, color: { ...map.encoding.color, legend: { orient: 'top' } } },
      },
      '/encoding/color/legend/orient',
      NO_CHANNEL,
      'Set legend.position on the figure.',
    ],
    [
      'map point channel',
      {
        ...map,
        points: {
          data: [{ lon: -100, lat: 40, n: 1 }],
          longitude: { field: 'lon', type: 'quantitative' },
          latitude: { field: 'lat', type: 'quantitative' },
          size: { field: 'n', type: 'quantitative', legend: { orient: 'right' } },
        },
      },
      '/points/size/legend/orient',
      NO_CHANNEL,
      'Set legend.position on the figure.',
    ],
    ['bar list channel', bars, '/encoding/label/legend/orient', NO_CHANNEL, 'Remove orient.'],
    ['race channel', race, '/encoding/key/legend/orient', NO_CHANNEL, 'Remove orient.'],
  ])('explain an unsupported %s orient', (_name, spec, path, message, suggestion) => {
    expect(reported(spec)).toEqual([[path, message, suggestion]]);
  });

  it('keep accepting a position they already ignored', () => {
    expect(reported({ ...flow, legend: { position: 'right' } })).toEqual([]);
    expect(reported({ type: 'tilemap', data: { CA: 5 }, legend: { position: 'top' } })).toEqual([]);
  });

  it('reject orient on a graph, whose legend has no placement', () => {
    const graph = { type: 'graph', nodes: [{ id: 'a' }], edges: [], legend: { orient: 'top' } };
    expect(reported(graph).map(([path]) => path)).toEqual(['/legend/orient']);
  });
});
