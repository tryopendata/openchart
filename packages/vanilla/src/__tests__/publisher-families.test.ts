/** Public transaction contract shared by the six publisher mounts beyond the chart/table pilot. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { createBarList } from '../barlist-mount';
import { createGraph } from '../graph-mount';
import { createGeoMap } from '../map-mount';
import { createRace } from '../race-mount';
import { createSankey } from '../sankey-mount';
import { createTileMap } from '../tilemap-mount';

beforeEach(() => {
  const context = new Proxy(
    {},
    {
      get: (_target, member) => (member === 'measureText' ? () => ({ width: 0 }) : () => {}),
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as CanvasRenderingContext2D,
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const families = [
  ['flow/graph-basic', createGraph],
  ['flow/sankey-basic', createSankey],
  ['maps/tile-basic', createTileMap],
  ['comparison/barlist-groups', createBarList],
  ['maps/choropleth-basic', createGeoMap],
  ['change-over-time/race', createRace],
] as const;

it.each(families)('%s only publishes an accepted appearance', (id, create) => {
  const host = document.createElement('div');
  host.getBoundingClientRect = () => new DOMRect(0, 0, 680, 480);
  host.style.setProperty('--oc-title-size', '23px', 'important');
  document.body.append(host);
  const source = fixtures.find((row) => row.id === id)!.spec;
  const spec = {
    ...source,
    animation: false,
    chrome: { title: 'A' },
    ...('race' in source ? { race: { ...source.race, autoplay: false } } : {}),
  };
  const instance = create(host, spec as never, { autoResize: false, darkMode: 'off' });
  const title = () => {
    const el = host.querySelector<HTMLElement>('.oc-title')!;
    return [
      el.textContent?.trim(),
      el.style.fontSize ||
        el.getAttribute('font-size')?.replace(/^(\d+)$/, '$1px') ||
        el.closest<HTMLElement>('.oc-graph-wrapper')?.style.getPropertyValue('--_oc-title-size'),
    ];
  };
  try {
    expect(title()).toEqual(['A', '23px']);
    const appearance = { theme: { chrome: { title: { fontSize: 35 } } } };
    expect(() => instance.update({ ...spec, locale: 5 } as never, { appearance })).toThrow(
      /\/locale/,
    );
    instance.resize();
    expect(title()).toEqual(['A', '23px']);
    instance.update({ ...spec, chrome: { title: 'B' } } as never, { appearance });
    expect(title()).toEqual(['B', '35px']);
    instance.setTheme(null as never);
    expect(title()).toEqual(['B', '35px']);
    host.style.setProperty('--oc-title-size', '29px', 'important');
    instance.refreshTheme();
    expect(title()).toEqual(['B', '35px']);
    instance.setTheme({});
    expect(title()).toEqual(['B', '29px']);
  } finally {
    instance.destroy();
  }
  expect(host.style.getPropertyValue('--oc-title-size')).toBe('29px');
  expect(host.style.getPropertyPriority('--oc-title-size')).toBe('important');
});
