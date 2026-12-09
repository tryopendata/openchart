/**
 * The only module that imports posthog-js. Analytics is off, and the SDK never
 * loads, while the key is empty: the normal state in dev, tests, CI and sandboxes.
 * The caller reads env and passes it in, so this module never touches import.meta.env.
 *
 * Consent: the visitor's Steamfield banner choice (the shared `sf-consent` cookie,
 * read through a consent store) is the single source of truth, and PostHog's own
 * consent state follows it. Until the visitor accepts, PostHog runs cookieless and
 * stores nothing on the device; heatmaps and masked session recordings run only
 * after Accept, and a withdrawal turns them off and removes what PostHog stored.
 */

import type { BeforeSendFn, CaptureResult, PostHog, PostHogConfig } from "posthog-js";
import type { EventName, EventProps } from "./events";

/** The visitor's decision: null while undecided. */
export type Consent = "granted" | "denied" | null;

/**
 * The shape of @steamfield/ui/consent's store, typed here so this module doesn't
 * import the UI package. `subscribe` calls the listener after every change in this
 * tab; a choice made in another tab reaches this one on its next page load.
 */
export type ConsentStore = {
  getState(): Consent;
  subscribe(listener: () => void): () => void;
};

/** What the layout passes in from env and the page's consent store. */
export type AnalyticsConfig = {
  key: string | undefined;
  /** Empty means PostHog US cloud. */
  host?: string | undefined;
  /** Stamped as `site` on every event, so one PostHog project can tell the sites apart. */
  site: string;
  /**
   * Without a store nothing reconciles PostHog with `sf-consent`, so PostHog's own
   * consent record decides: cookieless unless a grant on a sibling steamfield.io
   * site is in the shared `.steamfield.io` cookie. BaseLayout always passes a store.
   */
  consent?: ConsentStore | undefined;
};

type Loader = () => Promise<{ default: Pick<PostHog, "init"> }>;
type Client = Pick<
  PostHog,
  | "capture"
  | "opt_in_capturing"
  | "clear_opt_in_out_capturing"
  | "get_explicit_consent_status"
  | "set_config"
  | "startSessionRecording"
  | "stopSessionRecording"
>;
type Call = (client: Client) => void;

// Calls made before the SDK loads wait here, up to a limit.
const QUEUE_LIMIT = 50;
let client: Client | undefined;
let queue: Call[] | undefined;
let warned = false;

function send(call: Call) {
  if (client) return call(client);
  if (!queue) return; // Not initialized, or no key: a silent no-op.
  if (queue.length >= QUEUE_LIMIT) {
    if (!warned) console.warn("analytics: queue full, dropping calls");
    warned = true;
    return;
  }
  queue.push(call);
}

// Make PostHog's consent match the visitor's choice. Granted opts in (persistence on).
// Undecided and declined both return it to pending, which with
// opt_out_capturing_by_default counts as rejected: persistence off, its cookie,
// localStorage and sessionStorage entries removed (the window id by forgetWindow),
// and the next event cookieless. Declining stores nothing, not even PostHog's own
// opt-out record.
//
// Session recording and heatmaps run only after Accept, so they follow the same
// choice: switched on for granted (on every load, not only when PostHog's status
// changes, since both start off at init) and off otherwise.
function applyConsent(c: Client, consent: Consent, key: string) {
  const status = c.get_explicit_consent_status();
  if (consent === "granted") {
    if (status !== "granted") c.opt_in_capturing();
    c.set_config({ capture_heatmaps: true });
    c.startSessionRecording();
    return;
  }
  c.stopSessionRecording();
  c.set_config({ capture_heatmaps: false });
  if (status !== "pending") c.clear_opt_in_out_capturing();
  // Even when PostHog is already pending: consent withdrawn in another tab leaves
  // this tab's window id behind until a page here loads.
  forgetWindow(key);
}

// posthog-js keeps the tab's window id in sessionStorage after consent is withdrawn
// (its session manager is torn down without removing it). The names follow its
// default persistence name, the project key; the withdrawal tests fail if an
// upgrade changes them.
function forgetWindow(key: string) {
  try {
    sessionStorage.removeItem(`ph_${key}_window_id`);
    sessionStorage.removeItem(`ph_${key}_primary_window_exists`);
  } catch {
    // Storage is blocked, so posthog-js couldn't have written these either.
  }
}

