/** Reads visible geometry, chrome and effective ink from a mounted visualization. */

function dimensions(element) {
  const { x, y, width, height } = element.getBoundingClientRect();
  return { x, y, width, height };
}

/**
 * Infers the mode from the rendered headline independently of the host surface.
 * @throws {Error} If the headline ink is transparent or unresolved.
 */
function inkMode(ink) {
  const channels = ink.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
  if (!channels) throw new Error(`Unexpected headline ink: ${ink}`);
  const [, red, green, blue] = channels.map(Number);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 127.5 ? 'dark' : 'light';
}

/**
 * Measures the presented title, including wrapped SVG lines and HTML headings.
 * @throws {Error} When the heading is missing or isn't painted.
 */
function heading(host) {
  const title = host.querySelector('.oc-title, .oc-table-title');
  if (!title?.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
    throw new Error('Missing or hidden headline');
  }
  const style = getComputedStyle(title);
  const ink = title instanceof SVGElement ? style.fill : style.color;
  const lines = [...title.querySelectorAll('tspan')].map((span) => span.textContent);
  return {
    title: lines.length ? lines.join(' ') : title.textContent,
    font: style.font,
    ink,
    mode: inkMode(ink),
    bounds: dimensions(title),
  };
}

/**
 * Inspects the primary surface, excluding accessibility tables and control icons.
 * @throws {Error} When the requested visualization or its headline is missing.
 */
export function observe(host, { id, spec }) {
  const selector = { graph: 'canvas', table: 'table[role="grid"]' }[spec.type] ?? 'svg';
  const surface = host.querySelector(selector);
  if (!surface) throw new Error(`${id}: no ${selector} surface`);
  return {
    host: dimensions(host),
    surface: surface.localName,
    bounds: dimensions(surface),
    viewBox: surface.getAttribute('viewBox'),
    theme: surface.dataset.theme ?? (surface.closest('.oc-dark') ? 'dark' : 'light'),
    heading: heading(host),
    period: host.querySelector('.oc-race-period')?.textContent,
  };
}
