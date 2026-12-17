/**
 * Type-checks a consumer fixture against the packed declarations installed
 * beside it, with strict settings and skipLibCheck off, so a broken or
 * dangling declaration in a tarball is reported instead of silently becoming `any`.
 */
import { relative, sep } from 'node:path';
import ts from 'typescript';
import { placeFixture } from './fixture-files.mjs';

// Messages quote resolved paths; drop the machine-specific prefix before node_modules.
const ABSOLUTE_PACKAGE_PATH = /\/[^\s'"]*\/node_modules\//g;

const RESOLUTION = {
  nodenext: { module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext },
  bundler: { module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler },
};

/**
 * Copies the fixture into consumerRoot and type-checks it.
 *
 * @param options.resolution - `nodenext` for a Node project, `bundler` for a Vite-style app.
 * @param options.dom - Include the DOM lib, as a browser project does.
 * @returns `diagnostics` raised in the fixture or in packed OpenChart declarations, as
 *   `<path relative to consumerRoot> TS<code>: <message>`; `declarations`, every packed
 *   OpenChart declaration file the program read, relative to consumerRoot; and
 *   `unpackagedFiles`, files read from outside both the consumer and any node_modules
 *   (a workspace package's source or dist, which a real consumer can never see).
 *   Diagnostics inside other third-party packages are left out: they belong to those
 *   packages, not this release.
 */
export function typecheckConsumer(consumerRoot, fixtureName, { resolution, dom }) {
  const entry = placeFixture(consumerRoot, fixtureName);
  const program = ts.createProgram([entry], {
    ...RESOLUTION[resolution],
    target: ts.ScriptTarget.ES2022,
    lib: dom ? ['lib.es2022.d.ts', 'lib.dom.d.ts'] : ['lib.es2022.d.ts'],
    types: [],
    strict: true,
    skipLibCheck: false,
    noEmit: true,
  });
  const isReleaseFile = (fileName) =>
    fileName === entry || relative(consumerRoot, fileName).startsWith(`node_modules${sep}@opendata-ai${sep}`);
  const diagnostics = ts
    .getPreEmitDiagnostics(program)
    .filter((diagnostic) => diagnostic.file === undefined || isReleaseFile(diagnostic.file.fileName))
    .map((diagnostic) => {
      const where = diagnostic.file ? relative(consumerRoot, diagnostic.file.fileName) : '(program)';
      const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
      return `${where} TS${diagnostic.code}: ${message.replace(ABSOLUTE_PACKAGE_PATH, 'node_modules/')}`;
    });
  const files = program.getSourceFiles().map((file) => file.fileName);
  const packageFiles = files.filter((fileName) => !fileName.startsWith(consumerRoot));
  return {
    diagnostics,
    declarations: files.filter(isReleaseFile).filter((fileName) => fileName !== entry).map((fileName) => relative(consumerRoot, fileName)),
    unpackagedFiles: packageFiles.filter((fileName) => !fileName.split(sep).includes('node_modules')),
  };
}
