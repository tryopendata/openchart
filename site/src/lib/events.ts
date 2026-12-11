/**
 * The event catalog. track() accepts only these names. Name events object_verb in
 * the past tense (install_copied) and keep properties snake_case. No SDK import here,
 * so server code and tests can read the catalog without loading posthog-js.
 */

/** Every event name the site sends. */
export const Events = {
  exampleViewed: "example_viewed",
  installCopied: "install_copied",
  outboundClicked: "outbound_clicked",
  docsLinkClicked: "docs_link_clicked",
  demoInteracted: "demo_interacted",
  /** Once per playground load; `source` is where the first text came from (spec, json, src, draft, sample). */
  playgroundOpened: "playground_opened",
  /** The first successful playground render of a load; `kind` is the spec kind (chart, layer, table, ...). */
  playgroundRendered: "playground_rendered",
  /** Once per problem code per playground load; `code` is the code only, never the message. */
  playgroundProblem: "playground_problem",
  /** Copy link put a playground link on the clipboard. */
  playgroundLinkCopied: "playground_link_copied",
} as const;

/** One name from the catalog. */
export type EventName = (typeof Events)[keyof typeof Events];

/** Property values are flat scalars: never free text a user typed, emails or tokens. */
export type EventProps = Record<string, string | number | boolean | null>;
