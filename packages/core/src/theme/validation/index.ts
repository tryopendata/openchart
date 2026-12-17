/**
 * Checks for one theme source before it is merged with any other: an
 * authored `ThemeConfig` (spec, option, provider or component) or a
 * normalized host snapshot. Each returns the usable part of its input and an
 * issue per rejected leaf, and never throws or modifies the input.
 */

import type { HostThemeDefaults } from '../../styles/host-roles';
import type { ThemeConfig } from '../../types/spec';
import { checkHostEntries } from './host-defaults';
import { type CheckContext, REJECT, type ThemeIssue } from './shape';
import { themeConfigCheck } from './theme-overrides';

export type { ThemeIssue } from './shape';

/** The usable part of one source and why the rest was left out. */
export interface CheckedTheme<T> {
  /** The input itself when it has no issues, otherwise a copy without the rejected leaves. */
  value: T | undefined;
  issues: ThemeIssue[];
}

/**
 * Run `check` on untrusted input. A value that throws while being read (a
 * hostile getter or proxy) is unusable as a whole, so the source is dropped
 * with one issue at its root.
 */
function inspect<T>(
  input: unknown,
  prefix: string,
  check: (context: CheckContext) => unknown,
): CheckedTheme<T> {
  if (input === undefined) return { value: undefined, issues: [] };
  const context: CheckContext = { prefix, issues: [], ancestors: new Set() };
  try {
    const checked = check(context);
    if (context.issues.length === 0) return { value: input as T, issues: [] };
    return { value: checked === REJECT ? undefined : (checked as T), issues: context.issues };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      value: undefined,
      issues: [
        {
          path: prefix,
          message: `The theme could not be read: ${reason}.`,
          suggestion: 'Pass plain JSON data.',
        },
      ],
    };
  }
}

/**
 * Check one unmerged authored theme. Issue paths start with `prefix`, such
 * as `/theme`, `/options/theme` or `/layer/0/theme`.
 */
export function checkThemeOverrides(input: unknown, prefix: string): CheckedTheme<ThemeConfig> {
  return inspect(input, prefix, (context) => themeConfigCheck()(input, [], context));
}

/** Check one normalized host snapshot for the selected mode, such as `/hostTheme`. */
export function checkHostDefaults(input: unknown, prefix: string): CheckedTheme<HostThemeDefaults> {
  return inspect(input, prefix, (context) => checkHostEntries(input, context) ?? REJECT);
}
