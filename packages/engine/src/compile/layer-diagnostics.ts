/** Route leaf diagnostics to the properties a reader can edit in the source document. */
import {
  type Breakpoint,
  type ChartLayout,
  type ChartSpec,
  type CompileOptions,
  type DesignDiagnostic,
  getBreakpoint,
  type ScaleConfig,
} from '@opendata-ai/openchart-core';
import { inheritLayer, type LayerScope } from '../compiler/layer-scope';
import { outsideDomainDiagnostics } from '../design/domain-diagnostic';
import { patchPrecondition } from '../design/patch-precondition';
import type { PreparedChart } from './prepare';

/** A checked layer document before expansion, with inherited inputs still at their authors. */
export interface LayerDocument {
  layer: object[];
}
type Scope = { node: object; path: string };
type Origin = { scopes: Scope[]; input: LayerScope };
type Axis = 'x' | 'y';
type DomainKey = 'domain' | 'domainMin' | 'domainMax';
/** Unpinned preparations for each shared axis, indexed in authored order. */
export type DomainSources = Partial<Record<Axis, PreparedChart[]>> & {
  /** The axis each leaf scales on its own. */
  independent?: { axis: Axis; leaves: PreparedChart[] };
};

const FIGURE_FIELDS = new Set([
  'theme',
  'chrome',
  'annotations',
  'labels',
  'endpointLabels',
  'chromeLayout',
  'frame',
]);
const INHERITED_FIGURE_FIELDS = new Set(['labels', 'endpointLabels', 'frame']);

function leafScopes(node: LayerDocument, ancestors: Scope[], parent?: LayerScope): Origin[] {
  const path = ancestors[0].path;
  const scope = inheritLayer(parent, node, path);
  return node.layer.flatMap((child, i) => {
    const childPath = `${path}/layer/${i}`;
    const scopes = [{ node: child, path: childPath }, ...ancestors];
    if ('layer' in child && Array.isArray(child.layer))
      return leafScopes(child as LayerDocument, scopes, scope);
    return [{ scopes, input: inheritLayer(scope, child, childPath) }];
  });
}

function pointerTokens(path: string): string[] {
  return path
    .slice(1)
    .split('/')
    .map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'));
}

function valueAt(node: unknown, tokens: string[]): unknown {
  for (const token of tokens) {
    if (node === null || typeof node !== 'object' || !Object.hasOwn(node, token)) return undefined;
    node = (node as Record<string, unknown>)[token];
  }
  return node;
}

function channelScope(origin: Origin, axis: string): Scope | undefined {
  const author = origin.input.channels.get(axis);
  return origin.scopes.find((scope) => scope.path === author);
}

function domainScope(
  origin: Origin,
  axis: Axis,
  breakpoint: Breakpoint,
  key: DomainKey,
): Scope | undefined {
  const leaf = origin.scopes[0];
  const override = valueAt(leaf.node, ['overrides', breakpoint]);
  const tokens = ['encoding', axis, 'scale', key];
  if (override && typeof override === 'object' && valueAt(override, tokens) !== undefined)
    return { node: override, path: `${leaf.path}/overrides/${breakpoint}` };
  const scope = channelScope(origin, axis);
  if (scope && valueAt(scope.node, tokens) !== undefined) return scope;
}

const bounds = ['domain', 'domainMin', 'domainMax'] as const;

function domainAuthors(leaves: Origin[], axis: Axis, prepared: PreparedChart[]) {
  const owners = new Map<string, ScaleConfig>();
  for (const [index, leaf] of prepared.entries()) {
    const config = leaf.chartSpec.encoding[axis]?.scale;
    if (!config) continue;
    for (const key of bounds) {
      const owner = domainScope(leaves[index], axis, leaf.breakpoint, key);
      if (owner) owners.set(owner.path, { ...owners.get(owner.path), [key]: config[key] });
    }
  }
  return owners;
}

