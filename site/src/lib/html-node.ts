/**
 * The node that puts trusted, server-rendered HTML on the page. Markdown writes a raw node
 * out verbatim; MDX compiles to JSX, which has no raw node, so there the HTML
 * goes through Astro's `<Fragment set:html>` (the MDX integration supplies
 * `Fragment` to every MDX page).
 */
export function htmlNode(html: string, sourceFormat: "markdown" | "mdx") {
  if (sourceFormat === "markdown") return { type: "raw", value: html };
  return {
    type: "mdxJsxFlowElement",
    name: "Fragment",
    attributes: [{ type: "mdxJsxAttribute", name: "set:html", value: html }],
    children: [],
  };
}