// Events that exist only after Accept. posthog-js's heatmaps don't check consent once
// their listeners are attached, so this is a floor under applyConsent: a page restored
// from the back-forward cache after a decline on a sibling site, before the pageshow
// handler below runs, still sends none of them.
const CONSENTED_ONLY = new Set(["$$heatmap", "$dead_click", "$snapshot"]);

// The playground's `?src=` may name a private URL. PostHog copies page URLs into several
// properties (current, entry and initial URLs, referrers, the person properties under
// `$set`/`$set_once`, and each web vitals metric's own object), so every string value that
// is a playground URL loses its `src`, at any depth.
const PLAYGROUND_PATH = "/playground/";
const PERSON_PROPERTIES = ["$set", "$set_once"] as const;

// The URL without its `src` query parameter when it is a playground URL; any other value,
// including one that isn't a URL, passes through unchanged.
function withoutPlaygroundSource(value: unknown): unknown {
  if (typeof value !== "string" || !value.includes(PLAYGROUND_PATH)) return value;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return value;
  }
  if (!url.pathname.startsWith(PLAYGROUND_PATH) || !url.searchParams.has("src")) return value;
  url.searchParams.delete("src");
  return url.href;
}

// Recordings are cleaned on their own (withoutRecordedSources): a full snapshot's DOM is
// far too large to walk.
const RECORDING = "$snapshot_data";

// A value with every playground URL in it cleaned, inside objects and arrays too.
function withoutNestedSources(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutNestedSources);
  if (value && typeof value === "object") {
    return withoutSourceUrls(value as Record<string, unknown>);
  }
  return withoutPlaygroundSource(value);
}

function withoutSourceUrls(properties: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(properties).map(([name, value]) => [
      name,
      name === RECORDING ? value : withoutNestedSources(value),
    ]),
  );
}

// rrweb's event types that carry the page address: Meta (`data.href`, on every full
// snapshot) and Custom (posthog-js's `$url_changed` and `$pageview`, `data.payload.href`).
const RRWEB_META = 4;
const RRWEB_CUSTOM = 5;

type RecordedEvent = { type?: unknown; data?: { href?: unknown; payload?: { href?: unknown } } };

// One recorded rrweb event with any playground address in it cleaned. Only the two
// address fields are read: a full snapshot's DOM is far too large to walk.
function withoutRecordedSource(recorded: unknown): unknown {
  const { type, data } = (recorded ?? {}) as RecordedEvent;
  if (type === RRWEB_META && data?.href !== undefined) {
    return { ...(recorded as object), data: { ...data, href: withoutPlaygroundSource(data.href) } };
  }
  if (type === RRWEB_CUSTOM && data?.payload?.href !== undefined) {
    const payload = { ...data.payload, href: withoutPlaygroundSource(data.payload.href) };
    return { ...(recorded as object), data: { ...data, payload } };
  }
  return recorded;
}

// A recording batch's `$snapshot_data` with each event's page address cleaned.
function withoutRecordedSources(properties: Record<string, unknown>): Record<string, unknown> {
  const recorded = properties.$snapshot_data;
  if (!Array.isArray(recorded)) return properties;
  return { ...properties, $snapshot_data: recorded.map(withoutRecordedSource) };
}

// posthog-js puts the person properties ($set, $set_once with $initial_current_url) on the
// event itself as well as under properties, so both places are cleaned.
function withoutPersonSources(event: CaptureResult): CaptureResult {
  const cleaned = { ...event };
  for (const name of PERSON_PROPERTIES) {
    const nested = event[name];
    if (nested) cleaned[name] = withoutSourceUrls(nested);
  }
  return cleaned;
}

// A registered super property isn't enough for site: opt_in_capturing() resets super
// properties and captures the initial $pageview (and $opt_in) before it returns, so
// those events would go out without it. Stamping each event as it leaves covers them.
function beforeSend(site: string): BeforeSendFn {
  return (event) => {
    if (!event) return null;
    const granted = client?.get_explicit_consent_status() === "granted";
    if (CONSENTED_ONLY.has(event.event) && !granted) return null;
    const properties = withoutRecordedSources(withoutSourceUrls(event.properties));
    return { ...withoutPersonSources(event), properties: { ...properties, site } };
  };
}

