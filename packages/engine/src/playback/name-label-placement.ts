/** Per-frame placement of playback names around their bubbles. */
import type { PointMark, Rect, ResolvedTheme } from '@opendata-ai/openchart-core';
import {
  type LabelGeometry,
  labelPlaybackPoint,
  type PlaybackLabelSide,
  playbackLabelGeometry,
} from '../charts/scatter/playback-labels';
import type { FrameMark } from './chart-types';

/** Sides tried after a label's run-long side, in order. */
const FALLBACK_SIDES: PlaybackLabelSide[] = ['right', 'left', 'above', 'below'];

function overlaps(a: Rect, b: Rect): boolean {
  // Leave room between the glyphs for the knockout strokes.
  const gap = Math.round(a.height * 0.3);
  return (
    a.x < b.x + b.width + gap &&
    b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap &&
    b.y < a.y + a.height + gap
  );
}

/** Slack for float error when a nudged label sits exactly on the plot edge, in px. */
const EDGE_TOLERANCE = 0.01;

function inside(box: Rect, area: Rect): boolean {
  return (
    box.x >= area.x - EDGE_TOLERANCE &&
    box.y >= area.y - EDGE_TOLERANCE &&
    box.x + box.width <= area.x + area.width + EDGE_TOLERANCE &&
    box.y + box.height <= area.y + area.height + EDGE_TOLERANCE
  );
}

/** Preferred side and measured name width, fixed for the run. */
export interface NameLabelPreference {
  side: 'left' | 'right';
  width: number;
}

/** What placing a frame's name labels needs, fixed for the run. */
export interface NameLabelPlan {
  labelSides: ReadonlyMap<string, NameLabelPreference>;
  theme: ResolvedTheme;
  /** The plot area labels stay inside. */
  area: Rect;
}

interface PlacedName {
  key: string;
  mark: PointMark;
  presence: number;
  geometry: LabelGeometry;
  choices: LabelGeometry[];
}

/**
 * If one earlier name blocks the only usable space, try another side for that name.
 * Keep the search local to avoid recursive moves or changes to frame paint order.
 */
function makeRoom(choices: LabelGeometry[], placed: PlacedName[]): LabelGeometry | undefined {
  for (const choice of choices) {
    const blockers = placed.filter((other) => overlaps(choice.box, other.geometry.box));
    if (blockers.length !== 1) continue;
    const [blocked] = blockers;
    const replacement = blocked.choices.find(
      ({ box }) =>
        !overlaps(box, choice.box) &&
        !placed.some((other) => other !== blocked && overlaps(box, other.geometry.box)),
    );
    if (replacement) {
      blocked.geometry = replacement;
      return choice;
    }
  }
  return undefined;
}

/**
 * Keep the preferred side when clear. Try other sides, then one neighbor move.
 * If every choice covers a center, prioritize separating names over hiding one.
 */
export function placeNameLabels(plan: NameLabelPlan, marks: FrameMark[]): FrameMark[] {
  if (!plan.labelSides.size) return [];
  // A name over another labelled bubble's center can read as belonging to it.
  const centers: Rect[] = [];
  for (const { key, mark, presence } of marks) {
    if (mark.type === 'point' && presence > 0 && plan.labelSides.has(key)) {
      centers.push({ x: mark.cx, y: mark.cy, width: 0, height: 0 });
    }
  }
  const placed: PlacedName[] = [];
  for (const { key, mark, presence } of marks) {
    const preferred = plan.labelSides.get(key);
    if (mark.type !== 'point' || preferred === undefined) continue;
    const candidates = [
      preferred.side,
      ...FALLBACK_SIDES.filter((side) => side !== preferred.side),
    ].map((side) => playbackLabelGeometry(mark, preferred.width, plan.theme, side, plan.area));
    // A bubble on the top or bottom edge keeps its run-long side and centerline.
    const fitting = candidates.filter(({ box }, index) => index === 0 || inside(box, plan.area));
    const choices = fitting.filter(({ box }) => !centers.some((center) => overlaps(box, center)));
    const clear = ({ box }: LabelGeometry) =>
      !placed.some((other) => overlaps(box, other.geometry.box));
    const geometry =
      choices.find(clear) ?? makeRoom(choices, placed) ?? fitting.find(clear) ?? candidates[0];
    placed.push({ key, mark, presence, geometry, choices });
  }
  return placed.map(({ mark, key, presence, geometry }) => {
    const label = labelPlaybackPoint(mark, key, plan.theme, geometry);
    return { key: String(label.key), mark: label, presence };
  });
}
