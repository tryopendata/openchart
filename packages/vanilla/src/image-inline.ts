/**
 * Image inlining for table exports: a rasterized SVG cannot load remote
 * images, so each `<image href>` is fetched and replaced with a data URI
 * before rasterizing. A link that cannot be fetched becomes the cell's
 * placeholder, so one bad link never fails an export.
 */

/** How long one image fetch may take before its cell shows the placeholder. */
const IMAGE_TIMEOUT_MS = 5000;

/**
 * Replaces each remote `<image href>` with a data URI; a link that fails becomes the placeholder.
 *
 * Never rejects for a link: a refused, failed or timed-out fetch removes the
 * `<image>` and shows the placeholder drawn beside it, and the promise still
 * resolves. A response that is not an `image/` blob counts as a failure.
 * Links already inlined as `data:` URIs are left as they are, and
 * each distinct link is fetched once.
 *
 * @param svg - The SVG whose `<image>` elements are inlined in place.
 * @param fetchImage - Loads one link as a blob. Defaults to a CORS `fetch` with a 5 s timeout.
 * @returns Resolves once every image is inlined or placeholdered.
 */
export async function inlineImages(
  svg: SVGElement,
  fetchImage: (url: string) => Promise<Blob> = fetchImageWithCORS,
): Promise<void> {
  const images = [...svg.querySelectorAll('image')].filter((image) => {
    const href = image.getAttribute('href');
    return !!href && !href.startsWith('data:');
  });
  const loads = new Map<string, Promise<string | null>>();
  const dataURIFor = (url: string) => {
    let load = loads.get(url);
    if (!load) {
      // A failed link is recovered by drawing its placeholder, so the cause goes no further.
      load = fetchImage(url)
        .then(blobToDataURI)
        .catch(() => null);
      loads.set(url, load);
    }
    return load;
  };
  await Promise.all(
    images.map(async (image) => {
      const dataURI = await dataURIFor(image.getAttribute('href') ?? '');
      if (dataURI) image.setAttribute('href', dataURI);
      else showPlaceholder(image);
    }),
  );
}

/** Loads one image link with CORS, failing on a non-2xx status or after 5 s. */
async function fetchImageWithCORS(url: string): Promise<Blob> {
  const response = await fetch(url, {
    mode: 'cors',
    signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Image ${url} returned HTTP ${response.status}`);
  return response.blob();
}

async function blobToDataURI(blob: Blob): Promise<string> {
  // A 200 that serves an HTML error page, or a blob with no type, is not an image.
  if (!blob.type.startsWith('image/'))
    throw new Error(`Expected an image, got "${blob.type || 'no type'}"`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  // Chunked, since spreading a large image into one call overflows the argument limit.
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

function showPlaceholder(image: Element): void {
  image.parentElement?.querySelector('.oc-table-image-placeholder')?.removeAttribute('display');
  image.remove();
}
