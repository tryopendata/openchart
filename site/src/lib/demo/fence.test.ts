// @vitest-environment node
/**
 * The `json demo` fence, rendered through the same Sätteri processor and Shiki
 * transformers the docs use, then read back as HTML.
 */
import { createSatteriMarkdownProcessor, satteriHeadingIdsPlugin } from "@astrojs/markdown-satteri";
import { Window } from "happy-dom";
import { describe, expect, it } from "vitest";
import { decodeSpecPayload } from "../../scripts/playground/link-codec";
import { docsHastPlugins, docsShikiTransformers } from "../markdown";
import { DemoFenceError, fenceSharedFiles } from "./fence";

async function render(markdown: string, fileURL?: URL) {
  const processor = await createSatteriMarkdownProcessor({
    hastPlugins: [satteriHeadingIdsPlugin(), ...docsHastPlugins],
    syntaxHighlight: "shiki",
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
      defaultColor: false,
      transformers: docsShikiTransformers,
    },
  });
  const { code, metadata } = await processor.render(markdown, { fileURL });
  return {
    html: code,
    metadata,
    doc: new new Window().DOMParser().parseFromString(code, "text/html"),
  };
}

const BAR_SPEC = {
  mark: "bar",
  data: [
    { region: "North", orders: 42 },
    { region: "South", orders: 31 },
  ],
  encoding: {
    y: { field: "region", type: "nominal" },
    x: { field: "orders", type: "quantitative" },
  },
};

const fence = (info: string, body: string) => `\`\`\`${info}\n${body}\n\`\`\`\n`;

