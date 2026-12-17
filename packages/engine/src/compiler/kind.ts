/**
 * Typed compile path: validate and normalize a spec of one known kind.
 *
 * The generic `compile()` dispatches on the spec's shape at runtime, so it
 * references every kind's validator and normalizer. A caller that already
 * knows its kind (compileSankey, compileTable, ...) passes it here instead,
 * and a bundler drops the rest.
 *
 * Authored input is checked against its family's grammar exactly once, on the
 * raw object, before any expansion can rename or drop a key. Specs a compiler
 * derives from checked input (playback frames, expanded sugar) go through
 * `normalizeCheckedKind`, which keeps the semantic checks but skips that pass.
 */

import type { AuthoredCheck } from './authored/contract';
import { warnAboutAnnotationIds } from './normalize';
import type { ValidationError } from './types';
import {
  collectSpecErrors,
  invalidSpecError,
  isSpecObject,
  nonObjectSpecError,
} from './validation/collect';
import { assertStructure } from './validation/structural';

export interface SpecKind<Authored, Normalized> {
  /** The spec's `type` discriminator, e.g. 'sankey'. */
  readonly type: string;
  /** Only the schema for this family belongs in its standalone bundle. */
  readonly check: AuthoredCheck;
  /** The type's validator, as called by validateSpec. */
  readonly validate: (spec: Record<string, unknown>, errors: ValidationError[]) => void;
  /** The type's normalizer, as called by normalizeSpec. */
  readonly normalize: (spec: Authored, warnings: string[]) => Normalized;
}

/** Rewrites checked authored input into the form the kind's validator reads. */
export type ExpandAuthored = (authored: Record<string, unknown>) => Record<string, unknown>;

/**
 * Check the input before sugar can report errors for a different kind.
 * @throws {Error} "Invalid spec" when the input is not an object, or `wrongTypeMessage`
 * when its `type` names another kind.
 */
export function assertKindType(
  spec: unknown,
  type: string,
  wrongTypeMessage: string,
): asserts spec is Record<string, unknown> {
  if (!isSpecObject(spec)) throw invalidSpecError([nonObjectSpecError()]);
  if (spec.type !== type) {
    // Keep the compiler recommendation verbatim while letting adapters
    // recognize a rejected edit and retain the last accepted view.
    const code =
      spec.type === undefined
        ? 'MISSING_FIELD'
        : typeof spec.type === 'string'
          ? 'INVALID_VALUE'
          : 'INVALID_TYPE';
    throw invalidSpecError(
      [
        {
          code,
          path: '/type',
          message: wrongTypeMessage,
          suggestion: `Set type to "${type}".`,
        },
      ],
      wrongTypeMessage,
    );
  }
}

function semanticErrors(
  spec: Record<string, unknown>,
  kind: Pick<SpecKind<unknown, unknown>, 'type' | 'validate'>,
): ValidationError[] {
  return collectSpecErrors(spec, kind.type, (obj, bodyErrors) => {
    kind.validate(obj, bodyErrors);
    return undefined;
  });
}

/**
 * Check raw input of one kind: the discriminator first, so a wrong kind keeps its
 * compiler suggestion, then the family's grammar at the authored JSON Pointers.
 * @throws {Error} What `assertKindType` throws, or "Invalid spec" listing every
 * structural error, in the kind's own words where its validator covers the field.
 */
export function assertAuthoredKind<Authored, Normalized>(
  spec: unknown,
  kind: SpecKind<Authored, Normalized>,
  wrongTypeMessage: string,
): asserts spec is Record<string, unknown> {
  assertKindType(spec, kind.type, wrongTypeMessage);
  assertStructure(spec, kind.check, (raw) => semanticErrors(raw, kind));
}

/**
 * Validate the semantics of and normalize a spec whose authored source already
 * passed `assertAuthoredKind`. Callers must not hand it unchecked input.
 * @throws {Error} "Invalid spec" listing the kind's semantic errors.
 */
export function normalizeCheckedKind<Authored, Normalized>(
  spec: Record<string, unknown>,
  kind: SpecKind<Authored, Normalized>,
): { spec: Normalized; warnings: string[] } {
  const errors = semanticErrors(spec, kind);
  if (errors.length) throw invalidSpecError(errors);

  const warnings: string[] = [];
  warnAboutAnnotationIds(spec.annotations, warnings);
  // The discriminator and the kind's validator establish the authored type.
  return { spec: kind.normalize(spec as Authored, warnings), warnings };
}

/**
 * Validate and normalize raw input of one known kind. `expand` runs after the
 * structural check, so sugar it rewrites is still checked where it was authored.
 * @throws {Error} What `assertAuthoredKind` and `normalizeCheckedKind` throw.
 */
export function compileKind<Authored, Normalized>(
  spec: unknown,
  kind: SpecKind<Authored, Normalized>,
  wrongTypeMessage: string,
  expand?: ExpandAuthored,
): { spec: Normalized; warnings: string[] } {
  assertAuthoredKind(spec, kind, wrongTypeMessage);
  return normalizeCheckedKind(expand ? expand(spec) : spec, kind);
}
