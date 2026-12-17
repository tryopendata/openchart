/**
 * React BarList component: binds a vanilla bar list to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation.
 */

import type {
  BarListSpec,
  CompileOptions,
  DarkMode,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { compileBarList } from '@opendata-ai/openchart-engine';
import { type BarListInstance, createBarList } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useImperativeHandle } from 'react';
import { useMountAppearance } from './binding/appearance';
import { PREFLIGHT } from './binding/preflight';
import { useBoundMount } from './binding/use-bound-mount';

export interface BarListProps {
  spec: BarListSpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  theme?: ThemeConfig;
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured warnings in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  onRowClick?: (row: { label: string; value: number; data: Record<string, unknown> }) => void;
  onRowHover?: (
    row: {
      label: string;
      value: number;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  className?: string;
  style?: CSSProperties;
}

export interface BarListHandle {
  readonly instance: BarListInstance | null;
}

/**
 * Checks a bar list draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightBarList(spec: BarListSpec): void {
  compileBarList(spec, PREFLIGHT);
}

type BarListCallbacks = Pick<BarListProps, 'onDiagnostic' | 'onRowClick' | 'onRowHover'> & {
  onWarn: (message: string) => void;
};

export const BarList = /* @__PURE__ */ forwardRef<BarListHandle, BarListProps>(function BarList(
  { spec, onInvalidSpec, theme, darkMode, onWarn, onDiagnostic, className, style, ...handlers },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const mount = useBoundMount<
    BarListInstance,
    BarListSpec,
    object,
    { diagnostics: boolean },
    BarListCallbacks
  >(
    (container) => ({
      validate: preflightBarList,
      create: (m) =>
        createBarList(container, m.spec, {
          ...m.appearance,
          autoResize: true,
          suppressEntrance: m.suppressEntrance,
          onWarn: m.callback('onWarn'),
          // The mount fixes its sinks at creation, so a listener's presence is structural.
          onDiagnostic: m.structure?.diagnostics ? m.callback('onDiagnostic') : undefined,
          onRowClick: m.callback('onRowClick'),
          onRowHover: m.callback('onRowHover'),
        }),
    }),
    {
      spec,
      appearance,
      structure: { diagnostics: Boolean(onDiagnostic) },
      callbacks: { ...handlers, onWarn: onWarn ?? console.warn, onDiagnostic },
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
      className={className ? `oc-barlist-root ${className}` : 'oc-barlist-root'}
      style={style}
    />
  );
});
