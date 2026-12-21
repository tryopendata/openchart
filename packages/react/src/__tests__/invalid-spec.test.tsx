/** A publisher editing a live spec can report a bad draft without removing the last good view. */

import type { ChartSpec, TableSpec, VizSpec } from '@opendata-ai/openchart-core';
import { render } from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { expect, it } from 'vitest';
import fixtures from '../../../../scripts/verification/inputs.json';
import { inheritedOverlay, overlayMarks } from '../../../vanilla/src/__test-fixtures__/specs';
import { useChart } from '../hooks';
import { useTable } from '../hooks/useTable';
import { Visualization } from '../Visualization';

const original = 'Published headline';
const next = 'Revised headline';
function fixture(kind: string, title: string): VizSpec {
  const row = fixtures.find(
    ({ spec }) => ('type' in spec ? spec.type : 'layer' in spec ? 'layer' : 'chart') === kind,
  );
  if (!row) throw new Error(`Missing example for ${kind}`);
  return {
    ...row.spec,
    chrome: { ...row.spec.chrome, title },
    animation: false,
  } as unknown as VizSpec;
}

type ViewProps = { spec: VizSpec; onInvalidSpec: (error: Error) => void };
function ChartHook({ spec, onInvalidSpec }: ViewProps) {
  const { ref } = useChart(spec as ChartSpec, { onInvalidSpec });
  return <div ref={ref} />;
}
function TableHook({ spec, onInvalidSpec }: ViewProps) {
  const renders = useRef(0);
  if (++renders.current > 20) throw new Error('Inline options restarted the table render loop');
  const { ref } = useTable(spec as TableSpec, { onInvalidSpec });
  return <div ref={ref} />;
}

const views = [
  ...['chart', 'layer', 'table', 'graph', 'sankey', 'tilemap', 'barlist', 'map', 'race'].map(
    (kind) => ({
      kind,
      name: kind,
      View: Visualization,
    }),
  ),
  { kind: 'chart', name: 'useChart', View: ChartHook },
  { kind: 'table', name: 'useTable', View: TableHook },
];
it.each(views)('$name keeps the view for a handled rejection and retries', ({ kind, View }) => {
  const problems: string[] = [];
  const handler = (error: Error) => problems.push(error.message.split('\n')[1].split(':')[0]);
  const valid = fixture(kind, original);
  const bad = { ...fixture(kind, 'Rejected headline'), locale: 5 } as unknown as VizSpec;
  const view = render(
    <View
      spec={valid}
      onInvalidSpec={() => {
        throw new Error('Stale listener');
      }}
    />,
  );
  expect(view.container.textContent).toContain(original);
  const before = view.container.innerHTML;
  view.rerender(<View spec={bad} onInvalidSpec={handler} />);
  expect(problems).toEqual(['/locale']);
  expect(view.container.innerHTML).toEqual(before);
  // An equivalent copy of the refused draft is the same rejection; it is not reported again.
  view.rerender(<View spec={{ ...bad }} onInvalidSpec={handler} />);
  expect(problems).toEqual(['/locale']);
  expect(view.container.innerHTML).toEqual(before);
  view.rerender(<View spec={fixture(kind, next)} onInvalidSpec={handler} />);
  expect(view.container.textContent).toContain(next);
  expect(view.container.textContent).not.toContain(original);
  view.unmount();
  expect(view.container.textContent).toBe('');
});

it('keeps the accepted table when the discriminator is mistyped in a direct hook update', () => {
  const issues: Error[] = [];
  const onInvalidSpec = (error: Error) => issues.push(error);
  const input = fixture('table', original);
  const view = render(<TableHook spec={input} onInvalidSpec={onInvalidSpec} />);
  const before = view.container.innerHTML;
  const invalid = { ...input, type: 'tabel' } as unknown as VizSpec;
  view.rerender(<TableHook spec={invalid} onInvalidSpec={onInvalidSpec} />);
  expect(issues).toEqual([
    expect.objectContaining({
      code: 'INVALID_SPEC',
      errors: [expect.objectContaining({ path: '/type', code: 'INVALID_VALUE' })],
    }),
  ]);
  expect(view.container.innerHTML).toBe(before);
  view.rerender(<TableHook spec={fixture('table', next)} onInvalidSpec={onInvalidSpec} />);
  expect(view.container.textContent).toContain(next);
  view.unmount();
});

it.each(
  views,
)('$name reports an invalid first draft once when the handler sets state, then mounts a correction', ({
  kind,
  View,
}) => {
  const reports: Error[] = [];
  function Editor({ invalid }: { invalid: boolean }) {
    const [problem, setProblem] = useState<Error>();
    const spec = invalid
      ? ({ ...fixture(kind, original), locale: 5 } as unknown as VizSpec)
      : fixture(kind, next);
    return (
      <>
        <output>{problem?.message}</output>
        <View
          spec={spec}
          onInvalidSpec={(error) => {
            reports.push(error);
            // Bound a broken feedback loop so the rejection is visible in the failure.
            if (reports.length < 4) setProblem(error);
          }}
        />
      </>
    );
  }
  const view = render(
    <StrictMode>
      <Editor invalid />
    </StrictMode>,
  );
  expect(reports).toEqual([expect.objectContaining({ code: 'INVALID_SPEC' })]);
  expect(view.container.querySelector('output')?.textContent).toContain('Invalid spec');
  expect(view.container.textContent).not.toContain(original);
  view.rerender(
    <StrictMode>
      <Editor invalid={false} />
    </StrictMode>,
  );
  expect(view.container.textContent).toContain(next);
  view.unmount();
});

it('checks the second nested leaf before replacing the current family', () => {
  const problems: string[] = [];
  const onInvalidSpec = (error: Error) => problems.push(error.message.split('\n')[1].split(':')[0]);
  const view = render(<Visualization spec={fixture('table', original)} />);
  const before = view.container.innerHTML;
  view.rerender(<Visualization spec={inheritedOverlay('missing')} onInvalidSpec={onInvalidSpec} />);
  expect(problems).toEqual(['/layer/1/layer/0/encoding/y/field']);
  expect(view.container.innerHTML).toBe(before);
  view.rerender(<Visualization spec={inheritedOverlay()} onWarn={() => {}} />);
  expect(overlayMarks(view.container)).toEqual([
    ['line-0', 'A'],
    ['point-1', 'A'],
    ['point-2', 'A'],
  ]);
  view.unmount();
});
