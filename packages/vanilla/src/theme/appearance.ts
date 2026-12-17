/** Immutable render candidates for mounts that compile a single spec into a settled view. */
import type { CompileOptions, DarkMode, ThemeConfig } from '@opendata-ai/openchart-core';
import { checkThemeOverrides } from '@opendata-ai/openchart-core/internal';
import { samePlainData } from '../binding/plain-data';
import { createMeasureText } from '../measure-text';
import { adapterIssues } from './adapter';
import type { HostSample, HostSubscription } from './contract';
import { readHostTheme } from './host';
import { type PaintSample, readPaint } from './paint';
import { measurementTheme, sameHostSample } from './publisher';
import { subscribeHostTheme } from './subscription';

export interface AppearanceOptions {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}
export interface AppearanceUpdate {
  appearance?: AppearanceOptions;
}

export interface Appearance<S> extends HostSample, PaintSample<S> {
  /** Original inputs survive substitution and can be sampled in a different publisher scope. */
  readonly source: S;
  readonly themeOf?: (value: S) => ThemeConfig | undefined;
  readonly options: AppearanceOptions;
  readonly family: string;
  readonly compile: Pick<CompileOptions, 'theme' | 'hostTheme' | 'darkMode' | 'measureText'>;
  readonly document: Document;
}

export function appearanceOptions(
  value: unknown,
  fallback: AppearanceOptions = {},
): AppearanceOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const { theme, darkMode } = value as AppearanceOptions;
  return { theme, darkMode };
}

/** Read once per action, before drawing. Reuse measurements only in the same document. */
export function readAppearance<S extends { theme?: ThemeConfig }>(
  host: HTMLElement,
  source: S,
  options: AppearanceOptions,
  previous?: Appearance<S>,
  themeOf = previous?.themeOf,
): Appearance<S> {
  const sample = readHostTheme(host, options.darkMode);
  const issues = adapterIssues(options.theme);
  const paint = readPaint(host, source, options.theme, sample);
  const family = measurementTheme(
    sample,
    themeOf ? themeOf(paint.spec) : paint.spec?.theme,
    paint.theme,
  ).fonts.family;
  const document = host.ownerDocument;
  const measureText =
    previous?.family === family && previous.document === document
      ? previous.compile.measureText
      : createMeasureText(family, document);
  return {
    ...sample,
    issues: issues ? [...sample.issues, ...issues] : sample.issues,
    ...paint,
    source,
    themeOf,
    options,
    family,
    document,
    compile: {
      theme: paint.theme,
      hostTheme: sample.hostTheme,
      darkMode: sample.darkMode,
      measureText,
    },
  };
}

/** Compare re-samples of the same authored inputs only. */
export function sameAppearance<S>(a: Appearance<S>, b: Appearance<S>): boolean {
  return a.document === b.document && a.paintKey === b.paintKey && sameHostSample(a, b);
}

/** A passive redraw of accepted inputs must not repeat the original compile diagnostics. */
export function redrawsAppearance<S>(next: Appearance<S>, previous?: Appearance<S>): boolean {
  if (!previous) return false;
  if (previous === next) return true;
  if (next.source !== previous.source || !sameAppearance(previous, next)) return false;
  const a = previous.options;
  const b = next.options;
  if (a.darkMode !== b.darkMode) return false;
  // Compare only checked leaves and their issues. Raw overrides may contain throwing getters.
  return (
    a.theme === b.theme ||
    samePlainData(
      checkThemeOverrides(a.theme, '/options/theme'),
      checkThemeOverrides(b.theme, '/options/theme'),
    )
  );
}

/** One subscription per accepted mount. Use rebind after explicit commits, dispose on teardown. */
export function watchAppearance<S extends { theme?: ThemeConfig }>(
  host: HTMLElement,
  current: () => Appearance<S>,
  accept: (next: Appearance<S>) => void,
): HostSubscription {
  return subscribeHostTheme(host, {
    mode: () => current().options.darkMode,
    sample() {
      const old = current();
      return readAppearance(host, old.source, old.options, old);
    },
    commit(next: Appearance<S>) {
      if (!sameAppearance(current(), next)) accept(next);
    },
  });
}
