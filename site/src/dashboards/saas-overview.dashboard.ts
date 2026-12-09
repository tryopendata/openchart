/**
 * A mock SaaS analytics overview for the dashboards recipe (docs/dashboards.md):
 * three KPI cards with sparklines, a full-width MRR chart and two half-width
 * tiles. Each fixture reading is one more week: every series slides its window
 * on by a week, so the charts move through the library's update transitions
 * and the sparklines' end dots pulse. All numbers are illustrative.
 */
import type { ChartSpec } from "@opendata-ai/openchart-core";
import { addDays, createRandom, slide, walk, walkSeries } from "./fixture";
import { statTile } from "./stat-tile";
import { type DashboardTile, defineDashboard, type Random } from "./types";

/** Weeks in the MRR, users and churn windows. */
const WEEKS = 26;
/** Weeks in the signups window. */
const SIGNUP_WEEKS = 8;
/** The first week shown, a Monday. */
const FIRST_WEEK = "2026-03-02";
const CHANNELS = ["Organic", "Paid", "Referral"] as const;
const PAGES = ["/pricing", "/docs", "/blog", "/changelog", "/signup"] as const;

type Channel = (typeof CHANNELS)[number];
type Page = (typeof PAGES)[number];

type SaasState = {
  /** Weeks since FIRST_WEEK of the oldest week in the windows. */
  firstWeek: number;
  mrr: number[];
  activeUsers: number[];
  churn: number[];
  signups: Record<Channel, number[]>;
  /** This week's sessions per page. */
  sessions: Record<Page, number>;
};

const MRR_WALK = { volatility: 1_800, drift: 900, min: 50_000 };
const USERS_WALK = { volatility: 260, drift: 40, min: 2_000 };
const CHURN_WALK = { volatility: 0.12, min: 1, max: 4 };
const SIGNUP_WALKS: Record<Channel, { volatility: number; drift: number; min: number }> = {
  Organic: { volatility: 26, drift: 3, min: 80 },
  Paid: { volatility: 30, drift: 0, min: 40 },
  Referral: { volatility: 12, drift: 1, min: 10 },
};
const SESSION_BASE: Record<Page, number> = {
  "/pricing": 8_400,
  "/docs": 7_900,
  "/blog": 5_200,
  "/changelog": 2_600,
  "/signup": 2_100,
};

function initialState(): SaasState {
  const random = createRandom(2026);
  return {
    firstWeek: 0,
    mrr: walkSeries(142_000, WEEKS, random, MRR_WALK),
    activeUsers: walkSeries(10_900, WEEKS, random, USERS_WALK),
    churn: walkSeries(2.4, WEEKS, random, CHURN_WALK),
    signups: {
      Organic: walkSeries(310, SIGNUP_WEEKS, random, SIGNUP_WALKS.Organic),
      Paid: walkSeries(220, SIGNUP_WEEKS, random, SIGNUP_WALKS.Paid),
      Referral: walkSeries(90, SIGNUP_WEEKS, random, SIGNUP_WALKS.Referral),
    },
    sessions: { ...SESSION_BASE },
  };
}

/** This week's sessions: each page wanders up to 15% around its usual level. */
function nextSessions(random: Random): Record<Page, number> {
  const entries = PAGES.map((page) => {
    const swing = 1 + (random() - 0.5) * 0.3;
    return [page, Math.round(SESSION_BASE[page] * swing)] as const;
  });
  return Object.fromEntries(entries) as Record<Page, number>;
}

function advance(state: SaasState, random: Random): SaasState {
  const next = (values: number[], options: Parameters<typeof walk>[2]) =>
    slide(values, walk(values.at(-1) ?? 0, random, options));
  return {
    firstWeek: state.firstWeek + 1,
    mrr: next(state.mrr, MRR_WALK),
    activeUsers: next(state.activeUsers, USERS_WALK),
    churn: next(state.churn, CHURN_WALK),
    signups: {
      Organic: next(state.signups.Organic, SIGNUP_WALKS.Organic),
      Paid: next(state.signups.Paid, SIGNUP_WALKS.Paid),
      Referral: next(state.signups.Referral, SIGNUP_WALKS.Referral),
    },
    sessions: nextSessions(random),
  };
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});
const whole = new Intl.NumberFormat("en-US");
/** KPI deltas compare with four weeks earlier. */
const COMPARE = { readingsBack: 4, basis: "vs 4 weeks earlier" };

