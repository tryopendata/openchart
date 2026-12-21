/**
 * Behavior characterization suite for the annotation layer.
 *
 * WHY THIS FILE EXISTS
 *
 * The rest of the annotation tests (compute.test.ts, resolve-text.test.ts,
 * placement*.test.ts) call the resolvers and passes DIRECTLY. That is how a
 * `normalize.ts` bug once shipped two whole features as dead code while 3305
 * tests passed: every one of them bypassed the pipeline that had the bug.
 *
 * These tests only ever call `compileChart`. They assert on the `ChartLayout`
 * the renderer consumes -- which IS the engine's observable output -- and never
 * on which function produced it. That makes them the safety net for refactoring
 * the annotation internals: if a change is genuinely behavior-preserving, every
 * test here passes untouched. If one fails, behavior moved.
 *
 * Rules for anything added here:
 *   - Go through `compileChart`. No importing from `../annotations/*` except
 *     constants (so a retuned default doesn't fail the test for the wrong reason).
 *   - Assert on what a reader would SEE: is the label above the point, does the
 *     leader reach it, is the text bold, does the block overlap the mark.
 *   - Never assert on a function being called, or on an intermediate field that
 *     only exists because of how the code is currently organized.
 */

import type { ChartLayout, ChartSpec, ResolvedAnnotation } from '@opendata-ai/openchart-core';
import { describe, expect, test } from 'vitest';
import {
  ANCHOR_OFFSET,
  ARROWHEAD_LENGTH,
  DEFAULT_DOT_RADIUS,
  DEFAULT_DOT_STROKE_WIDTH,
  MIN_CONNECTOR_LENGTH,
} from '../annotations/constants';
import { compileChart } from '../compile';
import {
  type Ann,
  annotationsFor,
  first,
  overlaps,
  SERIES,
} from './annotation-behavior.test-support';

/** Length of the leader the renderer will actually stroke. */
function strokedLength(a: ResolvedAnnotation): number | null {
  const c = a.label?.connector;
  if (!c) return null;
  const len = Math.hypot(c.to.x - c.from.x, c.to.y - c.from.y);
  return c.arrow ? len - ARROWHEAD_LENGTH : len;
}

// --- the block sits where the author asked -------------------------------

