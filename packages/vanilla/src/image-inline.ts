/**
 * Image inlining for table exports: a rasterized SVG cannot load remote
 * images, so each `<image href>` is fetched and replaced with a data URI
 * before rasterizing. A link that cannot be fetched becomes the cell's
 * placeholder, so one bad link never fails an export.
 */

/**
 * Replaces each remote `<image href>` with a data URI; a link that fails becomes the placeholder.
 *
 * Never rejects for a link: a refused, failed or timed-out fetch draws the
 * placeholder in the image's place and the promise still resolves.
 *
 * @param _svg - The SVG whose `<image>` elements are inlined in place.
 * @param _fetchImage - Loads one link as a blob. Defaults to a CORS `fetch` with a 5 s timeout.
 * @returns Resolves once every image is inlined or placeholdered.
 * @throws Not implemented yet.
 */
export function inlineImages(
  _svg: SVGElement,
  _fetchImage?: (url: string) => Promise<Blob>,
): Promise<void> {
  throw new Error('not implemented');
}
