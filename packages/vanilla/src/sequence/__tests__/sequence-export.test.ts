/** Settled report figures, ordinary base exports and live destination exports during a sequence. */
import { expect, it, onTestFinished, vi } from 'vitest';
import { rates, sequence } from '../../../../../examples/src/data/chart-sequences';
import { example, value } from '../../../test/sequence-scenes';
import { createContainer } from '../../__test-fixtures__/dom';
import { createChartExporter } from '../../chart-export';
import { createChart } from '../../mount';
import { renderSequenceStepSVG, renderStaticSVG, type StaticRenderOptions } from '../../static';
import { renderChartSVG } from '../../svg-renderer';
import { chartSequence } from '../binding';
import { sequenceKey } from '../bridge';
import { exportTargetSVG } from '../export';
import { movingLayout } from '../render';
import type { SequenceSnapshot } from '../types';

function figure(xml: string) {
  const svg = new DOMParser().parseFromString(xml, 'image/svg+xml').documentElement;
  const clip = svg.querySelector('[data-oc-plot-clip]');
  return {
    series: Array.from(svg.querySelectorAll('.oc-mark-line'), (line) => [
      line.getAttribute('data-key'),
      line.querySelector('path')!.getAttribute('d'),
    ]),
    clip:
      clip &&
      ['x', 'y', 'width', 'height'].map((key) => +Number(clip.getAttribute(key)).toFixed(3)),
    notes: Array.from(svg.querySelectorAll('[data-annotation-id]'), (note) =>
      note.getAttribute('data-annotation-id'),
    ),
    theme: svg.getAttribute('data-theme'),
  };
}

function scrub(width: number, described = false) {
  const base = rates(width === 640);
  if (described) base.encoding.description = { field: 'Region', type: 'nominal' };
  const input = { ...sequence(), start: 'manual' as const };
  const binding = chartSequence(input)[sequenceKey];
  const plan = value(binding.stage(base, { width, height: 420, darkMode: true }));
  const container = createContainer(width, 420);
  const session = binding.attach(
    {
      container,
      canPlay: () => true,
      report(problem) {
        throw new Error(problem.message);
      },
      install(target, mode) {
        container.replaceChildren();
        return renderChartSVG(mode === 'moving' ? movingLayout(target) : target.layout, container, {
          plotClip:
            mode === 'moving' || target.layout !== plan.base.layout ? target.plotClip : undefined,
        });
      },
    },
    plan,
  );
  const control = session.controller;
  const states: SequenceSnapshot[] = [];
  const stop = control.subscribe((state) => states.push(state));
  onTestFinished(() => {
    stop();
    session.destroy();
    container.remove();
  });
  value(control.seek(7150));
  return { base, input, plan, control, container, states };
}

it.each([320, 640])('exports the settled zoom and base during a scrub at %i px', (width) => {
  const { base, input, plan, control, container, states } = scrub(width);
  const live = container.querySelector('svg')!;
  live.style.setProperty('--oc-text', '#147258');
  const before = container.innerHTML;
  const history = [...states];
  const zoom = value(control.exportSVG('zoom'));
  const ordinary = createChartExporter(() => ({
    svgElement: live,
    currentLayout: plan.base.layout,
    currentSpec: base,
    canvasLayer: null,
    playback: null,
  }));
  const options = { width, darkMode: 'force' as const };
  const still = value(renderSequenceStepSVG(base, input, 'zoom', options));
  expect(figure(zoom)).toEqual(figure(still));
  expect(figure(zoom).series.map(([name]) => name)).toEqual(['North']);
  expect(zoom).not.toContain('--oc-text: #147258');
  expect(zoom).toContain(`--oc-text: ${plan.base.layout.theme.colors.text}`);
  expect(zoom).toContain('data-oc-theme');
  const original = figure(renderStaticSVG(base, options));
  expect(figure(value(control.exportSVG('return')))).toEqual(original);
  const exported = ordinary('svg');
  expect(figure(exported)).toEqual(original);
  expect(ordinary('csv')).toBe(
    [Object.keys(base.data[0]), ...base.data.map((row) => Object.values(row))]
      .map((row) => row.join(','))
      .join('\n'),
  );
  for (const svg of [exported, zoom, still])
    expect(svg).not.toMatch(/oc-ghost|oc-animate|--oc-animation-duration/);
  expect(control.exportSVG('missing')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'unknown-step', path: 'id', stepId: 'missing' }],
  });
  expect([container.innerHTML, states]).toEqual([before, history]);
});

