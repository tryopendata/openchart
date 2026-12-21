import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { createAutoHeightContainer } from '../../__test-fixtures__/dom';
import { createChart } from '../../mount';
import { chartSequence } from '..';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function setup() {
  vi.useFakeTimers();
  let fire: () => void;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        fire = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  let width = 640;
  const container = createAutoHeightContainer(() => width);
  const base: ChartSpec = {
    ...rates(),
    annotations: [{ type: 'text', id: 'anchor', text: 'Anchor', x: '2024-01-01', y: 51 }],
    overrides: { compact: { annotations: [] } },
  };
  base.data = base.data.map((row) => ({ ...row, Reference: row.South }));
  base.encoding.tooltip = [
    { field: 'Rate', type: 'quantitative' },
    { field: 'Reference', type: 'quantitative' },
  ];
  const story = sequence();
  story.steps[0].spec.annotations!.push({ ref: 'anchor', visible: false });
  const errors: string[] = [];
  const chart = createChart(container, base, {
    sequence: chartSequence({ ...story, start: 'manual' }),
    onSequenceDiagnostic: (problem) => errors.push(problem.code),
    interaction: 'read',
    onEdit: () => {},
  });
  onTestFinished(() => {
    chart.destroy();
    container.remove();
  });
  const control = chart.sequence!;
  function resize(next: number) {
    width = next;
    fire();
    vi.advanceTimersByTime(16);
  }
  function suspend() {
    control.seek(7500);
    resize(320);
    expect(errors).toContain('unknown-annotation');
    expect(control.play().ok).toBe(false);
  }
  return { chart, control, container, media, resize, suspend };
}

it('recovers when the observer reports exactly the last accepted auto size', () => {
  const { control, resize, suspend } = setup();
  suspend();
  resize(640);
  expect(control.play()).toMatchObject({ ok: true });
});

it('resets the accepted view before enabling annotation edits during a refusal', () => {
  const { control, chart, container, resize, suspend } = setup();
  suspend();
  chart.setInteraction('edit');
  resize(680);
  expect(chart.getInteraction()).toBe('edit');
  expect(container.querySelector('[data-annotation-id="anchor"]')).not.toBeNull();
  expect(container.querySelector('[data-annotation-id="low"]')).toBeNull();
  expect(control.play().ok).toBe(false);
});

it('applies a changed motion preference only when a new size succeeds', () => {
  const { control, media, container, resize, suspend } = setup();
  suspend();
  const before = container.innerHTML;
  media.matches = true;
  media.dispatchEvent(new Event('change'));
  expect(container.innerHTML === before).toBe(true);
  resize(680);
  expect(container.querySelector('table')).not.toBeNull();
  expect(control.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'motion-disabled' }] });
});

it('restores the same series on theme change when each has two tooltip fields', () => {
  const { chart, container } = setup();
  const press = (key: string) => container.dispatchEvent(new KeyboardEvent('keydown', { key }));
  press('ArrowRight');
  press('ArrowDown');
  press('ArrowDown');
  const raised = () =>
    Array.from(container.querySelectorAll('.oc-tooltip-row--emphasis'), (row) => row.textContent);
  const before = raised();
  expect(before).toEqual([expect.stringContaining('North'), expect.stringContaining('North')]);
  chart.setTheme({ darkMode: 'force' });
  expect(raised()).toEqual(before);
});

it('reflows the accepted companion after a caller edits and resubmits its draft', () => {
  const draft = sequence();
  const host = createAutoHeightContainer(() => 640);
  const problems: string[] = [];
  const chart = createChart(host, rates(), {
    autoResize: false,
    sequence: chartSequence(draft),
    onSequenceDiagnostic: (d) => problems.push(d.path),
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const player = chart.sequence!;
  player.goTo('zoom');
  draft.steps[2].id = 'detail';
  chart.setTheme({ darkMode: 'force' });
  expect(host.textContent).toContain('April low');
  draft.steps[2].atMs = 5500;
  chart.update(rates(), { sequence: chartSequence(draft) });
  chart.resize();
  expect(problems).toEqual(['steps[2].atMs']);
  expect(player.goTo('zoom').ok).toBe(true);
  expect(host.textContent).toContain('April low');
});

it('reports an unserializable companion without replacing the accepted controller', () => {
  const host = createAutoHeightContainer(() => 640);
  const problems: unknown[] = [];
  const chart = createChart(host, rates(), {
    autoResize: false,
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
    onSequenceDiagnostic: (d) => problems.push(d),
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const player = chart.sequence!;
  const broken = sequence();
  const cause = new Error('Draft is no longer available');
  Object.defineProperty(broken, 'toJSON', {
    value: () => {
      throw cause;
    },
  });
  chart.update(rates(), { sequence: chartSequence(broken) });
  expect(problems).toMatchObject([{ code: 'invalid-sequence', path: 'sequence', cause }]);
  expect(player.goTo('zoom').ok).toBe(true);
});

it('stages a controlled highlight with the incoming base and ignores malformed overrides', () => {
  const host = createAutoHeightContainer(() => 640);
  const base = rates();
  const chart = createChart(host, base, {
    autoResize: false,
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const lines = () => chart.layout.marks.flatMap((m) => (m.type === 'line' ? [m.key] : []));
  chart.update(base, { highlight: ['North'] });
  expect(lines()).toEqual(['South', 'West', 'North']);
  const authored = {
    ...base,
    encoding: {
      ...base.encoding,
      color: { field: 'Region', type: 'nominal' as const, highlight: 'North' },
    },
  };
  for (const value of [false, {}, 'West', [4]]) {
    chart.update(authored, { highlight: value as never });
    expect(lines()).toEqual(['South', 'West', 'North']);
  }
  chart.update(authored, { highlight: null });
  expect(lines()).toEqual(['South', 'North', 'West']);
  expect(authored.encoding.color.highlight).toBe('North');
});

it('delivers an already queued publisher change after a rejected companion update', async () => {
  const host = createAutoHeightContainer(() => 640);
  const problems: string[] = [];
  const chart = createChart(host, rates(), {
    autoResize: false,
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
    onSequenceDiagnostic: (d) => problems.push(d.path),
  });
  onTestFinished(() => {
    chart.destroy();
    host.remove();
  });
  const draft = sequence();
  draft.steps[2].atMs = 5500;
  host.style.setProperty('--oc-title-size', '37px');
  chart.update(rates(), { sequence: chartSequence(draft) });
  expect(problems).toEqual(['steps[2].atMs']);
  await vi.waitFor(() => expect(chart.layout.theme.chrome.title.fontSize).toBe(37));
  expect(chart.sequence?.goTo('zoom').ok).toBe(true);
});
