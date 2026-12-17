/**
 * Flow line text: which rows get labels, collision priority, clearance from points and
 * region labels, playback frames, fallback notes and candidate budget diagnostics.
 */
import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { estimateTextWidth } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { compileGeoMapPlayback } from '../../playback/map-playback';
import { compileGeoMap } from '../compile-geo-map';
import { resolveGeoOverlay } from '../overlay-layout';
import { mapCompileErrors } from './fixtures/rejection';
import {
  distanceToBox,
  inventoryEntry,
  nominal,
  options,
  overlaps,
  planarSpec,
  quantitative,
} from './lines-labels.test-support';

const largeLabel = 'Largest flow destination';
const smallLabel = 'Smaller flow destination';
function collisionSpec(priority = false, largePriority: unknown = 1): GeoMapSpec {
  const spec = planarSpec([
    {
      id: 'large',
      x: 50,
      y: 90,
      endX: 50,
      endY: 50,
      volume: 100,
      rank: largePriority,
      label: largeLabel,
    },
    { id: 'small', x: 50, y: 90, endX: 50, endY: 50, volume: 1, rank: 2, label: smallLabel },
  ]);
  return {
    ...spec,
    lines: {
      ...spec.lines!,
      size: { ...quantitative('volume'), legend: null },
      ...(priority ? { textPriority: quantitative('rank') } : {}),
    },
  };
}
const collisionOptions = {
  width: 330,
  height: 240,
  // Both labels fit beyond their shared tip. There is no room to either side.
  theme: { fonts: { sizes: { small: 28 } } },
};

it('keeps the larger flow label when the two labels collide', () => {
  const overlay = compileGeoMap(collisionSpec(), collisionOptions).labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('large', largeLabel),
    inventoryEntry('small', smallLabel, false),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:large']);
});

it('uses explicit textPriority before size when labels collide', () => {
  const overlay = compileGeoMap(collisionSpec(true), collisionOptions).labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('large', largeLabel, false),
    inventoryEntry('small', smallLabel),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:small']);
});

it('uses zero for a nonnumeric textPriority instead of falling back to size', () => {
  const layout = compileGeoMap(collisionSpec(true, 'bad rank'), collisionOptions);
  expect(layout.labels!.candidates.map(({ id, priority }) => [id, priority])).toEqual([
    ['line:large', 0],
    ['line:small', 2],
  ]);
  expect(layout.labels!.initialOverlay.inventory).toEqual([
    inventoryEntry('large', largeLabel, false),
    inventoryEntry('small', smallLabel),
  ]);
});

it('omits null, missing and invalid text and preserves the warning for an unplaced line', () => {
  const coordinates = { x: 25, y: 50, endX: 75, endY: 50 };
  const spec = planarSpec([
    { ...coordinates, id: 'null', label: null },
    { ...coordinates, id: 'missing' },
    { ...coordinates, id: 'invalid', label: { toString: 3 } },
    { ...coordinates, id: 'unplaced', endX: null, label: 'Nowhere' },
  ]);
  const diagnostics: unknown[] = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: (diagnostic) => diagnostics.push(diagnostic),
  });
  expect(layout.labels!.initialOverlay.inventory).toEqual([]);
  expect(layout.lineMarks.map(({ key }) => key)).toEqual(['null', 'missing', 'invalid']);
  expect(layout.warnings).toEqual([
    {
      code: 'UNPLACED_LINES',
      message: '1 flow line row(s) could not be drawn. Keys: unplaced.',
      context: { count: 1, keys: ['unplaced'] },
    },
  ]);
  expect(diagnostics).toEqual([]);
});

it('rejects a line text format that is not a string', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 82 }]);
  expect(
    mapCompileErrors(
      { ...spec, lines: { ...spec.lines, text: { ...quantitative('label'), format: {} } } },
      options,
    ),
  ).toEqual(['Expected string at /lines/text/format, got an object']);
});

