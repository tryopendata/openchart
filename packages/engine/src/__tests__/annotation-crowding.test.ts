/**
 * Annotation behavior through compileChart only, asserting what a reader sees. The rules
 * for adding cases are in annotation-behavior.test.ts.
 */

import type { ChartSpec } from '@opendata-ai/openchart-core';
import { describe, expect, test } from 'vitest';
import { DEFAULT_DOT_RADIUS, DEFAULT_DOT_STROKE_WIDTH } from '../annotations/constants';
import { compileChart } from '../compile';
import { annotationsFor, overlaps, SERIES } from './annotation-behavior.test-support';

// --- collisions: the reason the mutation passes exist --------------------

describe('callouts get out of each other and stay readable', () => {
  const crowded = () =>
    annotationsFor([
      { type: 'text', x: 'Jan', y: 10, text: 'First callout here' },
      { type: 'text', x: 'Feb', y: 50, text: 'Second callout here' },
      { type: 'text', x: 'Mar', y: 30, text: 'Third callout here' },
      { type: 'text', x: 'Apr', y: 42, text: 'Fourth callout here' },
    ]);

  test('an auto-placed block sits on the side its text alignment says it does', () => {
    // The scored search picks a side per callout, and a left-side result gets
    // textAnchor 'end' -- the text then extends LEFT of `label.x` instead of right.
    // If `bounds` were computed before that flip were applied, it would sit on the
    // wrong side of the origin: the box other callouts avoid, and that thinning
    // measures, would be a mirror image of the words on screen.
    for (const a of crowded()) {
      if (a.footnoteIndex != null || !a.bounds || !a.label) continue;
      const b = a.bounds;
      const lx = a.label.x;

      if (a.label.style.textAnchor === 'end') {
        expect(b.x + b.width).toBeCloseTo(lx, 0);
      } else {
        expect(b.x).toBeCloseTo(lx, 0);
      }
    }
  });

  test('no two callout blocks overlap each other', () => {
    const blocks = crowded()
      .filter((a) => a.footnoteIndex == null)
      .map((a) => a.bounds!)
      .filter(Boolean);

    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        expect(overlaps(blocks[i], blocks[j])).toBe(false);
      }
    }
  });

  test('every callout keeps a leader that still reaches its own point', () => {
    for (const a of crowded()) {
      if (!a.label?.connector || !a.dot) continue;
      const c = a.label.connector;
      const gap = Math.hypot(a.dot.x - c.to.x, a.dot.y - c.to.y);
      // After being shoved around, the leader still terminates at its marker.
      expect(gap).toBeLessThanOrEqual(DEFAULT_DOT_RADIUS + DEFAULT_DOT_STROKE_WIDTH + 3);
    }
  });

  test('a nudged callout brings its subtitle with it', () => {
    const nudged = annotationsFor([
      { type: 'text', x: 'Jan', y: 10, text: 'First callout', subtitle: 'with context' },
      { type: 'text', x: 'Feb', y: 50, text: 'Second callout', subtitle: 'with context' },
      { type: 'text', x: 'Mar', y: 30, text: 'Third callout', subtitle: 'with context' },
    ]);

    for (const a of nudged) {
      if (!a.subtitle || !a.label) continue;
      // The subtitle carries absolute coords; if a pass moves the label and
      // forgets the subtitle, they separate. They must stay locked.
      expect(a.subtitle.x).toBeCloseTo(a.label.x, 5);
      expect(a.subtitle.y).toBeGreaterThan(a.label.y);
    }
  });

  test('drop-lines stay vertical even when they collide', () => {
    const both = annotationsFor([
      { type: 'text', x: 'Feb', y: 50, text: 'First drop-line here', connector: 'drop-line' },
      { type: 'text', x: 'Mar', y: 30, text: 'Second drop-line here', connector: 'drop-line' },
    ]);

    for (const a of both) {
      const c = a.label?.connector;
      expect(c).toBeDefined();
      expect(c!.from.x).toBeCloseTo(c!.to.x, 5);
      expect(c!.from.x).toBeCloseTo(a.dot!.x, 5);
    }
  });
});

// --- thinning ------------------------------------------------------------

describe('when callouts cannot all fit, they demote to footnotes', () => {
  const long = (s: string) => s.repeat(10);

  const crowded = (thinning: Record<string, unknown>) =>
    ({
      mark: 'line',
      ...thinning,
      data: SERIES,
      encoding: {
        x: { field: 'm', type: 'ordinal' },
        y: { field: 'v', type: 'quantitative' },
      },
      annotations: [
        { type: 'text', x: 'Jan', y: 10, text: long('AAA ') },
        { type: 'text', x: 'Feb', y: 50, text: long('BBB ') },
        { type: 'text', x: 'Mar', y: 30, text: long('CCC ') },
        { type: 'text', x: 'Apr', y: 42, text: long('DDD ') },
      ],
    }) as ChartSpec;
  const thinned = () =>
    compileChart(crowded({ responsive: { autoThin: true } }), { width: 420, height: 300 });

  test('rejects autoThin at the top level, where v9 silently ignored it', () => {
    expect(() => compileChart(crowded({ autoThin: true }), { width: 420, height: 300 })).toThrow(
      '/autoThin: Unknown field "autoThin" at the top level',
    );
  });

  test('a demoted callout keeps its marker so the number has something to sit by', () => {
    const layout = thinned();
    const demoted = layout.annotations!.filter((a) => a.footnoteIndex != null);
    expect(demoted.length).toBeGreaterThan(0);

    for (const a of demoted) {
      expect(a.dot).toBeDefined();
    }
  });

  test('every footnote marker points at its own text', () => {
    const layout = thinned();
    const byNumber = new Map((layout.chrome.footnotes ?? []).map((f) => [f.index, f.text]));

    let checked = 0;
    for (const a of layout.annotations!) {
      if (a.footnoteIndex == null) continue;
      expect(byNumber.get(a.footnoteIndex)).toBe(a.label?.text);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  test('the footnote list keeps the source ordinals when the first callout fits inline', () => {
    const layout = thinned();
    expect(layout.annotations.map((a) => [a.label?.text, a.footnoteIndex])).toEqual([
      [long('AAA '), undefined],
      [long('BBB '), 2],
      [long('CCC '), 3],
      [long('DDD '), 4],
    ]);
    expect(layout.chrome.footnotes?.map((f) => [f.index, f.text])).toEqual([
      [2, long('BBB ')],
      [3, long('CCC ')],
      [4, long('DDD ')],
    ]);
  });
});
