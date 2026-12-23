/** Work queued while a reader drags a note on a sequence-bound chart in edit mode. */
import type { ChartSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { rates, sequence } from '../../../../examples/src/data/chart-sequences';
import { chartSequence } from '../sequence';
import {
  destroyCharts,
  find,
  invalidSpec,
  type Mounted,
  mountNote,
  view,
} from './deferred-chart-renders.test-support';

afterEach(destroyCharts);

const base: ChartSpec = {
  ...rates(),
  chrome: { title: 'Annual rates' },
  annotations: [{ type: 'text', id: 'anchor', text: 'Anchor', x: '2024-06-01', y: 51 }],
  overrides: { compact: { annotations: [] } },
};
const story = () => {
  const draft = sequence();
  // The compact breakpoint drops the note this step names, so a narrow reflow is refused.
  draft.steps[0].spec.annotations!.push({ ref: 'anchor', visible: false });
  return { ...draft, start: 'manual' as const };
};

function mountBound() {
  const problems: string[] = [];
  const m = mountNote({
    spec: base,
    options: {
      sequence: chartSequence(story()),
      onSequenceDiagnostic: (problem) => problems.push(problem.code),
    },
  });
  expect(m.chart.sequence).not.toBeNull();
  return { ...m, problems };
}
type Bound = ReturnType<typeof mountBound>;

function queueAll(m: Mounted) {
  m.chart.setTheme({ darkMode: 'force', theme: { chrome: { title: { color: '#724216' } } } });
  m.resize(640, 480);
  m.chart.setHighlight(['North']);
}
const lineOrder = (m: Mounted) =>
  m.chart.layout.marks.flatMap((mark) => (mark.type === 'line' ? [mark.key] : []));

describe('work queued during a drag on a sequence-bound chart', () => {
  it.each<[string, (m: Bound) => void]>([
    ['a release', (m) => m.release()],
    ['a pointer cancel', () => document.dispatchEvent(new Event('pointercancel'))],
    ['a switch to read', (m) => m.chart.setInteraction('read')],
    ['a width change', (m) => m.resize(700, 480)],
    ['an update that drops the sequence', (m) => m.chart.update(base, { sequence: null })],
    [
      'a refused spec and a release',
      (m) => {
        expect(() => m.chart.update(invalidSpec)).toThrow('/mark');
        m.release();
      },
    ],
    [
      'a refused sequence and a release',
      (m) => {
        const broken = story();
        broken.steps[2].atMs = 5500;
        const accepted = m.chart.sequence;
        expect(
          m.chart.update(base, {
            sequence: chartSequence(broken),
            appearance: { darkMode: 'off' },
          }),
        ).toBe(false);
        expect(m.problems.at(-1)).toBe('invalid-timing');
        expect(m.chart.sequence).toBe(accepted);
        m.release();
      },
    ],
  ])('applies it all when %s ends the drag', (_name, end) => {
    const control = mountBound();
    queueAll(control);
    end(control);
    const m = mountBound();
    const markup = m.host.innerHTML;
    m.drag();
    const dragging = find(m.host, 'svg').outerHTML;
    queueAll(m);
    expect(find(m.host, 'svg').outerHTML).toBe(dragging);
    end(m);
    expect(m.host.innerHTML).not.toBe(markup);
    expect(view(m)).toEqual(view(control));
    expect(view(m).live.title).toEqual(['Annual rates', '30px', '#724216']);
    expect(m.chart.layout.dimensions.height).toBe(480);
    const renders = m.renders();
    m.release();
    expect(m.renders()).toBe(renders);
    for (const chart of [control, m]) chart.resize(720, 440);
    expect(view(m)).toEqual(view(control));
  });

  it.each<[string, (m: Mounted) => void]>([
    ['a theme change', (m) => m.chart.setTheme({ darkMode: 'force' })],
    [
      'a refresh',
      (m) => {
        m.host.style.setProperty('--oc-title-size', '26px');
        m.chart.refreshTheme();
      },
    ],
    ['a resize', (m) => m.resize(640, 480)],
    [
      'a theme change and a refresh',
      (m) => {
        m.chart.setTheme({ darkMode: 'force' });
        m.host.style.setProperty('--oc-title-size', '26px');
        m.chart.refreshTheme();
      },
    ],
  ])('keeps a queued highlight when %s follows it', (_name, follow) => {
    const act = (m: Mounted) => {
      m.chart.setHighlight(['North']);
      follow(m);
    };
    const control = mountBound();
    act(control);
    const m = mountBound();
    m.drag();
    act(m);
    m.release();
    expect(lineOrder(m)).toEqual(['South', 'West', 'North']);
    expect(view(m)).toEqual(view(control));
  });

  it('keeps an update when a refresh follows it and a highlight', () => {
    const m = mountBound();
    m.chart.setHighlight(['North']);
    m.chart.update({ ...base, chrome: { title: 'Revised rates' } });
    m.host.style.setProperty('--oc-title-size', '26px');
    m.chart.refreshTheme();
    expect(view(m).live.title.slice(0, 2)).toEqual(['Revised rates', '26px']);
  });

  it('returns to the starting look when a queued highlight is cleared', () => {
    const m = mountBound();
    const start = view(m);
    m.drag();
    m.chart.setHighlight(['North']);
    m.chart.setHighlight(null);
    m.release();
    expect(view(m)).toEqual(start);
  });

  it('drops the queued look when the reflow that carries it is refused', () => {
    const m = mountBound();
    const accepted = { lines: lineOrder(m), title: view(m).live.title };
    m.drag();
    m.chart.setHighlight(['North']);
    m.chart.setTheme({ darkMode: 'force' });
    m.resize(320, 420);
    expect(m.problems).toEqual(['unknown-annotation']);
    expect(m.chart.layout.dimensions.width).toBe(640);
    m.release();
    m.resize(680, 420);
    expect(m.chart.layout.dimensions.width).toBe(680);
    expect(m.chart.layout.theme.isDark).toBe(false);
    expect({ lines: lineOrder(m), title: view(m).live.title }).toEqual(accepted);
  });

  it('draws nothing after destroy', () => {
    const m = mountBound();
    m.drag();
    queueAll(m);
    m.chart.destroy();
    m.release();
    expect(m.host.innerHTML).toBe('');
    expect(m.host.classList.contains('oc-dark')).toBe(false);
    expect([m.edits, m.chart.sequence]).toEqual([[], null]);
  });
});
