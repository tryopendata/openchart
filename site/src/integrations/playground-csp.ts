/**
 * The Content-Security-Policy for /playground/*, where the page renders specs
 * from links: computed from the built page's inline scripts and written into
 * dist/_headers at the end of the build.
 */
import type { AstroIntegration } from "astro";

/** The CSP header value for the playground page's HTML. Pure. */
export function playgroundCsp(_html: string, _options: { posthogScriptOrigin: string }): string {
  throw new Error("not implemented");
}

/** Appends the /playground/* CSP block to dist/_headers after the build. */
export function playgroundCspIntegration(): AstroIntegration {
  return { name: "playground-csp", hooks: {} };
}
