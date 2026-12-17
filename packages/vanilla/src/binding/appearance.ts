/** Carry adapter diagnostics through a retry without inspecting every row for theme metadata. */
import { adapterIssues, copyAdapterIssues } from '../theme/adapter';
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
