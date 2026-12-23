/** Find the shortest import cycle through each group of modules that import one another. */

/** Edges by importing file, keeping the first import of each target. */
function adjacency(edges) {
  const graph = new Map();
  for (const edge of edges) {
    const targets = graph.get(edge.from) ?? new Map();
    if (!targets.has(edge.to)) targets.set(edge.to, edge);
    graph.set(edge.from, targets);
  }
  return graph;
}

/** The fewest edges that lead from `start` to `goal`, or undefined when none do. */
function shortestPath(graph, start, goal) {
  const reached = new Map([[start, undefined]]);
  for (const file of reached.keys())
    for (const [next, edge] of graph.get(file) ?? []) {
      if (next === goal) {
        const path = [edge];
        while (path[0].from !== start) path.unshift(reached.get(path[0].from));
        return path;
      }
      if (!reached.has(next)) reached.set(next, edge);
    }
  return undefined;
}

/**
 * Find eager import cycles, one per group of modules that import one another.
 *
 * @param {import('./scan.mjs').ImportEdge[]} edges Static runtime edges between files.
 * @returns {{ path: import('./scan.mjs').ImportEdge[], modules: number }[]} The shortest cycle in
 *   each group, and how many modules the group holds.
 */
export function eagerCycles(edges) {
  const graph = adjacency(edges);
  const found = [];
  const grouped = new Set();
  for (const file of graph.keys()) {
    if (grouped.has(file)) continue;
    const own = shortestPath(graph, file, file);
    if (!own) continue;
    const group = [...graph.keys()].filter(
      (other) =>
        other === file ||
        (shortestPath(graph, file, other) && shortestPath(graph, other, file)),
    );
    for (const member of group) grouped.add(member);
    const [path] = group
      .map((member) => shortestPath(graph, member, member))
      .sort((a, b) => a.length - b.length);
    found.push({ path, modules: group.length });
  }
  return found;
}

/**
 * Find cycles that only close through an `import()`, one per dynamic import.
 *
 * @param {import('./scan.mjs').ImportEdge[]} eager Static runtime edges between files.
 * @param {import('./scan.mjs').ImportEdge[]} dynamic Dynamic edges between files.
 * @returns {import('./scan.mjs').ImportEdge[][]} Each cycle, starting at its dynamic import.
 */
export function dynamicCycles(eager, dynamic) {
  const graph = adjacency([...eager, ...dynamic]);
  return dynamic.flatMap((edge) => {
    if (edge.to === edge.from) return [[edge]];
    const back = shortestPath(graph, edge.to, edge.from);
    return back ? [[edge, ...back]] : [];
  });
}
