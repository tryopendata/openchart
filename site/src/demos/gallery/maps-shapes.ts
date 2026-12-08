/** Point maps for the gallery, using published birth and domestic migration counts. */
import { cdcFertilityByState } from "@datasets/cdc-fertility-by-state";
import { irsStateMigration } from "@datasets/irs-state-migration";
import { usStates } from "../maps/geography";
import { sourceWithGeography } from "../maps/sources";
import { FIPS_BY_STATE } from "../maps/state-fips";
import { defineDemo } from "../types";
import { countWord } from "./shared";

function stateFips(state: string): string {
  const id = FIPS_BY_STATE[state];
  if (!id) throw new RangeError(`State code "${state}" has no FIPS code in FIPS_BY_STATE.`);
  return id;
}

const stateBirths = cdcFertilityByState.data.map(({ state, births_2024 }) => ({
  id: stateFips(state),
  state,
  births: births_2024,
}));
const californiaAndTexasBirths = stateBirths
  .filter(({ state }) => state === "CA" || state === "TX")
  .reduce((sum, row) => sum + row.births, 0);
const birthsTitle = `California and Texas recorded ${californiaAndTexasBirths.toLocaleString("en-US")} births combined`;

/**
 * Maps 2024 birth counts as spikes whose height represents live births.
 *
 * @throws {RangeError} If a state code has no FIPS match.
 * @throws {TypeError} If the demo metadata is invalid.
 */
export const stateBirthSpikes = defineDemo({
  id: "gallery/state-birth-spikes",
  title: birthsTitle,
  source: sourceWithGeography(cdcFertilityByState, "us"),
  height: 510,
  phoneHeight: 410,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa" },
    data: [],
    encoding: {},
    points: {
      data: stateBirths,
      feature: { field: "id", type: "nominal" },
      shape: "spike",
      key: { field: "state", type: "nominal", title: "State" },
      size: {
        field: "births",
        type: "quantitative",
        title: "Live births",
        format: ",d",
        scale: { domain: [0, Math.max(...stateBirths.map((row) => row.births))] },
      },
    },
    chrome: {
      title: birthsTitle,
      subtitle: "Live births by state and DC, 2024",
    },
  },
});

const migrationGains = irsStateMigration.data
  .filter((row) => row.net_2022_23 > 0)
  .map(({ state, net_2022_23 }) => ({ id: stateFips(state), state, gain: net_2022_23 }));
const LARGE_GAIN = 100_000;
const statesWithLargeGains = migrationGains.filter(
  ({ state, gain }) => state !== "DC" && gain > LARGE_GAIN,
);
const largeGainCount = countWord(statesWithLargeGains.length).replace(/^\w/, (first) =>
  first.toUpperCase(),
);
const migrationTitle = `${largeGainCount} states gained over ${LARGE_GAIN.toLocaleString("en-US")} in net migration`;

/**
 * Maps positive net domestic migration as circles anchored to states.
 *
 * @throws {RangeError} If a state code has no FIPS match.
 * @throws {TypeError} If the demo metadata is invalid.
 */
export const stateMigrationSymbols = defineDemo({
  id: "gallery/state-migration-gains",
  title: migrationTitle,
  source: sourceWithGeography(irsStateMigration, "us"),
  caption:
    "Tax-filer exemptions approximate the number of people who moved. Circles mark states with net gains.",
  height: 450,
  phoneHeight: 365,
  spec: {
    type: "map",
    geo: { features: usStates, projection: "albersUsa" },
    data: [],
    encoding: {},
    points: {
      data: migrationGains,
      feature: { field: "id", type: "nominal" },
      key: { field: "state", type: "nominal", title: "State" },
      size: {
        field: "gain",
        type: "quantitative",
        title: "Net gain",
        format: ",d",
        scale: { domain: [0, Math.max(...migrationGains.map((row) => row.gain))], range: [0, 15] },
      },
    },
    chrome: {
      title: migrationTitle,
      subtitle: "Net interstate migration in tax-filer exemptions, 2022-23",
    },
  },
});
