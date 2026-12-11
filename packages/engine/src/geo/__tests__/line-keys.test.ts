import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { computeLineSizeLegendContent } from '../../legend/line-size';
import { placeSizeKeyStack } from '../layout';
import { flowShapeFromPath, flowStartWidth } from '../line-geometry';

const area = { x: 100, y: 200, width: 160, height: 160 };
const stack = { width: 36, height: 36 };
const bottomRight = { x: 206, y: 306, ...stack };
const bottomLeft = { x: 118, y: 306, ...stack };

function routeMark(centerline: string, strokeWidth: number, arrow = false): GeoMapLineMark {
  const startWidth = strokeWidth ? flowStartWidth(strokeWidth) : 0;
  return {
    key: 'route',
    type: 'map-line',
    centerline,
    startWidth,
    ...flowShapeFromPath(centerline, { width: strokeWidth, startWidth, arrow }),
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    curve: 'arc',
    stroke: 'black',
    strokeWidth,
    arrow,
    strokeOpacity: 1,
    casing: 'white',
    length: 1,
    animationIndex: 0,
    aria: { role: 'img', label: 'Route' },
    data: {},
  };
}

function place(lines: GeoMapLineMark[], frame = area, size = stack, hasLineSize = true) {
  return placeSizeKeyStack({
    area: frame,
    stack: size,
    pointSize: hasLineSize ? null : size,
    hasLineSize,
    allowGutter: true,
    inset: 18,
    focus: false,
    frameObstacles: [],
    insetFrames: [],
    pointOverlayBounds: [],
    points: [],
    regions: [],
    lines,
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
])('leaves the preferred corner open for %s with no paint', (_, centerline) => {
  expect(place([routeMark(centerline, 2)])).toEqual(corner(bottomRight));
});

it('keeps a width key clear of the curved ink between endpoints', () => {
  expect(place([routeMark('M 70 100 C 170 104 170 130 70 140', 2)])).toEqual(corner(bottomLeft));
  expect(place([routeMark('M 70 100 Q 170 120 70 140', 2)])).toEqual(corner(bottomLeft));
});

it('keeps the outline of a nearly straight cubic clear of the corner', () => {
  expect(place([routeMark('M 104.6 110 C 104.8 116.667 104.8 123.333 104.6 130', 2)])).toEqual(
    corner(bottomLeft),
  );
});

it('does not obstruct the corner across a gap between subpaths', () => {
  expect(place([routeMark('M 100 120 L 100 123 M 150 123 L 150 120', 2)])).toEqual(
    corner(bottomRight),
  );
});

it('moves the width key when only the integrated head reaches the corner', () => {
  const centerline = 'M 175 99 L 125 99';
  expect(place([routeMark(centerline, 8)])).toEqual(corner(bottomRight));
  expect(place([routeMark(centerline, 8, true)])).toEqual(corner(bottomLeft));
});

it.each(
  [330, 360, 680].flatMap((width) => [12, 14].map((axisTick) => ({ width, axisTick }))),
)('uses the tapered flow shape for the width key corner at $width px, axisTick $axisTick', ({
  width,
  axisTick,
}) => {
  const frame = { ...area, width: width - 20 };
  const theme = resolveTheme({ fonts: { sizes: { axisTick, small: axisTick } } });
  const size = computeLineSizeLegendContent(
    { domain: [0, 100], range: [0, 10], field: 'volume', scale: (value) => value / 10 },
    { field: 'volume', type: 'quantitative', title: 'Trips' },
    theme,
    {},
  );
  const right = frame.width - size.width - 18;
  const bottom = frame.height - size.height - 18;
  const preferred = {
    x: frame.x + right,
    y: frame.y + bottom,
    width: size.width,
    height: size.height,
  };
  const alternate = { ...preferred, x: frame.x + 18 };
  const y = bottom - 4;
  const taperedOrigin = routeMark(`M ${right + 10} ${y} L ${right - 80} ${y}`, 10);
  const wideBody = routeMark(`M ${right - 80} ${y} L ${right + 10} ${y}`, 10);
  expect(place([taperedOrigin], frame, size)).toEqual(corner(preferred));
  expect(place([wideBody], frame, size)).toEqual(corner(alternate));
});

it('leaves the preferred width key corner open when only a zero-width hit path crosses it', () => {
  const zeroWidth = routeMark('M 106 120 L 150 120', 0);
  expect(place([zeroWidth])).toEqual(corner(bottomRight));
});

it('rebuilds the filled outline when the supplied flow shape is malformed', () => {
  const mark = { ...routeMark('M 106 120 L 150 120', 2), shape: 'M 0 0 L broken Z' };
  expect(place([mark])).toEqual(corner(bottomLeft));
});

it('ignores a serialized line with neither a usable shape nor a centerline', () => {
  const mark = { ...routeMark('M 106 120 L 150 120', 2), shape: 'malformed', centerline: '' };
  expect(place([mark])).toEqual(corner(bottomRight));
});

it('keeps a point-only size key in its preferred corner over an invisible hit path', () => {
  const mark = routeMark('M 106 106 L 142 142', 0);
  expect(place([mark], area, stack, false)).toEqual(corner(bottomRight));
});

it('moves a point-only size key for painted flow ink, including when both corners have empty bounds', () => {
  const overEmptyBounds = routeMark('M 140 148 L 148 140', 2);
  const overPaint = routeMark('M 128 148 L 148 128', 2);
  expect(place([overEmptyBounds], area, stack, false)).toEqual(corner(bottomRight));
  expect(place([overPaint], area, stack, false)).toEqual(corner(bottomLeft));
});
