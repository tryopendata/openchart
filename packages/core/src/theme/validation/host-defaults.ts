/**
 * Checks for a normalized host snapshot: concrete values keyed by the
 * registry's public CSS names. Each role is accepted or dropped on its own,
 * so one unusable publisher value never hides the others.
 */

import { encodePointerToken } from '../../helpers/json-pointer';
import { HOST_ROLES, type HostRole, type HostThemeDefaults } from '../../styles/host-roles';
import { type CheckContext, isRecord, report } from './shape';
import { concreteColorProblem, concreteFontProblem, isPrototypeKey, numberProblem } from './values';

const SUGGESTIONS: Record<HostRole['kind'], string> = {
  color: 'Use a concrete color such as "#1b2025" or "rgb(27 32 37)".',
  surface: 'Use an opaque concrete color such as "#ffffff".',
  family: 'Use a font list such as "Inter", system-ui, sans-serif.',
  length: 'Use a number of CSS pixels.',
  weight: 'Use a numeric font weight such as 600.',
  number: 'Use a finite number.',
};

function roleProblem(role: HostRole, value: unknown): string | undefined {
  switch (role.kind) {
    case 'color':
      return concreteColorProblem(value);
    case 'surface':
      return concreteColorProblem(value, true);
    case 'family':
      return concreteFontProblem(value);
    default:
      return numberProblem(value, {
        min: role.min ?? Number.NEGATIVE_INFINITY,
        max: role.max ?? Number.POSITIVE_INFINITY,
      });
  }
}

/** Accepted host roles from `input`, reporting each unusable or unknown entry. */
export function checkHostEntries(
  input: unknown,
  context: CheckContext,
): HostThemeDefaults | undefined {
  if (!isRecord(input)) {
    report(
      context,
      [],
      'Host defaults must be an object keyed by CSS names.',
      'Use an object such as { "--oc-text": "#1b2025" }.',
    );
    return undefined;
  }
  const accepted: Record<string, unknown> = {};
  for (const name of Object.keys(input)) {
    const value = input[name];
    if (value === undefined) continue;
    const role =
      !isPrototypeKey(name) && Object.hasOwn(HOST_ROLES, name)
        ? (HOST_ROLES as Record<string, HostRole>)[name]
        : undefined;
    const at = `${context.prefix}/${encodePointerToken(name)}`;
    if (!role) {
      context.issues.push({
        path: at,
        message: `${name} is not a publisher theme role.`,
        suggestion: 'Use a role listed in docs/theme-roles.md.',
      });
      continue;
    }
    const problem = roleProblem(role, value);
    if (problem)
      context.issues.push({
        path: at,
        message: `${name} ${problem}.`,
        suggestion: SUGGESTIONS[role.kind],
      });
    else accepted[name] = value;
  }
  return accepted as HostThemeDefaults;
}
