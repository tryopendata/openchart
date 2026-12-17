import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { cleanup, render, waitFor } from '@testing-library/svelte';
import { flushSync } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { DARK_MODE_KEY } from '../context';
import GeoMap from '../GeoMap.svelte';

afterEach(cleanup);
it('forwards and replaces inventory hosts without replacing the SVG', async () => {
  const spec: GeoMapSpec = {
    type: 'map',
    animation: false,
    geo: {
      projection: 'identity',
      features: {
        type: 'Topology',
        objects: {
          regions: {
            type: 'GeometryCollection',
            geometries: [{ type: 'Polygon', id: 'a', properties: {}, arcs: [[0]] }],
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
    data: [{ id: 'a', value: 3 }],
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
    callouts: [
      {
        id: 'note',
        anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
        text: 'Exact custom text',
        minZoom: 2,
      },
    ],
  };
  const first = document.createElement('aside'),
    second = document.createElement('aside');
  const result = render(GeoMap, { props: { spec, labelInventory: { container: first } } });
  await waitFor(() => expect(first.querySelector('details')).not.toBeNull());
  const instance = result.component.getInstance();
  expect(instance?.getCameras().root).toEqual(instance?.getCamera());
  const svg = result.container.querySelector('svg');
  await result.rerender({ spec, labelInventory: { container: second } });
  await waitFor(() => expect(second.querySelector('details')).not.toBeNull());
  expect(first.querySelector('details')).toBeNull();
  expect(result.container.querySelector('svg')).toBe(svg);
  expect(result.container.querySelectorAll('.oc-map-label-inventory')).toHaveLength(1);
  result.unmount();
  expect(second.querySelector('details')).toBeNull();
  expect(result.component.getInstance()).toBeNull();
});

const readerMapSpec: GeoMapSpec = {
  type: 'map',
  animation: false,
  geo: {
    projection: 'identity',
    features: {
      type: 'Topology',
      objects: {
        regions: {
          type: 'GeometryCollection',
          geometries: [{ type: 'Polygon', id: 'a', properties: {}, arcs: [[0]] }],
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
  data: [{ id: 'a', value: 3 }],
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'value', type: 'quantitative' },
  },
  callouts: [
    {
      id: 'note',
      anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
      text: 'Exact custom text',
      minZoom: 2,
    },
  ],
};
it('keeps map reader pins through host and callback replacement without controlled echo', async () => {
  const first = document.createElement('aside'),
    second = document.createElement('aside'),
    before = vi.fn(),
    after = vi.fn();
  const result = render(GeoMap, {
    props: { spec: readerMapSpec, reader: { panel: { container: first } }, onreaderchange: before },
  });
  await waitFor(() => expect(first.querySelector('.oc-reader-panel')).not.toBeNull());
  const root = result.container.querySelector('.oc-map-inspect-places')!;
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  root.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const state = before.mock.calls.at(
    -1,
  )![0] as import('@opendata-ai/openchart-core').GeoReaderSelection;
  expect(state.pinned).toHaveLength(1);
  const svg = result.container.querySelector('svg');
  await result.rerender({
    spec: readerMapSpec,
    reader: { panel: { container: second } },
    readerSelection: state,
    onreaderchange: after,
  });
  expect(result.container.querySelector('svg')).toBe(svg);
  expect(after).not.toHaveBeenCalled();
  expect(first.querySelector('.oc-reader-panel')).toBeNull();
  expect(second.textContent).toContain('A:');
  result.unmount();
  expect(second.querySelector('.oc-reader-panel')).toBeNull();
});

it('forwards scoped camera metadata through getInstance and cleans up the handle', async () => {
  const changed = vi.fn();
  const spec: GeoMapSpec = {
    ...readerMapSpec,
    geo: {
      ...readerMapSpec.geo,
      insets: [
        {
          id: 'copy',
          label: 'Copy',
          featureIds: ['a'],
          placement: 'bottom-left',
          width: 120,
          removeFromMain: false,
        },
      ],
    },
  };
  const result = render(GeoMap, { props: { spec, oncamerachange: changed } });
  await waitFor(() => expect(result.component.getInstance()?.getCameras().copy).toBeDefined());
  const instance = result.component.getInstance()!;
  const camera = { ...instance.getCamera('copy'), k: 2 };
  instance.setCamera(camera, { viewId: 'copy' });
  expect(changed).toHaveBeenLastCalledWith(camera, { viewId: 'copy' });
  result.unmount();
  expect(result.component.getInstance()).toBeNull();
});

it.each([
  'prop',
  'provider',
] as const)('restyles from %s dark mode in place, keeping the camera and focused state', async (source) => {
  const mode = writable<'off' | 'force'>('off');
  const initialDarkMode: 'off' = 'off';
  const reactiveMode = fromStore(mode);
  const cameras: unknown[] = [];
  const view = render(GeoMap, {
    props: {
      spec: { ...readerMapSpec, geo: { ...readerMapSpec.geo, zoom: true } },
      oncamerachange: (camera: unknown) => cameras.push(camera),
      ...(source === 'prop' ? { darkMode: initialDarkMode } : {}),
    },
    context: new Map([[DARK_MODE_KEY, () => reactiveMode.current]]),
  });
  onTestFinished(() => view.unmount());
  await waitFor(() => expect(view.container.querySelector('svg')).not.toBeNull());
  const instance = view.component.getInstance()!;
  const cameraTransform = () =>
    view.container.querySelector('.oc-map-camera')?.getAttribute('transform');
  const region = () => view.container.querySelector<SVGElement>('[data-feature-id="a"]')!;
  const zoomed = { cx: 40, cy: 60, k: 2 };
  instance.setCamera(zoomed);
  region().focus();
  expect(cameras).toEqual([zoomed]);
  expect(view.container.querySelector('.oc-dark')).toBeNull();
  const centerY = instance.layout.mapSize.height / 2;
  const transformed = `translate(280 ${centerY}) scale(2) translate(-40 -60)`;
  expect(cameraTransform()).toBe(transformed);

  if (source === 'prop') await view.rerender({ darkMode: 'force' });
  else flushSync(() => mode.set('force'));

  expect(view.container.querySelector('.oc-dark')).not.toBeNull();
  expect(cameraTransform()).toBe(transformed);
  expect(instance.getCamera()).toEqual(zoomed);
  expect(document.activeElement).toBe(region());
  expect(cameras).toEqual([zoomed]);
});
