/** Legacy chrome geometry stays identical after the theme chrome features. */
import { expect, it } from 'vitest';
import { adaptTheme } from '../../theme/dark-mode';
import { broadsheet } from '../../theme/presets';
import { resolveTheme } from '../../theme/resolve';
import type { MeasureTextFn } from '../../types/layout';
import { computeChrome } from '../chrome';
import legacyResults from './__fixtures__/chrome-legacy-results.json';
import { legacyFixtures } from './chrome-legacy-geometry.test-support';

const body = resolveTheme();

// The v9 defaults the legacy geometry was recorded with, set explicitly.
const v9Typography = resolveTheme({
  fonts: { family: body.fonts.family, sizes: { subtitle: 14, axisTick: 12 } },
  chrome: { title: { fontWeight: 600 } },
});

it('preserves legacy chrome geometry with the broadsheet headline following its text ink', () => {
  const results = legacyFixtures.map((f) => {
    const theme = f.theme === 'default' ? v9Typography : resolveTheme(broadsheet);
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

it('lays out the promoted default chrome and grows only by the larger subtitle line', () => {
  const chrome = { eyebrow: 'Kicker', title: 'Title', subtitle: 'Sub', source: 'BLS' };
  const promoted = computeChrome(chrome, body, 680);
  const legacy = computeChrome(chrome, v9Typography, 680);
  const pick = (layout: typeof promoted) =>
    (['eyebrow', 'title', 'subtitle', 'source'] as const).map((key) => {
      const { fontFamily, fontSize, fontWeight, fill } = layout[key]!.style;
      return { key, y: layout[key]!.y, fontFamily, fontSize, fontWeight, fill };
    });
  expect(pick(promoted)).toEqual([
    {
      key: 'eyebrow',
      y: 20,
      fontFamily: body.fonts.family,
      fontSize: 11,
      fontWeight: 500,
      fill: '#0e7490',
    },
    {
      key: 'title',
      y: 41.4,
      fontFamily: `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${body.fonts.family}`,
      fontSize: 26,
      fontWeight: 700,
      fill: '#09090b',
    },
    {
      key: 'subtitle',
      y: 77.3,
      fontFamily: body.fonts.family,
      fontSize: 15,
      fontWeight: 400,
      fill: '#71717a',
    },
    {
      key: 'source',
      y: 12,
      fontFamily: body.fonts.family,
      fontSize: 12,
      fontWeight: 400,
      fill: '#71717a',
    },
  ]);
  expect(promoted.topHeight).toBe(95.05);
  expect(promoted.topHeight - legacy.topHeight).toBeCloseTo(15 * 1.45 - 14 * 1.45, 6);
  expect(promoted.bottomHeight).toBe(legacy.bottomHeight);
  expect(computeChrome(chrome, adaptTheme(body), 680).eyebrow!.style.fill).toBe('#06b6d4');
});
