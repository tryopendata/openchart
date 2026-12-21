import type { ChartSpec, SequenceDiagnostic } from '@opendata-ai/openchart-core';
import { expect, it, onTestFinished } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { createContainer } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';
import { createMountBinding } from '../mount-binding';
import { chartSequence, type SequenceBinding } from '../sequence';

const companion = () => chartSequence({ ...sequence(), start: 'manual' });
function mounted() {
  const diagnostics: SequenceDiagnostic[] = [];
  const host = createContainer(640, 420);
  const binding = createMountBinding<
    ChartInstance,
    ChartSpec,
    { sequence?: SequenceBinding | null },
    { renderer?: 'svg' | 'canvas' }
  >({
    create: (m) =>
      createChart(host, m.spec, {
        ...m.appearance,
        ...m.structure,
        autoResize: false,
        sequence: m.cues.sequence ?? undefined,
        onSequenceDiagnostic: (d) => diagnostics.push(d),
      }),
  });
  const base = { ...rates(), chrome: { title: 'Base' } };
  binding.sync({ spec: base, cues: { sequence: companion() } });
  onTestFinished(() => binding.dispose());
  const title = () => host.querySelector('.oc-title')?.textContent;
  return { binding, diagnostics, title, base };
}

it('keeps a settled step when a render passes the equivalent companion again', () => {
  const { binding, base } = mounted();
  binding.instance!.sequence!.goTo('zoom');
  const view = () => binding.instance!.layout.marks.map((m) => m.type);
  const before = view();
  expect(binding.sync({ spec: base, cues: { sequence: companion() } })).toBe('keep');
  expect(view()).toEqual(before);
});

it('keeps accepted inputs when a sequence reports rejection without throwing', () => {
  const { binding, diagnostics, title } = mounted();
  const spec = { ...rates(), chrome: { title: 'Correction' } };
  const appearance = { theme: { chrome: { title: { fontSize: 33 } } } };
  const invalid = chartSequence({ version: 999 });
  binding.sync({ spec, appearance, cues: { sequence: invalid } });
  expect(diagnostics[0].code).toBe('invalid-sequence');
  expect([
    title(),
    binding.accepted?.spec.chrome?.title,
    binding.accepted?.appearance.theme,
  ]).toEqual(['Base', 'Base', undefined]);
  const prior = diagnostics.slice();
  binding.sync({ spec, appearance, cues: { sequence: chartSequence({ version: 999 }) } });
  expect(diagnostics).toEqual(prior);
  binding.sync({ spec, appearance, cues: { sequence: companion() } });
  expect([title(), binding.instance!.layout.theme.chrome.title.fontSize]).toEqual([
    'Correction',
    33,
  ]);
});

it('refuses a renderer that cannot host the accepted companion and allows a later restyle', () => {
  const { binding, diagnostics, base, title } = mounted();
  const player = binding.instance!.sequence!;
  player.goTo('zoom');
  const draft = {
    spec: base,
    structure: { renderer: 'canvas' as const },
    cues: { sequence: companion() },
  };
  expect(binding.sync(draft)).toBe('keep');
  expect(
    binding.sync({ ...draft, cues: { sequence: companion() }, appearance: { darkMode: 'force' } }),
  ).toBe('restyle');
  expect(diagnostics).toEqual([
    {
      code: 'unsupported-renderer',
      path: 'options.renderer',
      message: 'Sequences require SVG.',
      suggestion: 'Choose svg or auto.',
    },
  ]);
  expect([title(), binding.instance!.layout.theme.isDark, player.goTo('return').ok]).toEqual([
    'Base',
    true,
    true,
  ]);
  expect(binding.sync({ ...draft, structure: { renderer: 'svg' } })).toBe('recreate');
  expect(player.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'disposed' }] });
  expect(binding.instance!.sequence!.goTo('zoom').ok).toBe(true);
});
