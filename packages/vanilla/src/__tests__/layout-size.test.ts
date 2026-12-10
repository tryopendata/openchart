import { afterEach, expect, it, vi } from 'vitest';
import { layoutScale, layoutSize } from '../layout-size';

afterEach(() => {
  document.body.replaceChildren();
});

it('returns zero for detached hosts and hosts under display:none', () => {
  const ancestor = document.createElement('div');
  const host = document.createElement('div');
  host.style.cssText = 'width:800.5px;height:400.25px';
  ancestor.append(host);
  expect(layoutSize(host)).toEqual({ width: 0, height: 0 });
  document.body.append(ancestor);
  ancestor.style.display = 'none';
  expect(layoutSize(host)).toEqual({ width: 0, height: 0 });
  ancestor.style.display = 'block';
  host.style.display = 'none';
  expect(layoutSize(host)).toEqual({ width: 0, height: 0 });
  host.style.display = 'block';
  expect(layoutSize(host)).toEqual({ width: 800.5, height: 400.25 });
});

it('keeps fractional content dimensions and measures each axis against the border box', () => {
  const host = document.createElement('div');
  host.style.cssText =
    'box-sizing:border-box;width:800.5px;height:400.25px;padding:10px 15px;border:2px solid';
  document.body.append(host);
  vi.spyOn(host, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400.25, 400.25));

  expect(layoutSize(host)).toEqual({ width: 766.5, height: 376.25 });
  expect(layoutScale(host)).toEqual({ x: 0.5, y: 1 });
});

it('defaults only the axis whose screen size or layout size is zero', () => {
  const host = document.createElement('div');
  host.style.cssText = 'width:800px;height:400px';
  document.body.append(host);
  const bounds = vi.spyOn(host, 'getBoundingClientRect');
  bounds.mockReturnValue(new DOMRect(0, 0, 0, 200));
  expect(layoutScale(host)).toEqual({ x: 1, y: 0.5 });

  host.style.height = '0px';
  bounds.mockReturnValue(new DOMRect(0, 0, 400, 200));
  expect(layoutScale(host)).toEqual({ x: 0.5, y: 1 });
});
