/** Exercise published options at package boundaries, including the headless entry. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as engine from '@opendata-ai/openchart-engine';
import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
import fixtures from '../verification/inputs.json' with { type: 'json' };

const compilers = {
  chart: engine.compileChart,
  layer: engine.compileLayer,
  table: engine.compileTable,
  graph: engine.compileGraph,
  sankey: engine.compileSankey,
  tilemap: engine.compileTileMap,
  map: engine.compileGeoMap,
  barlist: engine.compileBarList,
  race: (spec, options) => engine.layoutRace(engine.prepareRace(spec, {}), options),
};
const viewport = { width: 680, height: 420 };
const hostTheme = { '--oc-title-size': 32, '--oc-series-1': '#124578', '--oc-text': '#314159' };
const bad = { fonts: { sizes: { title: 'big' } }, colors: { text: '#204060' } };
const theme = { colors: { text: '#204060' } };
const alert = 'theme.invalid-override';

function checkWarnings(diagnostics, paths) {
  const warnings = diagnostics.filter(issue => issue.code === alert);
  for (const warning of warnings) {
    assert.ok(warning.viewport.width > 0 && warning.viewport.height > 0);
    assert.ok(warning.message.trim());
  }
  assert.deepEqual(
    warnings.map(({ code, path, origin, severity, status }) => ({ code, path, origin, severity, status }))
      .sort((a, b) => a.path.localeCompare(b.path)),
    paths.map(path => ({ code: alert, path, origin: 'author', severity: 'warning', status: 'failed' })),
  );
}

for (const [kind, compile] of Object.entries(compilers)) {
  const { spec } = fixtures.find(({ spec }) => (spec.type ?? (spec.layer ? 'layer' : 'chart')) === kind);
  test(`${kind} inherits a publisher title when the option is invalid`, () => {
    const diagnostics = [];
    const options = { ...viewport, theme: bad, hostTheme };
    const before = structuredClone({ spec, options });
    const layout = compile(spec, { ...options, onDiagnostic: issue => diagnostics.push(issue) });
    const expected = compile(spec, { ...viewport, theme, hostTheme });
    checkWarnings(diagnostics, ['/options/theme/fonts/sizes/title']);
    assert.equal(layout.theme.chrome.title.fontSize, 32);
    assert.equal(layout.theme.colors.text, '#204060');
    assert.deepEqual(layout.theme, expected.theme);
    assert.deepEqual(layout.chrome, expected.chrome);
    assert.deepEqual({ spec, options }, before);
  });

  if (kind === 'graph' || kind === 'sankey') continue;
  test(`static ${kind} ignores only malformed leaves before layout and serialization`, () => {
    const diagnostics = [];
    const input = {
      ...viewport, idPrefix: 'checked', hostTheme, darkMode: 'force',
      theme: {
        ...bad,
        fonts: { ...bad.fonts, family: 'Inter;}</style><script>alert(1)</script>' },
        colors: { ...theme.colors, gridline: 'red; background:url(https://unsafe.invalid)' },
      },
    };
    const before = structuredClone(input);
    const actual = renderStaticSVG(spec, { ...input, onDiagnostic: d => diagnostics.push(d) });
    assert.doesNotMatch(actual, /NaN|Infinity|unsafe\.invalid|<script>|&lt;script/);
    checkWarnings(diagnostics, ['/options/theme/colors/gridline', '/options/theme/fonts/family', '/options/theme/fonts/sizes/title']);
    assert.equal(actual, renderStaticSVG(spec, { ...input, theme }));
    assert.deepEqual(input, before);
  });
}

const bar = fixtures.find(row => row.id === 'comparison/bar-basic').spec;
test('headless colors and sparse slots are concrete for the selected mode', () => {
  for (const darkMode of [true, false]) {
    const options = { ...viewport, darkMode };
    const base = engine.compileChart(bar, options).theme;
    const layout = engine.compileChart(bar, { ...options, hostTheme });
    const stroke = [...base.colors.categorical];
    const fill = [...base.colors.categoricalFill];
    stroke[0] = fill[0] = '#124578';
    assert.deepEqual(layout.theme.colors.categorical, stroke);
    assert.deepEqual(layout.theme.colors.categoricalFill, fill);
    assert.equal(layout.theme.colors.text, '#314159');
    assert.equal(layout.theme.chrome.title.fontSize, 32);
    assert.equal(layout.theme.isDark, darkMode);
  }
});

test('a lower priority host role cannot override an authored general font size', () => {
  const spec = { ...bar, theme: { fonts: { sizes: { title: 28 } } } };
  const options = { ...viewport, hostTheme };
  assert.equal(engine.compileChart(spec, options).theme.chrome.title.fontSize, 28);
  const explicit = engine.compileChart(spec, { ...options, theme: { chrome: { title: { fontSize: 33 } } } });
  assert.equal(explicit.theme.chrome.title.fontSize, 33);
});

test('invalid normalized defaults have their own source path and leave valid slots in place', () => {
  const diagnostics = [];
  const warnings = [];
  const host = { ...hostTheme, '--oc-title-size': '2rem', '--oc-text': 'var(--publisher)' };
  const options = { ...viewport, hostTheme: host, onWarn: warning => warnings.push(warning) };
  const actual = engine.compileChart(bar, { ...options, onDiagnostic: d => diagnostics.push(d) });
  const clean = engine.compileChart(bar, { ...viewport, hostTheme: { '--oc-series-1': '#124578' } });
  assert.deepEqual(actual.theme, clean.theme);
  checkWarnings(diagnostics, ['/hostTheme/--oc-text', '/hostTheme/--oc-title-size']);
  assert.deepEqual(warnings.filter(message => message.includes('/hostTheme/')), []);
  engine.compileChart(bar, options);
  assert.deepEqual(warnings.flatMap(message => message.match(/\/hostTheme\/--oc-[a-z-]+/g) ?? []).sort(),
    ['/hostTheme/--oc-text', '/hostTheme/--oc-title-size']);
});
