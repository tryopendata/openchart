import type {
  BarListSpec,
  GeoMapSpec,
  SankeySpec,
  TableSpec,
  ThemeConfig,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import {
  compileBarList,
  compileGeoMap,
  compileSankey,
  compileTileMap,
} from '@opendata-ai/openchart-engine';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { geoLabelSpec } from '../__test-fixtures__/geo-label-spec';
import { FOCUSABLE_SELECTOR, hasFocusableDescendant } from '../a11y/focusable';
import { createBarList } from '../barlist-mount';
import { renderBarListSVG } from '../barlist-renderer';
import { createGeoMap } from '../map-mount';
import { renderMapSVG } from '../map-renderer';
import { createRenderContext, type RenderContext } from '../render-context';
import { createSankey } from '../sankey-mount';
import { renderSankeySVG } from '../sankey-renderer';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';
import { createTileMap } from '../tilemap-mount';
import { renderTileMapSVG } from '../tilemap-renderer';

const source = { text: 'Data archive', href: 'https://example.org/data' };
const chrome = { title: 'Test figure', subtitle: 'Measured values', source };
const options = { watermark: true, autoResize: false, tooltip: false };
const staticOptions = { watermark: true, width: 600, height: 400 };
const emptySearch = 'no matching names';

const table: TableSpec = {
  type: 'table',
  animation: false,
  data: [{ name: 'Beta' }, { name: 'Alpha' }],
  columns: [{ key: 'name' }],
  search: true,
  chrome,
  a11y: { description: 'Names in the data archive' },
};
const sankey: SankeySpec = {
  type: 'sankey',
  animation: false,
  data: [{ from: 'Alpha', to: 'Beta', value: 4 }],
  encoding: {
    source: { field: 'from', type: 'nominal' },
    target: { field: 'to', type: 'nominal' },
    value: { field: 'value', type: 'quantitative' },
  },
  chrome,
};
const tilemap: TileMapSpec = {
  type: 'tilemap',
  animation: false,
  data: { AK: 4, AL: 8 },
  chrome,
};
const map: GeoMapSpec = {
  type: 'map',
  animation: false,
  data: [
    { id: 'a', kind: 'Alpha' },
    { id: 'b', kind: 'Beta' },
  ],
  geo: {
    projection: 'identity',
    zoom: true,
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'a', properties: { name: 'Alpha' }, arcs: [[0]] },
            { type: 'Polygon', id: 'b', properties: { name: 'Beta' }, arcs: [[1]] },
          ],
        },
      },
      arcs: [
        [
          [0, 0],
          [40, 0],
          [40, 40],
          [0, 40],
          [0, 0],
        ],
        [
          [50, 0],
          [90, 0],
          [90, 40],
          [50, 40],
          [50, 0],
        ],
      ],
    },
  },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'kind', type: 'nominal' },
  },
  chrome,
  a11y: { description: 'Two regions in the data archive' },
};
const barlist: BarListSpec = {
  type: 'barlist',
  animation: false,
  data: [
    { name: 'Alpha', value: 8 },
    { name: 'Beta', value: 4 },
  ],
  encoding: {
    label: { field: 'name', type: 'nominal' },
    value: { field: 'value', type: 'quantitative' },
  },
  chrome,
  a11y: { description: 'Ranked values in the data archive' },
};
const groupedBarlist: BarListSpec = {
  ...barlist,
  data: [
    { name: 'Alpha', value: 8, group: 'First' },
    { name: 'Beta', value: 4, group: 'Second' },
  ],
  encoding: { ...barlist.encoding, group: { field: 'group', type: 'nominal' } },
  annotations: [{ type: 'refline', x: 3, label: 'Baseline' }],
};

const cleanup: Array<() => void> = [];
afterEach(() => {
  for (const run of cleanup.splice(0)) run();
  document.body.replaceChildren();
});

const parseSVG = (markup: string) =>
  new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;

function expectInvariant(root: ParentNode, phase: string) {
  const protectedElements = [...root.querySelectorAll('[role="img"], [aria-hidden="true"]')];
  if (root instanceof Element && root.matches('[role="img"], [aria-hidden="true"]')) {
    protectedElements.unshift(root);
  }
  expect(
    protectedElements
      .filter(hasFocusableDescendant)
      .map((element) => element.getAttribute('class')),
    phase,
  ).toEqual([]);
}

