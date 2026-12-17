import type {
  AreaMark,
  ChartSpec,
  CompileOptions,
  LineMark,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { compileChart } from '../../index';

const range = ['#111', '#222', '#333', '#444'];
function spec(highlight?: string[], scheme?: string): ChartSpec {
  return {
    mark: 'bar',
    data: ['A', 'B', 'C', 'D'].map((name, i) => ({ name, value: i + 1 })),
    encoding: {
      x: { field: 'name', type: 'nominal' },
      y: { field: 'value', type: 'quantitative' },
      color: {
        field: 'name',
        type: 'nominal',
        highlight,
        scale: { domain: ['A', 'B', 'C', 'D'], ...(scheme ? { scheme } : { range }) },
      },
    },
    legend: { show: true },
  };
}
function colors(input: ChartSpec, darkMode?: CompileOptions['darkMode']) {
  const layout = compileChart(input, { width: 680, height: 400, darkMode });
  const marks = layout.marks.filter((m) => m.type === 'rect');
  return {
    marks: ['A', 'B', 'C', 'D'].map((name) => marks.find((m) => m.data.name === name)?.fill),
    legend: layout.legend?.entries.map((e) => e.color),
  };
}

describe('highlight with authored colors', () => {
  it('mutes observed values missing from a partial explicit domain', () => {
    const input = spec(['B']);
    input.encoding.color = {
      field: 'name',
      type: 'nominal',
      highlight: ['B'],
      scale: { domain: ['A', 'B'], range: ['red', 'blue'] },
    };
    expect(colors(input)).toEqual({
      marks: ['#d4d4d8', 'blue', '#d4d4d8', '#d4d4d8'],
      legend: ['#d4d4d8', 'blue', '#d4d4d8', '#d4d4d8'],
    });
  });
  it('keeps domain-indexed range colors and mutes marks and swatches together', () => {
    expect(colors(spec(['B', 'D']))).toEqual({
      marks: ['#d4d4d8', '#222', '#d4d4d8', '#444'],
      legend: ['#d4d4d8', '#222', '#d4d4d8', '#444'],
    });
  });
  it('keeps scheme colors at their original domain indices', () => {
    const original = colors(spec(undefined, 'blues'));
    const expected = original.marks.map((c, i) => (i % 2 ? c : '#d4d4d8'));
    expect(colors(spec(['B', 'D'], 'blues'))).toEqual({ marks: expected, legend: expected });
  });
  it.each([
    ['off', { colors: { muted: '#eeeeee' } }, '#eeeeee'],
    ['force', undefined, '#52525b'],
    ['force', { colors: { muted: { light: '#eeeeee', dark: '#123456' } } }, '#123456'],
  ] satisfies [
    CompileOptions['darkMode'],
    ThemeConfig | undefined,
    string,
  ][])('resolves theme muted color in %s mode', (darkMode, theme, muted) => {
    expect(colors({ ...spec(['B', 'D']), theme }, darkMode).marks).toEqual([
      muted,
      '#222',
      muted,
      '#444',
    ]);
  });
  it('leaves explicit ranges unchanged without highlight', () => {
    expect(colors(spec())).toEqual({ marks: range, legend: range });
  });
  it('cycles short explicit ranges without extending them', () => {
    const input = spec(['B', 'D']);
    input.encoding.color = {
      field: 'name',
      type: 'nominal',
      highlight: ['B', 'D'],
      scale: { range: ['red', 'blue'] },
    };
    expect(colors(input)).toEqual({
      marks: ['#d4d4d8', 'blue', '#d4d4d8', 'blue'],
      legend: ['#d4d4d8', 'blue', '#d4d4d8', 'blue'],
    });
  });
  it.each(['line', 'area'] as const)('retains muted %s emphasis with a range', (mark) => {
    const input = spec(['B']);
    input.mark = mark;
    input.data = ['2023', '2024'].flatMap((date) =>
      ['A', 'B'].map((name) => ({ date, name, value: 10 })),
    );
    input.encoding.x = { field: 'date', type: 'temporal' };
    input.encoding.y = { field: 'value', type: 'quantitative', stack: 'zero' };
    const layout = compileChart(input, { width: 680, height: 400 });
    const marks = layout.marks.filter((m): m is LineMark | AreaMark => m.type === mark);
    expect(marks.map((m) => m.seriesKey)).toEqual(['A', 'B']);
    const [muted, focus] = marks;
    // B keeps its domain-indexed range color; A drops to the muted gray.
    if (mark === 'area') {
      const [mutedArea, focusArea] = [muted, focus] as AreaMark[];
      expect(mutedArea.fill).toBe('#d4d4d8');
      expect(focusArea.fill).toBe('#222');
      expect(mutedArea.fillOpacity).toBeLessThan(focusArea.fillOpacity!);
      expect(mutedArea.strokeWidth).toBe(1.5);
    } else {
      expect(muted.stroke).toBe('#d4d4d8');
      expect(focus.stroke).toBe('#222');
      expect(muted.strokeWidth).toBeLessThan(focus.strokeWidth!);
    }
  });
});
