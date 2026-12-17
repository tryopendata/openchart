/** Review inputs for bare charts. Presets and publisher themes supply their own roles. */

const body =
  '"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const headline = `"Schibsted Grotesk Variable", "Schibsted Grotesk", ${body}`;

/**
 * Returns the ordinary publication treatment for one canvas mode.
 * Tracking inherits the responsive -0.022em token. For crowded Sankey diagrams
 * keep the 14px subtitle by omitting the subtitle size from the review input.
 *
 * @param {boolean} darkMode
 * @returns {import('../../../packages/core/dist/index.js').ThemeConfig}
 */
export function publicationTheme(darkMode) {
  const dark = darkMode === true;
  return {
    fonts: { family: body, sizes: { title: 26, subtitle: 15, axisTick: 13, small: 12 } },
    chrome: {
      eyebrow: { color: dark ? '#06b6d4' : '#0e7490' },
      title: { fontFamily: headline, fontWeight: 700, lineHeight: 1.15 },
      subtitle: { fontWeight: 400, lineHeight: 1.45 },
    },
    spacing: { padding: 20, chromeGap: 6, chromeToChart: 16, chartToFooter: 12 },
    colors: {
      categorical: dark
        ? ['#75c2f2', '#fecf7e', '#1f9a7c', '#f8d6fa', '#9bb272', '#af639d']
        : ['#0066a7', '#9b6d1d', '#0b4c39', '#83628d', '#4d5c1d', '#6e1957'],
      categoricalFill: dark
        ? ['#67b6e7', '#fcc48e', '#449171', '#eacff5', '#9aa35d', '#a16691']
        : ['#2278ae', '#b08652', '#06593f', '#987e9c', '#5a6725', '#6c345b'],
      sequential: {
        blue: dark
          ? ['#d4e9f5', '#afd6ee', '#84bbdb', '#5095be', '#367da9', '#1d6591']
          : ['#e2eff5', '#b7d8ea', '#84bbd9', '#509bc5', '#2176a9', '#08456e'],
      },
      defaultSequential: 'blue',
    },
  };
}
