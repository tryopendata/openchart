/**
 * A mock ops monitoring board for the dashboards recipe (docs/dashboards.md):
 * three KPI cards with sparklines, a full-width error rate chart against its
 * objective, and two half-width tiles. Each fixture reading is ten more
 * seconds of traffic; now and then the checkout service has an incident, so
 * its error line climbs past the objective and recovers. All numbers are
 * illustrative.
 */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { addSeconds, createRandom, slide, walk, walkSeries } from "./fixture";
import { statTile } from "./stat-tile";
import { type DashboardTile, defineDashboard, type Random } from "./types";

/** Readings in each window: five minutes at one reading per STEP_SECONDS. */
const READINGS = 30;
const STEP_SECONDS = 10;
const FIRST_READING = "2026-12-08T09:00:00Z";
/** The error rate objective, in percent. */
const ERROR_OBJECTIVE = 1;
/** The p95 latency target, in ms. */
const LATENCY_TARGET = 300;
const SERVICES = ["API", "Checkout", "Search"] as const;
const LATENCY_SERVICES = ["API", "Auth", "Checkout", "Search", "Media", "Billing"] as const;
/** How likely an incident starts on a given reading, and how many readings it lasts. */
const INCIDENT_CHANCE = 0.12;
const INCIDENT_READINGS = 6;

type Service = (typeof SERVICES)[number];
type LatencyService = (typeof LATENCY_SERVICES)[number];

type OpsState = {
  /** Readings since FIRST_READING of the oldest reading in the windows. */
  firstReading: number;
  requests: number[];
  p95: number[];
  queue: number[];
  errors: Record<Service, number[]>;
  latency: Record<LatencyService, number>;
  /** Readings left in the current checkout incident; 0 when there is none. */
  incident: number;
};

const REQUESTS_WALK = { volatility: 90, min: 600 };
const P95_WALK = { volatility: 14, min: 120, max: 520 };
const QUEUE_WALK = { volatility: 18, min: 0 };
const ERROR_WALK = { volatility: 0.08, min: 0.05, max: 6 };
const LATENCY_BASE: Record<LatencyService, number> = {
  API: 180,
  Auth: 95,
  Checkout: 260,
  Search: 210,
  Media: 330,
  Billing: 150,
};

function initialState(): OpsState {
  const random = createRandom(1208);
  return {
    firstReading: 0,
    requests: walkSeries(1_840, READINGS, random, REQUESTS_WALK),
    p95: walkSeries(240, READINGS, random, P95_WALK),
    queue: walkSeries(120, READINGS, random, QUEUE_WALK),
    errors: {
      API: walkSeries(0.4, READINGS, random, ERROR_WALK),
      Checkout: walkSeries(0.6, READINGS, random, ERROR_WALK),
      Search: walkSeries(0.3, READINGS, random, ERROR_WALK),
    },
    latency: { ...LATENCY_BASE },
    incident: 0,
  };
}

/** Pulls a value part of the way toward a target each reading, so incidents rise and settle smoothly. */
const toward = (value: number, target: number, share: number) => value + (target - value) * share;

function nextCheckoutError(last: number, incident: number, random: Random): number {
  if (incident > 0) return toward(last, 3.2, 0.45) + (random() - 0.5) * 0.2;
  // Back to normal: walk, but settle quickly from an incident's height.
  return walk(last > 1 ? toward(last, 0.6, 0.5) : last, random, ERROR_WALK);
}

function advance(state: OpsState, random: Random): OpsState {
  const incident =
    state.incident > 0 ? state.incident - 1 : random() < INCIDENT_CHANCE ? INCIDENT_READINGS : 0;
  const next = (values: number[], options: Parameters<typeof walk>[2]) =>
    slide(values, walk(values.at(-1) ?? 0, random, options));
  const checkout = state.errors.Checkout;
  const latency = Object.fromEntries(
    LATENCY_SERVICES.map((service) => {
      const base = LATENCY_BASE[service] * (service === "Checkout" && incident > 0 ? 1.6 : 1);
      return [service, Math.round(base * (1 + (random() - 0.5) * 0.25))];
    }),
  ) as Record<LatencyService, number>;
  return {
    firstReading: state.firstReading + 1,
    requests: next(state.requests, REQUESTS_WALK),
    p95: slide(
      state.p95,
      walk((state.p95.at(-1) ?? 0) + (incident > 0 ? 25 : 0), random, P95_WALK),
    ),
    queue: slide(
      state.queue,
      walk((state.queue.at(-1) ?? 0) + (incident > 0 ? 40 : -6), random, QUEUE_WALK),
    ),
    errors: {
      API: next(state.errors.API, ERROR_WALK),
      Checkout: slide(checkout, nextCheckoutError(checkout.at(-1) ?? 0, incident, random)),
      Search: next(state.errors.Search, ERROR_WALK),
    },
    latency,
    incident,
  };
}

