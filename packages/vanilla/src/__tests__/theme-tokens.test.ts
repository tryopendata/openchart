import type { GeoMapSpec, ThemeConfig, TileMapSpec } from '@opendata-ai/openchart-core';
import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { describe, expect, it } from 'vitest';
import {
  boxFeature,
  collection,
  STATES,
} from '../../../engine/src/geo/__tests__/fixtures/geojson-regions';
import { renderStaticSVG } from '../static';
import { stampThemeProperties } from '../theme-tokens';

describe('authored CSS theme tokens', () => {
  it('leaves unauthored tokens available to host CSS, including border radius', () => {
    const el = document.createElement('div');
    stampThemeProperties(el, resolveTheme());
    expect(el.style.getPropertyValue('--oc-border-radius')).toBe('');
    expect(el.style.getPropertyValue('--oc-text')).toBe('');
    expect(el.style.getPropertyValue('--oc-font-family')).toBe('');
  });
  it('stamps authored leaves and their derived values, then restores host inline overrides', () => {
    const el = document.createElement('div');
    el.style.setProperty('--oc-border-radius', '20px');
    stampThemeProperties(
      el,
      resolveTheme({
        borderRadius: 2,
        fonts: { sizes: { title: 31 } },
        colors: { background: '#faf8f5' },
      }),
    );
    expect(el.style.getPropertyValue('--oc-border-radius')).toBe('20px');
    expect(el.style.getPropertyValue('--_oc-border-radius')).toBe('2px');
    expect(el.style.getPropertyValue('--_oc-title-size')).toBe('31px');
    expect(el.style.getPropertyValue('--_oc-bg')).toBe('#faf8f5');
    expect(el.style.getPropertyValue('--_oc-annotation-plate')).toBe('#faf8f5');
    expect(el.style.getPropertyValue('--_oc-border')).not.toBe('');
    expect(el.style.getPropertyValue('--oc-source-size')).toBe('');
    stampThemeProperties(el, adaptTheme(resolveTheme()));
    expect(el.style.getPropertyValue('--oc-border-radius')).toBe('20px');
    expect(el.style.getPropertyValue('--oc-bg')).toBe('');
    expect(el.style.getPropertyValue('--_oc-bg')).toBe('#09090b');
    expect(el.style.getPropertyValue('--_oc-title-size')).toBe('26px');
    expect(el.style.getPropertyValue('--oc-title-size')).toBe('');
    expect(el.classList.contains('oc-dark')).toBe(true);
  });
});

it('stamps authored endpoint and map controls while preserving unauthored host tokens', () => {
  const el = document.createElement('div');
  el.style.setProperty('--oc-endpoint-entry-gap', '11px');
  const theme = resolveTheme({
    fonts: { sizes: { endpointLabel: 15, endpointValue: 14 } },
    spacing: { endpointEntryGap: 8, endpointValueGap: 5, endpointColumnGap: 22 },
    colors: {
      mapNoDataHatch: { light: '#808080', dark: '#aaaaaa' },
      gridlineZero: { light: '#333333', dark: '#cccccc' },
    },
  });
  stampThemeProperties(el, theme);
  expect(el.style.getPropertyValue('--_oc-endpoint-label-size')).toBe('15px');
  expect(el.style.getPropertyValue('--_oc-endpoint-value-size')).toBe('14px');
  expect(el.style.getPropertyValue('--_oc-endpoint-entry-gap')).toBe('8px');
  expect(el.style.getPropertyValue('--_oc-map-no-data-hatch')).toBe('#808080');
  expect(el.style.getPropertyValue('--_oc-gridline-zero')).toBe('#333333');
  expect(el.style.getPropertyValue('--oc-map-no-data-fill')).toBe('');
  stampThemeProperties(el, adaptTheme(theme));
  expect(el.style.getPropertyValue('--_oc-map-no-data-hatch')).toBe('#aaaaaa');
  expect(el.style.getPropertyValue('--_oc-gridline-zero')).toBe('#cccccc');
  stampThemeProperties(el, resolveTheme());
  expect(el.style.getPropertyValue('--oc-endpoint-entry-gap')).toBe('11px');
  expect(el.style.getPropertyValue('--oc-map-no-data-hatch')).toBe('');
  expect(el.style.getPropertyValue('--oc-gridline-zero')).toBe('');
  expect(el.style.getPropertyValue('--_oc-gridline-zero')).toBe(resolveTheme().colors.gridlineZero);
});

describe('standalone map markup', () => {
  /** Authored spacing, headings, endpoint and text roles. */
  const authored: ThemeConfig = {
    spacing: { chromeGap: 5, endpointEntryGap: 9 },
    fonts: { sizes: { small: 11 } },
    chrome: { subtitle: { fontSize: 17 }, eyebrow: { fontWeight: 600 } },
    colors: { text: '#203040' },
  };
  const chrome = { title: 'Jobless rate', subtitle: 'By state', source: 'BLS' };
  const tile = {
    type: 'tilemap',
    animation: false,
    chrome,
    data: { CA: 5.4, TX: 4.1, NY: 4.5 },
  } as TileMapSpec;
  const map = {
    type: 'map',
    animation: false,
    chrome,
    geo: {
      features: collection(...STATES.map((box) => boxFeature(box, true))),
      projection: 'mercator',
    },
    data: STATES.map(({ id }, index) => ({ id, value: (index + 1) * 10 })),
    encoding: {
      key: { field: 'id', type: 'nominal' },
      color: { field: 'value', type: 'quantitative' },
    },
  } as GeoMapSpec;

  /** The root's declarations and the heading sizes a reader of the file sees. */
  function read(svg: string) {
    const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
    const size = (role: string) =>
      root
        .querySelector(`.oc-${role}`)!
        .getAttribute('style')!
        .match(/font-size: ([\d.]+px)/)![1];
    return {
      declarations: (root.getAttribute('style') ?? '')
        .split(';')
        .map((declaration) => declaration.trim())
        .filter(Boolean),
      headings: [size('title'), size('subtitle'), size('source')],
    };
  }

  it.each([
    ['tile map', tile],
    ['map', map],
  ] as const)('writes only authored public roles on a %s, above the publisher defaults', (_, spec) => {
    const hostTheme = { '--oc-title-size': 30, '--oc-endpoint-column-gap': 24 };
    expect(read(renderStaticSVG(spec, { hostTheme }))).toEqual({
      declarations: [],
      headings: ['30px', '15px', '12px'],
    });
    expect(read(renderStaticSVG({ ...spec, theme: authored }, { hostTheme }))).toEqual({
      declarations: [
        '--oc-subtitle-size: 17px',
        '--oc-source-size: 11px',
        '--oc-endpoint-entry-gap: 9px',
        '--oc-eyebrow-weight: 600',
        '--oc-text: #203040',
        '--oc-text-secondary: #3f3f46',
        '--oc-text-faint: #d4d4d8',
        '--oc-border: rgba(0, 0, 0, 0.08)',
        '--oc-gray-100: #f0f0f0',
        '--oc-gray-200: #e1e1e2',
        '--oc-gray-300: #c9c9c9',
        '--oc-gray-400: #9d9d9d',
        '--oc-gray-600: #787879',
        '--oc-gray-800: #474748',
        '--oc-space-2: 10px',
        '--oc-annotation-marker-fill: #ffffff',
        '--oc-annotation-plate: #ffffff',
      ],
      headings: ['30px', '17px', '11px'],
    });
  });
});
