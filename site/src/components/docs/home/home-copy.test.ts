// @vitest-environment node
// The docs home's copy names demos, pages and spec keys; each must exist.
import { describe, expect, it } from "vitest";
import { docsAreas } from "../../../config";
import { getDemo } from "../../../demos/registry";
import { validateDemo } from "../../../lib/demo/validate";
import type { DocPage } from "../../../lib/docs-types";
import { LEAD_DEMO, leadSpecBlocks, visualizationCells } from "./home-copy";
import { DocsHomeError, leadSpecGroups } from "./home-data";
import { cellTile, docsHomeTileRequests, HOME_TILE_SIZE } from "./home-tiles";
import { specBlocks } from "./spec-blocks";

const page = (id: string, title: string, sidebarLabel?: string) =>
  ({ id, title, sidebarLabel }) as DocPage;
const pages = [
  page("the-spec/anatomy", "Anatomy of a spec"),
  page("the-spec/encoding", "Encoding", "Encoding channels"),
  page("framing/chrome", "Chrome"),
  page("framing/annotations", "Annotations"),
];

describe("the docs home's copy", () => {
  it("has a cell with a valid demo for every Visualizations section", () => {
    const sections = docsAreas.find((area) => area.id === "visualizations")?.sections ?? [];
    expect(Object.keys(visualizationCells)).toEqual(sections.map((section) => section.id));
    for (const section of sections) {
      const { demo } = cellTile(section.id);
      expect(() => validateDemo(demo, getDemo(demo).spec), section.id).not.toThrow();
    }
  });

  it("asks for one tile file per chart at the home's tile size, a table cut only for a table", () => {
    const requests = docsHomeTileRequests();
    expect(requests).toHaveLength(Object.keys(visualizationCells).length);
    expect(requests.every((request) => request.size === HOME_TILE_SIZE)).toBe(true);
    expect(cellTile("tables").options.spec?.table).toBeDefined();
    expect(cellTile("comparison").options.spec?.table).toBeUndefined();
  });

  it("covers the lead demo's spec with its blocks", () => {
    const groups = leadSpecGroups(pages);
    expect(() => specBlocks(getDemo(LEAD_DEMO).spec, groups)).not.toThrow();
    expect(groups.map(({ label, href }) => [label, href])).toEqual([
      ["Anatomy of a spec", "/docs/the-spec/anatomy/"],
      ["Encoding channels", "/docs/the-spec/encoding/"],
      ["Chrome", "/docs/framing/chrome/"],
      ["Annotations", "/docs/framing/annotations/"],
    ]);
  });

  it("fails, naming the page, when a block links to a page that is not published", () => {
    expect(() => leadSpecGroups(pages.slice(1))).toThrow(DocsHomeError);
    expect(() => leadSpecGroups(pages.slice(1))).toThrow(leadSpecBlocks[0]?.page);
  });
});
