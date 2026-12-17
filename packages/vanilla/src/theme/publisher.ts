import type { CompileOptions, ResolvedTheme, ThemeConfig } from '@opendata-ai/openchart-core';
import type { ThemeIssue } from '@opendata-ai/openchart-core/internal';
import { checkThemeOverrides, resolveThemeScope } from '@opendata-ai/openchart-core/internal';
import type { HostSample } from './contract';

/** Use the same priority for the initial measure function as the owning compile. */
export function measurementTheme(
  sample: HostSample,
  specTheme?: ThemeConfig,
  theme?: ThemeConfig,
): ResolvedTheme {
  return resolveThemeScope({
    hostTheme: sample.hostTheme,
    darkMode: sample.darkMode,
    specTheme: checkThemeOverrides(specTheme, '/theme').value,
    theme: checkThemeOverrides(theme, '/options/theme').value,
  });
}

/** CSS issues arise before a viewport exists. Deliver them only after successful layout. */
export function reportHostIssues(
  sample: HostSample,
  viewport: { width: number; height: number },
  options?: Pick<CompileOptions, 'onDiagnostic' | 'onWarn'>,
) {
  for (const { path, message } of sample.issues) {
    if (typeof options?.onDiagnostic === 'function')
      options.onDiagnostic({
        code: 'theme.invalid-override',
        severity: 'warning',
        origin: 'author',
        status: 'failed',
        path,
        message,
        viewport,
      });
    else if (typeof options?.onWarn === 'function') options.onWarn(`${path}: ${message}`);
  }
}

const issueKey = (issue: ThemeIssue) => `${issue.path}\u0000${issue.message}`;

/** Whether two samples would compile identically: same mode, roles and issues. */
export function sameHostSample(a: HostSample, b: HostSample): boolean {
  if (a.darkMode !== b.darkMode) return false;
  const roles = Object.keys(a.hostTheme) as (keyof typeof a.hostTheme)[];
  if (roles.length !== Object.keys(b.hostTheme).length) return false;
  if (roles.some((role) => !Object.is(a.hostTheme[role], b.hostTheme[role]))) return false;
  if (a.issues.length !== b.issues.length) return false;
  return a.issues.every((issue, index) => issueKey(issue) === issueKey(b.issues[index]!));
}

/** Issues in `next` that `previous` did not already carry, so each is reported once. */
export function newHostIssues(
  next: HostSample,
  previous: HostSample | undefined,
): HostSample['issues'] {
  const seen = new Set(previous?.issues.map(issueKey));
  return next.issues.filter((issue) => !seen.has(issueKey(issue)));
}
