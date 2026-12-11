import type { GeoMapLinesLayer, GeoMapSpec } from '@opendata-ai/openchart-core';
import usStates from 'us-atlas/states-10m.json';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap, type GeoMapMarkEvent, type GeoMapMountOptions } from '../map-mount';
import { createGeoReader } from '../map-reader';

const first = { from: 'A', to: 'B', people: 1200, corridor: 'Coastal' };
const second = { from: 'B', to: 'C', people: 400, corridor: 'Inland' };
const lines: GeoMapLinesLayer = {
  data: [first, second],
  feature: { field: 'from', type: 'nominal', title: 'From' },
  feature2: { field: 'to', type: 'nominal', title: 'To' },
  size: { field: 'people', type: 'quantitative', title: 'People', format: ',' },
  color: { field: 'corridor', type: 'nominal', title: 'Corridor' },
  arrow: true,
};

const spec: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: {
    projection: 'mercator',
    features: {
      type: 'FeatureCollection',
      features: ['A', 'B', 'C'].map((id, index) => {
        const x = -120 + index * 15;
        return {
          type: 'Feature',
          id,
          properties: { name: id },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [x, 35],
                [x + 8, 35],
                [x + 8, 43],
                [x, 43],
                [x, 35],
              ],
            ],
          },
        };
      }),
    },
  },
  data: [],
  encoding: {},
  lines,
};

const firstFields = [
  ['From', 'A'],
  ['To', 'B'],
  ['People', '1,200'],
  ['Corridor', 'Coastal'],
];
const firstEvent = { kind: 'line', id: 'A|B', data: first };

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

function mount(mapSpec = spec, options?: GeoMapMountOptions) {
  const host = createContainer();
  cleanups.push(() => host.remove());
  const map = createGeoMap(host, mapSpec, { autoResize: false, ...options });
  cleanups.unshift(() => map.destroy());
  const line = (key = 'A|B') =>
    [...host.querySelectorAll<SVGGElement>('.oc-map-line')].find(
      (el) => el.getAttribute('data-line-key') === key,
    )!;
  const order = () =>
    [...host.querySelectorAll('.oc-map-lines > .oc-map-line')].map((el) =>
      el.getAttribute('data-line-key'),
    );
  const casingOrder = () =>
    [...host.querySelectorAll('.oc-map-line-casings > .oc-map-line-casing')].map((el) =>
      el.getAttribute('data-line-key'),
    );
  const tooltip = () => {
    const element = host.querySelector<HTMLElement>('.oc-tooltip');
    if (element?.style.display !== 'block') return null;
    return [...element.querySelectorAll('.oc-tooltip-row')].map((row) => [
      row.querySelector('.oc-tooltip-label')?.textContent,
      row.querySelector('.oc-tooltip-value')?.textContent,
    ]);
  };
  return { host, map, line, order, casingOrder, tooltip };
}

function hit(line: Element, event: 'mouseenter' | 'mouseleave' | 'click') {
  line
    .querySelector('.oc-map-line-hit')!
    .dispatchEvent(
      new MouseEvent(event, { bubbles: event === 'click', clientX: 150, clientY: 120 }),
    );
}

it('keeps a surviving hover without announcing it again when onMarkHover updates the map', () => {
  const hovers: Array<GeoMapMarkEvent | null> = [];
  const updated = { ...first, people: 2400 };
  const { host, map, line, tooltip } = mount(spec, {
    onMarkHover(event) {
      hovers.push(event);
      // Bound the reentrant update so a regression reports the emitted events.
      if (event?.data?.people === first.people)
        map.update({ ...spec, lines: { ...lines, data: [updated, second] } });
    },
  });
  hit(line(), 'mouseenter');
  // After a synchronous rebuild the browser can finish the original move on
  // the host and then enter the replacement path at the same coordinates.
  host.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 150, clientY: 120 }));
  hit(line(), 'mouseenter');
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toEqual([
    ['From', 'A'],
    ['To', 'B'],
    ['People', '2,400'],
    ['Corridor', 'Coastal'],
  ]);
  expect(hovers).toEqual([firstEvent]);
  hit(line(), 'mouseleave');
  expect(hovers).toEqual([firstEvent, null]);
});

