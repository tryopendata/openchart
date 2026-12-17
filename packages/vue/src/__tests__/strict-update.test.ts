/**
 * Strict spec updates through the Vue wrappers.
 *
 * A rejected update throws from the wrapper's spec watcher, so Vue hands the
 * structured validation error to the application's errorHandler while the
 * mounted view stays as the last valid spec drew it. Re-rendering the same rejected
 * draft reports nothing new. A valid retry then commits and keeps the reader's focus
 * and sort.
 */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { mount } from '@vue/test-utils';
import { afterEach, describe, expect, it } from 'vitest';
import { nextTick } from 'vue';
import fixtures from '../../../../scripts/verification/inputs.json';
import { Chart } from '../Chart';
import { DataTable } from '../DataTable';

const ORIGINAL = 'Last valid headline';
const REJECTED = 'Headline from the rejected update';
const RETRIED = 'Headline from the valid retry';

type Spec = ChartSpec | TableSpec;

function corpusSpec<S extends Spec>(id: string, title: string): S {
  const row = (fixtures as unknown as Array<{ id: string; spec: S }>).find((r) => r.id === id);
  if (!row) throw new Error(`Verification input "${id}" is missing from inputs.json`);
  return { ...row.spec, animation: false, chrome: { ...row.spec.chrome, title } };
}

const rejections = [
  {
    mistake: 'a misspelled nested chrome key',
    pointer: '/chrome/subtitel',
    apply: <S extends Spec>(spec: S) =>
      ({
        ...spec,
        chrome: { ...spec.chrome, title: REJECTED, subtitel: 'Misspelled subtitle' },
      }) as S,
  },
  {
    mistake: 'a locale of the wrong type',
    pointer: '/locale',
    apply: <S extends Spec>(spec: S) =>
      ({ ...spec, chrome: { ...spec.chrome, title: REJECTED }, locale: 5 }) as unknown as S,
  },
];

/** Focus the chart and step to the second mark, as a keyboard reader would. */
function focusChartMark(root: Element) {
  const host = root.matches('.oc-root')
    ? (root as HTMLElement)
    : root.querySelector<HTMLElement>('.oc-root');
  if (!host) throw new Error('The chart wrapper rendered no chart root');
  host.focus();
  host.dispatchEvent(new FocusEvent('focus'));
  host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  return () => ({
    hostFocused: document.activeElement === host,
    mark: host.querySelector('.oc-mark-focused')?.getAttribute('data-key') ?? null,
  });
}

/** Sort by population and move the focused cell down a row. */
function sortAndFocusTable(root: Element) {
  root.querySelector<HTMLElement>('[data-sort-column="population"]')?.click();
  const body = root.querySelector<HTMLElement>('tbody');
  if (!body) throw new Error('The table wrapper rendered no body');
  body.focus();
  body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  return () => ({
    sort: root.querySelector('th[data-column="population"]')?.getAttribute('aria-sort'),
    firstRow: root.querySelector('tbody tr')?.textContent,
    focusedCell: root.querySelector('.oc-table-cell-focus')?.textContent ?? null,
  });
}

const wrappers = [
  {
    name: 'Chart',
    component: Chart,
    spec: (title: string) => corpusSpec<ChartSpec>('comparison/bar-basic', title),
    engage: focusChartMark,
    surface: 'svg',
  },
  {
    name: 'DataTable',
    component: DataTable,
    spec: (title: string) => corpusSpec<TableSpec>('tables/basic', title),
    engage: sortAndFocusTable,
    surface: 'table',
  },
];

/** The leading JSON Pointer of each diagnostic line in an `Invalid spec:` error. */
function reportedPointers(error: Error): string[] {
  // Frameworks may append a component stack after a blank line.
  const [diagnostics] = error.message.split('\n\n');
  return diagnostics
    .split('\n')
    .slice(1)
    .map((line) => /^(\/\S*?)(?::|\s|$)/.exec(line)?.[1] ?? line);
}

afterEach(() => {
  document.body.replaceChildren();
});

describe.each(wrappers)('$name strict update', (wrapper) => {
  it.each(
    rejections,
  )('reports $mistake to the app error handler and keeps the last valid view', async ({
    apply,
    pointer,
  }) => {
    const caught: unknown[] = [];
    const view = mount(wrapper.component as typeof Chart, {
      props: { spec: wrapper.spec(ORIGINAL) as ChartSpec },
      attachTo: document.body,
      global: { config: { errorHandler: (error) => caught.push(error) } },
    });
    await nextTick();
    const readState = wrapper.engage(view.element);
    const engaged = readState();
    const lastValidMarkup = view.element.innerHTML;
    expect(view.element.textContent).toContain(ORIGINAL);

    const invalid = apply(wrapper.spec(ORIGINAL));
    const authored = structuredClone(invalid);
    await view.setProps({ spec: invalid as ChartSpec });

    expect(caught, `the wrapper accepted a spec with ${pointer}`).toHaveLength(1);
    const [error] = caught;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(TypeError);
    expect((error as Error).message.split('\n')[0]).toBe('Invalid spec:');
    expect(reportedPointers(error as Error)).toEqual([pointer]);
    expect(invalid).toEqual(authored);
    expect(view.element.innerHTML).toBe(lastValidMarkup);
    expect(readState()).toEqual(engaged);

    // An equal re-render of the held draft is the same rejection, not a new one.
    await view.setProps({ spec: { ...invalid } as ChartSpec });
    expect(caught.map((value) => reportedPointers(value as Error))).toEqual([[pointer]]);
    expect(view.element.innerHTML).toBe(lastValidMarkup);

    // A different invalid draft is reported again.
    await view.setProps({
      spec: { ...invalid, chrome: { ...invalid.chrome, title: `${REJECTED} again` } } as ChartSpec,
    });
    expect(caught.map((value) => reportedPointers(value as Error))).toEqual([[pointer], [pointer]]);
    expect(view.element.innerHTML).toBe(lastValidMarkup);
    expect(readState()).toEqual(engaged);

    await view.setProps({ spec: wrapper.spec(RETRIED) as ChartSpec });
    expect(view.element.textContent).toContain(RETRIED);
    expect(view.element.textContent).not.toContain(ORIGINAL);
    expect(readState()).toEqual(engaged);
    expect(caught.map((value) => reportedPointers(value as Error))).toEqual([[pointer], [pointer]]);

    const root = view.element;
    view.unmount();
    expect(root.querySelector(wrapper.surface)).toBeNull();
  });
});
