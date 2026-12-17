import type { ChartSpec, DesignDiagnostic, ThemeConfig } from '@opendata-ai/openchart-core';
import { expect, it, onTestFinished } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { type ChartInstance, createChart } from '../mount';
import { createMountBinding } from '../mount-binding';
import { createTable } from '../table-mount';
import { composeMountTheme } from '../theme/adapter';

const spec: ChartSpec = {
  mark: 'bar',
  data: [{ x: 'A', y: 5 }],
  encoding: { x: { field: 'x', type: 'nominal' }, y: { field: 'y', type: 'quantitative' } },
  chrome: { title: 'Morning' },
  animation: false,
  theme: { colors: { text: '#193646' } },
};

it('checks both adapter sources before composition and reports only after acceptance', () => {
  const host = createContainer(640, 420);
  const diagnostics: DesignDiagnostic[] = [];
  const warnings: string[] = [];
  const binding = createMountBinding<ChartInstance, ChartSpec>({
    create: (m) =>
      createChart(host, m.spec, {
        ...m.appearance,
        autoResize: false,
        onDiagnostic: (d) => {
          if (d.code === 'theme.invalid-override') diagnostics.push(d);
        },
        onWarn: (w) => warnings.push(w),
      }),
  });
  onTestFinished(() => binding.dispose());
  const provider = {
    fonts: { sizes: { title: 30 } },
    colors: { text: 55 },
  } as unknown as ThemeConfig;
  const component = {
    fonts: { sizes: { title: 'big' } },
    chrome: { title: { fontWeight: 800 } },
  } as unknown as ThemeConfig;
  const draft = () => ({ spec, appearance: { theme: composeMountTheme(provider, component) } });
  binding.sync({ spec });
  expect(() => binding.sync({ ...draft(), spec: { ...spec, locale: 5 } as never })).toThrow(
    '/locale',
  );
  expect(diagnostics).toEqual([]);
  binding.sync(draft());
  const read = () => {
    const title = host.querySelector<SVGElement>('.oc-title')!;
    return [title.style.fontSize, title.style.fontWeight, title.style.fill];
  };
  expect(read()).toEqual(['30px', '800', '#193646']);
  const problems = () => diagnostics.map(({ code, path, viewport }) => [code, path, viewport]);
  const expected = ['/provider/theme/colors/text', '/component/theme/fonts/sizes/title'].map(
    (path) => ['theme.invalid-override', path, { width: 640, height: 420 }],
  );
  expect(problems()).toEqual(expected);
  expect(binding.sync(draft())).toBe('keep');
  binding.instance!.refreshTheme();
  expect(problems()).toEqual(expected);
  const valid = composeMountTheme(
    { fonts: { sizes: { title: 30 } } },
    { chrome: { title: { fontWeight: 800 } } },
  );
  binding.sync({ spec, appearance: { theme: valid } });
  expect(read()).toEqual(['30px', '800', '#193646']);
  binding.sync(draft());
  expect(problems()).toEqual([...expected, ...expected]);
  expect(warnings).toEqual([]);
  expect(provider.colors).toEqual({ text: 55 });
  expect(component.fonts).toEqual({ sizes: { title: 'big' } });
});

it('preserves the provider palette when a component array is invalid and forwards a warning', () => {
  const warnings: string[] = [];
  const theme = composeMountTheme(
    { colors: ['#123456'] },
    { colors: ['#abcdef', 'red; color: green'] },
  );
  const chart = createChart(createContainer(640, 420), spec, {
    theme,
    onWarn: (message) => warnings.push(message),
  });
  onTestFinished(() => chart.destroy());
  expect(chart.layout.theme.colors.categorical).toEqual(['#123456']);
  expect(warnings).toEqual([expect.stringContaining('/component/theme/colors/1')]);
});

it('keeps explicit chart and table options for a malformed replacement, and clears on an empty object', () => {
  const hosts = [createContainer(640, 420), createContainer(640, 420)];
  const options = { autoResize: false, darkMode: 'force' as const };
  const chart = createChart(hosts[0]!, spec, options);
  const table = createTable(
    hosts[1]!,
    { type: 'table', data: [{ x: 1 }], columns: [{ key: 'x', label: 'Count' }] },
    options,
  );
  onTestFinished(() => {
    chart.destroy();
    table.destroy();
  });
  for (const view of [chart, table]) view.setTheme(null as never);
  const modes = () => hosts.map((h) => h.classList.contains('oc-dark'));
  expect(modes()).toEqual([true, true]);
  for (const view of [chart, table]) view.setTheme({});
  expect(modes()).toEqual([false, false]);
});
