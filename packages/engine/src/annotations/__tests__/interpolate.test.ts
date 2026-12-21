/** Connector attachment during data transitions and bound SVG motion. */

import type { ResolvedAnnotation } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { refreshConnector } from '../geometry';
import { interpolateAnnotationGeometry } from '../interpolate';
import { layoutAnnotations } from './annotations.test-support';

const next: ResolvedAnnotation = {
  type: 'text',
  id: 'a',
  bounds: { x: 100, y: 40, width: 80, height: 40 },
  label: {
    text: 'Heading',
    x: 100,
    y: 53,
    visible: true,
    style: { fontSize: 13 },
    bounds: { x: 100, y: 40, width: 80, height: 17 },
    connector: {
      from: { x: 100, y: 60 },
      to: { x: 300, y: 200 },
      endpoint: { x: 305, y: 205 },
      stroke: 'black',
      style: 'curve',
      arrow: true,
      bend: 0.5,
    },
  },
  subtitle: { text: 'Subtitle', x: 100, y: 73, style: { fontSize: 11 } },
  dot: { x: 305, y: 205, radius: 4, strokeWidth: 1, stroke: 'black', fill: 'white' },
};
next.label!.connector = refreshConnector(next.label!.connector!, next.bounds!, 4.5);
const previous = structuredClone(next);
previous.label!.x = 40;
previous.label!.y = 83;
previous.label!.connector!.endpoint = { x: 405, y: 105 };
previous.dot!.x = 405;
previous.dot!.y = 105;

describe('independent annotation animation geometry', () => {
  it('interpolates label and data anchor independently, rebuilding control points', () => {
    const sample = interpolateAnnotationGeometry(previous, next, 0.5);
    expect(sample.label!.x).toBe(70);
    expect(sample.label!.y).toBe(68);
    expect(sample.dot).toMatchObject({ x: 355, y: 155 });
    expect(sample.label!.connector!.endpoint).toEqual({ x: 355, y: 155 });
    expect(sample.label!.connector).toEqual(
      refreshConnector(sample.label!.connector!, sample.bounds!, 4.5, true),
    );
  });
  it('ends at exact engine geometry without mutating either layout', () => {
    const before = structuredClone(previous);
    const after = structuredClone(next);
    expect(interpolateAnnotationGeometry(previous, next, 1)).toEqual(next);
    interpolateAnnotationGeometry(previous, next, 0.4);
    expect(previous).toEqual(before);
    expect(next).toEqual(after);
  });
  it('suppresses a leader throughout when final geometry has none', () => {
    const hidden = structuredClone(next);
    delete hidden.label!.connector;
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      expect(interpolateAnnotationGeometry(previous, hidden, t).label!.connector).toBeUndefined();
  });
  it('does not flicker when a final visible leader becomes short mid-transition', () => {
    const crossing = structuredClone(previous);
    crossing.label!.connector!.endpoint = { x: 0, y: 0 };
    for (const t of [0, 0.25, 0.5, 0.75, 1])
      expect(interpolateAnnotationGeometry(crossing, next, t).label!.connector).toBeDefined();
  });
});

