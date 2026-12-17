/** Immutable render candidates for mounts that compile a single spec into a settled view. */
import type {
  CompileOptions,
  DarkMode,
  ResolvedTheme,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { checkThemeOverrides } from '@opendata-ai/openchart-core/internal';
import { samePlainData } from '../binding/plain-data';
import { createMeasureText } from '../measure-text';
import { adapterIssues } from './adapter';
import type { HostSample, HostSubscription } from './contract';
import { readHostTheme } from './host';
import { type PaintSample, readPaint } from './paint';
import { measurementTheme, sameHostSample } from './publisher';
import { subscribeHostTheme } from './subscription';

/** Mount overrides applied together. Omitted fields revert to the underlying theme and default mode. */
export interface AppearanceOptions {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}

/** Omit `appearance` to keep the committed overrides. Pass `appearance: {}` to clear both. */
export interface AppearanceUpdate {
  appearance?: AppearanceOptions;
}

export interface Appearance<S> extends HostSample, PaintSample<S> {
  /** Original inputs survive substitution and can be sampled in a different publisher scope. */
  readonly source: S;
  readonly themeOf?: (value: S) => ThemeConfig | undefined;
  readonly options: AppearanceOptions;
  readonly family: string;
  readonly faces: readonly FontFace[];
  readonly compile: Pick<CompileOptions, 'theme' | 'hostTheme' | 'darkMode' | 'measureText'>;
  readonly document: Document;
}

/** Pick the two mount overrides, using the fallback for a missing or malformed options object. */
export function appearanceOptions(
  value: unknown,
  fallback: AppearanceOptions = {},
): AppearanceOptions {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return fallback;
  const { theme, darkMode } = value as AppearanceOptions;
  return { theme, darkMode };
}

/** A newly registered fallback can change the drawn face without changing a CSS token.
 * Keep face identity so replacing one loaded font with another also invalidates widths. */
function loadedFaces(doc: Document, theme: ResolvedTheme): FontFace[] {
  const faces: FontFace[] = [];
  const normalize = (name: string) =>
    name
      .trim()
      .replace(/^['"]|['"]$/g, '')
      .toLowerCase();
  const stacks = [
    theme.fonts.family,
    ...Object.values(theme.chrome).map((style) => style.fontFamily),
  ];
  const names = new Set(stacks.join(',').split(',').map(normalize));
  doc.fonts?.forEach?.((face) => {
    if (face.status === 'loaded' && names.has(normalize(face.family))) faces.push(face);
  });
  return faces;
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
  const theme = measurementTheme(
    sample,
    themeOf ? themeOf(paint.spec) : paint.spec?.theme,
    paint.theme,
  );
  const { family } = theme.fonts;
  const document = host.ownerDocument;
  const loaded = loadedFaces(document, theme);
  const faces =
    previous &&
    previous.faces.length === loaded.length &&
    loaded.every((face, i) => face === previous.faces[i])
      ? previous.faces
      : loaded;
  const measureText =
    previous?.family === family && previous.document === document && faces === previous.faces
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
    faces,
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
  return (
    a.faces === b.faces &&
    a.document === b.document &&
    a.paintKey === b.paintKey &&
    sameHostSample(a, b)
  );
}

/** A passive redraw of accepted inputs must not repeat the original compile diagnostics. */
export function redrawsAppearance<S>(next: Appearance<S>, previous?: Appearance<S>): boolean {
  if (!previous) return false;
  if (previous === next) return true;
  if (
    next.source !== previous.source ||
    next.paintKey !== previous.paintKey ||
    !sameHostSample(previous, next)
  )
    return false;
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