function expectGraphic(
  svg: Element,
  alt: string,
  phase: string,
  { title, marks }: { title?: string; marks?: string } = {},
) {
  expectInvariant(svg, phase);
  expect(svg.getAttribute('role'), phase).toBe('group');
  expect(svg.getAttribute('aria-label'), phase).toBeNull();
  const graphics = [...svg.children].filter((child) => child.matches('.oc-graphic[role="img"]'));
  expect(
    graphics.map((graphic) => graphic.getAttribute('aria-label')),
    phase,
  ).toEqual([alt]);
  const [graphic] = graphics;
  expect(
    [...svg.children]
      .filter(
        (layer) =>
          layer !== graphic &&
          !layer.matches('defs') &&
          !layer.matches(FOCUSABLE_SELECTOR) &&
          !layer.matches('.oc-chrome:has(a[href])') &&
          !(marks && layer.querySelector(marks)) &&
          !(layer.matches('.oc-legend') && hasFocusableDescendant(layer)) &&
          !(layer.getAttribute('role') === 'img' && layer.getAttribute('aria-label')?.trim()) &&
          layer.textContent?.trim(),
      )
      .map((layer) => layer.textContent?.trim()),
    phase,
  ).toEqual([]);
  if (title) expect(graphic.querySelector('.oc-title')?.textContent, phase).toBe(title);
  return graphic;
}

function expectLinks(root: Element, linkedSource = true) {
  const links = [...root.querySelectorAll('a.oc-chrome-link, a.oc-chrome-ref')];
  expect(links.map((link) => link.getAttribute('href'))).toEqual([
    ...(linkedSource ? [source.href] : []),
    'https://openchart.steamfield.io',
  ]);
  if (root.tagName === 'svg') {
    const graphic = root.querySelector('.oc-graphic')!;
    expect(links.map((link) => graphic.compareDocumentPosition(link))).toEqual(
      links.map(() => Node.DOCUMENT_POSITION_FOLLOWING),
    );
  }
}

function describeMarkRoot<
  Spec extends { theme?: ThemeConfig; chrome?: { title?: unknown } },
