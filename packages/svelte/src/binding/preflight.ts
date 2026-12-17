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

/**
 * Structural key for a family whose spec carries none. The binding checks any draft that
 * isn't an object with the family's compiler before the mount sees it, so a null or
 * primitive root gets the family's `Invalid spec:` error instead of a native one.
 */
export function noSpecStructure(): undefined {
  return undefined;
}
