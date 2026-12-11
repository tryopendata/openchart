/**
 * Draws map flow line marks: one `<g class="oc-map-line">` per mark holding a
 * transparent hit-area path, the visible stroke and an optional arrowhead,
 * inside a single `<g class="oc-map-lines">`. Geometry comes from the engine's
 * marks; this module only turns them into SVG and stamps the data attributes
 * the camera, interaction and update tween read.
 */

import type { GeoMapLineMark } from '@opendata-ai/openchart-core';
import type { RenderContext } from './render-context';

/**
 * Append the lines group for `marks` to `parent`. Draws nothing for an empty list.
 * @throws {Error} Not implemented yet (scaffold stub).
 */
export function renderLineMarks(
  _parent: SVGElement,
  _marks: GeoMapLineMark[],
  _ctx: RenderContext,
): void {
  throw new Error('not implemented');
}
