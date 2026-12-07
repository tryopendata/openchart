/** Reads the plot top after a resize or title edit to align the transaction column. */
import type { ChartHandle } from "@opendata-ai/openchart-react";
import { type RefObject, useEffect, useState } from "react";

/** What the hook watches. */
export type PlotTopSource = {
  /** The box the chart fills. */
  stage: RefObject<HTMLElement | null>;
  handle: RefObject<ChartHandle | null>;
  /** True once the live chart is in the stage. */
  live: boolean;
  title: string;
};

/** The plot's top in px from the chart's top, or null until the live chart has drawn. */
export function usePlotTop({ stage, handle, live, title }: PlotTopSource): number | null {
  const [plotTop, setPlotTop] = useState<number | null>(null);

  useEffect(() => {
    const element = stage.current;
    if (!live || !element) return;
    let readAtWidth: number | null = null;
    const readIfResized = () => {
      const layout = handle.current?.instance?.layout;
      if (!layout || layout.chrome.title?.text !== title || layout.dimensions.width === readAtWidth)
        return;
      readAtWidth = layout.dimensions.width;
      setPlotTop(layout.area.y);
    };
    const redraws = new MutationObserver(readIfResized);

    readIfResized();
    redraws.observe(element, { childList: true, subtree: true });
    return () => redraws.disconnect();
  }, [stage, handle, live, title]);

  return plotTop;
}
