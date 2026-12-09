import { describe, expect, it } from 'vitest';
import { renderStaticSVG } from '../static';

const table = {
  type: 'table',
  data: [
    { a: 'x', b: 1 },
    { a: 'y', b: 2 },
  ],
  columns: [{ key: 'a' }, { key: 'b' }],
};

const bar = {
  type: 'chart',
  mark: 'bar',
  data: [
    { k: 'a', v: 0.4 },
    { k: 'b', v: 1 },
  ],
  encoding: { x: { field: 'v', type: 'quantitative' }, y: { field: 'k', type: 'nominal' } },
};

const render = (spec: object, chrome?: object) =>
  renderStaticSVG({ ...spec, ...(chrome ? { chrome } : {}) } as never, {
    width: 400,
    height: 300,
  });

const firstTextYs = (svg: string) =>
  [...svg.matchAll(/<text[^>]*\by="([\d.]+)"[^>]*>([^<]*)</g)].slice(0, 2).map((m) => m[1]);

describe('renderStaticSVG with empty chrome text', () => {
  const baseline = firstTextYs(render(table));

  it.each([
    { title: '' },
    { subtitle: '' },
    { title: '   ' },
    { title: { text: '' } },
  ])('table with %j has the header row where no chrome puts it', (chrome) => {
    expect(firstTextYs(render(table, chrome))).toEqual(baseline);
  });

  it('a real title still pushes the table down', () => {
    expect(firstTextYs(render(table, { title: 'T' }))).not.toEqual(baseline);
  });

  it('table with a blank title has no Table: caption', () => {
    expect(render(table, { title: '   ' })).not.toContain('Table:');
  });

  it('bar chart text positions match the no-chrome chart', () => {
    expect(firstTextYs(render(bar, { title: '' }))).toEqual(firstTextYs(render(bar)));
  });
});
