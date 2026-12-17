/**
 * Strict spec updates through the Svelte wrappers.
 *
 * A rejected update throws from the wrapper's spec effect, so the flush that
 * applied the new props rejects with the structured validation error while the
 * mounted view stays as the last valid spec drew it. A valid retry then commits
 * and keeps the reader's focus and sort.
 */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { render } from '@testing-library/svelte';
import type { Component } from 'svelte';
import { describe, expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import Chart from '../Chart.svelte';
import DataTable from '../DataTable.svelte';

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
    component: Chart as Component,
    spec: (title: string) => corpusSpec<ChartSpec>('comparison/bar-basic', title),
    engage: focusChartMark,
    surface: 'svg',
  },
  {
    name: 'DataTable',
    component: DataTable as Component,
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

describe.each(wrappers)('$name strict update', (wrapper) => {
  it.each(rejections)('rejects the flush with $mistake and keeps the last valid view', async ({
    apply,
    pointer,
  }) => {
    const view = render(wrapper.component, { props: { spec: wrapper.spec(ORIGINAL) } });
    const readState = wrapper.engage(view.container);
    const engaged = readState();
    const lastValidMarkup = view.container.innerHTML;
    expect(view.container.textContent).toContain(ORIGINAL);

    const invalid = apply(wrapper.spec(ORIGINAL));
    const authored = structuredClone(invalid);
    let caught: unknown;
    try {
      await view.rerender({ spec: invalid });
    } catch (error) {
      caught = error;
    }

    expect(caught, `the wrapper accepted a spec with ${pointer}`).toBeInstanceOf(Error);
    expect(caught).not.toBeInstanceOf(TypeError);
    expect((caught as Error).message.split('\n')[0]).toBe('Invalid spec:');
    expect(reportedPointers(caught as Error)).toEqual([pointer]);
    expect(invalid).toEqual(authored);
    expect(view.container.innerHTML).toBe(lastValidMarkup);
    expect(readState()).toEqual(engaged);

    // An identical rejected draft never became the committed spec, and the binding
    // doesn't replay it: the rejection was already reported for this content.
    await view.rerender({ spec: { ...invalid } });
    expect(view.container.innerHTML).toBe(lastValidMarkup);
    expect(readState()).toEqual(engaged);

    await view.rerender({ spec: wrapper.spec(RETRIED) });
    expect(view.container.textContent).toContain(RETRIED);
    expect(view.container.textContent).not.toContain(ORIGINAL);
    expect(readState()).toEqual(engaged);

    view.unmount();
    expect(view.container.querySelector(wrapper.surface)).toBeNull();
  });
});
