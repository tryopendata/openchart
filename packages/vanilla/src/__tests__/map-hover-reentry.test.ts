import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createGeoMap, type GeoMapInstance, type GeoMapMarkEvent } from '../map-mount';

/** Issue #200's two-region map: two squares in one TopoJSON object. */
const twoRegionSpec = {
  type: 'map',
  animation: false,
  data: [
    { id: 'A', v: 1 },
    { id: 'B', v: 2 },
  ],
  geo: {
    objectKey: 'places',
    projection: 'equalEarth',
    features: {
      type: 'Topology',
      objects: {
        places: {
          type: 'GeometryCollection',
          geometries: [
            { type: 'Polygon', id: 'A', properties: { name: 'A' }, arcs: [[0]] },
            { type: 'Polygon', id: 'B', properties: { name: 'B' }, arcs: [[1]] },
          ],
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
        [
          [20, 0],
          [30, 0],
          [30, 10],
          [20, 10],
          [20, 0],
        ],
      ],
    },
  },
  encoding: {
    key: { field: 'id', type: 'nominal' },
    color: { field: 'v', type: 'quantitative' },
  },
} as unknown as GeoMapSpec;

let instance: GeoMapInstance | undefined;
afterEach(() => {
  instance?.destroy();
  instance = undefined;
});

function mountTwoRegions(clicks: string[] = []) {
  const host = createContainer(480, 320);
  instance = createGeoMap(host, twoRegionSpec, {
    autoResize: false,
    onMarkClick: (event: GeoMapMarkEvent) => clicks.push(String(event.id)),
  });
  const region = (id: string) =>
    host.querySelector<SVGPathElement>(`path.oc-map-feature[data-feature-id="${id}"]`)!;
  return { host, region };
}

/** Count childList mutations under `root` while `act` runs. */
async function countMoves(root: Element, act: () => void): Promise<number> {
  let moves = 0;
  const observer = new MutationObserver((records) => {
    moves += records.filter((record) => record.type === 'childList').length;
  });
  observer.observe(root, { childList: true, subtree: true });
  act();
  await Promise.resolve();
  for (const record of observer.takeRecords()) if (record.type === 'childList') moves += 1;
  observer.disconnect();
  return moves;
}

it('raises a region once when the pointer re-enters it after its own raise', async () => {
  const { host, region } = mountTwoRegions();
  const a = region('A');
  const group = a.parentElement!;
  expect(group.lastElementChild).not.toBe(a);

  const moves = await countMoves(group, () => {
    a.dispatchEvent(new MouseEvent('mouseenter'));
    // The browser re-fires mouseenter on the node the raise just re-appended.
    a.dispatchEvent(new MouseEvent('mouseenter'));
    a.dispatchEvent(new MouseEvent('mouseenter'));
  });

  // One append of the raised node: a remove and an insert record at most.
  expect(moves).toBeGreaterThan(0);
  expect(moves).toBeLessThanOrEqual(2);
  expect(group.lastElementChild).toBe(a);
  expect(a.classList.contains('oc-map-feature--hover')).toBe(true);
  expect(host.querySelectorAll('.oc-map-feature--hover')).toHaveLength(1);
});

it('moving to another region restores the first one and raises the second', () => {
  const { region } = mountTwoRegions();
  const a = region('A');
  const b = region('B');
  const group = a.parentElement!;
  const order = [...group.children];

  a.dispatchEvent(new MouseEvent('mouseenter'));
  a.dispatchEvent(new MouseEvent('mouseenter'));
  b.dispatchEvent(new MouseEvent('mouseenter'));

  expect(a.classList.contains('oc-map-feature--hover')).toBe(false);
  expect(b.classList.contains('oc-map-feature--hover')).toBe(true);
  b.dispatchEvent(new MouseEvent('mouseleave'));
  expect([...group.children]).toEqual(order);
});

it('a click after re-entry reaches onMarkClick once with the region id', () => {
  const clicks: string[] = [];
  const { region } = mountTwoRegions(clicks);
  const a = region('A');
  a.dispatchEvent(new MouseEvent('mouseenter'));
  a.dispatchEvent(new MouseEvent('mouseenter'));
  a.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(clicks).toEqual(['A']);
});

it('keyboard focus still hovers a region without moving it, and Enter activates it', () => {
  const clicks: string[] = [];
  const { region } = mountTwoRegions(clicks);
  const a = region('A');
  const group = a.parentElement!;
  const order = [...group.children];
  a.focus();
  expect(document.activeElement).toBe(a);
  a.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  expect([...group.children]).toEqual(order);
  expect(clicks).toEqual(['A']);
});
