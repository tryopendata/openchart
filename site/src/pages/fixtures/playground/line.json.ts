/**
 * A same-origin spec the playground's `?src=` browser tests load, served at
 * /fixtures/playground/line.json. Kept tiny and valid; the title is the marker
 * the tests look for in the rendered chart.
 */
import type { APIRoute } from "astro";

const spec = {
  mark: "line",
  data: [
    { year: "2020-01-01", value: 3 },
    { year: "2021-01-01", value: 5 },
    { year: "2022-01-01", value: 4 },
    { year: "2023-01-01", value: 8 },
  ],
  encoding: {
    x: { field: "year", type: "temporal" },
    y: { field: "value", type: "quantitative" },
  },
  chrome: { title: "Fixture source line" },
};

/** Returns the spec as JSON with no CORS headers: the page fetches it same-origin. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(spec, null, 2), { headers: { "Content-Type": "application/json" } });
