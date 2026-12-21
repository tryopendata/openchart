/** Geometry of the electricity charts as the desk changes size and fuel focus. */
import {
  type ChartLayout,
  type ChartSpec,
  type CompileOptions,
  estimateTextWidth,
  type Point,
  type Rect,
} from "@opendata-ai/openchart-core";
import { compileChart } from "@opendata-ai/openchart-engine";
import { describe, expect, it } from "vitest";
import {
  buildHeroSpec,
  HERO_FUELS,
  HERO_SPOTLIGHTS,
  type HeroSpotlight,
  SOURCE_ORDER,
} from "../../../landing/hero";
import { chartTheme } from "../../../lib/demo/chart-theme";

const sizes = [904, 330, 360, 680].flatMap((width) =>
  [12, 14].map((axisTick) => ({ width, height: width === 904 ? 480 : 540, axisTick })),
);

// Each monotone segment stays inside its endpoints' box. Allow for the stroke and text halo.
function crossesText(box: Rect, a: Point, b: Point) {
  return (
    Math.max(a.x, b.x) >= box.x - 3 &&
    Math.min(a.x, b.x) <= box.x + box.width + 3 &&
    Math.max(a.y, b.y) >= box.y - 3 &&
    Math.min(a.y, b.y) <= box.y + box.height + 3
  );
}

// Headlines may wrap differently. Compare both edges as fractions of the plot height.
function normalizedEdge(points: Point[], area: Rect) {
  return points.map(({ y }) => (y - area.y) / area.height);
}

function bandsBySource(layout: ChartLayout) {
  return new Map(
    layout.marks.filter((mark) => mark.type === "area").map((band) => [band.seriesKey, band]),
  );
}

describe.each(sizes)(
  "electricity at $width × $height, ticks $axisTick",
  ({ width, height, axisTick }) => {
    const theme = chartTheme(false);
    const options = {
      width,
      height,
      theme: { ...theme, fonts: { ...theme.fonts, sizes: { axisTick } } },
      watermark: false,
    };
    function compile(
      form: "line" | "area" | "facets",
      focus: HeroSpotlight,
      size: CompileOptions = options,
    ) {
      return compileChart(buildHeroSpec(form, focus) as ChartSpec, size);
    }

    it("keeps the focused callout clear of the lines and the entire endpoint column", () => {
      for (const fuel of HERO_FUELS) {
        const { annotations, marks, endpointLabels } = compile("line", fuel);
        const [note] = annotations;
        expect(note?.label, fuel).toMatchObject({
          visible: true,
          text: expect.stringMatching(/\S/),
          connector: expect.anything(),
        });
        const box = note?.bounds;
        const entries = endpointLabels?.entries;
        if (!box || !entries) throw new Error(`Missing callout or endpoints for ${fuel}`);
        expect(
          entries.filter((entry) => !entry.muted).flatMap((entry) => entry.labelLines),
        ).toEqual([fuel]);
        const lines = marks.filter((mark) => mark.type === "line");
        const target = lines
          .find((line) => line.seriesKey === fuel)
          ?.points.at(fuel === "Wind" ? -2 : -1);
        if (!target) throw new Error(`Missing data point for ${fuel}`);
        expect(note.dot?.x).toBeCloseTo(target.x);
        expect(note.dot?.y).toBeCloseTo(target.y);

        // The markers extend furthest left. Leaders, dashes and names run rightward.
        for (const { marker, seriesKey } of entries) {
          if (!marker) throw new Error(`Missing endpoint for ${seriesKey}`);
          expect(box.x + box.width, `${fuel} near ${seriesKey}`).toBeLessThan(
            marker.x - marker.radius - marker.strokeWidth / 2,
          );
        }
        for (const line of lines) {
          const hits = line.points.filter((point, i) => {
            const prev = line.points[i - 1];
            return prev && crossesText(box, prev, point);
          });
          expect(hits, `${fuel} over ${line.seriesKey}`).toEqual([]);
        }
      }
    });

    it("starts each small multiple beyond the y labels at fixed and automatic heights", () => {
      for (const focus of HERO_SPOTLIGHTS) {
        for (const size of [options, { ...options, height: 400, chromeLayout: "grow" as const }]) {
          const panels = compile("facets", focus, size).facet?.panels;
          if (!panels) throw new Error(`Missing small multiples for ${focus}`);
          expect(panels.map((panel) => panel.key)).toEqual(SOURCE_ORDER);
          expect(panels[0]?.axes.y?.ticks.map((tick) => tick.label)).toContain("0%");
          for (const panel of panels) {
            const axis = panel.axes.y;
            const line = panel.marks.find((mark) => mark.type === "line");
            if (!axis || !line) throw new Error(`Missing axis or line in ${panel.key}`);
            expect(axis.tickPosition).toBe("gutter");
            expect(line.points[0]?.x).toBeCloseTo(axis.start.x);
            for (const tick of axis.ticks) {
              expect(axis.start.x).toBeGreaterThan(estimateTextWidth(tick.label, axisTick));
            }
          }
        }
      }
    });

    it("holds every normalized band in its All position through focus changes", () => {
      const all = compile("area", "all");
      const baseline = bandsBySource(all);
      expect(all.endpointLabels?.entries.flatMap((entry) => entry.labelLines)).toEqual(
        SOURCE_ORDER,
      );
      for (const fuel of HERO_FUELS) {
        const layout = compile("area", fuel);
        const focused = bandsBySource(layout);
        for (const [index, source] of SOURCE_ORDER.entries()) {
          const original = baseline.get(source);
          const band = focused.get(source);
          if (!original || !band) throw new Error(`Missing ${source} band for ${fuel}`);
          expect(original.stackIndex).toBe(index);
          for (const edge of ["topPoints", "bottomPoints"] as const) {
            const expected = normalizedEdge(original[edge], all.area).map((y) =>
              expect.closeTo(y, 6),
            );
            expect(
              normalizedEdge(band[edge], layout.area),
              `${fuel} focus, ${source} ${edge}`,
            ).toEqual(expected);
          }
        }
        expect(layout.area.width).toBeCloseTo(all.area.width);
        expect(layout.legend.bounds.height).toBeCloseTo(all.legend.bounds.height);
        expect(layout.endpointLabels?.entries.flatMap((entry) => entry.labelLines)).toEqual([fuel]);
      }
    });
  },
);
