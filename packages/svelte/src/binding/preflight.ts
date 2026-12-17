/**
 * Options for checking a draft with its family's typed compiler before an instance is torn
 * down. The sinks are silent: the draft is only being checked, and the mount that accepts
 * it reports its warnings itself. Validity does not depend on the viewport, so a fixed one
 * keeps the check independent of the host's layout.
 */
export const PREFLIGHT_OPTIONS = {
  width: 600,
  height: 400,
  onWarn: () => {},
  onDiagnostic: () => {},
};
