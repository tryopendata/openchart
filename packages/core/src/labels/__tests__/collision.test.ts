import { describe, expect, it } from 'vitest';
import type { ResolvedLabel, TextStyle } from '../../types/layout';
import {
  computeLabelBounds,
  detectCollision,
  EXTENDED_OFFSET_STRATEGIES,
  type LabelCandidate,
  OFFSET_STRATEGIES,
  resolveCollisions,
} from '../collision';

const defaultStyle: TextStyle = {
  fontFamily: 'Inter',
  fontSize: 12,
  fontWeight: 400,
  fill: '#333',
  lineHeight: 1.3,
};

describe('detectCollision', () => {
  it('detects overlapping rectangles', () => {
    expect(
      detectCollision(
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 50, y: 25, width: 100, height: 50 },
      ),
    ).toBe(true);
  });

  it('returns false for non-overlapping rectangles', () => {
    expect(
      detectCollision(
        { x: 0, y: 0, width: 50, height: 50 },
        { x: 100, y: 100, width: 50, height: 50 },
      ),
    ).toBe(false);
  });

  it('returns false for adjacent rectangles (no overlap)', () => {
    expect(
      detectCollision(
        { x: 0, y: 0, width: 50, height: 50 },
        { x: 50, y: 0, width: 50, height: 50 },
      ),
    ).toBe(false);
  });

  it('detects containment (one inside the other)', () => {
    expect(
      detectCollision(
        { x: 0, y: 0, width: 100, height: 100 },
        { x: 25, y: 25, width: 50, height: 50 },
      ),
    ).toBe(true);
  });
});

