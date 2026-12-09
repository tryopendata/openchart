/**
 * Demo for the world life expectancy time-lapse (gallery entry maps/world-life-expectancy):
 * a world choropleth of life expectancy at birth that plays through 1960 to 2023 with
 * `encoding.time`, on one fixed color domain so a color means the same age in every frame.
 */
import { wdiLifeExpectancyWorld } from "@datasets/wdi-life-expectancy-world";
import { defineDemo } from "../types";
import { worldCountries } from "./geography";
import { sourceWithGeography } from "./sources";

/** Years below this count as the shortest lives in the title. */
export const LOW_LIFE_EXPECTANCY = 50;
/** The color domain, in years, shared by every frame. */
export const LIFE_DOMAIN: [number, number] = [30, 85];

const rows = wdiLifeExpectancyWorld.data;
const firstYear = Math.min(...rows.map((row) => row.year));
const lastYear = Math.max(...rows.map((row) => row.year));

/** How many countries have a value under the threshold in a given year. */
export function countriesUnderThreshold(year: number): number {
  return rows.filter((row) => row.year === year && row.life < LOW_LIFE_EXPECTANCY).length;
}

const underThen = countriesUnderThreshold(firstYear);
const underNow = countriesUnderThreshold(lastYear);

/** Verb phrase for the end state, so a zero count reads as "none". */
const nowPhrase = underNow === 0 ? "none by" : `${underNow} by`;

/** World choropleth of life expectancy at birth, played every fifth year. */
export const worldLifeExpectancy = defineDemo({
  id: "maps/world-life-expectancy",
  title: "Life expectancy at birth by country, 1960 to 2023",
  source: sourceWithGeography(wdiLifeExpectancyWorld, "world"),
  height: 440,
  // The world's coastlines make a heavy static SVG, so it draws in the browser and the page stays under its size cap.
  static: false,
  spec: {
    type: "map",
    geo: { features: worldCountries, projection: "equalEarth" },
    data: [...rows],
    encoding: {
      key: { field: "id", type: "nominal" },
      color: {
        field: "life",
        type: "quantitative",
        format: ".0f",
        title: "Life expectancy (years)",
        scale: { type: "linear", domain: LIFE_DOMAIN },
      },
      time: { field: "year", type: "temporal" },
      tooltip: [
        { field: "country", type: "nominal", title: "Country" },
        { field: "life", type: "quantitative", title: "Life expectancy (years)", format: ".1f" },
      ],
    },
    legend: { position: "right" },
    playback: { duration: 14000 },
    chrome: {
      title: `${underThen} countries were under ${LOW_LIFE_EXPECTANCY} years in ${firstYear}, ${nowPhrase} ${lastYear}`,
      subtitle: `Life expectancy at birth in years, every fifth year from ${firstYear} to 2020, then ${lastYear}`,
    },
  },
  caption:
    "Countries without a World Bank value, and small states the world atlas leaves out, show the no-data fill. Antarctica is left out.",
});
