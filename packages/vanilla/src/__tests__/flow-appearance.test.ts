/**
 * Sankey, bar list and tile map draw, measure and export with one committed appearance:
 * the typed theme and mode a host passes plus the publisher CSS accepted with them. Every
 * action that reads publisher CSS (create, update, setTheme, refreshTheme, resize and an
 * observed publisher change) commits a new sample only after the figure compiles, and keeps
 * focus, a waiting entrance and tile playback through the redraw.
 *
 * happy-dom computes custom properties from stylesheet rules that match the element itself,
 * not inherited ones, so publisher inputs here are rules on the container's class or a
 * descendant selector.
 */

import type { CompileDiagnostic } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { createBarList } from '../barlist-mount';
import type { PlaybackController } from '../playback/types';
import { createSankey } from '../sankey-mount';
import { ExportRequestError } from '../settled-export';
import { createTileMap } from '../tilemap-mount';
import { setObserverFactory } from '../visibility';

/** The public surface the three families share. */
interface FlowInstance {
  update(spec: never, options?: { appearance?: unknown }): void;
  setTheme(options: never): void;
  refreshTheme(): void;
  resize(): void;
  export(format: never, options?: never): string | Promise<Blob> | Promise<string>;
  destroy(): void;
}
type Create = (host: HTMLElement, spec: never, options?: never) => FlowInstance;

const families = [
  {
    family: 'sankey',
    id: 'flow/sankey-basic',
    create: createSankey as unknown as Create,
    mark: '.oc-sankey-node',
    identity: 'data-node-id',
  },
  {
    family: 'bar list',
    id: 'comparison/barlist-groups',
    create: createBarList as unknown as Create,
    mark: '.oc-barlist-row[role="listitem"]',
    identity: 'data-key',
  },
  {
    family: 'tile map',
    id: 'maps/tile-basic',
    create: createTileMap as unknown as Create,
    mark: '.oc-tilemap-tile',
    identity: 'data-state',
  },
] as const;

const typed = (fontSize: unknown) => ({ theme: { chrome: { title: { fontSize } } } }) as never;
const INVALID_TITLE_PATH = '/options/theme/chrome/title/fontSize';

const sheets: HTMLStyleElement[] = [];
const mounted: FlowInstance[] = [];

