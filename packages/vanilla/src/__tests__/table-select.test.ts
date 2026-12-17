/**
 * Table select mode: header labels select their column for the host, the
 * engine marks the selected column, reader sorting keeps working beside it,
 * and `update()` lets a changed spec sort replace the reader's sort.
 */

import type { ElementRef, TableSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTable, type TableInstance, type TableMountOptions } from '../table-mount';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const DESKTOP_WIDTH = 800;
const CARDS_WIDTH = 360;

function makeSpec(overrides?: Partial<TableSpec>): TableSpec {
  return {
    type: 'table',
    data: [
      { name: 'Alice', age: 30, city: 'Portland' },
      { name: 'Bob', age: 25, city: 'Seattle' },
      { name: 'Charlie', age: 35, city: 'Portland' },
    ],
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'age', label: 'Age' },
      { key: 'city', label: 'City' },
    ],
    ...overrides,
  };
}

/** The same field shown twice, so only the index tells the columns apart. */
const duplicateKeySpec = makeSpec({
  columns: [
    { key: 'name', label: 'Name' },
    { key: 'age', label: 'Age' },
    { key: 'name', label: 'Name again' },
  ],
});

/** 25 searchable rows at ten per page, so search and paging both have work to do. */
const pagedSpec: TableSpec = {
  type: 'table',
  data: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: `Person ${i + 1}`, score: i })),
  columns: [
    { key: 'id', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'score', label: 'Score' },
  ],
  pagination: { pageSize: 10 },
  search: true,
};

/** How long the mount waits after the last keystroke before it searches. */
const SEARCH_DEBOUNCE_MS = 200;

const mounted: TableInstance[] = [];

function mountAt(width: number): HTMLDivElement {
  const container = document.createElement('div');
  Object.defineProperty(container, 'getBoundingClientRect', {
    value: () => ({
      width,
      height: 600,
      top: 0,
      left: 0,
      right: width,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }),
  });
  document.body.appendChild(container);
  return container;
}

function mountTable(
  spec: TableSpec,
  options: TableMountOptions = {},
  width = DESKTOP_WIDTH,
): { container: HTMLDivElement; table: TableInstance } {
  const container = mountAt(width);
  const table = createTable(container, spec, { autoResize: false, ...options });
  mounted.push(table);
  return { container, table };
}

function selectButtons(container: HTMLElement): HTMLButtonElement[] {
  return [...container.querySelectorAll<HTMLButtonElement>('thead .oc-table-col-select')];
}

function selectButton(container: HTMLElement, label: string): HTMLButtonElement {
  const button = selectButtons(container).find((item) => item.textContent === label);
  if (!button) throw new Error(`No select button labelled "${label}"`);
  return button;
}

function sortButton(container: HTMLElement, label: string): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(
    `thead button[aria-label="Sort by ${label}"]`,
  );
  if (!button) throw new Error(`No sort button for "${label}"`);
  return button;
}

/** Labels of the header buttons drawn as pressed. */
function pressedLabels(container: HTMLElement): string[] {
  return selectButtons(container)
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.textContent ?? '');
}

/** Per header and body row, the column positions whose cell carries `data-selected`. */
function selectedPositionsPerRow(container: HTMLElement): number[][] {
  return [...container.querySelectorAll('thead tr, tbody tr')].map((row) =>
    [...row.children].flatMap((cell, index) => (cell.hasAttribute('data-selected') ? [index] : [])),
  );
}

/** Expect exactly one column marked, in the header and in every body row. */
function expectColumnMarked(container: HTMLElement, index: number, label: string): void {
  const rowCount = container.querySelectorAll('thead tr, tbody tr').length;
  expect(selectedPositionsPerRow(container)).toEqual(
    Array.from({ length: rowCount }, () => [index]),
  );
  expect(pressedLabels(container)).toEqual([label]);
}

function expectNothingMarked(container: HTMLElement): void {
  expect(container.querySelectorAll('[data-selected]')).toHaveLength(0);
  expect(pressedLabels(container)).toEqual([]);
}

function firstColumnValues(container: HTMLElement): string[] {
  return [...container.querySelectorAll('tbody tr')].map(
    (row) => row.children[0]?.textContent ?? '',
  );
}

function searchInput(container: HTMLElement): HTMLInputElement {
  const input = container.querySelector<HTMLInputElement>('.oc-table-search input');
  if (!input) throw new Error('No search box drawn');
  return input;
}

