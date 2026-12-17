/**
 * Warning and diagnostic sinks a mount receives once and keeps for its whole life.
 *
 * Most mounts decide at creation whether a structured listener exists, so following the
 * presence of `onDiagnostic` would mean a new instance, losing focus, camera and playback.
 * These sinks are always installed instead and route each report to the handlers the host
 * holds when it arrives. Without a structured handler, theme and paint fallbacks reach
 * `onWarn` with the text vanilla writes when no listener is installed, and other
 * structured-only diagnostics are dropped as vanilla drops them. Without `onWarn`, warnings
 * go to the console.
 *
 * A chart reads `onDiagnostic` on every compile and runs its design checks only while one is
 * present, so the chart family passes the listener through a getter instead.
 */
import type { CompileOptions, DesignDiagnostic } from '@opendata-ai/openchart-core';
import type { StableCallback } from '@opendata-ai/openchart-vanilla';

type OnWarn = (message: string) => void;
type OnDiagnostic = NonNullable<CompileOptions['onDiagnostic']>;

/** The optional handlers a component or composable accepts. */
export interface DiagnosticHandlers {
  onWarn?: OnWarn;
  onDiagnostic?: OnDiagnostic;
}

/** The binding's callback entries for the two sinks. Both always hold a function. */
export type DiagnosticCallbacks = {
  onWarn: OnWarn;
  onDiagnostic: OnDiagnostic;
};

/** Reads `console.warn` per call, so a later spy or replacement still receives warnings. */
export function warnToConsole(message: string): void {
  console.warn(message);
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

/** The callbacks to hand the binding on every sync. */
export function diagnosticCallbacks(host: DiagnosticHandlers): DiagnosticCallbacks {
  const onWarn = host.onWarn ?? warnToConsole;
  return {
    onWarn,
    onDiagnostic:
      host.onDiagnostic ??
      ((diagnostic) => {
        const warning = fallbackWarning(diagnostic);
        if (warning !== undefined) onWarn(warning);
      }),
  };
}

/** Whether the host supplies a structured listener right now. */
export function listensForDiagnostics(host: DiagnosticHandlers): boolean {
  return typeof host.onDiagnostic === 'function';
}

/** The mount options for both sinks, from the binding's stable callback wrappers. */
export function diagnosticSinks(
  callback: <K extends keyof DiagnosticCallbacks>(
    key: K,
  ) => StableCallback<NonNullable<DiagnosticCallbacks[K]>>,
): DiagnosticCallbacks {
  return { onWarn: callback('onWarn'), onDiagnostic: callback('onDiagnostic') };
}
