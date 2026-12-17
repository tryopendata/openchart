import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { expect, it } from 'vitest';
import { clearThemeProperties, stampThemeProperties } from '../theme-tokens';

it.each([
  'chart',
  'table',
] as const)('keeps the public cascade intact and replaces effective %s roles', (kind) => {
  const el = document.createElement('div');
  if (kind === 'chart') el.classList.add('oc-root');
  const setup = kind === 'table' ? 'table' : undefined;
  el.style.setProperty('--oc-title-size', '23px', 'important');
  el.style.setProperty('--oc-text', '#234');
  const read = () =>
    [
      '--oc-text',
      '--oc-title-size',
      '--_oc-text',
      '--_oc-title-size',
      '--_oc-axis',
      '--_oc-bg',
    ].map((name) => [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)]);
  const input = [
    ['#234', ''],
    ['23px', 'important'],
  ];
  const custom = resolveTheme({
    chrome: { title: { fontSize: 34 } },
    colors: { text: '#123456', hairline: '#705555', background: '#fffcf4' },
  });
  stampThemeProperties(el, custom, setup);
  expect(read()).toEqual([
    ...input,
    ['#123456', ''],
    ['34px', ''],
    ['#705555', ''],
    ['#fffcf4', ''],
  ]);
  const dark = adaptTheme(resolveTheme());
  stampThemeProperties(el, dark, setup);
  expect(read()).toEqual([
    ...input,
    [dark.colors.text, ''],
    ['26px', ''],
    [dark.colors.hairline, ''],
    [dark.colors.neutral.surface, ''],
  ]);
  clearThemeProperties(el);
  expect(read()).toEqual([...input, ['', ''], ['', ''], ['', ''], ['', '']]);
});
