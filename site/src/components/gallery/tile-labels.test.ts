/** The gallery's GDP columns need a country name for each value, even at phone widths. */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { compileChart } from "@opendata-ai/openchart-engine";
import { expect, it } from "vitest";
import { chartTheme } from "../../lib/demo/chart-theme";
import { galleryEntries } from "../../lib/gallery";
import { requestSpec } from "../shared/tiles/tile-files";
import { wallTileOptions } from "./tile-options";

const entry = galleryEntries.find(({ slug }) => slug === "gdp-per-person");
if (!entry) throw new Error("Missing GDP per person gallery entry");
const { size, spec } = wallTileOptions(entry);
const chart = requestSpec({ demo: entry.demo, size, spec }) as ChartSpec;

it.each([280, 330, 360, size.width, 680])(
  "labels every GDP column in rank order at %ipx",
  (width) => {
    const theme = chartTheme(false);
    for (const axisTick of [12, 14]) {
      const layout = compileChart(chart, {
        width,
        height: Math.round((width * size.height) / size.width),
        theme: { ...theme, fonts: { ...theme.fonts, sizes: { axisTick } } },
      });
      expect(
        layout.axes.x?.ticks.toSorted((a, b) => a.position - b.position).map((tick) => tick.label),
        `tick size ${axisTick}`,
      ).toEqual([
        "United States",
        "Germany",
        "Canada",
        "South Korea",
        "France",
        "United Kingdom",
        "Japan",
        "China",
        "Mexico",
        "Brazil",
        "Indonesia",
        "India",
      ]);
    }
  },
);
