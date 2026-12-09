/**
 * The playground's usage events: where the load's text came from, the spec kind
 * of its first successful render, each problem code once, and Copy link. Only
 * codes and kinds leave the page, never spec text, data or the `?src=` URL.
 * The sender is passed in, so the dedupe rules test without analytics.
 */
import type { VizSpec } from "@opendata-ai/openchart-core";
import { type EventName, type EventProps, Events } from "../../lib/events";
import type { LoadedSource, Problem } from "./types";

/** Sends one analytics event; `track` from lib/analytics in the page. */
export type SendEvent = (event: EventName, props?: EventProps) => void;

/** The events one playground load reports. */
export interface UsageReport {
  /** Where the first text came from; call once per load. */
  opened(source: LoadedSource["kind"]): void;
  /** A successful render; only the load's first is sent. */
  rendered(spec: VizSpec): void;
  /** The problems on screen; each code is sent the first time this load shows it. */
  problems(problems: readonly Problem[]): void;
  /** Copy link put the link on the clipboard. */
  linkCopied(): void;
}

/** The library's spec kinds by `type`; anything else is a layer or a chart. */
const KIND_BY_TYPE: Record<string, string> = {
  race: "race",
  table: "table",
  graph: "graph",
  sankey: "sankey",
  tilemap: "tilemap",
  map: "geo",
  barlist: "barlist",
};

/**
 * The spec's kind for analytics, read the way demo-mount dispatches it. Only
 * the table's own keys count, so a `type` such as "constructor" is a chart.
 */
export function specKind(spec: VizSpec): string {
  const { type, layer } = spec as { type?: unknown; layer?: unknown };
  if (typeof type === "string" && Object.hasOwn(KIND_BY_TYPE, type)) {
    return KIND_BY_TYPE[type] as string;
  }
  return Array.isArray(layer) ? "layer" : "chart";
}

/** Starts the usage report for one page load. */
export function createUsageReport(send: SendEvent): UsageReport {
  let renderReported = false;
  const reportedCodes = new Set<string>();
  return {
    opened(source) {
      send(Events.playgroundOpened, { source });
    },
    rendered(spec) {
      if (renderReported) return;
      renderReported = true;
      send(Events.playgroundRendered, { kind: specKind(spec) });
    },
    problems(problems) {
      for (const { code } of problems) {
        if (reportedCodes.has(code)) continue;
        reportedCodes.add(code);
        send(Events.playgroundProblem, { code });
      }
    },
    linkCopied() {
      send(Events.playgroundLinkCopied);
    },
  };
}
