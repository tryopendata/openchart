/**
 * React Sankey component: binds a vanilla sankey to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation. Supports
 * forwardRef for imperative control via the instance getter.
 */

import type {
  CompileOptions,
  DarkMode,
  SankeySpec,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { compileSankey } from '@opendata-ai/openchart-engine';
import { createSankey, type SankeyInstance } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useImperativeHandle } from 'react';
import { useMountAppearance } from './binding/appearance';
import {
  type DiagnosticCallbacks,
  diagnosticCallbacks,
  diagnosticSinks,
} from './binding/diagnostics';
import { PREFLIGHT } from './binding/preflight';
import { useBoundMount } from './binding/use-bound-mount';

export interface SankeyProps {
  /** The sankey spec to render. */
  spec: SankeySpec;
  /** Handle rejected spec updates in place. Without a handler React receives the error. */
  onInvalidSpec?: (error: Error) => void;
  /** Theme overrides. */
  theme?: ThemeConfig;
  /** Dark mode: "auto", "force", or "off". */
  darkMode?: DarkMode;
  /** Receives compile warnings instead of the console. */
  onWarn?: (message: string) => void;
  /** Receives structured warnings in place of `onWarn`. */
  onDiagnostic?: CompileOptions['onDiagnostic'];
  /** Callback when a node is clicked. */
  onNodeClick?: (node: Record<string, unknown>) => void;
  /** Callback when a link is clicked. */
  onLinkClick?: (link: Record<string, unknown>) => void;
  /** Callback when a node is hovered (null when hover ends). */
  onNodeHover?: (node: Record<string, unknown> | null) => void;
  /** Callback when a link is hovered (null when hover ends). */
  onLinkHover?: (link: Record<string, unknown> | null) => void;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

export interface SankeyHandle {
  /** The underlying sankey instance (null until mounted). */
  readonly instance: SankeyInstance | null;
}

/**
 * React component that renders a sankey diagram from a SankeySpec.
 *
 * Uses the vanilla adapter internally. The spec is compiled and rendered
 * as SVG inside a wrapper div. Spec changes trigger re-renders via the
 * vanilla adapter's update() method.
 */
/**
 * Checks a sankey draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightSankey(spec: SankeySpec): void {
  compileSankey(spec, PREFLIGHT);
}

type SankeyCallbacks = Pick<
  SankeyProps,
  'onNodeClick' | 'onLinkClick' | 'onNodeHover' | 'onLinkHover'
> &
  DiagnosticCallbacks;

export const Sankey = /* @__PURE__ */ forwardRef<SankeyHandle, SankeyProps>(function Sankey(
  { spec, onInvalidSpec, theme, darkMode, onWarn, onDiagnostic, className, style, ...handlers },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const mount = useBoundMount<SankeyInstance, SankeySpec, object, undefined, SankeyCallbacks>(
    (container) => ({
      validate: preflightSankey,
      create: (m) =>
        createSankey(container, m.spec, {
          ...m.appearance,
          autoResize: true,
          suppressEntrance: m.suppressEntrance,
          ...diagnosticSinks(m.callback),
          onNodeClick: m.callback('onNodeClick'),
          onLinkClick: m.callback('onLinkClick'),
          onNodeHover: m.callback('onNodeHover'),
          onLinkHover: m.callback('onLinkHover'),
        }),
    }),
    {
      spec,
      appearance,
      callbacks: { ...handlers, ...diagnosticCallbacks({ onWarn, onDiagnostic }) },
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
      className={className ? `oc-sankey-root ${className}` : 'oc-sankey-root'}
      style={style}
    />
  );
});
