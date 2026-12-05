/**
 * What counts as interactive inside a rendered root.
 *
 * Roving `tabindex="-1"` marks and `[data-navigation-key]` marks count: a
 * keyboard user reaches them with arrow keys, so they must never sit inside a
 * `role="img"` element, where assistive tech treats descendants as
 * presentational.
 */
export const FOCUSABLE_SELECTOR =
  'a[href], button, [tabindex], [role="button"], [data-navigation-key]';

/** True when `el` contains an element a keyboard or screen reader user can reach. */
export function hasFocusableDescendant(el: Element): boolean {
  return el.querySelector(FOCUSABLE_SELECTOR) !== null;
}