describe('automatic callout motion', () => {
  const note = structuredClone(next);
  note.label!.connector = {
    from: { x: 186, y: 48.45 },
    to: { x: 297.5, y: 48.45 },
    endpoint: { x: 305, y: 48.45 },
    style: 'straight',
    arrow: false,
    autoStyle: true,
    stroke: 'black',
    textAttach: { first: 8.45, last: 28.8, edge: 'start' },
  };
  note.dot!.y = 48.45;
  const diagonal = structuredClone(note);
  diagonal.label!.connector!.endpoint!.y = 205;
  diagonal.dot!.y = 205;
  diagonal.label!.connector = refreshConnector(diagonal.label!.connector!, diagonal.bounds!, 4.5);

  it('reselects the leader shape on each tween frame and drops a stale control', () => {
    const curved = interpolateAnnotationGeometry(diagonal, note, 0.5).label!.connector!;
    expect(curved).toMatchObject({
      style: 'curve',
      from: { x: 186, y: expect.closeTo(68.8) },
      control: { x: 305, y: expect.closeTo(68.8) },
      to: { x: 305, y: expect.closeTo(119.225) },
    });
    const straight = interpolateAnnotationGeometry(note, diagonal, 0.05).label!.connector!;
    expect(straight.style).toBe('straight');
    expect(straight.control).toBeUndefined();
  });

  it('locks both bound SVG shapes when the endpoint moves across the angle threshold', () => {
    const line = refreshConnector(
      { ...note.label!.connector!, endpoint: diagonal.label!.connector!.endpoint },
      note.bounds!,
      4.5,
      true,
      true,
    )!;
    expect(line).toMatchObject({
      style: 'straight',
      from: { x: 186, y: expect.closeTo(68.8) },
      endpoint: { x: 305, y: 205 },
    });
    expect(line.control).toBeUndefined();
    const path = refreshConnector(
      { ...diagonal.label!.connector!, endpoint: { x: 305, y: 55 } },
      note.bounds!,
      4.5,
      true,
      true,
    )!;
    // The original vertical tangent is only 6.55px long. Keep the prefix of the
    // quadratic ending 7.5px from the marker instead of reversing the tangent.
    expect(Math.hypot(path.to.x - 305, path.to.y - 55)).toBeCloseTo(7.5, 7);
    expect(path).toMatchObject({
      style: 'curve',
      from: { x: 186, y: expect.closeTo(48.45) },
      control: { x: expect.closeTo(281.897664, 6), y: expect.closeTo(48.45) },
      to: { x: expect.closeTo(300.514975, 6), y: expect.closeTo(48.988798, 6) },
    });
  });
});

it('keeps a single-line callout attached throughout a vertical tween', () => {
  const callout = (dy: number) =>
    layoutAnnotations([
      {
        type: 'text',
        x: '2020-01-01',
        y: 20,
        text: 'A heading',
        anchor: 'right',
        offset: { dx: 52, dy },
      },
    ])[0];
  const sample = interpolateAnnotationGeometry(callout(-75.45), callout(4.55), 0.1);
  const label = sample.label!;
  expect(sample.bounds!.y).toBeCloseTo(label.y - 13);
  expect(label.bounds!.y).toBeCloseTo(label.y - 13);
  expect(label.connector).toMatchObject({
    style: 'curve',
    from: { x: expect.closeTo(label.x - 6), y: expect.closeTo(label.y - 0.35 * 13) },
  });
});

it('moves the ink without jumping when an event flips sides', () => {
  const event = (x: number, anchor: 'start' | 'end'): ResolvedAnnotation => {
    const bounds = { x, y: 20, width: 100, height: 15.6 };
    return {
      type: 'refline',
      bounds,
      label: {
        text: 'Policy change',
        x: anchor === 'end' ? x + 100 : x,
        y: 32,
        bounds,
        visible: true,
        style: { fontSize: 12, textAnchor: anchor },
      },
    };
  };
  const before = event(506, 'start');
  const after = event(600, 'end');
  for (const [t, left] of [
    [0, 506],
    [0.5, 553],
    [1, 600],
  ]) {
    const sample = interpolateAnnotationGeometry(before, after, t);
    expect(sample).toEqual(event(left, 'end'));
  }
});

it('pulls the leader back from the intermediate bubble ring as its radius shrinks', () => {
  const before = structuredClone(previous);
  const after = structuredClone(next);
  before.dot!.radius = 15.5;
  after.dot!.radius = 5.5;
  const frame = interpolateAnnotationGeometry(before, after, 0.5);
  expect(frame.dot!.radius).toBe(10.5);
  expect(frame.label!.connector).toEqual(
    refreshConnector(frame.label!.connector!, frame.bounds!, 11, true),
  );
});
