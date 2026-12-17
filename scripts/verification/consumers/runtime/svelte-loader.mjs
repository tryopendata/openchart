/**
 * Compiles Svelte components in a packed consumer.
 * The adapter ships uncompiled `.svelte` components and `.svelte.js` rune
 * modules, which every Svelte app compiles in its bundler; this hook does the
 * same with the consumer's own svelte/compiler, for server rendering.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// The consumer process runs with its cwd at the consumer root.
const { compile, compileModule } = createRequire(join(process.cwd(), 'package.json'))('svelte/compiler');

/** Load server components and pass all other modules to Node. */
export function load(url, context, nextLoad) {
  const isComponent = url.endsWith('.svelte');
  if (!isComponent && !url.endsWith('.svelte.js')) return nextLoad(url, context);
  const filename = fileURLToPath(url);
  const source = readFileSync(filename, 'utf8');
  const options = { filename, generate: 'server' };
  const output = isComponent ? compile(source, options) : compileModule(source, options);
  return { format: 'module', shortCircuit: true, source: output.js.code };
}
