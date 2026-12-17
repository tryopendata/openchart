/**
 * Warning and diagnostic sinks for a mount, created once per instance.
 *
 * Vanilla mounts decide at creation whether a structured `onDiagnostic` listener exists,
 * so these sinks are always installed and route each report to whatever the component
 * holds when it arrives. With no structured handler, theme and paint fallbacks reach the
 * warning channel as they would without one, and warnings with no `onWarn` reach the
 * console. Diagnostics that only have a structured form are dropped, as vanilla does.
 */

import type { CompileOptions } from '@opendata-ai/openchart-core';

type OnWarn = NonNullable<CompileOptions['onWarn']>;
type OnDiagnostic = NonNullable<CompileOptions['onDiagnostic']>;

/** The two optional handlers a component or hook accepts. */
export interface DiagnosticHandlers {
  onWarn?: OnWarn;
  onDiagnostic?: OnDiagnostic;
}

/** Diagnostic codes vanilla reports as a warning when no structured listener is installed. */
const WARNING_FALLBACK_PREFIXES = ['theme.', 'paint.'];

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
    if (WARNING_FALLBACK_PREFIXES.some((prefix) => diagnostic.code.startsWith(prefix)))
      onWarn(`${diagnostic.path}: ${diagnostic.message}`);
  };
  return { onWarn, onDiagnostic };
}
