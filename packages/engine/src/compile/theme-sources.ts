/**
 * The one checked path from theme sources to a resolved theme, for every headless family.
 *
 * Non-spec sources (compile option `theme` and the host snapshot `hostTheme`) are checked
 * before they are combined: an invalid leaf is dropped so the next lower source shows
 * through, and the issue is reported as a structured warning. Spec themes are not checked
 * here; `validateSpec` rejects them with their authored path before compilation starts.
 *
 * Checking never reports. A public entry point wraps its whole operation in
 * `reportThemeSources`, which reports each issue once, after the operation succeeds, with the
 * viewport it produced. Retries, layer leaves, facet panels and playback frames all resolve
 * through `resolveCompileTheme` and so never repeat a warning.
 */
import type {
  CompileOptions,
  DesignDiagnostic,
  HostThemeDefaults,
  ResolvedTheme,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import {
  checkHostDefaults,
  checkThemeOverrides,
  resolveThemeScope,
  type ThemeIssue,
} from '@opendata-ai/openchart-core/internal';
import { localeWarnings } from '../compiler/validation/locale';

/** Diagnostic code for a non-spec theme leaf that failed its check and was ignored. */
export const THEME_ISSUE_CODE = 'theme.invalid-override';
/** JSON Pointer prefix of the compile option theme. */
export const OPTION_THEME_PATH = '/options/theme';
/** JSON Pointer prefix of the normalized host snapshot. */
export const HOST_THEME_PATH = '/hostTheme';

type ThemeSourceOptions = Pick<CompileOptions, 'theme' | 'hostTheme'>;

interface CheckedThemeSources {
  theme: ThemeConfig | undefined;
  hostTheme: HostThemeDefaults | undefined;
  issues: ThemeIssue[];
}

/** Check the option theme and host snapshot independently, without merging or reporting. */
export function checkThemeSources(options: ThemeSourceOptions): CheckedThemeSources {
  const theme = checkThemeOverrides(options.theme, OPTION_THEME_PATH);
  const hostTheme = checkHostDefaults(options.hostTheme, HOST_THEME_PATH);
  return {
    theme: theme.value,
    hostTheme: hostTheme.value,
    issues: [...hostTheme.issues, ...theme.issues],
  };
}

/**
 * Resolve one theme scope from low to high priority: built-ins, host snapshot, spec theme,
 * option theme, then the spec locale. Dark mode is resolved inside the scope, once.
 */
export function resolveCompileTheme(
  specTheme: ThemeConfig | undefined,
  options: ThemeSourceOptions & Pick<CompileOptions, 'darkMode'>,
  specLocale?: string,
): ResolvedTheme {
  const { theme, hostTheme } = (options as ReportingOptions)[REPORTING]
    ? options
    : checkThemeSources(options);
  return resolveThemeScope({
    specTheme,
    theme,
    hostTheme,
    darkMode: options.darkMode,
    locale: specLocale,
  });
}

/** Marks options inside an operation that already reports its theme sources. */
const REPORTING = Symbol('openchart.themeSourcesReported');
type ReportingOptions = { [REPORTING]?: true };

type Viewport = DesignDiagnostic['viewport'];
type ThemeSinks = Pick<CompileOptions, 'onDiagnostic' | 'onWarn'>;

// Preparation can report issues before a viewport exists. Both routes share the
// order, paths and warning text, leaving locale-specific fallback to the caller.
export function themeIssueMessages(issues: readonly ThemeIssue[]) {
  const seen = new Set<string>();
  return issues.flatMap(({ path, message, suggestion }) => {
    if (seen.has(path)) return [];
    seen.add(path);
    const text = `${message} ${suggestion}`;
    return [{ path, text, warningText: `Ignored theme override at ${path}: ${text}` }];
  });
}

/**
 * Report checked issues: structured to `onDiagnostic` when present, otherwise as one line to
 * `onWarn`. Without either, nothing is written; the engine adds no console output.
 */
function emitThemeIssues(
  issues: readonly ThemeIssue[],
  sinks: ThemeSinks,
  viewport: Viewport,
  original: ThemeSourceOptions,
  locale: string | undefined,
): void {
  for (const { path, text, warningText } of themeIssueMessages(issues)) {
    if (sinks.onDiagnostic) {
      sinks.onDiagnostic({
        code: THEME_ISSUE_CODE,
        severity: 'warning',
        status: 'failed',
        origin: 'author',
        path,
        viewport: { width: viewport.width, height: viewport.height },
        message: text,
      });
    } else if (sinks.onWarn) {
      // Preserve the existing locale warning code and name the actual fallback.
      const warning =
        path === '/options/theme/locale' && locale
          ? localeWarnings(
              Object.getOwnPropertyDescriptor(original.theme ?? {}, 'locale')?.value,
              locale,
            )[0]
          : undefined;
      sinks.onWarn(warning ?? warningText);
    }
  }
}

/**
 * Run one public operation and, once it is accepted, report its theme issues once with the
 * viewport it laid out. A thrown error, or a result `viewportOf` maps to `undefined`, reports
 * nothing. Nested public entry points reached through the same options report nothing again.
 */
export function reportThemeSources<O extends CompileOptions, T>(
  options: O,
  run: (options: O) => T,
  viewportOf: (result: T, options: O) => Viewport | undefined,
): T {
  // JavaScript callers can supply both dimensions directly in the spec.
  if (options == null || (options as ReportingOptions)[REPORTING]) return run(options);
  const { theme, hostTheme, issues } = checkThemeSources(options);
  // Pass only checked sources to every consumer, including warnings about the
  // effective locale. Derived options retain the marker through object spread.
  const checked = {
    ...options,
    theme,
    hostTheme,
    onWarn: typeof options.onWarn === 'function' ? options.onWarn : undefined,
    onDiagnostic: typeof options.onDiagnostic === 'function' ? options.onDiagnostic : undefined,
    [REPORTING]: true,
  };
  const result = run(checked);
  if (!issues.length) return result;
  const viewport = viewportOf(result, checked);
  if (viewport)
    emitThemeIssues(
      issues,
      checked,
      viewport,
      options,
      (result as { theme?: ResolvedTheme })?.theme?.locale,
    );
  return result;
}

/** The requested size, for results that carry no dimensions of their own. */
export function requestedViewport(_result: unknown, options: CompileOptions): Viewport {
  return { width: options.width, height: options.height };
}
