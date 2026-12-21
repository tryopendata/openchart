/**
 * Spec compiler: validate -> normalize pipeline.
 *
 * This is the first stage of the engine: take raw user input (possibly JSON
 * from an API or Claude), validate it, fill in defaults, and produce a
 * NormalizedSpec that the rest of the engine can work with safely.
 */

import { expandCheckedSpecSugar } from '../compile/spec-sugar';
import { warningScope } from '../compile/warnings';
import { authoredChartErrors, normalizeCheckedChart } from './chart-kind';
import { normalizeSpec } from './normalize';
import { specFamily } from './spec-family';
import type { CompileResult } from './types';
import { validateSpec } from './validate';
import { invalidSpecError, isSpecObject } from './validation/collect';

// Charts and layers normalize their expansion, so wrapped data and shorthand compile the way
// compileChart compiles them. The raw document is checked once, as validateSpec checks it.
function compileChartFamilyDocument(
  spec: Record<string, unknown>,
  family: 'chart' | 'layer',
): CompileResult {
  const errors = authoredChartErrors(spec, family);
  if (errors.length) throw invalidSpecError(errors);
  const warnings: string[] = [];
  const scope = warningScope((message) => warnings.push(message));
  const expanded = expandCheckedSpecSugar(spec, scope);
  return { spec: normalizeCheckedChart(expanded, scope).spec, warnings };
}

/**
 * Compile a raw spec through the validate -> normalize pipeline.
 *
 * @param spec - Raw spec input (unknown type, could be anything).
 * @returns CompileResult with the normalized spec and any warnings.
 * @throws Error if the spec is invalid, naming each authored JSON Pointer.
 */
export function compile(spec: unknown): CompileResult {
  const family = isSpecObject(spec) ? specFamily(spec) : undefined;
  if (family === 'chart' || family === 'layer') {
    return compileChartFamilyDocument(spec as Record<string, unknown>, family);
  }
  const validation = validateSpec(spec);

  if (!validation.valid) {
    throw invalidSpecError(validation.errors);
  }

  const warnings: string[] = [];
  if (!validation.spec.type)
    throw new Error('Expected a specialized visualization after chart dispatch.');
  const normalized = normalizeSpec(validation.spec, warnings);

  return { spec: normalized, warnings };
}

export { flattenLayers, normalizeSpec } from './normalize';
export type {
  CompileResult,
  NormalizedChartSpec,
  NormalizedChrome,
  NormalizedGraphSpec,
  NormalizedSpec,
  NormalizedTableSpec,
  ValidationError,
  ValidationErrorCode,
  ValidationResult,
} from './types';
// Re-export everything
export { validateSpec } from './validate';
