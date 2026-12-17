/** Reads a bar race the way a viewer does: by where each bar is drawn, not by DOM order. */

/**
 * The visible bar rows under `root`, top to bottom by their drawn `y`, as `[name, value]` label
 * pairs. Rows hidden with `display="none"` or fully transparent are left out.
 */
export function drawnStandings(root: ParentNode): [string, string][] {
  return Array.from(root.querySelectorAll('.oc-race-rows [data-key]'))
    .filter((row) => row.getAttribute('display') !== 'none' && row.getAttribute('opacity') !== '0')
    .map((row) => {
      const [name, value] = Array.from(row.querySelectorAll('text'), (text) => text.textContent);
      return { y: Number(row.querySelector('rect')?.getAttribute('y')), name, value };
    })
    .sort((a, b) => a.y - b.y)
    .map(({ name, value }): [string, string] => [name ?? '', value ?? '']);
}
