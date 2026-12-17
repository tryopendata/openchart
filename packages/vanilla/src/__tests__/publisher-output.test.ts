import type { ChartSpec, TableSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { adaptTheme, resolveTheme } from '@opendata-ai/openchart-core';
import { HOST_ROLES } from '@opendata-ai/openchart-core/internal';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { createChart } from '../mount';
import { createTable } from '../table-mount';
import { clearThemeProperties, stampThemeProperties } from '../theme-tokens';

it.each([
  'chart',
  'table',
] as const)('keeps the public cascade intact and replaces effective %s roles', (kind) => {
  const el = document.createElement('div');
  if (kind === 'chart') el.classList.add('oc-root');
  const setup = kind;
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

describe('live chart and table scopes', () => {
  /** Authored spacing, headings and endpoint roles, layered over a publisher scope. */
  const authored: ThemeConfig = {
    spacing: { chromeGap: 5, endpointEntryGap: 9 },
    fonts: { sizes: { small: 11 } },
    chrome: { subtitle: { fontSize: 17 }, eyebrow: { fontWeight: 600 } },
    colors: { text: '#203040' },
  };
  const chrome = { title: 'Rail passengers', subtitle: 'Both towns', source: 'Rail board' };
  const bars: ChartSpec = {
    mark: 'bar',
    animation: false,
    chrome,
    theme: authored,
    data: [
      { town: 'Brookton', count: 5 },
      { town: 'Milton', count: 9 },
    ],
    encoding: {
      x: { field: 'town', type: 'nominal' },
      y: { field: 'count', type: 'quantitative' },
    },
  };
  const rows: TableSpec = {
    type: 'table',
    animation: false,
    chrome,
    theme: authored,
    columns: [{ key: 'town', label: 'Town' }],
    data: [{ town: 'Brookton' }],
  };

  /** Each custom property on an element whose name starts with `prefix`. */
  function declarations(el: HTMLElement, prefix: string) {
    const found: Record<string, [string, string]> = {};
    for (let i = 0; i < el.style.length; i++) {
      const name = el.style.item(i);
      if (name.startsWith(prefix))
        found[name] = [el.style.getPropertyValue(name), el.style.getPropertyPriority(name)];
    }
    return found;
  }

  /** Public role inputs on an element, leaving out renderer outputs such as table chrome. */
  const publisherRoles = (el: HTMLElement) =>
    Object.fromEntries(
      Object.entries(declarations(el, '--oc-')).filter(([name]) => name in HOST_ROLES),
    );

  /** The private values the renderer's CSS reads, in px or weight. */
  const effective = (el: HTMLElement) =>
    Object.fromEntries(
      [
        'title-size',
        'subtitle-size',
        'source-size',
        'eyebrow-weight',
        'endpoint-entry-gap',
        'endpoint-value-gap',
        'endpoint-column-gap',
        'space-2',
        'space-4',
        'text',
      ].map((role) => [role, el.style.getPropertyValue(`--_oc-${role}`)]),
    );
  const mounted = {
    'title-size': '30px',
    'subtitle-size': '17px',
    'source-size': '11px',
    'eyebrow-weight': '600',
    'endpoint-entry-gap': '9px',
    'endpoint-value-gap': '4px',
    'endpoint-column-gap': '24px',
    'space-2': '10px',
    'space-4': '20px',
    text: '#203040',
  };

  afterEach(() => document.body.replaceChildren());

  it.each([
    'chart',
    'table',
  ] as const)('keeps publisher declarations through a %s restyle, refresh and teardown', (kind) => {
    const host = createContainer(680, 420);
    host.style.setProperty('--oc-title-size', '30px');
    host.style.setProperty('--oc-endpoint-column-gap', '24px', 'important');
    const mount =
      kind === 'chart'
        ? createChart(host, bars, { autoResize: false })
        : createTable(host, rows, { autoResize: false });
    const scope = () =>
      kind === 'chart' ? host : host.querySelector<HTMLElement>('.oc-table-wrapper')!;
    const publisher = (title: string) => ({
      '--oc-title-size': [title, ''],
      '--oc-endpoint-column-gap': ['24px', 'important'],
    });
    try {
      // The publisher fills roles the spec leaves open; the spec wins where it speaks.
      expect(effective(scope())).toEqual(mounted);
      expect(declarations(host, '--oc-')).toEqual(publisher('30px'));
      expect(publisherRoles(scope())).toEqual(kind === 'chart' ? publisher('30px') : {});

      // A mount option outranks both, without writing over the publisher's inputs.
      mount.setTheme({
        theme: {
          chrome: { title: { fontSize: 36 } },
          spacing: { chromeGap: 3, endpointColumnGap: 20 },
        },
      });
      expect(effective(scope())).toEqual({
        ...mounted,
        'title-size': '36px',
        'endpoint-column-gap': '20px',
        'space-2': '6px',
      });
      expect(declarations(host, '--oc-')).toEqual(publisher('30px'));
      expect(publisherRoles(scope())).toEqual(kind === 'chart' ? publisher('30px') : {});

      // Clearing the option hands those roles back to the publisher.
      mount.setTheme({});
      expect(effective(scope())).toEqual(mounted);

      // A later publisher change reaches the same private role.
      host.style.setProperty('--oc-title-size', '28px');
      mount.refreshTheme();
      expect(effective(scope())).toEqual({ ...mounted, 'title-size': '28px' });
    } finally {
      mount.destroy();
    }
    expect(declarations(host, '--_oc-')).toEqual({});
    expect(declarations(host, '--oc-')).toEqual(publisher('28px'));
  });
});
