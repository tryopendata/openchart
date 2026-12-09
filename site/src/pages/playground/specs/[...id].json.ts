/**
 * Serves one JSON spec file per demo for the playground's `?src=` links: every
 * registry demo and every published `json demo` fence, at
 * `/playground/specs/<id>.json`. A registry id's slash becomes a folder
 * ("comparison/bar" is comparison/bar.json), which is the path the figure's
 * link names. Each file is the whole spec with its data and shared values
 * inline, so it renders without the page it came from.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import type { APIRoute, GetStaticPaths } from "astro";
import { allDemos } from "../../../demos/registry";
import { playgroundSpecFiles } from "../../../lib/demo/playground-link";

type Props = { text: string };

/** Lists a file for each registry demo and fence whose spec fits the size limit. */
export const getStaticPaths = (() => {
  const registry: [string, VizSpec][] = allDemos().map((demo) => [demo.id, demo.spec]);
  return playgroundSpecFiles(registry).map(({ id, text }) => ({
    params: { id },
    props: { text },
  }));
}) satisfies GetStaticPaths;

/** Returns the spec file's pretty-printed JSON. */
export const GET: APIRoute<Props> = ({ props }) =>
  new Response(props.text, { headers: { "Content-Type": "application/json" } });
