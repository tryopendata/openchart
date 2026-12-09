/**
 * Demos for the scrollytelling page (docs/behavior/scrollytelling). Each is a
 * scroll story: a base spec plus cumulative patches, merged the way
 * `createChartStory` merges its steps, with one paragraph per step. The stage
 * stays pinned while the paragraphs scroll, and each that crosses the trigger
 * line moves the chart to its step. Each takes its rows and citation from one
 * verified dataset module.
 */
import { electricityMixMatrix } from "@datasets/electricity-mix-matrix";
import { gistempGlobalAnnual } from "@datasets/gistemp-global-annual";
import { usgsEarthquakes202601 } from "@datasets/usgs-earthquakes-2026-01";
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { type RegionSummary, regionStep, tourBase, tourSummaries } from "../maps/earthquake-tour";
import { sourceWithGeography } from "../maps/sources";
import { earthquakeSymbolMap } from "../maps/symbol-map";
import { sourceOf } from "../source";
import {
  anomalyIn,
  degreesBetween,
  readingCount,
  readingsAboveBaseline,
  signedDegrees,
  TEMPERATURE_BASELINE,
  warmSince,
} from "../style/temperature";
import { defineDemo } from "../types";
import { storySteps } from "./story-specs";

const STORY_CAPTION = "Scroll the paragraphs past the chart to step it through the story.";

const temperatureBase: ChartSpec = {
  mark: "bar",
  data: gistempGlobalAnnual.data.map((row) => ({ ...row })),
  encoding: {
    x: { field: "year", type: "temporal", axis: { format: "%Y" } },
    y: {
      field: "anomaly",
      type: "quantitative",
      axis: { title: `Difference from ${TEMPERATURE_BASELINE} (°C)`, format: "+.1f" },
    },
    color: {
      field: "trend",
      type: "nominal",
      scale: { domain: ["Cooler", "Warmer"], range: ["#3b82c4", "#d1495b"] },
    },
  },
  labels: { density: "none" },
  annotations: [{ type: "refline", y: 0, style: "solid", strokeWidth: 1 }],
  chrome: {
    title: `Every reading since ${warmSince} is above the ${TEMPERATURE_BASELINE}`,
    subtitle: `Global surface temperature, difference from the ${TEMPERATURE_BASELINE}, 1900 to 2025 (°C)`,
  },
};

// Arrays replace rather than merge, so each step restates the annotations before it.
const zeroLine = { type: "refline", y: 0, style: "solid", strokeWidth: 1 } as const;
const since1980 = {
  type: "range",
  x1: "1980",
  x2: "2025",
  label: "Since 1980",
  labelAnchor: "top",
} as const;
const latestReading = {
  type: "text",
  x: "2025",
  y: anomalyIn("2025"),
  text: signedDegrees(anomalyIn("2025")),
  anchor: "top",
  offset: { dx: 0, dy: -8 },
} as const;

export const temperatureStory = defineDemo({
  id: "behavior/story-temperature",
  title: "Global temperature anomaly, told in four steps",
  source: sourceOf(gistempGlobalAnnual),
  caption: STORY_CAPTION,
  height: 460,
  spec: temperatureBase,
  controls: {
    story: {
      initialText: `The base spec: global surface temperature by decade from 1900, plus 2025, as a difference from the ${TEMPERATURE_BASELINE}. Each paragraph below applies one patch to it.`,
      steps: storySteps(temperatureBase, [
        {
          text: `Global temperature rose ${degreesBetween("1980", "2025")}°C from 1980 to 2025. This step adds a range annotation over those years and a title that says so.`,
          patch: {
            annotations: [zeroLine, since1980],
            chrome: {
              title: `Global temperature rose ${degreesBetween("1980", "2025")}°C from 1980 to 2025`,
            },
          },
        },
        {
          text: `The 2025 reading was ${signedDegrees(anomalyIn("2025"))}. This step adds a text annotation on that bar, and lists the range again because arrays replace rather than merge.`,
          patch: {
            annotations: [zeroLine, since1980, latestReading],
            chrome: {
              title: `The 2025 reading was ${anomalyIn("2025")}°C above the ${TEMPERATURE_BASELINE}`,
            },
          },
        },
        {
          text: `${readingsAboveBaseline} of the ${readingCount} readings are above the average. This step sets encoding.color.highlight to Warmer, so the cooler bars fade.`,
          patch: {
            encoding: { color: { highlight: ["Warmer"] } },
            chrome: {
              title: `Of the ${readingCount} readings, ${readingsAboveBaseline} are above the ${TEMPERATURE_BASELINE}`,
            },
          },
        },
      ]),
    },
  },
});

