/**
 * Resolves CSS values in a host's own style context with hidden probe
 * elements, so the browser applies aliases, units and calculations the way
 * the host's descendants would see them. Every probe is removed before
 * returning, and nothing on the host is written.
 */

/** A standard property the probes can resolve. */
export type ProbeProperty = 'color' | 'font-weight' | 'letter-spacing';

/** One declaration to resolve below the host. */
export interface ProbeRequest {
  readonly property: ProbeProperty;
  readonly value: string;
  /** Resolve em tracking against the role size, itself relative to the publisher. */
  readonly fontSize?: string;
}

/**
 * Inherited properties a probe's computed value can depend on. Probes copy
 * the host's computed values so page rules such as `.chart span { font-size }`
 * cannot shift an `em`, `currentColor`, `bolder` or `light-dark()`.
 */
const INHERITED_CONTEXT = ['font-size', 'font-weight', 'color'] as const;

type HostContext = readonly (readonly [string, string])[];

function hostContext(hostStyle: CSSStyleDeclaration, darkMode: boolean): HostContext {
  return [
    ...INHERITED_CONTEXT.map(
      (property) => [property, hostStyle.getPropertyValue(property)] as const,
    ),
    ['color-scheme', darkMode ? 'dark' : 'light'],
  ];
}

function pinContext(el: HTMLElement, context: HostContext, except?: ProbeProperty): void {
  for (const [property, value] of context)
    if (property !== except && value !== '') el.style.setProperty(property, value, 'important');
}

/**
 * Resolve every request in one style pass below `host`.
 *
 * @param view - The window that owns `host`; its `getComputedStyle` is used.
 * @returns The computed value per request, or undefined where the browser
 *   rejected the declaration's grammar. A detached host computes no styles,
 *   so its values come back empty.
 */
export function resolveInHost(
  host: HTMLElement,
  view: Window,
  requests: readonly ProbeRequest[],
  darkMode: boolean,
): (string | undefined)[] {
  if (requests.length === 0) return [];
  const doc = host.ownerDocument;
  const context = hostContext(view.getComputedStyle(host), darkMode);
  const frame = doc.createElement('span');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.setProperty('display', 'none', 'important');
  pinContext(frame, context);
  const cells = requests.map(({ property, value, fontSize }) => {
    const cell = doc.createElement('span');
    pinContext(cell, context, property);
    if (fontSize) cell.style.setProperty('font-size', fontSize, 'important');
    cell.style.setProperty(property, value, 'important');
    frame.append(cell);
    // An unparsable declaration is dropped, so the property would show the inherited value.
    return cell.style.getPropertyValue(property) === '' ? undefined : cell;
  });
  host.append(frame);
  try {
    return cells.map((cell, index) =>
      cell
        ? view.getComputedStyle(cell).getPropertyValue(requests[index].property).trim()
        : undefined,
    );
  } finally {
    frame.remove();
  }
}
