/**
 * The appearance one chart mount has committed: explicit theme options, the accepted
 * publisher sample and the measurement both imply. A render action prepares a candidate
 * from these inputs, compiles against it, and commits it only once the layout is accepted,
 * so a rejected update never leaves its theme, mode, host values or font behind.
 */

import type {
  ChartSpec,
  CompileOptions,
  DarkMode,
  LayerSpec,
  MeasureTextFn,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { isLayerSpec } from '@opendata-ai/openchart-core';
import type { ThemeIssue } from '@opendata-ai/openchart-core/internal';
import { resolveLayerTheme } from '@opendata-ai/openchart-engine';
import { createMeasureText } from './measure-text';
import type { HostSample } from './theme/contract';
import { readHostTheme } from './theme/host';
import { measurementTheme } from './theme/publisher';

/** Explicit appearance options, as `setTheme` and `UpdateOptions.appearance` carry them. */
export interface ChartStyle {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}

/** Everything one render action measures and compiles with. */
export interface AppearanceCandidate {
  readonly style: ChartStyle;
  readonly sample: HostSample;
  readonly fontFamily: string;
  readonly measureText: MeasureTextFn;
}

type MountSpec = ChartSpec | LayerSpec;

/** Committed appearance state for one chart mount. */
export interface ChartAppearance {
  /** The candidate behind the layout on screen. */
  readonly committed: AppearanceCandidate;
  /** Read the publisher inputs once for an action, resolving `auto` against the owning window. */
  sample(mode: DarkMode | undefined): HostSample;
  /**
   * Prepare the measurement for one action without committing anything. The committed
   * measurer is reused while the effective family is unchanged, so its width cache survives.
   */
  prepare(spec: MountSpec, style: ChartStyle, sample: HostSample): AppearanceCandidate;
  /** Accept a candidate whose layout compiled and is about to be shown. */
  commit(candidate: AppearanceCandidate): void;
}

/**
 * Create the appearance state for a chart, sampling the host once for the initial render.
 * The container must already carry its stable root classes so the sample reads the
 * cascade the chart will paint in.
 */
export function createChartAppearance(
  container: HTMLElement,
  spec: MountSpec,
  style: ChartStyle,
): ChartAppearance {
  const sample = (mode: DarkMode | undefined) => readHostTheme(container, mode);

  function prepare(
    candidate: MountSpec,
    next: ChartStyle,
    hostSample: HostSample,
    reuse?: AppearanceCandidate,
  ): AppearanceCandidate {
    // The primary leaf owns a layer's shared chrome, matching the compiler's ownership.
    const specTheme = isLayerSpec(candidate) ? resolveLayerTheme(candidate) : candidate.theme;
    const fontFamily = measurementTheme(hostSample, specTheme, next.theme).fonts.family;
    return {
      style: next,
      sample: hostSample,
      fontFamily,
      measureText:
        reuse && reuse.fontFamily === fontFamily
          ? reuse.measureText
          : createMeasureText(fontFamily, container.ownerDocument),
    };
  }

  let committed = prepare(spec, style, sample(style.darkMode));
  return {
    get committed() {
      return committed;
    },
    sample,
    prepare: (candidate, next, hostSample) => prepare(candidate, next, hostSample, committed),
    commit(candidate) {
      committed = candidate;
    },
  };
}

/** Compile inputs a candidate contributes: option theme, mode, host defaults and measurement. */
export function appearanceCompileOptions(
  candidate: AppearanceCandidate,
): Pick<CompileOptions, 'theme' | 'darkMode' | 'hostTheme' | 'measureText'> {
  return {
    theme: candidate.style.theme,
    darkMode: candidate.sample.darkMode,
    hostTheme: candidate.sample.hostTheme,
    measureText: candidate.measureText,
  };
}

/**
 * Read `UpdateOptions.appearance`. A present object replaces both fields, so `{}` clears
 * them; an omitted or non-object value keeps the current options.
 */
export function explicitStyle(appearance: unknown): ChartStyle | undefined {
  if (appearance === null || typeof appearance !== 'object') return undefined;
  const { theme, darkMode } = appearance as ChartStyle;
  return { theme, darkMode };
}

const issueKey = (issue: ThemeIssue) => `${issue.path}\u0000${issue.message}`;

/** Whether two samples would compile identically: same mode, roles and issues. */
export function sameHostSample(a: HostSample, b: HostSample): boolean {
  if (a.darkMode !== b.darkMode) return false;
  const roles = Object.keys(a.hostTheme) as (keyof typeof a.hostTheme)[];
  if (roles.length !== Object.keys(b.hostTheme).length) return false;
  if (roles.some((role) => !Object.is(a.hostTheme[role], b.hostTheme[role]))) return false;
  if (a.issues.length !== b.issues.length) return false;
  return a.issues.every((issue, index) => issueKey(issue) === issueKey(b.issues[index]!));
}

/** Issues in `next` that `previous` did not already carry, so each is reported once. */
export function newHostIssues(
  next: HostSample,
  previous: HostSample | undefined,
): HostSample['issues'] {
  const seen = new Set(previous?.issues.map(issueKey));
  return next.issues.filter((issue) => !seen.has(issueKey(issue)));
}