it('renders an exact base for intro and return with motion off and custom measurements', () => {
  const base = { ...rates(), animation: false as const };
  const options: StaticRenderOptions = {
    theme: { fonts: { family: 'Report' } },
    precision: 1,
    measureText: (text, size, _weight, _family, numeric) => ({
      width: text.length * (numeric === 'tabular-nums' ? 8 : 5),
      height: size,
    }),
  };
  const original = renderStaticSVG(base, options);
  for (const id of ['intro', 'return']) {
    expect(renderSequenceStepSVG(base, sequence(), id, options)).toEqual({
      ok: true,
      value: original,
      warnings: [],
    });
  }
});

it('scopes each destination independently and rounds the requested viewport', () => {
  const input = sequence();
  input.intro!.spec = input.steps[2].spec;
  const still = (id: string, options?: StaticRenderOptions) =>
    value(renderSequenceStepSVG(rates(), input, id, options));
  const intro = still('intro', { idPrefix: 'report.1', precision: 1 });
  expect(figure(intro).clip).toEqual([46, 42, 489.6, 288.4]);
  expect(intro).toContain('id="report.1-oc-root"');
  expect(intro).toContain('id="report.1-oc-clip-0"');
  expect(intro).toContain('clip-path="url(#report.1-oc-clip-0)"');
  const zoom = still('zoom');
  const clipId = (svg: string) => svg.match(/<clipPath id="([^"]+)"/)?.[1];
  expect(clipId(zoom)).toMatch(/^ocs-\w+-oc-clip-0$/);
  expect(clipId(zoom)).not.toBe(clipId(still('focus')));
  expect(still('zoom')).toBe(zoom);
});

it('returns warnings for responsive notes at their authored locations', () => {
  const input = sequence();
  input.annotations![1].responsive = 'hide';
  const result = renderSequenceStepSVG(rates(), input, 'zoom', { width: 320 });
  expect(result).toMatchObject({
    ok: true,
    warnings: [{ code: 'annotation-hidden', path: 'annotations[1]', stepId: 'zoom' }],
  });
  expect(value(result)).not.toContain('April low');
});

it('keeps invalid chart and domain diagnostics at the source', () => {
  expect(renderSequenceStepSVG(null, sequence(), 'zoom')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'invalid-base', path: 'base' }],
  });
  const input = sequence();
  input.steps[2].spec.encoding!.x!.scale.domain.reverse();
  expect(renderSequenceStepSVG(rates(), input, 'zoom')).toMatchObject({
    ok: false,
    diagnostics: [
      { code: 'invalid-sequence', stepId: 'zoom', path: 'steps[2].spec.encoding.x.scale.domain' },
    ],
  });
});

it.each([
  [null, 'options'],
  [{ idPrefix: ' ' }, 'options.idPrefix'],
  [{ idPrefix: null }, 'options.idPrefix'],
  [{ precision: -1 }, 'options.precision'],
  [{ width: Infinity }, 'options.width'],
  [{ height: null }, 'options.height'],
  [{ renderer: 'webgl' }, 'options.renderer'],
  [{ darkMode: true }, 'options.darkMode'],
  [{ watermark: 'yes' }, 'options.watermark'],
  [{ measureText: 5 }, 'options.measureText'],
  [{ onDiagnostic: 'silent' }, 'options.onDiagnostic'],
  [{ onWarn: true }, 'options.onWarn'],
] as const)('reports invalid static settings %j at %s', (options, path) => {
  expect(
    renderSequenceStepSVG(rates(), sequence(), 'zoom', options as StaticRenderOptions),
  ).toEqual({
    ok: false,
    diagnostics: [
      { code: 'invalid-option', path, message: expect.any(String), suggestion: expect.any(String) },
    ],
  });
});