// A page restored from the back-forward cache keeps its consent store's old state,
// but PostHog's consent record is the shared .steamfield.io cookie, which a decline
// on a sibling site has cleared. Re-read it and withdraw here too if it's gone.
function onRestore(c: Client, key: string) {
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted || c.get_explicit_consent_status() === "granted") return;
    c.stopSessionRecording();
    c.set_config({ capture_heatmaps: false });
    c.clear_opt_in_out_capturing();
    forgetWindow(key);
  });
}

function onLoaded(instance: Client, key: string, store: ConsentStore | undefined) {
  // Runs before posthog-js captures the deferred first $pageview, so that pageview
  // already reflects the stored choice.
  if (store) {
    applyConsent(instance, store.getState(), key);
    store.subscribe(() => send((c) => applyConsent(c, store.getState(), key)));
  }
  onRestore(instance, key);
  client = instance;
  for (const call of queue ?? []) call(instance);
  queue = undefined;
}

// posthog-js spreads this over its defaults, so the logs key must be present and
// undefined; the cast keeps exactOptionalPropertyTypes happy across sites.
type Extensions = NonNullable<PostHogConfig["__extensionClasses"]>;
const withoutLogs = { logs: undefined } as unknown as Extensions;

/** Loads posthog-js and starts capturing, once per page; does nothing without a key. */
export async function initAnalytics(
  config: AnalyticsConfig,
  load: Loader = () => import("posthog-js"),
): Promise<void> {
  const { key } = config;
  if (!key || typeof window === "undefined" || queue || client) return;
  queue = [];
  let posthog: Pick<PostHog, "init">;
  try {
    ({ default: posthog } = await load());
  } catch {
    // An ad blocker or a network failure stopped the SDK: analytics is optional, so
    // drop the queue and leave it off; later calls are no-ops and nothing rejects.
    queue = undefined;
    return;
  }
  posthog.init(key, {
    api_host: config.host || "https://us.i.posthog.com",
    // Pinned dated snapshot; the options below win over it. Move on purpose when
    // upgrading after checking what the new snapshot changes.
    defaults: "2026-08-30",
    person_profiles: "identified_only",
    capture_pageview: "history_change",
    // URLs without their hash, so hashes never ride on events.
    disable_capture_url_hashes: true,
    // Cookieless until the visitor accepts; then cookies shared across steamfield.io.
    cookieless_mode: "on_reject",
    opt_out_capturing_by_default: true,
    persistence: "localStorage+cookie",
    cross_subdomain_cookie: true,
    // PostHog's consent record sits beside its identity cookie on .steamfield.io, so a
    // grant on a sibling site doesn't opt the visitor in again under a new id.
    opt_out_capturing_persistence_type: "cookie",
    // For every visitor, cookieless included: clicks and form submissions (autocapture,
    // which never sends input values unless an element opts in with data-ph-capture-value),
    // and web vitals. Network timing stays off because request URLs can carry queries.
    autocapture: true,
    capture_performance: { web_vitals: true, network_timing: false },
    // After Accept only: applyConsent starts these. Recordings mask every input and
    // the text of anything marked data-ph-mask (the search box, results and status).
    disable_session_recording: true,
    capture_heatmaps: false,
    // Remote config can turn on network payload capture; an explicit client false wins.
    session_recording: {
      maskAllInputs: true,
      maskTextSelector: "[data-ph-mask]",
      recordHeaders: false,
      recordBody: false,
    },
    enable_recording_console_log: true,
    // Off here rather than left to the project's remote config, so turning one on is a
    // code change.
    capture_dead_clicks: false,
    capture_exceptions: false,
    disable_surveys: true,
    disable_conversations: true,
    disable_product_tours: true,
    // The one remote-config switch with no client override: a project with Logs'
    // console capture on would patch the console and ship its output for every visitor,
    // cookieless included. Leaving the logs extension out keeps that off.
    __extensionClasses: withoutLogs,
    // Remote config loads on every page (posthog-js starts a recording only when it
    // says replay is on); the options above win over what it switches on, except where
    // noted. Feature flags stay off, so /flags is never requested.
    advanced_disable_feature_flags: true,
    advanced_disable_feature_flags_on_first_load: true,
    before_send: beforeSend(config.site),
    loaded: (instance) => onLoaded(instance, key, config.consent),
  });
}

/** Captures one catalog event, queued until the SDK has loaded. */
export function track(event: EventName, props?: EventProps): void {
  send((c) => c.capture(event, props));
}