const electricityBase: ChartSpec = {
  mark: { type: "line", strokeWidth: 2 },
  data: electricityMixMatrix.data.map((row) => ({ ...row })),
  encoding: {
    x: { field: "year", type: "temporal", axis: { format: "%Y" } },
    y: {
      field: "share",
      type: "quantitative",
      axis: { title: "Share of generation (%)", grid: true },
    },
    color: { field: "source", type: "nominal" },
  },
  endpointLabels: true,
  chrome: {
    title: "Gas and coal made more than half of generation from the six main sources every year",
    subtitle:
      "Share of US generation from coal, gas, nuclear, hydro, wind and solar, 2016 to 2023 (%)",
  },
};

export const electricityStory = defineDemo({
  id: "behavior/story-electricity",
  title: "US electricity generation by source, told in highlights",
  source: sourceOf(electricityMixMatrix),
  caption: STORY_CAPTION,
  height: 460,
  spec: electricityBase,
  controls: {
    story: {
      initialText:
        "The base spec: each source's share of US generation from 2016 to 2023. Gas and coal together made more than half of it every year.",
      steps: storySteps(electricityBase, [
        {
          text: "Coal's share fell from 31.2% in 2016 to 16.2% in 2023. This step highlights Coal alone: the lines stay where they are and the other sources fade.",
          patch: {
            encoding: { color: { highlight: ["Coal"] } },
            chrome: { title: "Coal's share fell from 31.2% in 2016 to 16.2% in 2023" },
          },
        },
        {
          text: "Gas took much of that share, rising from 34.8% to 43.5%. The highlight moves to Gas.",
          patch: {
            encoding: { color: { highlight: ["Gas"] } },
            chrome: { title: "Gas's share rose from 34.8% in 2016 to 43.5% in 2023" },
          },
        },
        {
          text: "Wind and solar's combined share rose from 7.1% to 15.9%. A highlight can name more than one series.",
          patch: {
            encoding: { color: { highlight: ["Wind", "Solar"] } },
            chrome: {
              title: "Wind and solar's combined share rose from 7.1% in 2016 to 15.9% in 2023",
            },
          },
        },
      ]),
    },
  },
});

const quakeCount = usgsEarthquakes202601.data.length;

/** The paragraph for one region of the map story; the first also says how the camera finds it. */
function regionText({ region, count, largestMagnitude }: RegionSummary, index: number): string {
  const finding = `${count} of the ${quakeCount} earthquakes were ${region.within}, the largest of magnitude ${largestMagnitude.toFixed(1)}.`;
  return index === 0
    ? `${finding} This step sets geo.focus to the points whose region is "${region.name}", and the camera pans and zooms to fit them.`
    : `${finding} The focus moves to "${region.name}".`;
}

export const earthquakeStory = defineDemo({
  id: "behavior/story-earthquakes",
  title: "A scroll tour of January 2026 earthquakes by region",
  source: sourceWithGeography(usgsEarthquakes202601, "world"),
  caption: STORY_CAPTION,
  height: earthquakeSymbolMap.height,
  phoneHeight: earthquakeSymbolMap.phoneHeight,
  static: false,
  spec: tourBase,
  controls: {
    story: {
      initialText: `The base spec shows all ${quakeCount} earthquakes of magnitude 5.5 and above in January 2026, on a projection rotated to center the Pacific.`,
      steps: storySteps(
        tourBase,
        tourSummaries.map((summary, index) => ({
          text: regionText(summary, index),
          patch: regionStep(summary).patch,
        })),
      ),
    },
  },
});
