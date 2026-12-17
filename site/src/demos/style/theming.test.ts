/**
 * The theming page says its first chart draws in the library default. These
 * checks read that chart's build-time SVGs, so the page's description of the
 * default headline, text sizes and first series color stays true.
 */
import { describe, expect, it } from "vitest";
import { demoFigureHtml } from "../../lib/demo/figure";
import { DEFAULT_DEMO_HEIGHT, type DemoDef } from "../types";
import { customTheme, defaultTheme } from "./theming";

const HEADLINE_FACE = '"Schibsted Grotesk Variable", "Schibsted Grotesk", "Inter Variable"';
const BODY_FACE = '"Inter Variable", Inter,';

/** The light and dark static SVGs the page ships for a demo, in that order. */
async function staticSvgs(demo: DemoDef) {
  const html = await demoFigureHtml({
    id: demo.id,
    spec: demo.spec,
    title: demo.title,
    source: demo.source,
    height: demo.height ?? DEFAULT_DEMO_HEIGHT,
    entrance: false,
    tabs: false,
    static: true,
    pageTheme: demo.pageTheme,
  });
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  return [...doc.querySelectorAll("svg.demo-static")];
}

/**
 * The type a chrome role is drawn with. A role whose family matches the chrome
 * group's carries none of its own and inherits the group's attribute.
 */
function roleStyle(svg: Element, role: string) {
  const text = svg.querySelector(`text.${role}`);
  if (!text) throw new Error(`The SVG has no ${role} text.`);
  const style = text.getAttribute("style") ?? "";
  const read = (property: string) => style.match(new RegExp(`${property}: ([^;]+)`))?.[1];
  const inherited = text.closest("[font-family]")?.getAttribute("font-family");
  return {
    family: (read("font-family") ?? inherited)?.replaceAll("&quot;", '"'),
    size: read("font-size"),
    weight: read("font-weight"),
  };
}

describe("the theming page's default chart", () => {
  it("draws the bold Schibsted Grotesk headline over 15px Inter in both themes", async () => {
    const svgs = await staticSvgs(defaultTheme);
    expect(svgs.map((svg) => svg.getAttribute("data-theme"))).toEqual(["light", "dark"]);
    for (const svg of svgs) {
      const title = roleStyle(svg, "oc-title");
      expect(title.family?.startsWith(HEADLINE_FACE)).toBe(true);
      expect([title.size, title.weight]).toEqual(["26px", "700"]);
      const subtitle = roleStyle(svg, "oc-subtitle");
      expect(subtitle.family?.startsWith(BODY_FACE)).toBe(true);
      expect([subtitle.size, subtitle.weight]).toEqual(["15px", "400"]);
    }
  });

  it("leads the series with the v10 blue in each theme", async () => {
    const [light, dark] = await staticSvgs(defaultTheme);
    // Coal is the first series: its endpoint marker carries the first slot's stroke.
    const firstStroke = (svg: Element | undefined) =>
      svg?.querySelector("circle.oc-endpoint-marker")?.getAttribute("stroke");
    expect([firstStroke(light), firstStroke(dark)]).toEqual(["#0066a7", "#75c2f2"]);
  });

  it("drops the headline face once the custom theme names its own family", async () => {
    const svgs = await staticSvgs(customTheme);
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) {
      expect(roleStyle(svg, "oc-title").family?.startsWith('"Source Serif 4"')).toBe(true);
      expect(svg.outerHTML).not.toContain("Schibsted");
    }
  });
});
