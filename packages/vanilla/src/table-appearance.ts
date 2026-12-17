/**
 * The committed appearance of one table mount: its explicit theme options, the
 * publisher sample they were accepted with, and a text measurer for the font
 * that pair resolves to. A table action prepares a candidate, compiles with it,
 * and commits it only after the compile succeeds, so a rejected edit leaves the
 * last good appearance, measurement and exports in place.
 */

import type {
  CompileTableOptions,
  DarkMode,
  MeasureTextFn,
  TableSpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { createMeasureText } from './measure-text';
import type { HostSample } from './theme/contract';
import { readHostTheme } from './theme/host';
import { measurementTheme } from './theme/publisher';

/** Theme overrides and dark mode a host sets through options, `update` or `setTheme`. */
export interface TableAppearanceOptions {
  theme?: ThemeConfig;
  darkMode?: DarkMode;
}

/** One appearance a table can draw with: options, host sample and the matching measurer. */
export interface TableAppearanceState {
  readonly options: TableAppearanceOptions;
  readonly sample: HostSample;
  /** The font family measurement and font readiness use. */
  readonly family: string;
  readonly measureText: MeasureTextFn;
}

/** What a table action changes about the appearance before it compiles. */
export interface AppearanceChange {
  /** Replacement options; omitted keeps the committed ones. */
  options?: TableAppearanceOptions;
  /** A sample a subscription already read; omitted reads the host now. */
  sample?: HostSample;
}

/** The appearance owner for one table mount. */
export interface TableAppearance {
  /** The appearance the table last drew with successfully. */
  readonly committed: TableAppearanceState;
  /**
   * Build an appearance for `spec` without committing it. Reads the host CSS
   * once unless `change.sample` supplies a sample.
   */
  prepare(spec: TableSpec, change?: AppearanceChange): TableAppearanceState;
  /** Accept `state` after the table drew with it. */
  commit(state: TableAppearanceState): void;
}

/**
 * Create the appearance owner for a table in `container`, sampling the host
 * once. That first state starts out committed: if the first draw throws,
 * `createTable` throws with it and no instance ever reads it.
 */
export function createTableAppearance(
  container: HTMLElement,
  spec: TableSpec,
  initial: TableAppearanceOptions,
): TableAppearance {
  let measured: { family: string; measure: MeasureTextFn } | null = null;

  function measurerFor(family: string): MeasureTextFn {
    if (measured?.family !== family)
      measured = { family, measure: createMeasureText(family, container.ownerDocument) };
    return measured.measure;
  }

  function build(
    candidate: TableSpec,
    options: TableAppearanceOptions,
    sample: HostSample,
  ): TableAppearanceState {
    const family = measurementTheme(sample, specTheme(candidate), options.theme).fonts.family;
    return { options, sample, family, measureText: measurerFor(family) };
  }

  let committed = build(spec, initial, readHostTheme(container, initial.darkMode));

  return {
    get committed() {
      return committed;
    },
    prepare(candidate, change = {}) {
      const options = change.options ?? committed.options;
      const sample = change.sample ?? readHostTheme(container, options.darkMode);
      return build(candidate, options, sample);
    },
    commit(state) {
      committed = state;
    },
  };
}

/** Compile options that draw `state`: typed theme, host defaults, mode and measurer. */
export function appearanceCompileOptions(
  state: TableAppearanceState,
): Pick<CompileTableOptions, 'theme' | 'hostTheme' | 'darkMode' | 'measureText'> {
  return {
    theme: state.options.theme,
    hostTheme: state.sample.hostTheme,
    darkMode: state.sample.darkMode,
    measureText: state.measureText,
  };
}

/** Whether two samples would compile to the same table: mode, roles and issues. */
export function sameHostSample(a: HostSample, b: HostSample): boolean {
  if (a.darkMode !== b.darkMode) return false;
  const roles = Object.keys(a.hostTheme) as (keyof HostSample['hostTheme'])[];
  if (roles.length !== Object.keys(b.hostTheme).length) return false;
  if (roles.some((role) => a.hostTheme[role] !== b.hostTheme[role])) return false;
  return (
    a.issues.length === b.issues.length &&
    a.issues.every(
      (issue, i) => issue.path === b.issues[i]?.path && issue.message === b.issues[i]?.message,
    )
  );
}

/**
 * The candidate's own theme, without trusting its shape before validation.
 * `measurementTheme` checks the theme itself and drops malformed leaves.
 */
function specTheme(spec: TableSpec): TableSpec['theme'] {
  return spec !== null && typeof spec === 'object' ? spec.theme : undefined;
}
