import type { HostThemeDefaults } from '../../styles/host-roles';
import type { ThemeConfig } from '../../types/spec';

export interface ThemeIssue {
  path: string;
  message: string;
  suggestion: string;
}

export interface CheckedTheme<T> {
  value: T | undefined;
  issues: ThemeIssue[];
}

/** Inspect one unmerged portable source. */
export function checkThemeOverrides(input: unknown, prefix: string): CheckedTheme<ThemeConfig> {
  if (input === undefined) return { value: undefined, issues: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return {
      value: undefined,
      issues: [
        { path: prefix, message: 'Expected a theme object.', suggestion: 'Use a theme object.' },
      ],
    };
  const theme = input as ThemeConfig;
  const title = theme.fonts?.sizes?.title;
  if (title !== undefined && !Number.isFinite(title)) {
    const sizes = { ...theme.fonts?.sizes };
    delete sizes.title;
    return {
      value: { ...theme, fonts: { ...theme.fonts, sizes } },
      issues: [
        {
          path: `${prefix}/fonts/sizes/title`,
          message: 'Expected a finite title size.',
          suggestion: 'Use a number of pixels.',
        },
      ],
    };
  }
  return { value: theme, issues: [] };
}

/** Inspect one normalized publication surface for the selected mode. */
export function checkHostDefaults(input: unknown, prefix: string): CheckedTheme<HostThemeDefaults> {
  if (input === undefined) return { value: undefined, issues: [] };
  if (!input || typeof input !== 'object' || Array.isArray(input))
    return {
      value: undefined,
      issues: [{ path: prefix, message: 'Expected host defaults.', suggestion: 'Use an object.' }],
    };
  return { value: input as HostThemeDefaults, issues: [] };
}
