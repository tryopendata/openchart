/** Compile and run the guide in the same isolated installation as the packed consumers. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

/** Check the guide against the published declarations and run its emitted ESM on every Node version. */
export async function checkGuide(consumer, guidePath) {
  const guide = readFileSync(guidePath, 'utf8');
  const sources = [...guide.matchAll(/```ts\n([\s\S]*?)```/g)].map(([, code]) => code);
  const paths = sources.map((source, index) => {
    const path = join(consumer, `example-${index + 1}.mts`);
    writeFileSync(path, source);
    return path;
  });
  assert.ok(sources.some(code => code.includes('previewConnectorOffset')));
  const program = ts.createProgram(paths, {
    strict: true,
    noEmitOnError: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: ['geojson'],
  });
  const diagnostics = ts.getPreEmitDiagnostics(program).map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
  assert.deepEqual(diagnostics, []);
  assert.equal(program.emit().emitSkipped, false);
  const modules = paths.map(path => path.replace(/\.mts$/, '.mjs'));
  for (const file of modules) execFileSync(process.execPath, [file], { cwd: consumer });
  const inspection = modules[sources.findIndex(code => code.includes('function inspectChart'))];
  const { inspectChart } = await import(pathToFileURL(inspection).href);
  checkInspection(inspectChart);
  const recipe = modules[sources.findIndex(code => code.includes('function v9HostTheme'))];
  const { v9HostTheme } = await import(pathToFileURL(recipe).href);
  await checkPublisherRecipe(consumer, v9HostTheme);
  const example = modules[sources.findIndex(code => code.includes('clarityColors'))];
  const { clarityColors, theme } = await import(pathToFileURL(example).href);
  const comparison = join(consumer, 'compare-clarity.mjs');
  writeFileSync(comparison, "export { clarity, resolveTheme, adaptTheme } from '@opendata-ai/openchart-core';");
  const { clarity, resolveTheme, adaptTheme } = await import(pathToFileURL(comparison).href);
  assert.deepEqual(clarityColors, clarity);
  const light = resolveTheme(clarityColors);
  assert.deepEqual(light, resolveTheme(clarity));
  assert.deepEqual(adaptTheme(light), adaptTheme(resolveTheme(clarity)));
  assert.deepEqual(theme, {
    ...clarity,
    colors: { ...clarity.colors, axis: { light: '#3f3f46', dark: '#d4d4d8' } },
  });
}

function checkInspection(inspectChart) {
  const data = { values: [{ k: 'A', v: 1 }, { k: 'B', v: 6 }] };
  const encoding = { x: { field: 'k', type: 'nominal' }, y: { field: 'v', type: 'quantitative' } };
  assert.deepEqual(inspectChart({ mark: 'bar', data, encoding }), [['k', 'v'], ['k', 'v']]);
  const layer = [{ layer: [{ mark: 'bar' }, { mark: 'point' }] }];
  const chart = inspectChart({ data, encoding, layer });
  assert.deepEqual(chart.marks.map(mark => [mark.type, mark.data]), [
    ['rect', data.values[0]], ['rect', data.values[1]],
    ['point', data.values[0]], ['point', data.values[1]],
  ]);
  const invalid = { ...encoding, y: { field: 'missing' } };
  assert.deepEqual(inspectChart({ mark: 'bar', data, encoding: invalid }), [{
    code: 'DATA_FIELD_MISSING',
    path: '/encoding/y/field',
    message: 'Spec error: encoding.y.field "missing" does not exist in data. Available columns: k, v',
    suggestion: 'Use one of the available data columns: k, v.',
  }]);
}

/** The recipe must stay below authored choices, even when the authored theme uses shorthand. */
async function checkPublisherRecipe(consumer, defaults) {
  const entry = join(consumer, 'published-compiler.mjs');
  writeFileSync(entry, "export { compileChart } from '@opendata-ai/openchart-engine';");
  const { compileChart } = await import(pathToFileURL(entry).href);
  const spec = {
    mark: 'bar', chrome: { title: 'Passenger trips' },
    data: [{ town: 'Brookton', trips: 6 }],
    encoding: { x: { field: 'trips', type: 'quantitative' }, y: { field: 'town', type: 'nominal' } },
  };
  for (const darkMode of [false, true]) {
    const options = { width: 680, height: 400, darkMode };
    const hostTheme = defaults(darkMode);
    const saved = structuredClone(hostTheme);
    const layout = compileChart(spec, { ...options, hostTheme });
    const title = layout.chrome.title.style;
    assert.deepEqual([title.fontSize, title.fontWeight, title.fontFamily], [
      26, 600, '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    ]);
    assert.deepEqual(layout.theme.colors.categorical, darkMode
      ? ['#22d3ee','#f9be78','#6591e1','#d771a4','#6ebf8c','#bca1ed']
      : ['#0a879e','#bf7e1f','#4170cb','#b2417f','#3ca368','#9c7bd2']);
    assert.deepEqual(layout.theme.colors.categoricalFill, darkMode
      ? ['#72cedc','#f3c898','#7698d6','#d281a8','#82ba95','#c2afe7']
      : ['#1390a0','#b58245','#587fc8','#bf6291','#57a072','#9981c3']);
    assert.equal(layout.marks[0].fill, darkMode ? '#72cedc' : '#1390a0');
    const authored = { colors: ['#123456'], fonts: { sizes: { title: 30 } } };
    const applied = compileChart({ ...spec, theme: authored }, {
      ...options, hostTheme: { ...hostTheme, '--oc-series-1-fill': '#555555' },
    });
    assert.deepEqual(applied.theme.colors.categorical, ['#123456']);
    assert.deepEqual(applied.theme.colors.categoricalFill, ['#123456']);
    assert.equal(applied.marks[0].fill, '#123456');
    assert.equal(applied.chrome.title.style.fontSize, 30);
    assert.deepEqual(hostTheme, saved);
  }
}

/** Check every published React snippet as a standalone TSX module in the packed app. */
export function checkReactGuide(consumer, guidePath) {
  const guide = readFileSync(guidePath, 'utf8');
  const paths = [...guide.matchAll(/```tsx\n([\s\S]*?)```/g)].map(([, code], index) => {
    const path = join(consumer, `react-example-${index + 1}.tsx`);
    writeFileSync(path, code);
    return path;
  });
  assert.ok(paths.length, 'No React examples found');
  const program = ts.createProgram(paths, {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: ['geojson', 'react'],
  });
  const diagnostics = ts.getPreEmitDiagnostics(program).map(d =>
    `${d.file?.fileName ?? 'React'} TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`
  );
  assert.deepEqual(diagnostics, []);
}
