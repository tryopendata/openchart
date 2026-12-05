import type { TableSpec } from '@opendata-ai/openchart-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTable,
  type TableInstance,
  type TableMountOptions,
  type TableState,
} from '../table-mount';

const spec: TableSpec = {
  type: 'table',
  animation: false,
  data: [
    { name: 'Bravo', share2024: 30 },
    { name: 'Alpha', share2024: 10 },
    { name: 'Charlie', share2024: 20 },
  ],
  columns: [
    { key: 'name', label: 'Company' },
    { key: 'share2024', label: '2024 Share' },
  ],
};

describe('table reader sorting', () => {
  let container: HTMLDivElement;
  let table: TableInstance;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    table?.destroy();
    container.remove();
  });

  function mount(input: TableSpec, options?: TableMountOptions): TableInstance {
    table = createTable(container, input, { autoResize: false, ...options });
    return table;
  }

  function click(column: string): void {
    container.querySelector<HTMLButtonElement>(`button[data-sort-column="${column}"]`)!.click();
  }

  function keydown(key: string): void {
    document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }

  function drawn() {
    return {
      companies: [...container.querySelectorAll('tbody tr td:first-child')].map(
        (cell) => cell.textContent,
      ),
      sort: [...container.querySelectorAll('th')].map((th) => th.getAttribute('aria-sort')),
      announcement: container.querySelector('[role="status"]')?.textContent,
    };
  }

  it('flips the authored ascending sort on the first click and keeps toggling', () => {
    mount({ ...spec, sort: { column: 'share2024', direction: 'asc' } });
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: '',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: 'Sorted by 2024 Share descending',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Sorted by 2024 Share ascending',
    });
  });

  it('flips the engine bar default and returns to it after both directions on another column', () => {
    mount({ ...spec, columns: [spec.columns[0], { ...spec.columns[1], bar: {} }] });
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: '',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Sorted by 2024 Share ascending',
    });

    click('name');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Bravo', 'Charlie'],
      sort: ['ascending', 'none'],
      announcement: 'Sorted by Company ascending',
    });

    click('name');
    expect(drawn()).toEqual({
      companies: ['Charlie', 'Bravo', 'Alpha'],
      sort: ['descending', 'none'],
      announcement: 'Sorted by Company descending',
    });

    click('name');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: 'Default order',
    });
  });

  it('sorts with Enter and Space from the drawn direction and preserves header focus', () => {
    mount({ ...spec, sort: { column: 'share2024', direction: 'asc' } });
    container.querySelector<HTMLElement>('th[data-column="share2024"]')!.focus();

    keydown('Enter');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: 'Sorted by 2024 Share descending',
    });
    expect(document.activeElement?.getAttribute('data-column')).toBe('share2024');

    keydown(' ');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Sorted by 2024 Share ascending',
    });
    expect(document.activeElement?.getAttribute('data-column')).toBe('share2024');
  });

  it('cycles from the new authored sort after an update replaces the reader sort', () => {
    const table = mount({ ...spec, sort: { column: 'name', direction: 'asc' } });
    click('share2024');
    table.update({ ...spec, sort: { column: 'share2024', direction: 'asc' } });
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: '',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: 'Sorted by 2024 Share descending',
    });
  });

  it('preserves the reader sort on an update with the same default and cycles back to it', () => {
    const authored: TableSpec = { ...spec, sort: { column: 'share2024', direction: 'asc' } };
    const table = mount(authored);
    click('name');
    click('name');
    table.update({ ...authored, sort: { column: 'share2024', direction: 'asc' } });
    expect(drawn()).toEqual({
      companies: ['Charlie', 'Bravo', 'Alpha'],
      sort: ['descending', 'none'],
      announcement: '',
    });

    click('name');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Default order',
    });
  });

  it('cycles through unsorted, ascending, descending and unsorted without a default', () => {
    mount(spec);
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Alpha', 'Charlie'],
      sort: ['none', 'none'],
      announcement: '',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Sorted by 2024 Share ascending',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Charlie', 'Alpha'],
      sort: ['none', 'descending'],
      announcement: 'Sorted by 2024 Share descending',
    });

    click('share2024');
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Alpha', 'Charlie'],
      sort: ['none', 'none'],
      announcement: 'Sort cleared for 2024 Share',
    });
  });

  it('reports the next drawn sort to a controlled host and cycles from the sort it sets', () => {
    const requested: TableState[] = [];
    const table = mount(
      { ...spec, sort: { column: 'share2024', direction: 'asc' } },
      { externalState: { sort: null }, onStateChange: (next) => requested.push(next) },
    );
    table.setState({ sort: null });
    click('share2024');
    expect(requested).toEqual([
      { sort: { column: 'share2024', direction: 'desc' }, search: '', page: 0 },
    ]);
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: 'Sorted by 2024 Share descending',
    });

    table.setState({ sort: { column: 'name', direction: 'desc' } });
    container.querySelector<HTMLElement>('th[data-column="name"]')!.focus();
    keydown('Enter');
    expect(requested).toEqual([
      { sort: { column: 'share2024', direction: 'desc' }, search: '', page: 0 },
      { sort: { column: 'share2024', direction: 'asc' }, search: '', page: 0 },
    ]);
    expect(drawn()).toEqual({
      companies: ['Charlie', 'Bravo', 'Alpha'],
      sort: ['descending', 'none'],
      announcement: 'Default order',
    });

    table.setState(requested[1]);
    expect(drawn()).toEqual({
      companies: ['Alpha', 'Charlie', 'Bravo'],
      sort: ['none', 'ascending'],
      announcement: '',
    });
  });

  it('ignores a sort button that names a missing column', () => {
    const requested: TableState[] = [];
    mount(spec, { onStateChange: (next) => requested.push(next) });
    container
      .querySelector('button[data-sort-column="share2024"]')!
      .setAttribute('data-sort-column', 'missing');

    click('missing');
    expect(requested).toEqual([]);
    expect(drawn()).toEqual({
      companies: ['Bravo', 'Alpha', 'Charlie'],
      sort: ['none', 'none'],
      announcement: '',
    });
  });
});

it('renders year text in the HTML table and CSV export', () => {
  const container = document.createElement('div');
  const table = createTable(
    container,
    {
      type: 'table',
      animation: false,
      data: [{ year: 2015 }, { year: 2016 }, { year: 2024 }],
      columns: [{ key: 'year', label: 'Year' }],
    },
    { autoResize: false },
  );
  try {
    expect([...container.querySelectorAll('tbody td')].map((cell) => cell.textContent)).toEqual([
      '2015',
      '2016',
      '2024',
    ]);
    expect(table.export('csv')).toBe('Year\n2015\n2016\n2024');
  } finally {
    table.destroy();
  }
});
