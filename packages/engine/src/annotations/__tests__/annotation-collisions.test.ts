/** computeAnnotations: label collisions, obstacles, SVG and chrome bounds, and auto placement order. */
import type { Annotation, Rect } from '@opendata-ai/openchart-core';
import { describe, expect, it, vi } from 'vitest';
import { computeScales } from '../../layout/scales';
import { computeAnnotations } from '../compute';
import { ConnectorCrossings } from '../connector-crossings';
import { heuristicMeasure as annotationMeasureForTest } from '../geometry';
import { normalizeObstacles as normalizeObstaclesForTest } from '../placement';
import { chartArea, fullStrategy, makeSpec } from './annotations.test-support';

describe('computeAnnotations', () => {
  describe('annotation-to-annotation collision', () => {
    it('nudges second annotation when two overlap at the same data point', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'First note' },
        { type: 'text', x: '2020-01-01', y: 20, text: 'Second note' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(2);

      const label1 = annotations[0].label!;
      const label2 = annotations[1].label!;

      // Both should be visible
      expect(label1.visible).toBe(true);
      expect(label2.visible).toBe(true);

      // Labels should not overlap: their positions should differ
      const samePosition = label1.x === label2.x && label1.y === label2.y;
      expect(samePosition).toBe(false);
    });

    it('nudges second annotation when nearby data points produce overlapping labels', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'First annotation' },
        { type: 'text', x: '2020-01-01', y: 21, text: 'Second annotation' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(2);

      const label1 = annotations[0].label!;
      const label2 = annotations[1].label!;

      // After collision resolution, bounding boxes should not overlap
      // Check that at least one coordinate differs meaningfully
      const dy = Math.abs(label1.y - label2.y);
      const dx = Math.abs(label1.x - label2.x);
      expect(dx + dy).toBeGreaterThan(5);
    });

    it('recomputes connector origin after nudging', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'First note',
          offset: { dx: 0, dy: -60 },
        },
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Second note',
          offset: { dx: 0, dy: -60 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      const nudged = annotations[1];
      const nudgedLabel = nudged.label!;

      // The nudged annotation should still have a connector
      expect(nudgedLabel.connector).toBeDefined();

      // The origin must sit just outside the nudged block, not the original one.
      const b = nudged.bounds!;
      const { from } = nudgedLabel.connector!;
      const inside =
        from.x >= b.x && from.x <= b.x + b.width && from.y >= b.y && from.y <= b.y + b.height;
      expect(inside).toBe(false);

      const distFromBlock = Math.min(
        Math.abs(from.y - b.y),
        Math.abs(from.y - (b.y + b.height)),
        Math.abs(from.x - b.x),
        Math.abs(from.x - (b.x + b.width)),
      );
      // The origin clears the NUDGED block by the standoff gap and no more. The ray
      // leaves the box diagonally, so the CONNECTOR_STANDOFF (6) splits across x and
      // y and the perpendicular clearance lands somewhere in (BOX_INFLATE,
      // BOX_INFLATE + CONNECTOR_STANDOFF] = (2, 8]. A connector rebuilt against the
      // pre-nudge bounds strands the origin tens of pixels off the block, which the
      // old 20px window still admitted.
      expect(distFromBlock).toBeGreaterThan(2);
      expect(distFromBlock).toBeLessThanOrEqual(8);
    });

    // The subtitle carries absolute coordinates, so a nudge that only moved the
    // label used to leave the subtitle stranded at the original position.
    it('subtitle moves with a nudged label', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'First note', subtitle: 'Context one' },
        { type: 'text', x: '2020-01-01', y: 20, text: 'Second note', subtitle: 'Context two' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      const single = computeAnnotations(makeSpec([spec.annotations[1]]), {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      })[0];

      const nudged = annotations[1];
      const dx = nudged.label!.x - single.label!.x;
      const dy = nudged.label!.y - single.label!.y;
      expect(Math.abs(dx) + Math.abs(dy)).toBeGreaterThan(0);

      // The subtitle shifted by the same delta as its label.
      expect(nudged.subtitle!.x).toBeCloseTo(single.subtitle!.x + dx, 5);
      expect(nudged.subtitle!.y).toBeCloseTo(single.subtitle!.y + dy, 5);

      // And the label/subtitle gap is unchanged.
      expect(nudged.subtitle!.y - nudged.label!.y).toBeCloseTo(
        single.subtitle!.y - single.label!.y,
        5,
      );
    });

    // Auto-placement (compute.ts Pass 2) stamps a new label position from the
    // placement search; the subtitle must land where the search scored it.
    it('subtitle follows an auto-placed label', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Auto placed',
          subtitle: 'Its context line',
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales,
        chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: 600, height: 400 },
        measure: (text, font) => text.length * font.fontSize * 0.6,
      });

      const ann = annotations[0];
      const label = ann.label!;
      const sub = ann.subtitle!;
      const fontSize = label.style.fontSize as number;
      const lineHeight = label.style.lineHeight as number;

      expect(sub.x).toBeCloseTo(label.x, 5);
      expect(sub.y).toBeCloseTo(label.y + fontSize * lineHeight * 1 + 2, 5);
      expect(sub.style.textAnchor).toBe(label.style.textAnchor);
      // The stamped bounds cover both lines.
      expect(ann.bounds!.height).toBeGreaterThan(fontSize * lineHeight);
    });

    it('resolves three overlapping annotations without any collision', () => {
      const spec = makeSpec([
        { type: 'text', x: '2020-01-01', y: 20, text: 'Note A' },
        { type: 'text', x: '2020-01-01', y: 20, text: 'Note B' },
        { type: 'text', x: '2020-01-01', y: 20, text: 'Note C' },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(3);

      // All three should be visible
      for (const ann of annotations) {
        expect(ann.label!.visible).toBe(true);
      }

      // All three should have distinct positions
      const positions = annotations.map((a) => `${a.label!.x.toFixed(1)},${a.label!.y.toFixed(1)}`);
      const unique = new Set(positions);
      expect(unique.size).toBe(3);
    });

    it('does not nudge annotations that already have distinct positions', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 10,
          text: 'Low point',
          anchor: 'bottom',
          offset: { dx: 0, dy: 40 },
        },
        {
          type: 'text',
          x: '2022-01-01',
          y: 40,
          text: 'High point',
          anchor: 'top',
          offset: { dx: 0, dy: -40 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      // Compute once to get positions
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(2);

      // These annotations are far apart, so positions should match what they'd
      // be without collision resolution (i.e., not nudged)
      const specSingle1 = makeSpec([spec.annotations[0]]);
      const specSingle2 = makeSpec([spec.annotations[1]]);
      const single1 = computeAnnotations(specSingle1, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const single2 = computeAnnotations(specSingle2, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(annotations[0].label!.x).toBeCloseTo(single1[0].label!.x, 1);
      expect(annotations[0].label!.y).toBeCloseTo(single1[0].label!.y, 1);
      expect(annotations[1].label!.x).toBeCloseTo(single2[0].label!.x, 1);
      expect(annotations[1].label!.y).toBeCloseTo(single2[0].label!.y, 1);
    });
  });

  // -----------------------------------------------------------------
  // Obstacle avoidance (label bounds as obstacles)
  // -----------------------------------------------------------------

  describe('obstacle avoidance', () => {
    it('nudges annotation away from an obstacle rect at the same position', () => {
      const spec = makeSpec([{ type: 'text', x: '2020-01-01', y: 20, text: 'Annotation' }]);
      const scales = computeScales(spec, chartArea, spec.data);

      // Place an obstacle rect exactly where the annotation would land
      const withoutObstacles = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const originalLabel = withoutObstacles[0].label!;

      const obstacle: Rect = {
        x: originalLabel.x - 5,
        y: originalLabel.y - 5,
        width: 80,
        height: 30,
      };

      const withObstacles = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([obstacle]),
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(withObstacles).toHaveLength(1);
      const nudgedLabel = withObstacles[0].label!;
      expect(nudgedLabel.visible).toBe(true);

      // The annotation should have moved away from the obstacle
      const moved = nudgedLabel.x !== originalLabel.x || nudgedLabel.y !== originalLabel.y;
      expect(moved).toBe(true);
    });

    it('preserves connector style when nudged away from obstacle', () => {
      // connector: true means "straight line" - obstacle avoidance should not change it
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Explicit connector',
          connector: true,
          offset: { dx: 0, dy: -60 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      const withoutObstacles = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const originalLabel = withoutObstacles[0].label!;
      expect(originalLabel.connector).toBeDefined();
      expect(originalLabel.connector!.style).toBe('straight');

      // Place obstacle directly on the annotation to force a nudge
      const obstacle: Rect = {
        x: originalLabel.x - 5,
        y: originalLabel.y - 5,
        width: 80,
        height: 30,
      };

      const withObstacles = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([obstacle]),
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });
      const nudgedLabel = withObstacles[0].label!;
      expect(nudgedLabel.connector).toBeDefined();
      expect(nudgedLabel.connector!.style).toBe('straight');
    });
  });

  // -----------------------------------------------------------------
  // Boundary clamping (SVG edge overflow prevention)
  // -----------------------------------------------------------------

  describe('boundary clamping', () => {
    const svgDimensions = { width: 600, height: 400 };

    it('shifts annotation left when it overflows the right SVG edge', () => {
      // Place annotation at the far right of the chart area so the label
      // text extends past the SVG boundary.
      const spec = makeSpec([
        {
          type: 'text',
          x: '2022-01-01',
          y: 40,
          text: 'This is a long annotation label',
          anchor: 'right',
          offset: { dx: 80, dy: 0 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([]),
        svg: svgDimensions,
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const label = annotations[0].label!;
      // Use engine-exported bounds instead of re-deriving text width
      expect(label.bounds).toBeDefined();
      expect(label.bounds!.x + label.bounds!.width).toBeLessThanOrEqual(svgDimensions.width);
    });

    it('shifts annotation down when it overflows the top SVG edge', () => {
      // Place annotation near the top of the chart and push it upward
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 40,
          text: 'Top overflow',
          anchor: 'top',
          offset: { dx: 0, dy: -80 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([]),
        svg: svgDimensions,
        measure: annotationMeasureForTest,
      });

      expect(annotations).toHaveLength(1);
      const label = annotations[0].label!;
      const fontSize = label.style.fontSize ?? 12;
      // The top of the label bounds (y - fontSize) should be >= 0
      expect(label.y - fontSize).toBeGreaterThanOrEqual(0);
    });

    it('does not modify annotation that is well within bounds', () => {
      // Place annotation in the center of the chart with an explicit offset
      // so it uses the same explicit placement path with and without SVG dims
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-06-01',
          y: 25,
          text: 'Centered',
          offset: { dx: 0, dy: -10 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);

      // Compute with and without SVG dimensions to verify no change
      const withClamping = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([]),
        svg: svgDimensions,
        measure: annotationMeasureForTest,
      });
      const withoutClamping = computeAnnotations(spec, {
        scales: scales,
        chartArea: chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: normalizeObstaclesForTest([]),
        svg: { width: chartArea.x + chartArea.width, height: chartArea.y + chartArea.height },
        measure: annotationMeasureForTest,
      });

      expect(withClamping).toHaveLength(1);
      expect(withoutClamping).toHaveLength(1);
      expect(withClamping[0].label!.x).toBe(withoutClamping[0].label!.x);
      expect(withClamping[0].label!.y).toBe(withoutClamping[0].label!.y);
    });
  });

  describe('top chrome bound', () => {
    const CHROME_BOTTOM = 60;
    const measure = (text: string, font: { fontSize: number }) => text.length * font.fontSize * 0.6;

    it('clamps a pinned annotation out of the chrome block', () => {
      // A hand-placed block skips every nudge pass, so the clamp is the only
      // thing standing between the author's offset and the title.
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Hurricane Ida',
          offset: { dx: 0, dy: -300 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales,
        chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: 600, height: 400 },
        measure,
        topBound: CHROME_BOTTOM,
      });

      expect(annotations).toHaveLength(1);
      expect(annotations[0].bounds!.y).toBeGreaterThanOrEqual(CHROME_BOTTOM);
    });

    it('leaves the default top bound at the SVG margin', () => {
      const spec = makeSpec([
        {
          type: 'text',
          x: '2020-01-01',
          y: 20,
          text: 'Hurricane Ida',
          offset: { dx: 0, dy: -300 },
        },
      ]);
      const scales = computeScales(spec, chartArea, spec.data);
      const annotations = computeAnnotations(spec, {
        scales,
        chartArea,
        strategy: fullStrategy,
        isDark: false,
        obstacles: [],
        svg: { width: 600, height: 400 },
        measure,
      });

      expect(annotations[0].bounds!.y).toBeLessThan(CHROME_BOTTOM);
    });

    it('keeps an auto-placed annotation clear of the chrome obstacle', () => {
      const spec = makeSpec([{ type: 'text', x: '2022-01-01', y: 40, text: 'Peak' }]);
      const scales = computeScales(spec, chartArea, spec.data);
      const ctx = {
        scales,
        chartArea,
        strategy: fullStrategy,
        isDark: false,
        svg: { width: 600, height: 400 },
        measure,
      };

      // Control: with nothing in the way the search parks the block above the
      // anchor, inside what would be the title's airspace.
      const unblocked = computeAnnotations(spec, { ...ctx, obstacles: [] });
      expect(unblocked[0].bounds!.y).toBeLessThan(CHROME_BOTTOM);

      const blocked = computeAnnotations(spec, {
        ...ctx,
        obstacles: [{ x: 0, y: 0, width: 600, height: CHROME_BOTTOM, kind: 'chrome' }],
      });
      expect(blocked).toHaveLength(1);
      expect(blocked[0].bounds!.y).toBeGreaterThanOrEqual(CHROME_BOTTOM);
    });
  });
});

