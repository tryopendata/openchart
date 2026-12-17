import { type ChartSpec, elementRef } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { annotationCrowdedSpec } from '../../../../../examples/src/gallery/features-annotations.demos';
import { compileChart } from '../../compile';
import { createAnnotationEditContext, inverseLabelPlacement } from '../edit-context';

const spec: ChartSpec = {
  ...annotationCrowdedSpec,
  responsive: { compactAnnotationLimit: 1 },
  annotations: annotationCrowdedSpec.annotations!.map((a) =>
    a.type === 'text' ? { ...a, maxWidth: 130 } : a,
  ),
};

describe('wrapped side callouts', () => {
  it('centers soft wraps on the right while retaining the first baseline for authored breaks', () => {
    const render = (subtitle: string) =>
      compileChart(
        {
          ...spec,
          annotations: [
            {
              type: 'text',
              x: 5,
              y: 5,
              text: 'Detail',
              anchor: 'right',
              offset: { dx: 10, dy: -35 },
              maxWidth: 130,
              subtitle,
              subtitleFontSize: 15,
            },
          ],
        },
        { width: 680, height: 450 },
      ).annotations[0];
    const wrapped = render('Context for the observation');
    const authored = render('Context for the\nobservation');
    expect(wrapped.subtitle!.lines).toEqual(authored.subtitle!.lines);
    const lastBaseline = wrapped.subtitle!.y + 15 * 1.3;
    expect((wrapped.label!.y + lastBaseline) / 2).toBeCloseTo(wrapped.dot!.y - 35);
    expect(authored.label!.y).toBeCloseTo(authored.dot!.y - 35);
    expect(wrapped.label!.x).toEqual(authored.label!.x);
  });

  for (const axisTick of [12, 13, 14]) {
    it.each([
      320, 330, 360, 390, 680,
    ])(`keeps the pinned subtitle clear of the markers at %ipx with ${axisTick}px ticks`, (width) => {
      for (const darkMode of [false, true]) {
        const layout = compileChart(spec, {
          width,
          height: 850,
          darkMode,
          theme: { fonts: { sizes: { axisTick } } },
        });
        if (width < 400) {
          expect(layout.annotations.filter((a) => !a.footnoteIndex).map((a) => a.id)).toEqual([
            'crowded-0',
            'crowded-12',
            'crowded-13',
          ]);
          expect(layout.chrome.footnotes?.map((note) => note.index)).toEqual([
            2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
          ]);
        }
        const ctx = createAnnotationEditContext(layout, spec);
        for (const index of [12, 13]) {
          const pinned = layout.annotations[index];
          expect(pinned.label).toMatchObject({ text: 'Kept inline', visible: true });
          expect(pinned.subtitle?.lines).toEqual(['Context for the', 'observation']);
          expect(
            inverseLabelPlacement(ctx, elementRef.annotation(index, pinned.id), pinned.bounds!),
          ).toEqual({ anchor: 'left', offset: { dx: -20, dy: -30 }, responsive: false });
          for (const [i, fraction] of [
            [4, 0.1],
            [5, 0.35],
          ] as const) {
            const marker = layout.annotations[i];
            const point = marker.label!.connector?.endpoint ?? marker.dot!;
            expect(point.x).toBeCloseTo(layout.area.x + layout.area.width * fraction);
            expect(point.y).toBeCloseTo(layout.area.y + layout.area.height / 2);
            // Numbered keys have an 8px radius and a 1.5px stroke.
            const radius = marker.footnoteIndex
              ? 8.75
              : marker.dot!.radius + marker.dot!.strokeWidth / 2;
            expect(pinned.bounds!.y + pinned.bounds!.height).toBeLessThan(point.y - radius);
          }
        }
      }
    });
  }
});
