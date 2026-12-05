import type { TableSpec } from '@opendata-ai/openchart-core';
import { afterEach, describe, expect, it } from 'vitest';
import { createContainer } from '../__test-fixtures__/dom';
import { renderStaticSVG } from '../static';
import { createTable } from '../table-mount';

const spec: TableSpec = {
  type: 'table',
  animation: false,
  data: [{ state: 'Illinois', rate: 4.5 }],
  columns: [{ key: 'state' }, { key: 'rate' }],
  chrome: { title: 'State rates' },
};
const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe('table descriptions', () => {
  it('keeps the caption as the grid name and associates a unique hidden description', () => {
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const host = createContainer();
      const table = createTable(host, { ...spec, a11y: { description: 'Unemployment by state' } });
      cleanups.push(() => {
        table.destroy();
        host.remove();
      });
      const grid = host.querySelector('[role="grid"]')!;
      expect(grid.getAttribute('aria-label')).toBe('Table: State rates');
      const id = grid.getAttribute('aria-describedby');
      expect(id).toBeTruthy();
      const description = document.getElementById(id!);
      expect(description?.tagName).toBe('P');
      expect(description?.textContent).toBe('Unemployment by state');
      expect(description?.className).toBe('oc-sr-only');
      expect(description?.style.position).toBe('absolute');
      expect(id).toBe(`${grid.id}-desc`);
      ids.push(id!);
    }
    expect(new Set(ids).size).toBe(2);
  });

  it.each([
    undefined,
    '',
    '   ',
    'Unemployment by state',
  ])('uses description %j for static SVG naming and retains fallback behavior', (description) => {
    const authored = { ...spec, a11y: { description } };
    const svg = new DOMParser().parseFromString(renderStaticSVG(authored), 'image/svg+xml');
    expect(svg.querySelector('.oc-graphic')?.getAttribute('aria-label')).toBe(
      description?.trim() || 'Table: State rates',
    );
    const host = createContainer();
    const table = createTable(host, authored);
    cleanups.push(() => {
      table.destroy();
      host.remove();
    });
    expect(host.querySelector('[role="grid"]')?.hasAttribute('aria-describedby')).toBe(
      Boolean(description?.trim()),
    );
  });
});
