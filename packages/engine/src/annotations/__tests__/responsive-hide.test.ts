import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../compile';

const base: ChartSpec = {
  mark: 'point',
  data: [
    { x: 0, y: 0 },
    { x: 10, y: 10 },
  ],
  encoding: { x: { field: 'x', type: 'quantitative' }, y: { field: 'y', type: 'quantitative' } },
  responsive: { compactAnnotationLimit: 0 },
  annotations: [
    { type: 'text', x: 4, y: 4, text: 'Hidden on phones', responsive: 'hide' },
    { type: 'text', x: 2, y: 2, text: 'Pinned', responsive: false },
    { type: 'text', x: 8, y: 8, text: 'Folded', responsive: true },
    { type: 'range', x1: 3, x2: 5, responsive: 'hide' },
    { type: 'refline', y: 7, responsive: 'hide' },
  ],
};

describe('compact annotation hiding', () => {
  for (const axisTick of [12, 14]) {
    it.each([
      330, 360, 680,
    ])(`preserves source identity at width %i (axisTick=${axisTick})`, (width) => {
      const layout = compileChart(base, {
        width,
        height: 600,
        theme: { fonts: { sizes: { axisTick } } },
      });
      expect(layout.annotations.map((a) => a.specIndex)).toEqual(
        width < 400 ? [1, 2] : [0, 1, 2, 3, 4],
      );
      expect(layout.unplacedAnnotations ?? []).toEqual([]);
      if (width < 400) {
        expect(layout.chrome.footnotes?.map((n) => [n.specIndex, n.index, n.text])).toEqual([
          [2, 3, 'Folded'],
        ]);
        expect(layout.annotations.find((a) => a.specIndex === 1)?.footnoteIndex).toBeUndefined();
      }
    });
  }

  it('hides even when automatic thinning is disabled', () => {
    const layout = compileChart(
      { ...base, responsive: { autoThin: false } },
      { width: 360, height: 600 },
    );
    expect(layout.annotations.map((a) => a.specIndex)).toEqual([1]);
    expect(layout.chrome.footnotes ?? []).toEqual([]);
    expect(layout.unplacedAnnotations ?? []).toEqual([]);
  });

  it('hides in compact facet panels without renumbering the other notes', () => {
    const layout = compileChart(
      {
        ...base,
        data: ['A', 'B'].flatMap((group) => base.data.map((row) => ({ ...row, group }))),
        encoding: { ...base.encoding, facet: { field: 'group', type: 'nominal', columns: 2 } },
      },
      { width: 360, height: 700 },
    );
    expect(layout.facet?.panels.map((panel) => panel.annotations.map((a) => a.specIndex))).toEqual([
      [1, 2],
      [1, 2],
    ]);
    expect(layout.chrome.footnotes?.map((n) => n.specIndex)).toEqual([2]);
    expect(layout.unplacedAnnotations ?? []).toEqual([]);
  });
});

it.each([
  330, 360, 680,
])('keeps labeled rules and ranges inline without automatic thinning at %i', (width) => {
  for (const axisTick of [12, 14]) {
    const layout = compileChart(
      {
        ...base,
        responsive: { autoThin: false },
        annotations: [
          { type: 'range', x1: 2, x2: 8, label: 'Window' },
          { type: 'refline', y: 5, label: 'Average' },
          { type: 'refline', x: 6, label: 'Event' },
          { type: 'refline', x: 1, label: 'Full only', responsive: 'hide' },
        ],
      },
      { width, height: 600, theme: { fonts: { sizes: { axisTick } } } },
    );
    const visible = layout.annotations.map(({ label }) => label?.visible && label.text);
    expect(visible).toEqual(
      width < 400 ? ['Window', 'Average', 'Event'] : ['Window', 'Average', 'Event', 'Full only'],
    );
    expect(layout.chrome.footnotes ?? []).toEqual([]);
  }
});
