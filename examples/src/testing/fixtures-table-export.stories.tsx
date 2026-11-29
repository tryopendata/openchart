/**
 * Testing / Fixtures / Table export: the table-export fixture mounted in
 * select mode, with an Export PNG button that downloads `export('png')`.
 *
 * The table static-parity invariant measures this story's live table against
 * the static SVG of the same spec. The spec lives in `table-export-fixture.ts`
 * so the invariant can import it. Do not restyle: pixel contract.
 */

import type { ElementRef } from '@opendata-ai/openchart-core';
import { createTable, type TableInstance } from '@opendata-ai/openchart-vanilla';
import { useEffect, useRef, useState } from 'react';
import { tableExportFixture } from './table-export-fixture';

export default { title: 'Testing / Fixtures' };

/** Save a blob under `filename` through a temporary object URL. */
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/** Names the selected column, or says nothing is selected. */
function describeSelection(element: ElementRef | null): string {
  if (element?.type !== 'column') return 'No column selected';
  return `Selected column: ${element.key} (index ${element.index})`;
}

export const TableExport = () => {
  const hostRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<TableInstance | null>(null);
  const [selection, setSelection] = useState<ElementRef | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const instance = createTable(host, tableExportFixture, {
      interaction: 'select',
      onSelect: setSelection,
      onDeselect: () => setSelection(null),
    });
    instanceRef.current = instance;
    return () => {
      instance.destroy();
      instanceRef.current = null;
    };
  }, []);

  async function exportPNG(): Promise<void> {
    const instance = instanceRef.current;
    if (!instance) return;
    setStatus('Exporting…');
    try {
      downloadBlob(await instance.export('png'), 'table-export.png');
      setStatus('Exported table-export.png');
    } catch (error) {
      setStatus(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  return (
    <div className="story-chart" style={{ maxWidth: 680 }}>
      <div ref={hostRef} data-testid="table-export-host" />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: 12 }}>
        <button type="button" onClick={exportPNG}>
          Export PNG
        </button>
        <output data-testid="table-export-status">{status}</output>
        <output data-testid="table-export-selection">{describeSelection(selection)}</output>
      </div>
    </div>
  );
};
TableExport.storyName = 'Table export';