describe('a callout lands where the anchor says it should', () => {
  test('a top anchor puts the block above the point with its left edge aligned', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'top' }]);
    const b = a.bounds!;
    const dot = a.dot!;

    // Above: the whole block clears the point.
    expect(b.y + b.height).toBeLessThan(dot.y);
    expect(b.x).toBeCloseTo(dot.x, 6);
    expect(a.label!.style.textAnchor).toBe('start');
  });

  test('a bottom anchor puts the block below the point with its left edge aligned', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'bottom' }]);
    const b = a.bounds!;
    const dot = a.dot!;

    expect(b.y).toBeGreaterThan(dot.y);
    expect(b.x).toBeCloseTo(dot.x, 6);
    expect(a.label!.style.textAnchor).toBe('start');
  });

  test('a left anchor puts the block beside the point, not over it', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'left' }]);
    const b = a.bounds!;
    const dot = a.dot!;

    // Entirely to the left, clear of the point by the anchor setback.
    expect(b.x + b.width).toBeLessThan(dot.x);
    expect(dot.x - (b.x + b.width)).toBeGreaterThanOrEqual(ANCHOR_OFFSET - 1);
  });

  test('a right anchor puts the block beside the point, not over it', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'right' }]);
    const b = a.bounds!;
    const dot = a.dot!;

    expect(b.x).toBeGreaterThan(dot.x);
    expect(b.x - dot.x).toBeGreaterThanOrEqual(ANCHOR_OFFSET - 1);
  });

  // An offset is measured FROM THE DATA POINT, never between two compiles. Adding an
  // annotation changes the reserved margins, which resizes the plot, which moves every
  // data point -- so `movedLayout.label.x - bareLayout.label.x` is not the offset, it's
  // the offset plus a scale shift. `label - dot` is the quantity the reader actually sees.
  const labelFromPoint = (a: ResolvedAnnotation) => ({
    dx: a.label!.x - a.dot!.x,
    dy: a.label!.y - a.dot!.y,
  });

  /** Where the block sits relative to its data point, for a given authored offset. */
  const offsetBy = (anchor: string, dx: number, dy: number) =>
    labelFromPoint(
      first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor, offset: { dx, dy } }]),
    );

  // Every reading below carries an offset, so every one takes the explicit path. A
  // zero-offset baseline would NOT: with no offset the block is still eligible for the
  // obstacle nudge, so it sits wherever that pass shoved it, and a delta measured
  // against it is the offset PLUS the nudge. Compare like with like.
  test.each([
    'top',
    'bottom',
    'left',
    'right',
  ] as const)('an offset translates a %s-anchored block by exactly that much', (anchor) => {
    const base = offsetBy(anchor, 1, 1);
    const moved = offsetBy(anchor, 26, -14);

    expect(moved.dx - base.dx).toBeCloseTo(25, 5);
    expect(moved.dy - base.dy).toBeCloseTo(-15, 5);
  });

  test.each([
    'top',
    'bottom',
    'left',
    'right',
  ] as const)('an offset on a %s-anchored block is monotonic -- no dead zones, no jumps', (anchor) => {
    // The knob has to behave like a knob. This failed hard before explicit offsets
    // were made to outrank the obstacle pass: on a line chart the polyline is one
    // long obstacle, so a right-anchored `dy: -10` moved the block ZERO pixels while
    // `dy: -15` teleported it 56px. Same knob, no monotonicity -- unaimable.
    const base = offsetBy(anchor, 0, -5).dy;

    for (const dy of [-10, -15, -20, -40]) {
      expect(offsetBy(anchor, 0, dy).dy - base).toBeCloseTo(dy + 5, 5);
    }
  });

  test('an offset with NO anchor is honored too -- an offset is a placement either way', () => {
    // There is exactly one definition of "the author placed this": `isAutoPlacement`,
    // which disqualifies ANY annotation carrying an offset from the scored search. So
    // an anchorless offset is hand-placed just like an anchored one, and must be just
    // as aimable.
    //
    // A gate here that additionally demanded an `anchor` did not create a second tier
    // of annotation -- it just disagreed with the function that had already routed the
    // thing, and the whole dead-zone/teleport pathology stayed alive on exactly the
    // annotations the extra condition excluded:
    //
    //   dy=-5 -> moved -2.42px      dy=-10 -> moved -2.42px   (dead zone)
    //   dy=-15 -> moved -39.75px    dy=-20 -> moved -39.75px  (teleport, then dead again)
    const rel = (dy: number) => {
      const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', offset: { dy } }]);
      return a.label!.y - a.dot!.y;
    };

    const base = rel(-5);
    for (const dy of [-10, -15, -20, -40]) {
      expect(rel(dy) - base).toBeCloseTo(dy + 5, 5);
    }
  });

  test('a pinned callout still gets clamped onto the canvas', () => {
    // Pinning exempts a callout from AVOIDANCE, not from staying on the page. An
    // offset that would fling it into the void still gets reeled back in -- otherwise
    // "explicit wins" becomes a way to render a label nobody can see.
    const a = first([
      {
        type: 'text',
        x: 'Mar',
        y: 30,
        text: 'Way out there',
        anchor: 'right',
        offset: { dx: 5000, dy: -4000 },
      },
    ]);
    const b = a.bounds!;

    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(800);
    expect(b.y + b.height).toBeLessThanOrEqual(460);
  });

  // Two callouts on the SAME point, so they genuinely fight for the same space. An
  // earlier version of this test used `dy: -30`, which parked them 13px apart -- they
  // never collided, so "routes around it" was asserted against a pair that had nothing
  // to route around, and the ordering bug below shipped underneath it.
  const PINNED: Ann = {
    type: 'text',
    x: 'Mar',
    y: 30,
    text: 'Pinned block here',
    anchor: 'top',
    offset: { dy: -25 },
  };
  const MOVABLE: Ann = { type: 'text', x: 'Mar', y: 30, text: 'Other block here', anchor: 'top' };

  test.each([
    ['pinned first', [PINNED, MOVABLE]],
    ['pinned second', [MOVABLE, PINNED]],
  ] as const)('a hand-offset block keeps its spot and the other routes around it (%s)', (_, specs) => {
    const resolved = annotationsFor([...specs]);
    const pinned = resolved[specs.indexOf(PINNED)];
    const movable = resolved[specs.indexOf(MOVABLE)];

    // Pinned: exactly where it was told, neighbour or no neighbour.
    expect(pinned.label!.y - pinned.dot!.y).toBeCloseTo(offsetBy('top', 0, -25).dy, 5);

    // Movable: actually got out of the way. Both halves matter -- asserting only
    // "they don't overlap" passes on a pair that never overlapped to begin with.
    const solo = first([MOVABLE]);
    expect(movable.label!.y - movable.dot!.y).not.toBeCloseTo(solo.label!.y - solo.dot!.y, 1);
    expect(overlaps(pinned.bounds!, movable.bounds!)).toBe(false);
  });

  test('a callout does not sit on top of the line it annotates', () => {
    const layout: ChartLayout = compileChart(
      {
        mark: 'line',
        data: SERIES,
        encoding: {
          x: { field: 'm', type: 'ordinal' },
          y: { field: 'v', type: 'quantitative' },
        },
        annotations: [{ type: 'text', x: 'Feb', y: 50, text: 'The peak' }],
      } as ChartSpec,
      { width: 800, height: 460 },
    );

    const a = layout.annotations![0];
    const points = layout.marks.flatMap((m) => ('points' in m ? (m.points ?? []) : []));
    const b = a.bounds!;

    // No vertex of the series falls inside the label block.
    for (const p of points) {
      const inside = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
      expect(inside).toBe(false);
    }
  });
});

