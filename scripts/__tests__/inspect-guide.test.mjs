/** Type-check and run the inspectSpec example in docs/reference/layer-spec.md. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const root = resolve(import.meta.dirname, '../..');
const guide = readFileSync(join(root, 'docs/reference/layer-spec.md'), 'utf8');
const section = guide.split('## Inspect a document')[1];
const [, example] = section.match(/```ts\n([\s\S]*?)```/);
const [, printed] = section.match(/```text\n([\s\S]*?)```/);

test('the inspection example type-checks and prints the pointers the guide shows', () => {
  // The example stays in memory, at a path that resolves the workspace packages.
  const path = join(root, 'scripts', 'layer-inspection-example.mts');
  const options = {
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    types: ['geojson'],
    skipLibCheck: true,
  };
  const host = ts.createCompilerHost(options);
  const { fileExists, getSourceFile } = host;
  host.fileExists = (file) => file === path || fileExists(file);
  host.getSourceFile = (file, language, ...rest) =>
    file === path
      ? ts.createSourceFile(file, example, language, true)
      : getSourceFile(file, language, ...rest);
  let code = '';
  host.writeFile = (_, text) => {
    code = text;
  };
  const program = ts.createProgram([path], options, host);
  assert.deepEqual(
    ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n')),
    [],
  );
  program.emit();
  const output = execFileSync(process.execPath, ['--input-type=module'], {
    input: code,
    cwd: root,
    encoding: 'utf8',
  });
  assert.equal(output, printed);
});