it('dismisses a restored pointer hover when the pointer moves over the map background', () => {
  const keyedLines: GeoMapLinesLayer = {
    ...lines,
    key: { field: 'route', type: 'nominal' },
    data: [
      { ...first, route: 'route' },
      { ...second, route: 'other' },
    ],
  };
  const { host, map, line, order, tooltip } = mount({ ...spec, lines: keyedLines });
  hit(line('route'), 'mouseenter');
  map.update({
    ...spec,
    lines: { ...keyedLines, data: [{ ...first, from: 'C', route: 'route' }, keyedLines.data[1]] },
  });
  expect(line('route').classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toEqual([
    ['From', 'C'],
    ['To', 'B'],
    ['People', '1,200'],
    ['Corridor', 'Coastal'],
  ]);
  // Once reprojected, the hit path never receives a native mouseleave here.
  host.querySelector('svg.oc-map')!.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
  expect(line('route').classList.contains('oc-map-line--hover')).toBe(false);
  expect(order()).toEqual(['route', 'other']);
  expect(tooltip()).toBeNull();
});

it('preserves line hover and keyboard focus when the root gains or loses a view scope', () => {
  const single: GeoMapSpec = {
    ...spec,
    geo: { features: usStates, projection: 'albersUsa' },
    lines: { ...lines, data: [{ ...first, from: '06', to: '48' }] },
  };
  const scoped: GeoMapSpec = { ...single, geo: { ...single.geo, objectKey: 'states' } };
  const { map, line, tooltip } = mount(single);
  const flow = () => line('06|48');
  const fields = [
    ['From', '06'],
    ['To', '48'],
    ['People', '1,200'],
    ['Corridor', 'Coastal'],
  ];
  hit(flow(), 'mouseenter');
  for (const next of [scoped, single]) {
    map.update(next);
    expect(flow().classList.contains('oc-map-line--hover')).toBe(true);
    expect(tooltip()).toEqual(fields);
  }
  hit(flow(), 'mouseleave');

  flow().focus();
  for (const [next, key] of [
    [scoped, 'view:root:line:06|48'],
    [single, 'line:06|48'],
  ] as const) {
    map.update(next);
    expect(document.activeElement?.getAttribute('data-navigation-key')).toBe(key);
    expect(flow().classList.contains('oc-map-line--hover')).toBe(true);
    expect(tooltip()).toEqual(fields);
  }
});

it('keeps an Escape-dismissed tooltip hidden through re-renders while the line stays highlighted', () => {
  const { host, map, line, tooltip } = mount();
  hit(line(), 'mouseenter');
  expect(tooltip()).toEqual(firstFields);
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(tooltip()).toBeNull();
  map.resize();
  map.setTheme({ darkMode: 'force' });
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toBeNull();
  host
    .querySelector('.oc-map-line--hover .oc-map-line-hit')!
    .dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
  expect(tooltip()).toEqual(firstFields);
});

it('treats non-function callback options from JavaScript as absent', () => {
  const options: GeoMapMountOptions = {};
  Reflect.set(options, 'onMarkHover', false);
  Reflect.set(options, 'onMarkClick', 'select');
  const { line, tooltip } = mount(spec, options);
  expect(() => hit(line(), 'mouseenter')).not.toThrow();
  expect(tooltip()).toEqual(firstFields);
  expect(() => hit(line(), 'click')).not.toThrow();
  expect(() => hit(line(), 'mouseleave')).not.toThrow();
  expect(tooltip()).toBeNull();
});

it('raises a hovered flow and its casing, shows its fields, and restores the original order on leave', () => {
  const hovers: Array<GeoMapMarkEvent | null> = [];
  const clicks: GeoMapMarkEvent[] = [];
  const { line, order, casingOrder, tooltip } = mount(spec, {
    onMarkHover: (event) => hovers.push(event),
    onMarkClick: (event) => clicks.push(event),
  });
  expect(order()).toEqual(['A|B', 'B|C']);
  expect(casingOrder()).toEqual(['A|B', 'B|C']);
  hit(line(), 'mouseenter');
  hit(line(), 'mouseenter'); // Browsers can re-enter after the raise.
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(order()).toEqual(['B|C', 'A|B']);
  expect(casingOrder()).toEqual(['B|C', 'A|B']);
  expect(tooltip()).toEqual(firstFields);
  hit(line(), 'click');
  expect(clicks).toEqual([firstEvent]);
  hit(line(), 'mouseleave');
  expect(line().classList.contains('oc-map-line--hover')).toBe(false);
  expect(order()).toEqual(['A|B', 'B|C']);
  expect(casingOrder()).toEqual(['A|B', 'B|C']);
  expect(tooltip()).toBeNull();
  expect(hovers).toEqual([firstEvent, null]);
});

it('activates an inspectable zero-width flow with the keyboard', () => {
  const clicked: GeoMapMarkEvent[] = [];
  const { host, line } = mount(
    {
      ...spec,
      lines: {
        ...lines,
        size: {
          field: 'people',
          type: 'quantitative',
          scale: { domain: [400, 1200], range: [0, 12] },
        },
      },
    },
    { onMarkClick: (event) => clicked.push(event) },
  );
  const zero = line('B|C');
  zero.focus();
  expect(document.activeElement?.getAttribute('data-line-key')).toBe('B|C');
  expect(zero.querySelector('.oc-map-line-path')).toBeNull();
  expect(zero.querySelector('.oc-map-line-hit')?.getAttribute('stroke-width')).toBe('8');
  expect(host.querySelector('.oc-map-line-casing[data-line-key="B|C"]')).toBeNull();
  zero.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect(clicked).toEqual([{ kind: 'line', id: 'B|C', data: second }]);
});

it('reports root view scope on pointer hover and click and exposes the scoped navigation key', () => {
  const row = { from: '06', to: '48', people: 1800, corridor: 'Interstate' };
  const hovers: Array<GeoMapMarkEvent | null> = [];
  const clicks: GeoMapMarkEvent[] = [];
  const { line, tooltip } = mount(
    {
      ...spec,
      geo: { features: usStates, objectKey: 'states', projection: 'albersUsa' },
      lines: { ...lines, data: [row] },
    },
    { onMarkHover: (event) => hovers.push(event), onMarkClick: (event) => clicks.push(event) },
  );
  const flow = line('06|48');
  expect(flow.getAttribute('data-navigation-key')).toBe('view:root:line:06|48');
  hit(flow, 'mouseenter');
  expect(tooltip()).toEqual([
    ['From', '06'],
    ['To', '48'],
    ['People', '1,800'],
    ['Corridor', 'Interstate'],
  ]);
  hit(flow, 'click');
  hit(flow, 'mouseleave');
  const expected = { kind: 'line', id: '06|48', viewId: 'root', data: row };
  expect(hovers).toEqual([expected, null]);
  expect(clicks).toEqual([expected]);
});

it('navigates features, then lines in draw order, then points and activates a line with Enter', () => {
  const clicks: GeoMapMarkEvent[] = [];
  const { host, map, order } = mount(
    {
      ...spec,
      points: {
        data: [{ place: 'C' }],
        feature: { field: 'place', type: 'nominal' },
        key: { field: 'place', type: 'nominal' },
      },
    },
    { onMarkClick: (event) => clicks.push(event) },
  );
  host.querySelector<SVGElement>('[data-navigation-key][tabindex="0"]')!.focus();
  const focusedKey = () => document.activeElement?.getAttribute('data-navigation-key');
  const navigate = (key: string) =>
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  const visited = [focusedKey()];
  for (let step = 0; step < 5; step++) {
    navigate('ArrowRight');
    visited.push(focusedKey());
  }
  expect(visited).toEqual([
    'feature:A',
    'feature:B',
    'feature:C',
    'line:A|B',
    'line:B|C',
    'point:C',
  ]);
  navigate('ArrowLeft');
  navigate('ArrowLeft');
  map.resize();
  navigate('Enter');
  expect(focusedKey()).toBe('line:A|B');
  expect(clicks).toEqual([firstEvent]);
  expect(order()).toEqual(['A|B', 'B|C']);
});

it('restores hover after setTheme, update and resize and reads updated tooltip data', () => {
  const { host, map, line, order, tooltip } = mount();
  const expectHovered = (fields: string[][]) => {
    expect(line().classList.contains('oc-map-line--hover')).toBe(true);
    expect(order()).toEqual(['B|C', 'A|B']);
    expect(tooltip()).toEqual(fields);
  };
  hit(line(), 'mouseenter');
  map.setTheme({ darkMode: 'force' });
  expect(host.classList.contains('oc-dark')).toBe(true);
  expectHovered(firstFields);

  map.update({ ...spec, lines: { ...lines, data: [{ ...first, people: 2350 }, second] } });
  const updated = [
    ['From', 'A'],
    ['To', 'B'],
    ['People', '2,350'],
    ['Corridor', 'Coastal'],
  ];
  expectHovered(updated);
  map.resize();
  expectHovered(updated);
  hit(line(), 'click'); // Both callbacks are optional.
  hit(line(), 'mouseleave');
  expect(order()).toEqual(['A|B', 'B|C']);
  expect(tooltip()).toBeNull();
});

it('keeps the highlight but shows no tooltip when the descriptor is missing', () => {
  const { map, line, tooltip } = mount();
  // Phase 1 emits a descriptor for every compiled line, so simulate a missing entry.
  map.layout.tooltipDescriptors.delete('line:A|B');
  hit(line('B|C'), 'mouseenter');
  expect(tooltip()).toEqual([
    ['From', 'B'],
    ['To', 'C'],
    ['People', '400'],
    ['Corridor', 'Inland'],
  ]);
  hit(line(), 'mouseenter');
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toBeNull();
});

it('restores hover on duplicate keys containing quotes, hashes and spaces, and on empty keys', () => {
  const key = 'Coast "West" #1';
  const { map, line, order, tooltip } = mount({
    ...spec,
    lines: {
      ...lines,
      key: { field: 'route', type: 'nominal' },
      data: [
        { ...second, route: key },
        { ...first, route: key },
        { ...second, route: '' },
      ],
    },
  });
  expect(order()).toEqual([`${key}#2`, key, '']);
  hit(line(`${key}#2`), 'mouseenter');
  map.setTheme({ darkMode: 'force' });
  expect(line(`${key}#2`).classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toEqual(firstFields);
  hit(line(`${key}#2`), 'mouseleave');
  expect(order()).toEqual([`${key}#2`, key, '']);
  hit(line(''), 'mouseenter');
  map.setTheme({ darkMode: 'off' });
  expect(line('').classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toEqual([
    ['From', 'B'],
    ['To', 'C'],
    ['People', '400'],
    ['Corridor', 'Inland'],
  ]);
});

it('arms the entrance for flows over a basemap and when every region has no data', () => {
  const { host, line, order } = mount({ ...spec, animation: true });
  expect(host.querySelector('svg.oc-map')?.classList.contains('oc-animate')).toBe(true);
  hit(line(), 'mouseenter');
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(order()).toEqual(['A|B', 'B|C']);
  const missingFills = mount({
    ...spec,
    animation: true,
    data: [{ id: 'outside', value: 1 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  });
  expect(missingFills.host.querySelector('svg.oc-map')?.classList.contains('oc-animate')).toBe(
    true,
  );
});

it('keeps the line raised and its tooltip open as the region playback period changes', () => {
  const { map, line, order, tooltip } = mount({
    ...spec,
    data: [
      { id: 'A', value: 1, year: '2020-01-01' },
      { id: 'A', value: 2, year: '2021-01-01' },
    ],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
      time: { field: 'year', type: 'temporal' },
    },
    playback: { autoplay: false },
  });
  hit(line(), 'mouseenter');
  map.playback!.seek(1);
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(order()).toEqual(['B|C', 'A|B']);
  expect(tooltip()).toEqual(firstFields);
});

it('clears a removed hovered line and keeps the valid hover after an invalid update', () => {
  const { map, line, order, tooltip } = mount();
  hit(line(), 'mouseenter');
  expect(() =>
    map.update({ ...spec, lines: { ...lines, feature2: { field: 'missing', type: 'nominal' } } }),
  ).toThrow(/missing/);
  expect(line().classList.contains('oc-map-line--hover')).toBe(true);
  expect(tooltip()).toEqual(firstFields);
  map.update({ ...spec, lines: { ...lines, data: [second] } });
  expect(order()).toEqual(['B|C']);
  expect(line('B|C').classList.contains('oc-map-line--hover')).toBe(false);
  expect(tooltip()).toBeNull();
});

it('removes pointer and keyboard listeners on destroy', () => {
  const hovers: Array<GeoMapMarkEvent | null> = [];
  const clicks: GeoMapMarkEvent[] = [];
  const { host, map, line } = mount(spec, {
    onMarkHover: (event) => hovers.push(event),
    onMarkClick: (event) => clicks.push(event),
  });
  const flow = line();
  hit(flow, 'mouseenter');
  map.destroy();
  for (const event of ['mouseenter', 'click', 'mouseleave'] as const) hit(flow, event);
  flow.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(hovers).toEqual([firstEvent, null]);
  expect(clicks).toEqual([]);
  expect(host.querySelector('.oc-map, .oc-tooltip')).toBeNull();
});

it('suspends mark interactions while the map reader owns them and rewires after release', () => {
  const hovers: Array<GeoMapMarkEvent | null> = [];
  const clicks: GeoMapMarkEvent[] = [];
  const { host, map, line, order, tooltip } = mount(spec, {
    onMarkHover: (event) => hovers.push(event),
    onMarkClick: (event) => clicks.push(event),
  });
  hit(line(), 'mouseenter');
  const reader = createGeoReader(host, map, spec, () => {});
  cleanups.unshift(() => reader.destroy());
  const pointerEvents = () =>
    line().querySelector('.oc-map-line-hit')?.getAttribute('pointer-events');
  expect(pointerEvents()).toBe('none');
  map.resize();
  expect(pointerEvents()).toBe('none');
  hit(line(), 'mouseenter');
  hit(line(), 'click');
  expect(order()).toEqual(['A|B', 'B|C']);
  expect(tooltip()).toBeNull();
  expect(hovers).toEqual([firstEvent, null]);
  expect(clicks).toEqual([]);

  reader.destroy();
  expect(pointerEvents()).toBe('stroke');
  hit(line(), 'mouseenter');
  hit(line(), 'click');
  expect(order()).toEqual(['B|C', 'A|B']);
  expect(tooltip()).toEqual(firstFields);
  expect(hovers).toEqual([firstEvent, null, firstEvent]);
  expect(clicks).toEqual([firstEvent]);
});
