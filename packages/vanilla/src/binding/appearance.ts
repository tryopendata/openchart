/** Carry adapter diagnostics through a retry without inspecting every row for theme metadata. */
import { adapterIssues, composeMountTheme, copyAdapterIssues } from '../theme/adapter';
import type { AppearanceOptions } from '../theme/appearance';
import { samePlainData, snapshotPlainData } from './plain-data';

export function sameMountAppearance(a: AppearanceOptions, b: AppearanceOptions) {
  return samePlainData(a, b) && samePlainData(adapterIssues(a.theme), adapterIssues(b.theme));
}

export function snapshotDraft<T extends { appearance: AppearanceOptions }>(value: T): T {
  const snapshot = snapshotPlainData(value);
  copyAdapterIssues(value.appearance.theme, snapshot.appearance.theme);
  return snapshot;
}

export function snapshotAppearance(appearance: AppearanceOptions) {
  return snapshotDraft({ appearance }).appearance;
}

function checkedAppearance({ theme, darkMode }: AppearanceOptions) {
  return { theme: composeMountTheme(undefined, theme), darkMode };
}

/**
 * Snapshot a refused Visualization switch across framework renders and in-place edits.
 * @returns Separate spec and appearance comparisons so a theme change can restyle
 * the accepted view without retrying an unchanged, rejected spec.
 */
export function captureMountDraft(spec: unknown, appearance: AppearanceOptions) {
  const saved = snapshotPlainData(spec);
  const look = checkedAppearance(appearance);
  return {
    matchesSpec: (next: unknown) => samePlainData(saved, next),
    matchesAppearance: (next: AppearanceOptions) =>
      sameMountAppearance(look, checkedAppearance(next)),
  };
}
