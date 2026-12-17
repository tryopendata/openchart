/** Recover a denser automatic line scale from the discretionary space after chrome. */
import { COMPACT_WIDTH, type Rect, type ResolvedChrome } from '@opendata-ai/openchart-core';
import type { FrameContext } from '../frame';
import { resolveChromeLayout } from '../shared';
import { targetTickCount } from './ticks';

const GAP_RECOVERY = 2;

/** Keep the original gap unless the extra height buys real reference lines. */
export function recoverGuideSpace(
  ctx: FrameContext,
  chrome: ResolvedChrome,
  area: Rect,
  ticksFor: (area: Rect) => unknown[] | null,
): ResolvedChrome {
  const { spec, theme, options } = ctx;
  const axis = spec.encoding.y?.axis;
  if (
    spec.markType !== 'line' ||
    spec.encoding.y?.type !== 'quantitative' ||
    axis === false ||
    axis?.values ||
    axis?.tickCount !== undefined ||
    axis?.tickStep !== undefined ||
    theme._authored?.spacing?.chromeToChart !== undefined ||
    options.width < COMPACT_WIDTH ||
    !chrome.topHeight ||
    theme.spacing.chromeToChart <= GAP_RECOVERY ||
    resolveChromeLayout(spec, options) === 'grow' ||
    options.layered
  )
    return chrome;
  const taller = { ...area, height: area.height + GAP_RECOVERY, y: area.y - GAP_RECOVERY };
  if (targetTickCount(area.height, 'full', 'y') === targetTickCount(taller.height, 'full', 'y'))
    return chrome;
  const before = ticksFor(area);
  const after = ticksFor(taller);
  if (!before || !after || after.length <= before.length) return chrome;
  return { ...chrome, topHeight: chrome.topHeight - GAP_RECOVERY };
}