>(fixture: {
  name: string;
  spec: Spec;
  empty: Spec;
  alt: string;
  emptyAlt: string;
  marks: string;
  staticSvg: (spec: Spec) => Element;
  mount: (
    host: HTMLElement,
    spec: Spec,
  ) => {
    resize(): void;
    update(spec: Spec): void;
    setTheme?(options: { darkMode: 'force' }): void;
    destroy(): void;
  };
}) {
  const title = (spec: Spec) =>
    typeof spec.chrome?.title === 'string' ? spec.chrome.title : undefined;
  describe(fixture.name, () => {
    it('keeps links and keyboard marks reachable through navigation and renders', () => {
      const host = createContainer();
      const instance = fixture.mount(host, fixture.spec);
      cleanup.push(() => instance.destroy());
      const svg = () => host.querySelector('svg')!;
      const check = (phase: string, linkedSource = true) => {
        const graphic = expectGraphic(svg(), fixture.alt, phase, {
          title: linkedSource ? title(fixture.spec) : 'Updated figure',
          marks: fixture.marks,
        });
        expectLinks(svg(), linkedSource);
        if (fixture.name === 'geo map') {
          expect(graphic.querySelector('.oc-title')).not.toBeNull();
          expect(svg().querySelector('.oc-map-group')?.compareDocumentPosition(graphic)).toBe(
            Node.DOCUMENT_POSITION_FOLLOWING,
          );
          expect(
            [...svg().querySelectorAll('.oc-legend-entry[role="button"]')].map((entry) =>
              entry.getAttribute('data-legend-label'),
            ),
          ).toEqual(['Alpha', 'Beta']);
        }
        expect(
          [...svg().querySelectorAll(fixture.marks)]
            .map((mark) => mark.hasAttribute('data-navigation-key'))
            .every(Boolean),
          phase,
        ).toBe(true);
        if (fixture.name === 'bar list') {
          expect(
            [...svg().querySelectorAll('[role="list"] > [role="listitem"]')].map((row) =>
              row.getAttribute('aria-label'),
            ),
          ).toEqual(['Alpha: 8', 'Beta: 4']);
        }
      };
      check('after mount');
      const [first, second] = svg().querySelectorAll<SVGElement>(fixture.marks);
      const nextKey = second.getAttribute('data-navigation-key');
      first.focus();
      first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const checkFocus = () => {
        expect(document.activeElement?.getAttribute('data-navigation-key')).toBe(nextKey);
        expect(
          [...svg().querySelectorAll('[data-navigation-key][tabindex="0"]')].map((mark) =>
            mark.getAttribute('data-navigation-key'),
          ),
        ).toEqual([nextKey]);
      };
      expect(nextKey).toBeTruthy();
      checkFocus();
      check('after ArrowRight');
      instance.resize();
      checkFocus();
      check('after resize and focus restoration');
      const updated = { ...fixture.spec, chrome: { title: 'Updated figure' } };
      instance.update(updated);
      expect(svg().querySelector('.oc-title')?.textContent).toBe('Updated figure');
      checkFocus();
      check('after update', false);
      if (instance.setTheme) {
        instance.setTheme({ darkMode: 'force' });
        expect(host.classList.contains('oc-dark')).toBe(true);
        checkFocus();
        check('after setTheme', false);
      } else {
        instance.update({ ...updated, theme: { fonts: { family: 'serif' } } });
        expect(svg().querySelector('.oc-title')).not.toBeNull();
        checkFocus();
        check('after spec theme update', false);
      }
      instance.update(fixture.empty);
      expectGraphic(svg(), fixture.emptyAlt, 'after removing the focused mark', {
        title: title(fixture.empty),
      });
      expect(document.activeElement?.getAttribute('role')).toBe('group');
      expect(document.activeElement?.getAttribute('tabindex')).toMatch(/^(-1|0)$/);
      expect(svg().querySelector('[data-navigation-key]')).toBeNull();
      instance.destroy();
      expect(host.querySelector('svg')).toBeNull();
    });

    it('puts static marks in the named graphic and leaves both links reachable', () => {
      const svg = fixture.staticSvg(fixture.spec);
      const graphic = expectGraphic(svg, fixture.alt, 'static', { title: title(fixture.spec) });
      expect(graphic.querySelector(fixture.marks)).not.toBeNull();
      expect(svg.querySelector('[data-navigation-key], [tabindex]')).toBeNull();
      expectLinks(svg);
    });

    it('keeps a named graphic with empty data in the mount and the static render', () => {
      const host = createContainer();
      const instance = fixture.mount(host, fixture.empty);
      cleanup.push(() => instance.destroy());
      const svg = host.querySelector('svg')!;
      expectGraphic(svg, fixture.emptyAlt, 'empty mount', { title: title(fixture.empty) });
      expect(svg.querySelector(fixture.marks)).toBeNull();
      const staticSvg = fixture.staticSvg(fixture.empty);
      expectGraphic(staticSvg, fixture.emptyAlt, 'empty static render', {
        title: title(fixture.empty),
      });
      expect(staticSvg.querySelector(fixture.marks)).toBeNull();
    });
  });
}

describeMarkRoot({
  name: 'Sankey',
  spec: sankey,
  empty: { ...sankey, data: [{ from: 'Alpha', to: 'Beta', value: 0 }] },
  alt: 'Sankey diagram with 2 nodes and 1 links',
  emptyAlt: 'Empty sankey diagram',
  marks: '.oc-sankey-node',
  staticSvg: (spec) => renderSankeySVG(compileSankey(spec, staticOptions)),
  mount: (host, spec) => createSankey(host, spec, options),
});

describeMarkRoot({
  name: 'tile map',
  spec: tilemap,
  empty: { ...tilemap, theme: { spacing: { padding: 400 } } },
  alt: 'Tile map of US states showing values from 4 to 8',
  emptyAlt: 'Empty tile map',
  marks: '.oc-tilemap-tile',
  staticSvg: (spec) => parseSVG(renderStaticSVG(spec, staticOptions)),
  mount: (host, spec) => createTileMap(host, spec, options),
});

