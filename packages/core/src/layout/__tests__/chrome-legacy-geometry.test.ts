/** Legacy chrome geometry stays identical after the theme chrome features. */
import { expect, it } from 'vitest';
import { broadsheet } from '../../theme/presets';
import { resolveTheme } from '../../theme/resolve';
import type { MeasureTextFn } from '../../types/layout';
import { computeChrome } from '../chrome';
import legacyResults from './__fixtures__/chrome-legacy-results.json';
import { legacyFixtures } from './chrome-legacy-geometry.test-support';

const body = resolveTheme();

it('preserves legacy chrome geometry with the broadsheet headline following its text ink', () => {
  const results = legacyFixtures.map((f) => {
    const theme = f.theme === 'default' ? body : resolveTheme(broadsheet);
    const fixtureTheme = f.theme === 'broadsheet-no-rule' ? { ...theme, rule: null } : theme;
    const measurer: MeasureTextFn | undefined = f.measure
      ? (text, fontSize) => ({
          width: text.length * fontSize * (f.measure === 'wide' ? 10 : 0.1),
          height: fontSize * 1.2,
        })
      : undefined;
    return computeChrome(
      f.chrome,
      fixtureTheme,
      f.width,
      measurer,
      f.mode ?? 'full',
      f.padding,
      f.watermark ?? true,
      f.legendHeight,
      f.cramped,
    );
  });
  expect(results).toEqual(legacyResults);
});
