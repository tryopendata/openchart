import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { placeSizeKeyStack } from '../layout';

const area = { x: 100, y: 200, width: 160, height: 160 };
const stack = { width: 36, height: 36 };
const bottomRight = { x: 206, y: 306, ...stack };
const bottomLeft = { x: 118, y: 306, ...stack };

function placeWithPath(path: string, arrowPath?: string) {
  const mark: GeoMapLineMark = {
    key: 'route',
    type: 'map-line',
    path,
    arrowPath,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    curve: 'arc',
    stroke: 'black',
    strokeWidth: 2,
    strokeOpacity: 1,
    casing: 'white',
    length: 1,
    animationIndex: 0,
    aria: { role: 'img', label: 'Route' },
    data: {},
  };
  return placeSizeKeyStack({
    area,
    stack,
    pointSize: null,
    hasLineSize: true,
    allowGutter: true,
    inset: 18,
    focus: false,
    frameObstacles: [],
    insetFrames: [],
    pointOverlayBounds: [],
    points: [],
    regions: [],
    lines: [mark],
  });
}

const corner = (placement: Rect) => ({
  placement,
  overMarks: false,
  needsGutter: false,
  lineUnfit: false,
});

it.each([
  ['an isolated subpath point', 'M 104.5 120'],
  ['a zero-length segment', 'M 104.5 120 L 104.5 120'],
  ['a degenerate cubic', 'M 104.5 120 C 104.5 120 104.5 120 104.5 120'],
])('treats %s as its endpoint, including the casing', (_, path) => {
  expect(placeWithPath(path)).toEqual(corner(bottomLeft));
  expect(placeWithPath(path.replaceAll('104.5', '104'))).toEqual(corner(bottomLeft));
  expect(placeWithPath(path.replaceAll('104.5', '103.5'))).toEqual(corner(bottomRight));
});

it('keeps a width key clear of the curved ink between endpoints', () => {
  expect(placeWithPath('M 70 100 C 170 104 170 130 70 140')).toEqual(corner(bottomLeft));
  expect(placeWithPath('M 70 100 Q 170 120 70 140')).toEqual(corner(bottomLeft));
});

it('keeps the casing of a nearly straight cubic clear of the corner', () => {
  expect(placeWithPath('M 103.9 110 C 104.1 116.667 104.1 123.333 103.9 130')).toEqual(
    corner(bottomLeft),
  );
});

it('does not obstruct the corner across a gap between subpaths', () => {
  expect(placeWithPath('M 100 120 L 100 123 M 150 123 L 150 120')).toEqual(corner(bottomRight));
});

it('keeps a width key clear of the filled arrowhead beyond the visible stroke', () => {
  expect(placeWithPath('M 180 117 L 146 117', 'M 130 117 L 146 112 L 146 122 Z')).toEqual(
    corner(bottomLeft),
  );
});
