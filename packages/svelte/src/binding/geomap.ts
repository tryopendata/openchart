/**
 * The map family for the mount binding, used by `<GeoMap>`. It has no creation-only
 * options, so the binding only ever updates or restyles a live map, which keeps its camera.
 */

import type { GeoMapSpec } from '@opendata-ai/openchart-core';
import { compileGeoMap } from '@opendata-ai/openchart-engine';
import {
  createGeoMap,
  type GeoMapInstance,
  type GeoMapMountOptions,
  type MountFamily,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure, PREFLIGHT_OPTIONS } from './preflight.js';

/** Every callback a map mount forwards, read at call time. */
export type GeoMapCallbacks = DiagnosticHandlers & {
  onMarkClick?: GeoMapMountOptions['onMarkClick'];
  onMarkHover?: GeoMapMountOptions['onMarkHover'];
  onCameraChange?: GeoMapMountOptions['onCameraChange'];
};

/**
 * Checks a map draft with the map compiler before it replaces another family.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightGeoMap(spec: unknown): void {
  compileGeoMap(spec, PREFLIGHT_OPTIONS);
}

/**
 * Builds the map family. The label inventory host is read at creation; later changes go
 * through `setLabelInventory`.
 */
export function geoMapFamily(
  latest: () => Partial<GeoMapCallbacks>,
  host: () => HTMLElement,
  labelInventory: () => GeoMapMountOptions['labelInventory'],
  beforeDestroy?: (map: GeoMapInstance) => void,
): MountFamily<GeoMapInstance, GeoMapSpec, object, undefined, GeoMapCallbacks> {
  return {
    validate: preflightGeoMap,
    structureOf: noSpecStructure,
    create(m) {
      return createGeoMap(host(), m.spec, {
        ...m.appearance,
        ...diagnosticSinks(latest),
        suppressEntrance: m.suppressEntrance,
        autoResize: true,
        onMarkClick: m.callback('onMarkClick'),
        onMarkHover: m.callback('onMarkHover'),
        onCameraChange: m.callback('onCameraChange'),
        labelInventory: labelInventory(),
      });
    },
    destroy(map) {
      beforeDestroy?.(map);
      map.destroy();
    },
  };
}
