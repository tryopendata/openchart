/**
 * React Race component: binds a vanilla race to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation. A race has
 * no entrance; a recreation carries the playback state across instead.
 */
import type { DarkMode, RaceFrame, RaceSpec, ThemeConfig } from '@opendata-ai/openchart-core';
import { prepareRace } from '@opendata-ai/openchart-engine';
import {
  createRace,
  type RaceInstance,
  type RaceMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useImperativeHandle } from 'react';
import { useMountAppearance } from './binding/appearance';
import { useBoundMount } from './binding/use-bound-mount';

/** Options and callbacks for a mounted race chart. */
export interface RaceProps {
  spec: RaceSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  className?: string;
  style?: CSSProperties;
  autoResize?: boolean;
  watermark?: boolean;
  onWarn?: RaceMountOptions['onWarn'];
  /** Receives structured warnings in place of `onWarn`. */
  onDiagnostic?: RaceMountOptions['onDiagnostic'];
  onPeriod?: (period: RaceFrame['period']) => void;
}

/** Ref handle for imperative race playback. */
export interface RaceHandle {
  readonly instance: RaceInstance | null;
}

interface RaceStructure {
  autoResize?: boolean;
  watermark?: boolean;
  diagnostics: boolean;
}

type RaceCallbacks = Pick<RaceProps, 'onDiagnostic' | 'onPeriod'> & {
  onWarn: (message: string) => void;
};

type RaceState = RaceMountOptions['initialState'];

const SILENT = { onWarn() {} };

/**
 * Checks a race draft with its preparation step before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightRace(spec: RaceSpec): void {
  prepareRace(spec, SILENT);
}

/** Render an interactive race chart. */
export const Race = /* @__PURE__ */ forwardRef<RaceHandle, RaceProps>(function Race(
  {
    spec,
    onInvalidSpec,
    theme,
    darkMode,
    className,
    style,
    autoResize,
    watermark,
    onWarn,
    onDiagnostic,
    onPeriod,
  },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const mount = useBoundMount<RaceInstance, RaceSpec, object, RaceStructure, RaceCallbacks>(
    (container) => {
      // Playback state of the instance just destroyed, for the one that replaces it.
      let carried: RaceState;
      let unsubscribe: (() => void) | undefined;
      return {
        validate: preflightRace,
        create(m) {
          const { diagnostics, ...structure } = m.structure ?? { diagnostics: false };
          const initialState = carried;
          carried = undefined;
          const race = createRace(container, m.spec, {
            ...m.appearance,
            ...structure,
            initialState,
            onWarn: m.callback('onWarn'),
            // The mount fixes its sinks at creation, so a listener's presence is structural.
            onDiagnostic: diagnostics ? m.callback('onDiagnostic') : undefined,
          });
          unsubscribe = race.on('period', m.callback('onPeriod'));
          if (initialState) race.resize();
          return race;
        },
        destroy(race) {
          carried = race.getState();
          unsubscribe?.();
          unsubscribe = undefined;
          race.destroy();
        },
      };
    },
    {
      spec,
      appearance,
      structure: { autoResize, watermark, diagnostics: Boolean(onDiagnostic) },
      callbacks: { onWarn: onWarn ?? console.warn, onDiagnostic, onPeriod },
    },
    { onInvalidSpec },
  );

  useImperativeHandle(
    ref,
    () => ({
      get instance() {
        return mount.instance();
      },
    }),
    [mount],
  );

  return (
    <div
      ref={mount.containerRef}
      className={className ? `oc-root ${className}` : 'oc-root'}
      style={style}
    />
  );
});
