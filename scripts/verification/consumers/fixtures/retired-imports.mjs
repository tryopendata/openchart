/** Link each retired name independently so one failure cannot hide another. */
import assert from 'node:assert/strict';

/** Verify Node rejects the named binding after resolving the release package. */
export default async function retiredImports(imports) {
  for (const [specifier, name] of imports) {
    const target = import.meta.resolve(specifier);
    const source = `import { ${name} } from ${JSON.stringify(target)};`;
    await assert.rejects(
      import(`data:text/javascript,${encodeURIComponent(source)}`),
      { name: 'SyntaxError', message: new RegExp(`does not provide an export named '${name}'`) },
      `${specifier} still provides ${name} or failed to load`,
    );
  }
  return imports;
}
