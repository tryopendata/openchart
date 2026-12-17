/**
 * A mounted table draws, measures and exports with one committed appearance:
 * the typed theme and dark mode a host passes, plus the publisher CSS sample
 * accepted with them. Every action that reads publisher CSS (create, update,
 * setTheme, refreshTheme, resize, a publisher change) commits a new sample only
 * after the table compiles; reader redraws reuse the committed one.
 *
 * happy-dom computes custom properties from inline styles and stylesheet rules
 * that match the element itself, but not inherited ones, so publisher inputs
 * here are stylesheet rules on the container's class or a descendant selector.
 */

import type { CompileDiagnostic, TableSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createFakeObserver, stubPageLayout } from '../__test-fixtures__/visibility';
import { createTable, type TableInstance, type TableMountOptions } from '../table-mount';
import { setObserverFactory } from '../visibility';

/** The engine's light-mode default title size, with no typed or publisher input. */
const DEFAULT_TITLE_PX = '26px';

const spec: TableSpec = {
  type: 'table',
  animation: false,
  chrome: { title: 'Weekly riders' },
  data: Array.from({ length: 30 }, (_, i) => ({
    name: `Person ${String(i + 1).padStart(2, '0')}`,
    trips: (i * 17 + 3) % 100,
  })),
  columns: [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'trips', label: 'Trips', sortable: true },
  ],
  pagination: { pageSize: 10 },
  search: true,
};

const typed = (fontSize: unknown) => ({ theme: { chrome: { title: { fontSize } } } }) as never;

const sheets: HTMLStyleElement[] = [];
const tables: TableInstance[] = [];

/** A stylesheet the test can edit in place, which no publisher signal observes. */
function publisherSheet(css: string): HTMLStyleElement {
  const sheet = document.createElement('style');
  sheet.textContent = css;
  document.head.append(sheet);
  sheets.push(sheet);
  return sheet;
}

/** A `.pub` table inside a `<section>`, so ancestor rules can target it. */
function mountPublished(tableSpec: TableSpec = spec, options: TableMountOptions = {}) {
  const container = createContainer();
  const section = document.createElement('section');
  container.replaceWith(section);
  section.append(container);
  container.className = 'pub';
  const table = createTable(container, tableSpec, { autoResize: false, ...options });
  tables.push(table);
  return { container, section, table };
}

/** The title size the live table paints with. */
function liveTitle(container: HTMLElement): string {
  const wrapper = container.querySelector<HTMLElement>('.oc-table-wrapper');
  return wrapper?.style.getPropertyValue('--oc-title-computed-size') ?? '';
}

/** The title size in an SVG export of `state`. */
async function exportedTitle(table: TableInstance, state?: 'current' | 'initial') {
  const svg = await table.export('svg', { embedFonts: false, state });
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  return `${doc.querySelector('.oc-title')?.getAttribute('font-size')}px`;
}

/** First-column text of the drawn rows. */
function drawnNames(container: HTMLElement): string[] {
  return [...container.querySelectorAll('tbody tr')].map(
    (row) => row.querySelector('td')?.textContent ?? '',
  );
}