it('places identical text for two distinct line keys, including authored key suffixes', () => {
  const layout = compileGeoMap(
    planarSpec([
      { id: 'same', x: 25, y: 20, endX: 75, endY: 20, label: 'Repeat' },
      { id: 'same', x: 25, y: 80, endX: 75, endY: 80, label: 'Repeat' },
    ]),
    options,
  );
  const overlay = layout.labels!.initialOverlay;
  expect(overlay.inventory).toEqual([
    inventoryEntry('same', 'Repeat'),
    inventoryEntry('same#2', 'Repeat'),
  ]);
  expect(overlay.labels.map(({ id }) => id)).toEqual(['line:same', 'line:same#2']);
});

it('places flow text clear of a point and its label beside the destination', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const layout = compileGeoMap(
    {
      ...spec,
      points: {
        data: [{ name: 'Hub', x: 56, y: 50 }],
        longitude: quantitative('x'),
        latitude: quantitative('y'),
        key: nominal('name'),
        text: nominal('name'),
      },
    },
    options,
  );
  const [point] = layout.pointMarks;
  const { labels, leaders } = layout.labels!.initialOverlay;
  expect(labels.map(({ id }) => id).sort()).toEqual(['line:east', 'point:Hub']);
  expect(leaders).toEqual([
    {
      id: 'point:Hub',
      from: { x: point.cx, y: point.cy },
      to: { x: expect.any(Number), y: expect.any(Number) },
    },
  ]);
  expect(overlaps(labels[0].bounds, labels[1].bounds)).toBe(false);
  for (const { bounds } of labels) {
    expect(distanceToBox({ x: point.cx, y: point.cy }, bounds)).toBeGreaterThan(point.r);
  }
});

it('keeps flow text and placement fixed across map playback frames', () => {
  const spec = {
    ...planarSpec([{ id: 'fixed', x: 20, y: 50, endX: 50, endY: 50, label: 'Fixed' }]),
    data: [
      { id: 'frame', year: 2022, total: 100 },
      { id: 'frame', year: 2023, total: 200 },
    ],
    encoding: {
      key: nominal('id'),
      color: quantitative('total'),
      time: quantitative('year'),
    },
  };
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const last = compileGeoMap(spec, { ...options, playbackT: 1 });
  expect(first.features.map(({ data }) => data)).toEqual([spec.data[0]]);
  expect(last.features.map(({ data }) => data)).toEqual([spec.data[1]]);
  expect(first.labels!.initialOverlay.inventory).toEqual([inventoryEntry('fixed', 'Fixed')]);
  expect(first.labels!.initialOverlay.leaders).toEqual([]);
  expect(last.labels!.initialOverlay).toEqual(first.labels!.initialOverlay);
});

it('keeps a flow label clear of the largest timed point throughout playback', () => {
  const spec: GeoMapSpec = {
    ...planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]),
    points: {
      data: [
        { x: 64, y: 50, id: 'hub', volume: 100, year: 2022 },
        { x: 64, y: 50, id: 'hub', volume: 1, year: 2023 },
      ],
      longitude: quantitative('x'),
      latitude: quantitative('y'),
      key: nominal('id'),
      size: { ...quantitative('volume'), legend: null, scale: { range: [1, 32] } },
      time: quantitative('year'),
    },
    playback: { period: false },
  };
  const first = compileGeoMap(spec, { ...options, playbackT: 0 });
  const last = compileGeoMap(spec, { ...options, playbackT: 1 });
  const playback = compileGeoMapPlayback(spec, options);
  const [label] = playback.base.labels!.initialOverlay.labels;
  const [point] = playback.base.pointMarks;
  const [largest] = playback.pointsAt(0);
  expect(label.id).toBe('line:east');
  expect(distanceToBox({ x: point.cx, y: point.cy }, label.bounds)).toBeGreaterThan(largest.r);
  expect(last.labels!.initialOverlay.labels).toEqual(first.labels!.initialOverlay.labels);
  expect(playback.base.labels!.initialOverlay.labels).toEqual(first.labels!.initialOverlay.labels);
});