it.each([
  { theme: [], path: '/options/theme' },
  { theme: { chrome: { title: 'red' } }, path: '/options/theme/chrome/title' },
  { theme: { fonts: { sizes: { title: 'big' } } }, path: '/options/theme/fonts/sizes/title' },
])('uses the checked publisher defaults once for a sequence with a bad $path', ({
  theme,
  path,
}) => {
  const base = rates();
  const sequenceSpec = sequence();
  const options = {
    idPrefix: 'scope',
    hostTheme: { '--oc-text': '#312357', '--oc-title-size': 33 },
  };
  const warnings: string[] = [];
  const diagnostics: string[] = [];
  const control = value(renderSequenceStepSVG(base, sequenceSpec, 'zoom', options));
  expect(control).toContain('#312357');
  const result = renderSequenceStepSVG(base, sequenceSpec, 'zoom', {
    ...options,
    theme: theme as StaticRenderOptions['theme'],
    onDiagnostic: (issue) => {
      if (issue.code === 'theme.invalid-override') diagnostics.push(issue.path ?? '');
    },
    onWarn: (warning) => warnings.push(warning),
  });
  expect(value(result)).toEqual(control);
  expect(diagnostics).toEqual([path]);
  expect(warnings).not.toContainEqual(expect.stringContaining(path));
  const fallback = renderSequenceStepSVG(base, sequenceSpec, 'zoom', {
    ...options,
    theme: theme as StaticRenderOptions['theme'],
    onWarn: (warning) => warnings.push(warning),
  });
  expect(value(fallback)).toEqual(control);
  expect(warnings.filter((w) => w.includes(path))).toEqual([expect.stringContaining(path)]);
});

it('preserves unexpected measurement failures without serializing the cause', () => {
  const failure = new Error('Missing font', { cause: 'private font details' });
  const result = renderSequenceStepSVG(rates(), sequence(), 'intro', {
    measureText() {
      throw failure;
    },
  });
  if (result.ok) throw new Error('Export succeeded without font metrics');
  expect(result.diagnostics).toMatchObject([
    { path: 'base', code: 'invalid-base', cause: failure },
  ]);
  expect(JSON.stringify(result)).not.toContain('cause');
});

it('reports live XML failures without changing the scrubbed frame', () => {
  const { control, container } = scrub(640);
  const before = container.innerHTML;
  const failure = new Error('XML unavailable');
  const serializer = vi
    .spyOn(XMLSerializer.prototype, 'serializeToString')
    .mockImplementation(() => {
      throw failure;
    });
  try {
    const result = control.exportSVG('zoom');
    expect(result).toMatchObject({
      ok: false,
      diagnostics: [{ code: 'export-failed', path: 'id', stepId: 'zoom', cause: failure }],
    });
    expect(JSON.stringify(result)).not.toContain('cause');
  } finally {
    serializer.mockRestore();
  }
  expect(container.innerHTML).toEqual(before);
});

it('reports static ID serialization failures without exposing chart data', () => {
  const base = rates();
  base.data[0].metadata = 1n;
  const result = renderSequenceStepSVG(base, sequence(), 'zoom');
  expect(result).toMatchObject({
    ok: false,
    diagnostics: [
      { code: 'export-failed', path: 'id', stepId: 'zoom', cause: expect.any(TypeError) },
    ],
  });
  expect(JSON.stringify(result)).not.toContain('cause');
});

it('retains the line description in browser and Node report figures', () => {
  const { control, base, input } = scrub(640, true);
  const title = (xml: string) =>
    new DOMParser()
      .parseFromString(xml, 'image/svg+xml')
      .querySelector('path[data-mark="line"] title')?.textContent;
  expect(title(value(renderSequenceStepSVG(base, input, 'zoom')))).toBe('North');
  expect(title(value(control.exportSVG('zoom')))).toBe('North');
});

it('resolves portable sequence base paint and identifies missing publisher colors', () => {
  const original = rates();
  const base = { ...original, theme: { colors: { text: 'var(--unavailable)' } } };
  const missing = renderSequenceStepSVG(base, sequence(), 'zoom');
  expect(missing).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'export-failed', path: '/theme/colors/text', stepId: 'zoom' }],
  });
  const resolved = value(
    renderSequenceStepSVG(
      { ...base, theme: { colors: { text: 'var(--unavailable, #276485)' } } },
      sequence(),
      'zoom',
    ),
  );
  expect(resolved).toContain('#276485');
  expect(resolved).not.toContain('var(--unavailable');
  expect(base.theme.colors.text).toBe('var(--unavailable)');
});

