/**
 * The tile map family for the mount binding, used by `<TileMap>`. It has no creation-only
 * options, so the binding only ever updates or restyles a live tile map.
 */

import type { TileMapSpec } from '@opendata-ai/openchart-core';
import { compileTileMap } from '@opendata-ai/openchart-engine';
import {
  createTileMap,
  type MountFamily,
  type TileMapInstance,
  type TileMapMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure, PREFLIGHT_OPTIONS } from './preflight.js';

/** Every callback a tile map mount forwards, read at call time. */
export type TileMapCallbacks = DiagnosticHandlers & {
  onTileClick?: TileMapMountOptions['onTileClick'];
  onTileHover?: TileMapMountOptions['onTileHover'];
};

/**
 * Checks a tile map draft with the tile map compiler before it replaces another family.
 *
 * @throws The compiler's `Invalid spec:` error for an unusable draft.
 */
export function preflightTileMap(spec: unknown): void {
  compileTileMap(spec, PREFLIGHT_OPTIONS);
}

/** Builds the tile map family. */
export function tileMapFamily(
  latest: () => Partial<TileMapCallbacks>,
  host: () => HTMLElement,
): MountFamily<TileMapInstance, TileMapSpec, object, undefined, TileMapCallbacks> {
  return {
    validate: preflightTileMap,
    structureOf: noSpecStructure,
    create(m) {
      return createTileMap(host(), m.spec, {
        ...m.appearance,
        ...diagnosticSinks(latest),
        suppressEntrance: m.suppressEntrance,
        autoResize: true,
        onTileClick: m.callback('onTileClick'),
        onTileHover: m.callback('onTileHover'),
      });
    },
  };
}
