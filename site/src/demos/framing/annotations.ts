/**
 * Demos for the annotations page (docs/framing/annotations): a text callout
 * with a connector, a reference line at an average, a shaded range, and one
 * highlighted series with a note.
 */
import { countryIndicators } from "@datasets/country-indicators";
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import { nycTemperatureRange } from "@datasets/nyc-temperature-range";
import { usInflation } from "@datasets/us-inflation";
import { sourceOf } from "../source";
import {
  ACCENT,
  CENTRAL_PARK_2023,
  ELECTRICITY_SUBTITLE,
  INFLATION_SUBTITLE,
} from "../the-spec/shared";
import { defineDemo } from "../types";

export const annotationsCallout = defineDemo({
  id: "framing/annotations-callout",
  title: "Income and life expectancy with the US called out",
  source: sourceOf(countryIndicators),
  height: 460,
  spec: {
    mark: { type: "point", fill: ACCENT, size: 6, trendline: false },
    data: countryIndicators.data.map(({ country, gdpPerCapita, lifeExpectancy }) => ({
      country,
      gdpPerCapita,
      lifeExpectancy,
    })),
    encoding: {
      x: {
        field: "gdpPerCapita",
        type: "quantitative",
        axis: { title: "GDP per person (PPP)", format: "$.2s" },
      },
      y: {
        field: "lifeExpectancy",
        type: "quantitative",
        axis: { title: "Life expectancy at birth (years)" },
      },
      tooltip: { field: "country", type: "nominal", title: "Country" },
    },
    annotations: [
      {
        type: "text",
        x: 75489,
        y: 79.2,
        text: "**United States**\n79.2 years",
      },
    ],
    chrome: {
      title: "Life expectancy is higher in six countries than in the US",
      subtitle:
        "GDP per person in constant international dollars and life expectancy at birth in 12 economies",
    },
  },
});

/** Unweighted mean of the 12 monthly average highs: 218.8 / 12. */
const meanHigh =
  nycTemperatureRange.data.reduce((sum, row) => sum + row.high, 0) /
  nycTemperatureRange.data.length;

export const annotationsRefline = defineDemo({
  id: "framing/annotations-refline",
  title: "Central Park's monthly highs against their average",
  source: sourceOf(nycTemperatureRange),
  height: 400,
  spec: {
    mark: { type: "bar", fill: ACCENT },
    data: nycTemperatureRange.data.map(({ month, high }) => ({ month, high })),
    encoding: {
      x: { field: "month", type: "ordinal", sort: null, axis: { title: "2023" } },
      y: {
        field: "high",
        type: "quantitative",
        axis: { title: "Average daily high", format: ".0f", labelSuffix: "°C" },
      },
    },
    labels: false,
    annotations: [
      {
        type: "refline",
        y: meanHigh,
        label: `Mean **${meanHigh.toFixed(1)}°C**`,
      },
    ],
    chrome: {
      title: "Monthly highs beat the yearly mean from April through October",
      subtitle: `Average daily high by month, ${CENTRAL_PARK_2023}`,
    },
  },
});

export const annotationsRange = defineDemo({
  id: "framing/annotations-range",
  title: "US inflation with the stretch above 5% shaded",
  source: sourceOf(usInflation),
  height: 420,
  spec: {
    mark: { type: "line", stroke: ACCENT, strokeWidth: 2 },
    data: usInflation.data.map((row) => ({ ...row })),
    encoding: {
      x: { field: "date", type: "temporal", axis: { format: "%Y", tickCount: 6 } },
      y: {
        field: "rate",
        type: "quantitative",
        // Headroom above the 8.5% peak keeps the range label clear of the line.
        scale: { domain: [0, 10] },
        axis: { title: "Change from a year earlier", format: ".0f", labelSuffix: "%" },
      },
    },
    annotations: [
      {
        type: "range",
        x1: "2021-07-01",
        x2: "2023-01-01",
        label: "Above 5%",
      },
    ],
    chrome: {
      title: "US inflation stayed above 5% for seven straight quarters",
      subtitle: INFLATION_SUBTITLE,
    },
  },
});

const shortCoalNote = {
  annotations: [{ type: "text" as const, x: "2020", y: 19.6, text: "Coal **19.6%**" }],
};

export const annotationsHighlight = defineDemo({
  id: "framing/annotations-highlight",
  title: "Six electricity sources with coal highlighted",
  source: sourceOf(electricityMixMatrix),
  height: 440,
  spec: {
    mark: { type: "line", strokeWidth: 2 },
    data: electricityMixMatrix.data.map((row) => ({ ...row })),
    encoding: {
      x: { field: "year", type: "temporal", axis: { format: "%Y" } },
      y: {
        field: "share",
        type: "quantitative",
        axis: { title: "Share of generation", format: ".0f", labelSuffix: "%" },
      },
      color: { field: "source", type: "nominal", highlight: "Coal" },
    },
    endpointLabels: { content: "label" },
    seriesStyles: { Coal: { strokeWidth: 3 } },
    annotations: [
      {
        type: "text",
        x: "2020",
        y: 19.6,
        text: "Coal fell below **20%** in 2020",
      },
    ],
    overrides: { compact: shortCoalNote, medium: shortCoalNote },
    chrome: {
      title: "Coal’s share of US electricity nearly halved in seven years",
      subtitle: `${ELECTRICITY_SUBTITLE}. Coal went from 31.2% in 2016 to 16.2% in 2023.`,
    },
  },
});
