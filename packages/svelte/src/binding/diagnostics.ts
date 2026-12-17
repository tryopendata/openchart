/**
 * Warning and diagnostic sinks for a mount, created once per instance.
 *
 * Most vanilla mounts decide at creation whether a structured `onDiagnostic` listener
 * exists, so these sinks are installed for the instance's whole life and route each report
 * to whatever the component holds when it arrives. With no structured handler, theme and
 * paint fallbacks reach the warning channel with the text vanilla writes when no listener
 * is installed, and warnings with no `onWarn` reach the console. Diagnostics that only
 * have a structured form are dropped, as vanilla does.
 *
 * A chart reads `onDiagnostic` on every compile and runs its design checks only while one is
 * present, so the chart family installs the structured sink only while a listener exists.
 */

import type { CompileOptions, DesignDiagnostic } from '@opendata-ai/openchart-core';

type OnWarn = NonNullable<CompileOptions['onWarn']>;
type OnDiagnostic = NonNullable<CompileOptions['onDiagnostic']>;

/** The two optional handlers a component or hook accepts. */
export interface DiagnosticHandlers {
  onWarn?: OnWarn;
  onDiagnostic?: OnDiagnostic;
}

/** Theme issue paths the engine reports itself, with its own warning prefix. */
const ENGINE_THEME_PATHS = ['/theme/', '/options/theme/'];

/**
 * The warning vanilla writes for a diagnostic when no structured listener is installed, or
 * undefined for a diagnostic that has no warning form. Provider, component and publisher
 * CSS issues are written as path and message; a theme the engine checks itself (the spec's
 * or an unchecked option) and a paint fallback carry the engine's prefix.
 */
function fallbackWarning({ code, path, message }: DesignDiagnostic): string | undefined {
  if (code === 'paint.unresolved') return `Ignored paint at ${path}: ${message}`;
  if (code !== 'theme.invalid-override') return undefined;
  return ENGINE_THEME_PATHS.some((prefix) => path.startsWith(prefix))
    ? `Ignored theme override at ${path}: ${message}`
    : `${path}: ${message}`;
}

/**
 * Builds stable sinks that call the handlers `latest` returns at the time of each report.
 *
 * @param latest - Returns the current handlers; read on every report, so late changes apply.
 */
export function diagnosticSinks(latest: () => DiagnosticHandlers): Required<DiagnosticHandlers> {
  const onWarn: OnWarn = (message) => {
    const handler = latest().onWarn;
    if (handler) handler(message);
    else console.warn(message);
  };
  const onDiagnostic: OnDiagnostic = (diagnostic) => {
    const handler = latest().onDiagnostic;
    if (handler) return handler(diagnostic);
    const warning = fallbackWarning(diagnostic);
    if (warning !== undefined) onWarn(warning);
  };
  return { onWarn, onDiagnostic };
}
