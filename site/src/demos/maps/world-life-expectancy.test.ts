/** The world life expectancy time-lapse: its snapshot, joins to the atlas, fixed colors and title numbers. */
import { wdiLifeExpectancyWorld } from "@datasets/wdi-life-expectancy-world";
import { isGeoMapSpec } from "@opendata-ai/openchart-core";
import { compileGeoMap } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import { validateDemo } from "../../lib/demo/validate";
import {
  countriesUnderThreshold,
  LIFE_DOMAIN,
  LOW_LIFE_EXPECTANCY,
  worldLifeExpectancy,
} from "./world-life-expectancy";

const rows = wdiLifeExpectancyWorld.data;
const YEARS = [1960, 1965, 1970, 1975, 1980, 1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020, 2023];
const AGGREGATE_CODES = ["WLD", "EUU", "HIC", "LIC", "SSF", "ARB", "OED"];
const AGGREGATE_NAMES = /world|income|union|sub-saharan|dividend|oecd|arab world|fragile/i;

function spec() {
  if (!isGeoMapSpec(worldLifeExpectancy.spec)) throw new Error("Expected a map spec.");
  return worldLifeExpectancy.spec;
}

const atlasIds = new Set(compileAt(0).features.map(({ id }) => String(id)));

function compileAt(playbackT: number) {
  return compileGeoMap(spec(), { width: 680, height: 440, dev: true, playbackT });
}

describe("the world life expectancy snapshot", () => {
  it("keeps real countries only, every id a world-atlas feature", () => {
    expect(rows.filter((row) => !atlasIds.has(row.id))).toEqual([]);
    expect(rows.filter((row) => !/^\d{3}$/.test(row.id))).toEqual([]);
    expect(rows.filter((row) => row.id === "010")).toEqual([]);
    expect(rows.filter((row) => AGGREGATE_NAMES.test(row.country))).toEqual([]);
    for (const code of AGGREGATE_CODES) expect(JSON.stringify(rows)).not.toContain(code);
  });

  it("has one row per country per year, in the requested years", () => {
    const keys = rows.map((row) => `${row.id}:${row.year}`);
    expect(new Set(keys).size).toBe(keys.length);
    expect([...new Set(rows.map((row) => row.year))].sort()).toEqual(YEARS);
    expect(rows.every((row) => row.life > 10 && row.life < 95)).toBe(true);
  });

  it("covers the big countries whose CEPII trade codes differ from the atlas ids", () => {
    const names = new Map(rows.filter((row) => row.year === 2023).map((r) => [r.id, r.country]));
    expect(names.get("840")).toBe("United States");
    expect(names.get("250")).toBe("France");
    expect(names.get("356")).toBe("India");
    expect(names.get("578")).toBe("Norway");
    expect(names.get("756")).toBe("Switzerland");
    expect(names.get("056")).toBe("Belgium");
  });
});

describe("the world life expectancy demo", () => {
  it("validates and compiles without errors or unmatched keys", () => {
    validateDemo(worldLifeExpectancy.id, spec());
    const layout = compileAt(YEARS.length - 1);
    expect(layout.warnings.map(({ code }) => code)).not.toContain("UNMATCHED_DATA_KEYS");
    expect(layout.features.filter(({ data }) => data).length).toBeGreaterThan(160);
  });

  it("colors every frame on the same fixed domain", () => {
    expect(spec().encoding.color?.scale).toMatchObject({ domain: LIFE_DOMAIN });
    const legends = [0, 6, YEARS.length - 1].map((t) => compileAt(t).continuousLegend);
    for (const legend of legends) {
      if (!legend) throw new Error("Expected a continuous color key.");
      expect(legend.ticks).toEqual(legends[0]?.ticks);
    }
  });

  it("plays different years through the same shapes", () => {
    const first = compileAt(0).features.find(({ id }) => id === "840")?.data?.life;
    const last = compileAt(YEARS.length - 1).features.find(({ id }) => id === "840")?.data?.life;
    expect(first).toBe(rows.find((r) => r.id === "840" && r.year === 1960)?.life);
    expect(last).toBe(rows.find((r) => r.id === "840" && r.year === 2023)?.life);
  });

  it("states counts in the title that come from the rows", () => {
    const under = (year: number) =>
      rows.filter((row) => row.year === year && row.life < LOW_LIFE_EXPECTANCY).length;
    expect(countriesUnderThreshold(1960)).toBe(under(1960));
    expect(under(1960)).toBeGreaterThan(0);
    expect(spec().chrome?.title).toBe(
      `${under(1960)} countries were under ${LOW_LIFE_EXPECTANCY} years in 1960, ${
        under(2023) === 0 ? "none by" : `${under(2023)} by`
      } 2023`,
    );
    const title = String(spec().chrome?.title);
    expect(title.length).toBeLessThanOrEqual(90);
    expect(title).not.toContain("!");
  });
});