describeMarkRoot({
  name: 'geo map',
  spec: map,
  empty: {
    ...map,
    data: [],
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: { regions: { type: 'GeometryCollection', geometries: [] } },
        arcs: [],
      },
    },
  },
  alt: 'Two regions in the data archive',
  emptyAlt: 'Two regions in the data archive',
  marks: '.oc-map-feature',
  staticSvg: (spec) => parseSVG(renderStaticSVG(spec, staticOptions)),
  mount: (host, spec) => createGeoMap(host, spec, options),
});

describeMarkRoot({
  name: 'bar list',
  spec: barlist,
  empty: { ...barlist, data: [{ name: 'Missing', value: null }] },
  alt: 'Ranked values in the data archive',
  emptyAlt: 'Ranked values in the data archive',
  marks: '.oc-barlist-row',
  staticSvg: (spec) => parseSVG(renderStaticSVG(spec, staticOptions)),
  mount: (host, spec) => createBarList(host, spec, options),
});

it('associates geo map label inventory with the graphic through zoom and static export', () => {
  const host = createContainer();
  const instance = createGeoMap(host, { ...geoLabelSpec, a11y: map.a11y }, options);
  cleanup.push(() => instance.destroy());
  const svg = host.querySelector('svg')!;
  const checkMount = () => {
    const graphic = expectGraphic(svg, 'Two regions in the data archive', 'labelled map mount');
    expect(svg.hasAttribute('aria-describedby')).toBe(false);
    const id = graphic.getAttribute('aria-describedby');
    expect(id).toBeTruthy();
    expect(document.getElementById(id!)?.textContent).toContain('Authored coordinate text');
  };
  checkMount();
  instance.setCamera({ ...instance.getCamera(), k: 2 });
  checkMount();
  for (const markup of [
    instance.export('svg'),
    renderStaticSVG({ ...geoLabelSpec, a11y: map.a11y }, staticOptions),
  ]) {
    expect(typeof markup).toBe('string');
    if (typeof markup !== 'string') throw new Error('Expected an SVG string');
    const root = parseSVG(markup);
    const graphic = expectGraphic(root, 'Two regions in the data archive', 'labelled static map');
    const description = graphic.querySelector('desc[data-geo-label-inventory]');
    expect(description?.id).toBeTruthy();
    expect(graphic.getAttribute('aria-describedby')).toBe(description?.id);
    expect(description?.textContent).toContain('Authored coordinate text');
  }
});

it('keeps a hidden bar list graphic from hiding its watermark or exposing keyboard marks', () => {
  const spec: BarListSpec = { ...groupedBarlist, a11y: { ...groupedBarlist.a11y, hidden: true } };
  const host = createContainer();
  const instance = createBarList(host, spec, options);
  cleanup.push(() => instance.destroy());
  for (const svg of [host.querySelector('svg')!, parseSVG(renderStaticSVG(spec, staticOptions))]) {
    expect(
      [...svg.querySelectorAll('text')]
        .filter((text) => !text.closest('[aria-hidden="true"], a[href]'))
        .map((text) => text.textContent?.trim()),
    ).toEqual([]);
    expect(
      [...svg.querySelectorAll('a[href]')].map((link) => [
        link.textContent,
        link.getAttribute('tabindex'),
        link.closest('[aria-hidden="true"]') !== null,
      ]),
    ).toEqual([
      ['Data archive', null, false],
      ['OpenChart', null, false],
    ]);
    const graphic = expectGraphic(svg, 'Ranked values in the data archive', 'hidden bar list', {
      title: chrome.title,
    });
    expect(graphic.getAttribute('aria-hidden')).toBe('true');
    expect(graphic.querySelector('.oc-barlist-row')).not.toBeNull();
    expect(svg.querySelector('[tabindex], [data-navigation-key], [role="listitem"]')).toBeNull();
    expectLinks(svg);
  }
});

