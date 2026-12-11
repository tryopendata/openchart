import type { GeoMapLineMark, Rect } from '@opendata-ai/openchart-core';
import { resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { computeLineSizeLegendContent } from '../../legend/line-size';
import { placeSizeKeyStack } from '../layout';
import { flowShapeFromPath } from '../line-geometry';

const area = { x: 100, y: 200, width: 160, height: 160 };
const stack = { width: 36, height: 36 };
const bottomRight = { x: 206, y: 306, ...stack };
const bottomLeft = { x: 118, y: 306, ...stack };

function routeMark(path: string, strokeWidth: number, arrowPath?: string): GeoMapLineMark {
  return {
    key: 'route',
    type: 'map-line',
    path,
    centerline: path,
    startWidth: strokeWidth / 4,
    ...flowShapeFromPath(path, { width: strokeWidth, arrow: false }),
    arrowPath,
    x1: 0,
    y1: 0,
    x2: 0,
    y2: 0,
    curve: 'arc',
    stroke: 'black',
    strokeWidth,
    arrow: !!arrowPath,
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

function placeWithPath(path: string, arrowPath?: string) {
  const legacy = JSON.parse(JSON.stringify(routeMark(path, 2, arrowPath)));
  delete legacy.shape;
  return place([legacy]);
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

it('uses the legacy path and casing when the supplied flow shape is malformed', () => {
  const mark = { ...routeMark('M 106 120 L 150 120', 2), shape: 'M 0 0 L broken Z' };
  expect(place([mark])).toEqual(corner(bottomLeft));
});

it('ignores a serialized line with neither a usable shape nor a legacy path', () => {
  const mark = JSON.parse(JSON.stringify(routeMark('M 106 120 L 150 120', 2)));
  mark.shape = 123;
  delete mark.path;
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
