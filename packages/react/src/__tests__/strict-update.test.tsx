/**
 * Strict spec updates through the React wrappers.
 *
 * A rejected update throws from the wrapper's update effect, so React hands the
 * structured validation error to the nearest error boundary. These cases check
 * that channel carries the authored JSON Pointer rather than a native
 * TypeError, that a valid retry commits once the boundary resets, and that
 * unmounting removes the view.
 */
import type { ChartSpec, TableSpec } from '@opendata-ai/openchart-core';
import { render } from '@testing-library/react';
import { Component, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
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

const wrappers = [
  {
    name: 'Chart',
    spec: (title: string) => corpusSpec<ChartSpec>('comparison/bar-basic', title),
    view: (spec: Spec) => <Chart spec={spec as ChartSpec} />,
    surface: 'svg',
  },
  {
    name: 'DataTable',
    spec: (title: string) => corpusSpec<TableSpec>('tables/basic', title),
    view: (spec: Spec) => <DataTable spec={spec as TableSpec} />,
    surface: 'table',
  },
];

interface BoundaryProps {
  /** A new key clears a caught error and renders the children again. */
  resetKey: string;
  onError: (error: unknown) => void;
  children: ReactNode;
}

/** The host application's error boundary, which receives a rejected update. */
class HostBoundary extends Component<BoundaryProps, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }

  componentDidUpdate(previous: BoundaryProps) {
    if (this.state.error !== null && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error !== null) return <p role="alert">The chart could not update.</p>;
    return this.props.children;
  }
}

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
  it.each(rejections)('reports $mistake to the error boundary and commits a valid retry', ({
    apply,
    pointer,
  }) => {
    const caught: unknown[] = [];
    const host = (resetKey: string, spec: Spec) => (
      <HostBoundary resetKey={resetKey} onError={(error) => caught.push(error)}>
        {wrapper.view(spec)}
      </HostBoundary>
    );
    const view = render(host('valid', wrapper.spec(ORIGINAL)));
    expect(view.container.textContent).toContain(ORIGINAL);

    const invalid = apply(wrapper.spec(ORIGINAL));
    const authored = structuredClone(invalid);
    view.rerender(host('valid', invalid));

    expect(caught, `the wrapper accepted a spec with ${pointer}`).toHaveLength(1);
    const [error] = caught;
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(TypeError);
    expect((error as Error).message.split('\n')[0]).toBe('Invalid spec:');
    expect(reportedPointers(error as Error)).toEqual([pointer]);
    expect(invalid).toEqual(authored);
    expect(view.container.textContent).not.toContain(REJECTED);

    view.rerender(host('retry', wrapper.spec(RETRIED)));
    expect(view.container.textContent).toContain(RETRIED);
    expect(caught).toHaveLength(1);

    view.unmount();
    expect(view.container.querySelector(wrapper.surface)).toBeNull();
  });
});