const whole = new Intl.NumberFormat("en-US");
/** KPI deltas compare with a minute earlier. */
const COMPARE = { readingsBack: 60 / STEP_SECONDS, basis: "vs a minute earlier" };

/** The time of a window position, `offset` readings into the window. */
const timeOf = (state: OpsState, offset: number) =>
  addSeconds(FIRST_READING, (state.firstReading + offset) * STEP_SECONDS);

/** The error rate across every service: the mean of their rates at each reading. */
const overallErrors = (state: OpsState) =>
  state.errors.API.map(
    (_, index) =>
      SERVICES.reduce((sum, service) => sum + (state.errors[service][index] ?? 0), 0) /
      SERVICES.length,
  );

function errorsSpec(state: OpsState): ChartSpec {
  const rows = SERVICES.flatMap((service) =>
    state.errors[service].map((rate, index) => ({
      time: timeOf(state, index),
      service,
      rate: Math.round(rate * 100) / 100,
    })),
  );
  return {
    mark: { type: "line", strokeWidth: 2 },
    data: rows,
    encoding: {
      x: {
        field: "time",
        type: "temporal",
        axis: { format: "%H:%M", tickStep: { interval: "minute" } },
      },
      y: {
        field: "rate",
        type: "quantitative",
        scale: { domain: [0, 4] },
        axis: { format: ".1f", tickCount: 4, title: "Errors (%)" },
      },
      color: { field: "service", type: "nominal", scale: { domain: [...SERVICES] } },
    },
    endpointLabels: true,
    annotations: [
      {
        type: "refline",
        y: ERROR_OBJECTIVE,
        label: `Objective ${ERROR_OBJECTIVE}%`,
        style: "dashed",
      },
    ],
  };
}

function latencySpec(state: OpsState): ChartSpec {
  return {
    mark: "bar",
    data: LATENCY_SERVICES.map((service) => ({ service, p95: state.latency[service] })),
    encoding: {
      y: { field: "service", type: "nominal" },
      x: {
        field: "p95",
        type: "quantitative",
        scale: { domain: [0, 600] },
        axis: { tickCount: 4 },
      },
    },
    labels: { format: ",.0f", suffix: " ms" },
    annotations: [{ type: "refline", x: LATENCY_TARGET, label: "Target", style: "dashed" }],
  };
}

function queueSpec(state: OpsState): ChartSpec {
  return {
    mark: { type: "area", strokeWidth: 2 },
    data: state.queue.map((depth, index) => ({
      time: timeOf(state, index),
      depth: Math.round(depth),
    })),
    encoding: {
      x: {
        field: "time",
        type: "temporal",
        axis: { format: "%H:%M", tickStep: { interval: "minute", step: 2 } },
      },
      y: { field: "depth", type: "quantitative", axis: { tickCount: 3 } },
    },
    labels: { density: "none" },
  };
}

function tiles(state: OpsState): DashboardTile[] {
  return [
    statTile({
      id: "requests",
      label: "Requests per second",
      values: state.requests,
      format: (value) => whole.format(Math.round(value)),
      higherIsBetter: true,
      compare: COMPARE,
    }),
    statTile({
      id: "errors",
      label: "Error rate",
      values: overallErrors(state),
      format: (value) => `${value.toFixed(2)}%`,
      higherIsBetter: false,
      compare: COMPARE,
    }),
    statTile({
      id: "p95",
      label: "p95 latency",
      values: state.p95,
      format: (value) => `${Math.round(value)} ms`,
      higherIsBetter: false,
      compare: COMPARE,
    }),
    {
      kind: "chart",
      id: "errors-chart",
      label: "Error rate by service, last five minutes",
      spec: errorsSpec(state),
      span: "full",
      height: 250,
    },
    {
      kind: "chart",
      id: "latency",
      label: "p95 latency by service",
      spec: latencySpec(state),
      span: "half",
      height: 230,
    },
    {
      kind: "chart",
      id: "queue",
      label: "Jobs waiting in the queue",
      spec: queueSpec(state),
      span: "half",
      height: 230,
    },
  ];
}

export const dashboard = defineDashboard<OpsState>({
  id: "ops-board",
  title: "Ops monitoring board",
  caption:
    "Ten seconds of illustrative fixture traffic arrive every two seconds while the board is on screen. Now and then the checkout service has an incident and its error rate crosses the objective.",
  intervalMs: 2_000,
  seed: 42,
  initial: initialState,
  advance,
  tiles,
});
