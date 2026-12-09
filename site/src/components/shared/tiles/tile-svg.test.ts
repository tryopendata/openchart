/**
 * The clean-up a tile file gets on top of every static SVG's: runs of
 * same-colored rects, such as a waffle's cells, become one path each without
 * moving a pixel.
 */
import { describe, expect, it } from "vitest";
import { mergeRects, withoutAccessibilityAttributes } from "./tile-svg";

describe("merging a tile's rects", () => {
  it("draws a run of rects that share their paint as one path, corners included", () => {
    const cells =
      '<g><rect x="0" y="0" width="10" height="10" rx="2" ry="2" fill="#aaa"/>' +
      '<rect x="12" y="0" width="10" height="10" rx="2" ry="2" fill="#aaa"/>' +
      '<rect x="24" y="0" width="10" height="10" rx="2" ry="2" fill="#bbb"/>' +
      '<rect x="36" y="0" width="10" height="10" rx="2" ry="2" fill="#bbb"/></g>';
    const corner = (x: number) =>
      `M${x + 2} 0h6a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-6a2 2 0 0 1 -2 -2v-6a2 2 0 0 1 2 -2z`;
    expect(mergeRects(cells)).toBe(
      `<g><path d="${corner(0)}${corner(12)}" fill="#aaa"/><path d="${corner(24)}${corner(36)}" fill="#bbb"/></g>`,
    );
  });

  it("leaves a lone rect, a rect with children and everything else as they are", () => {
    const svg =
      '<rect x="0" y="0" width="5" height="5" fill="red"/><text>a</text>' +
      '<rect x="1" y="1" width="2" height="2"><title>b</title></rect>';
    expect(mergeRects(svg)).toBe(svg);
  });

  it("lifts each cell out of a group that only marks it, but keeps a group that moves or clips it", () => {
    const marked = (x: number) =>
      `<g class="oc-mark" role="img" aria-label="Coal"><rect x="${x}" y="0" width="5" height="5" fill="red"/></g>`;
    expect(mergeRects(marked(0) + marked(9))).toBe(
      '<path d="M0 0h5v5h-5zM9 0h5v5h-5z" fill="red"/>',
    );
    const moved = '<g transform="translate(3,0)"><rect x="0" y="0" width="5" height="5"/></g>';
    expect(mergeRects(moved + moved)).toBe(moved + moved);
  });

  it("never merges across another element, so paint order holds", () => {
    const svg =
      '<rect x="0" y="0" width="5" height="5" fill="red"/><line x1="0"/>' +
      '<rect x="9" y="0" width="5" height="5" fill="red"/>';
    expect(mergeRects(svg)).toBe(svg);
  });
});

describe("dropping a tile's screen-reader attributes", () => {
  it("removes role and aria-label from every tag and keeps the paint, text and other attributes", () => {
    const svg =
      '<svg role="img" aria-labelledby="t-title"><title id="t-title">role="x"</title>' +
      '<path class="oc-map-feature" role="listitem" d="M0,0L1,1Z" fill="red" aria-label="Boone: +0%"/></svg>';
    expect(withoutAccessibilityAttributes(svg)).toBe(
      '<svg aria-labelledby="t-title"><title id="t-title">role="x"</title>' +
        '<path class="oc-map-feature" d="M0,0L1,1Z" fill="red"/></svg>',
    );
  });
});