beforeEach(() => {
  const context = new Proxy(
    {},
    { get: (_target, member) => (member === 'measureText' ? () => ({ width: 0 }) : () => {}) },
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  for (const instance of mounted.splice(0)) instance.destroy();
  for (const sheet of sheets.splice(0)) sheet.remove();
  setObserverFactory(null);
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** A stylesheet the test can edit in place, which no publisher signal observes. */
function publisherSheet(css: string): HTMLStyleElement {
  const sheet = document.createElement('style');
  sheet.textContent = css;
  document.head.append(sheet);
  sheets.push(sheet);
  return sheet;
}

function fixture(id: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const source = fixtures.find((row) => row.id === id)!.spec;
  return { ...source, animation: false, chrome: { title: 'A' }, ...overrides };
}

/** A `.pub` host inside a `<section>`, so ancestor rules can target it. */
function mountIn(section: HTMLElement, create: Create, spec: unknown, options: object = {}) {
  const host = document.createElement('div');
  host.className = 'pub';
  host.getBoundingClientRect = () => new DOMRect(0, 0, 680, 480);
  section.append(host);
  const instance = create(host, spec as never, { autoResize: false, ...options } as never);
  mounted.push(instance);
  return { host, instance };
}

function mountPublished(create: Create, spec: unknown, options: object = {}) {
  const section = document.createElement('section');
  document.body.append(section);
  return { section, ...mountIn(section, create, spec, options) };
}

/** The title text and the size it paints at, whichever way the family writes it. */
function titleOf(root: ParentNode): [string | undefined, string | undefined] {
  const el = root.querySelector<SVGElement>('.oc-title');
  const attr = el?.getAttribute('font-size');
  return [el?.textContent?.trim(), el?.style.fontSize || (attr ? `${attr}px` : undefined)];
}

async function exportedTitle(instance: FlowInstance) {
  const svg = (await instance.export('svg' as never)) as string;
  return titleOf(new DOMParser().parseFromString(svg, 'image/svg+xml'));
}

describe.each(families)('$family appearance', ({ id, create, mark, identity }) => {
  it('restyles when an ancestor publisher scope changes, and exports the accepted sample', async () => {
    publisherSheet(`
      .pub { --oc-title-size: 31px }
      [data-edition="evening"] .pub { --oc-title-size: 20px }
    `);
    const { section, host, instance } = mountPublished(create, fixture(id));
    expect(titleOf(host)).toEqual(['A', '31px']);

    section.dataset.edition = 'evening';
    await vi.waitFor(() => expect(titleOf(host)).toEqual(['A', '20px']));
    expect(await exportedTitle(instance)).toEqual(['A', '20px']);
  });

  it('keeps the accepted sample until refreshTheme, and explicit options outrank publisher CSS', () => {
    const sheet = publisherSheet('.pub { --oc-title-size: 31px }');
    const { host, instance } = mountPublished(create, fixture(id));
    sheet.textContent = '.pub { --oc-title-size: 18px }';
    expect(titleOf(host)).toEqual(['A', '31px']);

    instance.refreshTheme();
    expect(titleOf(host)).toEqual(['A', '18px']);

    instance.setTheme(typed(34));
    sheet.textContent = '.pub { --oc-title-size: 22px }';
    instance.refreshTheme();
    instance.update(fixture(id, { chrome: { title: 'B' } }) as never);
    expect(titleOf(host)).toEqual(['B', '34px']);

    instance.update(fixture(id, { chrome: { title: 'B' } }) as never, { appearance: {} });
    expect(titleOf(host)).toEqual(['B', '22px']);
  });

  it('re-reads publisher CSS on resize', () => {
    const sheet = publisherSheet('.pub { --oc-title-size: 31px }');
    const { host, instance } = mountPublished(create, fixture(id));
    sheet.textContent = '.pub { --oc-title-size: 18px }';
    instance.resize();
    expect(titleOf(host)).toEqual(['A', '18px']);
  });

  it('switches mode with setTheme and setTheme({}) returns to light', () => {
    const { host, instance } = mountPublished(create, fixture(id));
    instance.setTheme({ darkMode: 'force' } as never);
    expect(host.classList.contains('oc-dark')).toBe(true);
    instance.setTheme({} as never);
    expect(host.classList.contains('oc-dark')).toBe(false);
  });

  it('keeps the committed appearance for a non-object update appearance', () => {
    const { host, instance } = mountPublished(create, fixture(id), typed(28));
    instance.update(fixture(id, { chrome: { title: 'B' } }) as never, { appearance: 5 });
    expect(titleOf(host)).toEqual(['B', '28px']);
  });

  it('keeps keyboard focus on the same mark through a restyle', () => {
    const { host, instance } = mountPublished(create, fixture(id));
    const target = host.querySelectorAll<SVGElement>(mark)[1]!;
    const key = target.getAttribute(identity);
    target.focus();
    expect(document.activeElement).toBe(target);

    instance.setTheme(typed(30));
    const focused = document.activeElement as Element;
    expect(focused).not.toBe(target);
    expect(host.contains(focused)).toBe(true);
    expect(focused.getAttribute(identity)).toBe(key);
  });

  it('stops reading the publisher after destroy', async () => {
    publisherSheet(`
      .pub { --oc-title-size: 31px }
      [data-edition="evening"] .pub { --oc-title-size: 20px }
    `);
    const { section, host: live } = mountPublished(create, fixture(id));
    const { host: retired, instance } = mountIn(section, create, fixture(id));
    instance.destroy();
    const reads = vi.spyOn(window, 'getComputedStyle');

    section.dataset.edition = 'evening';
    // The live sibling shares the scope, so its restyle shows the change was delivered.
    await vi.waitFor(() => expect(titleOf(live)).toEqual(['A', '20px']));
    expect(reads.mock.calls.filter(([el]) => el === retired)).toEqual([]);
    expect(retired.innerHTML).toBe('');
  });

  it('keeps the view, appearance and export through a rejected combined update, then retries', async () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const diagnostics: CompileDiagnostic[] = [];
    const { host, instance } = mountPublished(create, fixture(id), {
      onDiagnostic: (diagnostic: CompileDiagnostic) => diagnostics.push(diagnostic),
    });
    const svg = host.querySelector('svg');
    const appearance = { theme: { chrome: { title: { fontSize: 40 } }, colors: { text: 5 } } };

    expect(() =>
      instance.update(fixture(id, { chrome: { title: 'B' }, locale: 5 }) as never, { appearance }),
    ).toThrow(/\/locale/);
    expect(host.querySelector('svg')).toBe(svg);
    expect(diagnostics).toEqual([]);
    instance.resize();
    expect(titleOf(host)).toEqual(['A', '31px']);
    expect(await exportedTitle(instance)).toEqual(['A', '31px']);

    instance.update(fixture(id, { chrome: { title: 'B' } }) as never, { appearance });
    expect(titleOf(host)).toEqual(['B', '40px']);
    expect(diagnostics.map(({ path }) => path)).toEqual(['/options/theme/colors/text']);
  });

  it('reports new compile issues on an in-place spec and theme update', () => {
    const diagnostics: CompileDiagnostic[] = [];
    const spec = fixture(id);
    const theme = { chrome: { title: { fontSize: 31 } } };
    const { host, instance } = mountPublished(create, spec, {
      theme,
      onDiagnostic: (diagnostic: CompileDiagnostic) => diagnostics.push(diagnostic),
    });
    expect(titleOf(host)).toEqual(['A', '31px']);
    theme.chrome.title.fontSize = -1;
    spec.chrome = { title: 'B' };
    instance.update(spec as never);
    instance.resize();
    expect(titleOf(host)).toEqual(['B', '26px']);
    expect(diagnostics.map(({ code, path }) => [code, path])).toEqual([
      ['theme.invalid-override', INVALID_TITLE_PATH],
    ]);
  });

  it('reports an invalid typed leaf once, falling back to publisher CSS', () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const warnings: string[] = [];
    const { host, instance } = mountPublished(create, fixture(id), {
      onWarn: (message: string) => warnings.push(message),
    });
    instance.setTheme(typed('big'));
    instance.setTheme(typed('big'));
    expect(titleOf(host)).toEqual(['A', '31px']);
    instance.resize();
    instance.refreshTheme();
    expect(warnings).toEqual([expect.stringContaining(INVALID_TITLE_PATH)]);
  });

  it('reports an unusable publisher value once after the view is accepted', () => {
    publisherSheet('.pub { --oc-title-size: big }');
    const diagnostics: CompileDiagnostic[] = [];
    const { host, instance } = mountPublished(create, fixture(id), {
      onDiagnostic: (diagnostic: CompileDiagnostic) => diagnostics.push(diagnostic),
    });
    expect(titleOf(host)).toEqual(['A', '26px']);
    instance.resize();
    instance.update(fixture(id, { chrome: { title: 'B' } }) as never);
    expect(diagnostics.map(({ code, path }) => ({ code, path }))).toEqual([
      { code: 'theme.invalid-override', path: expect.stringContaining('--oc-title-size') },
    ]);
  });

  it('refuses to export paint only a page could resolve, after checking the format', () => {
    const spec = fixture(id, { theme: { colors: { text: 'var(--publisher-missing)' } } });
    const { instance } = mountPublished(create, spec);
    expect(() => instance.export('bmp' as never)).toThrow(ExportRequestError);
    expect(() => instance.export('svg' as never)).toThrow(
      /\/theme\/colors\/text.*var\(--publisher-missing\)/,
    );

    instance.update(
      fixture(id, { theme: { colors: { text: 'var(--publisher-missing, #222222)' } } }) as never,
    );
    expect(instance.export('svg' as never)).toContain('<svg');
  });

  it('relays out when a face set by setTheme loads, keeping the explicit appearance', async () => {
    const fonts = Object.getOwnPropertyDescriptor(document, 'fonts');
    let loaded = false;
    let finish = () => {};
    const ready = new Promise<void>((done) => {
      finish = done;
    });
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { check: (font: string) => loaded || !font.includes('PendingFace'), ready },
    });
    try {
      publisherSheet('.pub { --oc-title-size: 31px }');
      const { host, instance } = mountPublished(create, fixture(id));
      instance.setTheme({
        theme: { fonts: { family: 'PendingFace' }, chrome: { title: { fontSize: 34 } } },
      } as never);
      expect(host.dataset.ocFontsState).toBe('pending');
      const drawn = host.dataset.ocRenderGen;

      loaded = true;
      finish();
      await vi.waitFor(() => expect(host.dataset.ocFontsState).toBe('ready'));
      expect(host.dataset.ocRenderGen).not.toBe(drawn);
      expect(titleOf(host)).toEqual(['A', '34px']);
    } finally {
      if (fonts) Object.defineProperty(document, 'fonts', fonts);
      else Object.defineProperty(document, 'fonts', { configurable: true, value: undefined });
    }
  });

  it('keeps a waiting entrance through a restyle and plays a finished one only once', () => {
    vi.useFakeTimers();
    const observer = createFakeObserver();
    setObserverFactory(observer.factory);
    stubPageLayout();
    const { host, instance } = mountPublished(create, fixture(id, { animation: undefined }));
    const svg = () => host.querySelector<SVGSVGElement>('svg')!;
    const playState = () => svg().style.getPropertyValue('--oc-play-state');
    expect(playState()).toBe('paused');

    instance.setTheme(typed(30));
    expect(svg().classList.contains('oc-animate')).toBe(true);
    expect(playState()).toBe('paused');

    observer.fire(host, 1, 400);
    expect(playState()).toBe('');
    instance.refreshTheme();
    expect(svg().classList.contains('oc-animate')).toBe(true);
    vi.runAllTimers();
    expect(svg().classList.contains('oc-animate')).toBe(false);

    instance.setTheme(typed(32));
    expect(svg().classList.contains('oc-animate')).toBe(false);
    expect(titleOf(host)).toEqual(['A', '32px']);
  });
});

