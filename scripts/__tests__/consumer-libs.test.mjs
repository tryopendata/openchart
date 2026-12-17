/** Compile real consumers without inheriting the workspace's ambient browser types. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

for (const browser of [false, true]) {
  test(browser ? 'browser callbacks retain their native event types' : 'headless consumers need only ES declarations', (t) => {
    const directory = mkdtempSync(join(import.meta.dirname, 'consumer-'));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const entry = join(directory, 'consumer.mts');
    const native = name => browser ? name : 'unknown';
    writeFileSync(entry, `
      import type { ChartEventHandlers, MarkEvent, MarkFocusEvent } from '@opendata-ai/openchart-core';
      import { compileChart } from '@opendata-ai/openchart-engine';
      import { renderStaticSVG } from '@opendata-ai/openchart-vanilla/static';
      import { chartSequence, type SequenceBinding } from '@opendata-ai/openchart-vanilla/sequence';
      import type { HostThemeDefaults } from '@opendata-ai/openchart-core';
      const hostTheme = { '--oc-title-size': 23, '--oc-series-1': '#056090' } satisfies HostThemeDefaults;
      type CompileHost = Assert<Same<Parameters<typeof compileChart>[1]['hostTheme'], HostThemeDefaults | undefined>>;
      type StaticHost = Assert<Same<NonNullable<Parameters<typeof renderStaticSVG>[1]>['hostTheme'], HostThemeDefaults | undefined>>;
      type HostSize = Assert<Same<HostThemeDefaults['--oc-title-size'], number | undefined>>;
      type HostPaint = Assert<Same<HostThemeDefaults['--oc-series-1'], string | undefined>>;
      type Binding = Assert<Same<ReturnType<typeof chartSequence>, SequenceBinding>>;
      type Session = SequenceBinding[Extract<keyof SequenceBinding, symbol>];
      type Host = Parameters<Session['attach']>[0];
      type Container = Assert<Same<Host['container'], ${native('HTMLElement')}>>;
      type Installed = Assert<Same<ReturnType<Host['install']>, ${native('SVGElement')}>>;
      type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends
        (<T>() => T extends B ? 1 : 2) ? true : false;
      type Assert<T extends true> = T;
      type Click = Assert<Same<MarkEvent['event'], ${native('MouseEvent')}>>;
      type Annotation = Assert<Same<Parameters<NonNullable<ChartEventHandlers['onAnnotationClick']>>[1], ${native('MouseEvent')}>>;
      type Focus = Assert<Same<MarkFocusEvent['event'], ${native('FocusEvent | KeyboardEvent')}>>;
      type Target = Assert<Same<MarkFocusEvent['element'], ${native('SVGElement')}>>;
    `);
    const program = ts.createProgram([entry], {
      module: ts.ModuleKind.NodeNext,
      target: ts.ScriptTarget.ES2022,
      lib: browser ? ['lib.es2022.d.ts', 'lib.dom.d.ts'] : ['lib.es2022.d.ts'],
      types: [],
      strict: true,
      noEmit: true,
    });
    const diagnostics = ts.getPreEmitDiagnostics(program);
    assert.deepEqual(diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, '\n')), []);
  });
}
