/**
 * Runs the shared core theme check on every theme an authored spec holds (the root,
 * responsive overrides and layer children) and reports each failed leaf as a spec error at
 * its authored path. A spec theme is an authored input, so a failure rejects the spec rather
 * than falling back the way compile option and host themes do.
 *
 * The specialized validators run first and keep their messages: a path they already
 * reported, or one nested inside or around it, is not reported again.
 */
import { jsonPointer } from '@opendata-ai/openchart-core';
import { checkThemeOverrides } from '@opendata-ai/openchart-core/internal';
import type { ValidationError } from '../types';

type SpecPath = readonly (string | number)[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function overlaps(a: string, b: string): boolean {
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

function checkSpecThemes(
  spec: Record<string, unknown>,
  path: SpecPath,
  reported: readonly string[],
  errors: ValidationError[],
): void {
  if (spec.theme !== undefined) {
    const { issues } = checkThemeOverrides(spec.theme, jsonPointer(...path, 'theme'));
    for (const { path: issuePath, message, suggestion, code } of issues) {
      if (reported.some((known) => overlaps(known, issuePath))) continue;
      errors.push({ code: code ?? 'INVALID_VALUE', path: issuePath, message, suggestion });
    }
  }
  if (isRecord(spec.overrides)) {
    for (const [breakpoint, override] of Object.entries(spec.overrides))
      if (isRecord(override))
        checkSpecThemes(override, [...path, 'overrides', breakpoint], reported, errors);
  }
  if (Array.isArray(spec.layer)) {
    spec.layer.forEach((child, index) => {
      if (isRecord(child)) checkSpecThemes(child, [...path, 'layer', index], reported, errors);
    });
  }
}

/** Report every authored theme leaf the core check rejects and no earlier check reported. */
export function validateThemeSources(
  spec: Record<string, unknown>,
  errors: ValidationError[],
): void {
  checkSpecThemes(
    spec,
    [],
    errors.map((error) => error.path),
    errors,
  );
}
