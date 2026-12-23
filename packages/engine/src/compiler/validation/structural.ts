/**
 * Reconcile structural diagnostics before expanding an authored document.
 *
 * The generated check reports every grammar violation with a generic message. Retired fields,
 * mark options a mark does not take and the old graph stagger object already have targeted
 * diagnostics that name the replacement, so those replace the generic errors they explain.
 */
import type { AuthoredCheck } from '../authored/contract';
import { canExplainInvalidInput } from '../authored/safe-diagnostics';
import { collectRemovedSpecErrors } from '../removed-spec-fields';
import type { ValidationError } from '../types';
import { collectSpecMarkOptionErrors, invalidSpecError, isSpecObject } from './collect';
import { graphStaggerError } from './common-fields';

/** A targeted diagnostic and the authored subtree whose generic structural errors it explains. */
export interface TargetedDiagnostic {
  readonly error: ValidationError;
  /** JSON Pointer of the subtree; '' explains the whole document. */
  readonly scope: string;
}

// A targeted error explains its own subtree, and a generic error at an ancestor whose
// alternative it decided, such as an annotation union rejected for a retired type.
function related(path: string, scope: string): boolean {
  return path === scope || path.startsWith(`${scope}/`) || scope.startsWith(`${path}/`);
}

function errorKey(error: ValidationError): string {
  return `${error.path}\0${error.code}\0${error.message}`;
}

/**
 * Keep each targeted diagnostic and drop the generic errors inside or above its subtree. A
 * targeted error already in the list keeps its place; one that is missing is reported first.
 */
export function preferTargeted(
  errors: readonly ValidationError[],
  targeted: readonly TargetedDiagnostic[],
): ValidationError[] {
  const targetedKeys = new Set(targeted.map(({ error }) => errorKey(error)));
  const kept = errors.filter(
    (error) =>
      targetedKeys.has(errorKey(error)) ||
      !targeted.some(({ scope }) => scope === '' || related(error.path, scope)),
  );
  const keptKeys = new Set(kept.map(errorKey));
  const missing = targeted
    .map(({ error }) => error)
    .filter((error) => !keptKeys.has(errorKey(error)));
  return distinctErrors([...missing, ...kept]);
}

export function distinctErrors(errors: readonly ValidationError[]): ValidationError[] {
  const seen = new Set<string>();
  return errors.filter((error) => {
    const key = errorKey(error);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function graphStagger(spec: Record<string, unknown>): TargetedDiagnostic[] {
  if (spec.type !== 'graph' || !isSpecObject(spec.animation)) return [];
  const enter = spec.animation.enter;
  const error = isSpecObject(enter) ? graphStaggerError(enter.stagger) : undefined;
  return error ? [{ error, scope: error.path }] : [];
}

/** Targeted diagnostics every family shares, each scoped to the field it names. */
function compatibilityDiagnostics(spec: Record<string, unknown>): TargetedDiagnostic[] {
  const scoped = (error: ValidationError) => ({ error, scope: error.path });
  return [
    ...collectRemovedSpecErrors(spec).map(scoped),
    ...collectSpecMarkOptionErrors(spec).map(scoped),
    ...graphStagger(spec),
  ];
}

/**
 * The family's semantic errors for a raw document that failed its grammar. Each validator must
 * tolerate any value the grammar rejected.
 */
export type ExplainStructure = (spec: Record<string, unknown>) => ValidationError[];

/** One family's targeted diagnostics for names its grammar rejects. */
export type ExplainTargeted = (spec: Record<string, unknown>) => TargetedDiagnostic[];

// A semantic error explains a structural error at its pointer or below it, and a wrong type at
// an ancestor, which it describes more precisely. An unknown key above it stays reported.
function covers(semantic: ValidationError, structural: ValidationError): boolean {
  if (structural.path === semantic.path || structural.path.startsWith(`${semantic.path}/`))
    return true;
  return structural.code === 'INVALID_TYPE' && semantic.path.startsWith(`${structural.path}/`);
}

/**
 * The family's semantic errors in their own order, then each structural error no semantic error
 * covers. So "data does not fetch remote data" replaces the generic unknown `data/url`, and a
 * data-dependent error such as a missing column is still reported.
 */
function withSemantic(
  structural: readonly ValidationError[],
  semantic: readonly ValidationError[],
): ValidationError[] {
  const uncovered = structural.filter(
    (error) => !semantic.some((candidate) => covers(candidate, error)),
  );
  return distinctErrors([...semantic, ...uncovered]);
}

/**
 * Collect the original JSON Pointers and preserve targeted compatibility guidance. A retired
 * field is reported even where the grammar still accepts its shape, so it never reaches sugar.
 * With `explain`, a failing document also gets the family's semantic errors, so a structural
 * failure never hides a targeted or data-dependent diagnostic. `repairs` adds one family's own
 * targeted diagnostics to the shared compatibility guidance.
 */
export function structuralErrors(
  spec: Record<string, unknown>,
  check: AuthoredCheck,
  explain?: ExplainStructure,
  dispatch?: () => TargetedDiagnostic[],
  repairs?: ExplainTargeted,
): ValidationError[] {
  const grammar = check(spec).errors;
  // Compatibility and dispatch diagnostics also inspect and format rejected fields.
  if (grammar.length && !canExplainInvalidInput(spec)) return grammar;
  const targeted = [...compatibilityDiagnostics(spec), ...(repairs?.(spec) ?? [])];
  const errors = preferTargeted(grammar, targeted);
  const explained = errors.length && explain ? withSemantic(errors, explain(spec)) : errors;
  return dispatch ? preferTargeted(explained, dispatch()) : explained;
}

/**
 * Reject invalid raw input before a rewrite can discard a key.
 * @throws {Error} When an authored field violates its family's grammar.
 */
export function assertStructure(
  spec: Record<string, unknown>,
  check: AuthoredCheck,
  explain?: ExplainStructure,
  repairs?: ExplainTargeted,
): void {
  const errors = structuralErrors(spec, check, explain, undefined, repairs);
  if (errors.length) throw invalidSpecError(errors);
}
