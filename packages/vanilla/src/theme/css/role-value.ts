/**
 * Turns one publisher variable into the concrete value its role kind needs:
 * pixels for lengths, a number for weights, sRGB for colors and the font list
 * as written for families. Which probes a kind needs and how their computed
 * results become a value are kept together here; bounds, opacity and font
 * safety are left to core's host snapshot check.
 */

import type { HostRole } from '@opendata-ai/openchart-core/internal';
import { formatConcreteColor, parseComputedColor } from './color';
import type { ProbeRequest } from './probe';

/** A role's concrete value, or why the variable could not supply one. */
export type RoleValue = { readonly value: string | number } | { readonly problem: string };

const PIXELS = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px$/i;
const PLAIN_NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

/** What each kind's issue suggests writing instead. */
export const ROLE_SUGGESTIONS: Record<HostRole['kind'], string> = {
  color: 'Use a CSS color such as #1b2025 or oklch(0.3 0.02 230).',
  surface: 'Use an opaque CSS color such as #ffffff.',
  family: 'Use a font list such as "Inter", system-ui, sans-serif.',
  length: 'Use a px, rem or em length such as 1.5rem.',
  weight: 'Use a numeric font weight such as 600.',
  number: 'Use a plain number such as 1.2.',
};

/**
 * The declarations that resolve `raw` for a role of `kind`. Lengths resolve
 * through `letter-spacing`, which accepts negative values and computes to px
 * against the host's font size. Colors are asked for twice: mixed into sRGB,
 * which converts modern spaces, and plain, for browsers without color-mix().
 */
export function probesFor(kind: HostRole['kind'], raw: string): ProbeRequest[] {
  switch (kind) {
    case 'length':
      return raw.includes('%') ? [] : [{ property: 'letter-spacing', value: raw }];
    case 'weight':
      return [{ property: 'font-weight', value: raw }];
    case 'color':
    case 'surface':
      return [
        { property: 'color', value: `color-mix(in srgb, ${raw} 100%, transparent)` },
        { property: 'color', value: raw },
      ];
    default:
      return [];
  }
}

function lengthValue(raw: string, [computed]: readonly (string | undefined)[]): RoleValue {
  if (raw.includes('%'))
    return { problem: 'uses a percentage, which has no reference size for a theme role' };
  if (computed === undefined) return { problem: 'is not a CSS length' };
  // Both Chromium and WebKit serialize zero letter spacing as normal.
  // Keep the keyword itself invalid, including CSS-wide keywords.
  if (
    computed === 'normal' &&
    /^(?:[-+.\d]|(?:calc|min|max|clamp|round|mod|rem|abs|sign|hypot)\()/i.test(raw)
  )
    return { value: 0 };
  if (!PIXELS.test(computed)) return { problem: 'did not resolve to pixels' };
  return { value: Number.parseFloat(computed) };
}

function weightValue([computed]: readonly (string | undefined)[]): RoleValue {
  if (computed === undefined) return { problem: 'is not a font weight' };
  if (!PLAIN_NUMBER.test(computed)) return { problem: 'did not resolve to a numeric weight' };
  return { value: Number(computed) };
}

function colorValue([mixed, plain]: readonly (string | undefined)[]): RoleValue {
  if (mixed === undefined && plain === undefined)
    return { problem: 'is not a color this browser supports' };
  const parsed =
    (mixed !== undefined ? parseComputedColor(mixed) : undefined) ??
    (plain !== undefined ? parseComputedColor(plain) : undefined);
  return parsed ? { value: formatConcreteColor(parsed) } : { problem: 'did not resolve to sRGB' };
}

/**
 * The concrete value for a role of `kind` given the raw variable text and the
 * computed results of `probesFor(kind, raw)`, in the same order.
 */
export function roleValue(
  kind: HostRole['kind'],
  raw: string,
  computed: readonly (string | undefined)[],
): RoleValue {
  switch (kind) {
    case 'length':
      return lengthValue(raw, computed);
    case 'weight':
      return weightValue(computed);
    case 'color':
    case 'surface':
      return colorValue(computed);
    case 'family':
      return { value: raw };
    case 'number':
      return PLAIN_NUMBER.test(raw) ? { value: Number(raw) } : { problem: 'is not a number' };
  }
}
