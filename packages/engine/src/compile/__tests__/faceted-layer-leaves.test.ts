/** What the later layers of a faceted figure add: their own theme, keys, tooltips and checks. */
import type { DesignDiagnostic, LayerSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  compile,
  lineAndPoints,
  lines,
  n,
  panel,
  panels,
  points,
  q,
  ROWS,
  rects,
} from './faceted-layer.test-support';

const TEAMS = ROWS.map((row, index) => ({ ...row, team: index % 2 ? 'B' : 'A' }));
const withSecond = (second: object, extra: object = {}) =>
  compile(lineAndPoints({ data: TEAMS, layer: [{ mark: 'line' }, second], ...extra }));

describe('scales of the later layers', () => {
  it('ranks categories by the rows of each panel in every layer', () => {
    const rows = [
      ['North', 'Oslo', 1],
      ['North', 'Bergen', 5],
      ['North', 'Bodo', 3],
      ['South', 'Oslo', 9],
      ['South', 'Bergen', 2],
      ['South', 'Bodo', 3],
    ].map(([region, city, v]) => ({ region, city, v }));
    const layout = compile({
      data: rows,
      encoding: { x: { ...n('city'), sort: '-y' }, y: q('v'), column: n('region') },
      layer: [{ mark: 'bar' }, { mark: 'point' }],
    } as unknown as LayerSpec);
    // Summed over both regions, the order would be Oslo, Bergen, Bodo.
    const ranks = { North: ['Bergen', 'Bodo', 'Oslo'], South: ['Oslo', 'Bodo', 'Bergen'] };
    for (const [key, order] of Object.entries(ranks)) {
      const { axes, marks } = panel(layout, key);
      expect(axes.x!.ticks.map(({ label }) => label)).toEqual(order);
      const byX = points(marks).sort((a, b) => a.cx - b.cx);
      expect(byX.map(({ data }) => data.city)).toEqual(order);
      const bars = rects(marks).sort((a, b) => a.x - b.x);
      expect(bars.map(({ data }) => data.city)).toEqual(order);
    }
  });

  it('gives a value one color in every panel when only a later layer has color', () => {
    const data = ROWS.map((row, index) => ({ ...row, heat: [1, 50, 50, 99][index] }));
    const layout = compile(
      lineAndPoints({
        data,
        layer: [{ mark: 'line' }, { mark: 'point', encoding: { color: q('heat') } }],
      }),
    );
    const [low, middle, same, high] = points(layout.marks).map(({ fill }) => fill);
    expect(same).toBe(middle);
    expect(new Set([low, middle, high]).size).toBe(3);
  });
});

describe('guides and paint of the later layers', () => {
  it("draws a later layer in its own theme and leaves the first layer's alone", () => {
    const theme = { colors: { categorical: ['#123456'] } };
    const plain = withSecond({ mark: 'point' });
    const themed = withSecond({ mark: 'point', theme });
    for (const { key, marks } of panels(themed)) {
      expect(points(marks).map(({ fill }) => fill)).toEqual(['#123456', '#123456']);
      const strokes = lines(panel(plain, key).marks).map(({ stroke }) => stroke);
      expect(lines(marks).map(({ stroke }) => stroke)).toEqual(strokes);
      expect(strokes).not.toContain('#123456');
    }
  });

  it('lists the series that only a later layer colors in the legend', () => {
    const { legend } = withSecond({ mark: 'point', encoding: { color: n('team') } });
    if (!('entries' in legend)) throw new Error('expected a categorical legend');
    expect(legend.entries.map(({ label }) => label)).toEqual(['A', 'B']);
  });

  it('moves an annotation label off the marks of a later layer', () => {
    const annotations = [{ type: 'text', x: 5, y: 30, text: 'Reform' }];
    const place = (row: object) => {
      const data = [{ region: 'South', ...row }];
      const south = panel(withSecond({ mark: 'point', data }, { annotations }), 'South');
      const [{ cx, cy, r }] = points(south.marks);
      return { box: south.annotations![0].label!.bounds!, area: south.area, cx, cy, r };
    };
    const { box, area } = place({ x: 0, v: 40 });
    const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Put the later layer's point where the label was, on the x 0-10 and y 2-40 scales.
    const moved = place({
      x: ((middle.x - area.x) / area.width) * 10,
      v: 40 - ((middle.y - area.y) / area.height) * 38,
    });
    expect([moved.cx, moved.cy]).toEqual([
      expect.closeTo(middle.x, 4),
      expect.closeTo(middle.y, 4),
    ]);
    const clear =
      moved.box.x >= moved.cx + moved.r ||
      moved.box.x + moved.box.width <= moved.cx - moved.r ||
      moved.box.y >= moved.cy + moved.r ||
      moved.box.y + moved.box.height <= moved.cy - moved.r;
    expect(clear).toBe(true);
  });
});

describe('what a reader can reach in the later layers', () => {
  it("lists a later layer's own tooltip fields", () => {
    const layout = withSecond({
      mark: 'point',
      encoding: { tooltip: [{ field: 'team', title: 'Team' }] },
    });
    const fields = [1, 2, 4, 5].map((index) =>
      layout.tooltipDescriptors
        .get(`point-${index}`)!
        .fields.map(({ label, value }) => [label, value]),
    );
    expect(fields).toEqual([[['Team', 'A']], [['Team', 'B']], [['Team', 'A']], [['Team', 'B']]]);
    const line = lines(layout.marks)[0].dataPoints![0].tooltip!;
    expect(line.fields.map(({ label }) => label)).not.toContain('Team');
  });

  it('names the panel in the point keys of a line', () => {
    const layout = compile(lineAndPoints());
    expect(lines(layout.marks).map(({ pointKeys }) => pointKeys)).toEqual([
      ['layer:0:facet:"North":0', 'layer:0:facet:"North":10'],
      ['layer:0:facet:"South":0', 'layer:0:facet:"South":10'],
    ]);
  });

  it('adds no panel column to the table when color already shows the facet', () => {
    const encoding = { x: q('x'), y: q('v'), color: n('region'), facet: n('region') };
    expect(compile(lineAndPoints({ encoding })).a11y.dataTableFallback).toEqual([
      ['x', 'v', 'region'],
      ...ROWS.map(({ region, x, v }) => [x, v, region]),
    ]);
  });

  it.each([
    ['shared', undefined],
    ['independent', { scale: { y: 'independent' } }],
  ])('reports values outside the %s domain a later layer sets', (_name, resolve) => {
    const reports: DesignDiagnostic[] = [];
    const y = { ...q('v'), scale: { domain: [0, 30] } };
    compile(
      lineAndPoints({
        layer: [{ mark: 'line' }, { mark: 'point', encoding: { y } }],
        ...(resolve && { resolve }),
      }),
      { onDiagnostic: (report: DesignDiagnostic) => reports.push(report) },
    );
    expect(reports.filter(({ code }) => code === 'data.outside-domain')).toEqual([
      expect.objectContaining({ path: '/layer/1/encoding/y/scale' }),
    ]);
  });
});
