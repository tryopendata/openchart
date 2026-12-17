/**
 * React TileMap component: binds a vanilla tile map to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation. Supports
 * forwardRef for imperative control via the instance getter.
 */

import type {
  CompileOptions,
  DarkMode,
  ThemeConfig,
  TileMapSpec,
} from '@opendata-ai/openchart-core';
import { compileTileMap } from '@opendata-ai/openchart-engine';
import { createTileMap, type TileMapInstance } from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useImperativeHandle } from 'react';
import { useMountAppearance } from './binding/appearance';
import { PREFLIGHT } from './binding/preflight';
import { useBoundMount } from './binding/use-bound-mount';

export interface TileMapProps {
  /** The tilemap spec to render. */
  spec: TileMapSpec;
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
  /** Callback when a tile is clicked. */
  onTileClick?: (tile: {
    stateCode: string;
    stateName: string;
    value: number | null;
    data: Record<string, unknown>;
  }) => void;
  /** Callback when a tile is hovered (null when hover ends). */
  onTileHover?: (
    tile: {
      stateCode: string;
      stateName: string;
      value: number | null;
      data: Record<string, unknown>;
    } | null,
  ) => void;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

export interface TileMapHandle {
  /** The underlying tilemap instance (null until mounted). */
  readonly instance: TileMapInstance | null;
}

/**
 * React component that renders a tilemap from a TileMapSpec.
 *
 * Uses the vanilla adapter internally. The spec is compiled and rendered
 * as SVG inside a wrapper div. Spec changes trigger re-renders via the
 * vanilla adapter's update() method.
 */
/**
 * Checks a tile map draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightTileMap(spec: TileMapSpec): void {
  compileTileMap(spec, PREFLIGHT);
}

type TileMapCallbacks = Pick<TileMapProps, 'onDiagnostic' | 'onTileClick' | 'onTileHover'> & {
  onWarn: (message: string) => void;
};

export const TileMap = /* @__PURE__ */ forwardRef<TileMapHandle, TileMapProps>(function TileMap(
  { spec, onInvalidSpec, theme, darkMode, onWarn, onDiagnostic, className, style, ...handlers },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const mount = useBoundMount<
    TileMapInstance,
    TileMapSpec,
    object,
    { diagnostics: boolean },
    TileMapCallbacks
  >(
    (container) => ({
      validate: preflightTileMap,
      create: (m) =>
        createTileMap(container, m.spec, {
          ...m.appearance,
          autoResize: true,
          suppressEntrance: m.suppressEntrance,
          onWarn: m.callback('onWarn'),
          // The mount fixes its sinks at creation, so a listener's presence is structural.
          onDiagnostic: m.structure?.diagnostics ? m.callback('onDiagnostic') : undefined,
          onTileClick: m.callback('onTileClick'),
          onTileHover: m.callback('onTileHover'),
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
      className={className ? `oc-tilemap-root ${className}` : 'oc-tilemap-root'}
      style={style}
    />
  );
});