describe('resolveCollisions', () => {
  it('places non-overlapping labels at their anchors', () => {
    const labels: LabelCandidate[] = [
      {
        text: 'A',
        anchorX: 0,
        anchorY: 0,
        width: 20,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
      {
        text: 'B',
        anchorX: 100,
        anchorY: 100,
        width: 20,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
    ];

    const results = resolveCollisions(labels);
    expect(results).toHaveLength(2);
    expect(results[0].visible).toBe(true);
    expect(results[1].visible).toBe(true);
    expect(results[0].x).toBe(0);
    expect(results[0].y).toBe(0);
    expect(results[1].x).toBe(100);
    expect(results[1].y).toBe(100);
  });

  it('resolves overlapping labels by offsetting', () => {
    const labels: LabelCandidate[] = [
      {
        text: 'A',
        anchorX: 50,
        anchorY: 50,
        width: 40,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
      {
        text: 'B',
        anchorX: 55,
        anchorY: 52,
        width: 40,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
    ];

    // B collides at its anchor and moves one label height above it. The
    // 16.8px nudge stays under the connector threshold.
    expect(resolveCollisions(labels)).toEqual([
      { text: 'A', x: 50, y: 50, style: defaultStyle, visible: true, connector: undefined },
      {
        text: 'B',
        x: 55,
        y: 52 - 1.2 * 14,
        style: defaultStyle,
        visible: true,
        connector: undefined,
      },
    ]);
  });

  it('prioritizes data labels over annotation labels', () => {
    const labels: LabelCandidate[] = [
      {
        text: 'Annotation',
        anchorX: 50,
        anchorY: 50,
        width: 60,
        height: 14,
        priority: 'annotation',
        style: defaultStyle,
        index: 0,
      },
      {
        text: 'Data',
        anchorX: 50,
        anchorY: 50,
        width: 40,
        height: 14,
        priority: 'data',
        style: defaultStyle,
        index: 1,
      },
    ];

    // The data label is placed first and keeps its anchor; the annotation
    // moves above it. Each result carries its caller index through the reorder.
    expect(resolveCollisions(labels)).toEqual([
      {
        text: 'Data',
        x: 50,
        y: 50,
        style: defaultStyle,
        visible: true,
        index: 1,
        connector: undefined,
      },
      {
        text: 'Annotation',
        x: 50,
        y: 50 - 1.2 * 14,
        style: defaultStyle,
        visible: true,
        index: 0,
        connector: undefined,
      },
    ]);
  });

  it('demotes labels to tooltip-only when no position works', () => {
    // Create many overlapping labels in a tiny area
    const labels: LabelCandidate[] = Array.from({ length: 20 }, (_, i) => ({
      text: `Label ${i}`,
      anchorX: 50,
      anchorY: 50,
      width: 80,
      height: 14,
      priority: 'data' as const,
      style: defaultStyle,
    }));

    const results = resolveCollisions(labels);
    // The seven default offsets each hold one label; every later label is
    // hidden at its anchor with no connector.
    const placed = { style: defaultStyle, visible: true, connector: undefined };
    const above = 50 - 1.2 * 14;
    const toAnchor = (x: number, y: number) => ({
      from: { x, y },
      to: { x: 50, y: 50 },
      stroke: '#333',
      style: 'straight',
      arrow: false,
    });
    expect(results.slice(0, 7)).toStrictEqual([
      { ...placed, text: 'Label 0', x: 50, y: 50 },
      { ...placed, text: 'Label 1', x: 50, y: above },
      { ...placed, text: 'Label 2', x: 50, y: 50 + 1.2 * 14 },
      { ...placed, text: 'Label 3', x: 138, y: 50, connector: toAnchor(138, 50) },
      { ...placed, text: 'Label 4', x: -38, y: 50, connector: toAnchor(-38, 50) },
      { ...placed, text: 'Label 5', x: 138, y: above, connector: toAnchor(138, above) },
      { ...placed, text: 'Label 6', x: -38, y: above, connector: toAnchor(-38, above) },
    ]);
    expect(results.slice(7)).toEqual(
      Array.from({ length: 13 }, (_, i) => ({
        text: `Label ${i + 7}`,
        x: 50,
        y: 50,
        style: defaultStyle,
        visible: false,
      })),
    );
  });

  it('adds connector when label is offset from anchor', () => {
    // Two 20px-tall labels on one anchor: the second moves 24px above it,
    // past the 20px connector threshold.
    const label = (text: string): LabelCandidate => ({
      text,
      anchorX: 50,
      anchorY: 50,
      width: 40,
      height: 20,
      priority: 'data',
      style: defaultStyle,
    });

    const [first, second] = resolveCollisions([label('A'), label('B')]);
    expect(first?.connector).toBeUndefined();
    expect(second).toEqual({
      text: 'B',
      x: 50,
      y: 26,
      style: defaultStyle,
      visible: true,
      connector: {
        from: { x: 50, y: 26 },
        to: { x: 50, y: 50 },
        stroke: '#333',
        style: 'straight',
        arrow: false,
      },
    });
  });

  it('handles empty input', () => {
    expect(resolveCollisions([])).toEqual([]);
  });

  it('accepts custom strategies without breaking default behavior', () => {
    const labels: LabelCandidate[] = [
      {
        text: 'A',
        anchorX: 0,
        anchorY: 0,
        width: 20,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
      {
        text: 'B',
        anchorX: 100,
        anchorY: 100,
        width: 20,
        height: 14,
        priority: 'data',
        style: defaultStyle,
      },
    ];

    // Explicit default strategies should behave the same as no parameter
    const defaultResults = resolveCollisions(labels);
    const explicitResults = resolveCollisions(labels, OFFSET_STRATEGIES);
    expect(explicitResults).toEqual(defaultResults);
  });

  it('resolves more dense labels with extended strategies than default', () => {
    // 10 labels at the exact same position, simulating many converging line endpoints.
    // The default 7 strategies can place at most 7; extended strategies should place more.
    const labels: LabelCandidate[] = Array.from({ length: 10 }, (_, i) => ({
      text: `Series ${i}`,
      anchorX: 400,
      anchorY: 200,
      width: 60,
      height: 14,
      priority: 'data' as const,
      style: defaultStyle,
    }));

    const defaultResults = resolveCollisions(labels);
    const extendedResults = resolveCollisions(labels, EXTENDED_OFFSET_STRATEGIES);

    const defaultVisible = defaultResults.filter((r) => r.visible).length;
    const extendedVisible = extendedResults.filter((r) => r.visible).length;

    // Each default offset holds one label; the extended set has room for all ten.
    expect(defaultVisible).toBe(7);
    expect(extendedVisible).toBe(10);
  });

  it('EXTENDED_OFFSET_STRATEGIES includes all base strategies', () => {
    for (const strategy of OFFSET_STRATEGIES) {
      expect(EXTENDED_OFFSET_STRATEGIES).toContainEqual(strategy);
    }
    expect(EXTENDED_OFFSET_STRATEGIES.length).toBeGreaterThan(OFFSET_STRATEGIES.length);
  });
});

describe('computeLabelBounds', () => {
  it('covers the glyph box for an alphabetic-baseline label (y is the baseline)', () => {
    // Column value labels emit y on the alphabetic baseline (top + 0.8*fontSize).
    // The bounds must cover the glyphs above the baseline, not sit below them.
    const fontSize = 10;
    const glyphTop = 100; // where the text visually starts
    const label: ResolvedLabel = {
      text: '42',
      x: 50,
      // Emission shifts the top-space y down to the baseline.
      y: glyphTop + fontSize * 0.8,
      style: { ...defaultStyle, fontSize, textAnchor: 'middle' },
      visible: true,
    };
    const bounds = computeLabelBounds(label);
    // Top edge returns to the glyph top, not the baseline.
    expect(bounds.y).toBeCloseTo(glyphTop, 5);
    // The glyph box (from its top for `height`) contains the baseline.
    expect(bounds.y).toBeLessThan(label.y);
    expect(bounds.y + bounds.height).toBeGreaterThan(label.y);
  });

  it("treats y as the vertical center for dominant-baseline 'central'", () => {
    const fontSize = 10;
    const label: ResolvedLabel = {
      text: '42',
      x: 50,
      y: 100,
      style: { ...defaultStyle, fontSize, dominantBaseline: 'central' },
      visible: true,
    };
    const bounds = computeLabelBounds(label);
    expect(bounds.y).toBeCloseTo(100 - bounds.height / 2, 5);
  });

  it("treats y as the top edge for dominant-baseline 'hanging'", () => {
    const label: ResolvedLabel = {
      text: '42',
      x: 50,
      y: 100,
      style: { ...defaultStyle, dominantBaseline: 'hanging' },
      visible: true,
    };
    expect(computeLabelBounds(label).y).toBe(100);
  });
});