describe("the json demo fence", () => {
  it("becomes the demo figure with the spec embedded, both static SVGs and five code tabs", async () => {
    const { doc } = await render(
      fence('json demo title="Orders" source="Sales ledger" height=320', JSON.stringify(BAR_SPEC)),
    );
    const figure = doc.querySelector(".demo[data-demo]");
    expect(figure?.getAttribute("data-demo")).toMatch(/^fence-[0-9a-f]{8}$/);
    const stage = figure?.querySelector("[data-demo-stage]");
    expect(stage?.getAttribute("style")).toBe("--demo-height: 320px");
    expect(
      [...(stage?.querySelectorAll("svg.demo-static") ?? [])].map((svg) =>
        svg.getAttribute("data-theme"),
      ),
    ).toEqual(["light", "dark"]);
    expect(JSON.parse(figure?.querySelector("[data-demo-spec]")?.textContent ?? "")).toEqual(
      BAR_SPEC,
    );
    expect(
      [...(figure?.querySelectorAll("[data-demo-tab]") ?? [])].map((tab) =>
        tab.getAttribute("data-demo-tab"),
      ),
    ).toEqual(["spec", "react", "vue", "svelte", "vanilla"]);
    expect(figure?.querySelectorAll("button[data-demo-copy]")).toHaveLength(1);
    expect(figure?.hasAttribute("data-demo-entrance")).toBe(true);
    expect(figure?.querySelector("figcaption")?.textContent).toBe("Orders. Source: Sales ledger.");
    expect(doc.querySelector("pre[data-demo]")).toBeNull();
  });

  it("throws with the fence's first line when the body is not JSON", async () => {
    await expect(render(fence('json demo title="Broken"', "{ mark: bar"))).rejects.toThrow(
      '```json demo title="Broken"',
    );
  });

  it("publishes a Markdown fence's shared file metadata with its chart and code intact", async () => {
    const data = Array.from({ length: 24 }, (_, orders) => ({
      region: `Region ${orders}`,
      orders,
      notes: "a".repeat(1_300),
    }));
    const spec = { ...BAR_SPEC, data };
    const { doc, metadata } = await render(fence("json demo", JSON.stringify(spec)));
    const files = fenceSharedFiles(metadata.frontmatter);
    expect(files.map(({ json }) => json)).toEqual([JSON.stringify(data)]);
    const script = doc.querySelector("[data-demo-spec]");
    expect(JSON.parse(script?.textContent ?? "")).toEqual({ ...spec, data: null });
    expect(JSON.parse(script?.getAttribute("data-demo-shared-refs") ?? "[]")).toEqual(
      files.map(({ hash }) => ({ path: ["data"], hash, url: `/demo-data/${hash}.json` })),
    );
    expect(doc.querySelectorAll("svg.demo-static")).toHaveLength(2);
    expect(doc.querySelector('[data-demo-panel="spec"] pre')?.textContent).toContain(
      "18 more rows; Copy includes them",
    );
  });

  it("throws naming the fence when the spec fails validation", async () => {
    await expect(render(fence("json demo", '{"mark":"bar"}'))).rejects.toThrow(
      /```json demo: Demo "fence-[0-9a-f]{8}" has an invalid spec/,
    );
  });

  it("leaves a standalone chart in a blog post as plain code", async () => {
    const { doc } = await render(
      fence("json", JSON.stringify(BAR_SPEC)),
      new URL("file:///site/src/content/blog/chart.md"),
    );
    const frame = doc.querySelector(".code-frame");
    expect(frame?.querySelector("code")?.textContent?.trim()).toBe(JSON.stringify(BAR_SPEC));
    expect(frame?.querySelector("a[data-playground-link]")).toBeNull();
  });

  it("leaves a plain json fence as a highlighted code block", async () => {
    const { doc } = await render(fence("json", JSON.stringify(BAR_SPEC)));
    expect(doc.querySelector(".demo[data-demo]")).toBeNull();
    expect(doc.querySelector("figure.code-frame pre")?.textContent).toContain('"mark"');
  });

  it.each([
    ["json", JSON.stringify(BAR_SPEC)],
    ["tsx", `const spec = ${JSON.stringify(BAR_SPEC)} as const;`],
  ])(
    "links a complete %s example to its editable spec and leaves the code intact",
    async (lang, body) => {
      const { doc } = await render(
        [fence(`${lang} title="Orders"`, body), fence("json", '{"mark":"bar"}')].join("\n"),
      );
      const frame = doc.querySelector("figure.code-frame");
      const link = frame?.querySelector("a[data-playground-link]");
      expect(link?.getAttribute("target")).toBe("_blank");
      expect(link?.getAttribute("rel")?.split(" ")).toContain("noopener");
      const href = link?.getAttribute("href") ?? "";
      expect(href).toMatch(/^\/playground\/#spec=/);
      expect(JSON.parse(await decodeSpecPayload(href.split("#spec=")[1] ?? ""))).toEqual(BAR_SPEC);
      expect(frame?.querySelector("figcaption > span")?.textContent).toBe("Orders");
      expect(frame?.querySelector("code")?.textContent?.trim()).toBe(body);
      const partial = frame?.nextElementSibling;
      expect(partial?.querySelector("code")?.textContent?.trim()).toBe('{"mark":"bar"}');
      expect(partial?.querySelector("a")).toBeNull();
    },
  );

  it("ignores the word demo and height= inside quoted values of a plain json fence", async () => {
    const { doc } = await render(fence('json title="A demo config height=9"', '{"not":"a spec"}'));
    expect(doc.querySelector(".demo[data-demo]")).toBeNull();
    expect(doc.querySelector("figure.code-frame figcaption")?.textContent).toBe(
      "A demo config height=9",
    );
  });

  it("reserves a phone height on the stage from phone-height=", async () => {
    const stageStyle = async (info: string) => {
      const { doc } = await render(fence(info, JSON.stringify(BAR_SPEC)));
      return doc.querySelector("[data-demo-stage]")?.getAttribute("style");
    };
    expect(await stageStyle("json demo height=320 phone-height=520")).toBe(
      "--demo-height: 320px; --demo-phone-height: 520px",
    );
    // phone-height= alone leaves the desktop height at its default.
    expect(await stageStyle("json demo phone-height=520")).toBe(
      "--demo-height: 400px; --demo-phone-height: 520px",
    );
  });

  it("throws naming the fence when its figure cannot render", async () => {
    const spec = { ...BAR_SPEC, chrome: { title: "\u0000demo-fold:0" } };
    const failure = render(fence("json demo height=320", JSON.stringify(spec)));
    await expect(failure).rejects.toThrow(DemoFenceError);
    await expect(failure).rejects.toThrow(/^Demo fence ```json demo height=320: /);
  });

  it("throws naming the fence when an identical fence repeats on the same page", async () => {
    const twice = fence("json demo", JSON.stringify(BAR_SPEC)).repeat(2);
    await expect(render(twice)).rejects.toThrow(
      /```json demo repeats an earlier fence with the same spec/,
    );
  });

  it("renders the same fence again in a later render of the page", async () => {
    const once = fence("json demo", JSON.stringify(BAR_SPEC));
    const processor = await createSatteriMarkdownProcessor({
      hastPlugins: docsHastPlugins,
      syntaxHighlight: "shiki",
      shikiConfig: { transformers: docsShikiTransformers },
    });
    await processor.render(once);
    const { code } = await processor.render(once);
    expect(code).toContain('<div class="demo not-prose"');
  });

  it("escapes </script> inside a spec string so the embedded JSON stays in its element", async () => {
    const spec = { ...BAR_SPEC, chrome: { title: "Ends </script><b>here</b>" } };
    const { html, doc } = await render(fence("json demo", JSON.stringify(spec)));
    expect(html).not.toContain("</script><b>");
    expect(JSON.parse(doc.querySelector("[data-demo-spec]")?.textContent ?? "")).toEqual(spec);
  });
});