// --- auto-placement commits to the side it chose ---------------------------

describe('an auto-placed callout on the right edge anchors its text to the left', () => {
  // A point at the far right edge forces the scored search to place the block on
  // its LEFT, which it signals by returning `textAnchor: 'end'`. The anchor must
  // actually be STAMPED on the label (and its subtitle): with a `start` anchor the
  // same origin makes the text extend right, over the data point. This is the
  // mutation the suite used to miss -- deleting the anchor assignment in
  // `moveAnnotationBy` kept every test green, because the only test that looked at
  // the anchor compared it against bounds derived from the same (wrong) anchor.
  test('the search picks the left side and the anchor stamp reaches the whole block', () => {
    const data = Array.from({ length: 21 }, (_, i) => ({
      x: `2024-01-${String(i + 1).padStart(2, '0')}`,
      y: 40 + 2 * i,
    }));
    const layout: ChartLayout = compileChart(
      {
        mark: 'line',
        data,
        encoding: {
          x: { field: 'x', type: 'temporal' },
          y: { field: 'y', type: 'quantitative' },
        },
        annotations: [
          {
            type: 'text',
            x: data[20].x,
            y: data[20].y,
            text: 'Peak of the series',
            subtitle: 'highest reading of the month',
          },
        ],
      } as ChartSpec,
      { width: 800, height: 460 },
    );

    const a = layout.annotations![0];
    const label = a.label!;
    const bounds = label.bounds!;
    const dot = a.dot!;

    // The search really chose the left side. If a future engine change makes it
    // pick another candidate, fail loudly here rather than silently stop guarding.
    expect(label.style.textAnchor).toBe('end');

    // An end-anchored box extends LEFT of its origin.
    expect(Math.abs(bounds.x + bounds.width - label.x)).toBeLessThanOrEqual(1);

    // At the right edge the vertical leader and the block's right edge meet the same x.
    expect(bounds.x + bounds.width).toBeCloseTo(dot.x, 6);
    expect(label.connector!.from.x).toBeCloseTo(dot.x, 6);
    expect(a.bounds!.x + a.bounds!.width).toBeCloseTo(dot.x, 6);

    // The anchor stamp reaches the subtitle too -- `moveAnnotationBy` applies it
    // to both lines, and an unstamped subtitle would jut right from a shared origin.
    expect(a.subtitle!.style.textAnchor).toBe('end');
    expect(a.subtitle!.x).toBeCloseTo(label.x, 0);
  });
});

// --- the leader connects the block to the point --------------------------

