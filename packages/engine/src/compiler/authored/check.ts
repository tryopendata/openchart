/** Runs one generated rule over an authored document and shapes the internal report. */
import type { ValidationError } from '../types';
import type { AuthoredReport } from './contract';
import type { Issue } from './issues';
import type { RuleRef } from './rule';
import { visit, type Walk } from './walk';

// Two closed parts of one allOf can both flag the same key; report it once.
function distinct(issues: readonly Issue[]): ValidationError[] {
  const seen = new Set<string>();
  const errors: ValidationError[] = [];
  for (const { code, path, message, suggestion } of issues) {
    const key = `${path}\0${code}\0${message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    errors.push({ code, path, message, suggestion });
  }
  return errors;
}

/**
 * Checks an authored document against a generated rule without changing it. Unknown paths list
 * only undeclared keys on closed objects whose union alternative was identified.
 */
export function checkAuthored(rule: RuleRef, input: unknown): AuthoredReport {
  const walk: Walk = { issues: [], unknown: [], ancestors: new Set() };
  visit(rule, input, '', walk);
  return { errors: distinct(walk.issues), unknownPaths: [...new Set(walk.unknown)] };
}