it('keeps table links reachable in the HTML mount and each SVG export', async () => {
  const host = createContainer();
  const instance = createTable(host, table, options);
  cleanup.push(() => instance.destroy());
  const check = async (phase: string, names: string[]) => {
    expectInvariant(host, phase);
    expectLinks(host);
    const svg = parseSVG(await instance.export('svg'));
    const graphic = expectGraphic(svg, 'Names in the data archive', phase, { title: chrome.title });
    expectLinks(svg);
    expect(
      [...graphic.querySelectorAll('.oc-table-body text')].map((text) => text.textContent),
    ).toEqual(names);
  };

  await check('table mount and export', ['Beta', 'Alpha']);
  host
    .querySelector('[data-sort-column="name"]')
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await check('table sort', ['Alpha', 'Beta']);
  instance.resize();
  await check('table resize', ['Alpha', 'Beta']);
  instance.setTheme({ darkMode: 'force' });
  await check('table theme change', ['Alpha', 'Beta']);
  instance.update({ ...table, data: [{ name: 'Gamma' }] });
  await check('table update', ['Gamma']);
  instance.setState({ search: emptySearch });
  await check('empty table search', []);
  instance.destroy();
  expect(host.querySelector('table')).toBeNull();
});

it('keeps both links outside the named graphic in static table SVGs with and without rows', () => {
  for (const search of ['', emptySearch]) {
    const svg = parseSVG(renderStaticSVG(table, { ...staticOptions, table: { search } }));
    const graphic = expectGraphic(svg, 'Names in the data archive', 'static table', {
      title: chrome.title,
    });
    expectLinks(svg);
    expect(
      [...graphic.querySelectorAll('.oc-table-body text')].map((text) => text.textContent),
    ).toEqual(search ? [] : ['Beta', 'Alpha']);
  }
});

it.each([
  ['table', () => parseSVG(renderStaticSVG(table, staticOptions)), '.oc-table-background'],
  ['Sankey', () => renderSankeySVG(compileSankey(sankey, staticOptions)), '.oc-background'],
  ['geo map', () => parseSVG(renderStaticSVG(map, staticOptions)), 'rect[aria-hidden="true"]'],
] as const)('keeps the %s backdrop and root defs before the graphic', (_name, render, selector) => {
  const svg = render();
  const [backdrop, graphic] = [...svg.children].filter((el) => !el.matches('defs'));
  expect(backdrop.matches(selector)).toBe(true);
  expect(graphic.matches('.oc-graphic[role="img"]')).toBe(true);
  expect(
    [...svg.children]
      .filter((el) => el.matches('defs'))
      .every((defs) =>
        Boolean(defs.compareDocumentPosition(backdrop) & Node.DOCUMENT_POSITION_FOLLOWING),
      ),
  ).toBe(true);
});

it.each([
  [
    'bar list',
    (context: RenderContext) =>
      renderBarListSVG(compileBarList(barlist, staticOptions), { context }),
    '.oc-barlist-rows',
  ],
  [
    'geo map',
    (context: RenderContext) => renderMapSVG(compileGeoMap(map, staticOptions), { context }),
    '.oc-map-group',
  ],
  [
    'Sankey',
    (context: RenderContext) =>
      renderSankeySVG(compileSankey(sankey, staticOptions), undefined, context),
    '.oc-sankey-nodes',
  ],
  [
    'tile map',
    (context: RenderContext) =>
      renderTileMapSVG(compileTileMap(tilemap, staticOptions), { context }),
    '.oc-tilemap-tiles',
  ],
] as const)('moves the %s mark layer out only when the render context opts into navigation', (_name, render, layer) => {
  const parents = [undefined, true, 'true'].map((navigable) => {
    const context = createRenderContext({
      navigable: typeof navigable === 'boolean' ? navigable : undefined,
    });
    if (typeof navigable === 'string') Reflect.set(context, 'navigable', navigable);
    const svg = render(context);
    const marks = svg.querySelector(layer)!;
    return marks.parentElement === svg ? 'root' : marks.parentElement?.getAttribute('class');
  });
  expect(parents).toEqual(['oc-graphic', 'root', 'oc-graphic']);
});

it('puts linked tile-map chrome and the gradient key in the graphic on screen and in static SVG', () => {
  const host = createContainer();
  const instance = createTileMap(host, tilemap, options);
  cleanup.push(() => instance.destroy());
  for (const svg of [
    host.querySelector('svg')!,
    parseSVG(renderStaticSVG(tilemap, staticOptions)),
  ]) {
    const graphic = svg.querySelector('.oc-graphic')!;
    expect(
      [...graphic.querySelectorAll('.oc-title, .oc-subtitle, .oc-tilemap-legend text')].map(
        (text) => text.textContent,
      ),
    ).toEqual(['Test figure', 'Measured values', '4', '8', 'No data']);
    expect(
      [...svg.querySelectorAll('a[href]')].map((link) => graphic.compareDocumentPosition(link)),
    ).toEqual([Node.DOCUMENT_POSITION_FOLLOWING, Node.DOCUMENT_POSITION_FOLLOWING]);
  }
});

