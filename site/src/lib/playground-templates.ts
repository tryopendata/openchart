/**
 * The playground's one-click templates: a few small registry demos, one per
 * kind, read at build time and embedded in the page.
 */
import type { Template } from "../scripts/playground/types";

/** Registry demo ids offered as templates, in display order. */
export const TEMPLATE_IDS: readonly string[] = [];

/**
 * The templates with their spec text.
 *
 * @throws {UnknownDemoError} When an id is not in the registry.
 */
export function playgroundTemplates(): Template[] {
  throw new Error("not implemented");
}
