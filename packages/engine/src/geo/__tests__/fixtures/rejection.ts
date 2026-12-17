/** Read the errors a public map compile rejects an authored spec with. */
import type { CompileOptions } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '../../compile-geo-map';

/**
 * The lines of the "Invalid spec" error `compileGeoMap` throws for `spec`.
 * @throws {Error} When the compile accepts the spec.
 */
export function mapCompileErrors(spec: unknown, options: CompileOptions): string[] {
  try {
    compileGeoMap(spec, options);
  } catch (error) {
    const [heading, ...lines] = (error as Error).message.split('\n');
    if (heading !== 'Invalid spec:') throw error;
    return lines;
  }
  throw new Error('Expected compileGeoMap to reject this spec.');
}
