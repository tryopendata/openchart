/**
 * React GeoMap component: binds a vanilla geo map to the render's props.
 *
 * The shared vanilla binding decides between update, restyle and recreation; this file
 * keeps the reader and label inventory sync. Supports forwardRef for imperative control
 * via the instance getter.
 */

import type {
  CompileOptions,
  DarkMode,
  GeoMapSpec,
  GeoReaderSelection,
  ReaderChangeMeta,
  ThemeConfig,
} from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import {
  type Camera,
  createGeoMap,
  createGeoReaderBinding,
  type GeoMapCameraChangeMeta,
  type GeoMapInstance,
  type GeoMapMarkEvent,
  type GeoMapMountOptions,
  type GeoReaderOptions,
} from '@opendata-ai/openchart-vanilla';
import { type CSSProperties, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { useMountAppearance } from './binding/appearance';
import { PREFLIGHT } from './binding/preflight';
import { useBoundMount } from './binding/use-bound-mount';

export interface GeoMapProps {
  reader?: false | GeoReaderOptions;
  readerSelection?: GeoReaderSelection;
  onReaderChange?: (selection: GeoReaderSelection, meta: ReaderChangeMeta) => void;
  labelInventory?: GeoMapMountOptions['labelInventory'];
  /** The map spec to render. */
  spec: GeoMapSpec;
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
  /** Callback when a map feature is clicked. */
  onMarkClick?: (feature: GeoMapMarkEvent) => void;
  /** Callback when a map feature is hovered (null when hover ends). */
  onMarkHover?: (feature: GeoMapMarkEvent | null) => void;
  /** Called whenever the camera moves (reader zoom/pan, zoomTo, focus). */
  onCameraChange?: (camera: Camera, meta?: GeoMapCameraChangeMeta) => void;
  /** CSS class name for the wrapper div. */
  className?: string;
  /** Inline styles for the wrapper div. */
  style?: CSSProperties;
}

export interface GeoMapHandle {
  /** The underlying map instance (null until mounted). */
  readonly instance: GeoMapInstance | null;
}

/**
 * Checks a geo map draft with its typed compiler before a structural teardown.
 *
 * @throws The engine's `INVALID_SPEC` error for an unusable draft, null root included.
 */
export function preflightGeoMap(spec: GeoMapSpec): void {
  compileGeoMap(spec, PREFLIGHT);
}

type GeoMapCallbacks = Pick<GeoMapProps, 'onDiagnostic' | 'onMarkClick' | 'onMarkHover'> & {
  onWarn: (message: string) => void;
  onCameraChange?: (camera: Camera, meta?: GeoMapCameraChangeMeta) => void;
};

export const GeoMap = /* @__PURE__ */ forwardRef<GeoMapHandle, GeoMapProps>(function GeoMap(
  {
    spec,
    onInvalidSpec,
    reader,
    readerSelection,
    onReaderChange,
    theme,
    darkMode,
    labelInventory,
    onWarn,
    onDiagnostic,
    onCameraChange,
    className,
    style,
    ...handlers
  },
  ref,
) {
  const appearance = useMountAppearance(theme, darkMode);
  const readerBinding = useRef<ReturnType<typeof createGeoReaderBinding> | null>(null);
  readerBinding.current ??= createGeoReaderBinding();
  const current = useRef({ reader, readerSelection, onReaderChange, labelInventory });
  current.current = { reader, readerSelection, onReaderChange, labelInventory };

  const mount = useBoundMount<
    GeoMapInstance,
    GeoMapSpec,
    object,
    { diagnostics: boolean },
    GeoMapCallbacks
  >(
    (container) => ({
      validate: preflightGeoMap,
      create(m) {
        const camera = m.callback('onCameraChange');
        return createGeoMap(container, m.spec, {
          ...m.appearance,
          autoResize: true,
          suppressEntrance: m.suppressEntrance,
          labelInventory: current.current.labelInventory,
          onWarn: m.callback('onWarn'),
          // The mount fixes its sinks at creation, so a listener's presence is structural.
          onDiagnostic: m.structure?.diagnostics ? m.callback('onDiagnostic') : undefined,
          onMarkClick: m.callback('onMarkClick'),
          onMarkHover: m.callback('onMarkHover'),
          // Keep the one-argument call when the mount sends no meta.
          onCameraChange: (next, meta) => (meta ? camera(next, meta) : camera(next)),
        });
      },
      destroy(map) {
        readerBinding.current?.detach();
        map.destroy();
      },
    }),
    {
      spec,
      appearance,
      structure: { diagnostics: Boolean(onDiagnostic) },
      callbacks: { ...handlers, onWarn: onWarn ?? console.warn, onDiagnostic, onCameraChange },
    },
    { onInvalidSpec, onSync: () => syncReader() },
  );

  /** Reader state follows the accepted spec, never a rejected draft. */
  function syncReader() {
    const container = mount.containerRef.current;
    const map = mount.instance();
    const accepted = mount.acceptedSpec();
    if (!container || !map || !accepted) return;
    const config = current.current;
    readerBinding.current!.sync(
      container,
      map,
      accepted,
      config.reader,
      config.readerSelection,
      config.onReaderChange,
    );
  }

  useImperativeHandle(
    ref,
    () => ({
      get instance() {
        return mount.instance();
      },
    }),
    [mount],
  );

  useEffect(() => {
    mount.instance()?.setLabelInventory(labelInventory);
  }, [mount, labelInventory]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: sync reads the live instance and the current reader refs
  useEffect(() => {
    syncReader();
  }, [reader, readerSelection, onReaderChange]);

  return (
    <div
      ref={mount.containerRef}
      className={className ? `oc-map-root ${className}` : 'oc-map-root'}
      style={style}
    />
  );
});