/** The Monday of a window position, `offset` weeks into the window. */
const weekOf = (state: SaasState, offset: number) =>
  addDays(FIRST_WEEK, (state.firstWeek + offset) * 7);

function mrrSpec(state: SaasState): ChartSpec {
  return {
    mark: { type: "area", strokeWidth: 2 },
    data: state.mrr.map((mrr, index) => ({ week: weekOf(state, index), mrr: Math.round(mrr) })),
    encoding: {
      x: { field: "week", type: "temporal", axis: { format: "%b %-d", tickCount: 5 } },
      y: {
        field: "mrr",
        type: "quantitative",
        axis: { format: "$.3~s", tickCount: 4 },
      },
    },
    labels: { density: "none" },
  };
}

function signupsSpec(state: SaasState): ChartSpec {
  const firstOffset = WEEKS - SIGNUP_WEEKS;
  const rows = CHANNELS.flatMap((channel) =>
    state.signups[channel].map((count, index) => ({
      week: weekOf(state, firstOffset + index),
      channel,
      signups: Math.round(count),
    })),
  );
  return {
    mark: "bar",
    data: rows,
    encoding: {
      x: { field: "week", type: "temporal", axis: { format: "%b %-d", tickCount: 4 } },
      y: { field: "signups", type: "quantitative", stack: "zero" },
      color: { field: "channel", type: "nominal", scale: { domain: [...CHANNELS] } },
    },
    labels: { density: "none" },
  };
}

function pagesSpec(state: SaasState): ChartSpec {
  return {
    mark: "bar",
    data: PAGES.map((page) => ({ page, sessions: state.sessions[page] })),
    encoding: {
      y: { field: "page", type: "nominal", sort: "-x" },
      x: { field: "sessions", type: "quantitative", axis: { format: "," } },
    },
    labels: { format: "," },
  };
}

function tiles(state: SaasState): DashboardTile[] {
  return [
    statTile({
      id: "mrr",
      label: "MRR",
      values: state.mrr,
      format: (value) => dollars.format(value),
      higherIsBetter: true,
      compare: COMPARE,
    }),
    statTile({
      id: "users",
      label: "Weekly active users",
      values: state.activeUsers,
      format: (value) => whole.format(Math.round(value)),
      higherIsBetter: true,
      compare: COMPARE,
    }),
    statTile({
      id: "churn",
      label: "Logo churn",
      values: state.churn,
      format: (value) => `${value.toFixed(1)}%`,
      higherIsBetter: false,
      compare: COMPARE,
    }),
    {
      kind: "chart",
      id: "mrr-chart",
      label: `Monthly recurring revenue, last ${WEEKS} weeks`,
      spec: mrrSpec(state),
      span: "full",
      height: 240,
    },
    {
      kind: "chart",
      id: "signups",
      label: `Signups by channel, last ${SIGNUP_WEEKS} weeks`,
      spec: signupsSpec(state),
      span: "half",
      height: 230,
    },
    {
      kind: "chart",
      id: "pages",
      label: "Sessions by page, this week",
      spec: pagesSpec(state),
      span: "half",
      height: 230,
    },
  ];
}

export const dashboard = defineDashboard<SaasState>({
  id: "saas-overview",
  title: "SaaS analytics overview",
  caption:
    "A new week of illustrative fixture data arrives every few seconds while the dashboard is on screen. Each tile is an ordinary chart spec, redrawn with update.",
  intervalMs: 3_000,
  seed: 7,
  initial: initialState,
  advance,
  tiles,
});