it('puts bar-list group text in the graphic and names the live reference line above the rows', () => {
  const host = createContainer();
  const instance = createBarList(host, groupedBarlist, options);
  cleanup.push(() => instance.destroy());
  const live = host.querySelector('svg')!;
  const staticSvg = parseSVG(renderStaticSVG(groupedBarlist, staticOptions));
  for (const svg of [live, staticSvg]) {
    const graphic = svg.querySelector('.oc-graphic')!;
    expect(
      [...graphic.querySelectorAll('.oc-title, .oc-subtitle, .oc-barlist-group-label')].map(
        (text) => text.textContent,
      ),
    ).toEqual(['Test figure', 'Measured values', 'First', 'Second']);
    expect(graphic.querySelector('.oc-barlist-group-rule')).not.toBeNull();
  }
  const overlay = live.querySelector('g[role="img"][aria-label="Reference line: Baseline"]');
  expect(overlay?.querySelector('.oc-barlist-refline')).not.toBeNull();
  expect(overlay?.querySelector('text')?.textContent).toBe('Baseline');
  expect(hasFocusableDescendant(overlay!)).toBe(false);
  expect(live.querySelector('.oc-barlist-rows')?.compareDocumentPosition(overlay!)).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  );
  expect(
    staticSvg.querySelector('.oc-graphic .oc-barlist-refline')?.nextElementSibling?.textContent,
  ).toBe('Baseline');
});

it('preserves theme-colored tracks and row metadata in a detached bar-list export', () => {
  const host = createContainer();
  const instance = createBarList(host, barlist, { ...options, darkMode: 'force' });
  cleanup.push(() => instance.destroy());
  const theme = resolveTheme({ colors: { text: '#ba2345' } });
  const svg = parseSVG(instance.export('svg', { theme }));
  expect(svg.classList.contains('oc-dark')).toBe(true);
  expect(svg.querySelector('style[data-oc-theme]')?.textContent).toContain('--oc-text: #ba2345');
  expect(svg.style.color).toBe('var(--oc-text)');
  const rows = svg.querySelectorAll('.oc-graphic .oc-barlist-row');
  expect(
    [...rows].map((row) => ({
      label: row.getAttribute('aria-label'),
      key: row.getAttribute('data-key'),
      track: row.querySelector('.oc-barlist-track')?.getAttribute('fill'),
      barTitle: row.querySelector('.oc-barlist-bar title')?.textContent ?? null,
    })),
  ).toEqual([
    { label: 'Alpha: 8', key: 'Alpha', track: 'currentColor', barTitle: null },
    { label: 'Beta: 4', key: 'Beta', track: 'currentColor', barTitle: null },
  ]);
  expect(
    svg.querySelector('[data-navigation-key], [tabindex], [role="list"], [role="listitem"]'),
  ).toBeNull();
});

it('keeps a decorative playback period above the live tiles with a named layer', () => {
  const host = createContainer();
  const instance = createTileMap(
    host,
    {
      ...tilemap,
      data: [
        { state: 'AK', value: 4, month: '2020-01-01' },
        { state: 'AK', value: 8, month: '2020-02-01' },
      ],
      encoding: {
        state: { field: 'state', type: 'nominal' },
        value: { field: 'value', type: 'quantitative' },
        time: { field: 'month', type: 'temporal' },
      },
      playback: { autoplay: false, period: { position: 'center' } },
    },
    options,
  );
  cleanup.push(() => instance.destroy());
  const svg = host.querySelector('svg')!;
  const tiles = svg.querySelector('.oc-tilemap-tiles');
  const period = svg.querySelector(
    '.oc-playback-overlays[role="img"][aria-label="Playback period"]',
  );
  expect(period?.getAttribute('aria-hidden')).toBe('true');
  expect(tiles?.compareDocumentPosition(period!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expectInvariant(svg, 'tile playback mount');
});