describe('the leader actually connects the words to the data', () => {
  test('a bare callout draws a leader and a marker with no authoring', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }]);

    // The "minimal spec is publication-ready" rule.
    expect(a.label?.connector).toBeDefined();
    expect(a.dot).toBeDefined();
  });

  test("the leader ends on the data point, not on the label's own edge", () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'top' }]);
    const c = a.label!.connector!;
    const dot = a.dot!;

    // `to` is pulled back off the marker, but it aims at the point: within the
    // marker's own radius plus its stroke.
    const gap = Math.hypot(dot.x - c.to.x, dot.y - c.to.y);
    expect(gap).toBeLessThanOrEqual(DEFAULT_DOT_RADIUS + DEFAULT_DOT_STROKE_WIDTH + 3);
  });

  test('the leader starts outside the text, never inside it', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'A longer callout', anchor: 'top' }]);
    const c = a.label!.connector!;
    const b = a.bounds!;

    const insideText =
      c.from.x > b.x && c.from.x < b.x + b.width && c.from.y > b.y && c.from.y < b.y + b.height;
    expect(insideText).toBe(false);
  });

  test('a leader too short to read is dropped, and the marker carries it alone', () => {
    // Label pulled right down onto its point.
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'top', offset: { dx: 0, dy: 26 } },
    ]);

    expect(a.label?.connector).toBeUndefined();
    // The marker survives: the reader still knows which point is meant.
    expect(a.dot).toBeDefined();
  });

  test.each([
    false,
    true,
  ])('whatever leader IS drawn is long enough to read as a line (arrow: %s)', (arrow) => {
    // Sweep the label away from its point and back in. Every connector that
    // survives must have a strokable length -- never a 1px nub with a head on it.
    //
    // The sweep has to START far out. An earlier version ran dy 0..26, which only
    // ever moves the block TOWARD the point: 53 of its 54 iterations hit the
    // `suppressed` continue, the arrowed branch drew nothing at all, and the whole
    // test asserted once. It could not have failed if the arrow-aware gate were
    // deleted, which is the one thing it exists to protect.
    let asserted = 0;

    for (let dy = -60; dy <= 26; dy++) {
      const a = first([
        {
          type: 'text',
          x: 'Mar',
          y: 30,
          text: 'Peak',
          anchor: 'top',
          offset: { dx: 0, dy },
          connector: arrow ? { type: 'straight', arrow: true } : 'straight',
        },
      ]);
      const stroke = strokedLength(a);
      if (stroke === null) continue; // suppressed, which is a valid outcome
      expect(stroke).toBeGreaterThanOrEqual(MIN_CONNECTOR_LENGTH);
      asserted++;
    }

    // Guard the guard: a sweep that suppresses everything asserts nothing.
    expect(asserted).toBeGreaterThan(30);
  });

  test("the author's connectorOffset.from survives auto-placement", () => {
    // `connectorOffset.to` is baked into `connector.endpoint`, so it survives every
    // later geometry rebuild for free. `from` used to be applied once at resolve and
    // then thrown away by `refreshConnector` -- so on an auto-placed annotation
    // (which ALWAYS moves in Pass 2) the author's nudge did exactly nothing, and an
    // edit-mode drag of the from handle was a silent no-op after re-render.
    const control = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }]);
    const nudged = first([
      {
        type: 'text',
        x: 'Mar',
        y: 30,
        text: 'Peak',
        connectorOffset: { from: { dx: 15, dy: 9 } },
      },
    ]);

    const from = nudged.label!.connector!.from;
    const controlFrom = control.label!.connector!.from;
    expect(from.x - controlFrom.x).toBeCloseTo(15, 5);
    expect(from.y - controlFrom.y).toBeCloseTo(9, 5);
  });

  test('a drop-line hangs straight down from the words to the point', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', connector: 'drop-line' }]);
    const c = a.label!.connector!;
    const b = a.bounds!;

    // Vertical, pinned to the point's x.
    expect(c.from.x).toBeCloseTo(c.to.x, 5);
    expect(c.from.x).toBeCloseTo(a.dot!.x, 5);
    // Runs downward, from a block that sits above the point.
    expect(c.from.y).toBeLessThan(c.to.y);
    expect(b.y + b.height).toBeLessThanOrEqual(a.dot!.y);
  });
});

// --- the marker ----------------------------------------------------------

