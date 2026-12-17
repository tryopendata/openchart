import type { ChartSpec, Chrome, GraphSpec, SankeySpec } from '@opendata-ai/openchart-core';
import { compileGraph, compileSankey } from '@opendata-ai/openchart-engine';
import { describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGraphShell } from '../graph/shell';
import { createChart } from '../mount';
import { createIdScope, createRenderContext } from '../render-context';
import { renderSankeySVG } from '../sankey-renderer';
import { renderStaticSVG, type StaticSpec } from '../static';

const size = { width: 640, height: 420 };
const theme = {
  logo: {
    src: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 1"><rect width="3" height="1"/></svg>',
    height: 16,
  },
};
const chart: ChartSpec = {
  mark: 'bar',
  data: [{ category: 'A', value: 1 }],
  encoding: {
    x: { field: 'category', type: 'nominal' },
    y: { field: 'value', type: 'quantitative' },
  },
};
const chromeInputs: (Chrome | undefined)[] = [
  undefined,
  {},
  { logo: true },
  { logo: false },
  { title: 'Title', logo: false },
];
const staticSpecs: [string, StaticSpec | SankeySpec][] = [
  ['chart', chart],
  [
    'axisless chart',
    {
      ...chart,
      mark: 'arc',
      encoding: { theta: { field: 'value' }, color: { field: 'category', type: 'nominal' } },
    },
  ],
  ['layer', { layer: [chart] }],
  [
    'facet',
    { ...chart, encoding: { ...chart.encoding, column: { field: 'category', type: 'nominal' } } },
  ],
  [
    'sankey',
    {
      type: 'sankey',
      data: [{ from: 'A', to: 'B', value: 1 }],
      encoding: {
        source: { field: 'from', type: 'nominal' },
        target: { field: 'to', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
    },
  ],
  ['table', { type: 'table', data: [{ name: 'A' }], columns: [{ key: 'name' }] }],
  ['tile map', { type: 'tilemap', data: { CA: 1, TX: 2 } }],
  [
    'map',
    {
      type: 'map',
      data: [{ id: 'A', value: 1 }],
      encoding: {
        key: { field: 'id', type: 'nominal' },
        color: { field: 'value', type: 'quantitative' },
      },
      geo: {
        projection: 'identity',
        features: {
          type: 'Topology',
          objects: {
            regions: {
              type: 'GeometryCollection',
              geometries: [{ type: 'Polygon', id: 'A', arcs: [[0]] }],
            },
          },
          arcs: [
            [
              [0, 0],
              [100, 0],
              [100, 100],
              [0, 100],
              [0, 0],
            ],
          ],
        },
      },
    },
  ],
  [
    'bar list',
    {
      type: 'barlist',
      data: [{ category: 'A', value: 1 }],
      encoding: {
        label: { field: 'category', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
      },
    },
  ],
  [
    'race',
    {
      type: 'race',
      mark: 'bar',
      data: [
        { year: 2020, category: 'A', value: 1 },
        { year: 2021, category: 'A', value: 2 },
      ],
      encoding: {
        time: { field: 'year' },
        key: { field: 'category' },
        value: { field: 'value' },
      },
    },
  ],
];

function imageSources(root: ParentNode): (string | null)[] {
  return [...root.querySelectorAll('image')].map((image) => image.getAttribute('href'));
}

function parseSVG(svg: string): Document {
  return new DOMParser().parseFromString(svg, 'image/svg+xml');
}

function renderSVG(spec: StaticSpec | SankeySpec): string {
  const options = { ...size, watermark: false, idPrefix: 'logo-visibility' };
  if ('type' in spec && spec.type === 'sankey') {
    return new XMLSerializer().serializeToString(
      renderSankeySVG(
        compileSankey(spec, options),
        undefined,
        createRenderContext({ ids: createIdScope(options.idPrefix) }),
      ),
    );
  }
  return renderStaticSVG(spec, options);
}

// Live charts allocate clip IDs from a page-wide counter. Canonicalize just
// those IDs and their references in first-appearance order; keep all other HTML.
function mountedHTML(host: HTMLElement): string {
  const ids = new Map<string, string>();
  return host.innerHTML.replace(/oc-(?:facet-)?clip-\d+/g, (id) => {
    const canonical = ids.get(id) ?? `clip-${ids.size}`;
    ids.set(id, canonical);
    return canonical;
  });
}

function graphHTML(spec: GraphSpec): string {
  const layout = compileGraph(spec, { ...size, watermark: false });
  const host = document.createElement('div');
  const shell = createGraphShell(host, spec, layout, { autoResize: false }, () => {});
  try {
    shell.renderChrome(layout);
    return host.innerHTML;
  } finally {
    shell.destroy();
  }
}

describe('theme logo visibility', () => {
  it.each(staticSpecs)('respects chrome.logo in static %s SVG', (_name, spec) => {
    for (const chrome of chromeInputs) {
      const input = { ...spec, chrome, theme };
      const svg = renderSVG(input);
      expect(imageSources(parseSVG(svg))).toEqual(chrome?.logo === false ? [] : [theme.logo.src]);
      if (chrome?.logo === false) {
        expect(svg).toBe(renderSVG({ ...input, theme: { logo: null } }));
      }
    }
  });

  it('respects chrome.logo when mounting and updating a chart', () => {
    for (const chrome of chromeInputs) {
      const container = createContainer(size.width, size.height);
      const reference = createContainer(size.width, size.height);
      const input = { ...chart, chrome, theme, animation: false };
      const options = { autoResize: false, watermark: false };
      const instance = createChart(container, input, options);
      const noLogo = createChart(reference, { ...input, theme: { logo: null } }, options);
      const assertOutput = (currentChrome: Chrome | undefined) => {
        expect(imageSources(container)).toEqual(
          currentChrome?.logo === false ? [] : [theme.logo.src],
        );
        if (currentChrome?.logo === false) {
          expect(mountedHTML(container)).toBe(mountedHTML(reference));
        }
      };
      try {
        assertOutput(chrome);
        const hidden = { ...input, chrome: { logo: false } };
        instance.update(hidden);
        noLogo.update({ ...hidden, theme: { logo: null } });
        assertOutput(hidden.chrome);
        instance.setTheme({ theme });
        noLogo.setTheme({ theme: { logo: null } });
        assertOutput(hidden.chrome);
        instance.resize();
        noLogo.resize();
        assertOutput(hidden.chrome);
        instance.update({ ...input, chrome: { logo: true } });
        assertOutput({ logo: true });
      } finally {
        instance.destroy();
        noLogo.destroy();
        container.remove();
        reference.remove();
      }
    }
  });

  // Graphs have no static SVG entry; their chrome shell paints the logo in SVG.
  it('respects chrome.logo in the graph chrome shell', () => {
    for (const chrome of chromeInputs) {
      const spec: GraphSpec = { type: 'graph', nodes: [{ id: 'A' }], edges: [], chrome, theme };
      const html = graphHTML(spec);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      expect(imageSources(doc)).toEqual(chrome?.logo === false ? [] : [theme.logo.src]);
      if (chrome?.logo === false) {
        expect(html).toBe(graphHTML({ ...spec, theme: { logo: null } }));
      }
    }
  });

  it('uses the resolved chart height to hide logos at 350px or less, including fixed sizes', () => {
    const spec = { ...chart, chrome: { logo: true }, theme };
    const outputs = [
      renderStaticSVG(spec, { width: 400, height: 300, watermark: false }),
      renderStaticSVG(spec, { width: 400, height: 351, watermark: false }),
      renderStaticSVG({ ...spec, width: 640, height: 300 }, { ...size, watermark: false }),
    ];
    expect(outputs.map((svg) => imageSources(parseSVG(svg)))).toEqual([[], [theme.logo.src], []]);
  });
});
