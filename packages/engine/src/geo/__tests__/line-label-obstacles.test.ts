import type { GeoMapLinesLayer, GeoMapSpec, Rect } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { mapPeriodLabelBounds } from '../../playback/map-period-placement';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { overlapsGeoRegion } from '../layout';

const nominal = (field: string) => ({ field, type: 'nominal' as const });
const quantitative = (field: string) => ({ field, type: 'quantitative' as const });
const district = (id: string, top: number, bottom: number, name?: string): GeoJSON.Feature => ({
  type: 'Feature',
  id,
  properties: { name },
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [0, top],
        [0, bottom],
        [100, bottom],
        [100, top],
        [0, top],
      ],
    ],
  },
});
const spec: GeoMapSpec = {
  type: 'map',
  geo: {
    projection: 'identity',
    features: {
      type: 'FeatureCollection',
      features: [
        district('north', 0, 51),
        district('district', 51, 86, 'Central district'),
        district('south', 86, 100),
      ],
    },
  },
  data: [9, 2021].flatMap((year, index) =>
    ['north', 'district', 'south'].map((id) => ({ id, year, value: index + 1 })),
  ),
  encoding: { key: nominal('id'), text: nominal('name'), color: quantitative('value') },
  legend: { show: false },
};
const options = { width: 680, height: 420 };
const route: GeoMapLinesLayer = {
  longitude: quantitative('x'),
  latitude: quantitative('y'),
  longitude2: quantitative('endX'),
  latitude2: quantitative('endY'),
  data: [{ x: 10, y: 10, endX: 85, endY: 10, route: 'Eastbound' }],
  curve: 'straight',
  arrow: true,
};
const regionLabels = (layout: ReturnType<typeof compileGeoMap>) =>
  layout.labels!.initialOverlay.labels.filter(({ id }) => !id.startsWith('line:'));
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const playbackSpec: GeoMapSpec = {
  ...spec,
  encoding: { ...spec.encoding, time: quantitative('year') },
  playback: { period: { position: 'center' } },
};

it.each([
  ['static playhead', (map: GeoMapSpec) => compileGeoMap(map, { ...options, playbackT: 0 })],
  ['frozen playback', (map: GeoMapSpec) => compileGeoMapPlayback(map, options).base],
] as const)('keeps region labels clear of the period text in %s without lines', (_, compile) => {
  const layout = compile(playbackSpec);
  const period = layout.playbackOverlays![0];
  const width = estimateTextWidth('2021', period.fontSize, period.fontWeight);
  const periodBounds = mapPeriodLabelBounds({ ...period, dominantBaseline: 'central' }, width);
  expect(layout.labels?.obstacles).toEqual([
    { ...periodBounds, x: periodBounds.x - layout.area.x, y: periodBounds.y - layout.area.y },
  ]);
  const labels = regionLabels(layout);
  expect(labels.map(({ block }) => block.lines.map(({ text }) => text))).toEqual([
    ['Central district'],
  ]);
  expect(
    labels.map(({ bounds }) =>
      overlaps(
        { ...bounds, x: bounds.x + layout.area.x, y: bounds.y + layout.area.y },
        periodBounds,
      ),
    ),
  ).toEqual([false]);
});

it('keeps region labels in place when the playback map gains line text', () => {
  const without = compileGeoMapPlayback({ ...playbackSpec, lines: route }, options);
  const withText = compileGeoMapPlayback(
    { ...playbackSpec, lines: { ...route, text: nominal('route') } },
    options,
  );
  expect(withText.base.labels?.initialOverlay.inventory.map(({ text }) => text)).toEqual([
    'Central district',
    'Eastbound',
  ]);
  expect(regionLabels(withText.base)).toEqual(regionLabels(without.base));
  for (const { base, overlaysAt } of [without, withText]) {
    const [period] = overlaysAt(1);
    expect(period.text).toBe('2021');
    const width = estimateTextWidth(period.text, period.fontSize, period.fontWeight);
    const periodBounds = mapPeriodLabelBounds({ ...period, dominantBaseline: 'central' }, width);
    const [label] = regionLabels(base);
    expect(label.id).toBe('feature:district');
    expect(
      overlaps(
        { ...label.bounds, x: label.bounds.x + base.area.x, y: label.bounds.y + base.area.y },
        periodBounds,
      ),
    ).toBe(false);
  }
});

it('reserves the widest period using the font metrics supplied by the host', () => {
  const layout = compileGeoMap(playbackSpec, {
    ...options,
    playbackT: 0,
    measureText: (text, size, weight) => ({
      width: text === '2021' ? 360 : estimateTextWidth(text, size, weight),
      height: size,
    }),
  });
  const period = layout.playbackOverlays![0];
  expect(period.text).toBe('9');
  const periodBounds = mapPeriodLabelBounds({ ...period, dominantBaseline: 'central' }, 360);
  expect(layout.labels?.obstacles).toEqual([
    { ...periodBounds, x: periodBounds.x - layout.area.x, y: periodBounds.y - layout.area.y },
  ]);
});

it('keeps region labels clear of arrowheads on routes with no line text', () => {
  const layout = compileGeoMap(
    {
      ...spec,
      data: spec.data.slice(0, 3),
      lines: {
        ...route,
        data: [{ x: 65, y: 66.5, endX: 58, endY: 66.5 }],
      },
    },
    options,
  );
  const labels = regionLabels(layout);
  expect(labels.map(({ block }) => block.lines.map(({ text }) => text))).toEqual([
    ['Central district'],
  ]);
  const arrows = layout.lineMarks.flatMap(({ arrowPath }) => (arrowPath ? [arrowPath] : []));
  expect(arrows).toEqual([expect.stringContaining('Z')]);
  for (const { bounds } of labels) {
    expect(
      arrows.map((path) =>
        overlapsGeoRegion(
          bounds,
          { path, bounds: { x: 0, y: 0, width: layout.area.width, height: layout.area.height } },
          { x: 0, y: 0 },
        ),
      ),
    ).toEqual([false]);
  }
});