describe('the endpoint marker', () => {
  test('an arrowed callout gets no marker: the arrowhead already points', () => {
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', connector: { type: 'curve', arrow: true } },
    ]);
    expect(a.dot).toBeUndefined();
  });

  test('a quiet leader marks the series in its own color and uses an open ring off the line', () => {
    const marker = (y: number) =>
      first([{ type: 'text', x: 'Mar', y, text: 'Peak', connector: 'straight' }]);
    expect(marker(30).dot).toMatchObject({
      radius: DEFAULT_DOT_RADIUS,
      fill: '#0066a7',
      stroke: '#ffffff',
      strokeWidth: 2,
    });
    const offLine = marker(20);
    expect(offLine.dot).toMatchObject({
      radius: DEFAULT_DOT_RADIUS,
      fill: '#ffffff',
      stroke: offLine.label!.connector!.stroke,
      strokeWidth: DEFAULT_DOT_STROKE_WIDTH,
    });
  });

  test('dot:false means bare, always', () => {
    const a = first([
      { type: 'text', x: 'Mar', y: 30, text: 'Peak', connector: 'straight', dot: false },
    ]);
    expect(a.dot).toBeUndefined();
  });

  test('the marker sits on the data point', () => {
    const a = first([{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'top' }]);
    const layout = compileChart(
      {
        mark: 'line',
        data: SERIES,
        encoding: {
          x: { field: 'm', type: 'ordinal' },
          y: { field: 'v', type: 'quantitative', scale: { zero: true } },
        },
        annotations: [{ type: 'text', x: 'Mar', y: 30, text: 'Peak', anchor: 'top' }],
      } as ChartSpec,
      { width: 800, height: 460 },
    );
    const marks = layout.marks.flatMap((m) => ('points' in m ? (m.points ?? []) : []));
    const mar = marks[2]; // third datum
    expect(a.dot!.x).toBeCloseTo(mar.x, 1);
    expect(a.dot!.y).toBeCloseTo(mar.y, 1);
  });
});

// --- data-coordinate stability -------------------------------------------

describe('callouts are anchored in the data, not in pixels', () => {
  test('resizing the chart moves a callout with its data point', () => {
    const narrow = annotationsFor([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }], 600, 400)[0];
    const wide = annotationsFor([{ type: 'text', x: 'Mar', y: 30, text: 'Peak' }], 900, 400)[0];

    // Different pixel positions...
    expect(wide.dot!.x).not.toBeCloseTo(narrow.dot!.x, 1);
    // ...but the label keeps the same relationship to its point in both.
    const offsetNarrow = narrow.label!.x - narrow.dot!.x;
    const offsetWide = wide.label!.x - wide.dot!.x;
    expect(offsetWide).toBeCloseTo(offsetNarrow, 1);
  });

  test('an annotation on a value outside the domain is dropped, not misplaced', () => {
    const all = annotationsFor([
      { type: 'text', x: 'Mar', y: 30, text: 'Real' },
      { type: 'text', x: 'NotAMonth', y: 30, text: 'Bogus' },
    ]);

    expect(all).toHaveLength(1);
    expect(all[0].label!.text).toBe('Real');
  });

  test('a dropped annotation does not shift which of its neighbours counts as pinned', () => {
    // The resolved array is a FILTERED view of the spec array: dropping spec 0
    // shifts every later annotation down one slot. Anything that reaches back to
    // the authored spec (collision resolution's "does it carry an offset?" check)
    // must key on the stamped `specIndex`, not on resolved position -- indexed by
    // position, the pinned annotation reads the dropped spec's (offset-less) slot,
    // loses its pin, and gets displaced off its authored spot.
    const bogus: Ann = { type: 'text', x: 'NotAMonth', y: 30, text: 'Bogus' };
    const pinned: Ann = {
      type: 'text',
      x: 'Mar',
      y: 30,
      text: 'Pinned block here',
      anchor: 'top',
      offset: { dy: -25 },
    };
    const movable: Ann = {
      type: 'text',
      x: 'Mar',
      y: 30,
      text: 'Other block here',
      anchor: 'top',
    };

    const resolved = annotationsFor([bogus, pinned, movable]);

    // The bogus one is dropped; the survivors keep their spec identities.
    expect(resolved).toHaveLength(2);
    expect(resolved.map((a) => a.specIndex)).toEqual([1, 2]);

    const [pinnedResolved, movableResolved] = resolved;

    // Pinning held despite the collision: same spot as when compiled alone.
    const pinnedSolo = first([pinned]);
    expect(pinnedResolved.label!.y - pinnedResolved.dot!.y).toBeCloseTo(
      pinnedSolo.label!.y - pinnedSolo.dot!.y,
      0,
    );

    // And the movable one actually moved -- without this half, the test passes
    // on a pair that never collided in the first place.
    const movableSolo = first([movable]);
    expect(movableResolved.label!.y - movableResolved.dot!.y).not.toBeCloseTo(
      movableSolo.label!.y - movableSolo.dot!.y,
      1,
    );

    expect(overlaps(pinnedResolved.bounds!, movableResolved.bounds!)).toBe(false);
  });
});