describe('default callout wrap width', () => {
  it('keeps a usable minimum width on tiny plots instead of wrapping per character', () => {
    const tiny: Rect = { x: 10, y: 10, width: 24, height: 200 };
    const spec = makeSpec([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Peak demand', offset: { dx: 0, dy: -40 } },
    ]);
    const scales = computeScales(spec, tiny, spec.data);
    const [annotation] = computeAnnotations(spec, {
      scales,
      chartArea: tiny,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: 60, height: 240 },
      measure: annotationMeasureForTest,
      padding: 16,
    });
    const lines = annotation.label!.lines ?? [annotation.label!.text];
    expect(lines).toHaveLength(2);
    expect(lines.every((line) => line.length > 1)).toBe(true);
  });
});

describe('auto placement order and scoring', () => {
  const run = (annotations: Annotation[]) => {
    const spec = makeSpec(annotations);
    return computeAnnotations(spec, {
      scales: computeScales(spec, chartArea, spec.data),
      chartArea,
      strategy: fullStrategy,
      isDark: false,
      obstacles: [],
      svg: { width: 600, height: 340 },
      measure: annotationMeasureForTest,
    });
  };
  const at = (layout: ReturnType<typeof run>, text: string) =>
    layout.find((a) => a.label?.text === text)!.label!;

  it('lets a later, higher-priority callout claim its preferred position first', () => {
    const alone = at(run([{ type: 'text', x: '2020-01-01', y: 20, text: 'Urgent' }]), 'Urgent');
    const both = run([
      { type: 'text', x: '2020-01-01', y: 20, text: 'Routine', priority: 2 },
      { type: 'text', x: '2020-01-01', y: 20, text: 'Urgent', priority: 1 },
    ]);
    expect([at(both, 'Urgent').x, at(both, 'Urgent').y]).toEqual([alone.x, alone.y]);
    const routine = at(both, 'Routine');
    expect([routine.x, routine.y]).not.toEqual([alone.x, alone.y]);
  });

  it('moves an auto callout whose preferred leader would cross a placed callout', () => {
    const annotations: Annotation[] = [
      { type: 'text', x: '2020-01-01', y: 20, text: 'Pinned note', offset: { dx: 0, dy: 80 } },
      { type: 'text', x: '2020-03-01', y: 15, text: 'Auto note' },
    ];
    const scored = run(annotations);
    const spy = vi.spyOn(ConnectorCrossings.prototype, 'score').mockReturnValue(0);
    const unscored = run(annotations);
    spy.mockRestore();

    const pinned = new ConnectorCrossings();
    const placed = scored.find((a) => a.label?.text === 'Pinned note')!;
    pinned.addBox({ ...placed.bounds!, kind: 'annotation' });
    pinned.addConnector(placed.label!.connector);
    const crossings = (layout: ReturnType<typeof run>) =>
      pinned.score(at(layout, 'Auto note').connector);
    expect(crossings(unscored)).toBeGreaterThan(0);
    expect(crossings(scored)).toBe(0);
  });
});
