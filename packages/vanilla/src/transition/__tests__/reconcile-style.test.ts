import { expect, it, vi } from 'vitest';
import { reconcileSVG } from '../reconcile';

it('copies and removes inline styles through CSSOM', () => {
  const current = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  const next = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  current.style.cssText = 'fill: red; stroke: black;';
  next.style.cssText = 'fill: blue; --oc-mark-index: 3;';
  next.setAttribute('x', '12');
  // happy-dom implements CSSOM writes with its own setAttribute call. Spy on
  // calls made through reconciliation while CSSOM retains the real element.
  const setAttribute = vi.fn(current.setAttribute.bind(current));
  const observed = new Proxy(current, {
    get(target, property) {
      if (property === 'setAttribute') return setAttribute;
      const value = Reflect.get(target, property, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });

  reconcileSVG(observed, next);
  expect(current.style.cssText).toBe(next.style.cssText);
  expect(current.getAttribute('x')).toBe('12');
  expect(setAttribute.mock.calls.map(([name]) => name)).not.toContain('style');

  next.removeAttribute('style');
  reconcileSVG(observed, next);
  expect(current.style.cssText).toBe('');
  expect(setAttribute.mock.calls.map(([name]) => name)).not.toContain('style');
});
