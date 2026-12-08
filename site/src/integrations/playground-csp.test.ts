import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { playgroundCsp } from "./playground-csp";

const POSTHOG = "https://us-assets.i.posthog.com";

function hashOf(body: string): string {
  return `'sha256-${createHash("sha256").update(body, "utf8").digest("base64")}'`;
}

function directives(csp: string): Map<string, string> {
  return new Map(
    csp
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [name = "", ...values] = part.split(/\s+/);
        return [name, values.join(" ")] as const;
      }),
  );
}

const first = "\n  window.__a = 1;\n";
const second = 'import("/x.js");';

const page = (...scripts: string[]) =>
  `<!doctype html><html><head>${scripts.join("")}</head><body></body></html>`;

describe("playgroundCsp", () => {
  it("allows self, each inline script by hash, and the PostHog origin, but hashes no external script", () => {
    const html = page(
      `<script>${first}</script>`,
      '<script src="/_astro/app.js" type="module"></script>',
      `<script type="module">${second}</script>`,
    );

    const csp = directives(playgroundCsp(html, { posthogScriptOrigin: POSTHOG }));

    const hashes = [hashOf(first), hashOf(second)].sort();
    expect(csp.get("script-src")).toBe(`'self' ${hashes.join(" ")} ${POSTHOG}`);
  });

  it("hashes the script body exactly, whitespace included", () => {
    const csp = playgroundCsp(page(`<script>${first}</script>`), { posthogScriptOrigin: POSTHOG });

    expect(csp).toContain(hashOf(first));
    expect(csp).not.toContain(hashOf(first.trim()));
  });

  it("lists a script that appears twice once", () => {
    const html = page(`<script>${second}</script>`, `<script>${second}</script>`);

    const csp = playgroundCsp(html, { posthogScriptOrigin: POSTHOG });

    expect(csp.split(hashOf(second))).toHaveLength(2);
  });

  it("adds the fixed directives that keep everything else on this origin", () => {
    const csp = directives(playgroundCsp(page(), { posthogScriptOrigin: POSTHOG }));

    expect(csp.get("default-src")).toBe("'self'");
    expect(csp.get("style-src")).toBe("'self' 'unsafe-inline'");
    expect(csp.get("img-src")).toBe("'self' data: blob:");
    expect(csp.get("connect-src")).toBe("'self' https:");
    expect(csp.get("frame-ancestors")).toBe("'none'");
    expect(csp.get("script-src")).not.toMatch(/unsafe-/);
  });

  // The plan's lane 2d brief hashes every inline script body without src, data blocks included,
  // so the build test "every inline script has its hash" holds with no special case.
  it("hashes inline data blocks like any other inline script", () => {
    const data = '{"templates":[]}';
    const html = page(`<script type="application/json" id="playground-templates">${data}</script>`);

    const csp = directives(playgroundCsp(html, { posthogScriptOrigin: POSTHOG }));

    expect(csp.get("script-src")).toBe(`'self' ${hashOf(data)} ${POSTHOG}`);
  });
});
