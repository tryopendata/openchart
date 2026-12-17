/**
 * Warning and diagnostic sinks for mounts. Structured diagnostics go to `onDiagnostic` when
 * the host installed one; otherwise the engine formats each as a warning for `onWarn`, and
 * without `onWarn` the warning goes to the console.
 */
import type { CompileOptions } from '@opendata-ai/openchart-core';
import type { StableCallback } from '@opendata-ai/openchart-vanilla';

/** The callbacks every family forwards. */
export type DiagnosticCallbacks = {
  onWarn?: (message: string) => void;
  onDiagnostic?: CompileOptions['onDiagnostic'];
};

/** Reads `console.warn` per call, so a later spy or replacement still receives warnings. */
export function warnToConsole(message: string): void {
  console.warn(message);
}

/**
 * The callbacks to hand the binding on every sync. `onWarn` always holds a function so a
 * warning is never dropped.
 */
export function diagnosticCallbacks(
  host: DiagnosticCallbacks,
): Required<Pick<DiagnosticCallbacks, 'onWarn'>> & DiagnosticCallbacks {
  return { onWarn: host.onWarn ?? warnToConsole, onDiagnostic: host.onDiagnostic };
}

/**
 * Whether the host listens for structured diagnostics. Mounts choose between the two sinks
 * at creation, so this belongs in a family's structure: adding or removing the listener
 * recreates the mount, keeping its entrance status.
 */
export function listensForDiagnostics(host: DiagnosticCallbacks): boolean {
  return typeof host.onDiagnostic === 'function';
}

/** The mount options for the two sinks, from the binding's stable callback wrappers. */
export function diagnosticSinks(
  callback: <K extends keyof DiagnosticCallbacks>(
    key: K,
  ) => StableCallback<NonNullable<DiagnosticCallbacks[K]>>,
  structured: boolean | undefined,
): DiagnosticCallbacks {
  return {
    onWarn: callback('onWarn'),
    onDiagnostic: structured ? callback('onDiagnostic') : undefined,
  };
}
