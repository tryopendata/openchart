/** Static charts allocate their hatch IDs in the caller's deterministic SVG scope. */
import { expect, it } from 'vitest';
import { singleSeriesLineSpec } from '../__test-fixtures__/specs';
import { renderStaticSVG } from '../static';

it('links each static dark band to its own pattern without browser globals', () => {
  for (const idPrefix of ['first', 'second']) {
    const svg = renderStaticSVG(
      {
        ...singleSeriesLineSpec,
        annotations: [{ type: 'range', fillPattern: 'hatch', y1: 20, y2: 25 }],
      },
      { idPrefix, darkMode: 'force', width: 680 },
    );
    const id = /<pattern [^>]*id="([^"]+)"/.exec(svg)?.[1];
    expect(id).toMatch(new RegExp(`^${idPrefix}-`));
    expect(svg).toMatch(
      /<defs>.*<pattern [^>]*>.*<line [^>]*stroke="#fafafa"[^>]*stroke-opacity="0.2".*<\/pattern>.*<\/defs>/s,
    );
    const rect = /<rect [^>]*class="oc-annotation-range"[^>]*>/.exec(svg)?.[0];
    expect(rect).toContain(`fill="url(#${id})"`);
    expect(rect).not.toContain('fill-opacity');
  }
});
