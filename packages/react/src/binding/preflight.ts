/**
 * Compile options for checking a draft before a structural teardown. The viewport is
 * nominal and every sink is silent: only a thrown rejection matters, and the accepted
 * render reports its own warnings.
 */
export const PREFLIGHT = {
  width: 600,
  height: 400,
  onWarn() {},
  onDiagnostic() {},
} as const;
