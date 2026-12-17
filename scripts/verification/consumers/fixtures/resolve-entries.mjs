/**
 * Resolves package specifiers from inside the consumer, as Node's ESM resolver
 * does for an import there, and reports the file each one lands on.
 */
import { fileURLToPath } from 'node:url';

/** @param specifiers - Bare specifiers such as `@opendata-ai/openchart-vanilla/static`. */
export default function resolveEntries(specifiers) {
  return Object.fromEntries(specifiers.map((specifier) => [specifier, fileURLToPath(import.meta.resolve(specifier))]));
}
