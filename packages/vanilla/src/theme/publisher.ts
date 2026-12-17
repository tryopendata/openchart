import type { CompileOptions, ResolvedTheme, ThemeConfig } from '@opendata-ai/openchart-core';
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
