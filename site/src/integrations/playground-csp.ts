/**
 * The Content-Security-Policy for /playground/*, where the page renders specs
 * from links: computed from the built page's inline scripts and written into
 * dist/_headers at the end of the build.
 */
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { AstroIntegration } from "astro";

/** Thrown when the playground page or the headers file is missing, so no CSP can be written. */
export class PlaygroundCspError extends Error {}

const INLINE_SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
const HAS_SRC = /\ssrc\s*=/i;
/** posthog-js's default API host is US cloud, which `analytics.ts` also falls back to. */
const POSTHOG_US_ASSETS = "https://us-assets.i.posthog.com";
const POSTHOG_EU_ASSETS = "https://eu-assets.i.posthog.com";

/** The CSP source for one script body: sha256 of its exact text, tags excluded. */
function scriptHash(body: string): string {
  return `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
}

/** The sorted, de-duplicated hashes of every inline `<script>` (one without `src`) in the page. */
function inlineScriptHashes(html: string): string[] {
  const hashes = new Set<string>();
  for (const [, attributes = "", body = ""] of html.matchAll(INLINE_SCRIPT)) {
    if (!HAS_SRC.test(attributes)) hashes.add(scriptHash(body));
  }
  return [...hashes].sort();
}

/**
 * The CSP header value for the playground page's HTML. Pure.
 * Scripts run from this origin, from an inline hash or from PostHog's script origin; nothing else is trusted.
 */
export function playgroundCsp(html: string, options: { posthogScriptOrigin: string }): string {
  const scriptSources = ["'self'", ...inlineScriptHashes(html), options.posthogScriptOrigin];
  return [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "connect-src 'self' https:",
    "frame-ancestors 'none'",
  ].join("; ");
}

/**
 * The origin posthog-js loads its extension scripts from for a configured API
 * host. It derives the US and EU assets hosts from the region and uses a
 * self-hosted API host as is. An empty host means PostHog US cloud.
 */
export function posthogScriptOrigin(host: string | undefined): string {
  if (!host) return POSTHOG_US_ASSETS;
  const origin = new URL(host).origin;
  if (/^https:\/\/(app|us|us-assets)(\.i)?\.posthog\.com$/i.test(origin)) return POSTHOG_US_ASSETS;
  if (/^https:\/\/(eu|eu-assets)(\.i)?\.posthog\.com$/i.test(origin)) return POSTHOG_EU_ASSETS;
  return origin;
}

/** Reads a build output file, naming the file when it is missing. */
function readBuilt(path: string, what: string): string {
  if (!existsSync(path)) {
    throw new PlaygroundCspError(
      `Cannot write the playground CSP: ${what} is missing at ${path}. Build the playground page first.`,
    );
  }
  return readFileSync(path, "utf8");
}

/** Appends the /playground/* CSP block to dist/_headers after the build. */
export function playgroundCspIntegration(): AstroIntegration {
  return {
    name: "openchart:playground-csp",
    hooks: {
      "astro:build:done": ({ dir, logger }) => {
        const dist = fileURLToPath(dir).replace(/\/$/, "");
        const html = readBuilt(`${dist}/playground/index.html`, "the built playground page");
        readBuilt(`${dist}/_headers`, "the headers file");
        const origin = posthogScriptOrigin(process.env.PUBLIC_POSTHOG_HOST);
        const csp = playgroundCsp(html, { posthogScriptOrigin: origin });
        appendFileSync(`${dist}/_headers`, `\n/playground/*\n  Content-Security-Policy: ${csp}\n`);
        logger.info(`Wrote the playground CSP to ${dist}/_headers`);
      },
    },
  };
}
