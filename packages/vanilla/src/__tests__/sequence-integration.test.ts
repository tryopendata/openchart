/** Public API and observation reader on the same chart instance. */
import { expect, it, vi } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../index';
import { createObservationReader } from '../observation-reader';
import { chartSequence, type SequenceSnapshot } from '../sequence';

it('protects pinned observations during motion and reconciles them to the settled date window', () => {
  const host = createContainer(640, 420);
  const spec = rates(true);
  const chart = createChart(host, spec, {
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
  });
  const reader = createObservationReader(host, chart, spec, () => {});
  const player = chart.sequence!;
  const jan = spec.data[1],
    april = spec.data[10],
    south = spec.data[9];
  const pins = () => reader.selection.pinned.map((x) => [x.datum.Date, x.datum.Region]);
  try {
    reader.pin(april);
    reader.pin(south);
    expect(pins()).toEqual([
      ['2024-04-01', 'North'],
      ['2024-04-01', 'South'],
    ]);
    player.seek(5400);
    reader.pin(jan);
    expect(pins().some(([date]) => date === '2024-01-01')).toBe(false);
    player.goTo('zoom');
    reader.pin(jan);
    reader.pin(south);
    expect(pins()).toEqual([['2024-04-01', 'North']]);
    const table = host.querySelector('table')!;
    expect(table.textContent).toContain('North');
    expect(table.textContent).not.toMatch(/South|West/);
    player.goTo('return');
    reader.pin(south);
    expect(pins()).toEqual([
      ['2024-04-01', 'North'],
      ['2024-04-01', 'South'],
    ]);
    expect(host.querySelector('table')!.textContent).toContain('West');
  } finally {
    reader.destroy();
    chart.destroy();
    host.remove();
  }
});

it('retimes one step, retires the old player and keeps Return fixed with motion disabled', () => {
  const host = createContainer(320, 420);
  const spec = { ...rates(), animation: false as const };
  const chart = createChart(host, spec, { sequence: chartSequence(sequence()) });
  const original = chart.sequence!;
  const changes: SequenceSnapshot[] = [];
  try {
    original.subscribe((state) => changes.push(state));
    original.seek(7150);
    expect(host.querySelector('.oc-annotation-dot')).not.toBeNull();
    expect(host.querySelector('[data-oc-note-motion]')).toBeNull();
    const delayed = sequence();
    delayed.steps[2].atMs = 7500;
    chart.update(spec, { sequence: chartSequence(delayed) });
    const player = chart.sequence!;
    expect(original.play().ok).toBe(false);
    expect(original.exportSVG('zoom').ok).toBe(false);
    expect(player.play()).toMatchObject({ ok: false, diagnostics: [{ code: 'motion-disabled' }] });
    player.seek(7150);
    expect(host.querySelector('.oc-annotation-dot')).toBeNull();
    player.seek(7500);
    expect(host.querySelector('.oc-annotation-dot')).not.toBeNull();
    player.seek(10000);
    expect(
      Array.from(host.querySelectorAll('.oc-mark-line'), (el) => el.getAttribute('data-key')),
    ).toEqual(['South', 'North', 'West']);
    expect(changes.at(-1)).toEqual({
      timeMs: 7150,
      durationMs: 10900,
      playing: false,
      ended: false,
      stepId: 'zoom',
    });
  } finally {
    chart.destroy();
    host.remove();
  }
});

it('clicking a settled callout returns its own note and companion path', () => {
  const host = createContainer(640, 420);
  const clicks: unknown[] = [];
  const chart = createChart(host, rates(), {
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
    onAnnotationClick: (note, _event, ref) => clicks.push([note, ref]),
  });
  try {
    chart.sequence!.goTo('zoom');
    host
      .querySelector('.oc-annotation[data-annotation-id="low"]')!
      .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(clicks).toEqual([
      [
        expect.objectContaining({ id: 'low', text: 'April low', y: 42 }),
        expect.objectContaining({ id: 'low', path: '/sequence/annotations/1' }),
      ],
    ]);
  } finally {
    chart.destroy();
    host.remove();
  }
});

it('pauses on the last good frame if theme measurement fails and accepts a later theme', () => {
  const host = createContainer(640, 420);
  const diagnostics: unknown[] = [];
  const chart = createChart(host, rates(), {
    sequence: chartSequence({ ...sequence(), start: 'manual' }),
    onSequenceDiagnostic: (d) => diagnostics.push(d),
  });
  const player = chart.sequence!;
  const history: SequenceSnapshot[] = [];
  try {
    player.subscribe((state) => history.push(state));
    player.seek(7500);
    player.play();
    const prior = host.querySelector('.oc-mark-line path')!.getAttribute('d');
    // Malformed theme options now fall back. Fail the measurement itself.
    const error = new Error('Font measurement unavailable');
    const measurement = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockImplementation(() => {
        throw error;
      });
    try {
      chart.setTheme({ theme: { fonts: { family: 'Example Sans' } } });
    } finally {
      measurement.mockRestore();
    }
    expect(history.at(-1)).toMatchObject({ playing: false, timeMs: 7500 });
    expect(diagnostics).toContainEqual(
      expect.objectContaining({ code: 'invalid-reflow', cause: error }),
    );
    expect(host.querySelector('.oc-mark-line path')!.getAttribute('d')).toBe(prior);
    chart.setTheme({ darkMode: 'force' });
    expect(chart.layout.theme.isDark).toBe(true);
  } finally {
    chart.destroy();
    host.remove();
  }
});
