import { CATEGORICAL_PALETTE, estimateTextWidth, type RaceSpec } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { worldGdpRace } from '../../../../../examples/src/data/world-gdp-race';
import { layoutRace, prepareRace, raceFrameAt, raceGeometryAt } from '../../index';

const longName = 'Federative Republic of Brazil and neighbouring regions';
const spec = {
  type: 'race',
  mark: 'bar',
  data: [
    { year: 2023, country: 'BR', gdp: 12, name: longName },
    { year: 2024, country: 'BR', gdp: 8, name: longName },
    { year: 2025, country: 'BR', gdp: 16, name: longName },
    { year: 2023, country: 'PT', gdp: 3, name: 'Portugal' },
    { year: 2024, country: 'PT', gdp: 11, name: 'Portugal' },
    { year: 2025, country: 'PT', gdp: 10, name: 'Portugal' },
  ],
  encoding: {
    time: { field: 'year', type: 'temporal' },
    key: { field: 'country' },
    value: { field: 'gdp' },
    label: { field: 'name' },
  },
  labels: { format: '.1f' },
  race: { top: 2, rescale: 'frame', swap: 0 },
} satisfies RaceSpec;

const size = { width: 360, height: 500 };
const singleKey = {
  ...spec,
  data: [
    { year: 2023, country: 'BR', gdp: 1, name: 'Brazil' },
    { year: 2024, country: 'BR', gdp: 2, name: 'Brazil' },
  ],
  race: { ...spec.race, top: 1 },
} satisfies RaceSpec;

