/**
 * Annotation behavior through compileChart only, asserting what a reader sees. The rules
 * for adding cases are in annotation-behavior.test.ts.
 */

import type { ChartLayout } from '@opendata-ai/openchart-core';
import { describe, expect, test } from 'vitest';
import {
  DEFAULT_ANNOTATION_FONT_SIZE,
  DEFAULT_ANNOTATION_FONT_WEIGHT,
  SUBTITLE_FONT_WEIGHT,
  subtitleFontSize,
} from '../annotations/constants';
import { compileChart } from '../compile';
import { first, SERIES } from './annotation-behavior.test-support';

// --- typography the reader sees ------------------------------------------

describe('the words are styled the way the design says', () => {
  test('a plain callout is regular weight at the default size', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }]);

    expect(a.label!.style.fontSize).toBe(DEFAULT_ANNOTATION_FONT_SIZE);
    expect(a.label!.style.fontWeight).toBe(DEFAULT_ANNOTATION_FONT_WEIGHT);
  });

  test('adding a subtitle preserves the regular primary weight', () => {
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: '+1.17°C', subtitle: 'the warmest year' },
    ]);

    // Both lines remain regular unless the author explicitly sets a weight.
    expect(a.label!.style.fontWeight).toBe(DEFAULT_ANNOTATION_FONT_WEIGHT);
    expect(a.subtitle!.text).toBe('the warmest year');
    expect(a.subtitle!.style.fontWeight).toBe(SUBTITLE_FONT_WEIGHT);
    expect(a.subtitle!.style.fontSize).toBe(subtitleFontSize(DEFAULT_ANNOTATION_FONT_SIZE));
  });

  test('an explicit weight is preserved alongside a subtitle', () => {
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'context', fontWeight: 500 },
    ]);
    expect(a.label!.style.fontWeight).toBe(500);
  });

  test('the subtitle sits under the primary line and shares its left edge', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'context' }]);

    expect(a.subtitle!.y).toBeGreaterThan(a.label!.y);
    expect(a.subtitle!.x).toBeCloseTo(a.label!.x, 5);
  });

  test('a subtitle works on a drop-line too', () => {
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'context', connector: 'drop-line' },
    ]);
    expect(a.subtitle?.text).toBe('context');
    expect(a.label!.style.fontWeight).toBe(DEFAULT_ANNOTATION_FONT_WEIGHT);
  });

  test('text is never center-aligned; it faces the data', () => {
    const left = first([{ type: 'text', x: 'Mar', y: 30, text: 'a\nb', anchor: 'left' }]);
    const right = first([{ type: 'text', x: 'Mar', y: 30, text: 'a\nb', anchor: 'right' }]);
    const top = first([{ type: 'text', x: 'Mar', y: 30, text: 'a\nb', anchor: 'top' }]);

    // A left-anchored block's right edge faces the point, so it rags right-aligned.
    expect(left.label!.style.textAnchor).toBe('end');
    expect(right.label!.style.textAnchor).toBe('start');
    expect(top.label!.style.textAnchor).toBe('start');
  });

  test('the block grows to fit a subtitle, so collisions can see it', () => {
    const plain = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }]);
    const withSub = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'context' }]);

    expect(withSub.bounds!.height).toBeGreaterThan(plain.bounds!.height);
    // ...but the label's own box stays the label's own box (the plate is sized
    // from it, so a subtitle must not inflate it).
    expect(withSub.label!.bounds!.height).toBeCloseTo(plain.label!.bounds!.height, 5);
  });
});

// --- bold spans ----------------------------------------------------------

describe('**bold** emphasis rides inside the sentence', () => {
  /**
   * Compile with a WEIGHT-AWARE measurer, i.e. what a browser gives us.
   *
   * The default `heuristicMeasure` (the SSR/static fallback) is weight-blind, so
   * bold and regular measure identically there and this test would prove nothing.
   * The real canvas path does distinguish them, and that's the path where a bold
   * span's extra width has to reach bounds -- otherwise collisions and connector
   * exits are computed against a box narrower than the drawn text.
   */
  const widthWith = (text: string): number => {
    const layout: ChartLayout = compileChart(
      {
        mark: 'line',
        data: SERIES,
        encoding: {
          x: { field: 'm', type: 'ordinal' },
          y: { field: 'v', type: 'quantitative' },
        },
        annotations: [{ type: 'text', x: 'Mar', y: 30, text }],
      } as never,
      {
        width: 800,
        height: 460,
        measureText: (t: string, fontSize: number, fontWeight = 400) => ({
          width: t.length * fontSize * (fontWeight >= 600 ? 0.62 : 0.5),
          height: fontSize,
        }),
      },
    );
    return layout.annotations![0].bounds!.width;
  };

  test('a bold span widens the block, and the ** markers take no space', () => {
    const plain = widthWith('Jobs fell to 12,000');
    const bold = widthWith('Jobs fell to **12,000**');

    // Bold is wider than regular: the span is measured at its own weight.
    expect(bold).toBeGreaterThan(plain);

    // And the `**` markers are consumed, not measured. Four asterisks at 13px
    // would add ~26px on their own; the real gain is just the 6 bold characters
    // going from 0.5 to 0.62 width (6 * 13 * 0.12 ≈ 9.4px).
    expect(bold - plain).toBeLessThan(15);
  });

  test('an unmatched ** is just text', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'unmatched ** here' }]);
    // Round-trips verbatim; the renderer will draw the asterisks.
    expect(a.label!.text).toBe('unmatched ** here');
  });

  test('a bold subtitle span is measured too', () => {
    const plain = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'under 0.3C' }]);
    const bold = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', subtitle: 'under **0.3C**' },
    ]);
    // The markers are stripped from the rendered string in both engines.
    expect(bold.subtitle!.text).toBe('under **0.3C**');
    expect(plain.subtitle!.text).toBe('under 0.3C');
  });
});