/** Type a query and let the search debounce run. Needs fake timers. */
function search(container: HTMLElement, query: string): void {
  const input = searchInput(container);
  input.value = query;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS);
}

function pressKey(target: EventTarget, key: string): void {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
}

afterEach(() => {
  vi.useRealTimers();
  for (const table of mounted.splice(0)) table.destroy();
  document.body.innerHTML = '';
});

// ---------------------------------------------------------------------------
// Select mode
// ---------------------------------------------------------------------------

describe('table select mode', () => {
  it('draws each header label as an unpressed button named by the column label', () => {
    const { container } = mountTable(makeSpec(), { interaction: 'select' });

    expect(
      selectButtons(container).map((button) => [
        button.tagName,
        button.textContent,
        button.getAttribute('aria-pressed'),
      ]),
    ).toEqual([
      ['BUTTON', 'Name', 'false'],
      ['BUTTON', 'Age', 'false'],
      ['BUTTON', 'City', 'false'],
    ]);
    expectNothingMarked(container);
  });

  it('selects a column from its header label and marks the header and its cells', () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onSelect });

    selectButton(container, 'Age').click();

    expect(onSelect.mock.calls).toEqual([
      [{ type: 'column', key: 'age', index: 1, path: '/columns/1' }],
    ]);
    expectColumnMarked(container, 1, 'Age');
  });

  it("treats the shared 'edit' mode as select, since a table has no edit gestures", () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'edit', onSelect });

    selectButton(container, 'Age').click();

    expect(onSelect.mock.calls).toEqual([
      [{ type: 'column', key: 'age', index: 1, path: '/columns/1' }],
    ]);
    expectColumnMarked(container, 1, 'Age');
  });

  it('moves the selection when another header label is clicked', () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onSelect });

    selectButton(container, 'Age').click();
    selectButton(container, 'City').click();

    expect(onSelect).toHaveBeenLastCalledWith({
      type: 'column',
      key: 'city',
      index: 2,
      path: '/columns/2',
    });
    expectColumnMarked(container, 2, 'City');
  });

  it('sorts from the sort button beside the label without selecting', () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onSelect });

    sortButton(container, 'Name').click();
    sortButton(container, 'Name').click();

    expect(firstColumnValues(container)).toEqual(['Charlie', 'Bob', 'Alice']);
    expect(container.querySelector('th[data-column="name"]')?.getAttribute('aria-sort')).toBe(
      'descending',
    );
    expect(onSelect).not.toHaveBeenCalled();
    expectNothingMarked(container);
  });

  it('keeps the selection across a reader sort', () => {
    const { container } = mountTable(makeSpec(), { interaction: 'select' });

    selectButton(container, 'City').click();
    sortButton(container, 'Age').click();

    expect(firstColumnValues(container)).toEqual(['Bob', 'Alice', 'Charlie']);
    expectColumnMarked(container, 2, 'City');
  });

  it('deselects on Escape inside the table and clears the mark', () => {
    const onDeselect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onDeselect });
    const age = selectButton(container, 'Age');

    age.click();
    age.focus();
    pressKey(age, 'Escape');

    // A table's onDeselect carries no ref: exactly one call with no arguments.
    expect(onDeselect.mock.calls).toEqual([[]]);
    expectNothingMarked(container);
  });

  it('ignores Escape pressed outside the table', () => {
    const onDeselect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onDeselect });

    selectButton(container, 'Age').click();
    pressKey(document.body, 'Escape');

    expect(onDeselect).not.toHaveBeenCalled();
    expectColumnMarked(container, 1, 'Age');
  });

  it('marks the column passed as selectedElement at mount', () => {
    const { container } = mountTable(makeSpec(), {
      interaction: 'select',
      selectedElement: { type: 'column', key: 'city', index: 2 },
    });

    expectColumnMarked(container, 2, 'City');
  });

  it('marks and clears the column through update options without calling the host back', () => {
    const onSelect = vi.fn();
    const onDeselect = vi.fn();
    const spec = makeSpec();
    const { container, table } = mountTable(spec, { interaction: 'select', onSelect, onDeselect });

    table.update(spec, { selectedElement: { type: 'column', key: 'name', index: 0 } });
    expectColumnMarked(container, 0, 'Name');

    table.update(spec);
    expectColumnMarked(container, 0, 'Name');

    table.update(spec, { selectedElement: null });
    expectNothingMarked(container);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onDeselect).not.toHaveBeenCalled();
  });

  it('tells two columns with the same key apart by index', () => {
    const onSelect = vi.fn();
    const { container, table } = mountTable(duplicateKeySpec, {
      interaction: 'select',
      onSelect,
    });

    selectButton(container, 'Name again').click();
    expect(onSelect).toHaveBeenLastCalledWith({
      type: 'column',
      key: 'name',
      index: 2,
      path: '/columns/2',
    });
    expectColumnMarked(container, 2, 'Name again');

    table.update(duplicateKeySpec, { selectedElement: { type: 'column', key: 'name', index: 0 } });
    expectColumnMarked(container, 0, 'Name');
  });

  it('ignores a selectedElement that names no column at that index', () => {
    const { container } = mountTable(makeSpec(), {
      interaction: 'select',
      selectedElement: { type: 'column', key: 'city', index: 1 },
    });

    expectNothingMarked(container);
  });

  it('drops the selection silently when an update removes the column', () => {
    const onDeselect = vi.fn();
    const spec = makeSpec();
    const { container, table } = mountTable(spec, { interaction: 'select', onDeselect });

    selectButton(container, 'City').click();
    table.update(
      makeSpec({
        columns: [
          { key: 'name', label: 'Name' },
          { key: 'age', label: 'Age' },
        ],
      }),
    );
    expectNothingMarked(container);

    // The column coming back does not bring the dropped selection with it.
    table.update(spec);
    expectNothingMarked(container);
    expect(onDeselect).not.toHaveBeenCalled();
  });

  it('reaches the header buttons by Tab and selects with Enter or Space', () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onSelect });

    for (const button of selectButtons(container)) {
      expect(button.tabIndex).toBe(0);
      expect(button.disabled).toBe(false);
    }

    const age = selectButton(container, 'Age');
    age.focus();
    pressKey(age, 'Enter');
    expectColumnMarked(container, 1, 'Age');

    const city = selectButton(container, 'City');
    city.focus();
    pressKey(city, ' ');
    expectColumnMarked(container, 2, 'City');

    expect(onSelect.mock.calls.map(([ref]) => (ref as ElementRef & { key: string }).key)).toEqual([
      'age',
      'city',
    ]);
    // Enter on a label selects; it must not also sort.
    expect(container.querySelector('th[data-column="age"]')?.getAttribute('aria-sort')).toBe(
      'none',
    );
  });

  it('keeps sorting from the keyboard on the sort button', () => {
    const onSelect = vi.fn();
    const { container } = mountTable(makeSpec(), { interaction: 'select', onSelect });

    const sort = sortButton(container, 'Age');
    sort.focus();
    pressKey(sort, 'Enter');

    expect(container.querySelector('th[data-column="age"]')?.getAttribute('aria-sort')).toBe(
      'ascending',
    );
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('keeps working in cards mode below 400 px, where the header is hidden', () => {
    const onDeselect = vi.fn();
    const { container, table } = mountTable(
      makeSpec(),
      {
        interaction: 'select',
        onDeselect,
        selectedElement: { type: 'column', key: 'age', index: 1 },
      },
      CARDS_WIDTH,
    );

    expect(
      container.querySelector('.oc-table-wrapper')?.classList.contains('oc-table--cards'),
    ).toBe(true);
    expectColumnMarked(container, 1, 'Age');

    table.update(makeSpec(), { selectedElement: null });
    expectNothingMarked(container);
    expect(onDeselect).not.toHaveBeenCalled();
  });

  it('draws the selection in the host color through a token, with no inline style on cells', () => {
    const { container } = mountTable(makeSpec(), {
      interaction: 'select',
      selectionColor: '#c2410c',
    });
    const header = container.querySelector('th[data-column="age"]');
    const cell = container.querySelector('tbody td[data-column="age"]');
    const headerStyle = header?.getAttribute('style');
    const cellStyle = cell?.getAttribute('style');

    selectButton(container, 'Age').click();

    const wrapper = container.querySelector<HTMLElement>('.oc-table-wrapper');
    expect(wrapper?.style.getPropertyValue('--oc-table-selection-color')).toBe('#c2410c');
    expect(header?.getAttribute('style')).toBe(headerStyle);
    expect(cell?.getAttribute('style')).toBe(cellStyle);
  });

  it('leaves the selection color token unset without a host color, so the theme text color applies', () => {
    const { container } = mountTable(makeSpec(), { interaction: 'select' });

    const wrapper = container.querySelector<HTMLElement>('.oc-table-wrapper');
    expect(wrapper?.style.getPropertyValue('--oc-table-selection-color')).toBe('');
  });
});

