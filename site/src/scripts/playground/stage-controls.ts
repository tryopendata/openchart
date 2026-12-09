/**
 * The stage's view controls: dark mode (the reader's pick, else the site
 * theme), whose theme the chart draws with, and the stage width. Each redraws
 * the last good render through Stage.rerender and lists a redraw that fails.
 */
import { showRedraw } from "./check-step";
import { isDark, type Playground } from "./page";
import { withTheme } from "./share-address";
import type { StageWidth } from "./toolbar";

/** Shows the page's dark mode on the Dark button and redraws the stage in it. */
export function followDarkMode(page: Playground): void {
  const dark = isDark(page);
  page.toolbar?.showDark(dark);
  showRedraw(page, page.stage.rerender({ dark }));
}

/**
 * Switches between the spec's own theme and the site's, redraws, and puts the
 * choice in the address at once (only the `theme` param, so an untouched
 * `?src=` link still reloads its source).
 */
export function toggleTheme(page: Playground): void {
  const theme = page.state.theme === "site" ? "spec" : "site";
  page.state.theme = theme;
  page.toolbar?.showTheme(theme);
  window.history.replaceState(window.history.state, "", withTheme(window.location.href, theme));
  showRedraw(page, page.stage.rerender({ theme }));
}

/** Draws the stage at `width`, or fitted to the page when it is undefined. */
export function setStageWidth(page: Playground, width: StageWidth): void {
  page.state.width = width;
  showRedraw(page, page.stage.rerender({ width }));
}
