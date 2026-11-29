import { describe, expect, it } from 'vitest';
import { tableExportFixture } from '../../../../examples/src/testing/table-export-fixture';
import { renderStaticSVG } from '../static';

describe('static table rendering without a DOM', () => {
  it('renders the every-cell-type fixture with no browser globals', () => {
    expect(globalThis.document).toBeUndefined();
    const svg = renderStaticSVG(tableExportFixture, { width: 1000, idPrefix: 'node' });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('id="node-oc-root"');
    // Ten body rows, one per row of the first page.
    expect(svg.match(/class="oc-table-row"/g)).toHaveLength(10);
    for (const label of ['COMPANY', 'REVENUE', 'JOINED']) expect(svg).toContain(`>${label}<`);
    expect(svg).toContain('>Northwind<');
    expect(globalThis.document).toBeUndefined();
    expect(globalThis.window).toBeUndefined();
  });

  it('no longer refuses tables, and still names other unsupported types', () => {
    expect(() => renderStaticSVG(tableExportFixture)).not.toThrow();
    expect(() => renderStaticSVG({ type: 'graph' } as never)).toThrow(
      'renderStaticSVG does not render "graph"; supported: chart, layer, barlist, tilemap, geomap, race, table',
    );
  });
});