/** Route checks from synthetic compile inputs back to the document the reader can edit. */
export function layerDiagnosticRouter(spec: LayerDocument, emit: CompileOptions['onDiagnostic']) {
  if (!emit) return undefined;
  const root = { node: spec, path: '' };
  const leaves = leafScopes(spec, [root]);
  const reported = new Set<string>();

  function figureScope(scopes: Scope[], field: string): Scope {
    if (valueAt(spec, [field]) != null) return root;
    const leaf = scopes[0];
    if (valueAt(leaf.node, [field]) != null) return leaf;
    if (INHERITED_FIGURE_FIELDS.has(field))
      return scopes.find(({ node }) => valueAt(node, [field]) != null) ?? root;
    return root;
  }

  const route = (
    index: number,
    from: 'leaf' | 'figure' | 'both',
    sharedDomains: DomainSources = {},
    breakpoint?: Breakpoint,
  ) => {
    const origin = leaves[index];
    const { scopes } = origin;
    const leaf = scopes[0];
    const scopeFor = (tokens: string[]) => {
      const [field, channel] = tokens;
      if (FIGURE_FIELDS.has(field)) return figureScope(scopes, field);
      if (field === 'encoding' && channel) return channelScope(origin, channel) ?? leaf;
      return scopes.find(({ node }) => valueAt(node, [field]) !== undefined) ?? leaf;
    };

    return (report: DesignDiagnostic) => {
      const tokens = pointerTokens(report.path);
      const figure = FIGURE_FIELDS.has(tokens[0]);
      if ((figure && from === 'leaf') || (!figure && from === 'figure')) return;
      let scope = scopeFor(tokens);
      if (report.code === 'data.outside-domain') {
        const axis = tokens[1] === 'x' ? 'x' : 'y';
        // Shared bounds are checked separately against the actual authors below.
        if (sharedDomains[axis] || sharedDomains.independent?.axis === axis) return;
        const width = valueAt(leaf.node, ['width']);
        const active =
          breakpoint ?? getBreakpoint(typeof width === 'number' ? width : report.viewport.width);
        const owner = bounds.map((key) => domainScope(origin, axis, active, key)).find(Boolean);
        if (!owner) return;
        scope = owner;
      }
      const path = scope.path + report.path;
      if (figure || report.code === 'data.outside-domain' || report.code === 'area.stacked-flat') {
        const key = `${report.code}:${path}`;
        if (reported.has(key)) return;
        reported.add(key);
      }
      const { fix, ...diagnostic } = report;
      const precondition = fix && patchPrecondition(spec);
      if (fix && precondition !== undefined) {
        const mapped = {
          ...fix,
          precondition,
          changes: fix.changes.map((change) => {
            const parts = pointerTokens(change.path);
            const target = scopeFor(parts);
            const parent = valueAt(target.node, parts.slice(0, -1));
            return {
              ...change,
              op:
                change.op === 'set' && (parent === null || typeof parent !== 'object')
                  ? ('add' as const)
                  : change.op,
              path: target.path + change.path,
            };
          }),
        };
        emit({ ...diagnostic, path, fix: mapped });
      } else emit({ ...diagnostic, path });
    };
  };

  // A synthesized pair can have two different authors. Check their original
  // constraints separately so a clipped maximum never blames the minimum.
  function shared(layout: ChartLayout, sources: DomainSources) {
    for (const axis of ['x', 'y'] as const) {
      const prepared = sources[axis];
      if (prepared) checkBounds(axis, leaves, prepared);
    }
    const { independent } = sources;
    for (const [index, leaf] of independent?.leaves.entries() ?? [])
      checkBounds(independent!.axis, [leaves[index]], [leaf]);
    function checkBounds(axis: Axis, origins: Origin[], prepared: PreparedChart[]) {
      const owners = domainAuthors(origins, axis, prepared);
      for (const [prefix, bound] of owners) {
        for (const { chartSpec, expandedSpec } of prepared) {
          const channel = chartSpec.encoding[axis];
          if (!channel || channel.scale?.clip) continue;
          const encoding = { ...chartSpec.encoding, [axis]: { ...channel, scale: bound } };
          const spec = {
            ...(expandedSpec as ChartSpec),
            data: chartSpec.data,
            encoding,
          } as ChartSpec;
          const report = outsideDomainDiagnostics(spec, layout).find(
            (d) => d.path === `/encoding/${axis}/scale`,
          );
          if (!report) continue;
          emit?.({ ...report, path: prefix + report.path });
          break;
        }
      }
    }
  }
  return Object.assign(route, { shared });
}
