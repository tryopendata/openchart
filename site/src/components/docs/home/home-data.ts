/**
 * Joins the docs home's copy (home-copy.ts) to the docs pages the lead spec's
 * blocks link to. A page id that matches nothing fails the build here, naming
 * it, instead of drawing a dead link.
 */
import { docHref } from "../../../lib/docs";
import type { DocPage } from "../../../lib/docs-types";
import { leadSpecBlocks } from "./home-copy";
import type { SpecBlockGroup } from "./spec-blocks";

/** Thrown when the docs home's copy names a docs page that is not published. */
export class DocsHomeError extends Error {}

/**
 * The lead spec's blocks, each linked to its docs page under that page's own name.
 *
 * @throws {DocsHomeError} When a block names a page id that is not published.
 */
export function leadSpecGroups(pages: readonly DocPage[]): SpecBlockGroup[] {
  return leadSpecBlocks.map(({ keys, page: id }) => {
    const page = pages.find((candidate) => candidate.id === id);
    if (!page) {
      throw new DocsHomeError(
        `The docs home's lead spec links "${keys.join(", ")}" to the page "${id}", which is not published. Fix leadSpecBlocks in home-copy.ts.`,
      );
    }
    return { keys, label: page.sidebarLabel ?? page.title, href: docHref(page.id) };
  });
}