describe('tile map playback across appearance changes', () => {
  const months = ['2020-01-01', '2020-02-01', '2020-03-01'];
  const timeSpec = {
    type: 'tilemap',
    chrome: { title: 'A' },
    data: ['CA', 'TX', 'NY'].flatMap((code, index) =>
      months.map((month, period) => ({ code, month, rate: (1 + index) * (1 + 4 * period) })),
    ),
    encoding: {
      state: { field: 'code', type: 'nominal' },
      value: { field: 'rate', type: 'quantitative' },
      time: { field: 'month', type: 'temporal' },
    },
    playback: { autoplay: false },
  };

  it.each([
    ['setTheme', (map: FlowInstance) => map.setTheme(typed(30))],
    ['refreshTheme', (map: FlowInstance) => map.refreshTheme()],
    [
      'update with appearance',
      (map: FlowInstance) => map.update(timeSpec as never, { appearance: typed(30) }),
    ],
  ])('%s keeps the controller, playhead and pause', (_name, restyle) => {
    const { instance } = mountPublished(createTileMap as unknown as Create, timeSpec);
    const controller = (instance as unknown as { playback: PlaybackController }).playback;
    controller.seek(1);
    controller.pause();

    restyle(instance);
    expect((instance as unknown as { playback: PlaybackController }).playback).toBe(controller);
    expect(controller.getState()).toMatchObject({ t: 1, playing: false });
  });
});