it('resolves companion annotation paint against the base theme and reports its own path', () => {
  const base = { ...rates(), theme: { colors: { positive: '#246888' } } };
  const input = sequence();
  input.annotations![0].fill = 'var(--oc-positive)';
  const svg = value(renderSequenceStepSVG(base, input, 'zoom'));
  expect(svg).toContain('#246888');
  expect(svg).not.toContain('var(--oc-positive)');
  input.annotations![0].fill = 'var(--unavailable)';
  expect(renderSequenceStepSVG(base, input, 'zoom')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'export-failed', path: '/sequence/annotations/0/fill', stepId: 'zoom' }],
  });
});

it('reports a layered base with companion paint as the live mount does', () => {
  // The first leaf's theme is the layer's theme; its text needs page CSS.
  const layered = { layer: [{ ...rates(), theme: { colors: { text: 'var(--ink)' } } }] };
  const input = sequence();
  input.annotations![0].fill = 'var(--oc-text)';
  const reported: unknown[] = [];
  const chart = createChart(
    createContainer(640, 420),
    layered as never,
    {
      autoResize: false,
      sequence: chartSequence(input),
      onSequenceDiagnostic: (diagnostic: unknown) => {
        reported.push(diagnostic);
      },
    } as never,
  );
  onTestFinished(() => chart.destroy());
  const result = renderSequenceStepSVG(layered, input, 'zoom');
  expect(result).toEqual({ ok: false, diagnostics: reported });
  expect(reported).toMatchObject([{ code: 'unsupported-chart', path: 'base.mark' }]);
  expect(input.annotations![0].fill).toBe('var(--oc-text)');
});

it.each([
  ['no base', null],
  ['a layer that is not a list', { layer: 'line' }],
  ['a null first layer', { layer: [null] }],
  [
    'a layer cycle',
    (() => {
      const node: Record<string, unknown> = {};
      node.layer = [node];
      return node;
    })(),
  ],
])('reports %s as an invalid base, not an export failure', (_label, base) => {
  const input = sequence();
  input.annotations![0].fill = 'var(--oc-text)';
  const result = renderSequenceStepSVG(base, input, 'zoom');
  expect(result.ok).toBe(false);
  expect(
    !result.ok && result.diagnostics.filter((diagnostic) => diagnostic.code === 'export-failed'),
  ).toEqual([]);
});

it('samples live companion paints on acceptance and keeps them stable until refresh', () => {
  const host = createContainer(640, 420);
  const input = sequence();
  input.annotations![0].fill = 'var(--oc-positive)';
  host.style.setProperty('--oc-positive', '#246888');
  const chart = createChart(host, rates(), { autoResize: false, sequence: chartSequence(input) });
  onTestFinished(() => chart.destroy());
  const frame = () => value(chart.sequence!.exportSVG('zoom'));
  const fill = () =>
    new DOMParser()
      .parseFromString(frame(), 'image/svg+xml')
      .querySelector('.oc-annotations-under > rect[data-annotation-index="0"]')
      ?.getAttribute('fill');
  expect(fill()).toBe('#246888');
  host.style.setProperty('--oc-positive', '#784234');
  expect(fill()).toBe('#246888');
  chart.refreshTheme();
  expect(fill()).toBe('#784234');
  expect(input.annotations![0].fill).toBe('var(--oc-positive)');
  input.annotations![0].fill = 'var(--unavailable)';
  chart.update(rates(), { sequence: chartSequence(input) });
  expect(chart.sequence!.exportSVG('zoom')).toMatchObject({
    ok: false,
    diagnostics: [{ code: 'export-failed', path: '/sequence/annotations/0/fill', stepId: 'zoom' }],
  });
  chart.update(rates(), { sequence: chartSequence(sequence()) });
  expect(frame()).not.toContain('var(--unavailable)');
});

it('exports the zoom with clean plot clipping and keeps the original chart intact', () => {
  const plan = example();
  const host = createContainer();
  renderChartSVG(plan.base.layout, host);
  const before = host.innerHTML;
  const svg = value(exportTargetSVG(host, plan, value(plan.resolveStep('zoom'))));
  expect(svg).toContain('April low');
  expect(svg).toContain('data-oc-plot-clip');
  expect(svg).not.toContain('oc-ghost');
  expect(host.innerHTML).toEqual(before);
  host.remove();
});
