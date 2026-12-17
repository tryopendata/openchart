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