describe('race frames and geometry', () => {
  it('returns deterministic frames and geometry with the same order, values, and period', () => {
    const model = prepareRace({ ...spec, mark: 'line' }, {});
    const layout = layoutRace(model, { ...size, mark: { type: 'bar' } });
    const frame = raceFrameAt(model, 1.25);
    const geometry = raceGeometryAt(model, layout, 1.25);
    if (layout.mark !== 'bar' || geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    expect(frame).toMatchObject({
      t: 1.25,
      period: { index: 1, value: 2024, label: '2024' },
      items: [
        { key: 'PT', value: 10.75, valueLabel: '10.8' },
        { key: 'BR', value: 10, valueLabel: '10.0' },
      ],
      domain: [0, 10.75],
    });
    expect(geometry.rows.map(({ key, value }) => [key, value.text])).toEqual([
      ['PT', '10.8'],
      ['BR', '10.0'],
    ]);
    expect(geometry.rows[0].bar.width).toBeCloseTo(layout.static.plot.width);
    expect(geometry.rows[1].bar.width).toBeCloseTo(layout.static.plot.width * (10 / 10.75));
    expect(geometry.period).toEqual({
      ...layout.static.period,
      text: '2024',
    });
    // Ticks over the frame domain [0, 10.75], formatted like the value labels.
    expect(geometry.ticks.map(({ value, label }) => [value, label])).toEqual([
      [0, '0.0'],
      [5, '5.0'],
      [10, '10.0'],
    ]);

    expect(raceFrameAt(model, 2)).toMatchObject({
      t: 2,
      period: { index: 2, value: 2025, label: '2025' },
      items: [
        { key: 'BR', value: 16 },
        { key: 'PT', value: 10 },
      ],
    });
    const last = raceGeometryAt(model, layout, 2);
    if (last.mark !== 'bar') throw new Error('Expected bar geometry after seeking');
    expect(last.rows.map(({ key, value }) => [key, value.text])).toEqual([
      ['BR', '16.0'],
      ['PT', '10.0'],
    ]);
    expect(last.period?.text).toBe('2025');
    expect(raceFrameAt(model, 1.25)).toEqual(frame);
    expect(raceGeometryAt(model, layout, 1.25)).toEqual(geometry);
  });

  it('fits a long period against the plot without shrinking below body text', () => {
    const model = prepareRace({ ...spec, race: { ...spec.race, period: { format: '%B %Y' } } }, {});
    const layout = layoutRace(model, { width: 360, height: 520 });
    const geometry = raceGeometryAt(model, layout, 2);
    if (layout.mark !== 'bar' || geometry.mark !== 'bar' || !geometry.period)
      throw new Error('Expected a bar period label');
    const { plot } = layout.static;
    const { period } = geometry;
    expect(period.text).toBe('January 2025');
    expect(period.x).toBe(plot.x + plot.width);
    expect(period.y).toBe(plot.y + plot.height);
    expect(period.fontSize).toBeGreaterThanOrEqual(layout.theme.fonts.sizes.body);
    expect(estimateTextWidth(period.text, period.fontSize, 600)).toBeLessThanOrEqual(plot.width);
  });

  it.each([
    330, 360, 680,
  ])('keeps the year clear and a readable scale throughout a %ipx race', (width) => {
    const model = prepareRace(
      {
        type: 'race',
        mark: 'bar',
        data: worldGdpRace.map((row) => ({ ...row, gdp: row.gdp * 1e9 })),
        encoding: {
          time: { field: 'year', type: 'quantitative', format: 'd' },
          key: { field: 'country' },
          value: { field: 'gdp', format: '$.3~s' },
        },
      },
      {},
    );
    // Proportional figures, including a wider 2024 than the all-zero placeholder.
    const measureText = (text: string, size: number, weight?: number) => ({
      width:
        weight === 600
          ? [...text].reduce((width, digit) => width + size * (digit === '0' ? 0.5 : 0.65), 2)
          : text.length * size * 0.55,
      height: size,
    });
    for (const axisTick of [12, 14]) {
      const layout = layoutRace(model, {
        width,
        height: 420,
        measureText,
        theme: { fonts: { sizes: { axisTick } } },
      });
      if (layout.mark !== 'bar') throw new Error('Expected a bar layout');
      for (let t = 0; t <= 44; t += 0.25) {
        const geometry = raceGeometryAt(model, layout, t);
        if (geometry.mark !== 'bar' || !geometry.period) throw new Error('Expected a visible year');
        const { period } = geometry;
        expect(period.text).toBe(String(1980 + Math.floor(t)));
        expect(period.fontSize).toBeGreaterThanOrEqual(16);
        const yearWidth = measureText(period.text, period.fontSize, 600).width;
        expect(yearWidth).toBeLessThanOrEqual(layout.static.plot.width * 0.4);
        const body = layout.theme.fonts.sizes.body;
        for (const { value } of geometry.rows) {
          if (value.y + body / 2 < period.y - period.fontSize) continue;
          expect(value.x + measureText(value.text, body).width + 4).toBeLessThanOrEqual(
            period.x - yearWidth,
          );
        }
        const labels = geometry.ticks.filter((tick) => tick.label);
        expect(labels[0].label).toBe('$0');
        expect(labels.some((tick) => tick.value > 0)).toBe(true);
        let right = layout.area.x;
        for (const tick of labels) {
          const half = measureText(tick.label, axisTick).width / 2;
          expect(tick.position - half).toBeGreaterThanOrEqual(right);
          right = tick.position + half + 4;
        }
        expect(right - 4).toBeLessThanOrEqual(layout.area.x + layout.area.width);
      }
    }
  });

  it.each([
    [-20, 0],
    [30, 2],
  ])('clamps %i to %i in both entry points', (outside, endpoint) => {
    const model = prepareRace(spec, {});
    const layout = layoutRace(model, size);
    const frame = raceFrameAt(model, outside);

    expect(frame.t).toBe(endpoint);
    expect(frame).toEqual(raceFrameAt(model, endpoint));
    expect(raceGeometryAt(model, layout, outside)).toEqual(raceGeometryAt(model, layout, endpoint));
  });

  it.each([NaN, Infinity, -Infinity])('rejects a non-finite frame time of %s', (t) => {
    const model = prepareRace(spec, {});
    const layout = layoutRace(model, size);

    expect(() => raceFrameAt(model, t)).toThrow(RangeError);
    expect(() => raceGeometryAt(model, layout, t)).toThrow(RangeError);
  });

  it('uses layout colors and truncated names while frames keep their full labels', () => {
    const model = prepareRace(spec, {});
    const layout = layoutRace(model, {
      ...size,
      darkMode: true,
      theme: {
        colors: {
          categorical: [
            { light: '#123456', dark: '#abcdef' },
            { light: '#345678', dark: '#987654' },
          ],
        },
      },
    });
    const dark = raceGeometryAt(model, layout, 1);
    const light = raceFrameAt(model, 1);
    if (dark.mark !== 'bar') throw new Error('Expected bar geometry');

    expect(layout.colors).toEqual(['#abcdef', '#987654']);
    expect(dark.rows.map(({ key, color, name }) => [key, color, name.text])).toEqual([
      ['PT', '#987654', layout.labels[1]],
      ['BR', '#abcdef', layout.labels[0]],
    ]);
    expect(dark.rows[1].name.text).toMatch(/…$/);
    expect(light.items.map(({ key, color, label }) => [key, color, label])).toEqual([
      ['PT', CATEGORICAL_PALETTE[1], 'Portugal'],
      ['BR', CATEGORICAL_PALETTE[0], longName],
    ]);
  });

  it('uses the spec palette in standalone frames', () => {
    const model = prepareRace(
      {
        ...spec,
        theme: { colors: { categorical: [{ light: '#123456', dark: '#abcdef' }, '#345678'] } },
      },
      {},
    );
    const layout = layoutRace(model, size);
    const geometry = raceGeometryAt(model, layout, 0);
    if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    expect(raceFrameAt(model, 0).items.map(({ color }) => color)).toEqual(['#123456', '#345678']);
    expect(geometry.rows.map(({ color }) => color)).toEqual(['#123456', '#345678']);
  });

  it('keeps the prepared frame colors when the input palette changes', () => {
    const categorical = ['#123456', '#345678'];
    const model = prepareRace({ ...spec, theme: { colors: { categorical } } }, {});
    categorical[0] = '#abcdef';

    expect(raceFrameAt(model, 0).items.map(({ color }) => color)).toEqual(['#123456', '#345678']);
  });

  it('keeps a fading leader within the plot at an integer period', () => {
    const data = [2023, 2024, 2025, 2026]
      .map((year) => ({
        year,
        country: 'A',
        gdp: 1,
        name: 'A',
      }))
      .concat([2024, 2025, 2026].map((year) => ({ year, country: 'B', gdp: 10, name: 'B' })));
    const model = prepareRace({ ...spec, data, race: { top: 1, step: 1000, swap: 1000 } }, {});
    const layout = layoutRace(model, size);
    const geometry = raceGeometryAt(model, layout, 2);
    if (layout.mark !== 'bar' || geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    const leader = geometry.rows[0];
    expect(leader.key).toBe('B');
    expect(leader.opacity).toBeLessThan(1);
    expect(raceFrameAt(model, 2).domain).toEqual([0, 10]);
    expect(leader.bar.x + leader.bar.width).toBeCloseTo(
      layout.static.plot.x + layout.static.plot.width,
    );
  });

  it('reserves room for the wider interpolated value at 360px', () => {
    const model = prepareRace({ ...singleKey, labels: undefined }, {});
    const layout = layoutRace(model, size);
    const geometry = raceGeometryAt(model, layout, 0.5);
    if (layout.mark !== 'bar' || geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    const { bar, value } = geometry.rows[0];
    const width = estimateTextWidth(value.text, layout.theme.fonts.sizes.body);
    expect(value.text).toBe('1.50');
    expect(value.x).toBeGreaterThan(bar.x + bar.width);
    expect(value.x + width).toBeLessThanOrEqual(layout.static.clip.x + layout.static.clip.width);
  });

  it('preserves 40% of the plot and fits long signed value labels in the clip', () => {
    const data = [{ ...singleKey.data[0], gdp: -1 }, singleKey.data[1]];
    const model = prepareRace({ ...singleKey, data, labels: { format: '025.3f' } }, {});
    const layout = layoutRace(model, size);
    if (layout.mark !== 'bar') throw new Error('Expected a bar layout');

    expect(layout.static.plot.width).toBeGreaterThanOrEqual(layout.area.width * 0.4);
    // Zero-padded to 25 characters, with the typographic minus on the negative value.
    for (const [t, negative, text] of [
      [0, true, '−00000000000000000001.000'],
      [1, false, '000000000000000000002.000'],
    ] as const) {
      const geometry = raceGeometryAt(model, layout, t);
      if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');
      const { name, value } = geometry.rows[0];
      expect(value.text).toBe(text);
      const width = estimateTextWidth(value.text, layout.theme.fonts.sizes.body);
      const left = negative ? value.x - width : value.x;
      const right = negative ? value.x : value.x + width;
      expect(left).toBeGreaterThanOrEqual(name.x + 8 - 1e-9);
      expect(right).toBeLessThanOrEqual(layout.static.clip.x + layout.static.clip.width + 1e-9);
    }
  });

  it('fits wide formatted tick labels at 360px with 14px ticks', () => {
    const data = [{ ...singleKey.data[0], gdp: -1 }, singleKey.data[1]];
    const model = prepareRace({ ...singleKey, data, labels: { format: '025.3f' } }, {});
    const layout = layoutRace(model, { ...size, theme: { fonts: { sizes: { axisTick: 14 } } } });
    const geometry = raceGeometryAt(model, layout, 0);
    if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    expect(geometry.ticks.some(({ value, label }) => value === 0 && label !== '')).toBe(true);
    let previousRight = layout.area.x;
    for (const tick of geometry.ticks.filter(({ label }) => label)) {
      const halfWidth = estimateTextWidth(tick.label, 14) / 2;
      expect(tick.position - halfWidth).toBeGreaterThanOrEqual(previousRight - 1e-9);
      previousRight = tick.position + halfWidth;
    }
    expect(previousRight).toBeLessThanOrEqual(layout.area.x + layout.area.width + 1e-9);
  });

  it('places the integer-period leader at the frame-rescaled right edge', () => {
    const model = prepareRace(spec, {});
    const layout = layoutRace(model, size);
    const geometry = raceGeometryAt(model, layout, 1);
    if (layout.mark !== 'bar' || geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    const { plot, nameX } = layout.static;
    const leader = geometry.rows[0];
    expect(leader.key).toBe('PT');
    expect(leader.bar.x).toBe(plot.x);
    expect(leader.bar.x + leader.bar.width).toBeCloseTo(plot.x + plot.width);
    expect(geometry.rows.map(({ name }) => name.x)).toEqual([nameX, nameX]);
    expect(nameX).toBeLessThan(plot.x);
    expect(geometry.period).toMatchObject({ x: plot.x + plot.width, y: plot.y + plot.height });
  });

  it('shows the top sum, excludes a fading row, and keeps the hidden period available to frames', () => {
    const model = prepareRace(
      {
        ...spec,
        race: { ...spec.race, top: 1, swap: 1000, duration: 2000, summary: 'sum', period: false },
      },
      {},
    );
    const layout = layoutRace(model, size);
    const frame = raceFrameAt(model, 0.8);
    const geometry = raceGeometryAt(model, layout, 0.8);
    if (geometry.mark !== 'bar') throw new Error('Expected bar geometry');

    expect(frame.items.map(({ key, rank, value }) => ({ key, rank, value }))).toEqual([
      { key: 'PT', rank: 0, value: 9.4 },
      { key: 'BR', rank: 1, value: 8.8 },
    ]);
    expect(frame.period.label).toBe('2023');
    expect(frame.summary).toEqual({ value: 9.4, label: '9.4' });
    expect(geometry.period).toBeNull();
    expect(geometry.summary?.text).toBe('9.4');
  });
});