// ---------------------------------------------------------------------------
// Read mode stays as it was
// ---------------------------------------------------------------------------

/** The read-mode header as drawn before select mode existed, at 800 px. */
const READ_MODE_THEAD = [
  '<thead role="rowgroup"><tr role="row">',
  '<th scope="col" role="columnheader" style="text-align: left; width: 274px;" aria-sort="none" data-column="name" tabindex="0">Name',
  '<button class="oc-table-sort-btn" aria-label="Sort by Name" data-sort-column="name" type="button"></button></th>',
  '<th scope="col" role="columnheader" style="text-align: right; width: 225px;" aria-sort="none" data-column="age" tabindex="0">Age',
  '<button class="oc-table-sort-btn" aria-label="Sort by Age" data-sort-column="age" type="button"></button></th>',
  '<th scope="col" role="columnheader" style="text-align: left; width: 301px;" aria-sort="none" data-column="city" tabindex="0">City',
  '<button class="oc-table-sort-btn" aria-label="Sort by City" data-sort-column="city" type="button"></button></th>',
  '</tr></thead>',
].join('');

describe('table read mode', () => {
  it('draws the same header markup as before select mode existed', () => {
    const { container } = mountTable(makeSpec());

    expect(container.querySelector('thead')?.outerHTML).toBe(READ_MODE_THEAD);
  });

  it('ignores selectedElement and draws no selection', () => {
    const { container } = mountTable(makeSpec(), {
      selectedElement: { type: 'column', key: 'age', index: 1 },
    });

    expect(container.querySelector('thead')?.outerHTML).toBe(READ_MODE_THEAD);
    expect(container.querySelectorAll('[data-selected]')).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Spec sort after a reader sort
// ---------------------------------------------------------------------------

describe.each([
  'read',
  'select',
] as const)('update() and the reader sort (%s mode)', (interaction) => {
  const byAgeAscending = makeSpec({ sort: { column: 'age', direction: 'asc' } });

  it('draws a changed spec sort over the reader sort', () => {
    const { container, table } = mountTable(byAgeAscending, { interaction });

    sortButton(container, 'Name').click();
    sortButton(container, 'Name').click();
    expect(firstColumnValues(container)).toEqual(['Charlie', 'Bob', 'Alice']);

    table.update(makeSpec({ sort: { column: 'age', direction: 'desc' } }));

    expect(firstColumnValues(container)).toEqual(['Charlie', 'Alice', 'Bob']);
    expect(table.getState().sort).toBeNull();
    expect(container.querySelector('th[data-column="age"]')?.getAttribute('aria-sort')).toBe(
      'descending',
    );
  });

  it('draws the spec order when the spec sort is removed', () => {
    const { container, table } = mountTable(byAgeAscending, { interaction });

    sortButton(container, 'Name').click();
    sortButton(container, 'Name').click();
    table.update(makeSpec());

    expect(firstColumnValues(container)).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(container.querySelector('th[data-column="name"]')?.getAttribute('aria-sort')).toBe(
      'none',
    );
  });

  it('keeps the reader sort when the spec sort is unchanged', () => {
    const { container, table } = mountTable(byAgeAscending, { interaction });

    sortButton(container, 'Name').click();
    sortButton(container, 'Name').click();
    table.update(
      makeSpec({ sort: { column: 'age', direction: 'asc' }, chrome: { title: 'People' } }),
    );

    expect(firstColumnValues(container)).toEqual(['Charlie', 'Bob', 'Alice']);
    expect(table.getState().sort).toEqual({ column: 'name', direction: 'desc' });
  });

  it('tells a controlled caller the new sort when the spec sort changes', () => {
    const onStateChange = vi.fn();
    const externalState = { sort: { column: 'name', direction: 'desc' as const } };
    const { container, table } = mountTable(byAgeAscending, {
      interaction,
      externalState,
      onStateChange,
    });
    sortButton(container, 'Name').click();
    onStateChange.mockClear();

    table.update(makeSpec({ sort: { column: 'age', direction: 'desc' } }));

    expect(onStateChange.mock.calls).toEqual([
      [{ sort: { column: 'age', direction: 'desc' }, search: '', page: 0 }],
    ]);
    expect(firstColumnValues(container)).toEqual(['Charlie', 'Alice', 'Bob']);
  });
});

// ---------------------------------------------------------------------------
// Selection through reader search, paging and resizing
// ---------------------------------------------------------------------------

const nameColumn = { type: 'column', key: 'name', index: 1 } as const;

describe.each([
  {
    step: 'a search',
    run: (container: HTMLElement) => search(container, 'Person 1'),
    state: { sort: null, search: 'Person 1', page: 0 },
  },
  {
    step: 'the next page',
    run: (container: HTMLElement) =>
      container.querySelector<HTMLButtonElement>('[data-page-action="next"]')?.click(),
    state: { sort: null, search: '', page: 1 },
  },
  {
    step: 'a resize',
    run: (_container: HTMLElement, table: TableInstance) => table.resize(),
    state: { sort: null, search: '', page: 0 },
  },
])('the selected column through $step', ({ run, state }) => {
  it('stays marked and leaves the reader state as the step set it', () => {
    vi.useFakeTimers();
    const { container, table } = mountTable(pagedSpec, {
      interaction: 'select',
      selectedElement: nameColumn,
    });

    run(container, table);

    expect(table.getState()).toEqual(state);
    expect(container.querySelectorAll('tbody tr').length).toBeGreaterThan(0);
    expectColumnMarked(container, 1, 'Name');
  });
});

describe('Escape and the search box in select mode', () => {
  it('deselects when a search matches no rows and no table is drawn', () => {
    vi.useFakeTimers();
    const onDeselect = vi.fn();
    const { container, table } = mountTable(pagedSpec, {
      interaction: 'select',
      selectedElement: nameColumn,
      onDeselect,
    });

    search(container, 'nobody');
    expect(container.querySelector('table')).toBeNull();
    pressKey(searchInput(container), 'Escape');

    expect(onDeselect).toHaveBeenCalledTimes(1);
    table.setState({ search: '' });
    expectNothingMarked(container);
  });

  it('deselects on Escape in an empty search box', () => {
    const onDeselect = vi.fn();
    const { container } = mountTable(pagedSpec, {
      interaction: 'select',
      selectedElement: nameColumn,
      onDeselect,
    });

    pressKey(searchInput(container), 'Escape');

    expect(onDeselect.mock.calls).toEqual([[]]);
    expectNothingMarked(container);
  });

  it('clears a typed query on Escape and keeps the selection', () => {
    vi.useFakeTimers();
    const onDeselect = vi.fn();
    const { container, table } = mountTable(pagedSpec, {
      interaction: 'select',
      selectedElement: nameColumn,
      onDeselect,
    });

    search(container, 'Person 1');
    pressKey(searchInput(container), 'Escape');

    expect(table.getState().search).toBe('');
    expect(onDeselect).not.toHaveBeenCalled();
    expectColumnMarked(container, 1, 'Name');
  });
});

// ---------------------------------------------------------------------------
// A rejected update changes nothing
// ---------------------------------------------------------------------------

describe('an update the engine rejects', () => {
  const byAgeAscending = makeSpec({ sort: { column: 'age', direction: 'asc' } });
  const rejected = {
    ...byAgeAscending,
    data: null,
    sort: { column: 'age', direction: 'desc' },
  } as unknown as TableSpec;

  it('keeps the reader sort and the selection for the next render', () => {
    const { container, table } = mountTable(byAgeAscending, { interaction: 'select' });
    sortButton(container, 'Name').click();
    sortButton(container, 'Name').click();
    selectButton(container, 'City').click();

    expect(() =>
      table.update(rejected, { selectedElement: { type: 'column', key: 'name', index: 0 } }),
    ).toThrow();
    table.resize();

    expect(firstColumnValues(container)).toEqual(['Charlie', 'Bob', 'Alice']);
    expect(table.getState().sort).toEqual({ column: 'name', direction: 'desc' });
    expectColumnMarked(container, 2, 'City');
  });

  it('leaves a controlled host state untouched and unannounced', () => {
    const onStateChange = vi.fn();
    const externalState = { sort: { column: 'name', direction: 'desc' as const } };
    const { container, table } = mountTable(byAgeAscending, {
      interaction: 'select',
      externalState,
      onStateChange,
    });
    sortButton(container, 'Name').click();
    onStateChange.mockClear();

    expect(() => table.update(rejected)).toThrow();
    table.resize();

    expect(onStateChange).not.toHaveBeenCalled();
    expect(externalState.sort).toEqual({ column: 'name', direction: 'desc' });
    expect(firstColumnValues(container)).toEqual(['Charlie', 'Bob', 'Alice']);
  });
});
