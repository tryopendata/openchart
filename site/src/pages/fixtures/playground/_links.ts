/**
 * Helpers the playground browser tests share: they build `#spec=` and `#json=`
 * links with Node's own zlib (never the site's codec, so the page is checked
 * against an independent encoder) and the small specs the tests type or link.
 * The leading underscore keeps Astro from treating this file as a route.
 */
import { deflateRawSync } from "node:zlib";

/** The page's address. */
export const PLAYGROUND = "/playground/";

/** A `#spec=` link: deflate-raw, base64url without padding. */
export function specLink(text: string): string {
  return `${PLAYGROUND}#spec=${deflateRawSync(Buffer.from(text, "utf8")).toString("base64url")}`;
}

/** A `#json=` link: the text, percent-encoded. */
export function jsonLink(text: string): string {
  return `${PLAYGROUND}#json=${encodeURIComponent(text)}`;
}

/** A small valid line chart whose title is `title` and whose y field is `yField`. */
export function lineSpecText(title: string, yField = "value"): string {
  return JSON.stringify(
    {
      mark: "line",
      data: [
        { year: "2020-01-01", value: 3 },
        { year: "2021-01-01", value: 5 },
        { year: "2022-01-01", value: 4 },
        { year: "2023-01-01", value: 8 },
      ],
      encoding: {
        x: { field: "year", type: "temporal" },
        y: { field: yField, type: "quantitative" },
      },
      chrome: { title },
    },
    null,
    2,
  );
}

/** A small seeded pseudo-random generator (mulberry32), so the "random" data is the same every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

/**
 * A valid line spec with 1,200 rows of random 24-character labels. Random text
 * barely compresses, so its `#spec=` payload runs well past the 16,000
 * character limit; the length is checked here so a change to the numbers can't
 * silently turn the test into a small-spec test.
 */
export function bulkySpecText(): string {
  const next = seeded(42);
  const label = () => Array.from({ length: 24 }, () => ALPHABET[Math.floor(next() * 62)]).join("");
  const data = Array.from({ length: 1200 }, (_, row) => ({
    year: `${1800 + (row % 200)}-01-01`,
    value: Math.floor(next() * 100),
    label: label(),
  }));
  const text = JSON.stringify({
    mark: "line",
    data,
    encoding: {
      x: { field: "year", type: "temporal" },
      y: { field: "value", type: "quantitative" },
    },
  });
  const payloadLength = specLink(text).length - `${PLAYGROUND}#spec=`.length;
  if (payloadLength <= 16_000) {
    throw new Error(
      `bulkySpecText must encode to more than 16,000 characters but gives ${payloadLength}.`,
    );
  }
  return text;
}
