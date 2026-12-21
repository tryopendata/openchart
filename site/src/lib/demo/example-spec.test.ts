// @vitest-environment node
/** Real guide examples and the incomplete or dynamic snippets that must stay plain code. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exampleSpec } from "./example-spec";

const bar = {
  mark: "bar",
  data: [{ category: "A", amount: -2.5, note: null, published: false }],
  encoding: {
    x: { field: "category", type: "nominal" },
    y: { field: "amount", type: "quantitative" },
  },
};
const json = JSON.stringify(bar);
const declaration = `const spec = ${json};`;

describe("exampleSpec", () => {
  const guide = readFileSync("../docs/getting-started.md", "utf8");
  const firstChart = {
    mark: "line",
    data: [
      { date: "2023-01-01", value: 12 },
      { date: "2023-04-01", value: 28 },
      { date: "2023-07-01", value: 35 },
      { date: "2023-10-01", value: 42 },
    ],
    encoding: {
      x: { field: "date", type: "temporal" },
      y: { field: "value", type: "quantitative" },
    },
  };

  it.each(["tsx", "vue", "svelte", "json"])(
    "preserves the first Getting started chart in %s",
    (language) => {
      const body = guide
        .split(`\`\`\`${language}${language === "json" ? " demo" : ""}\n`)[1]
        ?.split("\n```")[0];
      expect(exampleSpec(language, body ?? "")).toStrictEqual(firstChart);
    },
  );

  it.each(["js", "javascript", "jsx", "ts", "typescript", "tsx"])(
    "reads literal values in %s without evaluating surrounding code",
    (language) => {
      const body = `
        import { Chart } from "unavailable-package";
        // const spec = {};
        const spec = {
          mark: 'bar',
          data: [{ category: \`A\`, amount: -2.5, note: null, published: false }],
          encoding: ${JSON.stringify(bar.encoding)},
        };
        ${language.endsWith("x") ? "<Chart spec={spec} />" : "createChart(container, spec);"}
      `;
      expect(exampleSpec(language, body)).toStrictEqual(bar);
    },
  );

  it.each(["vue", "svelte"])("accepts a mixed-case %s script language", (language) => {
    expect(exampleSpec(language, `<script lang="TS">${declaration}</script>`)).toEqual(bar);
  });

  it("keeps typed table data and ignores type-only wrappers", () => {
    const body = `const spec: TableSpec = ({
      type: 'table', data: [{ 'a b': +1_000 }], columns: [{ key: 'a b' }], search: true,
    } as const) satisfies TableSpec;`;
    expect(exampleSpec("ts", body)).toStrictEqual({
      type: "table",
      data: [{ "a b": 1000 }],
      columns: [{ key: "a b" }],
      search: true,
    });
  });

  it("reads a Vue script after the template, even with a column named spec", () => {
    const body = `<template><DataTable :spec="spec" /></template>
      <script setup>
        const spec = { type: 'table', data: [{ spec: 'Default' }], columns: [{ key: 'spec' }] };
      </script>`;
    expect(exampleSpec("vue", body)).toStrictEqual({
      type: "table",
      data: [{ spec: "Default" }],
      columns: [{ key: "spec" }],
    });
  });

  it.each([
    ["json", ""],
    ["json", `${json.slice(0, -1)},}`],
    ["json", `{"mark":"line",${json.slice(1)}`],
    ["json", '{"mark":"line"}'],
    ["json", json.replace('"field":"amount"', '"field":"missing"')],
    ["json", json.replace("-2.5", "1e999")],
    ["json", json.replace(JSON.stringify(bar.data), '{"url":"https://example.invalid"}')],
    ["text", declaration],
    ["js", `/* ${declaration} */`],
    ["js", `const text = '${declaration}';`],
    ["js", `let spec = ${json}`],
    ["jsx", `${declaration} <Chart spec={other} />`],
    ["ts", `declare ${declaration}`],
    ["ts", "const spec = { mark: 'line' };"],
    ["ts", `${declaration} const broken = ;`],
    ["ts", `${declaration} const spec = other;`],
    ["ts", `${declaration} spec.mark = 'line';`],
    ["ts", `${declaration} spec.data.push(row);`],
    ["ts", `${declaration} changeData(spec);`],
    ["ts", `for (const spec = ${json};;) {}`],
    ["svelte", `<div>${declaration}</div>`],
    ["vue", `<script>${declaration}</script><script setup>${declaration}</script>`],
    ["vue", `<script src="external.js">${declaration}</script>`],
    ["vue", `<script setup>${declaration}`],
  ])("skips incomplete, malformed or ambiguous %s example %#", (language, body) => {
    expect(exampleSpec(language, body)).toBeUndefined();
  });

  it.each([
    "note",
    "note: external.value",
    "note: fetch('/data')",
    `note: \`a \${amount}\``,
    "note: () => 1",
    "...other",
    "get note() { return 1; }",
    "['note']: 1",
    "note: [,1]",
    "note: 1, note: 2",
    "__proto__: {}",
    "note: 1e999",
  ])("rejects nonportable nested properties such as %s", (property) => {
    expect(exampleSpec("js", declaration.replace('"note":null', property))).toBeUndefined();
  });

  it("never runs expressions in the spec or elsewhere in the block", () => {
    const write = "globalThis.exampleSpecRan = true";
    const body = `${write};\n${declaration.replace("-2.5", `(${write}, -2.5)`)}`;
    expect(exampleSpec("js", body)).toBeUndefined();
    expect(globalThis).not.toHaveProperty("exampleSpecRan");
  });
});
