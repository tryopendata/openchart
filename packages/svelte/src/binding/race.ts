/**
 * The race family for the mount binding, used by `<Race>`.
 *
 * A race has playback state instead of an entrance lifecycle, so a recreation carries the
 * old instance's time, pause state and speed into the new one through `initialState`.
 */

import type { RaceSpec } from '@opendata-ai/openchart-core';
import { prepareRace } from '@opendata-ai/openchart-engine';
import {
  createRace,
  type MountFamily,
  type RaceInstance,
  type RaceMountOptions,
} from '@opendata-ai/openchart-vanilla';
import { type DiagnosticHandlers, diagnosticSinks } from './diagnostics.js';
import { noSpecStructure } from './preflight.js';

/** Options a race reads only at creation; changing one recreates it. */
export type RaceStructure = Pick<RaceMountOptions, 'autoResize' | 'watermark'>;

/** Every callback a race mount forwards, read at call time. */
export type RaceCallbacks = DiagnosticHandlers;

/**
 * Checks a race draft with race preparation before a structural replacement.
 *
 * @throws Preparation's `Invalid spec:` or `RaceDataError` for an unusable draft.
 */
export function preflightRace(spec: unknown): void {
  prepareRace(spec, { onWarn: () => {} });
}

/** Builds the race family. */
export function raceFamily(
  latest: () => Partial<RaceCallbacks>,
  host: () => HTMLElement,
): MountFamily<RaceInstance, RaceSpec, object, RaceStructure, RaceCallbacks> {
  let carried: RaceMountOptions['initialState'];
  return {
    validate: preflightRace,
    structureOf: noSpecStructure,
    create(m) {
      const initialState = carried;
      const race = createRace(host(), m.spec, {
        ...m.appearance,
        ...m.structure,
        ...diagnosticSinks(latest),
        initialState,
      });
      // Kept until a creation succeeds, so a recovery onto the accepted spec restores it too.
      carried = undefined;
      // A restored race measures again once its host settles at the new options.
      if (initialState) race.resize();
      return race;
    },
    destroy(race) {
      carried = race.getState();
      race.destroy();
    },
  };
}