afterEach(() => {
  for (const table of tables.splice(0)) table.destroy();
  for (const sheet of sheets.splice(0)) sheet.remove();
  setObserverFactory(null);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('table publisher sample', () => {
  it('draws publisher CSS from the first render and exports it in both states', async () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    expect(liveTitle(container)).toBe('31px');
    expect(await exportedTitle(table, 'current')).toBe('31px');
    expect(await exportedTitle(table, 'initial')).toBe('31px');
  });

  it('keeps the view and exports on the accepted sample until refreshTheme reads an edited sheet', async () => {
    const sheet = publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    sheet.textContent = '.pub { --oc-title-size: 30px }';
    table.setState({ page: 1 });
    expect(liveTitle(container)).toBe('31px');
    expect(await exportedTitle(table, 'current')).toBe('31px');
    expect(await exportedTitle(table, 'initial')).toBe('31px');

    table.refreshTheme();
    expect(liveTitle(container)).toBe('30px');
    expect(await exportedTitle(table, 'current')).toBe('30px');
    expect(await exportedTitle(table, 'initial')).toBe('30px');
  });

  it('re-reads publisher CSS on resize', () => {
    const sheet = publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    sheet.textContent = '.pub { --oc-title-size: 18px }';
    table.resize();
    expect(liveTitle(container)).toBe('18px');
  });

  it('falls back to the default title for an unusable publisher size', async () => {
    publisherSheet('.pub { --oc-title-size: big }');
    const { container, table } = mountPublished();
    expect(liveTitle(container)).toBe(DEFAULT_TITLE_PX);
    expect(await exportedTitle(table)).toBe(DEFAULT_TITLE_PX);
  });

  it('restyles when a publisher scope on an ancestor changes, keeping reader state', async () => {
    publisherSheet(`
      .pub { --oc-title-size: 31px }
      [data-edition="evening"] .pub { --oc-title-size: 20px }
    `);
    const { container, section, table } = mountPublished();
    table.setState({ sort: { column: 'trips', direction: 'desc' }, page: 1 });
    const rows = drawnNames(container);

    section.dataset.edition = 'evening';
    await vi.waitFor(() => expect(liveTitle(container)).toBe('20px'));
    expect(table.getState()).toEqual({
      sort: { column: 'trips', direction: 'desc' },
      search: '',
      page: 1,
    });
    expect(drawnNames(container)).toEqual(rows);
    expect(await exportedTitle(table)).toBe('20px');
  });

  it('stops following the publisher after destroy', async () => {
    publisherSheet(`
      .pub { --oc-title-size: 31px }
      [data-edition="evening"] .pub { --oc-title-size: 20px }
    `);
    const { container: live, section } = mountPublished();
    const destroyed = document.createElement('div');
    destroyed.className = 'pub';
    section.append(destroyed);
    createTable(destroyed, spec, { autoResize: false }).destroy();
    expect(destroyed.innerHTML).toBe('');

    section.dataset.edition = 'evening';
    // The live sibling shares the scope, so its restyle shows the change was delivered.
    await vi.waitFor(() => expect(liveTitle(live)).toBe('20px'));
    expect(destroyed.innerHTML).toBe('');
  });
});

describe('table typed appearance', () => {
  it('outranks publisher CSS through updates, and appearance {} clears it', () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    table.update(spec, { appearance: typed(32) });
    expect(liveTitle(container)).toBe('32px');
    table.refreshTheme();
    expect(liveTitle(container)).toBe('32px');
    table.update({ ...spec, chrome: { title: 'Riders this week' } });
    expect(liveTitle(container)).toBe('32px');
    table.update(spec, { appearance: {} });
    expect(liveTitle(container)).toBe('31px');
  });

  it('setTheme replaces both fields, so an empty object returns to publisher CSS and light mode', async () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    table.setTheme({ ...typed(34), darkMode: 'force' });
    expect(liveTitle(container)).toBe('34px');
    expect(container.classList.contains('oc-dark')).toBe(true);
    expect(await table.export('svg', { embedFonts: false })).toContain('data-theme="dark"');

    table.setTheme({});
    expect(liveTitle(container)).toBe('31px');
    expect(container.classList.contains('oc-dark')).toBe(false);
    expect(await table.export('svg', { embedFonts: false })).not.toContain('data-theme="dark"');
  });

  it('keeps the committed appearance when update options carry a non-object appearance', () => {
    const { container, table } = mountPublished(spec, { theme: typed(28).theme });
    table.update(spec, { appearance: 5 as never });
    expect(liveTitle(container)).toBe('28px');
  });

  it('drops an invalid typed title size to publisher CSS and reports its path once per accepted change', () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const diagnostics: CompileDiagnostic[] = [];
    const { container, table } = mountPublished(spec, {
      onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
    });
    expect(diagnostics).toEqual([]);

    table.setTheme(typed('big'));
    expect(liveTitle(container)).toBe('31px');
    expect(diagnostics.map(({ code, path }) => ({ code, path }))).toEqual([
      { code: 'theme.invalid-override', path: '/options/theme/chrome/title/fontSize' },
    ]);

    // Reader redraws recompile the accepted appearance without repeating its warnings.
    table.setState({ sort: { column: 'trips', direction: 'asc' }, page: 1, search: '1' });
    table.export('csv');
    expect(diagnostics).toHaveLength(1);
  });

  it('exports CSV with the committed locale', () => {
    const { table } = mountPublished({
      ...spec,
      data: [{ name: 'Ada', trips: 1234.5 }],
      pagination: false,
    });
    table.setTheme({ theme: { locale: 'de-DE' } });
    expect(table.export('csv')).toBe('Name,Trips\nAda,"1.234,50"');
  });
});

describe('table rejected appearance changes', () => {
  it('keeps the last view, state and exports, and a corrected retry applies spec and appearance together', async () => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished();
    table.setState({ sort: { column: 'trips', direction: 'asc' }, page: 2 });
    const view = container.querySelector('table');
    const rows = drawnNames(container);
    const csv = table.export('csv');

    const broken = { ...spec, data: null } as unknown as TableSpec;
    expect(() => table.update(broken, { appearance: typed(40) })).toThrow();
    expect(container.querySelector('table')).toBe(view);
    expect(liveTitle(container)).toBe('31px');
    expect(table.export('csv')).toBe(csv);
    expect(await exportedTitle(table)).toBe('31px');
    table.refreshTheme();
    expect(liveTitle(container)).toBe('31px');
    expect(drawnNames(container)).toEqual(rows);

    table.update({ ...spec, chrome: { title: 'Corrected' } }, { appearance: typed(40) });
    expect(liveTitle(container)).toBe('40px');
    expect(container.querySelector('.oc-table-title')?.textContent).toBe('Corrected');
    expect(table.getState()).toEqual({
      sort: { column: 'trips', direction: 'asc' },
      search: '',
      page: 2,
    });
  });
});