it('keeps the centered playback period clear of the flow label at both playheads', () => {
  const spec: GeoMapSpec = {
    ...planarSpec([{ id: 'east', x: 20, y: 33, endX: 50, endY: 33, label: 'East' }]),
    data: [
      { id: 'frame', year: 2022, total: 100 },
      { id: 'frame', year: 2023, total: 200 },
    ],
    encoding: { key: nominal('id'), color: quantitative('total'), time: quantitative('year') },
    playback: { period: { position: 'center' } },
  };
  const playback = compileGeoMapPlayback(spec, options);
  const labels = playback.base.labels!.initialOverlay.labels;
  expect(labels.map(({ id }) => id)).toEqual(['line:east']);
  for (const [index, text] of ['2022', '2023'].entries()) {
    const [period] = playback.overlaysAt(index);
    expect(period.text).toBe(text);
    const width = estimateTextWidth(text, period.fontSize, period.fontWeight);
    const periodBox = {
      x: period.x - playback.base.area.x - width / 2,
      y: period.y - playback.base.area.y - period.fontSize / 2,
      width,
      height: period.fontSize,
    };
    expect(overlaps(periodBox, labels[0].bounds)).toBe(false);
    const frame = compileGeoMap(spec, { ...options, playbackT: index });
    expect(frame.labels!.initialOverlay.labels).toEqual(labels);
  }
});

it('keeps the fallback note while hiding its marker over a painted flow head', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: null }]);
  const layout = compileGeoMap(
    {
      ...spec,
      callouts: [
        {
          id: 'port',
          text: 'The destination port',
          anchor: { kind: 'coordinate', space: 'source', x: 50, y: 50 },
        },
      ],
    },
    options,
  );
  const [candidate] = layout.labels!.candidates;
  const anchor = candidate.resolvedAnchor!;
  const input = {
    ...layout.labels!,
    viewport: { x: anchor.x - 7, y: anchor.y - 7, width: 14, height: 14 },
    markerRadius: 5,
    obstacles: [],
  };
  const affine = { k: 1, tx: 0, ty: 0 };
  const clear = resolveGeoOverlay({ ...input, lineGeometry: [] }, affine);
  expect(clear.markers).toEqual([{ id: candidate.id, anchor, number: 1 }]);
  expect(clear.inventory).toEqual([
    {
      id: candidate.id,
      kind: 'callout',
      anchor: candidate.anchor,
      text: candidate.text,
      presentation: 'note',
      visibility: 'collision',
    },
  ]);
  expect(resolveGeoOverlay(input, affine)).toEqual({ ...clear, markers: [] });
});

it('points both candidate budget diagnostics to the flow text channel', () => {
  const spec = planarSpec(
    Array.from({ length: 201 }, (_, index) => ({
      id: String(index).padStart(3, '0'),
      x: 20,
      y: 50,
      endX: 50,
      endY: 50,
      label: 'East',
    })),
  );
  const diagnostics: Array<{ code: string; path?: string }> = [];
  const layout = compileGeoMap(spec, {
    ...options,
    onDiagnostic: ({ code, path }) => diagnostics.push({ code, path }),
  });
  expect(diagnostics).toEqual([
    { code: 'MAP_LABEL_CANDIDATE_BUDGET', path: '/lines/text' },
    { code: 'GEO_LABEL_CANDIDATE_LIMIT', path: '/lines/text' },
  ]);
  expect(
    layout.labels!.initialOverlay.diagnostics?.map(({ code, path }) => ({ code, path })),
  ).toEqual([{ code: 'GEO_LABEL_CANDIDATE_LIMIT', path: '/lines/text' }]);
  expect(layout.labels!.initialOverlay.inventory.at(-1)).toEqual({
    ...inventoryEntry('200', 'East', false),
    visibility: 'geometry-budget',
    limitation: 'candidate-limit',
  });
});

it('keeps warnings for a map with no drawable area independent of flow text', () => {
  const spec = planarSpec([{ id: 'east', x: 20, y: 50, endX: 50, endY: 50, label: 'East' }]);
  const { text: label, ...lines } = spec.lines!;
  const compileEmpty = (withText: boolean) => {
    const diagnostics: string[] = [];
    const layout = compileGeoMap(
      { ...spec, lines: withText ? { ...lines, text: label } : lines },
      { width: 4, height: 4, onDiagnostic: ({ code }) => diagnostics.push(code) },
    );
    return {
      diagnostics,
      warnings: layout.warnings,
      lines: layout.lineMarks,
      inventory: layout.labels?.initialOverlay.inventory ?? [],
    };
  };
  expect(compileEmpty(true)).toEqual(compileEmpty(false));
});
