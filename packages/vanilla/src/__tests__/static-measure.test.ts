// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createFontMeasure, type StaticFont, StaticFontError } from '../static-png-entry';

const data = (name: string) =>
  readFileSync(new URL(`../__test-fixtures__/static-png/${name}`, import.meta.url));
const font = (name: string, options: Partial<StaticFont> = {}): StaticFont => ({
  family: 'Inter Fixture',
  data: data(name),
  ...options,
});

describe('createFontMeasure', () => {
  it('applies tracking once to the shaped units of the widest line', () => {
    const measure = createFontMeasure([font('InterVariable.woff2')]);
    const width = (text: string, spacing?: number) =>
      measure(text, 24, 700, undefined, 'normal', spacing).width;
    const line = 'A\u0301V 18';
    expect(width(line, 2) - width(line)).toBeCloseTo(10, 5);
    expect(width(`I\n${line}`, 2)).toBeCloseTo(width(line, 2), 5);
    expect(width(line, -1) - width(line)).toBeCloseTo(-5, 5);
    expect(width('office', 2) - width('office', 1)).toBeCloseTo(6, 5);
    expect(width(line, NaN)).toBe(width(line));
  });

  it('measures the same face identically in WOFF2, WOFF and TTF', () => {
    const measures = ['Inter-Regular.ttf', 'Inter-Regular.woff2', 'Inter-Regular.woff'].map(
      (name) => createFontMeasure([font(name)]),
    );
    const expected = measures[0]('AVATAR office café 123', 18, 400);
    expect(expected.width).toBeGreaterThan(100);
    expect(expected.height).toBeGreaterThan(18);
    for (const measure of measures.slice(1))
      expect(measure('AVATAR office café 123', 18, 400)).toEqual(expected);
  });
  it('matches committed browser advances within 1 px, including intermediate variable weights', () => {
    const baseline = JSON.parse(data('browser-metrics.json').toString()) as {
      metrics: { text: string; size: number; weight: number; width: number }[];
    };
    const measure = createFontMeasure([font('InterVariable.woff2', { weight: [100, 900] })]);
    for (const metric of baseline.metrics)
      expect(
        Math.abs(measure(metric.text, metric.size, metric.weight).width - metric.width),
        JSON.stringify(metric),
      ).toBeLessThan(1);
    expect(measure('Monthly observations', 16, 700).width).toBeGreaterThan(
      measure('Monthly observations', 16, 400).width,
    );
    const regular = createFontMeasure([font('Inter-Regular.ttf')]);
    expect(regular('Monthly observations', 32).width).toBe(
      regular('Monthly observations', 16).width * 2,
    );
  });
  it('uses the first supplied family in a CSS stack, else the first font given', () => {
    const first = font('Inter-Regular.ttf');
    const second = font('Distinctive.ttf', { family: 'Distinctive' });
    const measure = createFontMeasure([first, second]);
    const text = 'Monthly observations';
    const fallback = measure(text, 16);
    expect(measure(text, 16, 400, 'Missing, sans-serif')).toEqual(fallback);
    expect(measure(text, 16, 400, 'Missing, "DISTINCTIVE", Inter Fixture')).toEqual(
      createFontMeasure([second])(text, 16),
    );
    expect(measure(text, 16, 400, "'Inter Fixture', Distinctive")).toEqual(fallback);
    expect(measure('\u{10ffff}', 16).width).toBeGreaterThan(0);
    expect(measure('', 16).width).toBe(0);
    expect(measure('M\nMM', 16)).toEqual({
      width: measure('MM', 16).width,
      height: measure('MM', 16).height * 2,
    });
  });
  it('matches browser widths for mixed Latin/Arabic text and bidirectional numbers', () => {
    const baseline = JSON.parse(data('browser-metrics.json').toString()) as {
      mixed: { text: string; size: number; width: number }[];
    };
    const measure = createFontMeasure([font('NotoSansArabic.woff2')]);
    for (const metric of baseline.mixed)
      expect(
        Math.abs(measure(metric.text, metric.size).width - metric.width),
        metric.text,
      ).toBeLessThan(1);
  });
  it('prefers an exact face over a weight range and applies CSS weight matching', () => {
    const regular = font('Inter-Regular.ttf', { weight: 400 });
    const bold = font('Distinctive.ttf', { weight: 700 });
    const measure = createFontMeasure([font('InterVariable.woff2', { weight: [100, 900] }), bold]);
    expect(measure('Width', 16, 700)).toEqual(createFontMeasure([bold])('Width', 16, 700));
    const discrete = createFontMeasure([regular, bold]);
    expect(discrete('Width', 16, 500)).toEqual(createFontMeasure([regular])('Width', 16));
    expect(discrete('Width', 16, 600)).toEqual(createFontMeasure([bold])('Width', 16));
  });
  it('measures OTF outlines and prefers normal faces, with an italic-only fallback', () => {
    const normal = font('Inter-Regular.ttf');
    const italic = font('SourceSerif4-Regular.otf', { style: 'italic' });
    const measure = createFontMeasure([italic, normal]);
    expect(measure('Monthly observations', 16)).toEqual(
      createFontMeasure([normal])('Monthly observations', 16),
    );
    const serif = createFontMeasure([italic])('Monthly observations', 16);
    // Browser canvas, Source Serif 4 Regular at 16px, captured by capture.mjs.
    const baseline = JSON.parse(data('browser-metrics.json').toString()) as {
      otf: { width: number };
    };
    expect(Math.abs(serif.width - baseline.otf.width)).toBeLessThan(1);
    expect(serif.height).toBeGreaterThan(16);
  });
  it.each([
    { name: 'empty array', fonts: [] },
    { name: 'corrupt data', fonts: [{ family: 'Broken', data: new Uint8Array([1, 2, 3]) }] },
    { name: 'empty family', fonts: [font('Inter-Regular.ttf', { family: '' })] },
    { name: 'reversed range', fonts: [font('Inter-Regular.ttf', { weight: [900, 100] })] },
    { name: 'range on a static font', fonts: [font('Inter-Regular.ttf', { weight: [100, 900] })] },
    {
      name: 'wrong weight type',
      fonts: [font('Inter-Regular.ttf', { weight: 'bold' as unknown as number })],
    },
    { name: 'unknown style', fonts: [font('Inter-Regular.ttf', { style: 'oblique' as 'italic' })] },
    {
      name: 'missing bytes',
      fonts: [{ family: 'Missing', data: undefined as unknown as Uint8Array }],
    },
  ])('rejects invalid fonts with a typed error: $name', ({ fonts }) => {
    expect(() => createFontMeasure(fonts)).toThrow(StaticFontError);
  });
  it('names a corrupt family and preserves its cause', () => {
    try {
      createFontMeasure([{ family: 'Broken Face', data: new Uint8Array([1]) }]);
      throw new Error('accepted corrupt font');
    } catch (error) {
      expect(error).toMatchObject({
        name: 'StaticFontError',
        family: 'Broken Face',
        cause: expect.any(Error),
      });
    }
  });
  it('rejects invalid measurement input without returning NaN or zero', () => {
    const measure = createFontMeasure([font('Inter-Regular.ttf')]);
    expect(() => measure('text', NaN)).toThrow(StaticFontError);
    expect(() => measure(null as unknown as string, 16)).toThrow(StaticFontError);
  });
});
