/**
 * Serves one immutable JSON file per shared demo value. Registered demos and
 * published Markdown fences both supply values, keyed by their content hash.
 */
import type { APIRoute, GetStaticPaths } from "astro";
import { allDemos } from "../../demos/registry";
import { allPages, allPosts } from "../../lib/collection";
import { fenceSharedFiles } from "../../lib/demo/fence";
import { externalSharedValues } from "../../lib/demo/shared-values";

type Props = { json: string };

/** Lists the files for registered specs, reader states and published fences. */
export const getStaticPaths = (async () => {
  const files = new Map<string, string>();
  for (const demo of allDemos()) {
    const specs = [demo.spec, ...(demo.controls?.states?.others.map(({ spec }) => spec) ?? [])];
    for (const spec of specs) {
      for (const { hash, json } of externalSharedValues(spec)) files.set(hash, json);
    }
  }
  const [pages, posts] = await Promise.all([allPages(), allPosts()]);
  for (const entry of [...pages, ...posts]) {
    const { remarkPluginFrontmatter } = await entry.render();
    for (const { hash, json } of fenceSharedFiles(remarkPluginFrontmatter)) files.set(hash, json);
  }
  return [...files].map(([hash, json]) => ({ params: { hash }, props: { json } }));
}) satisfies GetStaticPaths;

/** Returns the JSON whose content hash names the file. */
export const GET: APIRoute<Props> = ({ props }) =>
  new Response(props.json, { headers: { "Content-Type": "application/json" } });
