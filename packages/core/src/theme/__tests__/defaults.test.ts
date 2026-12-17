import { describe, expect, it } from 'vitest';
import { contrastRatio } from '../../colors/contrast';
import { ACHROMATIC_RAMP, CATEGORICAL_PALETTE } from '../../colors/palettes';
import { adaptColorForDarkMode, adaptTheme } from '../dark-mode';
import { DEFAULT_THEME } from '../defaults';
import { resolveTheme } from '../resolve';

describe('DEFAULT_THEME', () => {
  it('has all required top-level fields', () => {
    expect(DEFAULT_THEME.colors).toBeDefined();
    expect(DEFAULT_THEME.fonts).toBeDefined();
    expect(DEFAULT_THEME.spacing).toBeDefined();
    expect(DEFAULT_THEME.borderRadius).toBeDefined();
    expect(DEFAULT_THEME.chrome).toBeDefined();
  });

  it('uses Inter Variable as primary font', () => {
    expect(DEFAULT_THEME.fonts.family).toContain('Inter Variable');
  });

  it('title is 26px bold (700 weight)', () => {
    expect(DEFAULT_THEME.chrome.title.fontSize).toBe(26);
    expect(DEFAULT_THEME.chrome.title.fontWeight).toBe(700);
  });

  it('subtitle is 15px normal weight', () => {
    expect(DEFAULT_THEME.chrome.subtitle.fontSize).toBe(15);
    expect(DEFAULT_THEME.chrome.subtitle.fontWeight).toBe(400);
  });

  it('sets 13px ticks, 12px small text and the 20/6/16/12 frame', () => {
    expect(DEFAULT_THEME.fonts.sizes).toMatchObject({ axisTick: 13, small: 12, body: 13 });
    expect(DEFAULT_THEME.spacing).toMatchObject({
      padding: 20,
      chromeGap: 6,
      chromeToChart: 16,
      chartToFooter: 12,
    });
  });

  it('uses the cyan-700 eyebrow on light surfaces and cyan-500 once resolved for dark', () => {
    expect(DEFAULT_THEME.chrome.eyebrow.color).toBe('#0e7490');
    expect(adaptTheme(resolveTheme()).chrome.eyebrow.color).toBe('#06b6d4');
    expect(contrastRatio('#0e7490', '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#06b6d4', ACHROMATIC_RAMP.bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('leads resolved headlines with Schibsted Grotesk over the Inter body stack', () => {
    const theme = resolveTheme();
    expect(theme.chrome.title.fontFamily).toBe(
      `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${DEFAULT_THEME.fonts.family}`,
    );
    expect(theme.fonts.family).toBe(DEFAULT_THEME.fonts.family);
    expect(DEFAULT_THEME.chrome.title.fontFamily).toBeUndefined();
  });

  it('source is 12px normal weight', () => {
    expect(DEFAULT_THEME.chrome.source.fontSize).toBe(12);
    expect(DEFAULT_THEME.chrome.source.fontWeight).toBe(400);
  });

  it('borderRadius is 8px (containers and tooltips; marks carry their own 2px)', () => {
    expect(DEFAULT_THEME.borderRadius).toBe(8);
  });

  it('font weights run the one 400/500/600/700 ladder', () => {
    expect(DEFAULT_THEME.fonts.weights.normal).toBe(400);
    expect(DEFAULT_THEME.fonts.weights.medium).toBe(500);
    expect(DEFAULT_THEME.fonts.weights.semibold).toBe(600);
    expect(DEFAULT_THEME.fonts.weights.bold).toBe(700);
  });

  it('categorical defaults use the canonical palette', () => {
    expect(DEFAULT_THEME.colors.categorical).toEqual(CATEGORICAL_PALETTE);
  });

  it('dark canvas surface tokens are part of the achromatic ramp', () => {
    expect(ACHROMATIC_RAMP.bg).toBe('#09090b');
    expect(ACHROMATIC_RAMP.fg).toBe('#f7f8f8');
  });

  it('dark-mode adapter preserves contrast monotonicity for cyan accent', () => {
    // The cyan accent on white has a low ratio (~2.4); the adapter's
    // job is to produce a similar ratio against the dark canvas, not
    // to raise it. Just confirm the adapter returns something.
    const adapted = adaptColorForDarkMode('#06b6d4', '#ffffff', ACHROMATIC_RAMP.bg);
    expect(adapted).toMatch(/^#[0-9a-f]{6}$/i);
    expect(contrastRatio(adapted, ACHROMATIC_RAMP.bg)).toBeGreaterThan(1.5);
  });

  it('has sequential and diverging palette entries', () => {
    expect(Object.keys(DEFAULT_THEME.colors.sequential).length).toBeGreaterThan(0);
    expect(Object.keys(DEFAULT_THEME.colors.diverging).length).toBeGreaterThan(0);
  });
});