describe('table reader state across restyles', () => {
  const restyles: [string, (table: TableInstance) => void][] = [
    ['refreshTheme', (table) => table.refreshTheme()],
    ['setTheme', (table) => table.setTheme(typed(30))],
    ['update with appearance', (table) => table.update(spec, { appearance: typed(30) })],
    ['resize', (table) => table.resize()],
  ];

  it.each(
    restyles,
  )('%s keeps sort, search, page, column selection and header focus', (_name, restyle) => {
    publisherSheet('.pub { --oc-title-size: 31px }');
    const { container, table } = mountPublished(spec, {
      interaction: 'select',
      selectedElement: { type: 'column', key: 'trips', index: 1, path: '/columns/1' } as never,
    });
    table.setState({ sort: { column: 'trips', direction: 'asc' }, search: '1', page: 1 });
    const rows = drawnNames(container);
    const state = table.getState();
    container.querySelector<HTMLElement>('th[data-column="name"]')?.focus();

    restyle(table);
    expect(table.getState()).toEqual(state);
    expect(drawnNames(container)).toEqual(rows);
    expect([...container.querySelectorAll('th[data-selected]')]).toEqual([
      container.querySelector('th[data-column="trips"]'),
    ]);
    expect(document.activeElement).toBe(container.querySelector('th[data-column="name"]'));
  });

  it('keeps a queued search query and focus through a restyle, then applies it', () => {
    vi.useFakeTimers();
    const { container, table } = mountPublished();
    const input = container.querySelector<HTMLInputElement>('.oc-table-search input')!;
    input.focus();
    input.value = 'Person 2';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    table.setTheme(typed(30));
    const redrawn = container.querySelector<HTMLInputElement>('.oc-table-search input')!;
    expect(redrawn.value).toBe('Person 2');
    expect(document.activeElement).toBe(redrawn);

    vi.advanceTimersByTime(200);
    expect(table.getState().search).toBe('Person 2');
    expect(drawnNames(container)).toEqual([
      'Person 20',
      'Person 21',
      'Person 22',
      'Person 23',
      'Person 24',
      'Person 25',
      'Person 26',
      'Person 27',
      'Person 28',
      'Person 29',
    ]);
    expect(liveTitle(container)).toBe('30px');
  });

  it('draws controlled external state after a restyle', () => {
    const externalState = { sort: { column: 'trips', direction: 'desc' } as const, page: 2 };
    const { container, table } = mountPublished(spec, { externalState });
    const rows = drawnNames(container);
    table.setTheme(typed(30));
    expect(drawnNames(container)).toEqual(rows);
    expect(table.getState()).toEqual({ ...externalState, search: '' });
  });

  it('keeps a waiting entrance armed through a restyle and plays it once seen', () => {
    vi.useFakeTimers();
    const fake = createFakeObserver();
    setObserverFactory(fake.factory);
    stubPageLayout();
    const { container, table } = mountPublished({ ...spec, animation: true });
    const paused = (el: Element | null) =>
      (el as HTMLElement | null)?.style.getPropertyValue('--oc-play-state');
    expect(paused(container.querySelector('.oc-table-wrapper'))).toBe('paused');

    table.setTheme(typed(30));
    const wrapper = container.querySelector('.oc-table-wrapper')!;
    expect(wrapper.classList.contains('oc-animate')).toBe(true);
    expect(paused(wrapper)).toBe('paused');

    fake.fire(container, 1, 400);
    expect(paused(wrapper)).toBe('');
    expect(wrapper.classList.contains('oc-animate')).toBe(true);
  });
});

describe('table measurement', () => {
  /** A canvas whose text widths depend on the family, so measurement drives wrapping. */
  function stubFamilyCanvas() {
    const proto = HTMLCanvasElement.prototype as unknown as { getContext: () => unknown };
    const ctx = {
      font: '',
      measureText(text: string) {
        return { width: text.length * (this.font.includes('Widest') ? 40 : 6) };
      },
    };
    vi.spyOn(proto, 'getContext').mockImplementation(() => ctx);
  }

  it('wraps the exported title at the committed font, and a rejected font change keeps it', async () => {
    stubFamilyCanvas();
    const { table } = mountPublished({
      ...spec,
      chrome: { title: 'Weekly riders returned to every branch line this autumn' },
    });
    const lines = async () => {
      const svg = await table.export('svg', { embedFonts: false });
      const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
      return doc.querySelectorAll('.oc-title, .oc-title tspan').length;
    };
    const single = await lines();

    table.setTheme({ theme: { fonts: { family: 'Widest' } } });
    expect(await lines()).toBeGreaterThan(single);

    expect(() =>
      table.update({ ...spec, data: null } as unknown as TableSpec, {
        appearance: { theme: { fonts: { family: 'Narrow' } } },
      }),
    ).toThrow();
    expect(await lines()).toBeGreaterThan(single);
  });
});
