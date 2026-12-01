import { resolveTheme, SEQUENTIAL_PALETTES } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import { prepareChartSpec } from '../prepare';
import { THEME_SCHEME } from '../spec-sugar';
import { resolveThemeScheme } from '../theme-scheme';

describe('themed scheme names', () => {
  it('keeps scheme metadata when the chart is normalized', () => {
    const spec = {
      mark: 'bar',
      data: [{ x: 'a', y: 2 }],
      encoding: {
        x: { field: 'x', type: 'nominal' },
        y: { field: 'y', type: 'quantitative' },
        color: { field: 'y', type: 'quantitative', scale: { scheme: 'blues', reverse: true } },
      },
    };
    const { chartSpec } = prepareChartSpec(spec, { width: 600, height: 400 });
    const color = chartSpec.encoding.color;
    if (!color || !('field' in color) || !color.scale) throw new Error('color scale missing');
    expect(Reflect.get(color.scale, THEME_SCHEME)).toEqual({ name: 'blues', reverse: true });
  });
  it('uses a nonempty canonical theme ramp for aliases and falls back on empty ramps', () => {
    const theme = resolveTheme({ colors: { sequential: { blue: [], green: ['#123', '#abc'] } } });
    expect(resolveThemeScheme('BLUES', theme)).toEqual(SEQUENTIAL_PALETTES.blue);
    expect(resolveThemeScheme('GrEeNs', theme)).toEqual(['#123', '#abc']);
    expect(resolveThemeScheme('not-a-scheme', theme)).toBeUndefined();
  });
  it('reads the palette family belonging to the named built-in scheme', () => {
    const theme = resolveTheme({
      colors: {
        sequential: { redBlue: ['#aaa', '#bbb'] },
        diverging: { redBlue: ['#123', '#456'] },
      },
    });
    expect(resolveThemeScheme('redBlue', theme)).toEqual(['#123', '#456']);
  });
});
